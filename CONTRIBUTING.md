# Contributing to River Valley — A Family Adventure

This repository is **UNLICENSED**. A public clone is not permission to copy, redistribute, or commercially use original code, art, character likenesses, or audio. Third-party data and open-source dependencies keep their own terms.

## Before you open a PR

1. Branch from current `main`.
2. Prefer a **small, focused PR** (one feature or fix).
3. Do **not** force-merge stale feature branches into `main` without rebase and green CI.
4. Never commit secrets, private tokens, unlicensed assets, or claimed survey coordinates without independent evidence.

## Local bootstrap (matches CI)

```bash
python -m pip install -r game/requirements.txt
npm --prefix game ci
npm --prefix game run build
npm --prefix game test
python game/tools/build_pages.py --output _site
```

Optional Babylon preview:

```bash
npm --prefix game run build:babylon-preview
npm --prefix game run test:babylon-preview
```

## Hard rules

| Rule | Detail |
| --- | --- |
| Production gameplay | **Three.js** path under `game/` remains the parity baseline until Babylon parity is explicitly certified. |
| Babylon | `game/babylon-preview/` is a **migration preview**, not certified full parity. |
| Service workers | Hosted game must **not** call `serviceWorker.register(`. Cleanup/`unregister` only. CI fails registration. |
| Geographic claims | Game art is approximate. Do not present assets as survey, cadastral, or navigation authority. |
| Optional local AI | Consent-gated Web Worker only; never mutate saves/world state; never host models in a caching SW. |

## Tests that must stay green

- `npm --prefix game test`
- Pages packaging: `python -m unittest discover -s game/tests -p test_pages_build.py -v`
- Service-worker smoke (when packaging `_site`): `python game/tests/service_worker_disabled_smoke.py`
- Relevant Babylon tests when touching `game/babylon-preview/`

## PR description checklist

- [ ] What changed and why
- [ ] How tested (commands + browser evidence if visual)
- [ ] Asset provenance / license notes if art or GIS data changed
- [ ] Explicit note if Babylon-only (preview) vs Three production path
