// Emergency bootstrap after a truncated main.js write.
// Loads the last known-good production entry from the same repo commit.
// Relative imports resolve on jsDelivr for that commit snapshot.
// Full source with fail-open is also staged at artifacts/main-fail-open-RESTORE.js for a proper push.
await import(
  'https://cdn.jsdelivr.net/gh/ATphobia22/Tri-State-River-Valley-Video-Game@afa901aaa272f9025b107667a3de084f5102a521/game/babylon-preview/main.js'
);
