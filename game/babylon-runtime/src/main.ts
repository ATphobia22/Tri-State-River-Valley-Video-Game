import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import '@babylonjs/core/Physics/joinedPhysicsEngineComponent';

import { EngineManager } from './engine/EngineManager';
import { bootstrapHavok } from './physics/HavokBootstrap';
import { FloatingOrigin } from './world/FloatingOrigin';
import { InputManager } from './input/InputManager';

async function boot(): Promise<void> {
  const canvas = document.getElementById('river-world') as HTMLCanvasElement | null;
  const status = document.getElementById('status');
  if (!canvas) throw new Error('#river-world canvas missing');

  const manager = await EngineManager.create({
    canvas,
    preferWebGPU: true,
    antialias: true,
    maxHardwareScaling: 2,
  });

  const scene = manager.scene;
  const worldRoot = new TransformNode('world-root', scene);
  const floating = new FloatingOrigin({ scene, worldRoot, thresholdMeters: 2000 });

  const camera = new ArcRotateCamera(
    'river-cam',
    Math.PI / 3,
    1.1,
    40,
    new Vector3(0, 2, 0),
    scene,
  );
  camera.attachControl(canvas, true);
  camera.lowerRadiusLimit = 8;
  camera.upperRadiusLimit = 120;
  camera.parent = worldRoot;

  const hemi = new HemisphericLight('hemi', new Vector3(0, 1, 0), scene);
  hemi.intensity = 0.7;
  const sun = new DirectionalLight('sun', new Vector3(-0.45, -1, -0.3), scene);
  sun.position = new Vector3(40, 80, 30);
  sun.intensity = 1.6;

  const ground = MeshBuilder.CreateGround('terrain-proxy', { width: 200, height: 200, subdivisions: 64 }, scene);
  ground.parent = worldRoot;
  const groundMat = new StandardMaterial('terrain-mat', scene);
  groundMat.diffuseColor = new Color3(0.28, 0.42, 0.24);
  groundMat.specularColor = new Color3(0.05, 0.05, 0.05);
  ground.material = groundMat;
  ground.freezeWorldMatrix();

  const physics = await bootstrapHavok(scene, { gravity: 9.81, subTimeStepMs: 1000 / 60 });
  const input = new InputManager(scene, canvas);

  if (status) {
    status.textContent =
      `River Valley · ${manager.backend.toUpperCase()} · Havok ${
        physics.enabled ? 'on' : 'fallback'
      }${physics.reason ? ` (${physics.reason})` : ''}`;
  }

  manager.setPhase('Gameplay');
  manager.startRenderLoop(() => {
    const frame = input.sample();
    if (frame.pausePressed) {
      manager.setPhase(manager.getPhase() === 'Paused' ? 'Gameplay' : 'Paused');
    }
    const focus = camera.position;
    floating.update(focus);
  });

  window.addEventListener(
    'pagehide',
    () => {
      input.dispose();
      physics.dispose();
      floating.dispose();
      manager.dispose();
    },
    { once: true },
  );

  (window as unknown as { __RIVER_RUNTIME_QA__?: unknown }).__RIVER_RUNTIME_QA__ = {
    engine: manager.snapshot(),
    physics: { enabled: physics.enabled, reason: physics.reason ?? null },
    backend: manager.backend,
  };
}

void boot().catch((error) => {
  const status = document.getElementById('status');
  if (status) status.textContent = String((error as Error)?.message || error);
  console.error(error);
});
