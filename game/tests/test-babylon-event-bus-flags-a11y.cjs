'use strict';
/* Phase 3 event bus, feature flags, WCAG contrast, input remap,
 * texture budget (Rows 7, 8, 22, 38). */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {pathToFileURL} = require('node:url');

const root = path.resolve(__dirname, '..');
const preview = path.join(root, 'babylon-preview');
const mod = (name) => import(pathToFileURL(path.join(preview, name)).href);

test('event bus: on/once/off/emit, listener errors isolated', async () => {
  const {createEventBus} = await mod('event-bus.mjs');
  const bus = createEventBus();
  const seen = [];
  bus.on('coins-changed', (e) => seen.push(['a', e.delta]));
  bus.once('quest-updated', (e) => seen.push(['once', e.id]));
  bus.on('quest-updated', () => { throw new Error('a bad listener must not break the bus'); });
  bus.on('quest-updated', (e) => seen.push(['b', e.id]));
  bus.emit('coins-changed', {delta: 5});
  bus.emit('quest-updated', {id: 'slim-grove'});
  bus.emit('quest-updated', {id: 'deni-shop'});
  assert.deepEqual(seen, [['a', 5], ['once', 'slim-grove'], ['b', 'slim-grove'], ['b', 'deni-shop']],
    'once fires once, errors isolated, order preserved');
  assert.equal(bus.listenerCount('quest-updated'), 2, 'two quest listeners remain');
  const fn = () => seen.push(['c', 1]);
  bus.on('time-changed', fn);
  bus.off('time-changed', fn);
  bus.emit('time-changed', {});
  assert.ok(!seen.some((s) => s[0] === 'c'), 'off removes the listener');
  assert.equal(bus.listenerCount('no-such-event'), 0, 'unknown event has no listeners');
});

test('feature flags: defaults, unknown flags ignored, missing -> safe default', async () => {
  const {cleanFlags, isEnabled, DEFAULT_FLAGS} = await mod('flags-core.mjs');
  const flags = JSON.parse(fs.readFileSync(path.join(preview, 'data', 'flags.json'), 'utf8'));
  const cleaned = cleanFlags(flags);
  assert.equal(cleaned.harvestFair, true, 'harvestFair on by default');
  assert.equal(cleaned.winterEvent, false, 'winterEvent off by default');
  assert.equal(cleaned.newQuestChain, false, 'newQuestChain off by default');
  const weird = cleanFlags({harvestFair: 'yes', dailyBoard: false, bogusFlag: true});
  assert.equal(weird.harvestFair, true, 'non-boolean falls back to the default');
  assert.equal(weird.dailyBoard, false, 'explicit false respected');
  assert.ok(!('bogusFlag' in weird), 'unknown flags are dropped');
  assert.deepEqual(Object.keys(cleaned).sort(), Object.keys(DEFAULT_FLAGS).sort(), 'cleaned flags match the known set');
  assert.equal(isEnabled(null, 'harvestFair'), true, 'null flags -> default');
  assert.equal(isEnabled({shareEnabled: false}, 'shareEnabled'), false, 'explicit off respected');
});

function parseColor(str) {
  const m = str.trim().match(/rgba?\(([^)]+)\)/);
  if (!m) return null;
  const parts = m[1].split(',').map((s) => parseFloat(s));
  return {r: parts[0], g: parts[1], b: parts[2], a: parts.length > 3 ? parts[3] : 1};
}
function composite(fg, bg) {
  const a = fg.a;
  return {r: fg.r * a + bg.r * (1 - a), g: fg.g * a + bg.g * (1 - a), b: fg.b * a + bg.b * (1 - a)};
}
function luminance(c) {
  const f = (v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); };
  return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
}
function contrastRatio(fg, bg) {
  const l1 = luminance(fg), l2 = luminance(bg);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

test('WCAG 2.2 AA: HTML UI text/background pairs are >= 4.5:1 (Row 7)', async () => {
  const html = fs.readFileSync(path.join(root, 'babylon-preview.html'), 'utf8');
  // Pairs actually used, composited over the dark page backdrop (#0e2a24).
  const backdrop = {r: 14, g: 42, b: 36};
  const pairs = [
    ['HUD text #f5f3df on rgba(6,12,16,.72)', '#f5f3df', 'rgba(6,12,16,.72)'],
    ['dialogue text #fff on rgba(6,12,16,.92)', '#ffffff', 'rgba(6,12,16,.92)'],
    ['toast text #fff on rgba(6,12,16,.85)', '#ffffff', 'rgba(6,12,16,.85)'],
    ['journal text #fff on rgba(6,12,16,.9)', '#ffffff', 'rgba(6,12,16,.9)'],
  ];
  for (const [label, fgHex, bgRgba] of pairs) {
    const fg = parseColor(fgHex.startsWith('#')
      ? `rgb(${parseInt(fgHex.slice(1, 3), 16)},${parseInt(fgHex.slice(3, 5), 16)},${parseInt(fgHex.slice(5, 7), 16)})`
      : fgHex);
    const bg = composite(parseColor(bgRgba), backdrop);
    const ratio = contrastRatio(fg, bg);
    assert.ok(ratio >= 4.5, label + ' contrast ' + ratio.toFixed(2) + ':1 must be >= 4.5:1');
  }
  // The pairs must actually appear in the shipped page.
  assert.ok(html.includes('#f5f3df'), 'HUD colour present in the page');
  assert.ok(html.includes('rgba(6,12,16,.92)'), 'dialogue background present in the page');
});

test('input remap: keyMap redirects W to ArrowUp and clears on blur', async () => {
  const {createInput} = await mod('input.mjs');
  const input = createInput({keyMap: {w: 'arrowup', arrowup: 'w'}});
  input.keyDown('arrowup');
  let out = input.poll({mode: 'walk'});
  assert.equal(out.moveY, 1, 'remapped ArrowUp walks forward');
  input.keyUp('arrowup');
  input.keyDown('w');
  out = input.poll({mode: 'walk'});
  assert.equal(out.moveY, 1, 'remapped W also walks forward (swap)');
  input.clearAll();
  out = input.poll({mode: 'walk'});
  assert.equal(out.moveY, 0, 'clearAll stops movement');
  const plain = createInput();
  plain.keyDown('w');
  assert.equal(plain.poll({mode: 'walk'}).moveY, 1, 'unmapped W walks forward');
  plain.setDialogueOpen(true);
  assert.equal(plain.poll({mode: 'walk'}).moveY, 0, 'open dialogue blocks movement');
});

test('texture budget: register/refuse/evict LRU far-first (Row 38)', async () => {
  const {createTextureBudget, textureBytes} = await mod('texture-stream.mjs');
  assert.equal(textureBytes(1024, 832), Math.round(1024 * 832 * 4 * 1.33), 'residency formula w*h*4*1.33');
  const budget = createTextureBudget({maxBytes: 10 * 1024 * 1024});
  assert.equal(budget.register('near', 1024, 1024).ok, true, 'first tile fits');
  assert.equal(budget.register('mid', 1024, 1024).ok, false, 'second 5.6 MB tile refuses over a 10 MB budget');
  const snap = budget.snapshot();
  assert.equal(snap.used, textureBytes(1024, 1024), 'used bytes tracked');
  assert.equal(snap.entries, 1, 'one tile resident');
  budget.touch('near');
  // Asking for a 2048x2048 tile (22 MB) forces an eviction: the budget
  // only has ~4.9 MB free after the one resident tile.
  const evicted = budget.evictFor(textureBytes(2048, 2048));
  assert.deepEqual(evicted.freed, ['near'], 'evictFor frees the LRU tile');
  assert.equal(budget.snapshot().entries, 0, 'budget empty after eviction');
  budget.register('a', 512, 512);
  budget.register('b', 512, 512);
  budget.release('a');
  assert.equal(budget.snapshot().entries, 1, 'release removes one tile');
});
