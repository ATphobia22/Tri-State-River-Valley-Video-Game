/**
 * Dialogue / quests / bond / tracker / barks / dailies / Harvest Fair —
 * pure logic over the data files (data/dialogues.json, data/quests.json).
 * Ported from v57 (questTick, markDaily, fairPct, rollDaily, addBond,
 * addSkill, trackedGoal, goalArrow, barks). State is plain JSON so it
 * round-trips through the shared save (see save-migrations.mjs).
 */
export function skillLevel(xp) { return Math.floor(Math.sqrt(Math.max(0, xp | 0) / 100)) + 1; }

export function createQuestSystem({questsData, dialoguesData, rng = Math.random} = {}) {
  const quests = questsData?.quests || [];
  const dailyPool = questsData?.dailyPool || [];
  const byId = new Map(quests.map((q) => [q.id, q]));
  const byFigure = new Map(quests.map((q) => [q.figure, q]));
  const figures = dialoguesData?.figures || [];
  const linesByName = new Map(figures.map((f) => [f.name, f.lines || []]));
  const maxActive = questsData?.questRules?.maxActive ?? 3;
  const returnRadiusM = questsData?.questRules?.returnRadiusM ?? 20;
  const barkMinM = questsData?.questRules?.barkMinM ?? 4;
  const barkMaxM = questsData?.questRules?.barkMaxM ?? 11;
  const barkCooldownMs = questsData?.questRules?.barkCooldownMs ?? 60000;

  let questState = {}; // id -> 'active' | 'return' | 'done'
  let npcBond = {}; // figure name -> 0..100
  let skillXp = {fishing: 0, hunting: 0, cooking: 0, training: 0};
  let metCast = {}; // name -> true
  let talkCounts = {};
  let dailyState = null;
  let barkAt = {};
  const events = [];
  function emit(type, detail) { events.push({type, ...detail}); }

  function addBond(name, n) {
    npcBond[name] = Math.max(0, Math.min(100, (npcBond[name] | 0) + n));
    return npcBond[name];
  }
  function addSkill(skill, xp) {
    if (!(skill in skillXp)) return null;
    const before = skillLevel(skillXp[skill]);
    skillXp[skill] = (skillXp[skill] | 0) + xp;
    const after = skillLevel(skillXp[skill]);
    if (after > before) emit('skill-level', {skill, level: after});
    return {xp: skillXp[skill], level: after, leveledUp: after > before};
  }
  function activeQuests() {
    return Object.keys(questState).filter((id) => questState[id] === 'active' || questState[id] === 'return');
  }
  function questOfFigure(name) {
    const q = byFigure.get(name);
    return q ? questState[q.id] || null : null;
  }
  function acceptQuest(figureName) {
    const q = byFigure.get(figureName);
    if (!q || questState[q.id]) return {result: 'unavailable'};
    if (activeQuests().length >= maxActive) return {result: 'too-many'};
    questState[q.id] = 'active';
    addBond(figureName, questsData?.bond?.accept ?? 2);
    emit('quest-accepted', {id: q.id, title: q.title, target: q.target});
    return {result: 'accepted', quest: q};
  }
  function completeQuest(figureName) {
    const q = byFigure.get(figureName);
    if (!q || questState[q.id] !== 'return') return {result: 'not-ready'};
    questState[q.id] = 'done';
    addBond(figureName, questsData?.bond?.complete ?? 6);
    addSkill(q.skill, q.xp);
    emit('quest-complete', {id: q.id, title: q.title, coins: q.coins, skill: q.skill, xp: q.xp});
    return {result: 'done', quest: q, coins: q.coins};
  }
  /** questTick: within 20 m of target -> active becomes return. */
  function questTick(actor) {
    for (const q of quests) {
      if (questState[q.id] === 'active' &&
          Math.hypot(actor.x - q.target.x, actor.z - q.target.z) < returnRadiusM) {
        questState[q.id] = 'return';
        emit('quest-return', {id: q.id, title: q.title, figure: q.figure});
      }
    }
  }
  function trackedGoal(actor, figurePositions = {}) {
    const ids = activeQuests();
    if (!ids.length) return null;
    const q = byId.get(ids[0]);
    if (!q) return null;
    if (questState[q.id] === 'return') {
      const pos = figurePositions[q.figure];
      const gx = pos ? pos.x : q.target.x, gz = pos ? pos.z : q.target.z;
      return {label: q.title + ' — return to ' + q.figure, x: gx, z: gz, questId: q.id, state: 'return'};
    }
    return {label: q.title + ' — ' + q.target.label, x: q.target.x, z: q.target.z, questId: q.id, state: 'active'};
  }
  function goalArrow(actor, heading, gx, gz) {
    let rel = Math.atan2(gx - actor.x, gz - actor.z) - heading;
    rel = Math.atan2(Math.sin(rel), Math.cos(rel));
    const arrows = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'];
    return arrows[((Math.round(rel / (Math.PI / 4)) % 8) + 8) % 8];
  }
  function goalDistance(actor, goal) {
    return goal ? Math.round(Math.hypot(actor.x - goal.x, actor.z - goal.z)) : null;
  }
  function firstMeeting(name) {
    const first = !metCast[name];
    metCast[name] = true;
    if (first) addBond(name, questsData?.bond?.firstMeeting ?? 2);
    return first;
  }
  function sayHi(name) {
    talkCounts[name] = (talkCounts[name] | 0) + 1;
    addBond(name, questsData?.bond?.hello ?? 1);
    const lines = linesByName.get(name) || ['Fine day in the valley.'];
    return lines[talkCounts[name] % lines.length];
  }
  function lineFor(name) {
    const lines = linesByName.get(name) || ['Fine day in the valley.'];
    return lines[(talkCounts[name] || 0) % lines.length];
  }
  function scheduleNote(name) {
    const fig = figures.find((f) => f.name === name);
    if (!fig?.usual) return null;
    return 'usually at ' + fig.usual.place + ' in the ' + fig.usual.time;
  }
  /** Barks: proximity 4-11 m, only if met, >=60 s cooldown, toast only. */
  function barkCheck(actor, figurePositions, nowMs) {
    const out = [];
    for (const [name, pos] of Object.entries(figurePositions)) {
      const d = Math.hypot(actor.x - pos.x, actor.z - pos.z);
      if (d < barkMaxM && d > barkMinM && metCast[name] && nowMs - (barkAt[name] || 0) > barkCooldownMs) {
        barkAt[name] = nowMs;
        const lines = linesByName.get(name) || [];
        if (lines.length) out.push({name, line: lines[Math.floor(nowMs / 1000) % lines.length]});
      }
    }
    return out;
  }
  function todayKey(date = new Date()) {
    return date.getFullYear() + '-' + (date.getMonth() + 1) + '-' + date.getDate();
  }
  function rollDaily(key) {
    let seed = 0;
    for (let i = 0; i < key.length; i++) seed = (seed * 31 + key.charCodeAt(i)) >>> 0;
    const pool = dailyPool.slice(), picks = [];
    for (let k = 0; k < 3; k++) {
      seed = (seed * 1103515245 + 12345) >>> 0;
      picks.push(pool.splice(seed % pool.length, 1)[0].id);
    }
    dailyState = {key, items: picks, done: {}, bonus: false};
    return dailyState;
  }
  function ensureDaily(key) {
    if (!dailyState || dailyState.key !== key) rollDaily(key);
    return dailyState;
  }
  /** markDaily returns {coins, bonus} or null; never takes progress away. */
  function markDaily(id, key) {
    if (key) ensureDaily(key);
    if (!dailyState || !dailyState.items.includes(id) || dailyState.done[id]) return null;
    dailyState.done[id] = true;
    const def = dailyPool.find((d) => d.id === id);
    const coins = def ? def.coins : 15;
    let bonus = false;
    if (dailyState.items.every((i) => dailyState.done[i]) && !dailyState.bonus) {
      dailyState.bonus = true;
      bonus = true;
      emit('daily-all-done', {bonusCoins: questsData?.fair?.allThreeBonusCoins ?? 25});
    }
    emit('daily-done', {id, coins, bonus});
    return {coins, bonus, bonusCoins: bonus ? (questsData?.fair?.allThreeBonusCoins ?? 25) : 0};
  }
  function nextDaily() {
    if (!dailyState) return null;
    return dailyState.items.find((i) => !dailyState.done[i]) || null;
  }
  function fairPct(stopsDone = 0) {
    const questsDone = Object.values(questState).filter((s) => s === 'done').length;
    const met = Object.keys(metCast).length;
    return Math.min(100, Math.round(stopsDone * 9 + questsDone * 6 + met * 2));
  }
  function fairEnabledCount(stopsDone = 0, pennants = 28) {
    const pct = fairPct(stopsDone);
    let on = 0;
    for (let i = 0; i < pennants; i++) if (pct >= (i + 1) / pennants * 100) on++;
    return on;
  }
  function motivationTracks({friendships = 0, upgrades = 0, badges = 0, landmarks = 0, streets = 0, familyPlay = 0, sharedScores = 0} = {}) {
    return [
      {id: 'completionist', label: 'Friendships, upgrades and badges', pct: Math.round((friendships + upgrades + badges) / 3 * 100) / 100},
      {id: 'explorer', label: 'Landmarks and streets checklist', pct: Math.round((landmarks + streets) / 2 * 100) / 100},
      {id: 'family', label: 'Family Play and shared scores', pct: Math.round((familyPlay + sharedScores) / 2 * 100) / 100},
    ];
  }
  function drainEvents() { return events.splice(0, events.length); }
  function snapshot() {
    return {
      questState: {...questState}, npcBond: {...npcBond}, skillXp: {...skillXp},
      metCast: {...metCast}, talkCounts: {...talkCounts},
      dailyState: dailyState ? JSON.parse(JSON.stringify(dailyState)) : null,
    };
  }
  function restore(state = {}) {
    if (state.questState) questState = {...state.questState};
    if (state.npcBond) npcBond = {...state.npcBond};
    if (state.skills) Object.assign(skillXp, state.skills);
    if (state.skillXp) Object.assign(skillXp, state.skillXp);
    if (state.metCast) metCast = {...state.metCast};
    if (state.talkCounts) talkCounts = {...state.talkCounts};
    if (state.dailyState) dailyState = JSON.parse(JSON.stringify(state.dailyState));
    if (state.daily) dailyState = JSON.parse(JSON.stringify(state.daily));
  }
  return Object.freeze({
    quests, dailyPool, byId, byFigure,
    addBond, addSkill, activeQuests, questOfFigure, acceptQuest, completeQuest,
    questTick, trackedGoal, goalArrow, goalDistance,
    firstMeeting, sayHi, lineFor, scheduleNote, barkCheck,
    todayKey, rollDaily, ensureDaily, markDaily, nextDaily,
    fairPct, fairEnabledCount, motivationTracks,
    drainEvents, snapshot, restore,
    get questState() { return {...questState}; },
    get npcBond() { return {...npcBond}; },
    get skillXp() { return {...skillXp}; },
    get metCast() { return {...metCast}; },
    get dailyState() { return dailyState ? JSON.parse(JSON.stringify(dailyState)) : null; },
  });
}
