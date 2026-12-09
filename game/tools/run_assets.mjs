#!/usr/bin/env node
/**
 * GLB asset pipeline (Row 12): gltf-transform optimize (dedup / prune /
 * weld / quantize) with Draco for static GLBs and meshopt for the
 * animated hero (never both on the same primitive) + KTX2 texture
 * compression when the encoder is available. Outputs to
 * game/assets/models-optimized/ — NEVER overwrites the verified
 * originals (their SHA-256 manifests would break). Adoption of an
 * optimized file requires re-verification + a new SHA manifest.
 *
 * Usage: npm run assets [-- --only <slug>] [--no-ktx2]
 * Exit 0 even when the encoder is unavailable (geometry-only run);
 * the summary says plainly what was and was not compressed.
 */
import {execFileSync} from 'node:child_process';
import {existsSync, mkdirSync, readdirSync, statSync, writeFileSync, readFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const gameDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = path.join(gameDir, 'assets', 'models');
const outDir = path.join(gameDir, 'assets', 'models-optimized');
const args = process.argv.slice(2);
const onlyIdx = args.indexOf('--only');
const only = onlyIdx >= 0 ? args[onlyIdx + 1] : null;
const noKtx2 = args.includes('--no-ktx2');

function run(cmd, cmdArgs, {allowFail = false} = {}) {
  try {
    const out = execFileSync(cmd, cmdArgs, {cwd: gameDir, stdio: 'pipe', encoding: 'utf8'});
    return {ok: true, out};
  } catch (error) {
    const detail = String(error?.stderr || error?.stdout || error?.message || error).trim().slice(0, 400);
    if (allowFail) return {ok: false, error: detail};
    throw new Error(detail || String(error));
  }
}

function gltfTransformAvailable() {
  try {
    execFileSync('npx', ['--no-install', 'gltf-transform', '--version'], {cwd: gameDir, stdio: 'pipe'});
    return true;
  } catch {
    return false;
  }
}

const files = readdirSync(srcDir)
  .filter((f) => f.endsWith('.glb') && (!only || f.includes(only)))
  .sort();
if (!files.length) {
  console.log('run_assets: no GLBs matched in assets/models' + (only ? ' for ' + only : ''));
  process.exit(0);
}
mkdirSync(outDir, {recursive: true});
const ktx2 = !noKtx2 && gltfTransformAvailable();
const summary = [];
for (const file of files) {
  const src = path.join(srcDir, file);
  const dst = path.join(outDir, file);
  const before = statSync(src).size;
  const animated = file.includes('rigged') || file.includes('river_explorer');
  // gltf-transform v4: one `optimize` call (dedup/prune/weld/quantize are
  // built in). --simplify false: LODs are pre-authored, never generated
  // (Row 13). Draco for static GLBs, meshopt for the animated hero —
  // never both on the same primitive. The hero also skips join/flatten/
  // instance/palette, which would merge the skinned meshes.
  const args = ['optimize', src, dst,
    '--compress', animated ? 'meshopt' : 'draco',
    '--simplify', 'false',
    '--texture-compress', ktx2 ? 'ktx2' : 'false'];
  if (animated) args.push('--join', 'false', '--flatten', 'false', '--instance', 'false', '--palette', 'false');
  const result = run('npx', ['gltf-transform', ...args], {allowFail: true});
  if (!result.ok) {
    summary.push({file, ok: false, error: result.error});
    continue;
  }
  const after = statSync(dst).size;
  summary.push({
    file, ok: true,
    beforeBytes: before, afterBytes: after,
    ratio: Math.round((after / before) * 100) + '%',
    compression: animated ? 'meshopt' : 'draco',
    ktx2: ktx2 ? 'ktx2 textures compressed' : 'ktx2 skipped (encoder unavailable locally)',
  });
}
const manifest = {
  generatedAt: new Date().toISOString(),
  tool: '@gltf-transform/cli (MIT)',
  note: 'Optimized copies only — verified originals in assets/models are untouched. Adoption requires re-verification + new SHA manifests.',
  assets: summary,
};
writeFileSync(path.join(outDir, 'MANIFEST.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');
for (const s of summary) {
  console.log(s.ok
    ? `${s.file}: ${s.beforeBytes} -> ${s.afterBytes} bytes (${s.ratio}, ${s.compression}) — ${s.ktx2}`
    : `${s.file}: FAILED — ${s.error}`);
}
console.log('run_assets: manifest written to assets/models-optimized/MANIFEST.json');
