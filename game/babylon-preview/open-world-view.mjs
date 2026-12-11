/**
 * Open-world viewport helpers for the family Babylon valley.
 *
 * Patterns adapted from municipal digital-twin UX (one persistent canvas,
 * mode/layer rails, shareable view state) — applied only to gameplay:
 * camera bookmarks, layer stacks, and URL permalinks. No survey authority.
 */

import {Vector3} from '@babylonjs/core/Maths/math.vector.js';
import {ALL_LANDMARKS, landmarkById} from './landmarks.mjs';

/** Domain layer stacks (Zurich / USACE-style grouping for the game drawer). */
export const LAYER_STACKS = Object.freeze([
  Object.freeze({
    id: 'terrain-geodesy',
    label: 'Terrain & ground',
    layers: Object.freeze(['terrain']),
  }),
  Object.freeze({
    id: 'built-environment',
    label: 'Town & streets',
    layers: Object.freeze(['buildings', 'street-context', 'tiles', 'interiors', 'courthouse']),
  }),
  Object.freeze({
    id: 'river-corridor',
    label: 'River & parks',
    layers: Object.freeze(['river', 'vegetation']),
  }),
]);

export const ALL_LAYER_IDS = Object.freeze(
  LAYER_STACKS.flatMap((s) => [...s.layers]),
);

/**
 * Named camera bookmarks over Mount Vernon landmarks (repo frame metres).
 * alpha/beta/radius are ArcRotateCamera conventions.
 */
export function buildCameraBookmarks(landmarks = ALL_LANDMARKS) {
  const byId = Object.fromEntries(
    (landmarks || []).map((l) => [l.id, l]),
  );
  const mk = (id, label, extra = {}) => {
    const l = byId[id];
    if (!l || !Number.isFinite(l.x) || !Number.isFinite(l.z)) return null;
    return Object.freeze({
      id: 'cam-' + id,
      landmarkId: id,
      label,
      target: Object.freeze({x: l.x, y: extra.y ?? 4, z: l.z}),
      alpha: extra.alpha ?? Math.PI / 3,
      beta: extra.beta ?? 1.15,
      radius: extra.radius ?? 55,
    });
  };
  return Object.freeze([
    mk('courthouse', 'Courthouse square', {radius: 48, beta: 1.05}),
    mk('riverfront', 'River front', {radius: 70, beta: 1.2, alpha: Math.PI * 0.55}),
    mk('riverbend', 'Riverbend Park', {radius: 65, y: 3}),
    mk('tuckers', "Tucker's shop", {radius: 35, beta: 1.0}),
    mk('brittlebank', 'Brittlebank Park', {radius: 80}),
    mk('kimball', 'Kimball Park', {radius: 80, alpha: -Math.PI / 4}),
  ].filter(Boolean));
}

export const DEFAULT_BOOKMARKS = buildCameraBookmarks();

/**
 * Apply an ArcRotateCamera bookmark smoothly (or instantly when durationMs=0).
 */
export function applyCameraBookmark(camera, bookmark, {durationMs = 900} = {}) {
  if (!camera || !bookmark?.target) return false;
  const t = bookmark.target;
  const target = new Vector3(t.x, t.y ?? 4, t.z);
  const alpha = Number.isFinite(bookmark.alpha) ? bookmark.alpha : camera.alpha;
  const beta = Number.isFinite(bookmark.beta) ? bookmark.beta : camera.beta;
  const radius = Number.isFinite(bookmark.radius) ? Math.max(12, bookmark.radius) : camera.radius;
  if (!durationMs || durationMs < 1 || typeof camera.interpolateTo !== 'function') {
    camera.setTarget(target);
    camera.alpha = alpha;
    camera.beta = beta;
    camera.radius = radius;
    return true;
  }
  try {
    camera.interpolateTo(alpha, beta, radius, target, durationMs / 1000);
    return true;
  } catch {
    camera.setTarget(target);
    camera.alpha = alpha;
    camera.beta = beta;
    camera.radius = radius;
    return true;
  }
}

/**
 * Parse open-world view state from URLSearchParams (permalink).
 * Keys: view (bookmark id or landmark id), layers (comma list), quality, hour
 */
export function parseViewPermalink(search = '') {
  const params = typeof search === 'string'
    ? new URLSearchParams(search.startsWith('?') ? search : search ? '?' + search : '')
    : search instanceof URLSearchParams ? search : new URLSearchParams();
  const view = params.get('view') || params.get('cam') || null;
  const layersRaw = params.get('layers') || params.get('layer') || '';
  const layers = layersRaw
    ? layersRaw.split(',').map((s) => s.trim()).filter((s) => ALL_LAYER_IDS.includes(s))
    : null;
  const quality = params.get('quality') || params.get('q') || null;
  const hourRaw = params.get('hour');
  const hour = hourRaw != null && hourRaw !== '' ? Number(hourRaw) : null;
  return Object.freeze({
    view,
    layers: layers && layers.length ? Object.freeze(layers) : null,
    quality: quality || null,
    hour: Number.isFinite(hour) ? Math.max(0, Math.min(23, hour)) : null,
  });
}

/**
 * Build shareable query string from view state (no leading ?).
 */
export function serializeViewPermalink({
  view = null,
  layers = null,
  quality = null,
  hour = null,
} = {}) {
  const params = new URLSearchParams();
  if (view) params.set('view', String(view));
  if (Array.isArray(layers) && layers.length) {
    params.set('layers', layers.filter((l) => ALL_LAYER_IDS.includes(l)).join(','));
  }
  if (quality) params.set('quality', String(quality));
  if (Number.isFinite(hour)) params.set('hour', String(Math.round(hour)));
  return params.toString();
}

/**
 * Resolve a view token (bookmark id, cam-*, or landmark id) to a bookmark.
 */
export function resolveViewToken(token, bookmarks = DEFAULT_BOOKMARKS) {
  if (!token || typeof token !== 'string') return null;
  const list = bookmarks || DEFAULT_BOOKMARKS;
  const direct = list.find((b) => b.id === token || b.landmarkId === token);
  if (direct) return direct;
  if (token.startsWith('cam-')) {
    return list.find((b) => b.id === token) || null;
  }
  const landmark = landmarkById(token);
  if (!landmark) return null;
  return Object.freeze({
    id: 'cam-' + landmark.id,
    landmarkId: landmark.id,
    label: landmark.name,
    target: Object.freeze({x: landmark.x, y: 4, z: landmark.z}),
    alpha: Math.PI / 3,
    beta: 1.15,
    radius: 55,
  });
}

/**
 * Apply layer visibility map to a geography stage that exposes setLayerVisible.
 * Fail-open: unknown layers ignored; missing API is a no-op.
 */
export function applyLayerVisibility(geography, enabledIds) {
  if (!geography || typeof geography.setLayerVisible !== 'function') {
    return Object.freeze({applied: 0, reason: 'no-layer-api'});
  }
  const enabled = new Set(
    Array.isArray(enabledIds) && enabledIds.length
      ? enabledIds
      : ALL_LAYER_IDS,
  );
  let applied = 0;
  for (const id of ALL_LAYER_IDS) {
    try {
      geography.setLayerVisible(id, enabled.has(id));
      applied++;
    } catch {
      /* fail-open */
    }
  }
  return Object.freeze({applied, enabled: Object.freeze([...enabled])});
}

export const OPEN_WORLD_VIEW_POLICY = Object.freeze({
  pattern: 'viewport-first + mode/layer rail + permalink state',
  references: Object.freeze([
    'Helsinki 3D / Zurich infrastructure twin (single canvas + overlays)',
    '3Di flood twin (timeline over 3D mesh — game uses day clock only)',
    'USACE waterway twins (domain layer stacks)',
  ]),
  surveyAuthority: false,
  failOpen: true,
});
