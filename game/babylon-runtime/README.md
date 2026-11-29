# babylon-runtime (TypeScript production foundation)

Strict TypeScript, WebGPU-first engine with WebGL2 fallback, local Havok WASM, floating origin, and semantic input for **Tri-State River Valley**.

## Commands

```bash
cd game
npm ci
npx tsc -p babylon-runtime/tsconfig.json --noEmit
npm run build:babylon-runtime
```

## Modules shipped in this foundation

| Module | Path | Status |
| --- | --- | --- |
| Engine bootstrap | `src/engine/EngineManager.ts` | Complete |
| Havok local WASM | `src/physics/HavokBootstrap.ts` | Complete |
| Floating origin | `src/world/FloatingOrigin.ts` | Complete |
| Input (kb/pad/touch hook) | `src/input/InputManager.ts` | Complete |
| Boot shell | `src/main.ts` + `index.html` | Complete |

Existing gameplay art (terrain 3DEP patch, buildings, fish, hero, activities) remains under `game/babylon-preview/*.mjs` and is the current Pages production bundle. Port systems into this TS tree incrementally without stubs.

## Offline rules

- `base: './'` in Vite
- Havok WASM from `@babylonjs/havok` npm package only
- No CDN script tags
