'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {pathToFileURL} = require('node:url');

const mod = () => import(pathToFileURL(path.resolve(__dirname, '../babylon-preview/open-world-view.mjs')).href);

test('camera bookmarks cover core Mount Vernon landmarks', async () => {
  const {DEFAULT_BOOKMARKS, resolveViewToken} = await mod();
  assert.ok(DEFAULT_BOOKMARKS.length >= 4);
  const ids = new Set(DEFAULT_BOOKMARKS.map((b) => b.landmarkId));
  assert.ok(ids.has('courthouse'));
  assert.ok(ids.has('riverfront') || ids.has('riverbend'));
  const token = resolveViewToken('courthouse');
  assert.equal(token.landmarkId, 'courthouse');
  assert.ok(Number.isFinite(token.target.x));
});

test('permalink round-trip encodes view, layers, quality, hour', async () => {
  const {parseViewPermalink, serializeViewPermalink} = await mod();
  const q = serializeViewPermalink({
    view: 'courthouse',
    layers: ['terrain', 'buildings', 'river'],
    quality: 'high',
    hour: 17,
  });
  const p = parseViewPermalink(q);
  assert.equal(p.view, 'courthouse');
  assert.deepEqual([...p.layers], ['terrain', 'buildings', 'river']);
  assert.equal(p.quality, 'high');
  assert.equal(p.hour, 17);
});

test('layer stacks partition game layers without survey claims', async () => {
  const {LAYER_STACKS, ALL_LAYER_IDS, OPEN_WORLD_VIEW_POLICY} = await mod();
  assert.ok(LAYER_STACKS.length >= 3);
  assert.ok(ALL_LAYER_IDS.includes('buildings'));
  assert.equal(OPEN_WORLD_VIEW_POLICY.surveyAuthority, false);
  assert.equal(OPEN_WORLD_VIEW_POLICY.failOpen, true);
});
