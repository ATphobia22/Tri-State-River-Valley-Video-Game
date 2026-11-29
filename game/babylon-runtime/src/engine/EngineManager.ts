import { Engine } from '@babylonjs/core/Engines/engine';
import { WebGPUEngine } from '@babylonjs/core/Engines/webgpuEngine';
import type { AbstractEngine } from '@babylonjs/core/Engines/abstractEngine';
import { Scene } from '@babylonjs/core/scene';
import { Color4 } from '@babylonjs/core/Maths/math.color';

export type RenderBackend = 'webgpu' | 'webgl2';

export type GamePhase = 'Boot' | 'Title' | 'Gameplay' | 'Cutscene' | 'Paused';

export interface EngineManagerOptions {
  canvas: HTMLCanvasElement;
  preferWebGPU?: boolean;
  antialias?: boolean;
  /** Clamps devicePixelRatio hardware scaling (1 = native, higher = lower res). */
  maxHardwareScaling?: number;
  clearColor?: Color4;
}

export interface EngineManagerSnapshot {
  backend: RenderBackend;
  phase: GamePhase;
  hardwareScaling: number;
  paused: boolean;
  disposed: boolean;
}

/**
 * WebGPU-first bootstrap with seamless WebGL2 fallback.
 * Scene is created only after the engine backend is selected.
 */
export class EngineManager {
  readonly canvas: HTMLCanvasElement;
  readonly engine: AbstractEngine;
  readonly scene: Scene;
  readonly backend: RenderBackend;

  private phase: GamePhase = 'Boot';
  private disposed = false;
  private paused = false;
  private readonly maxHardwareScaling: number;
  private resizeHandler: (() => void) | null = null;
  private visibilityHandler: (() => void) | null = null;
  private renderLoop: (() => void) | null = null;

  private constructor(
    canvas: HTMLCanvasElement,
    engine: AbstractEngine,
    backend: RenderBackend,
    maxHardwareScaling: number,
    clearColor: Color4,
  ) {
    this.canvas = canvas;
    this.engine = engine;
    this.backend = backend;
    this.maxHardwareScaling = maxHardwareScaling;
    this.scene = new Scene(engine);
    this.scene.clearColor = clearColor;
    this.applyHardwareScaling();
    this.attachLifecycle();
  }

  static async create(options: EngineManagerOptions): Promise<EngineManager> {
    const canvas = options.canvas;
    if (!(canvas instanceof HTMLCanvasElement)) {
      throw new TypeError('EngineManager requires an HTMLCanvasElement');
    }
    const preferWebGPU = options.preferWebGPU !== false;
    const antialias = options.antialias !== false;
    const maxHardwareScaling = options.maxHardwareScaling ?? 2;
    const clearColor = options.clearColor ?? new Color4(0.49, 0.66, 0.71, 1);

    let engine: AbstractEngine;
    let backend: RenderBackend;

    if (preferWebGPU && (await WebGPUEngine.IsSupportedAsync)) {
      const webgpu = new WebGPUEngine(canvas, {
        antialias,
        adaptToDeviceRatio: true,
      });
      await webgpu.initAsync();
      engine = webgpu;
      backend = 'webgpu';
    } else {
      const gl =
        canvas.getContext('webgl2', {
          antialias,
          alpha: false,
          powerPreference: 'high-performance',
          preserveDrawingBuffer: false,
          stencil: true,
        }) ?? null;
      if (!gl) {
        throw new Error('WebGL2 unavailable and WebGPU unsupported');
      }
      engine = new Engine(canvas, antialias, {
        preserveDrawingBuffer: false,
        stencil: true,
        disableWebGL2Support: false,
        audioEngine: false,
      });
      if (engine.webGLVersion !== 2) {
        engine.dispose();
        throw new Error('WebGL2 context required for River Valley production fallback');
      }
      backend = 'webgl2';
    }

    return new EngineManager(canvas, engine, backend, maxHardwareScaling, clearColor);
  }

  setPhase(next: GamePhase): void {
    if (this.disposed) return;
    this.phase = next;
    if (next === 'Paused') this.pause();
    else if (this.paused && (next === 'Gameplay' || next === 'Title' || next === 'Cutscene')) {
      this.resume();
    }
  }

  getPhase(): GamePhase {
    return this.phase;
  }

  startRenderLoop(onFrame?: (scene: Scene, engine: AbstractEngine) => void): void {
    if (this.disposed) return;
    this.renderLoop = () => {
      if (this.paused || this.disposed) return;
      onFrame?.(this.scene, this.engine);
      this.scene.render();
    };
    this.engine.runRenderLoop(this.renderLoop);
  }

  pause(): void {
    this.paused = true;
  }

  resume(): void {
    if (this.disposed) return;
    this.paused = false;
  }

  private applyHardwareScaling(): void {
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    const scale = Math.min(this.maxHardwareScaling, Math.max(1, dpr > 2 ? dpr / 2 : 1));
    this.engine.setHardwareScalingLevel(scale);
  }

  private attachLifecycle(): void {
    this.resizeHandler = () => {
      if (this.disposed) return;
      this.engine.resize();
      this.applyHardwareScaling();
    };
    window.addEventListener('resize', this.resizeHandler);

    this.visibilityHandler = () => {
      if (this.disposed) return;
      if (document.hidden) {
        if (this.phase === 'Gameplay') this.setPhase('Paused');
        else this.pause();
      } else if (this.phase === 'Paused') {
        this.setPhase('Gameplay');
      } else {
        this.resume();
      }
    };
    document.addEventListener('visibilitychange', this.visibilityHandler);
  }

  snapshot(): EngineManagerSnapshot {
    return {
      backend: this.backend,
      phase: this.phase,
      hardwareScaling: this.engine.getHardwareScalingLevel(),
      paused: this.paused,
      disposed: this.disposed,
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.resizeHandler) window.removeEventListener('resize', this.resizeHandler);
    if (this.visibilityHandler) {
      document.removeEventListener('visibilitychange', this.visibilityHandler);
    }
    this.engine.stopRenderLoop();
    this.scene.dispose();
    this.engine.dispose();
    this.resizeHandler = null;
    this.visibilityHandler = null;
    this.renderLoop = null;
  }
}
