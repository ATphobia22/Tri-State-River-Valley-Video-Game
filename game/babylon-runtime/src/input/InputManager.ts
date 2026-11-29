import type { Scene } from '@babylonjs/core/scene';
import { KeyboardEventTypes } from '@babylonjs/core/Events/keyboardEvents';

export type SemanticAction =
  | 'Move'
  | 'Jump'
  | 'Sprint'
  | 'Interact'
  | 'PrimaryAction'
  | 'Pause';

export interface MoveVector {
  x: number;
  z: number;
}

export interface InputFrame {
  move: MoveVector;
  lookDelta: { x: number; y: number };
  jumpPressed: boolean;
  sprint: boolean;
  interactPressed: boolean;
  primaryPressed: boolean;
  pausePressed: boolean;
}

const KEY_MAP: Record<string, SemanticAction | 'MoveForward' | 'MoveBack' | 'MoveLeft' | 'MoveRight'> = {
  KeyW: 'MoveForward',
  KeyS: 'MoveBack',
  KeyA: 'MoveLeft',
  KeyD: 'MoveRight',
  ArrowUp: 'MoveForward',
  ArrowDown: 'MoveBack',
  ArrowLeft: 'MoveLeft',
  ArrowRight: 'MoveRight',
  Space: 'Jump',
  ShiftLeft: 'Sprint',
  ShiftRight: 'Sprint',
  KeyE: 'Interact',
  Mouse0: 'PrimaryAction',
  Escape: 'Pause',
  KeyP: 'Pause',
};

/**
 * Unified keyboard + pointer + gamepad semantic actions for River Valley.
 * Touch virtual sticks can feed setVirtualMove() from the HUD layer.
 */
export class InputManager {
  private readonly keys = new Set<string>();
  private readonly pressedOnce = new Set<SemanticAction>();
  private lookX = 0;
  private lookY = 0;
  private virtualMove: MoveVector = { x: 0, z: 0 };
  private pointerLocked = false;
  private disposed = false;
  private readonly onKey: (evt: { type: number; event: KeyboardEvent }) => void;
  private readonly onMouse: (evt: MouseEvent) => void;
  private readonly onBlur: () => void;

  constructor(
    private readonly scene: Scene,
    private readonly canvas: HTMLCanvasElement,
  ) {
    this.onKey = (evt) => {
      if (this.disposed) return;
      const code = evt.event.code;
      if (evt.type === KeyboardEventTypes.KEYDOWN) {
        this.keys.add(code);
        const action = KEY_MAP[code];
        if (action === 'Jump' || action === 'Interact' || action === 'PrimaryAction' || action === 'Pause') {
          this.pressedOnce.add(action);
        }
      } else if (evt.type === KeyboardEventTypes.KEYUP) {
        this.keys.delete(code);
      }
    };
    this.scene.onKeyboardObservable.add(this.onKey);

    this.onMouse = (evt) => {
      if (this.disposed || !this.pointerLocked) return;
      this.lookX += evt.movementX;
      this.lookY += evt.movementY;
    };
    this.canvas.addEventListener('mousemove', this.onMouse);

    this.canvas.addEventListener('click', () => {
      if (!document.pointerLockElement) {
        void this.canvas.requestPointerLock?.();
      }
    });

    document.addEventListener('pointerlockchange', () => {
      this.pointerLocked = document.pointerLockElement === this.canvas;
    });

    this.onBlur = () => this.keys.clear();
    window.addEventListener('blur', this.onBlur);
  }

  setVirtualMove(x: number, z: number): void {
    const len = Math.hypot(x, z);
    if (len > 1) {
      this.virtualMove = { x: x / len, z: z / len };
    } else {
      this.virtualMove = { x, z };
    }
  }

  private gamepadMove(): MoveVector {
    const pads = navigator.getGamepads?.() ?? [];
    for (const pad of pads) {
      if (!pad) continue;
      const dead = 0.18;
      let x = pad.axes[0] ?? 0;
      let z = -(pad.axes[1] ?? 0);
      if (Math.abs(x) < dead) x = 0;
      if (Math.abs(z) < dead) z = 0;
      const len = Math.hypot(x, z);
      if (len > 1) {
        x /= len;
        z /= len;
      }
      if (pad.buttons[0]?.pressed) this.pressedOnce.add('Jump');
      if (pad.buttons[2]?.pressed) this.pressedOnce.add('Interact');
      if ((pad.buttons[7]?.value ?? 0) > 0.4) this.pressedOnce.add('PrimaryAction');
      if (pad.buttons[9]?.pressed) this.pressedOnce.add('Pause');
      return { x, z };
    }
    return { x: 0, z: 0 };
  }

  sample(): InputFrame {
    let x = this.virtualMove.x;
    let z = this.virtualMove.z;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) z += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) z -= 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) x -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) x += 1;
    const gp = this.gamepadMove();
    x += gp.x;
    z += gp.z;
    const len = Math.hypot(x, z);
    if (len > 1) {
      x /= len;
      z /= len;
    }

    const frame: InputFrame = {
      move: { x, z },
      lookDelta: { x: this.lookX, y: this.lookY },
      jumpPressed: this.pressedOnce.has('Jump'),
      sprint: this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'),
      interactPressed: this.pressedOnce.has('Interact'),
      primaryPressed: this.pressedOnce.has('PrimaryAction'),
      pausePressed: this.pressedOnce.has('Pause'),
    };
    this.lookX = 0;
    this.lookY = 0;
    this.pressedOnce.clear();
    return frame;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.scene.onKeyboardObservable.removeCallback(this.onKey);
    this.canvas.removeEventListener('mousemove', this.onMouse);
    window.removeEventListener('blur', this.onBlur);
    this.keys.clear();
  }
}
