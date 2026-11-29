import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';

export interface FloatingOriginOptions {
  /** Recentering threshold in meters from origin (default 2 km). */
  thresholdMeters?: number;
  scene: Scene;
  /** Root node that holds world content (terrain, props, characters). */
  worldRoot: TransformNode;
}

/**
 * Large-world floating origin: recenters the world root so GPU 32-bit floats
 * stay near the origin and physics/rendering avoid jitter past multi-km travel.
 */
export class FloatingOrigin {
  private readonly threshold: number;
  private readonly worldRoot: TransformNode;
  private readonly scene: Scene;
  private readonly absoluteOrigin = new Vector3(0, 0, 0);
  private readonly _scratch = new Vector3();

  constructor(options: FloatingOriginOptions) {
    this.scene = options.scene;
    this.worldRoot = options.worldRoot;
    this.threshold = options.thresholdMeters ?? 2000;
    if (!(this.threshold > 100 && this.threshold < 50_000)) {
      throw new RangeError('FloatingOrigin threshold must be between 100 and 50000 meters');
    }
  }

  /** Absolute world position = local + accumulated origin shift. */
  getAbsoluteOrigin(): Vector3 {
    return this.absoluteOrigin.clone();
  }

  localToAbsolute(local: Vector3, out = new Vector3()): Vector3 {
    return out.copyFrom(local).addInPlace(this.absoluteOrigin);
  }

  absoluteToLocal(absolute: Vector3, out = new Vector3()): Vector3 {
    return out.copyFrom(absolute).subtractInPlace(this.absoluteOrigin);
  }

  /**
   * Call each frame with the focus point in local (root-relative) space.
   * When |focus| exceeds threshold, shift world root and report delta.
   */
  update(focusLocal: Vector3): { recentered: boolean; delta: Vector3 } {
    const mag = Math.hypot(focusLocal.x, focusLocal.z);
    if (mag < this.threshold) {
      return { recentered: false, delta: Vector3.Zero() };
    }

    const delta = this._scratch.copyFrom(focusLocal);
    delta.y = 0;

    this.absoluteOrigin.addInPlace(delta);
    this.worldRoot.position.subtractInPlace(delta);

    // Nudge active cameras so the view does not jump.
    for (const camera of this.scene.cameras) {
      camera.position.subtractInPlace(delta);
      if ('target' in camera && camera.target instanceof Vector3) {
        camera.target.subtractInPlace(delta);
      }
    }

    return { recentered: true, delta: delta.clone() };
  }

  dispose(): void {
    // TransformNode ownership stays with the scene graph owner.
  }
}
