/**
 * Playable 2D map fallback (Row 33): when WebGL2 AND WebGL1 are both
 * unavailable (old iPad, school Chromebook), the game does not die —
 * it shows this 2D map of Mount Vernon inside babylon-preview.html
 * (never a separate offline.html-style file, which the deploy workflow
 * forbids), with the same quests, shop and minigame links as HTML.
 * Landmark positions come from landmarks.mjs (real OSM data); quest
 * data is injected by the caller. No Babylon, no canvas 3D.
 */
import {ALL_LANDMARKS, ABOUT_TOWN_NOTE, OSM_ATTRIBUTION} from './landmarks.mjs';

const MAP_W = 560;
const MAP_H = 560;

function project(x, z, bounds) {
  const px = ((x - bounds.xMin) / (bounds.xMax - bounds.xMin)) * (MAP_W - 24) + 12;
  const py = ((z - bounds.zMin) / (bounds.zMax - bounds.zMin)) * (MAP_H - 24) + 12;
  return [Math.round(px), Math.round(py)];
}

export function mapBounds(landmarks = ALL_LANDMARKS) {
  const xs = landmarks.map((l) => l.x);
  const zs = landmarks.map((l) => l.z);
  const pad = 120;
  return {
    xMin: Math.min(...xs) - pad, xMax: Math.max(...xs) + pad,
    zMin: Math.min(...zs) - pad, zMax: Math.max(...zs) + pad,
  };
}

export function renderMapFallback(root, {
  quests = [], shopUrl = null, minigames = [], onQuest = null,
} = {}) {
  if (!root) throw new TypeError('fallback root element is required');
  const bounds = mapBounds();
  const dots = ALL_LANDMARKS.map((l) => {
    const [px, py] = project(l.x, l.z, bounds);
    return `<g class="map-landmark" data-landmark="${l.id}">
      <circle cx="${px}" cy="${py}" r="7" fill="#e8c766" stroke="#14100a" stroke-width="1.5"></circle>
      <text x="${px + 10}" y="${py + 4}" fill="#f5f3df" font-size="12">${l.name}</text>
    </g>`;
  }).join('');
  const questItems = (quests || []).slice(0, 10).map((q) => {
    const label = q.title || q.id;
    const dir = q.direction ? ' — ' + q.direction : '';
    return `<li><button type="button" data-quest="${q.id}">${label}</button><span>${dir}</span></li>`;
  }).join('');
  const minigameLinks = (minigames || []).map((m) => (
    `<a href="${m.href}">${m.label}</a>`
  )).join(' ');
  root.innerHTML = `
    <h2>Mount Vernon — 2D map</h2>
    <p>Your device could not start WebGL, so here is the town as a map. The jobs, the shop and the minigames all work from here.</p>
    <svg viewBox="0 0 ${MAP_W} ${MAP_H}" width="100%" role="img" aria-label="Map of Mount Vernon landmarks" style="background:#0e2a24;border-radius:12px">
      <rect x="12" y="12" width="${MAP_W - 24}" height="${MAP_H - 24}" fill="none" stroke="#3a5a4a"></rect>
      ${dots}
    </svg>
    <h3>Jobs to do</h3>
    <ul class="map-quests">${questItems || '<li>No jobs loaded.</li>'}</ul>
    <h3>Places</h3>
    <p>${shopUrl ? `<a href="${shopUrl}">Tuckers Sporting Goods</a>` : 'Tuckers Sporting Goods (in the 3D game)'} ${minigameLinks}</p>
    <p class="map-note">${ABOUT_TOWN_NOTE}</p>
    <p class="map-credit">${OSM_ATTRIBUTION}</p>`;
  root.querySelectorAll('[data-quest]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (typeof onQuest === 'function') onQuest(btn.getAttribute('data-quest'));
    });
  });
  return Object.freeze({landmarks: ALL_LANDMARKS.length, quests: (quests || []).length, bounds});
}
