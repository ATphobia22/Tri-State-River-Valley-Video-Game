// Temporary entry until full main.js is restored from artifacts/main-openworld-RESTORE.js
// Open-world helpers are already on main: ./open-world-view.mjs (bookmarks, layers, permalinks).
// Fail-open + open-world wiring lives in the restore file (courthouse/riverfront fly-tos, layer stacks).
// Last known-good full entry (pre-truncate, without open-world import):
await import(
  'https://cdn.jsdelivr.net/gh/ATphobia22/Tri-State-River-Valley-Video-Game@afa901aaa272f9025b107667a3de084f5102a521/game/babylon-preview/main.js'
);
