/**
 * Landmark-first navigation (Row 4): 6-10 real landmarks from the OSM
 * POI data, with distinct silhouette / sign / map icon, and quest
 * directions phrased Action + Direction + Landmark.
 *
 * Pure module: no Babylon, no DOM — importable from Node unit tests.
 * Coordinates are stored in v57 local metres (the frame of
 * data/mv-data.json POIs and data/quests.json targets) and converted to
 * the repo (Babylon scene) frame with mvToRepo at load — the same
 * conversion gameplay-systems applies to figure spots. A unit test
 * cross-checks every record against mv-data.json so a typo can never
 * move a landmark.
 *
 * Landmark records come from the real OSM POIs in mv-data.json (44 POIs);
 * Tuckers Sporting Goods is the pinned game shop site (shared-activities).
 */
import {mvToRepo, SITES} from './mv-data.mjs';

const POI_LANDMARKS = Object.freeze([
  {id: 'courthouse', name: 'Mount Vernon Courthouse', kind: 'courthouse', v57: {x: 16.3, z: 503.7}, icon: 'dome', silhouette: 'Civic dome and clock tower on the square', sign: 'COURTHOUSE'},
  {id: 'library', name: 'Alexandrian Public Library', kind: 'library', v57: {x: -140.2, z: 336.7}, icon: 'book', silhouette: 'Low brick library with a wide front porch', sign: 'LIBRARY'},
  {id: 'riverbend', name: 'Riverbend Park', kind: 'park', v57: {x: 157.5, z: 835.5}, icon: 'tree', silhouette: 'Riverside park lawns and the fishing pier', sign: 'RIVERBEND PARK'},
  {id: 'riverfront', name: 'River Front and Water Street', kind: 'tourist_info', v57: {x: 150.6, z: 771.1}, icon: 'info', silhouette: 'Riverfront interpretive markers above the levee', sign: 'RIVERFRONT'},
  {id: 'brittlebank', name: 'Brittlebank Park', kind: 'park', v57: {x: -1496.7, z: 288.6}, icon: 'tree', silhouette: 'West-side park fields under big oaks', sign: 'BRITTLEBANK PARK'},
  {id: 'kimball', name: 'Kimball Park', kind: 'park', v57: {x: 1096.4, z: 532.7}, icon: 'tree', silhouette: 'East-side park with open lawns', sign: 'KIMBALL PARK'},
  {id: 'church', name: 'Trinity Christian Church', kind: 'place_of_worship', v57: {x: 91.6, z: 274.9}, icon: 'steeple', silhouette: 'White steeple over Main Street', sign: 'CHURCH'},
  {id: 'postoffice', name: 'United States Post Office', kind: 'post_office', v57: {x: 97.9, z: 506.2}, icon: 'mail', silhouette: 'Federal post office by the square', sign: 'POST OFFICE'},
]);

const SHOP_LANDMARK = Object.freeze({
  id: 'tuckers', name: 'Tuckers Sporting Goods', kind: 'shop',
  repo: {x: 14, z: -90}, icon: 'shop', silhouette: 'Gold-ring storefront across the clearing', sign: 'TUCKERS',
});

function toRepoPoint(v57) {
  const [x, z] = mvToRepo(v57.x, v57.z);
  return {x: Math.round(x * 10) / 10, z: Math.round(z * 10) / 10};
}

export const LANDMARKS = Object.freeze([
  ...POI_LANDMARKS.map((p) => Object.freeze({...p, ...toRepoPoint(p.v57)})),
  // The shop site is already in the repo frame (pinned game site);
  // flatten it to the same x/z shape as the converted POIs.
  Object.freeze({...SHOP_LANDMARK, x: SHOP_LANDMARK.repo.x, z: SHOP_LANDMARK.repo.z}),
]);

export const LANDMARK_BY_ID = Object.freeze(
  Object.fromEntries(LANDMARKS.map((l) => [l.id, l])),
);

/** The four activity sites (SITES) as secondary landmarks, repo frame. */
export const ACTIVITY_LANDMARKS = Object.freeze(
  Object.entries(SITES).map(([id, s]) => Object.freeze({
    id, name: s.title, kind: s.kind, label: s.label,
    x: Math.round(s.x * 10) / 10, z: Math.round(s.z * 10) / 10,
    icon: s.kind === 'river' ? 'fish' : s.kind === 'field' ? 'wheat' : s.kind === 'kitchen' ? 'pot' : 'paw',
    silhouette: s.label, sign: s.label.toUpperCase(),
  })),
);

export const ALL_LANDMARKS = Object.freeze([...LANDMARKS, ...ACTIVITY_LANDMARKS]);

export function landmarkById(id) {
  return LANDMARK_BY_ID[id] || ALL_LANDMARKS.find((l) => l.id === id) || null;
}

export function nearestLandmark(x, z, list = LANDMARKS) {
  let best = null;
  let bestD = Infinity;
  for (const l of list) {
    const d = Math.hypot(l.x - x, l.z - z);
    if (d < bestD) { bestD = d; best = l; }
  }
  return best ? Object.freeze({...best, distanceM: Math.round(bestD)}) : null;
}

/**
 * Compass direction from `from` to `to` in the repo frame (z+ is south,
 * so "south" means +z). Returns e.g. 'south', 'north-west'.
 */
export function compassDirection(from, to) {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  if (Math.hypot(dx, dz) < 5) return 'here';
  const ns = dz > 8 ? 'south' : dz < -8 ? 'north' : '';
  const ew = dx > 8 ? 'east' : dx < -8 ? 'west' : '';
  if (ns && ew) return ns + '-' + ew;
  return ns || ew || 'here';
}

/**
 * Action + Direction + Landmark phrasing for a quest direction, e.g.
 * "Walk south to the Oak Grove camp kitchen" / "Drive west to the
 * working river dock". `verb` defaults by distance (walk < 350 m).
 */
export function describeDirection(from, to, {verb = null, landmarkName = null} = {}) {
  const dir = compassDirection(from, to);
  const dist = Math.hypot(to.x - from.x, to.z - from.z);
  const action = verb || (dist > 350 ? 'Drive' : 'Walk');
  const place = landmarkName || to.name || to.label || 'your destination';
  if (dir === 'here') return action + ' to ' + place;
  return action + ' ' + dir + ' to ' + place;
}

/** Honest About note for the game page (Row 4): distances are compressed. */
export const ABOUT_TOWN_NOTE =
  'Mount Vernon is real: its streets, landmarks and riverfront are drawn ' +
  'from OpenStreetMap, USGS elevation and USDA aerial photos. Distances ' +
  'are compressed for play, so a walk across town takes minutes, not an ' +
  'afternoon — the relative positions and street names stay true.';

export const OSM_ATTRIBUTION = '© OpenStreetMap contributors (ODbL-1.0) · USGS 3DEP · USDA NAIP';
