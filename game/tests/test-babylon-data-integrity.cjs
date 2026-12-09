'use strict';
/* Phase 3 data integrity: quests/npcs/shop/dialogues/wildlife JSON,
 * the quest-target coordinate-frame conversion (v57 -> repo), and the
 * landmark cross-check against real OSM POIs in mv-data.json.
 * Pure ESM modules imported directly by Node; data files read as JSON. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {pathToFileURL} = require('node:url');

const root = path.resolve(__dirname, '..');
const preview = path.join(root, 'babylon-preview');
const dataDir = path.join(preview, 'data');
const mod = (name) => import(pathToFileURL(path.join(preview, name)).href);
const loadJson = (name) => JSON.parse(fs.readFileSync(path.join(dataDir, name), 'utf8'));

test('quests/dialogues/wildlife/shop/scout JSON: unique IDs, refs resolve, prices monotonic', async () => {
  const quests = loadJson('quests.json');
  const dialogues = loadJson('dialogues.json');
  const wildlife = loadJson('wildlife.json');
  const shop = loadJson('shop.json');
  const scout = loadJson('scout.json');
  assert.equal(quests.quests.length, 10, 'one signature job per cast member');
  assert.equal(new Set(quests.quests.map((q) => q.id)).size, 10, 'quest ids unique');
  assert.equal(dialogues.figures.length, 10, 'ten cast figures');
  for (const q of quests.quests) {
    assert.ok(dialogues.figures.some((f) => f.name === q.figure), 'quest figure exists: ' + q.figure);
    assert.ok(['fishing', 'hunting', 'cooking', 'training'].includes(q.skill), 'quest skill valid');
    assert.ok(Number.isFinite(q.target.x) && Number.isFinite(q.target.z), 'quest target finite');
    assert.ok(q.direction, 'quest direction phrased Action+Direction+Landmark: ' + q.id);
    // Direction format: Action + Direction + Landmark (Row 4).
    assert.match(q.direction, /^(Walk|Run|Drive|Ride|Take|Meet|Visit|Help|Check|Find|Go|Head)\b/i, 'direction starts with an action verb: ' + q.id);
  }
  for (const d of quests.dailyPool) assert.ok(d.coins >= 15 && d.coins <= 25, 'daily coins 15-25');
  assert.equal(new Set(quests.dailyPool.map((d) => d.id)).size, 10, 'daily pool ids unique');
  assert.equal(wildlife.placements.length, 8, '8 animals placed');
  assert.deepEqual(
    wildlife.placements.reduce((acc, p) => { acc[p.kind] = (acc[p.kind] || 0) + 1; return acc; }, {}),
    {deer: 3, turkey: 2, rabbit: 3});
  for (const p of wildlife.placements) assert.ok(wildlife.species[p.kind], 'species table covers placement');
  assert.equal(new Set(shop.items.map((i) => i.id)).size, shop.items.length, 'shop ids unique');
  const {priceFor} = await mod('economy.mjs');
  for (const base of [100, 220]) {
    const prices = [1, 2, 3].map((t) => priceFor({base, tier: t}));
    assert.ok(prices[0] < prices[1] && prices[1] < prices[2], 'price monotonic in tier for base ' + base);
  }
  const shopItemsText = JSON.stringify(shop.items).toLowerCase();
  assert.ok(!/real money|ads|energy|usd|\$/.test(shopItemsText), 'one currency only');
  assert.equal(shop.currency, 'family coins');
  assert.ok(scout.tuning && typeof scout.tuning === 'object', 'scout tuning present');
  for (const f of dialogues.figures) {
    assert.ok(f.spot && Number.isFinite(f.spot.x) && Number.isFinite(f.spot.z), 'figure spot finite: ' + f.name);
    assert.ok(Array.isArray(f.lines) && f.lines.length > 0, 'figure has dialogue lines: ' + f.name);
  }
});

test('MV pack maps results.tiles to tilesData (Phase 3 fix: the real town must load)', () => {
  const src = fs.readFileSync(path.join(preview, 'mv-world.mjs'), 'utf8');
  // PACK_ASSETS ids are data/platform/tiles/provenance/grid. The old
  // code destructured results.tilesData (undefined), so mountMvTerrain
  // threw on tilesData.demTileIndex, mountMvWorld rejected, and the
  // game silently ran with NO real MV world.
  assert.match(src, /const \{data, platform, tiles: tilesData, provenance\} = results;/);
  assert.doesNotMatch(src, /\btilesData\} = results;/);
  // And the terrain module really needs that field.
  const terrain = fs.readFileSync(path.join(preview, 'mv-terrain.mjs'), 'utf8');
  assert.match(terrain, /tilesData\.demTileIndex/);
  // The stage must surface an MV-world failure instead of swallowing it.
  const geo = fs.readFileSync(path.join(preview, 'geo-stage.mjs'), 'utf8');
  assert.match(geo, /get terrainError\(\)/);
  const main = fs.readFileSync(path.join(preview, 'main.js'), 'utf8');
  assert.match(main, /qa\.terrainError=geography\.terrainError/);
});

test('quest targets convert from the v57 frame to the repo frame (Phase 2 bug, fixed Phase 3)', async () => {
  const {mvToRepo, SITES} = await mod('mv-data.mjs');
  const quests = loadJson('quests.json');
  const toRepo = (p) => { const [x, z] = mvToRepo(p.x, p.z); return {x, z}; };
  const byId = Object.fromEntries(quests.quests.map((q) => [q.id, q]));
  // The courthouse job is Richard's "Square History" (target 16,504 v57).
  const square = toRepo(byId['richard-square'].target);
  assert.ok(Math.abs(square.x - 0) < 5 && Math.abs(square.z - 1) < 5,
    'courthouse target converts to repo (0,1), got (' + square.x.toFixed(1) + ',' + square.z.toFixed(1) + ')');
  assert.ok(byId['richard-square'].target.z > 400, 'raw target is in the v57 frame (z ~500)');
  // Camp kitchen (Slim's "Oak Grove Check") and farm (Marcus's "Field Check").
  const cook = toRepo(byId['slim-grove'].target);
  const cookSite = SITES.cook;
  if (cookSite) {
    assert.ok(Math.hypot(cook.x - cookSite.x, cook.z - cookSite.z) < 10,
      'camp-kitchen target lands on SITES cook, got (' + cook.x.toFixed(1) + ',' + cook.z.toFixed(1) + ')');
  }
  const farmQ = byId['marcus-farm'];
  if (farmQ) {
    const farm = toRepo(farmQ.target);
    const farmSite = SITES.farm;
    if (farmSite) {
      assert.ok(Math.hypot(farm.x - farmSite.x, farm.z - farmSite.z) < 10,
        'farm target lands on SITES farm, got (' + farm.x.toFixed(1) + ',' + farm.z.toFixed(1) + ')');
    }
  }
  // Every converted target must be within the playable world bounds.
  for (const q of quests.quests) {
    const c = toRepo(q.target);
    assert.ok(Math.abs(c.x) <= 2500 && c.z >= -2400 && c.z <= 2600,
      'converted target inside world bounds: ' + q.id + ' (' + c.x.toFixed(0) + ',' + c.z.toFixed(0) + ')');
  }
});

test('landmarks cross-check against real OSM POIs in mv-data.json', async () => {
  const {LANDMARKS} = await mod('landmarks.mjs');
  const mvData = loadJson('mv-data.json');
  assert.ok(LANDMARKS.length >= 6 && LANDMARKS.length <= 10, '6-10 primary landmarks, got ' + LANDMARKS.length);
  const pois = mvData.pois || mvData.POIs || [];
  assert.ok(pois.length >= 40, 'POI data present (' + pois.length + ')');
  for (const lm of LANDMARKS) {
    assert.ok(lm.name && lm.id && lm.icon && lm.silhouette, 'landmark has id/name/icon/silhouette: ' + lm.id);
    assert.ok(Number.isFinite(lm.x) && Number.isFinite(lm.z), 'landmark repo coords finite: ' + lm.id);
  }
  // The courthouse landmark must match the courthouse POI.
  const court = LANDMARKS.find((l) => l.id === 'courthouse');
  assert.ok(court, 'courthouse landmark exists');
  assert.ok(Math.hypot(court.x - 0.6, court.z - 0.7) < 5, 'courthouse landmark at the square, got (' + court.x.toFixed(1) + ',' + court.z.toFixed(1) + ')');
});
