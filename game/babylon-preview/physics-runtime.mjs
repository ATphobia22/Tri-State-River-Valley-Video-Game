import HavokPhysics from '@babylonjs/havok';

import {Vector3} from '@babylonjs/core/Maths/math.vector.js';
import {MeshBuilder} from '@babylonjs/core/Meshes/meshBuilder.js';
import {HavokPlugin} from '@babylonjs/core/Physics/v2/Plugins/havokPlugin.js';
import {PhysicsAggregate} from '@babylonjs/core/Physics/v2/physicsAggregate.js';
import {PhysicsCharacterController} from '@babylonjs/core/Physics/v2/characterController.js';
import {PhysicsShapeType} from '@babylonjs/core/Physics/v2/IPhysicsEnginePlugin.js';
import {applyStaticMeshPerf} from './engine-bootstrap.mjs';
import {supportsWasmSimd, WASM_SIMD_POLICY} from './wasm-simd.mjs';

export {supportsWasmSimd, WASM_SIMD_POLICY};

const finite = value => typeof value === 'number' && Number.isFinite(value);
const clamp = (value,min,max) => Math.min(max,Math.max(min,value));
const vector = value => new Vector3(
  finite(value?.x) ? value.x : 0,
  finite(value?.y) ? value.y : 0,
  finite(value?.z) ? value.z : 0
);

export function computeBuoyancyImpulse({
  mass, radius, volumeM3, waterSurfaceY, centerY, deltaSeconds,
  waterDensity = 1000, gravity = 9.81, maxBuoyancyMultiplier = 3
}) {
  if (![mass, radius, volumeM3, waterSurfaceY, centerY, deltaSeconds,
    waterDensity, gravity, maxBuoyancyMultiplier].every(finite) ||
    mass <= 0 || radius <= 0 || volumeM3 <= 0 || deltaSeconds < 0 ||
    waterDensity <= 0 || gravity <= 0 || maxBuoyancyMultiplier <= 0) {
    throw new TypeError('invalid buoyancy inputs');
  }
  const dt = Math.min(deltaSeconds, 0.05);
  const submergedDepth = clamp(waterSurfaceY - (centerY - radius), 0, radius * 2);
  const submergedFraction = submergedDepth / (radius * 2);
  const rawImpulse = waterDensity * volumeM3 * submergedFraction * gravity * dt;
  const maximumImpulse = mass * gravity * dt * maxBuoyancyMultiplier;
  return Object.freeze({
    submergedFraction,
    impulseY: Math.min(rawImpulse, maximumImpulse),
    deltaSeconds: dt,
    waterSurfaceY
  });
}

export const HAVOK_RUNTIME_POLICY = Object.freeze({
  engine: 'Babylon Physics V2 / Havok',
  package: '@babylonjs/havok',
  version: '1.3.14',
  license: 'MIT',
  gravityMetersPerSecondSquared: 9.81,
  worldColliderPolicy: 'one static terrain mesh plus bounded low-poly building boxes',
  dynamicGameplayProp: 'fishing-bobber',
  buoyancyModel: 'Archimedean displaced-volume impulse; 1000 kg/m3 water density; 0.05 s maximum integration step; 3x body-weight impulse cap',
  fallback: 'existing deterministic game collision and ground sampling',
  simdRequired: true,
  iosMinimumForWasmSimd: WASM_SIMD_POLICY.iosMinimum,
  simdDetection: WASM_SIMD_POLICY.method,
  simdReference: WASM_SIMD_POLICY.reference,
  wasmLoading: 'npm package + explicit Vite ?url-imported same-origin WASM asset; no CDN',
  staticColliderPerf: 'freezeWorldMatrix + doNotSyncBoundingInfo on owned invisible colliders'
});

function disabledRuntime(reason) {
  const snapshot = Object.freeze({
    state: 'fallback',
    enabled: false,
    backend: 'deterministic-gameplay-collision',
    engine: HAVOK_RUNTIME_POLICY.engine,
    package: HAVOK_RUNTIME_POLICY.package,
    version: HAVOK_RUNTIME_POLICY.version,
    simdSupported: false,
    staticColliderCount: 0,
    buildingColliderCount: 0,
    dynamicBodyCount: 0,
    reason
  });
  return Object.freeze({
    enabled: false,
    snapshot: () => snapshot,
    replaceTerrain: () => false,
    registerWorld: () => snapshot,
    addStaticBox: () => null,
    removeBody: () => false,
    addDynamicSphere: () => null,
    setLinearVelocity: () => false,
    applyImpulse: () => false,
    applyBuoyancy: () => null,
    getBodyState: () => null,
    createCharacterController: () => null,
    dispose() {}
  });
}

/**
 * Initialize Havok without a CDN. The npm package carries the WASM payload into
 * the Vite build. Devices without WebAssembly SIMD keep the existing controller.
 */
export async function createPhysicsRuntime(scene, {
  signal,
  gravity = 9.81,
  maxBuildingColliders = 128
} = {}) {
  if (!scene || typeof scene.enablePhysics !== 'function' ||
      typeof scene.getPhysicsEngine !== 'function') {
    throw new TypeError('a live Babylon scene is required');
  }
  if (!finite(gravity) || gravity < 1 || gravity > 30 ||
      !Number.isSafeInteger(maxBuildingColliders) ||
      maxBuildingColliders < 0 || maxBuildingColliders > 256) {
    throw new RangeError('invalid Havok world limits');
  }
  if (signal?.aborted || scene.isDisposed) return disabledRuntime('initialization-cancelled');
  if (!supportsWasmSimd()) return disabledRuntime('WebAssembly SIMD is unavailable');

  let plugin;
  try {
    // Vite must emit the package WASM as a hashed same-origin asset. Merely
    // marking .wasm as assetsInclude does not copy a package asset unless it is imported.
    // Keep the Node test/runtime path on Emscripten's package-native resolver.
    let havokConfig = {};
    if (typeof window === 'undefined') {
      const [{ createRequire }, { readFile }] = await Promise.all([
        import(/* @vite-ignore */ 'node:module'),
        import(/* @vite-ignore */ 'node:fs/promises'),
      ]);
      const require = createRequire(import.meta.url);
      const wasmPath = require.resolve('@babylonjs/havok/lib/esm/HavokPhysics.wasm');
      havokConfig = { wasmBinary: await readFile(wasmPath) };
    } else {
      const wasmUrl = (await import('@babylonjs/havok/lib/esm/HavokPhysics.wasm?url')).default;
      havokConfig = { locateFile: (file) => file.endsWith('.wasm') ? wasmUrl : file };
    }
    const havok = await HavokPhysics(havokConfig);
    if (signal?.aborted || scene.isDisposed) return disabledRuntime('initialization-cancelled');
    // true = use delta time from the scene (Babylon recommended for games)
    plugin = new HavokPlugin(true, havok);
    const enabled = scene.enablePhysics(new Vector3(0, -gravity, 0), plugin);
    if (enabled === false || !scene.getPhysicsEngine()) {
      throw new Error('Babylon did not create a Physics V2 engine');
    }
  } catch (error) {
    try { scene.disablePhysicsEngine?.(); } catch {}
    return disabledRuntime('Havok initialization failed: ' + String(error?.message || error));
  }

  const records = new Map();
  const characterControllers = new Set();
  let disposed = false;
  let buildingColliderCount = 0;

  function remove(id) {
    const record = records.get(id);
    if (!record) return false;
    records.delete(id);
    try { record.aggregate.dispose(); } catch {}
    if (record.ownedMesh && !record.mesh.isDisposed?.()) {
      try { record.mesh.dispose(false, false); } catch {}
    }
    return true;
  }

  function addAggregate(id, mesh, shapeType, {
    mass = 0,
    friction = 0.82,
    restitution = 0.02,
    linearDamping = 0,
    angularDamping = 0,
    ownedMesh = false
  } = {}) {
    if (disposed || typeof id !== 'string' || !id ||
        !mesh || mesh.isDisposed?.() || !finite(mass) || mass < 0 ||
        !finite(friction) || friction < 0 || friction > 2 ||
        !finite(restitution) || restitution < 0 || restitution > 1) {
      if (ownedMesh && mesh && !mesh.isDisposed?.()) mesh.dispose(false, false);
      return null;
    }
    remove(id);
    try {
      mesh.computeWorldMatrix?.(true);
      if (mass === 0) {
        // Static colliders: WebGL2 best-practice freeze (Babylon optimize scene).
        applyStaticMeshPerf(mesh, {freezeMaterial: false});
      }
      const aggregate = new PhysicsAggregate(mesh, shapeType, {
        mass, friction, restitution, startAsleep: mass === 0
      }, scene);
      if (mass > 0) {
        if (finite(linearDamping)) aggregate.body.setLinearDamping(clamp(linearDamping, 0, 1));
        if (finite(angularDamping)) aggregate.body.setAngularDamping(clamp(angularDamping, 0, 1));
      }
      records.set(id, {aggregate,mesh,ownedMesh,mass});
      return aggregate;
    } catch (error) {
      if (ownedMesh && !mesh.isDisposed?.()) mesh.dispose(false, false);
      throw error;
    }
  }

  function replaceTerrain(mesh) {
    if (!mesh || mesh.isDisposed?.() || mesh.getTotalVertices?.() < 3) {
      remove('world-terrain');
      return false;
    }
    const existing = records.get('world-terrain');
    if (existing?.mesh === mesh) return true;
    applyStaticMeshPerf(mesh, {freezeMaterial: false});
    return Boolean(addAggregate('world-terrain', mesh, PhysicsShapeType.MESH, {
      mass: 0, friction: 0.94, restitution: 0
    }));
  }

  function addStaticBox(id, {
    x = 0, y = 0, z = 0, width = 1, height = 1, depth = 1,
    yaw = 0, pitch = 0, roll = 0, friction = 0.82, restitution = 0.02
  } = {}) {
    if (![x,y,z,width,height,depth,yaw,pitch,roll].every(finite) ||
        width < 0.1 || height < 0.1 || depth < 0.1 ||
        width > 250 || height > 100 || depth > 250 ||
        Math.abs(pitch)>Math.PI/2 || Math.abs(roll)>Math.PI/2) return null;
    const mesh = MeshBuilder.CreateBox('physics-collider-' + id, {
      width, height, depth
    }, scene);
    mesh.position.set(x,y,z);
    mesh.rotation.set(pitch,yaw,roll);
    mesh.isVisible = false;
    mesh.isPickable = false;
    mesh.metadata = {physicsCollider:true,gameArt:true,surveyAuthority:false};
    applyStaticMeshPerf(mesh, {freezeMaterial: false});
    return addAggregate(id, mesh, PhysicsShapeType.BOX, {
      mass: 0, friction, restitution, ownedMesh: true
    });
  }

  function removeBody(id) { return !disposed && remove(id); }

  function addDynamicSphere(id, mesh, {
    mass = 0.18, friction = 0.22, restitution = 0.08,
    linearDamping = 0.48, angularDamping = 0.72,
    buoyancyRadius = null, buoyancyVolumeM3 = null
  } = {}) {
    if (!mesh || mesh.isDisposed?.() || !finite(mass) || mass <= 0 || mass > 100 ||
        (buoyancyRadius !== null && (!finite(buoyancyRadius) || buoyancyRadius <= 0)) ||
        (buoyancyVolumeM3 !== null && (!finite(buoyancyVolumeM3) || buoyancyVolumeM3 <= 0))) return null;
    const aggregate = addAggregate(id, mesh, PhysicsShapeType.SPHERE, {
      mass, friction, restitution, linearDamping, angularDamping
    });
    const record = records.get(id);
    if (record) {
      record.buoyancyRadius = buoyancyRadius;
      record.buoyancyVolumeM3 = buoyancyVolumeM3;
    }
    return aggregate;
  }

  function registerWorld({
    terrainMesh = null,
    buildings = [],
    heightAtLocal = () => 0
  } = {}) {
    replaceTerrain(terrainMesh);
    for (const id of [...records.keys()]) {
      if (id.startsWith('building:')) remove(id);
    }
    buildingColliderCount = 0;
    const candidates = (Array.isArray(buildings) ? buildings : [])
      .filter(item => item && finite(item.centerX) && finite(item.centerZ) &&
        finite(item.width) && finite(item.depth) &&
        item.width >= 3 && item.depth >= 3 &&
        item.width <= 80 && item.depth <= 80)
      .sort((a,b) => Math.hypot(a.centerX,a.centerZ)-Math.hypot(b.centerX,b.centerZ))
      .slice(0,maxBuildingColliders);
    for (const item of candidates) {
      const dimensions = Array.isArray(item.dimensionsMeters) ? item.dimensionsMeters : [];
      const scale = finite(item.scale) ? item.scale : 1;
      const height = clamp((finite(dimensions[1]) ? dimensions[1] : 8) * scale, 3, 42);
      const baseY = Number(heightAtLocal(item.centerX,item.centerZ));
      const y = (finite(baseY) ? baseY : 0) + height / 2;
      const slug = String(item.slug || item.sourceFootprintId || buildingColliderCount).slice(0,80);
      const aggregate = addStaticBox('building:' + slug, {
        x:item.centerX,y,z:item.centerZ,width:item.width,height,depth:item.depth,
        yaw:finite(item.yaw) ? item.yaw : 0,friction:0.88,restitution:0
      });
      if (aggregate) buildingColliderCount++;
    }
    return snapshot();
  }

  function setLinearVelocity(id, velocity) {
    const record = records.get(id);
    if (!record || record.mass <= 0 || ![velocity?.x,velocity?.y,velocity?.z].every(finite)) return false;
    record.aggregate.body.setLinearVelocity(vector(velocity));
    return true;
  }

  function applyImpulse(id, impulse) {
    const record = records.get(id);
    if (!record || record.mass <= 0 || ![impulse?.x,impulse?.y,impulse?.z].every(finite)) return false;
    record.aggregate.body.applyImpulse(vector(impulse),record.mesh.getAbsolutePosition());
    return true;
  }

  function applyBuoyancy(id, waterSurfaceY, deltaSeconds, {
    waterDensity = 1000, horizontalDrag = 1.2, maxBuoyancyMultiplier = 3
  } = {}) {
    const record = records.get(id);
    if (!record || record.mass <= 0 || !finite(waterSurfaceY) ||
        !finite(deltaSeconds) || deltaSeconds < 0 ||
        !finite(horizontalDrag) || horizontalDrag < 0) return null;
    const bounds = record.mesh.getBoundingInfo?.()?.boundingBox?.extendSize;
    const radius = record.buoyancyRadius ?? Math.max(bounds?.x ?? 0, bounds?.y ?? 0, bounds?.z ?? 0);
    if (!finite(radius) || radius <= 0) return null;
    const volumeM3 = record.buoyancyVolumeM3 ?? (4 / 3) * Math.PI * radius ** 3;
    const position = record.mesh.getAbsolutePosition();
    const result = computeBuoyancyImpulse({
      mass:record.mass, radius, volumeM3, waterSurfaceY, centerY:position.y,
      deltaSeconds, waterDensity, gravity, maxBuoyancyMultiplier
    });
    if (result.impulseY > 0) {
      record.aggregate.body.applyImpulse(new Vector3(0, result.impulseY, 0), position);
    }
    const velocity = record.aggregate.body.getLinearVelocity();
    const damping = clamp(horizontalDrag * result.deltaSeconds, 0, 1);
    record.aggregate.body.setLinearVelocity(new Vector3(
      velocity.x * (1 - damping), velocity.y, velocity.z * (1 - damping)
    ));
    return Object.freeze({...result, applied:true});
  }

  function getBodyState(id) {
    const record = records.get(id);
    if (!record || record.mass <= 0) return null;
    const position = record.mesh.getAbsolutePosition();
    const velocity = record.aggregate.body.getLinearVelocity();
    return Object.freeze({
      position:Object.freeze({x:position.x,y:position.y,z:position.z}),
      velocity:Object.freeze({x:velocity.x,y:velocity.y,z:velocity.z})
    });
  }

  /** Create Babylon's swept-capsule Physics V2 controller. Positions are capsule-center world coordinates. */
  function createCharacterController(position, {
    capsuleHeight = 3,
    capsuleRadius = 0.8
  } = {}) {
    if (disposed || ![position?.x,position?.y,position?.z].every(finite) ||
        !finite(capsuleHeight) || capsuleHeight < 1.2 || capsuleHeight > 4 ||
        !finite(capsuleRadius) || capsuleRadius < 0.2 || capsuleRadius > 1.2 ||
        capsuleHeight < capsuleRadius * 2) return null;
    let controller = new PhysicsCharacterController(vector(position), {
      capsuleHeight, capsuleRadius
    }, scene);
    let controllerDisposed = false;
    const stepHeight = 0.32;
    controller.maxSlopeCosine = Math.cos(38 * Math.PI / 180);
    controller.maxCastIterations = 12;
    const readPosition = () => {
      const p = controller.getPosition();
      return Object.freeze({x:p.x,y:p.y,z:p.z});
    };
    const moveBy = displacement => {
      if (disposed || controllerDisposed ||
          ![displacement?.x,displacement?.y,displacement?.z].every(finite)) return null;
      const before=controller.getPosition().clone();
      controller.moveWithCollisions(vector(displacement));
      const afterInitial=controller.getPosition().clone();
      let after=afterInitial;
      const requested=Math.hypot(displacement.x,displacement.z);
      const moved=Math.hypot(after.x-before.x,after.z-before.z);
      // A short vertical-clearance retry lets the capsule step onto low curbs/thresholds.
      // Tall walls/buildings remain blocking; this is an arcade game step height, not a code-compliance value.
      if(requested>.05 && moved<requested*.75 && Math.abs(displacement.y)<.06){
        controller.setPosition(afterInitial);
        controller.moveWithCollisions(new Vector3(0,stepHeight,0));
        const raised=controller.getPosition();
        if(raised.y>=before.y+stepHeight*.72){
          controller.moveWithCollisions(new Vector3(displacement.x,0,displacement.z));
          controller.moveWithCollisions(new Vector3(0,-stepHeight-.06,0));
          after=controller.getPosition();
          const stepped=Math.hypot(after.x-before.x,after.z-before.z);
          if(stepped>moved+.03)return readPosition();
        }
        controller.setPosition(before);
      }
      return readPosition();
    };
    const teleportTo = target => {
      if (disposed || controllerDisposed ||
          ![target?.x,target?.y,target?.z].every(finite)) return null;
      controller.setPosition(vector(target));
      return readPosition();
    };
    const handle = Object.freeze({
      moveBy,
      teleportTo,
      getPosition: readPosition,
      // The controller keeps the capsule this far above a supporting surface;
      // the game needs the real value so its vertical target never fights it.
      keepDistance: controller.keepDistance,
      dispose() {
        if (controllerDisposed) return;
        controllerDisposed = true;
        characterControllers.delete(handle);
        controller.dispose();
      }
    });
    characterControllers.add(handle);
    return handle;
  }

  function snapshot() {
    let staticColliderCount = 0, dynamicBodyCount = 0;
    for (const record of records.values()) {
      if (record.mass > 0) dynamicBodyCount++;
      else staticColliderCount++;
    }
    return Object.freeze({
      state:'enabled',
      enabled:true,
      backend:'Havok Physics V2',
      engine:HAVOK_RUNTIME_POLICY.engine,
      package:HAVOK_RUNTIME_POLICY.package,
      version:HAVOK_RUNTIME_POLICY.version,
      license:HAVOK_RUNTIME_POLICY.license,
      simdSupported:true,
      gravityY:-gravity,
      staticColliderCount,
      buildingColliderCount,
      dynamicBodyCount,
      characterControllerCount:characterControllers.size,
      characterCapsule:{height:3,radius:.8,maxSlopeDegrees:38,stepHeightMeters:.32},
      worldColliderPolicy:HAVOK_RUNTIME_POLICY.worldColliderPolicy,
      wasmLoading:HAVOK_RUNTIME_POLICY.wasmLoading,
      staticColliderPerf:HAVOK_RUNTIME_POLICY.staticColliderPerf,
      fallback:HAVOK_RUNTIME_POLICY.fallback
    });
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    for (const controller of [...characterControllers]) controller.dispose();
    for (const id of [...records.keys()]) remove(id);
    try { scene.disablePhysicsEngine?.(); } catch {}
  }

  return Object.freeze({
    enabled:true,
    snapshot,
    replaceTerrain,
    registerWorld,
    addStaticBox,
    removeBody,
    addDynamicSphere,
    setLinearVelocity,
    applyImpulse,
    applyBuoyancy,
    getBodyState,
    createCharacterController,
    dispose
  });
}
