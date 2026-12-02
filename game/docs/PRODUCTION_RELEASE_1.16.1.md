# Production release 1.16.1 — 2026-12-02

## Release scope

Patch release for the Babylon.js production game. This release corrects the fresh-session title-menu action visibility regression and tightens the browser acceptance fixture used to validate real local-audio playback.

## Changes

- Preserve native hidden-state semantics for secondary menu actions even when the shared button class uses flex layout.
- Add a CSS regression test that requires `.secondary-action[hidden]` to remain `display: none`.
- Replace the all-zero WAV browser fixture with a two-second, 440 Hz signed 16-bit PCM signal so Chromium validates decodable audio frames rather than an empty/silent test payload.
- Synchronize `game/package.json`, `game/package-lock.json`, the repository README and the game architecture guide at version **1.16.1**.
- Retain Babylon.js as the sole production runtime; WebGPU remains preferred with WebGL2 fallback and WebGL1 disabled.

## Verification gates

The release is eligible for publication only when the exact release commit passes all required checks:

- Babylon production CI and the complete Node regression suite.
- Desktop and mobile Chromium WebGL2 acceptance, including physics, HUD, controls, local media and persistence.
- Pages production build, packaging and legacy-runtime exclusion checks.
- Successful GitHub Pages deployment of the merged `main` commit.

A green unit-test or bundle-build result alone is not sufficient evidence of a production release. Physical iPhone/desktop hardware certification is not implied by software-rendered Chromium tests.

## Deployment

The deployed commit SHA, Pages workflow run, and public URL response must be recorded here after the release commit is merged and the deployment succeeds. Until then, this document describes the release candidate, not a verified live deployment.

## Runtime boundaries

Babylon.js 9.37.2 is the production renderer. The public game is not a survey product: approximate game-art placement is intentional and is not authoritative for navigation, cadastral, engineering, or regulatory use. The project remains `UNLICENSED`; public repository visibility does not grant redistribution rights to original assets.
