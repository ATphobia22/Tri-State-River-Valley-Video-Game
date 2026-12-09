/**
 * Phase 2 gameplay-systems orchestrator — wires the pure Phase 2 systems
 * (quests, day clock + weather, Scout brain, wildlife brains, input,
 * vehicle, Dubins routes, dailies, Harvest Fair, economy, saves, shop
 * proximity, minigame handoff, onboarding, accessibility, river outfit)
 * into the live Babylon scene on top of the Phase 1 MV world.
 *
 * Coordinates: data files keep v57 coordinates; this module converts them
 * to the repo frame with mvToRepo (Phase 1) at load. Heights always come
 * from the Phase 1 analytic DEM sampler — never physics-derived.
 *
 * Walk movement stays on the existing playable/Havok swept-capsule path
 * (3 m x 0.8 m, 38 deg, 0.32 m step-up); the pure stepWalk/stepDrive
 * steppers in vehicle.mjs are the verified reference implementation and
 * drive the Drive mode here. Drive takes external control of the
 * adventure position (playable.setExternalControl) so the two movement
 * paths never fight.
 */
import {Vector3, Color3, MeshBuilder, StandardMaterial} from '@babylonjs/core';
import {mvToRepo} from './mv-data.mjs';
import {decodeBuilding} from './mv-data.mjs';
import {createInput} from './input.mjs';
import {createPawn, createVehicle, stepDrive} from './vehicle.mjs';
import {createColliderGrid} from './spatial-grid.mjs';
import {createDayClock, formatClock} from './day-clock.mjs';
import {createQuestSystem, skillLevel} from './quests.mjs';
import {createScoutBrain} from './scout-brain.mjs';
import {createAnimal, wildlifeTick, selectNearbyAnimals} from './wildlife-brain.mjs';
import {createOnboarding} from './onboarding.mjs';
import {loadSettings, saveSettings, markerFor} from './accessibility.mjs';
import {applyHeroOutfit, isRiverOutfit} from './outfit.mjs';
import {readSave, writeSave, shouldAutosave, SAVE_KEY} from './save-migrations.mjs';
import {priceFor, nextLockedUpgrade, CORE_LOOP} from './economy.mjs';
import {solveRoute} from './route-dubins.mjs';
import {validateReturn, returnSummary} from './minigame-handoff.mjs';
import {mountWildlifeHerd} from './wildlife-stage.mjs';
import {createScoutCompanion} from './scout-companion.mjs';
import {TUCKERS_SHOP_SITE} from './shared-activities.mjs';
import {gameBus} from './event-bus.mjs';
import {createFixedStepper} from './frame-supervisor.mjs';
import {FLAGS} from './flags.mjs';
// Gameplay content is bundled statically: the Phase 2 runtime fetch via
// new URL('./data/', import.meta.url) resolved to dist/assets/data/ in
// the Vite build, which Vite never emits, so all five JSONs 404'd in the
// shipped site and installGameplaySystems threw. Static imports are
// inlined by Vite and load in the browser and in Node tests alike.
import questsData from './data/quests.json';
import dialoguesData from './data/dialogues.json';
import wildlifeData from './data/wildlife.json';
import shopData from './data/shop.json';
import scoutData from './data/scout.json';

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const SHOP_PROMPT_M = 16;
const SHOP_ROT = 0.72;
const FAIR_CENTER_V57 = {x: 16, z: 504};
const FAIR_RADIUS_M = 27;
const FAIR_PENNANTS = 28;
const TALK_RADIUS_M = 9.5;
const EVENING_HOUR = 18.5;
const MORNING_HOUR = 7;

export async function installGameplaySystems({
  scene, adventure, geography, environmentCoordinator = null,
  getEnvironmentCoordinator = null, qa = null,
  sharedActivities = null, storage = null, hud = null,
} = {}) {
  if (!scene || !adventure) throw new TypeError('scene and adventure are required');
  const store = storage || (typeof window !== 'undefined' ? window.localStorage : null);
  // Content arrives as static imports (see the header note) — no fetch.
  const toRepo = (p) => { const [x, z] = mvToRepo(p.x, p.z); return {x, z}; };
  const groundY = (x, z) => geography?.terrain?.heightAtLocal?.(x, z) ?? 0;
  const groundFt = (x, z) => geography?.terrain?.groundHeightFt?.(x, z) ?? 0;

  // --- saves -------------------------------------------------------------
  let familySave = readSave(store);
  const envCoordinator = () => (typeof getEnvironmentCoordinator === 'function' ? getEnvironmentCoordinator() : null) || environmentCoordinator;
  // --- clock + weather ---------------------------------------------------
  // Declared BEFORE persist: persist() snapshots the clock, so the clock
  // must exist before any persist call can run (Phase 2 wart, fixed).
  const clock = createDayClock({
    mode: 'live',
    hour: familySave.clock?.hour ?? 8.2,
    day: familySave.clock?.day ?? 1,
    onDayRollover: (day) => { showToast('Day ' + day + ' in the valley — three new small things to do.'); },
    onWeatherChange: (kind, prev) => {
      if (kind === 'rain') showToast('Rain moving over the valley — the fish will bite. (+10 coins on rain catches)');
      else if (kind === 'mist') showToast('Mist on the river.');
      else if (kind === 'cloudy') showToast('Clouds building over the valley.');
      else if (kind === 'storm') showToast('A storm is rolling in — take cover.');
      else showToast('The sky clears.');
      envCoordinator()?.setState?.({weather: kind});
      gameBus.emit('time-changed', {weather: kind, prev});
    },
  });
  clock.onPhaseChange((phase) => { if (qa) qa.gameplayPhase = phase; });
  // Quest targets are stored in the v57 frame in quests.json (same frame
  // as dialogues.json spots); the actor walks the repo frame, so every
  // target is converted at load. Without this the completion radii sit
  // ~500 m south of the real site (Phase 2 bug, fixed here).
  const questsRepo = {
    ...questsData,
    quests: (questsData.quests || []).map((q) => q.target
      ? {...q, target: {...q.target, ...toRepo(q.target)}}
      : q),
  };
  const questSystem = createQuestSystem({questsData: questsRepo, dialoguesData});
  questSystem.restore({
    questState: familySave.quests, npcBond: familySave.npcBond,
    skillXp: familySave.skills, metCast: familySave.metCast,
    dailyState: familySave.daily,
  });
  const settings = loadSettings(store);
  const onboarding = createOnboarding();
  onboarding.restore(familySave.tutorial);
  let lastSaveAt = Date.now();
  let coinsAwardedToday = 0;
  function persist(reason) {
    familySave = {
      ...familySave,
      quests: questSystem.questState,
      npcBond: questSystem.npcBond,
      skills: questSystem.skillXp,
      metCast: questSystem.metCast,
      daily: questSystem.dailyState,
      clock: {hour: clock.snapshot().hour, day: clock.snapshot().day},
      tutorial: onboarding.snapshot(),
    };
    const result = writeSave(store, familySave);
    if (result.ok) { lastSaveAt = Date.now(); showToast('Saved ✓'); }
    gameBus.emit('save-written', {reason, ok: result.ok});
    return result;
  }
  function awardCoins(n, {reason = 'coins'} = {}) {
    if (!n) return 0;
    coinsAwardedToday += n;
    if (sharedActivities?.addCoins) sharedActivities.addCoins(n, 0);
    familySave.inventory = {...familySave.inventory, coins: (familySave.inventory?.coins || 0) + n};
    gameBus.emit('coins-changed', {coins: familySave.inventory.coins, delta: n, reason});
    if (shouldAutosave('coins', {coinsDelta: n, lastSaveAt})) persist(reason);
    return n;
  }
  function awardSkillXp(skill, xp) {
    const r = questSystem.addSkill(skill, xp);
    if (r?.leveledUp) showToast(skill[0].toUpperCase() + skill.slice(1) + ' level ' + r.level + '!');
    return r;
  }

  // --- cast figures (positions only; the figure meshes live in the
  //     existing cast stage — here we track where each figure stands) ----
  const figures = dialoguesData.figures.map((f) => ({
    ...f, pos: toRepo(f.spot),
    eveningPos: f.eveningSpot ? toRepo(f.eveningSpot) : null,
    walkTo: f.walkTo ? toRepo(f.walkTo) : null,
  }));
  const figurePositions = () => Object.fromEntries(figures.map((f) => [f.name, {...f.pos}]));

  // --- colliders from real footprints (40 m grid, tile-local lookups) ---
  const colliderGrid = createColliderGrid();
  try {
    const pack = geography?.terrain?.pack;
    if (pack?.data?.buildings) {
      pack.data.buildings.forEach((raw, i) => {
        try {
          const b = decodeBuilding(raw, i, pack.platform?.[i]);
          if (b?.centerX !== undefined) colliderGrid.addCollider(b.centerX, b.centerZ, (b.width || 0) / 2, (b.depth || 0) / 2, b.yaw || 0);
        } catch { /* one bad footprint never blocks the grid */ }
      });
    }
  } catch { /* collider grid stays empty; walk collision still has the adventure shell */ }
  const resolveCollision = (x, z, r) => colliderGrid.resolveCollision(x, z, r);

  // --- input / pawn / vehicle -------------------------------------------
  const input = createInput({getGamepads: () => (navigator.getGamepads ? navigator.getGamepads() : [])});
  const pawn = createPawn();
  const vehicle = createVehicle();
  const driveCam = {heading: 0, pitch: 0.32};
  const seat = {lon: 0, lat: 0, up: 0};
  let mode = 'walk';
  let pipOrbitOn = false, pipTopOn = false;
  let dialogueFigure = null;
  let driveUnlocked = false;
  const DRIVE_UNLOCK_QUEST = shopData.driveUnlock?.questId || 'marcus-farm';

  // --- Scout --------------------------------------------------------------
  const scoutBrain = createScoutBrain({tuning: scoutData.tuning || {}});
  let scoutFigure = null;
  try { scoutFigure = createScoutCompanion(scene); } catch { scoutFigure = null; }
  let scoutBond = familySave.scout?.bond || 0;

  // --- Wildlife herd (8 animals) -----------------------------------------
  const animals = wildlifeData.placements.map((p) => {
    const rp = toRepo({x: p.home[0], z: p.home[1]});
    return createAnimal({
      id: p.id, kind: p.kind, home: [rp.x, rp.z],
      range: p.range, heading: p.heading, phase: p.phase,
      species: wildlifeData.species[p.kind],
    });
  });
  let herdStage = null;
  try {
    herdStage = mountWildlifeHerd(scene, {
      placements: wildlifeData.placements.map((p) => {
        const rp = toRepo({x: p.home[0], z: p.home[1]});
        return {...p, home: [rp.x, rp.z]};
      }),
      groundAt: groundY,
    });
  } catch { herdStage = null; }

  // --- Harvest Fair pennants (28 in a 27 m ring around the square) ------
  const fairCenter = toRepo(FAIR_CENTER_V57);
  const fairCols = [[0.76, 0.2, 0.16], [0.91, 0.78, 0.4], [0.2, 0.45, 0.3], [0.3, 0.5, 0.75]];
  const fairPennants = [];
  try {
    for (let i = 0; i < FAIR_PENNANTS; i++) {
      const a = i / FAIR_PENNANTS * Math.PI * 2;
      const x = fairCenter.x + Math.cos(a) * FAIR_RADIUS_M;
      const z = fairCenter.z + Math.sin(a) * FAIR_RADIUS_M;
      const pole = MeshBuilder.CreateCylinder('fair-pole-' + i, {diameter: 0.09, height: 5.6, tessellation: 6}, scene);
      pole.position.set(x, groundY(x, z) + 2.8, z);
      pole.isPickable = false;
      const flag = MeshBuilder.CreatePlane('fair-pennant-' + i, {width: 1.5, height: 0.9}, scene);
      const mat = new StandardMaterial('fair-mat-' + i, scene);
      const c = fairCols[i % 4];
      mat.diffuseColor = new Color3(c[0], c[1], c[2]);
      mat.emissiveColor = new Color3(c[0] * 0.35, c[1] * 0.35, c[2] * 0.35);
      mat.backFaceCulling = false;
      flag.material = mat;
      flag.isPickable = false;
      flag.position.set(x, groundY(x, z) + 5.6, z);
      flag.rotation.y = -a;
      fairPennants.push({flag, pole});
    }
  } catch { /* fair pennants are decorative; the panel still reports the % */ }
  function updateFair(stopsDone = 0) {
    const pct = questSystem.fairPct(stopsDone);
    const on = questSystem.fairEnabledCount(stopsDone, FAIR_PENNANTS);
    fairPennants.forEach((p, i) => {
      const enabled = i < on;
      try { p.flag.setEnabled(enabled); p.pole.setEnabled(enabled); } catch {}
    });
    return {pct, enabled: on};
  }

  // --- rain (pooled thin-instanced streaks around the actor) -------------
  let rainMesh = null, rainPts = [];
  function ensureRain() {
    if (rainMesh || typeof MeshBuilder === 'undefined') return;
    try {
      rainMesh = MeshBuilder.CreateBox('gameplay-rain', {width: 0.02, height: 0.55, depth: 0.02}, scene);
      const rmat = new StandardMaterial('gameplay-rain-mat', scene);
      rmat.diffuseColor = new Color3(0.65, 0.75, 0.85);
      rmat.alpha = 0.55; rmat.disableLighting = true;
      rainMesh.material = rmat; rainMesh.isPickable = false;
      rainPts = Array.from({length: 260}, () => [(Math.random() - 0.5) * 70, Math.random() * 26, (Math.random() - 0.5) * 70]);
    } catch { rainMesh = null; }
  }

  // --- DOM HUD ------------------------------------------------------------
  const toastEl = $('game-toast');
  let toastTimer = null;
  function showToast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.style.display = 'block';
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toastEl.style.display = 'none'; }, 4200);
  }
  function showCue(msg) {
    const el = $('game-cue');
    if (!el) return;
    el.textContent = msg;
    el.style.display = msg ? 'block' : 'none';
  }
  function hudTick(nowMs) {
    if (nowMs - (hudTick._at || 0) < 140) return;
    hudTick._at = nowMs;
    const actor = actorPos();
    const heading = mode === 'drive' ? vehicle.heading : pawn.heading;
    const deg = ((Math.atan2(Math.sin(heading), -Math.cos(heading)) * 180 / Math.PI) + 360) % 360;
    const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    const comp = $('hud-compass');
    if (comp) comp.textContent = dirs[Math.round(deg / 45) % 8] + ' · ' + Math.round(deg) + '°';
    const spd = $('hud-speed');
    if (spd) {
      if (mode === 'drive') spd.innerHTML = Math.round(Math.abs(vehicle.speed) * 2.237) + '<small>MPH' + (vehicle.speed < -0.5 ? ' · REVERSE' : '') + '</small>';
      else if (mode === 'walk') { const ws = Math.hypot(pawn.vx, pawn.vz); spd.innerHTML = (ws > 10 ? 'Running' : ws > 0.7 ? 'Walking' : 'Walk') + '<small>' + Math.round(ws * 2.237) + ' MPH</small>'; }
      else spd.innerHTML = (mode === 'route' ? 'Route' : 'Orbit') + '<small>MOUNT VERNON</small>';
    }
    const coins = familySave.inventory?.coins || 0;
    const coinEl = $('hud-coins');
    if (coinEl) {
      if (hudTick._coins !== undefined && coins > hudTick._coins) {
        coinEl.classList.remove('pulse'); void coinEl.offsetWidth; coinEl.classList.add('pulse');
      }
      hudTick._coins = coins;
      coinEl.textContent = '● ' + coins + ' coins';
    }
    const snap = clock.snapshot();
    const clockEl = $('hud-clock');
    if (clockEl) {
      clockEl.textContent = (snap.mode === 'game' ? 'Day ' + snap.day + ' · ' : '') + formatClock(snap.hour) + ' ' + (snap.dayF > 0.5 ? '☀' : snap.nightF > 0.5 ? '☾' : '◐');
      clockEl.title = snap.phase + ' · ' + snap.weather;
    }
    const obj = $('hud-objective');
    if (obj) {
      const goal = questSystem.trackedGoal(actor, figurePositions());
      if (shopNear()) obj.innerHTML = '<b>Tuckers Sporting Goods</b> — step into the gold ring to enter.';
      else if (goal) {
        const gd = questSystem.goalDistance(actor, goal);
        const marker = markerFor(goal.state === 'return' ? 'return' : 'active');
        obj.innerHTML = '<b>' + marker.shape + ' ' + goal.label + '</b> · ' + questSystem.goalArrow(actor, heading, goal.x, goal.z) + ' ' + gd + ' m';
      } else {
        const next = questSystem.nextDaily();
        const def = next ? questsData.dailyPool.find((d) => d.id === next) : null;
        const met = Object.keys(questSystem.metCast).length;
        obj.innerHTML = (def ? 'Today: <b>' + def.label + '</b> · ' : '') + 'Cast met <b>' + met + ' of 10</b> · ' + CORE_LOOP;
      }
    }
    // Quest tracker in the Babylon GUI HUD (main.js calls hud.update(qa)
    // every frame; these qa fields feed it).
    if (qa) {
      qa.gameplayObjective = obj?.textContent || '';
      qa.gameplayClock = formatClock(snap.hour);
      qa.gameplayWeather = snap.weather;
      qa.gameplayMode = mode;
    }
  }

  // --- actor / mode -------------------------------------------------------
  function actorPos() {
    if (mode === 'drive') return {x: vehicle.x, z: vehicle.z};
    const s = adventure.snapshot().position;
    return {x: s.x, z: s.z};
  }
  function syncPawnFromAdventure() {
    const s = adventure.snapshot().position;
    pawn.x = s.x; pawn.z = s.z;
  }
  function setMode(next) {
    if (!['walk', 'drive', 'orbit', 'route'].includes(next)) return false;
    if (next === 'drive' && !driveUnlocked) {
      showToast('The truck unlocks with the Field Check job — ask Marcus Stevens at the farm country.');
      return false;
    }
    if (dialogueFigure) closeDialogue();
    if (next === 'drive') {
      syncPawnFromAdventure();
      vehicle.x = pawn.x + Math.sin(pawn.heading) * 2.4;
      vehicle.z = pawn.z + Math.cos(pawn.heading) * 2.4;
      vehicle.heading = pawn.heading;
      vehicle.speed = 0;
      driveCam.heading = vehicle.heading;
      adventure.setExternalControl?.(true);
      adventure.setPosition?.(vehicle.x, vehicle.z, false);
    } else if (mode === 'drive' && next === 'walk') {
      adventure.setPosition?.(vehicle.x + Math.cos(vehicle.heading) * 2.4, vehicle.z - Math.sin(vehicle.heading) * 2.4, false);
      adventure.setExternalControl?.(false);
      syncPawnFromAdventure();
      pawn.vx = 0; pawn.vz = 0; pawn.jumpY = 0; pawn.jumpV = 0; pawn.grounded = true;
    } else if (next === 'walk') {
      adventure.setExternalControl?.(false);
    } else {
      adventure.setExternalControl?.(next === 'route');
    }
    mode = next;
    document.body.setAttribute('data-game-mode', mode);
    const modeBtns = document.querySelectorAll('[data-mode-btn]');
    modeBtns.forEach((b) => b.classList.toggle('active', b.dataset.modeBtn === mode));
    updateModeButtons();
    return true;
  }
  function updateModeButtons() {
    const walkBtn = $('mode-walk'), driveBtn = $('mode-drive');
    if (driveBtn) driveBtn.disabled = !driveUnlocked;
    if (driveBtn) driveBtn.title = driveUnlocked ? 'Drive the truck' : 'Unlocks with the Field Check job';
  }

  // --- shop ---------------------------------------------------------------
  function shopPromptPoint() {
    return {x: TUCKERS_SHOP_SITE.x + Math.sin(SHOP_ROT) * 7.3, z: TUCKERS_SHOP_SITE.z + Math.cos(SHOP_ROT) * 7.3};
  }
  function shopNear() {
    const f = actorPos(), pp = shopPromptPoint();
    return Math.hypot(f.x - pp.x, f.z - pp.z) < SHOP_PROMPT_M;
  }
  function openShop() {
    const btn = $('open-tuckers-shop');
    if (btn) { btn.click(); return true; }
    const dlg = $('tuckers-shop-dialog');
    if (dlg?.showModal) { dlg.showModal(); return true; }
    return false;
  }

  // --- dialogue -----------------------------------------------------------
  function openDialogue(figure) {
    dialogueFigure = figure;
    input.setDialogueOpen(true);
    clock.setPaused(true);
    const first = questSystem.firstMeeting(figure.name);
    questSystem.markDaily('talk', questSystem.todayKey());
    if (first) showToast('First meeting: ' + figure.name + ' (+2 bond)');
    const box = $('dialogue-box');
    if (!box) return;
    box.style.display = 'block';
    $('dlg-name').textContent = figure.name;
    $('dlg-bond').textContent = 'bond ' + (questSystem.npcBond[figure.name] || 0) + (first ? ' · first meeting' : '') + ' · ' + (questSystem.scheduleNote(figure.name) || '');
    $('dlg-text').textContent = '“' + questSystem.lineFor(figure.name) + '”';
    renderDialogueChoices(figure);
  }
  function renderDialogueChoices(figure) {
    const wrap = $('dialogue-choices');
    if (!wrap) return;
    wrap.innerHTML = '';
    const q = questsData.quests.find((qq) => qq.figure === figure.name);
    const state = q ? questSystem.questState[q.id] : null;
    const choices = [];
    if (q && state === 'return') {
      choices.push({label: 'I did it — ' + q.title, fn: () => {
        const r = questSystem.completeQuest(figure.name);
        if (r.result === 'done') {
          awardCoins(q.coins, {reason: 'quest'});
          awardSkillXp(q.skill, q.xp);
          questSystem.markDaily('quest', questSystem.todayKey());
          showToast(q.title + ' complete (+' + q.coins + ' coins)');
          onboarding.markCoins();
          persist('quest');
          refreshJournal();
          openDialogueText(figure, q.done);
        }
      }});
    } else if (q && !state) {
      choices.push({label: 'Got any work for us?', fn: () => {
        openDialogueText(figure, q.ask);
        const wrap2 = $('dialogue-choices');
        wrap2.innerHTML = '';
        [
          {label: 'We’ll do it', fn: () => {
            const r = questSystem.acceptQuest(figure.name);
            if (r.result === 'accepted') {
              showToast('Job taken: ' + q.title + ' — head to ' + q.target.label + '.');
              if (q.id === DRIVE_UNLOCK_QUEST) { driveUnlocked = true; updateModeButtons(); showToast('The truck is yours — press 2 or tap Drive.'); }
              persist('quest');
              refreshJournal();
            } else if (r.result === 'too-many') {
              openDialogueText(figure, 'You’ve got enough on your plate — finish a job first.');
              return;
            }
            closeDialogue();
          }},
          {label: 'Maybe later', fn: () => openDialogueText(figure, 'No hurry. The valley keeps.')},
        ].forEach((c) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = c.label; b.addEventListener('click', c.fn); wrap2.appendChild(b); });
      }});
    } else if (q && state === 'active') {
      choices.push({label: 'About that job…', fn: () => openDialogueText(figure, q.ask + ' (' + (q.direction || q.target.label) + ' — the tracker will point you.)')});
    }
    choices.push({label: 'Just saying hi', fn: () => {
      const line = questSystem.sayHi(figure.name);
      openDialogueText(figure, line);
      persist('talk');
    }});
    choices.push({label: 'See you around', fn: closeDialogue});
    choices.forEach((c) => {
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = c.label;
      b.addEventListener('click', c.fn);
      wrap.appendChild(b);
    });
  }
  function openDialogueText(figure, text) {
    const box = $('dialogue-box');
    if (!box) return;
    box.style.display = 'block';
    $('dlg-name').textContent = figure.name;
    $('dlg-bond').textContent = 'bond ' + (questSystem.npcBond[figure.name] || 0);
    $('dlg-text').textContent = '“' + text + '”';
  }
  function closeDialogue() {
    dialogueFigure = null;
    input.setDialogueOpen(false);
    clock.setPaused(false);
    const box = $('dialogue-box');
    if (box) box.style.display = 'none';
  }
  function nearestFigure(maxM = TALK_RADIUS_M) {
    const actor = actorPos();
    let best = null, bd = Infinity;
    for (const f of figures) {
      const d = Math.hypot(actor.x - f.pos.x, actor.z - f.pos.z);
      if (d < bd && d < maxM) { bd = d; best = f; }
    }
    return best;
  }
  function doInteract() {
    if (dialogueFigure) { closeDialogue(); return; }
    if (shopNear()) { openShop(); return; }
    if (mode === 'drive') {
      if (Math.abs(vehicle.speed) > 2.5) { showToast('Slow down before stepping out.'); return; }
      setMode('walk');
      showToast('Out of the truck. E by the door to drive again.');
      return;
    }
    const fig = nearestFigure();
    if (fig) {
      onboarding.markTalk();
      openDialogue(fig);
      return;
    }
    if (mode === 'walk' && Math.hypot(actorPos().x - vehicle.x, actorPos().z - vehicle.z) < 7.5) {
      if (setMode('drive')) showToast('In the truck — W to go, E to step out, R resets it.');
    }
  }

  // --- journal ------------------------------------------------------------
  function refreshJournal() {
    const fair = updateFair(adventure.snapshot().discovered?.length || 0);
    const fairEl = $('journal-fair');
    if (fairEl) {
      fairEl.innerHTML = FLAGS.harvestFair
        ? 'Harvest Fair readiness <b>' + fair.pct + '%</b> — ' + fair.enabled + ' of 28 pennants up on the square.'
        : 'Harvest Fair pennants are resting this season.';
    }
    const dailyEl = $('journal-daily');
    if (dailyEl && questSystem.dailyState) {
      dailyEl.innerHTML = FLAGS.dailyBoard
        ? questSystem.dailyState.items.map((id) => {
            const def = questsData.dailyPool.find((d) => d.id === id);
            return (questSystem.dailyState.done[id] ? '✓ ' : '○ ') + (def ? def.label : id) + ' (+' + (def ? def.coins : 15) + ')';
          }).join('<br>')
        : 'The daily board is resting today.';
    }
    const familyEl = $('journal-family');
    if (familyEl) {
      const visited = adventure.snapshot().discovered?.length || 0;
      familyEl.textContent = FLAGS.familyGoals
        ? 'Family goal: visit all 8 landmarks together — ' + visited + ' of 8 so far.'
        : 'Family goals are resting this season.';
    }
    const tracksEl = $('journal-tracks');
    if (tracksEl) {
      const met = Object.keys(questSystem.metCast).length;
      const tracks = questSystem.motivationTracks({
        friendships: met / 10,
        upgrades: 0, badges: 0, landmarks: (adventure.snapshot().discovered?.length || 0) / 6,
        streets: 0, familyPlay: 0, sharedScores: 0,
      });
      tracksEl.innerHTML = tracks.map((t) => t.label + ': <b>' + Math.round(t.pct * 100) + '%</b>').join('<br>');
    }
    const nextEl = $('journal-next-upgrade');
    if (nextEl) {
      const owned = familySave.progression?.ownedEquipment || [];
      const next = nextLockedUpgrade(shopData.items, owned);
      nextEl.innerHTML = next
        ? 'Next upgrade: <b>' + next.name + '</b> — ' + priceFor(next) + ' coins <span class="locked">(locked)</span><br><small>' + CORE_LOOP + '</small>'
        : 'Every upgrade owned — enjoy the valley.';
    }
    const skillsEl = $('journal-skills');
    if (skillsEl) {
      skillsEl.innerHTML = ['fishing', 'hunting', 'cooking', 'training'].map((s) =>
        s[0].toUpperCase() + s.slice(1) + ' <b>L' + skillLevel(questSystem.skillXp[s]) + '</b>').join(' · ');
    }
  }

  // --- route editor (Dubins) ----------------------------------------------
  const route = {points: [], loop: false, radius: 40, line: null, markers: []};
  function rebuildRoute() {
    try {
      route.markers.forEach((m) => { try { m.dispose(); } catch {} });
      route.markers = [];
      if (route.line) { try { route.line.dispose(); } catch {} route.line = null; }
      const {lengthM, samples} = solveRoute(route.points, route.radius, route.loop, 5);
      route.points.forEach((p, i) => {
        const s = MeshBuilder.CreateSphere('route-wp-' + i, {diameter: 4.6, segments: 10}, scene);
        s.position.set(p.x, groundY(p.x, p.z) + 2.4, p.z);
        s.metadata = {wpIndex: i};
        route.markers.push(s);
      });
      if (samples.length >= 2) {
        const pts = samples.map(([x, z]) => new Vector3(x, groundY(x, z) + 1.5, z));
        route.line = MeshBuilder.CreateLines('route-line', {points: pts}, scene);
        route.line.color = new Color3(0.91, 0.78, 0.40);
      }
      const out = $('route-stats');
      if (out) out.textContent = route.points.length + ' waypoint' + (route.points.length === 1 ? '' : 's') +
        (route.points.length >= 2 ? ' · Dubins length ' + Math.round(lengthM) + ' m (' + Math.round(lengthM * 3.28084) + ' ft) · R ' + route.radius + ' m' + (route.loop ? ' · loop closed' : '') : ' — add one more point to solve the path');
      if (qa) qa.route = {points: route.points.length, lengthM: Math.round(lengthM), loop: route.loop};
    } catch { /* route editor is best-effort in the live scene */ }
  }

  // --- onboarding overlay ---------------------------------------------------
  function refreshOnboarding() {
    const step = onboarding.currentStep();
    const ov = $('onboarding-overlay');
    if (!ov) return;
    if (!step) { ov.style.display = 'none'; return; }
    ov.style.display = 'block';
    const label = $('onboarding-step');
    if (label) label.textContent = step.label;
    const title = $('onboarding-title');
    if (title) title.textContent = 'Welcome to the valley — first job: ' + (questsData.quests[0]?.title || 'Oak Grove Check');
  }

  // --- per-frame tick -------------------------------------------------------
  let lastTick = performance.now();
  const simStepper = createFixedStepper({rateHz: 30, maxStepsPerFrame: 4, step: () => {}});
  const envTick = {_hour: -99, _weather: null};
  const observer = scene.onBeforeRenderObservable.add(() => {
    const nowMs = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastTick) / 1000));
    lastTick = nowMs;
    const speedMul = settings.gameSpeed || 1;
    const scaledDt = dt * speedMul;
    const snap = clock.tick();
    if (snap.weather) {
      // Sun/sky follow the same clock the coordinator's lighting reads.
      // Throttled: the coordinator re-applies lighting on every setState.
      if (Math.abs(snap.hour - (envTick._hour ?? -99)) > 0.05 || snap.weather !== envTick._weather) {
        envTick._hour = snap.hour; envTick._weather = snap.weather;
        envCoordinator()?.setState?.({hour: snap.hour, weather: snap.weather});
      }
    }
    // Input + drive.
    const inp = input.poll({
      mode,
      onJumpBuffer: () => { pawn.jumpBuffer = 0.12; },
      onInteract: () => doInteract(),
      onScoutCome: () => scoutCommand('come'),
      onLook: (lx, ly) => {
        if (mode === 'walk') { pawn.heading -= lx * 0.045; pawn.pitch = clamp(pawn.pitch - ly * 0.04, -1.1, 1.1); }
        else if (mode === 'drive') { driveCam.heading -= lx * 0.045; driveCam.pitch = clamp(driveCam.pitch + ly * 0.03, -0.15, 1); }
      },
    });
    if (inp.moveX || inp.moveY) onboarding.markInput();
    if (mode === 'drive') {
      const res = stepDrive(vehicle, inp, scaledDt, {groundY, resolveCollision, nowMs});
      if (res.events.includes('scrape')) showToast('Scrape — the truck keeps most of its speed.');
      adventure.setPosition?.(vehicle.x, vehicle.z, false);
      if (Math.abs(vehicle.speed) * 2.237 > 35) {
        const r = questSystem.markDaily('drive', questSystem.todayKey());
        if (r) awardCoins(r.coins, {reason: 'daily'});
      }
      // Chase camera: behind and above the truck, easing back with speed.
      if (Math.abs(vehicle.speed) > 2) {
        let dh = vehicle.heading - driveCam.heading;
        dh = Math.atan2(Math.sin(dh), Math.cos(dh));
        driveCam.heading += dh * Math.min(1, scaledDt * 1.6);
      }
      const csh = Math.sin(driveCam.heading), cco = Math.cos(driveCam.heading);
      const camDist = 10.5 + clamp(Math.abs(vehicle.speed) / 46, 0, 1) * 3.0;
      const cex = vehicle.x - csh * camDist, cez = vehicle.z - cco * camDist;
      const cey = Math.max(groundY(cex, cez), groundY(vehicle.x, vehicle.z)) + 3.6 + driveCam.pitch * 3.2 + seat.up;
      const cam = scene.activeCamera;
      if (cam && cam.position) {
        cam.position.set(cex, cey, cez);
        try { cam.setTarget(new Vector3(vehicle.x + csh * 5, groundY(vehicle.x, vehicle.z) + 1.35, vehicle.z + cco * 5)); } catch {}
        try { cam.fov = res.fov; } catch {}
      }
      // Dog rides in the truck.
      if (scoutFigure) {
        const pose = scoutBrain.update({dt: scaledDt, player: {x: vehicle.x, z: vehicle.z}, heading: vehicle.heading, groundAt: groundY, stamp: nowMs});
        scoutFigure.applyBrainPose?.({...pose, x: vehicle.x - Math.sin(vehicle.heading) * 1.2, z: vehicle.z - Math.cos(vehicle.heading) * 1.2, y: groundY(vehicle.x, vehicle.z) + 0.9});
      }
    } else {
      syncPawnFromAdventure();
      // Scout brain (follow/sit/stay/fetch/track/sniff/idle/alert).
      if (scoutFigure) {
        const activity = null;
        const pose = scoutBrain.update({
          dt: scaledDt,
          player: {x: pawn.x, z: pawn.z}, heading: pawn.heading,
          groundAt: groundY, activity, stamp: nowMs,
          trainingLevel: skillLevel(questSystem.skillXp.training),
          animals: animals.map((a) => ({x: a.x + a.fleeX, z: a.z + a.fleeZ, kind: a.kind})),
          dayKey: questSystem.todayKey(),
        });
        scoutFigure.applyBrainPose?.(pose, scaledDt);
        for (const ev of scoutBrain.drainEvents()) {
          if (ev.type === 'fetch-complete') {
            awardSkillXp('training', scoutData.tuning?.fetchXp ?? 12);
            questSystem.markDaily('fetch', questSystem.todayKey());
            showToast('Scout brought it back! (+2 bond)');
            scoutBond = Math.min(100, scoutBond + 2);
            persist('fetch');
          } else if (ev.type === 'track-arrived') {
            awardSkillXp('training', scoutData.tuning?.trackXp ?? 15);
            questSystem.markDaily('track', questSystem.todayKey());
            showToast('Scout found the scent! (+15 training XP)');
            persist('track');
          } else if (ev.type === 'recovered') {
            showToast('Scout caught back up with you.');
          }
        }
      }
    }
    // Quests + barks + shop prompt (140 ms HUD cadence covers the rest).
    const actor = actorPos();
    questSystem.questTick(actor);
    for (const ev of questSystem.drainEvents()) {
      gameBus.emit('quest-updated', ev);
      if (ev.type === 'quest-return') showToast(ev.title + ': done out here — head back to ' + ev.figure + '.');
      else if (ev.type === 'daily-done') { awardCoins(ev.coins, {reason: 'daily'}); if (ev.bonus) awardCoins(ev.bonusCoins, {reason: 'daily-bonus'}); }
      else if (ev.type === 'daily-all-done') showToast('All three done — Harvest Fair spirits rising (+25 coins)');
    }
    const barks = questSystem.barkCheck(actor, figurePositions(), nowMs);
    for (const b of barks) showToast(b.name + ': “' + b.line + '”');
    const prompt = $('tuckers-shop-prompt');
    if (prompt) prompt.hidden = !shopNear();
    if (shopNear()) questSystem.markDaily('shop', questSystem.todayKey());
    // Interact button label.
    const interactBtn = $('game-interact');
    if (interactBtn) {
      const fig = nearestFigure();
      if (dialogueFigure || shopNear()) interactBtn.style.display = 'none';
      else if (mode === 'drive') { interactBtn.style.display = 'block'; interactBtn.innerHTML = 'Step out of the truck<small>tap, or press E</small>'; }
      else if (fig) { interactBtn.style.display = 'block'; interactBtn.innerHTML = 'Talk to ' + fig.name + '<small>tap, or press E</small>'; }
      else if (mode === 'walk' && Math.hypot(actor.x - vehicle.x, actor.z - vehicle.z) < 7.5) { interactBtn.style.display = 'block'; interactBtn.innerHTML = 'Drive the truck<small>tap, or press E</small>'; }
      else interactBtn.style.display = 'none';
    }
    // Evening schedules: six cast members WALK (never teleport) to evening spots.
    const hour = snap.hour;
    const evening = hour < MORNING_HOUR || hour >= EVENING_HOUR;
    for (const f of figures) {
      if (!f.eveningPos) continue;
      const target = evening ? f.eveningPos : f.spot;
      const dx = target.x - f.pos.x, dz = target.z - f.pos.z;
      const d = Math.hypot(dx, dz);
      const nearPlayer = Math.hypot(actor.x - f.pos.x, actor.z - f.pos.z) < 9;
      if (d > 3 && !nearPlayer && !dialogueFigure) {
        const step = Math.min(d, 1.35 * scaledDt);
        f.pos.x += dx / d * step;
        f.pos.z += dz / d * step;
      }
    }
    // Wildlife AI on a FIXED 30 Hz stepper (Row 19): a 100 ms SwiftShader
    // frame must not take one giant AI step. The clock itself reads wall
    // time (live mode mirrors the real clock), so it stays render-rate
    // independent by construction; driving and Scout stay per-frame with
    // dt clamped to 50 ms (their steppers are dt-based and stable).
    const {steps: aiSteps} = simStepper.advance(scaledDt);
    if (aiSteps > 0) {
      const aiDt = 1 / 30;
      const near = selectNearbyAnimals(animals, actor, {min: 10, max: 15});
      const states = {};
      for (let s = 0; s < aiSteps; s++) {
        for (const a of near) {
          const speedMs = mode === 'drive' ? Math.abs(vehicle.speed) : Math.hypot(pawn.vx, pawn.vz);
          const {events} = wildlifeTick(a, {dt: aiDt, t: nowMs / 1000, actor, mode, speedMs, herd: animals});
          for (const ev of events) {
            if (ev.type === 'spooked') showToast(a.kind === 'deer' ? 'The deer spooked and bounded off!' : a.kind === 'turkey' ? 'The turkey scattered into the brush!' : 'The rabbit bolted!');
          }
          if (a.kind === 'deer' && Math.hypot(a.x + a.fleeX - actor.x, a.z + a.fleeZ - actor.z) < 30) {
            const r = questSystem.markDaily('deer', questSystem.todayKey());
            if (r) awardCoins(r.coins, {reason: 'daily'});
          }
        }
      }
      for (const a of near) {
        states[a.id] = {
          x: a.x + a.fleeX, z: a.z + a.fleeZ,
          rotationY: a.heading,
          behavior: a.behavior, gait: a.fear > 0 ? 0.7 : 0.1,
          headDip: a.behavior === 'freeze' ? 0 : 0.2, bob: 0, visible: true,
        };
      }
      herdStage?.update(states, nowMs / 1000, actor);
    }
    // Rain streaks around the actor.
    if (snap.weather === 'rain') {
      ensureRain();
      if (rainMesh) {
        rainMesh.setEnabled(true);
        const buf = new Float32Array(rainPts.length * 16);
        rainPts.forEach((pt, i) => {
          pt[1] -= scaledDt * 17;
          if (pt[1] < 0) { pt[1] = 24 + Math.random() * 4; pt[0] = (Math.random() - 0.5) * 70; pt[2] = (Math.random() - 0.5) * 70; }
          const rx = actor.x + pt[0], rz = actor.z + pt[2];
          const m = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, rx, groundY(rx, rz) + pt[1], rz, 1];
          buf.set(m, i * 16);
        });
        try { rainMesh.thinInstanceSetBuffer('matrix', buf, 16); } catch {}
      }
    } else if (rainMesh) rainMesh.setEnabled(false);
    hudTick(nowMs);
    // Autosave on the 60 s interval.
    if (shouldAutosave('interval', {lastSaveAt, now: Date.now()})) persist('interval');
  });

  // --- keyboard / touch wiring --------------------------------------------
  function onKeyDown(e) {
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return;
    const k = String(e.key).toLowerCase();
    input.keyDown(k);
    if (k === ' ' && !e.repeat) { e.preventDefault(); if (mode === 'walk') pawn.jumpBuffer = 0.12; }
    if (k === 'e' && !e.repeat) doInteract();
    if (k === 'q' && !e.repeat) scoutCommand('come');
    if (k === 'r' && !e.repeat && mode === 'drive') {
      vehicle.x = 60; vehicle.z = 470; vehicle.heading = 0; vehicle.speed = 0; vehicle.vx = 0; vehicle.vz = 0; vehicle.steer = 0;
      showToast('Truck reset to the road.');
    }
    if (k === '1' && !e.repeat) setMode('walk');
    if (k === '2' && !e.repeat) setMode('drive');
    if (k === '3' && !e.repeat) setMode('orbit');
    if (k === 'escape' && dialogueFigure) closeDialogue();
    if (k === '?') refreshOnboarding();
  }
  function onKeyUp(e) {
    const k = String(e.key).toLowerCase();
    input.keyUp(k);
    if (k === ' ' && mode === 'walk' && pawn.jumpV > 2.6) pawn.jumpV = 2.6;
  }
  function onBlur() { input.clearAll(); }
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  function scoutCommand(kind) {
    const ok = scoutBrain.command(kind, {
      player: actorPos(), heading: mode === 'drive' ? vehicle.heading : pawn.heading,
      trainingLevel: skillLevel(questSystem.skillXp.training),
      animals: animals.map((a) => ({x: a.x + a.fleeX, z: a.z + a.fleeZ, kind: a.kind})),
    });
    if (ok) {
      showToast(kind === 'come' ? 'Scout, come!' : kind === 'sit' ? 'Scout sits.' : kind === 'fetch' ? 'Scout — fetch!' : kind === 'stay' ? 'Scout stays.' : kind === 'track' ? 'Scout — track!' : 'Scout sniffs the air.');
      const status = $('scout-status');
      if (status) status.textContent = 'Scout: ' + scoutBrain.state + ' · bond ' + scoutBond;
    }
    return ok;
  }
  // Touch: floating joystick (left zone), D-pad + action buttons with pointer capture.
  const joyBase = $('game-joystick'), joyKnob = $('game-joystick-knob');
  const canvas = $('babylon-world');
  canvas?.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse') return;
    if ((mode === 'walk' || mode === 'drive') && e.clientX < window.innerWidth * 0.42 && e.clientY > window.innerHeight * 0.32 && input.joy.id === null) {
      input.joystickStart(e.pointerId, e.clientX, e.clientY);
      if (joyBase) { joyBase.style.display = 'block'; joyBase.style.left = e.clientX + 'px'; joyBase.style.top = e.clientY + 'px'; }
      try { canvas.setPointerCapture(e.pointerId); } catch {}
    }
  });
  canvas?.addEventListener('pointermove', (e) => {
    if (input.ownsPointer(e.pointerId)) {
      input.joystickMove(e.pointerId, e.clientX, e.clientY);
      if (joyKnob) joyKnob.style.transform = 'translate(calc(-50% + ' + (input.joy.x * 55) + 'px),calc(-50% + ' + (-input.joy.y * 55) + 'px))';
    }
  });
  const endPointer = (e) => {
    if (input.joystickEnd(e.pointerId)) {
      if (joyBase) joyBase.style.display = 'none';
      if (joyKnob) joyKnob.style.transform = 'translate(-50%,-50%)';
    }
  };
  canvas?.addEventListener('pointerup', endPointer);
  canvas?.addEventListener('pointercancel', endPointer);
  // D-pad + action buttons. The pad feeds the unified input poller (drive)
  // AND dispatches real key events so the walk capsule path (playable.mjs)
  // moves from the same buttons — one action layer, two modes.
  const PAD_KEY = {f: 'w', b: 's', l: 'a', r: 'd'};
  const dispatchKey = (type, key) => { try { window.dispatchEvent(new KeyboardEvent(type, {key})); } catch {} };
  document.querySelectorAll('[data-pad]').forEach((node) => {
    const name = node.dataset.pad;
    const down = (e) => {
      input.setPadButton(name, true);
      dispatchKey('keydown', PAD_KEY[name] || name);
      try { node.setPointerCapture(e.pointerId); } catch {} e.preventDefault();
    };
    const up = () => { input.setPadButton(name, false); dispatchKey('keyup', PAD_KEY[name] || name); };
    node.addEventListener('pointerdown', down);
    node.addEventListener('pointerup', up);
    node.addEventListener('pointercancel', up);
    node.addEventListener('lostpointercapture', up);
  });
  const bindHold = (id, on, off) => {
    const node = $(id);
    if (!node) return;
    node.addEventListener('pointerdown', (e) => { on(); try { node.setPointerCapture(e.pointerId); } catch {} e.preventDefault(); });
    node.addEventListener('pointerup', () => off?.());
    node.addEventListener('pointercancel', () => off?.());
  };
  bindHold('game-run', () => { input.setTouchRun(true); dispatchKey('keydown', 'shift'); }, () => { input.setTouchRun(false); dispatchKey('keyup', 'shift'); });
  bindHold('game-brake', () => input.setTouchBrake(true), () => input.setTouchBrake(false));
  $('game-jump')?.addEventListener('click', () => {
    if (mode === 'walk') dispatchKey('keydown', ' ');
    else { input.setTouchBrake(true); setTimeout(() => input.setTouchBrake(false), 300); }
  });
  $('game-interact')?.addEventListener('click', () => doInteract());
  $('game-mode')?.addEventListener('click', () => {
    const order = ['walk', 'drive', 'orbit', 'route'];
    const next = order[(order.indexOf(mode) + 1) % order.length];
    setMode(next);
  });
  document.querySelectorAll('[data-mode-btn]').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.modeBtn)));
  document.querySelectorAll('[data-scout-btn]').forEach((b) => b.addEventListener('click', () => scoutCommand(b.dataset.scoutBtn)));
  $('game-pet')?.addEventListener('click', () => {
    const r = scoutBrain.pet(questSystem.todayKey());
    if (r.result === 'petted') {
      scoutBond = Math.min(100, scoutBond + r.bond);
      questSystem.markDaily('pet', questSystem.todayKey());
      showToast('Scout wags his tail. (+1 bond)');
      persist('pet');
    } else showToast('Scout is still soaking up the last pet — give him a moment.');
  });
  $('game-pip-orbit')?.addEventListener('click', () => { pipOrbitOn = !pipOrbitOn; refreshPip(); });
  $('game-pip-top')?.addEventListener('click', () => { pipTopOn = !pipTopOn; refreshPip(); });
  function refreshPip() {
    const w = $('babylon-world')?.parentElement;
    if (w) { w.classList.toggle('pip-orbit', pipOrbitOn); w.classList.toggle('pip-top', pipTopOn); }
    const po = $('game-pip-orbit'), pt = $('game-pip-top');
    if (po) { po.textContent = '▣ Orbit inset: ' + (pipOrbitOn ? 'ON' : 'OFF'); po.classList.toggle('active', pipOrbitOn); }
    if (pt) { pt.textContent = '▣ Top-down inset: ' + (pipTopOn ? 'ON' : 'OFF'); pt.classList.toggle('active', pipTopOn); }
  }
  // Route editor: tap ground in route mode to add a waypoint.
  canvas?.addEventListener('pointerdown', (e) => {
    if (mode !== 'route' || e.pointerType !== 'mouse') return;
    try {
      const rect = canvas.getBoundingClientRect();
      const pick = scene.pick(e.clientX - rect.left, e.clientY - rect.top, (m) => (m.name || '').includes('terrain'));
      if (pick?.hit && pick.pickedPoint) {
        route.points.push({x: pick.pickedPoint.x, z: pick.pickedPoint.z});
        rebuildRoute();
      }
    } catch {}
  });
  $('route-clear')?.addEventListener('click', () => { route.points = []; rebuildRoute(); });
  $('route-loop')?.addEventListener('click', () => { route.loop = !route.loop; rebuildRoute(); });
  // Journal + settings.
  $('journal-toggle')?.addEventListener('click', () => {
    const panel = $('journal-panel');
    if (panel) { panel.hidden = !panel.hidden; if (!panel.hidden) refreshJournal(); }
  });
  $('onboarding-skip')?.addEventListener('click', () => { onboarding.skip(); persist('tutorial'); refreshOnboarding(); });
  $('onboarding-help')?.addEventListener('click', () => refreshOnboarding());
  // Minigame handoff return (from the hub minigames' return URL).
  const params = new URLSearchParams(window.location.search);
  const mgReturn = params.get('mg-return');
  if (mgReturn) {
    try {
      const raw = JSON.parse(decodeURIComponent(mgReturn));
      const earnedToday = familySave.minigameEarnings?.[questSystem.todayKey()] || 0;
      const validated = validateReturn(raw, {earnedToday});
      if (validated.result === 'ok' && validated.coinsEarned > 0) {
        awardCoins(validated.coinsEarned, {reason: 'minigame-return'});
        familySave.minigameEarnings = {...(familySave.minigameEarnings || {}), [questSystem.todayKey()]: earnedToday + validated.coinsEarned};
      }
      const el = $('activity-result');
      if (el) el.textContent = returnSummary(validated);
      showToast(returnSummary(validated));
      persist('minigame-return');
    } catch { /* a bad return link never blocks the game */ }
  }
  // Autosave on visibilitychange / pagehide; pause the clock while hidden
  // (Row 36: pause render loop + clock + audio on visibilitychange — the
  // render-loop pause lives in main.js, the clock pause here).
  const onHide = () => {
    if (document.hidden) {
      clock.setPaused(true);
      if (shouldAutosave('visibilitychange')) persist('visibilitychange');
    } else {
      clock.setPaused(false);
    }
  };
  document.addEventListener('visibilitychange', onHide);
  window.addEventListener('pagehide', onHide);
  window.addEventListener('focus', () => {
    familySave = readSave(store);
    applyHeroOutfit(familySave, {});
    refreshJournal();
  });
  window.addEventListener('storage', () => {
    familySave = readSave(store);
    applyHeroOutfit(familySave, {});
  });
  // Settings wiring (game speed / joystick sensitivity / font size / high contrast / haptics).
  function applySettings() {
    document.documentElement.style.setProperty('--game-font-scale', settings.fontSize === 'large' ? '1.2' : settings.fontSize === 'small' ? '0.9' : '1');
    document.body.classList.toggle('high-contrast', settings.highContrast);
    const speed = $('setting-game-speed');
    if (speed) speed.value = String(settings.gameSpeed);
    const sens = $('setting-joystick');
    if (sens) sens.value = String(settings.joystickSensitivity);
    const font = $('setting-font-size');
    if (font) font.value = settings.fontSize;
    const hc = $('setting-high-contrast');
    if (hc) hc.checked = settings.highContrast;
    const hap = $('setting-haptics');
    if (hap) hap.checked = settings.haptics;
  }
  $('setting-game-speed')?.addEventListener('change', (e) => { settings.gameSpeed = Number(e.target.value) === 0.5 ? 0.5 : 1; saveSettings(store, settings); });
  $('setting-joystick')?.addEventListener('change', (e) => { settings.joystickSensitivity = Number(e.target.value) || 1; saveSettings(store, settings); });
  $('setting-font-size')?.addEventListener('change', (e) => { settings.fontSize = e.target.value; saveSettings(store, settings); applySettings(); });
  $('setting-high-contrast')?.addEventListener('change', (e) => { settings.highContrast = e.target.checked; saveSettings(store, settings); applySettings(); });
  $('setting-haptics')?.addEventListener('change', (e) => { settings.haptics = e.target.checked; saveSettings(store, settings); });
  applySettings();
  // Drive unlock from saved quest state.
  driveUnlocked = questSystem.questState[DRIVE_UNLOCK_QUEST] === 'active' ||
    questSystem.questState[DRIVE_UNLOCK_QUEST] === 'return' ||
    questSystem.questState[DRIVE_UNLOCK_QUEST] === 'done';
  updateModeButtons();
  // River outfit (re-applied on focus/storage above).
  applyHeroOutfit(familySave, {});
  questSystem.ensureDaily(questSystem.todayKey());
  refreshJournal();
  refreshOnboarding();
  updateFair(adventure.snapshot().discovered?.length || 0);
  onboarding.start();
  if (qa) {
    qa.gameplaySystems = {
      state: 'installed', mode, driveUnlocked,
      quests: questSystem.quests.length, animals: animals.length,
      fairPennants: fairPennants.length, colliderCount: colliderGrid.count,
      saveVersion: familySave.version, outfit: isRiverOutfit(familySave) ? 'river' : null,
    };
  }
  function dispose() {
    scene.onBeforeRenderObservable.remove(observer);
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', onBlur);
    document.removeEventListener('visibilitychange', onHide);
    window.removeEventListener('pagehide', onHide);
    herdStage?.dispose();
    scoutFigure?.dispose();
  }
  return Object.freeze({
    questSystem, clock, scoutBrain, animals, colliderGrid, input, pawn, vehicle,
    setMode, doInteract, scoutCommand, openShop, refreshJournal, persist,
    get mode() { return mode; },
    get driveUnlocked() { return driveUnlocked; },
    get familySave() { return familySave; },
    dispose,
  });
}
