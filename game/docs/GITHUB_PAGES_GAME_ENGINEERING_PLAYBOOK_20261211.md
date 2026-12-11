# GitHub Pages + Browser Game Engineering Playbook

**Scope:** Tri-State River Valley Video Game only. This document combines verified GitHub Pages, Vite, Babylon.js, browser-platform and open-source game implementation references with project-specific engineering decisions. It is a design/release guide, not a claim that every proposed feature is already implemented.

## Executive architecture

Treat GitHub Pages as a static game-delivery origin, not as a game server. Keep the first-play shell small and accessible in HTML/CSS; load Babylon/WebGL2 and optional region content progressively. Build one immutable Pages artifact, test that exact artifact at the repository's project-site path, then promote it through a protected GitHub Actions deployment. Keep the 3D world complete in terms of registered content while allowing the renderer to reduce resolution, shadow cost, geometry detail and update frequency under measured frame pressure.

Current project foundations already include a Babylon.js/WebGL2 runtime, relative Vite base paths, a Pages packaging script, a locked dependency install, separate build/deploy jobs, a High visual target, adaptive quality, KTX2/Draco/meshopt decoder packaging, open-world layer controls, and Playwright Chromium acceptance. The remaining engineering should extend those foundations instead of adding a second renderer, competing quality governor or untested service-worker cache.

## 1. GitHub Pages is the distribution layer

GitHub Pages serves static HTML, CSS, JavaScript and assets. It does not execute the game repository's Node/Python services at request time, host a database, or provide an authoritative WebSocket game server. Local IndexedDB saves are device-local. Accounts, cloud saves, trusted leaderboards, multiplayer authority and secret-bearing APIs require a separately secured backend. Never put credentials in a browser bundle or in `VITE_*` variables: Vite exposes those values to client code.

References:
- [GitHub Pages overview](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages)
- [GitHub Pages limits](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits)
- [Vite environment variables and modes](https://vite.dev/guide/env-and-mode)

### Project-site URL contract

The production URL is a project site under `/<repository>/`, not a domain-root site. The current `base: './'` is intentionally relative: it allows the packaged shell and its assets to resolve from the Pages project path and from a local/offline folder. Preserve that single base-path authority. Do not introduce root-relative `/assets/...` paths for runtime-created Babylon assets, decoders, workers, manifests or region packs. Use Vite-emitted URLs or resolve runtime assets from `import.meta.env.BASE_URL` / `document.baseURI` as appropriate.

All page aliases, manifests, CSS, JavaScript chunks, WASM, textures and GLBs must be tested after packaging at:

`https://atphobia22.github.io/Tri-State-River-Valley-Video-Game/`

Do not rely on a successful root-path localhost run as proof that a project Pages URL works. GitHub Pages does not provide a general-purpose SPA rewrite server; use the existing static entry files and query/hash navigation, or explicitly package any deep-link entry document.

References:
- [Vite build and public base paths](https://vite.dev/guide/build)
- [Vite static deployment](https://vite.dev/guide/static-deploy)
- [GitHub Pages publishing sources](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

## 2. Build once, test once, deploy those exact bytes

The existing `.github/workflows/deploy-pages.yml` already follows the important artifact model: clean lockfile install, game tests, Vite build, Pages packaging checks, Chromium acceptance, upload the Pages artifact, then a dependent deploy job for trusted non-PR events. Keep that structure.

Release contract:
1. PR jobs run with read-only permissions and never publish.
2. Install with `npm ci`; do not mutate the lockfile during CI.
3. Run unit/integration tests and the production Vite build.
4. Package `_site`; verify expected HTML aliases, local assets, offline archive and absence of retired runtimes.
5. Serve the built `_site` at the exact `/<repo>/` prefix and run Playwright acceptance against that URL.
6. Upload the tested artifact once. The deploy job consumes that artifact; it must not rebuild a different copy.
7. Restrict the `github-pages` environment to trusted release paths, serialize production deployments, and smoke-test the deployed `page_url` including the displayed build SHA.
8. Retain the last known-good artifact and release manifest so rollback is a deliberate redeployment of known-good bytes, not an assumption about Pages history.

References:
- [GitHub Pages custom Actions workflows](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages)
- [GitHub Actions secure use](https://docs.github.com/en/actions/reference/security/secure-use)
- [GitHub Actions environments and deployment protection](https://docs.github.com/en/actions/reference/workflows-and-actions/deployments-and-environments)
- [Artifact attestations](https://docs.github.com/en/actions/how-tos/secure-your-work/use-artifact-attestations/use-artifact-attestations)

### Hosting constraints to design around

- The published Pages site has a 1 GB size limit; large offline bundles and duplicate source assets count toward it.
- Do not assume Pages lets the project set per-file `Cache-Control`, COOP or COEP headers. Use content-hashed build outputs, and verify required response headers on the live origin before relying on them.
- Threaded WASM that requires cross-origin isolation must not be a baseline dependency for direct Pages hosting. Keep the existing unthreaded/single-worker and deterministic fallback.
- A service worker is not automatically beneficial. The project currently ships an inert retirement script rather than a competing offline cache. Add a new worker only with versioned caches, bounded precache, explicit update/reload UX, interrupted-download handling and old-tab/new-release tests.
- The offline ZIP is a separate download path. Its README must describe local HTTP serving and local-device saves accurately; it is not a cloud backup.

References:
- [Pages limits](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits)
- [MDN HTTP caching](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Caching)
- [MDN service-worker lifecycle](https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API/Using_Service_Workers)
- [MDN cross-origin isolation](https://developer.mozilla.org/en-US/docs/Web/API/Window/crossOriginIsolated)

## 3. Game shell, HUD and accessibility

Keep the game canvas as the world renderer, not as the entire interface. Menus, instructions, pause, settings, loading status, error recovery and critical HUD values should remain semantic DOM. Preserve keyboard focus and visible focus rings; ensure overlays that do not own input are pointer-transparent; use adequately sized touch targets; support narrow portrait and landscape layouts; provide text/shape cues in addition to color.

Apply `prefers-reduced-motion` to camera easing, screen effects and nonessential animation—not only CSS transitions. Start/resume audio from an explicit user gesture and handle autoplay rejection. Provide actionable WebGL2-unavailable and context-loss recovery messages. Keep the accessible shell useful when the 3D runtime cannot start.

A truthful loading UX distinguishes:
- shell and JavaScript download;
- geometry/texture download;
- decode/transcode and worker preparation;
- shader compilation/GPU upload;
- first controllable frame.

Do not show a fake 100% download bar when compressed transfer lengths are unknown or shader/GPU preparation is still underway. Report phases and retry actions when byte totals are unavailable.

References:
- [PROXX accessible DOM/WebGL precedent](https://web.dev/blog/proxx-announce)
- [PROXX performance case study](https://web.dev/articles/load-faster-like-proxx)
- [Babylon custom loading screens](https://doc.babylonjs.com/features/featuresDeepDive/scene/customLoadingScreen)
- [Babylon progressive glTF loading](https://doc.babylonjs.com/features/featuresDeepDive/importers/glTF/progressiveglTFLoad)
- [MDN reduced motion](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/@media/prefers-reduced-motion)
- [MDN media autoplay](https://developer.mozilla.org/en-US/docs/Web/Media/Guides/Autoplay)

## 4. Rendering, content streaming and performance

### Quality is a cost governor, not a content gate

Keep every registered world domain layer available by default. On weak hardware, reduce render scale, shadow map/cascade cost, distant mesh detail, vegetation density, particle update frequency and texture residency. Preserve collision, navigation, gameplay state and essential landmarks. Prefer shells/impostors and progressive refinement over removing whole world systems.

### Region streaming

Partition future expansion into bounded valley/river regions with explicit lifecycle states: manifest discovered, requested, downloaded, decoded, prepared, visible, refined, dormant, disposed. Use priority and cancellation. Keep a playable coarse representation resident while detailed meshes, materials and textures stream in. Dispose GPU resources when a region leaves its residency budget. Separate network, decode, main-thread mesh construction and GPU-upload budgets; a worker does not make GPU upload free.

Babylon's progressive glTF `MSFT_lod` path supports progressive node/material refinement; it is not a complete distance-based world streamer. Range-based GLB loading must be tested against the actual origin for HTTP 206 and `Content-Range`. If Pages/compression/CDN behavior is incompatible, use versioned region bundles rather than depending on range semantics.

### Materials and textures

Use KTX2/BasisU only with a tested transcoder/decoder matrix. ETC1S is a transfer-size option for suitable color textures; UASTC is a higher-quality option for normals and sensitive data maps. Verify color space, mip chains, alpha, normal-map convention, transcode fallback, GPU residency and first-use CPU cost. Keep decoder JS, workers and WASM version-matched and same-origin. Use PBR materials consistently for terrain, buildings, roads, vegetation, river/water and interiors; share material instances and texture sets where visual semantics permit.

### Measure the actual bottleneck

The repository's current performance note records a software-rendered Chromium baseline around 397 draw calls, roughly 267k static MV-world triangles before other world stages, and a 5,370 kB / 1,249 kB gzip main chunk. The SwiftShader frame-time results are not physical-device GPU measurements. These are evidence of work remaining, not proof that mobile budgets are met. Prioritize batching/instancing, per-tile culling, chunk splitting and bounded texture residency, then measure on named devices.

Track cold and warm first-play time, first controllable frame, frame-time p50/p95/p99, shader compile stalls, draw calls, active meshes, triangles, network bytes, decoder failures and estimated texture residency. Keep software-rendered CI for deterministic functional coverage and add a separate real-device matrix for actual GPU performance.

References:
- [Babylon scene optimization](https://doc.babylonjs.com/features/featuresDeepDive/scene/optimize_your_scene)
- [Babylon mesh LOD](https://doc.babylonjs.com/features/featuresDeepDive/mesh/LOD)
- [Babylon chunk splitting](https://doc.babylonjs.com/setup/support/chunksFun/)
- [Babylon KTX2 compression](https://doc.babylonjs.com/features/featuresDeepDive/materials/using/ktx2Compression)
- [Babylon SceneOptimizer](https://doc.babylonjs.com/features/featuresDeepDive/scene/sceneOptimizer)
- [MDN WebGL best practices](https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API/WebGL_best_practices)
- [Babylon controlled performance tests](https://github.com/BabylonJS/Babylon.js/blob/fe3f8210/packages/tools/tests/README.md)

## 5. Open-source game references inspected

These are implementation references, not templates to copy wholesale:

| Project | What was inspected | Reusable lesson | Caution |
|---|---|---|---|
| [BabylonJS/SpacePirates](https://github.com/BabylonJS/SpacePirates) | [GuiFramework.ts](https://github.com/BabylonJS/SpacePirates/blob/master/app_package/src/Playground/GuiFramework.ts), package scripts | Modular Babylon game/UI separation and dedicated test/build packages | Historical Babylon 5-era sample; it uses root-relative UI asset paths that would break under a project Pages prefix unless rewritten |
| [BabylonJS/SummerFestival](https://github.com/BabylonJS/SummerFestival) | [webpack.config.js](https://github.com/BabylonJS/SummerFestival/blob/master/webpack.config.js), package.json | Explicit asset-copy and HTML-template build stages | Checked config is development mode; do not copy it as a current production pipeline |
| [GoogleChromeLabs/PROXX](https://github.com/GoogleChromeLabs/proxx) | [rollup.config.js](https://github.com/GoogleChromeLabs/proxx/blob/main/rollup.config.js), web.dev case study | Small shell, hashed chunks, worker separation, prerendering and measurable first-play optimization | Archived non-3D game; root-relative paths and `_headers` assumptions are not direct Pages configuration |
| [renjianfeng/flightSimulator](https://github.com/renjianfeng/flightSimulator) | [gulpfile.js](https://github.com/renjianfeng/flightSimulator/blob/master/gulpfile.js), README deployment URL | Concrete repository-project URL and release-directory packaging precedent | 2016 monolithic bundle and vendored Babylon; not a modern dependency/bundle model |

## 6. New design opportunities for River Valley

These are proposals to validate through prototypes and playtesting:

1. **River Atlas launch shell:** a lightweight accessible landing page with valley map, story, controls, device/data settings and a clear Play action; load the 3D renderer only after the user starts.
2. **Bend-to-bend world streaming:** use the Ohio/Wabash river corridor and town boundaries as natural region manifests. Keep a coarse neighboring-region horizon, then refine the active town and nearby landmarks. Cancel obsolete requests when players turn back.
3. **Quiet exploration mode:** reduced camera motion, optional ambience, readable text environmental cues and high-contrast HUD; remember the choice locally.
4. **Take-this-trail offline packs:** optional region downloads with explicit size, progress, remove controls and update-at-camp prompts. Do not promise offline availability until storage eviction, interruption and update behavior are tested.
5. **Release-aware game shell:** expose build SHA, asset-manifest version, renderer backend and current quality tier in a diagnostics panel so bug reports are reproducible without exposing secrets.

## 7. Prioritized implementation and acceptance

### P0 — Release integrity
- Keep the local Babylon runtime entry; prohibit CDN bootstrap regressions.
- Keep `base: './'` and relative runtime asset URLs.
- Test the packaged artifact at `/<repo>/`, not only at `/`.
- Run clean install, all unit tests, production build, packaging checks, desktop/mobile Playwright, then deploy the same artifact.
- Confirm the deployed HTML, JS, WASM, textures and GLBs load from the correct project prefix.
- Verify first controllable frame, player movement, pause/settings, save persistence, resize/orientation, keyboard/touch input and WebGL context-loss recovery.
- Restrict Pages deploy permissions to trusted workflows and preserve a known-good rollback artifact.

### P1 — Runtime and visual quality
- Split Babylon features and optional game systems with measured chunk budgets.
- Reduce draw calls through thin instances/material sharing/mesh merging and tile-level culling.
- Complete the KTX2 pipeline with versioned decoder, correct color-space metadata and fallback tests.
- Stream regional content with cancellation, bounded concurrency, memory budgets and deterministic disposal.
- Benchmark p50/p95/p99 frame time on named desktop and mobile GPUs; do not infer device speed from SwiftShader.

### P2 — Optional platform expansion
- Add service-worker/offline region packs only with safe update and storage-eviction handling.
- Pilot WebGPU separately from the WebGL2 baseline, with explicit capability probe, initialization fallback and visual/gameplay parity tests.
- Add multiplayer/cloud persistence only with a separately secured backend.

### Release is accepted only when
- the clean install and complete game test suite pass;
- the production Pages package passes nested-path browser acceptance;
- all required local assets and decoder/WASM resources load with no uncaught page errors;
- desktop and mobile playability, save/reload, input and context recovery pass;
- the deployed site reports the expected commit/build ID and passes a post-deploy smoke test;
- performance results are recorded with device/browser/driver/network context and clearly distinguish software rendering from physical hardware.

