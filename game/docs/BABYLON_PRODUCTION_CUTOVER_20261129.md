# Babylon.js production cutover (2026-11-29)

## Decision

**Babylon.js 9.37.2 / WebGL2** is the **production** browser runtime for River Valley on GitHub Pages.

Three.js was never an npm dependency in `game/package.json`. It lived as `game/vendor/three.js` plus `game/src/*` and the monolithic hosted/offline HTML builders. Those artifacts remain only as **legacy** under `/legacy/three/` after Pages packaging.

## Install / wire

```bash
npm --prefix game ci
npm --prefix game run build:babylon   # Vite → game/dist-babylon
npm --prefix game run build          # Babylon + legacy Three HTML builders
python game/tools/build_pages.py --output _site
```

Pinned packages (already in package.json):

- `@babylonjs/core` 9.37.2
- `@babylonjs/loaders` 9.37.2
- `@babylonjs/havok` 1.3.14
- Vite 8.3.8 for the production bundle

Entry: `game/babylon-preview.html` → `game/babylon-preview/main.js` (module graph).

## What changed

| Surface | Before | After |
| --- | --- | --- |
| Pages `index.html` / `game.html` | Three hosted bundle | Babylon WebGL2 bundle |
| `/babylon/` preview path | Separate copy | Same engine; root is canonical |
| Three hosted/offline | Site root | `_site/legacy/three/` when built |
| npm `three` package | Not present | Still not present |

## Not done in this cutover

- Deleting `game/src`, `vendor/three.js`, or every Three-oriented unit test (follow-up when legacy offline is retired).
- Claiming full feature parity for every Three-only system; continue closing gaps via focused PRs (see draft gameplay parity work).

## Policy

- No `serviceWorker.register(` on production or legacy HTML.
- WebGL2 required (no silent WebGL1 fallback).
- Geographic art remains non-survey / non-navigational.
