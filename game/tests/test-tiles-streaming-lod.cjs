'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {pathToFileURL} = require('node:url');

const mod = () => import(pathToFileURL(path.resolve(__dirname, '../babylon-preview/tiles-streaming-lod.mjs')).href);

test('higher detail radius yields finer SSE and larger cache', async () => {
  const {resolveTilesStreamingPolicy} = await mod();
  const low = resolveTilesStreamingPolicy(300);
  const high = resolveTilesStreamingPolicy(2000);
  assert.ok(high.errorTarget < low.errorTarget);
  assert.ok(high.maxTiles > low.maxTiles);
  assert.ok(high.maxBytesSize > low.maxBytesSize);
  assert.equal(high.surveyAuthority, false);
});

test('applyTilesStreamingPolicy is fail-open on empty renderer', async () => {
  const {applyTilesStreamingPolicy, resolveTilesStreamingPolicy} = await mod();
  const r = applyTilesStreamingPolicy(null, resolveTilesStreamingPolicy(800));
  assert.equal(r.applied, false);
  const fake = {errorTarget: 16, lruCache: {maxSize: 10, minSize: 2}};
  const out = applyTilesStreamingPolicy(fake, resolveTilesStreamingPolicy(1200, {maxTiles: 40}));
  assert.equal(out.applied, true);
  assert.equal(fake.errorTarget, out.policy.errorTarget);
  assert.equal(fake.lruCache.maxSize, 40);
});

test('snapshotTilesStreaming handles absent renderer', async () => {
  const {snapshotTilesStreaming} = await mod();
  assert.equal(snapshotTilesStreaming(null).state, 'absent');
});
