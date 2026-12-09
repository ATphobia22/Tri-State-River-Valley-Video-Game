/**
 * Walk + Drive steppers, ported from v57 stepPawn (pure, engine-free).
 * Ground height comes from the caller-supplied sampler — Phase 1's
 * analytic DEM sampler (mv-data.mjs), never physics-derived placement.
 * The hero's collision body is the kinematic Havok capsule (see
 * tuning.mjs CHARACTER_CAPSULE); these steppers move the pawn/vehicle
 * state that the capsule is driven from.
 */
import {WALK, JUMP, DRIVE, CAMERA, WORLD_BOUNDS} from './tuning.mjs';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export function createPawn(x = 25.5, z = 464.5, heading = 0.68) {
  return {
    x, z, heading, pitch: -0.02, eyeY: 0,
    vx: 0, vz: 0, bobPhase: 0, bobAmp: 0,
    jumpY: 0, jumpV: 0, grounded: true, coyote: 0, jumpBuffer: 0, landDip: 0,
  };
}
export function createVehicle(x = 60, z = 470) {
  return {
    x, z, heading: 0, speed: 0, steer: 0, wheelSpin: 0, roll: 0, pitchBody: 0,
    bounce: 0, braking: false, vx: 0, vz: 0,
  };
}

/** One walk frame. Returns {events} — events may include 'step' (footstep
 * audio), 'land'. groundFt(x,z) returns DEM feet for slope resistance. */
export function stepWalk(pawn, input, dt, {groundFt, resolveCollision, camSpeedMul = 1} = {}) {
  const events = [];
  const running = input.sprint;
  const sp = WALK.speedMs * camSpeedMul * (running ? WALK.sprintMultiplier : 1);
  const mz = input.moveY, mx = input.moveX;
  const sh = Math.sin(pawn.heading), ch = Math.cos(pawn.heading);
  let wishX = 0, wishZ = 0;
  if (mz || mx) {
    const wl = Math.max(1, Math.hypot(mz, mx));
    wishX = (sh * mz + ch * mx) / wl * sp;
    wishZ = (ch * mz - sh * mx) / wl * sp;
    if (typeof groundFt === 'function') {
      const aheadFt = groundFt(pawn.x + wishX * 0.4, pawn.z + wishZ * 0.4);
      const hereFt = groundFt(pawn.x, pawn.z);
      const slopeK = clamp(1 - (aheadFt - hereFt) * WALK.slopeResistance, WALK.slopeClampMin, WALK.slopeClampMax);
      wishX *= slopeK; wishZ *= slopeK;
    }
  }
  const accel = ((mz || mx) ? WALK.accel : WALK.decel) * (pawn.grounded ? 1 : WALK.airControl);
  const ak = 1 - Math.exp(-accel * dt);
  pawn.vx += (wishX - pawn.vx) * ak;
  pawn.vz += (wishZ - pawn.vz) * ak;
  pawn.x += pawn.vx * dt; pawn.z += pawn.vz * dt;
  pawn.x = clamp(pawn.x, -WORLD_BOUNDS.x, WORLD_BOUNDS.x);
  pawn.z = clamp(pawn.z, WORLD_BOUNDS.zMin, WORLD_BOUNDS.zMax);
  if (typeof resolveCollision === 'function') {
    const hit = resolveCollision(pawn.x, pawn.z, WALK.resolveRadiusM);
    if (hit[2] > 0) {
      pawn.x = hit[0]; pawn.z = hit[1];
      if (hit[2] > WALK.scrapeThresholdM) { pawn.vx *= WALK.scrapeSlowdown; pawn.vz *= WALK.scrapeSlowdown; }
    }
  }
  const speedNow = Math.hypot(pawn.vx, pawn.vz);
  pawn.bobAmp += (((speedNow > 0.6 && pawn.grounded) ? clamp(speedNow / 9, 0.3, 1.4) : 0) - pawn.bobAmp) * Math.min(1, dt * 6);
  if (speedNow > 0.6 && pawn.grounded) {
    const prevBob = Math.sin(pawn.bobPhase);
    pawn.bobPhase += dt * speedNow * 1.55;
    if (prevBob > 0 && Math.sin(pawn.bobPhase) <= 0) events.push('step');
  }
  pawn.coyote = pawn.grounded ? JUMP.coyoteSeconds : Math.max(0, pawn.coyote - dt);
  pawn.jumpBuffer = Math.max(0, pawn.jumpBuffer - dt);
  if (pawn.jumpBuffer > 0 && (pawn.grounded || pawn.coyote > 0)) {
    pawn.jumpBuffer = 0; pawn.coyote = 0; pawn.grounded = false; pawn.jumpV = JUMP.velocity;
  }
  if (!pawn.grounded || pawn.jumpY > 0) {
    pawn.jumpV -= (pawn.jumpV > 0 ? JUMP.gravityUp : JUMP.gravityDown) * dt;
    pawn.jumpY += pawn.jumpV * dt;
    if (pawn.jumpY <= 0) {
      pawn.jumpY = 0; pawn.jumpV = 0;
      if (!pawn.grounded) { pawn.landDip = 1; events.push('land'); }
      pawn.grounded = true;
    }
  }
  pawn.landDip = Math.max(0, pawn.landDip - dt * JUMP.landDipDecay);
  return {
    events,
    fov: (running && speedNow > 9) ? CAMERA.sprintFov : CAMERA.walkFov,
    speedMs: speedNow,
  };
}
/** Space keyup caps the jump — variable jump height (v57 wireKeys). */
export function releaseJump(pawn) {
  if (pawn.jumpV > JUMP.variableJumpCap) pawn.jumpV = JUMP.variableJumpCap;
}
/** One drive frame (kinematic bicycle model). Returns {events, fov}. */
export function stepDrive(veh, input, dt, {groundY, resolveCollision, camSpeedMul = 1, nowMs = 0} = {}) {
  const events = [];
  const th = input.throttle, br = input.brake, hand = input.hand;
  veh.braking = !!((br > 0.1 && veh.speed > 0.5) || hand);
  const topSpeed = DRIVE.topSpeedMs * camSpeedMul;
  if (hand) { veh.speed -= clamp(veh.speed, -1, 1) * Math.min(Math.abs(veh.speed), 34 * dt); }
  else if (th > 0.05) { veh.speed += dt * th * (15.5 * (1 - Math.max(veh.speed, 0) / topSpeed * 0.72) + 2.2); }
  else if (br > 0.05) { veh.speed -= dt * br * (veh.speed > 0.5 ? 26 : 9); }
  else { veh.speed -= clamp(veh.speed, -1, 1) * Math.min(Math.abs(veh.speed), dt * (2.2 + Math.abs(veh.speed) * 0.05)); }
  veh.speed = clamp(veh.speed, -DRIVE.reverseSpeedMs, topSpeed);
  const steerWant = input.steer * (hand ? DRIVE.handbrakeSteerFactor : DRIVE.steeringLock) *
    (1 - DRIVE.steeringSpeedFalloff * Math.min(Math.abs(veh.speed) / DRIVE.steeringSpeedRefMs, 1));
  veh.steer += (steerWant - veh.steer) * (1 - Math.exp(-dt * (steerWant ? 6.5 : 7.5)));
  if (Math.abs(veh.speed) > 0.3) {
    const yawRate = clamp((veh.speed / DRIVE.wheelbaseM) * Math.tan(veh.steer) * (hand ? 1.35 : 1), -DRIVE.yawClamp, DRIVE.yawClamp);
    veh.heading += yawRate * dt;
  }
  const fX = Math.sin(veh.heading), fZ = Math.cos(veh.heading);
  const rX = fZ, rZ = -fX;
  const latV = (veh.vx * rX + veh.vz * rZ) * Math.exp(-(hand ? DRIVE.handbrakeScrub : DRIVE.lateralScrub) * dt);
  veh.vx = fX * veh.speed + rX * latV;
  veh.vz = fZ * veh.speed + rZ * latV;
  veh.x += veh.vx * dt; veh.z += veh.vz * dt;
  veh.x = clamp(veh.x, -WORLD_BOUNDS.x, WORLD_BOUNDS.x);
  veh.z = clamp(veh.z, WORLD_BOUNDS.zMin, WORLD_BOUNDS.zMax);
  if (typeof resolveCollision === 'function') {
    const vhit = resolveCollision(veh.x, veh.z, DRIVE.resolveRadiusM);
    if (vhit[2] > 0) {
      veh.x = vhit[0]; veh.z = vhit[1];
      if (vhit[2] > 0.25 && Math.abs(veh.speed) > 3) events.push('scrape');
      veh.speed *= 1 - clamp(vhit[2] * DRIVE.hitSpeedScale, DRIVE.hitScaleMin, DRIVE.hitScaleMax);
      veh.vx *= 0.5; veh.vz *= 0.5;
    }
  }
  veh.wheelSpin += veh.speed * dt / 0.39;
  const rollWant = clamp(-veh.steer * Math.abs(veh.speed) * 0.0038, -0.09, 0.09);
  veh.roll += (rollWant - veh.roll) * Math.min(1, dt * 5);
  const pitchWant = clamp((th > 0.05 ? -0.022 : 0) + (veh.braking ? 0.034 : 0), -0.04, 0.05);
  veh.pitchBody += (pitchWant - veh.pitchBody) * Math.min(1, dt * 4.5);
  veh.bounce = Math.sin(nowMs / 90) * 0.012 * clamp(Math.abs(veh.speed) / 30, 0, 1);
  let groundPitch = 0, groundRoll = 0;
  if (typeof groundY === 'function') {
    const here = groundY(veh.x, veh.z);
    const ahead = groundY(veh.x + Math.sin(veh.heading) * 2.4, veh.z + Math.cos(veh.heading) * 2.4);
    const side = groundY(veh.x + Math.cos(veh.heading) * 1.1, veh.z - Math.sin(veh.heading) * 1.1);
    groundPitch = clamp(Math.atan2(here - ahead, 2.4), -0.22, 0.22);
    groundRoll = clamp(Math.atan2(side - here, 1.1), -0.18, 0.18);
  }
  return {
    events,
    fov: CAMERA.driveFovBase + clamp(Math.abs(veh.speed) / DRIVE.topSpeedMs, 0, 1) * CAMERA.driveFovKick,
    rotationX: groundPitch + veh.pitchBody,
    rotationZ: groundRoll + veh.roll,
    mph: Math.abs(veh.speed) * 2.237,
  };
}
