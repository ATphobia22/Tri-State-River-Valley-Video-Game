# Security policy

## Supported surfaces

- GitHub Pages hosted build from `main` (online-first Three.js game)
- Downloadable offline HTML produced by `npm --prefix game run build`
- Babylon WebGL2 preview under `/babylon/` (separate migration target)

## Reporting a vulnerability

If you believe you have found a security issue in this repository or the published Pages site:

1. **Do not** open a public issue with exploit details.
2. Contact the repository owner (`ATphobia22`) privately via GitHub Security Advisories if enabled, or a private message to the account that owns the repo.
3. Include reproduction steps, affected URL or commit SHA, and impact (e.g. XSS in hosted HTML, token leakage in workflows).

## Project-specific notes

- The game is **UNLICENSED**; reported issues about copyright infringement of third-party assets should include source URLs and license text.
- Workflow secrets must never appear in client JS, Pages artifacts, or committed config.
- Optional on-device AI (Transformers.js / ONNX) must remain **explicit consent**, isolated, and non-mutating of saves.
- Do not re-enable a caching service worker that intercepts game asset fetches; that previously blocked updates.

## Scope

Out of scope: theoretical issues in upstream Babylon/Three dependencies without a demonstrated path in this game, and pure geographic/survey accuracy disputes (this is a fictional game, not a digital twin for navigation).
