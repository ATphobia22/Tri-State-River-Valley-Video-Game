#!/usr/bin/env node
/**
 * Emit public/version.json at build time (Row 22): the running game
 * reads this file to show its version in Settings. Reads the version
 * from game/package.json and the short git SHA when available.
 * Run BEFORE vite build so the file lands in dist-babylon/.
 */
import {readFileSync, writeFileSync, mkdirSync} from 'node:fs';
import {execSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

const gameDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(path.join(gameDir, 'package.json'), 'utf8'));
let gitSha = null;
try {
  gitSha = execSync('git rev-parse --short HEAD', {cwd: gameDir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore']}).trim() || null;
} catch {
  gitSha = null;
}
const version = {
  version: pkg.version,
  name: pkg.name || 'tri-state-river-valley',
  gitSha,
  builtAt: new Date().toISOString(),
};
const publicDir = path.join(gameDir, 'public');
mkdirSync(publicDir, {recursive: true});
writeFileSync(path.join(publicDir, 'version.json'), JSON.stringify(version, null, 2) + '\n', 'utf8');
console.log('version.json:', JSON.stringify(version));
