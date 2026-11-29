import HavokPhysics from '@babylonjs/havok';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { HavokPlugin } from '@babylonjs/core/Physics/v2/Plugins/havokPlugin';
import type { Scene } from '@babylonjs/core/scene';
import type { IPhysicsEngine } from '@babylonjs/core/Physics/IPhysicsEngine';

/** Feature-level WASM SIMD probe (no UA sniffing). */
const SIMD_PROBE = new Uint8Array([
  0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00, 0x01, 0x05, 0x01, 0x60, 0x00, 0x01, 0x7b, 0x03,
  0x02, 0x01, 0x00, 0x0a, 0x16, 0x01, 0x14, 0x00, 0xfd, 0x0c, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
  0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x0b,
]);

export const COLLISION_LAYER = Object.freeze({
  WORLD: 1,
  PLAYER: 2,
  WATER_TRIGGER: 4,
  INTERACTABLE: 8,
  WILDLIFE: 16,
});

export interface HavokBootstrapResult {
  enabled: boolean;
  plugin: HavokPlugin | null;
  engine: IPhysicsEngine | null;
  reason?: string;
  dispose: () => void;
}

export function supportsWasmSimd(wasm: typeof WebAssembly = globalThis.WebAssembly): boolean {
  try {
    return typeof wasm?.validate === 'function' && wasm.validate(SIMD_PROBE);
  } catch {
    return false;
  }
}

/**
 * Local npm-bundled Havok WASM only — zero CDN fetches.
 * Fixed 60 Hz sub-step when engine is live.
 */
export async function bootstrapHavok(
  scene: Scene,
  options: { gravity?: number; signal?: AbortSignal; subTimeStepMs?: number } = {},
): Promise<HavokBootstrapResult> {
  const gravity = options.gravity ?? 9.81;
  const subTimeStepMs = options.subTimeStepMs ?? 1000 / 60;

  const disabled = (reason: string): HavokBootstrapResult => ({
    enabled: false,
    plugin: null,
    engine: null,
    reason,
    dispose: () => undefined,
  });

  if (options.signal?.aborted || scene.isDisposed) {
    return disabled('initialization-cancelled');
  }
  if (!supportsWasmSimd()) {
    return disabled('WebAssembly SIMD is unavailable');
  }

  try {
    const havok = await HavokPhysics();
    if (options.signal?.aborted || scene.isDisposed) {
      return disabled('initialization-cancelled');
    }
    const plugin = new HavokPlugin(true, havok);
    const ok = scene.enablePhysics(new Vector3(0, -gravity, 0), plugin);
    const physicsEngine = scene.getPhysicsEngine();
    if (ok === false || !physicsEngine) {
      throw new Error('Babylon did not create a Physics V2 engine');
    }
    physicsEngine.setSubTimeStep(subTimeStepMs);

    let disposed = false;
    return {
      enabled: true,
      plugin,
      engine: physicsEngine,
      dispose: () => {
        if (disposed) return;
        disposed = true;
        try {
          scene.disablePhysicsEngine();
        } catch {
          /* scene may already be disposed */
        }
      },
    };
  } catch (error) {
    try {
      scene.disablePhysicsEngine();
    } catch {
      /* ignore */
    }
    return disabled(`Havok initialization failed: ${String((error as Error)?.message || error)}`);
  }
}
