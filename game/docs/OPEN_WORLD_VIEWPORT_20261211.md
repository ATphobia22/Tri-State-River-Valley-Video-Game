# Open-world viewport techniques (game only) — 2026-12-11

Applied to **Tri-State River Valley Video Game** (Babylon.js Pages build). TSM console routes are out of scope.

## Techniques (from twin UX research → game)

| Twin pattern | Game implementation |
| --- | --- |
| Single persistent 3D canvas + mode rail | One Babylon canvas; quality ladder + day clock instead of 25 routes |
| Domain layer stacks (Zurich / USACE) | `LAYER_STACKS` in `open-world-view.mjs` → `geography.setLayerVisible` |
| Camera bookmarks / landmark flights | `DEFAULT_BOOKMARKS` + `applyCameraBookmark` (courthouse, riverfront, parks, Tuckers) |
| Permalink state | `?view=courthouse&layers=terrain,buildings&quality=high&hour=17` |
| Progressive HUD | Existing Babylon HUD + control panel; layers/bookmarks via `window.valleyOpenWorld` |
| Fail-open | Missing layers/API no-ops; engine failure → 2D map |

## Module

- `game/babylon-preview/open-world-view.mjs`
- Tests: `game/tests/test-open-world-view.cjs`

## Shareable views

```
https://atphobia22.github.io/Tri-State-River-Valley-Video-Game/?view=courthouse
https://atphobia22.github.io/Tri-State-River-Valley-Video-Game/?view=riverfront&quality=high
```

## Not claimed

No survey authority, no PE certification, no flood inundation as measured fact.
