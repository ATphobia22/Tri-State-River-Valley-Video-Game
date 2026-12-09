/**
 * Phase 2 tuning — every walk/drive/jump/camera number lives here as a
 * NAMED constant, ported from v57 stepPawn/stepVehicle. One place to tune.
 * Heights are true metres (Phase 1): no v57 ftToY exaggeration anywhere.
 */
export const WALK = Object.freeze({
  speedMs: 8.5,
  sprintMultiplier: 1.85,
  accel: 7.5,
  decel: 9.5,
  airControl: 0.45,
  slopeResistance: 0.055,
  slopeClampMin: 0.45,
  slopeClampMax: 1.18,
  turnSpeed: 3.2,
  resolveRadiusM: 0.55,
  scrapeSlowdown: 0.55,
  scrapeThresholdM: 0.35,
});
export const JUMP = Object.freeze({
  velocity: 7.6,
  gravityUp: 22,
  gravityDown: 30,
  coyoteSeconds: 0.12,
  bufferSeconds: 0.12,
  variableJumpCap: 2.6,
  landDipDecay: 5,
});
export const DRIVE = Object.freeze({
  wheelbaseM: 2.9,
  topSpeedMs: 46,
  reverseSpeedMs: 13,
  steeringLock: 0.55,
  steeringSpeedFalloff: 0.6,
  steeringSpeedRefMs: 22,
  handbrakeSteerFactor: 0.62,
  yawClamp: 1.05,
  lateralScrub: 7.5,
  handbrakeScrub: 2.1,
  resolveRadiusM: 1.55,
  hitSpeedScale: 0.55,
  hitScaleMin: 0.15,
  hitScaleMax: 0.65,
});
export const CAMERA = Object.freeze({
  walkFov: 0.8,
  sprintFov: 0.92,
  driveFovBase: 0.8,
  driveFovKick: 0.14,
  chaseDistanceM: 10.5,
  chasePullbackM: 3.0,
  chaseHeightM: 3.6,
});
/** Kinematic capsule the hero uses — Havok PhysicsCharacterController,
 * swept capsule 3 m x 0.8 m, 38 deg slope, 0.32 m step-up. Never a
 * dynamic rigid body for the hero. Mirrors physics-runtime.mjs. */
export const CHARACTER_CAPSULE = Object.freeze({
  heightM: 3,
  radiusM: 0.8,
  maxSlopeDegrees: 38,
  stepHeightM: 0.32,
  kind: 'havok-physics-character-controller',
});
export const MODES = Object.freeze(['walk', 'drive', 'orbit', 'route']);
export const WORLD_BOUNDS = Object.freeze({x: 2500, zMin: -2400, zMax: 2600});
export const RIVER_EDGE = Object.freeze({
  note: 'The river is a turn-back edge: crossing it shows a sign and the actor is pushed back.',
  message: 'The river runs deep here — turn back to the valley.',
});
