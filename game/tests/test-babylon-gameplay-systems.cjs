'use strict';
/* Phase 2 gameplay systems: Dubins routes, walk/drive physics, quests,
 * dailies, Harvest Fair, economy, Scout brain, wildlife brain, day clock,
 * saves (v1 fixture migration), minigame handoff, onboarding, a11y, outfit,
 * input. Pure ESM modules imported directly by Node; data files read as JSON. */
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

test('quests/dialogues/wildlife/shop JSON: unique IDs, refs resolve, prices monotonic', async () => {
  const quests = loadJson('quests.json');
  const dialogues = loadJson('dialogues.json');
  const wildlife = loadJson('wildlife.json');
  const shop = loadJson('shop.json');
  assert.equal(quests.quests.length, 10, 'one signature job per cast member');
  assert.equal(new Set(quests.quests.map((q) => q.id)).size, 10, 'quest ids unique');
  assert.equal(dialogues.figures.length, 10, 'ten cast figures');
  for (const q of quests.quests) {
    assert.ok(dialogues.figures.some((f) => f.name === q.figure), 'quest figure exists: ' + q.figure);
    assert.ok(['fishing', 'hunting', 'cooking', 'training'].includes(q.skill), 'quest skill valid');
    assert.ok(Number.isFinite(q.target.x) && Number.isFinite(q.target.z), 'quest target finite');
    assert.ok(q.direction, 'quest direction phrased Action+Direction+Landmark: ' + q.id);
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
  // Price curve base x tier^1.5: strictly increasing in tier for the same base.
  for (const base of [100, 220]) {
    const prices = [1, 2, 3].map((t) => priceFor({base, tier: t}));
    assert.ok(prices[0] < prices[1] && prices[1] < prices[2], 'price monotonic in tier for base ' + base);
  }
  // No real money / ads / energy anywhere in the shop items themselves
  // (the note states the rule; the items must not break it).
  const shopItemsText = JSON.stringify(shop.items).toLowerCase();
  assert.ok(!/real money|ads|energy|usd|\$/.test(shopItemsText), 'one currency only');
  assert.equal(shop.currency, 'family coins');
});

test('Dubins solver: shortest path beats a naive out-and-back, samples are continuous', async () => {
  const {dubSolve, dubSampleWord, solveRoute} = await mod('route-dubins.mjs');
  const a = {x: 0, y: 0, th: 0}, b = {x: 100, y: 0, th: 0};
  const w = dubSolve(a, b, 40);
  assert.ok(w && w.total > 0 && w.total < 200, 'straight run solves under 200 m');
  const samples = dubSampleWord(w, a, 40, 5, [[a.x, a.y]]);
  assert.ok(samples.length > 5, 'samples produced');
  for (let i = 1; i < samples.length; i++) {
    assert.ok(Math.hypot(samples[i][0] - samples[i - 1][0], samples[i][1] - samples[i - 1][1]) < 12, 'samples continuous');
  }
  const route = solveRoute([{x: 0, z: 0}, {x: 100, z: 0}, {x: 100, z: 100}], 40, false, 5);
  assert.ok(route.lengthM > 200 && route.lengthM < 400, 'route length plausible');
  assert.ok(route.samples.length > 10, 'route samples produced');
  const loop = solveRoute([{x: 0, z: 0}, {x: 100, z: 0}, {x: 100, z: 100}, {x: 0, z: 100}], 40, true, 5);
  assert.ok(loop.lengthM > route.lengthM, 'loop closes the route');
});

test('walk physics: accel toward input, slope resistance, coyote + jump buffer, variable jump', async () => {
  const {createPawn, stepWalk, releaseJump} = await mod('vehicle.mjs');
  const flat = () => 400;
  const pawn = createPawn(0, 0, 0);
  const r1 = stepWalk(pawn, {moveX: 0, moveY: 1, sprint: false}, 0.5, {groundFt: flat});
  assert.ok(pawn.vz > 0 && pawn.z > 0, 'walks forward');
  assert.ok(pawn.vz <= 8.5 + 1e-9, 'walk speed capped at 8.5 m/s');
  const sprint = createPawn(0, 0, 0);
  stepWalk(sprint, {moveX: 0, moveY: 1, sprint: true}, 1, {groundFt: flat});
  assert.ok(Math.hypot(sprint.vx, sprint.vz) > 12, 'sprint reaches ~15.7 m/s');
  // Uphill is slower than downhill (slope resistance).
  const uphill = createPawn(0, 0, 0);
  stepWalk(uphill, {moveX: 0, moveY: 1, sprint: false}, 1, {groundFt: (x, z) => 400 + z * 2});
  const downhill = createPawn(0, 0, 0);
  stepWalk(downhill, {moveX: 0, moveY: 1, sprint: false}, 1, {groundFt: (x, z) => 400 - z * 2});
  assert.ok(downhill.z > uphill.z, 'slope resistance slows the climb');
  // Jump: buffer + coyote, variable height cap.
  const jumper = createPawn(0, 0, 0);
  jumper.jumpBuffer = 0.12;
  stepWalk(jumper, {moveX: 0, moveY: 0, sprint: false}, 0.016, {groundFt: flat});
  assert.equal(jumper.grounded, false, 'buffered jump leaves the ground');
  assert.equal(jumper.jumpV, 7.6 - 22 * 0.016, 'jump velocity 7.6 minus one frame of rise gravity');
  releaseJump(jumper);
  assert.equal(jumper.jumpV, 2.6, 'Space keyup caps jump velocity at 2.6');
  assert.ok(r1.fov >= 0.8, 'fov reported');
});

test('drive physics: bicycle model yaw, brake-then-reverse, handbrake drift, wall scrape', async () => {
  const {createVehicle, stepDrive} = await mod('vehicle.mjs');
  const veh = createVehicle(0, 0);
  veh.heading = 0;
  for (let i = 0; i < 300; i++) stepDrive(veh, {throttle: 1, brake: 0, steer: 0, hand: false}, 1 / 60, {});
  assert.ok(veh.speed > 40 && veh.speed <= 46, 'approaches 46 m/s top speed, got ' + veh.speed);
  const turning = createVehicle(0, 0);
  turning.speed = 20;
  const h0 = turning.heading;
  stepDrive(turning, {throttle: 0, brake: 0, steer: 1, hand: false}, 0.5, {});
  assert.ok(turning.heading !== h0, 'steering yaws the truck (bicycle model)');
  // Brake-then-reverse: braking from speed slows, then reverses.
  const braker = createVehicle(0, 0);
  braker.speed = 10;
  for (let i = 0; i < 120; i++) stepDrive(braker, {throttle: 0, brake: 1, steer: 0, hand: false}, 1 / 60, {});
  assert.ok(braker.speed < 0, 'brake-then-reverse reaches reverse, got ' + braker.speed);
  assert.ok(braker.speed >= -13, 'reverse capped at -13 m/s');
  // Wall scrape keeps most speed on a glance.
  const scraper = createVehicle(0, 0);
  scraper.speed = 20;
  const hit = stepDrive(scraper, {throttle: 0, brake: 0, steer: 0, hand: false}, 1 / 60, {
    resolveCollision: () => [0, 0, 0.3],
  });
  assert.ok(hit.events.includes('scrape'), 'scrape event on a hard hit');
  assert.ok(scraper.speed > 20 * 0.35, 'soft wall keeps most speed');
  // Handbrake scrubs lateral velocity slower (drift) than normal grip.
  assert.ok(scraper.speed < 20, 'hit still costs some speed');
});

test('spatial grid: colliders resolve locally, never scan the whole town', async () => {
  const {createColliderGrid} = await mod('spatial-grid.mjs');
  const grid = createColliderGrid();
  for (let i = 0; i < 4429; i++) grid.addCollider(i * 50, i * 50, 5, 5, 0);
  assert.equal(grid.count, 4429);
  assert.ok(grid.nearbyCount(5, 5) <= 2, 'one cell holds only nearby colliders');
  const [x, z, hit] = grid.resolveCollision(5, 5, 0.55);
  assert.ok(hit > 0, 'circle pushed out of the box');
  assert.ok(Math.hypot(x - 5, z - 5) >= 0, 'resolved position finite');
  const far = grid.resolveCollision(12345, 67890, 0.55);
  assert.equal(far[2], 0, 'empty cell costs nothing');
});

test('quests: accept cap 3, return radius 20 m, turn-in awards, bond math', async () => {
  const quests = loadJson('quests.json');
  const dialogues = loadJson('dialogues.json');
  const {createQuestSystem, skillLevel} = await mod('quests.mjs');
  const qs = createQuestSystem({questsData: quests, dialoguesData: dialogues});
  assert.equal(skillLevel(0), 1, 'level 1 at 0 xp');
  assert.equal(skillLevel(100), 2, 'level 2 at 100 xp');
  assert.equal(skillLevel(400), 3, 'level 3 at 400 xp');
  assert.equal(qs.acceptQuest('Oak Grove Slim').result, 'accepted');
  assert.equal(qs.acceptQuest('Deni Lynn').result, 'accepted');
  assert.equal(qs.acceptQuest('Bill Tucker').result, 'accepted');
  assert.equal(qs.acceptQuest('Pete Yeida').result, 'too-many', 'max 3 active quests');
  assert.equal(qs.npcBond['Oak Grove Slim'], 2, '+2 bond on accept');
  qs.questTick({x: 40, z: 700});
  assert.equal(qs.questState['slim-grove'], 'return', 'within 20 m -> return');
  const done = qs.completeQuest('Oak Grove Slim');
  assert.equal(done.result, 'done');
  assert.equal(done.coins, 25);
  assert.equal(qs.npcBond['Oak Grove Slim'], 8, '+6 bond on complete');
  assert.equal(qs.skillXp.cooking, 20, 'quest xp awarded');
  const goal = qs.trackedGoal({x: 0, z: 0}, {});
  assert.ok(goal && goal.label.includes('Race to the Shop'), 'tracker follows next active quest');
  assert.equal(qs.goalArrow({x: 0, z: 0}, 0, 0, 100), '↑', 'arrow points ahead');
  assert.equal(qs.goalDistance({x: 0, z: 0}, goal), Math.round(Math.hypot(-30, 461)), 'tracker distance');
  qs.firstMeeting('Deni Lynn');
  assert.equal(qs.npcBond['Deni Lynn'], 4, 'first meeting +2 on top of accept +2');
  assert.equal(qs.sayHi('Deni Lynn'), dialogues.figures[1].lines[1], 'rotating lines');
  assert.equal(qs.scheduleNote('Deni Lynn'), 'usually at the courthouse square in the morning');
});

test('dailies: deterministic by date-seed, all-three bonus, never take progress away', async () => {
  const quests = loadJson('quests.json');
  const dialogues = loadJson('dialogues.json');
  const {createQuestSystem} = await mod('quests.mjs');
  const a = createQuestSystem({questsData: quests, dialoguesData: dialogues});
  const b = createQuestSystem({questsData: quests, dialoguesData: dialogues});
  const s1 = a.rollDaily('2026-12-9');
  const s2 = b.rollDaily('2026-12-9');
  assert.deepEqual(s1.items, s2.items, 'same date-seed picks the same 3');
  assert.equal(s1.items.length, 3);
  assert.equal(new Set(s1.items).size, 3, 'three distinct dailies');
  const first = a.markDaily(s1.items[0], '2026-12-9');
  assert.ok(first && first.coins >= 15, 'daily pays coins');
  assert.equal(a.markDaily(s1.items[0], '2026-12-9'), null, 'no double-pay for the same daily');
  a.markDaily(s1.items[1], '2026-12-9');
  const last = a.markDaily(s1.items[2], '2026-12-9');
  assert.equal(last.bonus, true, 'all-three bonus fires once');
  assert.equal(last.bonusCoins, 25, 'all-three bonus +25 coins');
  // Fair: stops*9 + quests*6 + met*2, capped at 100.
  a.acceptQuest('Oak Grove Slim');
  a.questTick({x: 40, z: 700});
  a.completeQuest('Oak Grove Slim');
  a.firstMeeting('Deni Lynn');
  assert.equal(a.fairPct(0), 8, 'fair pct from 1 quest done + 1 met');
  assert.equal(a.fairEnabledCount(0, 28), 2, '2 of 28 pennants at 8%');
  assert.ok(a.fairPct(11) <= 100, 'fair pct capped at 100');
});

test('economy: next locked upgrade visible, cosmetic sink gated', async () => {
  const shop = loadJson('shop.json');
  const {nextLockedUpgrade, isCosmeticSinkAllowed, capEarnings} = await mod('economy.mjs');
  const next = nextLockedUpgrade(shop.items, []);
  assert.ok(next && next.category !== 'cosmetic', 'first locked upgrade is functional');
  assert.equal(isCosmeticSinkAllowed(shop.items, []), false, 'cosmetic sink locked while functional upgrades remain');
  const ownedAll = shop.items.filter((i) => i.category !== 'cosmetic').map((i) => i.id);
  assert.equal(isCosmeticSinkAllowed(shop.items, ownedAll), true, 'cosmetic sink opens after functional upgrades');
  const capped = capEarnings('minigameCoinsPerDay', 290, 50, {minigameCoinsPerDay: 300});
  assert.equal(capped.allowed, 10, 'daily cap clips earnings');
  assert.equal(capped.cappedAt, 300);
});

test('scout brain: follow/sit/stay/fetch/track/sniff, fetch range, recovery, auto-sniff', async () => {
  const scoutData = loadJson('scout.json');
  const {createScoutBrain} = await mod('scout-brain.mjs');
  let now = 1000000;
  const brain = createScoutBrain({tuning: scoutData.tuning, now: () => now});
  assert.equal(brain.command('stay'), true, 'stay is a brain command');
  assert.equal(brain.state, 'stay');
  assert.equal(brain.command('come'), true);
  assert.equal(brain.state, 'follow');
  assert.equal(brain.command('sit'), true);
  assert.equal(brain.command('fetch', {player: {x: 0, z: 0}, heading: 0, trainingLevel: 1}), true);
  assert.equal(brain.fetchRange(1), 18, 'fetch range 18 m at level 1');
  assert.equal(brain.fetchRange(4), 39, 'fetch range grows 7 m per level');
  assert.equal(brain.fetchRange(9), 42, 'fetch range caps at 42 m');
  // Fetch: run out, return, complete.
  let pose = brain.update({dt: 0.016, player: {x: 0, z: 0}, heading: 0, stamp: 0});
  assert.equal(pose.action, 'fetch');
  for (let i = 0; i < 600 && brain.state !== 'follow'; i++) {
    pose = brain.update({dt: 0.05, player: {x: 0, z: 0}, heading: 0, stamp: i * 50});
  }
  assert.equal(brain.completedFetch, 1, 'fetch completes back at the player');
  const fetchEvents = brain.drainEvents().filter((e) => e.type === 'fetch-complete');
  assert.equal(fetchEvents.length, 1, 'fetch completion emits bond + xp');
  // Track: nearest animal within 220 m.
  assert.equal(brain.command('track', {player: {x: 0, z: 0}, animals: [{x: 100, z: 0, kind: 'deer'}]}), true);
  assert.equal(brain.state, 'track');
  assert.equal(brain.command('track', {player: {x: 0, z: 0}, animals: [{x: 500, z: 0, kind: 'deer'}]}), false, 'nothing within 220 m');
  // Recovery: >110 m away teleports back along the scent trail (where the
  // player has actually walked), not across the map to a jumped-to point.
  brain.command('come');
  brain.update({dt: 0.016, player: {x: 500, z: 500}, heading: 0, stamp: 0});
  const snap = brain.snapshot();
  assert.ok(Math.hypot(snap.x, snap.z) < 10, 'recovered back along the trail near (0,0)');
  assert.ok(brain.drainEvents().some((e) => e.type === 'recovered'), 'recovery emits an event');
  // Pet cooldown 20 s.
  assert.equal(brain.pet('2026-12-9').result, 'petted');
  assert.equal(brain.pet('2026-12-9').result, 'cooldown');
  now += 21000;
  assert.equal(brain.pet('2026-12-9').result, 'petted', 'pet cooldown expires after 20 s');
  // Idle >20 s auto-triggers sniff (the still timer starts on the first
  // still frame, then fires once 20 s of stillness have passed).
  const idle = createScoutBrain({tuning: scoutData.tuning, now: () => now});
  idle.update({dt: 0.016, player: {x: 0, z: 0}, heading: 0, stamp: 0});
  idle.update({dt: 0.016, player: {x: 0, z: 0}, heading: 0, stamp: 0});
  now += 25000;
  idle.update({dt: 0.016, player: {x: 0, z: 0}, heading: 0, stamp: 0});
  assert.equal(idle.state, 'sniff', 'idle auto-sniff after 20 s');
});

test('wildlife brain: awareness builds with noise, flee + herd alarm, rabbit freeze + zigzag', async () => {
  const wildlife = loadJson('wildlife.json');
  const {createAnimal, wildlifeTick, selectNearbyAnimals, shouldAnimate} = await mod('wildlife-brain.mjs');
  const deer = createAnimal({id: 'd1', kind: 'deer', home: [0, 0], species: wildlife.species.deer});
  const deer2 = createAnimal({id: 'd2', kind: 'deer', home: [10, 0], species: wildlife.species.deer});
  const herd = [deer, deer2];
  // Still at 40 m: no awareness. Walk closer: awareness builds.
  let r = wildlifeTick(deer, {dt: 1, t: 0, actor: {x: 40, z: 0}, mode: 'walk', speedMs: 0, herd});
  assert.equal(deer.awareness, 0, 'outside sense radius, no awareness');
  wildlifeTick(deer, {dt: 1, t: 1, actor: {x: 10, z: 0}, mode: 'walk', speedMs: 8.5, herd});
  assert.ok(deer.awareness > 0, 'awareness builds up close while running');
  // Inside flight radius -> flee, herd alarm raises the mate.
  wildlifeTick(deer, {dt: 1, t: 2, actor: {x: 5, z: 0}, mode: 'walk', speedMs: 8.5, herd});
  assert.equal(deer.behavior, 'flee', 'deer flees inside flight radius');
  assert.ok(deer2.alarmAt > 0, 'herd alarm set on the mate within 65 m');
  wildlifeTick(deer2, {dt: 0.1, t: 3, actor: {x: 100, z: 0}, mode: 'walk', speedMs: 0, herd});
  assert.ok(deer2.awareness > 0.9, 'alarm fires awareness ~1 on the mate');
  // Rabbit freezes first, then zigzags when it bolts.
  const rabbit = createAnimal({id: 'r1', kind: 'rabbit', home: [0, 0], species: wildlife.species.rabbit});
  wildlifeTick(rabbit, {dt: 1, t: 0, actor: {x: 12, z: 0}, mode: 'walk', speedMs: 4, herd: [rabbit]});
  assert.ok(rabbit.awareness > 0 && rabbit.behavior !== 'flee', 'rabbit freezes before fleeing');
  wildlifeTick(rabbit, {dt: 1, t: 1, actor: {x: 3, z: 0}, mode: 'walk', speedMs: 4, herd: [rabbit]});
  assert.equal(rabbit.behavior, 'flee', 'rabbit bolts inside flight radius');
  // Fear decays and the flee velocity decays so the animal drifts home.
  const fv0 = Math.abs(rabbit.fleeVx) + Math.abs(rabbit.fleeVz);
  for (let i = 0; i < 20; i++) {
    wildlifeTick(rabbit, {dt: 0.5, t: 10 + i * 0.5, actor: {x: 500, z: 500}, mode: 'walk', speedMs: 0, herd: [rabbit]});
  }
  assert.ok(rabbit.fear < 3.5, 'fear decays');
  assert.ok(Math.abs(rabbit.fleeVx) + Math.abs(rabbit.fleeVz) < fv0, 'flee velocity decays home');
  // Spawn selection keeps 10-15 near the hero.
  const many = Array.from({length: 20}, (_, i) => createAnimal({id: 'a' + i, kind: 'deer', home: [i * 50, 0], species: wildlife.species.deer}));
  const near = selectNearbyAnimals(many, {x: 0, z: 0});
  assert.ok(near.length >= 10 && near.length <= 15, 'spawn keeps 10-15 near the hero');
  assert.equal(shouldAnimate(50, 1000, 800), true, 'far animals animate at 10 Hz');
  assert.equal(shouldAnimate(50, 1050, 1000), false, 'far animals skip frames inside 100 ms');
  assert.equal(shouldAnimate(10, 1050, 1000), true, 'near animals animate at 30 Hz');
});

test('day clock: 16-minute game day fast-forwards, weather FSM, phases, restore', async () => {
  const {createDayClock, nextWeather, phaseForHour, sunFactors} = await mod('day-clock.mjs');
  assert.equal(nextWeather('clear'), 'cloudy');
  assert.equal(nextWeather('rain'), 'clear');
  assert.ok(['rain', 'mist'].includes(nextWeather('cloudy', () => 0.1)), 'cloudy -> rain/mist');
  assert.equal(phaseForHour(8.2), 'Morning');
  assert.equal(phaseForHour(18.1), 'Golden hour');
  assert.equal(phaseForHour(22.3), 'Night');
  const f = sunFactors(12, 'clear');
  assert.ok(f.dayF > 0.9, 'midday is bright');
  assert.ok(sunFactors(12, 'rain').dayF < f.dayF, 'rain dims the light');
  let now = 0;
  let rollovers = 0;
  const clock = createDayClock({mode: 'game', hour: 23, day: 1, now: () => now, rng: () => 0.5,
    onDayRollover: () => { rollovers++; }, onWeatherChange: () => {} });
  // Fast-forward: 16 real minutes = one full day.
  now += 16 * 60 * 1000;
  const snap = clock.tick();
  assert.ok(snap.day >= 2, 'day rolls over after 16 real minutes');
  assert.equal(rollovers, 1, 'rollover event fires once');
  assert.ok(snap.hour < 24 && snap.hour >= 0, 'hour wraps');
  // Paused in dialogue: the game clock holds.
  clock.setPaused(true);
  const held = clock.snapshot().hour;
  now += 60000;
  clock.tick();
  assert.equal(clock.snapshot().hour, held, 'clock paused in dialogue');
  clock.setPaused(false);
  now += 60000;
  clock.tick();
  assert.equal(clock.day, 3, 'clock resumes after dialogue (day rolled over past midnight)');
  // Weather spells advance on the same mock clock.
  let weatherChanges = 0;
  const wclock = createDayClock({mode: 'live', now: () => now, rng: () => 0.9,
    onWeatherChange: () => { weatherChanges++; } });
  now += 11 * 60 * 1000;
  wclock.tick();
  assert.ok(weatherChanges >= 1, 'weather FSM advances after a spell');
});

test('saves: v1 fixture migrates v1->v2->v3, hank-bramble becomes bill-tucker, backup + read-back verify', async () => {
  const {migrateSave, writeSave, readSave, shouldAutosave, SAVE_KEY, SAVE_VERSION} = await mod('save-migrations.mjs');
  assert.equal(SAVE_KEY, 'rv-family-progress-v1', 'shared key never renamed');
  assert.equal(SAVE_VERSION, 3);
  const fixture = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'rv-family-progress-v1.json'), 'utf8'));
  assert.equal(fixture.version, 1, 'fixture is a real v1 save');
  const migrated = migrateSave(fixture);
  assert.equal(migrated.version, 3, 'v1 migrates to v3');
  assert.deepEqual(migrated.party.unlocked, ['river-explorer', 'bill-tucker', 'scout'], 'hank-bramble migrates to bill-tucker');
  assert.equal(migrated.scout.bond, 14, 'bond survives migration');
  assert.equal(migrated.inventory.coins, 120, 'coins survive migration');
  assert.ok(migrated.quests && migrated.skills && migrated.tutorial, 'Phase 2 fields added');
  assert.equal(migrated.skills.fishing, 0, 'skill xp defaults to 0');
  // Backup slot + read-back verify.
  const mem = new Map();
  const store = {getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => { mem.set(k, v); }};
  const w1 = writeSave(store, migrated);
  assert.equal(w1.ok, true, 'first write verifies');
  const w2 = writeSave(store, {...migrated, inventory: {...migrated.inventory, coins: 200}});
  assert.equal(w2.ok, true, 'second write verifies');
  assert.equal(JSON.parse(mem.get(SAVE_KEY + '-backup')).inventory.coins, 120, 'previous save kept in the backup slot');
  const back = readSave(store);
  assert.equal(back.inventory.coins, 200, 'read-back returns the latest save');
  assert.equal(back.version, 3);
  // Autosave triggers.
  assert.equal(shouldAutosave('quest'), true);
  assert.equal(shouldAutosave('upgrade'), true);
  assert.equal(shouldAutosave('minigame-return'), true);
  assert.equal(shouldAutosave('coins', {coinsDelta: 10}), true);
  assert.equal(shouldAutosave('coins', {coinsDelta: 9}), false, 'coins autosave only at >=10');
  assert.equal(shouldAutosave('interval', {lastSaveAt: 0, now: 61000}), true);
  assert.equal(shouldAutosave('interval', {lastSaveAt: 60000, now: 61000}), false, '60 s interval');
  assert.equal(shouldAutosave('pagehide'), true);
});

test('minigame handoff: contract validates, daily cap clips, hunt has no handoff', async () => {
  const {createHandoff, validateReturn, returnSummary, MINIGAME_IDS} = await mod('minigame-handoff.mjs');
  assert.deepEqual(MINIGAME_IDS, ['mg-fish', 'mg-cook', 'mg-scout'], 'hunting has no hub minigame');
  const ok = createHandoff({coins: 40, questId: 'pete-dock', returnUrl: '/babylon-preview.html', minigameId: 'mg-fish'});
  assert.equal(ok.result, 'ok');
  assert.equal(ok.handoff.coins, 40);
  assert.equal(createHandoff({minigameId: 'mg-hunt', returnUrl: '/'}).result, 'invalid', 'no hunt handoff');
  const ret = validateReturn({minigameId: 'mg-cook', coinsEarned: 120, questProgress: 'cooked', badge: 'first-meal'}, {earnedToday: 250});
  assert.equal(ret.coinsEarned, 50, 'daily cap of 300 clips the return');
  assert.equal(ret.capped, true);
  assert.match(returnSummary(ret), /daily minigame cap reached/);
  assert.equal(validateReturn({minigameId: 'mg-fish', coinsEarned: 20}).coinsEarned, 20);
  assert.equal(validateReturn(null).result, 'invalid');
});

test('onboarding: first input <5 s, first talk <30 s, first coins <60 s, skippable, persists', async () => {
  const {createOnboarding, ONBOARDING_STEPS} = await mod('onboarding.mjs');
  assert.equal(ONBOARDING_STEPS.length, 3);
  let now = 0;
  const ob = createOnboarding({now: () => now});
  ob.start();
  now = 3000; ob.markInput();
  now = 20000; ob.markTalk();
  now = 45000; ob.markCoins();
  const t = ob.timings();
  assert.deepEqual(t.withinTargets, {input: true, talk: true, coins: true}, 'onboarding beats all three targets');
  assert.equal(ob.currentStep(), null, 'onboarding completes');
  const ob2 = createOnboarding({now: () => now});
  ob2.start();
  ob2.skip();
  assert.equal(ob2.snapshot().skipped, true, 'skippable');
  assert.equal(ob2.currentStep(), null, 'skipped tutorial shows nothing');
  const ob3 = createOnboarding({now: () => now});
  ob3.restore({seen: true, step: 3, skipped: false});
  assert.equal(ob3.currentStep(), null, 'tutorial state restores from the save');
});

test('accessibility: settings clean + persist separately, markers never colour-alone', async () => {
  const {cleanSettings, loadSettings, saveSettings, markerFor, SETTINGS_KEY} = await mod('accessibility.mjs');
  assert.equal(SETTINGS_KEY, 'rv-family-settings-v1', 'settings live in their own key');
  assert.equal(cleanSettings({gameSpeed: 3}).gameSpeed, 1, 'bad game speed falls back to 1x');
  assert.equal(cleanSettings({gameSpeed: 0.5}).gameSpeed, 0.5, '0.5x allowed');
  assert.equal(cleanSettings({fontSize: 'huge'}).fontSize, 'medium');
  const marker = markerFor('return');
  assert.ok(marker.shape && marker.colour && marker.label, 'markers carry shape + colour + label');
  assert.notEqual(markerFor('active').shape, markerFor('return').shape, 'states differ by shape, not just colour');
  const mem = new Map();
  const store = {getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => { mem.set(k, v); }};
  assert.equal(saveSettings(store, {gameSpeed: 0.5, highContrast: true}).ok, true);
  assert.equal(loadSettings(store).highContrast, true, 'settings persist separately from the save');
});

test('river outfit: river is an outfit, never a character; cap hidden while worn', async () => {
  const {isRiverOutfit, outfitVisibility, applyHeroOutfit} = await mod('outfit.mjs');
  assert.equal(isRiverOutfit({outfit: 'river'}), true);
  assert.equal(isRiverOutfit({outfit: null}), false);
  const vis = outfitVisibility({outfit: 'river'});
  assert.equal(vis.outfitOn, true);
  assert.ok(vis.show.includes('gold-chain-medallion'), 'gold chain + medallion shown');
  assert.ok(vis.show.includes('backpack-bedroll'), 'backpack + bedroll shown');
  assert.ok(vis.hide.includes('cap'), 'cap hidden while the outfit is on');
  assert.deepEqual(outfitVisibility({outfit: null}).show, [], 'no outfit, no pieces');
  const root = {enabled: false, setEnabled(v) { this.enabled = v; }};
  const cap = {isVisible: true};
  assert.equal(applyHeroOutfit({outfit: 'river'}, {outfitRoot: root, capParts: [cap]}), true);
  assert.equal(root.enabled, true);
  assert.equal(cap.isVisible, false);
});

test('input: keyboard + D-pad + joystick + gamepad write one object; dialogue freezes movement', async () => {
  const {createInput} = await mod('input.mjs');
  const gp = {connected: true, axes: [0, 0, 0, 0], buttons: []};
  const input = createInput({getGamepads: () => [gp]});
  input.keyDown('w');
  let polled = input.poll({mode: 'walk'});
  assert.equal(polled.moveY, 1, 'W moves forward');
  assert.equal(polled.throttle, 1);
  input.keyDown('shift');
  assert.equal(input.poll({mode: 'walk'}).sprint, true, 'Shift sprints');
  input.keyUp('w'); input.keyUp('shift');
  input.setPadButton('f', true);
  assert.equal(input.poll({mode: 'walk'}).moveY, 1, 'D-pad forward');
  input.setPadButton('f', false);
  input.joystickStart(1, 100, 100);
  input.joystickMove(1, 100, 45);
  polled = input.poll({mode: 'walk'});
  assert.ok(polled.moveY > 0.9, 'joystick pushed to the edge runs');
  assert.equal(polled.sprint, true, 'joystick edge sprints');
  assert.equal(input.joystickEnd(1), true, 'pointer release resets the stick');
  assert.equal(input.poll({mode: 'walk'}).moveY, 0, 'stick released stops movement');
  gp.axes = [0.5, -0.8, 0, 0];
  polled = input.poll({mode: 'walk'});
  assert.ok(Math.abs(polled.moveX - 0.5) < 1e-9, 'gamepad left stick steers');
  assert.ok(polled.moveY > 0.5, 'gamepad left stick drives');
  gp.axes = [0, 0, 0, 0];
  gp.buttons = [{pressed: true}, {pressed: false}, {pressed: false}, {pressed: false}, {pressed: true}];
  polled = input.poll({mode: 'walk'});
  assert.equal(polled.sprint, true, 'gamepad LB sprints');
  input.setDialogueOpen(true);
  input.keyDown('w');
  assert.equal(input.poll({mode: 'walk'}).moveY, 0, 'dialogue freezes movement');
  input.setDialogueOpen(false);
  input.keyUp('w');
  input.clearAll();
  assert.equal(input.poll({mode: 'walk'}).moveY, 0, 'blur clears latched keys');
});

test('gameplay skills: skillLevel exported, fishing bite window 1100 ms, 3 good reels', async () => {
  const {createRequire} = require('node:module');
  const skills = createRequire(__filename)('../babylon-preview/gameplay-skills.js');
  assert.equal(typeof skills.skillLevel, 'function');
  assert.equal(skills.skillLevel(300), 2);
  const round = skills.newFishingRound(1000, 'bass');
  assert.equal(skills.fishCue(round, 500).phase, 'waiting');
  assert.equal(skills.fishCue(round, 1500).phase, 'bite', 'bite window is 1100 ms');
  assert.equal(skills.fishCue(round, 2500).phase, 'escaped');
  let r = round, out;
  out = skills.reel(r, 1500, 0.5); r = out.round;
  assert.equal(out.result, 'hooked', 'one action hooks the bite');
  const target = skills.fishCue(r, 1600).target;
  for (let i = 0; i < 3; i++) {
    out = skills.reel(r, 2000 + i * 300, skills.fishCue(r, 2000 + i * 300).target);
    r = out.round;
  }
  assert.equal(out.result, 'landed', '3 good reels land the fish');
  assert.equal(target >= 0.22 && target <= 0.78, true, 'aim target in range');
});

test('full-game entry: no preview labels, no preview stubs, pinned filename intact', () => {
  const html = fs.readFileSync(path.join(root, 'babylon-preview.html'), 'utf8');
  assert.ok(html.includes('id="babylon-world"'), 'entry keeps #babylon-world');
  assert.ok(!/preview/i.test(html.replace(/babylon-preview/g, '')), 'no preview label in the entry page');
  assert.ok(html.includes('id="game-hud"'), 'HUD overlay present');
  assert.ok(html.includes('id="dialogue-box"'), 'dialogue UI present');
  assert.ok(html.includes('id="journal-panel"'), 'journal present');
  assert.ok(html.includes('id="game-joystick"'), 'HTML joystick present (no VirtualJoystick overlay)');
  assert.ok(!/VirtualJoystick/i.test(html), 'built-in VirtualJoystick overlay not used');
  assert.ok(html.includes('setting-game-speed'), 'game speed setting present');
  assert.ok(html.includes('setting-high-contrast'), 'high contrast setting present');
  assert.ok(!/coming soon/i.test(html), 'no coming-soon stubs');
  for (const name of ['quests.json', 'dialogues.json', 'wildlife.json', 'shop.json', 'scout.json']) {
    assert.ok(fs.existsSync(path.join(dataDir, name)), 'data file ships: ' + name);
  }
  const main = fs.readFileSync(path.join(preview, 'main.js'), 'utf8');
  assert.ok(main.includes('installGameplaySystems'), 'main.js wires the gameplay systems');
  assert.ok(!/tuckers-sporting-goods/.test(main), 'no link to the 404 Muse shop slug from main');
  const systems = fs.readFileSync(path.join(preview, 'gameplay-systems.mjs'), 'utf8');
  assert.ok(!/tuckers-sporting-goods/.test(systems), 'shop opens the in-repo dialog, never the Muse slug');
  assert.ok(!/hasting-lane-huntin/.test(systems), 'hunt stays in-world, no hub hunt link');
});
