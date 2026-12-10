# Engineering Gates — Main Branch Production Hardening (2026-12-10)

**Repository:** `ATphobia22/Tri-State-River-Valley-Video-Game`  
**Default branch:** `main`  
**Production version:** `2.0.0` (`game/package.json`)  
**Main HEAD (initial hardening audit):** `b22c44485dbbe5dc610e8baecf346a016a1c9249`  
**Runtime:** Babylon.js 9.37.2 only (Three.js retired from production build/test/deploy)

This document is the production-grade checklist and runbook for the remaining main-branch engineering gates: publish/verify the original source archive, delete only branches confirmed fully integrated into main, configure branch protection with required CI checks and review controls, and keep the release documentation aligned with the actual renderer and save behavior.

**Audit finding (2026-12-10):** the initial hardening commit `b22c444` passed its Node regression suite (294 passed, 2 skipped) but the `babylon-production` CI job failed during Vite config parsing because a glob string inside a block comment terminated that comment. The build fix and regression tests are in the open branch `fix/havok-vite-comment-and-wasm-prefix-20261210`; do not tag 2.0.0 or claim a production deployment until its PR checks pass, it merges, and the main Pages deployment succeeds.

---

## 1. Architecture (current production)

```text
game/babylon-preview/*
  → Vite (babylon-preview/vite.config.mjs)
  → dist-babylon
  → game/tools/build_pages.py
  → _site/
  → GitHub Pages (deploy-pages.yml)
```

| Layer | Implementation |
| --- | --- |
| Client runtime | Babylon.js 9.37.2, Havok when WASM SIMD available |
| Graphics path | WebGL2 default; WebGPU opt-in via `?renderer=webgpu`; WebGL1 lowest-tier fallback |
| Packaging | `npm --prefix game run build` + offline ZIP |
| CI | `game-ci.yml` (npm test, build, Python gates, Playwright WebGL2) |
| Deploy | `deploy-pages.yml` |
| Branch hygiene | `cleanup-merged-game-branches.yml` + `game/tools/reconcile_merged_branches.py` |

### Folder structure (production-relevant)

```text
.github/workflows/
  game-ci.yml
  babylon-webgl2.yml
  deploy-pages.yml
  cleanup-merged-game-branches.yml
  …
game/
  package.json                 # version 2.0.0
  babylon-preview/             # production game sources
  tools/
    reconcile_merged_branches.py
    build_pages.py
  tests/
    browser_babylon_webgl2.py
    test_branch_reconcile.py
    test_pages_build.py
    test_browser_suite_integrity.py
  docs/
    PRODUCTION_RELEASE_2.0.0.md
    PERF.md
    ENGINEERING_GATES_MAIN_20261210.md  # this file
```

---

## 2. Gate A — Publish and verify original source archive

GitHub publishes immutable source archives for any commit or tag:

| Format | URL pattern |
| --- | --- |
| Zip | `https://github.com/ATphobia22/Tri-State-River-Valley-Video-Game/archive/refs/heads/main.zip` |
| Tar.gz | `https://github.com/ATphobia22/Tri-State-River-Valley-Video-Game/archive/refs/heads/main.tar.gz` |
| Tagged zip | `https://github.com/ATphobia22/Tri-State-River-Valley-Video-Game/archive/refs/tags/v2.0.0.zip` |

### Publish procedure (release + tag)

```bash
# Authenticated; pin to the exact main SHA under gate
MAIN_SHA="$(gh api "repos/${OWNER}/${REPO}/commits/main" --jq .sha)"
OWNER=ATphobia22
REPO=Tri-State-River-Valley-Video-Game
TAG=v2.0.0

# Refresh and verify the exact SHA only after Production CI and the main-branch Pages deploy are green.
# Do not tag the audited pre-fix baseline b22c444: its Vite build is currently failing.
# 1) Annotated tag at the verified green main HEAD (idempotent if already present)
gh api -X POST "repos/${OWNER}/${REPO}/git/refs" \
  -f ref="refs/tags/${TAG}" \
  -f sha="${MAIN_SHA}"

# 2) GitHub Release (source archives attach automatically)
gh release create "${TAG}" \
  --target "${MAIN_SHA}" \
  --title "River Valley Family Adventure 2.0.0" \
  --notes-file game/docs/PRODUCTION_RELEASE_2.0.0.md
```

### Verify procedure

```bash
curl -fsSL -o /tmp/rv-main.zip \
  "https://github.com/${OWNER}/${REPO}/archive/${MAIN_SHA}.zip"
unzip -l /tmp/rv-main.zip | head
# Expect path prefix: Tri-State-River-Valley-Video-Game-${MAIN_SHA}/game/package.json

# Optional: sha256 of the archive for the release notes
sha256sum /tmp/rv-main.zip

# Confirm package version inside archive
unzip -p /tmp/rv-main.zip "*/game/package.json" | head -n 20
# Expect: "version": "2.0.0"
```

**Acceptance:** Tag `v2.0.0` points at `MAIN_SHA`; release exists; archive contains `game/package.json` at 2.0.0 and Babylon production sources; offline ZIP link in README remains the playable package (separate from source archive).

---

## 3. Gate B — Remove only branches confirmed fully integrated into main

**Policy (enforced in code):** `game/tools/reconcile_merged_branches.py`

Deletes a branch **only** when one of:

1. `ahead_by == 0` vs `main` (fast-forward / fully contained), with SHA lease checks, or  
2. Exact HEAD matches a **merged** PR head whose merge commit is still an ancestor of current `main` (squash-merge safe path), or  
3. Exact HEAD matches a **closed unmerged** PR head (explicit abandonment).

Never deletes: `main`, open PR heads, protected branches, or any branch with unique unmerged commits.

### Execute via workflow (preferred)

```bash
gh workflow run cleanup-merged-game-branches.yml \
  --repo ATphobia22/Tri-State-River-Valley-Video-Game \
  -f dry_run=false

gh run list --repo ATphobia22/Tri-State-River-Valley-Video-Game \
  --workflow=cleanup-merged-game-branches.yml --limit 3
```

Dry-run first if desired:

```bash
gh workflow run cleanup-merged-game-branches.yml \
  --repo ATphobia22/Tri-State-River-Valley-Video-Game \
  -f dry_run=true
```

Audit artifact: `river-game-branch-reconciliation-audit` JSON on the workflow run.

### Local dry-run (same logic)

```bash
export GITHUB_TOKEN="$(gh auth token)"
export GITHUB_REPOSITORY=ATphobia22/Tri-State-River-Valley-Video-Game
python3 game/tools/reconcile_merged_branches.py \
  --repository "$GITHUB_REPOSITORY" \
  --max-delete 50 \
  --report /tmp/game-merged-branch-audit.json
# Add --apply only after reviewing SAFE_* rows
```

### Open PR note (2026-12-10)

- **PR #152** (`fix/menu-hidden-resume-button-20261202`) is open but targets a stale base relative to current main 2.0.0 work. Do **not** bulk-delete its head while open. Close or rebase deliberately before reconciliation treats it as abandoned.

---

## 4. Gate C — Branch protection with required CI checks and review controls

As of the gate baseline, `main` reported `protected: false`. Apply rules once required check names match the latest successful `game-ci` / Pages runs.

### Required status check names (align to Actions job names)

From `.github/workflows/game-ci.yml`:

- Job: `babylon-production`  
  Typical required context: `River Valley Babylon.js Production CI / babylon-production`

Also require when green on main:

- `deploy-pages` workflow success for production deploys (optional on PR; required on main push if you want deploy blocking)
- `babylon-webgl2` if used as a separate required suite

Confirm exact context strings from a green run:

```bash
gh api "repos/ATphobia22/Tri-State-River-Valley-Video-Game/commits/main/status"
gh api "repos/ATphobia22/Tri-State-River-Valley-Video-Game/commits/main/check-runs" \
  --jq '.check_runs[] | {name, conclusion, status}'
```

### Apply branch protection (REST)

```bash
gh api -X PUT "repos/ATphobia22/Tri-State-River-Valley-Video-Game/branches/main/protection" \
  -H "Accept: application/vnd.github+json" \
  --input - <<'JSON'
{
  "required_status_checks": {
    "strict": true,
    "contexts": [
      "River Valley Babylon.js Production CI / babylon-production"
    ]
  },
  "enforce_admins": true,
  "required_pull_request_reviews": {
    "dismiss_stale_reviews": true,
    "require_code_owner_reviews": false,
    "required_approving_review_count": 1
  },
  "restrictions": null,
  "required_linear_history": true,
  "allow_force_pushes": false,
  "allow_deletions": false,
  "block_creations": false,
  "required_conversation_resolution": true
}
JSON
```

If the repository has no second human reviewer, set `required_approving_review_count` to `0` temporarily **or** use a bot account policy; production recommendation remains ≥1 human approval for non-bot commits.

### Rulesets alternative (GitHub Rulesets UI)

Prefer a **ruleset** targeting `refs/heads/main`:

- Require linear history  
- Block force pushes and deletions  
- Require status checks: `babylon-production` (strict)  
- Require pull request before merge; dismiss stale reviews; conversation resolution  
- Restrict bypass to admins only when necessary

---

## 5. CI/CD pipeline (gate-aligned)

| Workflow | Trigger | Role |
| --- | --- | --- |
| `game-ci.yml` | push/PR main, dispatch | npm ci/test/build, pages build tests, branch-reconcile unit tests, suite integrity, Playwright WebGL2 |
| `deploy-pages.yml` | main | Build and publish GitHub Pages |
| `cleanup-merged-game-branches.yml` | push main, dispatch | Delete only verified-integrated branches |
| `babylon-webgl2.yml` | as configured | Additional browser contracts |

### Local pre-merge gate

```bash
npm --prefix game ci --no-audit --no-fund
npm --prefix game test
npm --prefix game run build
python -m unittest discover -s game/tests -p test_pages_build.py -v
python -m unittest discover -s game/tests -p test_branch_reconcile.py -v
python -m unittest discover -s game/tests -p test_browser_suite_integrity.py -v
```

---

## 6. Monitoring strategy

| Signal | Source |
| --- | --- |
| CI green/red | Actions: game-ci, deploy-pages |
| Branch audit | cleanup workflow step summary + artifact JSON |
| Live site | https://atphobia22.github.io/Tri-State-River-Valley-Video-Game/ |
| Browser evidence | Artifact `river-valley-babylon-ci-evidence` |
| Perf honesty | `game/docs/PERF.md` (do not claim budgets not met) |

---

## 7. Security controls

- No force-push / no branch deletion on `main` once protection is on  
- `reconcile_merged_branches.py` uses SHA leases; refuses protected/open-PR heads  
- Workflows use least privilege (`contents: read` on CI; `contents: write` only on cleanup)  
- Public repo ≠ redistributable assets (`UNLICENSED`)

---

## 8. Future improvements

1. Add a `release.yml` workflow: on `v*` tags, create GitHub Release, upload offline ZIP as release asset, publish SHA256 digests.  
2. Pin required check names via a CODEOWNERS + ruleset so job renames cannot silently drop protection.  
3. Close or rebase PR #152 against current main before further reconcile runs.  
4. Promote `live-babylon-pages-qa.yml` to a scheduled post-deploy smoke.  
5. Keep Issue #96 world-expansion work on feature branches behind green rebased PRs only (no bulk merges).

---

## 9. Gate completion checklist

- [ ] Tag `v2.0.0` at the exact main SHA with green Production CI and a successful Pages deploy  
- [ ] GitHub Release published with notes from `PRODUCTION_RELEASE_2.0.0.md`  
- [ ] Source archive downloaded and `game/package.json` verified at 2.0.0  
- [ ] `cleanup-merged-game-branches.yml` run with `dry_run=false`; audit reviewed  
- [ ] Branch protection / ruleset on `main` with required `babylon-production` and review controls  
- [ ] Open PR #152 dispositioned (close or rebase)  
- [ ] Latest `game-ci` and `deploy-pages` green on main

**Owner:** repository admin (`ATphobia22`)  
**Status:** Runbook committed on main; execute Gate A–C commands above to complete end-to-end.
