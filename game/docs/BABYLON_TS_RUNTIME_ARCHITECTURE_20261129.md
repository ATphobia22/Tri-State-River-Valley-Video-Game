# Babylon TS Runtime Architecture (2026-11-29)

**Role posture:** Principal Babylon.js / WebGPU / Havok engineering for Tri-State River Valley.

## Runtime target

- **Genre:** Open-world family adventure / river-valley simulation
- **Backend:** WebGPU-first (`WebGPUEngine`), WebGL2 fallback (`Engine` + stencil, no preserveDrawingBuffer)
- **Physics:** `@babylonjs/havok` local WASM, Physics V2, 60 Hz sub-step
- **Deploy:** Static Pages + offline USB — relative assets, no CDN

## Layer map

```
game/babylon-runtime/src/
  engine/EngineManager.ts     # Boot → Title → Gameplay → Cutscene → Paused
  physics/HavokBootstrap.ts   # SIMD gate, layers, dispose
  world/FloatingOrigin.ts     # Multi-km jitter control
  input/InputManager.ts       # Move/Jump/Sprint/Interact/Primary/Pause
  main.ts                     # Composition root

game/babylon-preview/         # Current production content modules (JS)
  geo-stage, playable, physics-runtime, river-fish-stage, ...
```

## Definition of done (gates)

1. `npx tsc -p game/babylon-runtime/tsconfig.json --noEmit`
2. `npm --prefix game run build:babylon-runtime`
3. Existing `npm --prefix game run build:babylon` + Pages package remains green
4. No `serviceWorker.register(`
5. Dispose on `pagehide` releases engine, scene, physics, input

## Next ports (no stubs — full ports only)

1. Terrain heightfield + thin-instance vegetation from `geo-stage.mjs`
2. Character controller from `physics-runtime.mjs` + `playable.mjs`
3. GUI HUD via `@babylonjs/gui`
4. Cutscene rails + AudioEngineV2
5. Vitest NullEngine + Playwright WebGPU/WebGL2 matrix
