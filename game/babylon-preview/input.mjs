/**
 * One input abstraction (v57 pollInput, ported): keyboard WASD/arrows,
 * D-pad, floating joystick and gamepad all write the same object;
 * gameplay reads only this. Injectable sources keep it unit-testable.
 * Keys: W/S throttle & brake, A/D steer, Shift sprint, Space handbrake /
 * jump, E interact, Q Scout come, R return to road, 1/2/3 modes.
 */
export const JOYSTICK = Object.freeze({radiusPx: 55, deadZone: 0.12, sprintEdge: 0.92});

export function createInput({getGamepads = null, keyMap = null} = {}) {
  const keys = new Set();
  const pad = {f: false, b: false, l: false, r: false};
  const joy = {id: null, x: 0, y: 0, cx: 0, cy: 0};
  const padPrev = {a: false, x: false};
  let touchRun = false, touchBrake = false;
  let dialogueOpen = false;
  const input = {moveX: 0, moveY: 0, sprint: false, throttle: 0, brake: 0, steer: 0, hand: false};
  const remap = keyMap || {};
  const key = (name) => remap[name] || name;

  function keyDown(code) { keys.add(String(code).toLowerCase()); }
  function keyUp(code) { keys.delete(String(code).toLowerCase()); }
  function clearAll() {
    keys.clear();
    pad.f = pad.b = pad.l = pad.r = false;
    touchRun = false; touchBrake = false;
    joy.id = null; joy.x = 0; joy.y = 0;
  }
  function setPadButton(name, on) { if (name in pad) pad[name] = !!on; }
  function setTouchRun(on) { touchRun = !!on; }
  function setTouchBrake(on) { touchBrake = !!on; }
  function setDialogueOpen(on) { dialogueOpen = !!on; }
  function joystickStart(pointerId, x, y) {
    joy.id = pointerId; joy.cx = x; joy.cy = y; joy.x = 0; joy.y = 0;
  }
  function joystickMove(pointerId, x, y) {
    if (pointerId !== joy.id) return false;
    let dx = x - joy.cx, dy = y - joy.cy;
    const len = Math.hypot(dx, dy), max = JOYSTICK.radiusPx;
    if (len > max) { dx *= max / len; dy *= max / len; }
    joy.x = dx / max; joy.y = -dy / max;
    return true;
  }
  function joystickEnd(pointerId) {
    if (pointerId !== joy.id) return false;
    joy.id = null; joy.x = 0; joy.y = 0;
    return true;
  }
  /** Pointer capture bookkeeping: returns true when this pointer owns the joystick. */
  function ownsPointer(pointerId) { return joy.id === pointerId; }

  function poll({mode = 'walk', onJumpBuffer = null, onInteract = null, onScoutCome = null, onLook = null} = {}) {
    const has = (k) => keys.has(key(k));
    const f = (has('w') || has('arrowup') || pad.f) ? 1 : 0;
    const bk = (has('s') || has('arrowdown') || pad.b) ? 1 : 0;
    const lf = (has('a') || has('arrowleft') || pad.l) ? 1 : 0;
    const rt = (has('d') || has('arrowright') || pad.r) ? 1 : 0;
    input.moveX = rt - lf; input.moveY = f - bk;
    input.sprint = !!(has('shift') || touchRun);
    input.throttle = f; input.brake = bk; input.steer = lf - rt;
    input.hand = !!(has(' ') || touchBrake);
    if (joy.id !== null) {
      input.moveX = joy.x; input.moveY = joy.y;
      if (Math.hypot(joy.x, joy.y) > JOYSTICK.sprintEdge) input.sprint = true;
      input.throttle = Math.max(0, joy.y); input.brake = Math.max(0, -joy.y);
      input.steer = -joy.x;
    }
    try {
      const gps = typeof getGamepads === 'function' ? getGamepads() : [];
      for (const gp of gps || []) {
        if (!gp || !gp.connected) continue;
        const ax = gp.axes?.[0] || 0, ay = gp.axes?.[1] || 0;
        if (Math.hypot(ax, ay) > 0.18) {
          input.moveX = ax; input.moveY = -ay;
          input.steer = -ax; input.throttle = Math.max(0, -ay); input.brake = Math.max(0, ay);
        }
        const lx = gp.axes?.[2] || 0, ly = gp.axes?.[3] || 0;
        if (Math.abs(lx) > 0.2 || Math.abs(ly) > 0.2) {
          if (typeof onLook === 'function') onLook(lx, ly);
        }
        const btn = (i) => !!(gp.buttons?.[i]?.pressed);
        if (btn(4)) input.sprint = true; // LB sprint
        if (btn(1)) input.hand = true; // B handbrake
        if (gp.buttons?.[7]) input.throttle = Math.max(input.throttle, gp.buttons[7].value || 0); // RT
        if (gp.buttons?.[6]) input.brake = Math.max(input.brake, gp.buttons[6].value || 0); // LT
        if (btn(0) && !padPrev.a && mode === 'walk' && onJumpBuffer) onJumpBuffer(); // A jump
        if (btn(2) && !padPrev.x && onInteract) onInteract(); // X interact
        padPrev.a = btn(0); padPrev.x = btn(2);
        break;
      }
    } catch { /* no gamepad available */ }
    if (dialogueOpen) {
      input.moveX = 0; input.moveY = 0; input.throttle = 0; input.brake = 0;
    }
    return input;
  }
  return Object.freeze({
    input, keys, pad, joy,
    keyDown, keyUp, clearAll, setPadButton, setTouchRun, setTouchBrake,
    setDialogueOpen, joystickStart, joystickMove, joystickEnd, ownsPointer, poll,
  });
}
