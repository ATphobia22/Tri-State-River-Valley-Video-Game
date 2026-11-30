const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const repoRoot = path.resolve(__dirname, '../..');
const tileRoot = path.join(repoRoot, 'auto-3d-city-builder/tiles/mount-vernon');
const tilesetPath = path.join(tileRoot, 'tileset.json');

function contentUris(tile, output = []) {
  if (tile?.content?.uri) output.push(tile.content.uri);
  for (const content of tile?.contents || []) {
    if (content?.uri) output.push(content.uri);
  }
  for (const child of tile?.children || []) contentUris(child, output);
  return output;
}

test('published Mount Vernon tileset never references missing binary payloads', () => {
  const tileset = JSON.parse(fs.readFileSync(tilesetPath, 'utf8'));
  const uris = contentUris(tileset.root);
  for (const uri of uris) {
    assert.ok(!uri.startsWith('/') && !uri.includes('..'), 'tile content URI must stay inside the package');
    assert.ok(fs.existsSync(path.resolve(tileRoot, uri)), 'missing tileset payload: ' + uri);
  }
});

test('vegetation instance metadata is complete and references a real prototype', () => {
  const tileset = JSON.parse(fs.readFileSync(tilesetPath, 'utf8'));
  const instancePath = path.join(tileRoot, 'tree_instances.json');
  const instanceUri = tileset.extras?.instancing?.vegetation;
  if (!instanceUri) {
    assert.equal(fs.existsSync(instancePath), false, 'unreferenced placeholder instance manifests must be removed');
    return;
  }
  const manifest = JSON.parse(fs.readFileSync(path.resolve(tileRoot, instanceUri), 'utf8'));
  assert.equal(manifest.count, manifest.instances?.length, 'declared instance count must match actual transforms');
  assert.ok(manifest.count >= 1);
  assert.ok(fs.existsSync(path.resolve(tileRoot, manifest.prototype)), 'instance prototype GLB must exist');
});

test('streaming policy refuses a metadata-only tileset without renderable content', async () => {
  const source = fs.readFileSync(
    path.join(repoRoot, 'auto-3d-city-builder/viewer/streaming_policy.js'), 'utf8'
  );
  const sandbox = {
    navigator: { onLine: true },
    AbortController,
    setTimeout,
    clearTimeout,
    fetch: async () => ({
      ok: true,
      json: async () => ({
        asset: { version: '1.1' },
        root: { boundingVolume: { sphere: [0, 0, 0, 1] }, geometricError: 0, children: [] }
      })
    })
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.runInNewContext(source, sandbox);
  const result = await sandbox.RVStreamingPolicy.probeTileset('/tileset.json', 100);
  assert.equal(result, null, 'empty tilesets must not be reported as a usable streamed world');
});
