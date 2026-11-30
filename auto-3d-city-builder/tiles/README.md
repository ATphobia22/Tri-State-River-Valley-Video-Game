# Regional 3D Tiles — candidate catalog

**Deployment status:** no renderable Mount Vernon regional tile pack is currently published at this path.

The former Pages catalog advertised `b_0000.glb` and `tree_instanced.glb`, which were not present in the repository. Its vegetation manifest also declared 80 instances but contained only one transform and referenced a missing prototype. Those incomplete placeholders have been retired.

`mount-vernon/tileset.json` is now a metadata-only catalog marker with no child content. The viewer's streaming probe requires at least one actual content URI before it can report a usable tile source; otherwise it falls back to the playable local game scene. Do not use this marker as evidence of a deployed 3D Tiles world.

## Activating a future pack

Before adding content:
1. Stage the complete tile pack and all transitive payloads.
2. Verify every relative content URI resolves within the pack.
3. Verify each GLB, KTX2, and nested tileset against the pack's SHA-256/size receipt.
4. Confirm redistribution rights and provenance for the complete pack.
5. Run the local tile intake, schema, integrity, Babylon adapter, and desktop/mobile browser checks.
6. Only then add child tiles and enable the corresponding streaming candidate.

Game-art admission permits approximate artistic placement and generated geometry. Survey, GCP, vertical-datum, and human engineering approval are not requirements for fictional game art. Never describe an approximate asset as survey-certified.
