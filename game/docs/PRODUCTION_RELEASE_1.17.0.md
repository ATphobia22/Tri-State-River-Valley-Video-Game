# Production release 1.17.0 — 2026-12-08

> **Status: SUPERSEDED by 2.0.0** (2026-12-09, the full game).
> This document is kept as history; the live release is
> `PRODUCTION_RELEASE_2.0.0.md`.

## Release scope

Feature release for the Babylon.js production game. This release turns the former Camp Cooking activity into **The Gathering**, adds the walk-up **Tuckers Sporting Goods** shop, and introduces a persistent family progression system shared by every minigame.

## The Gathering and Tuckers Sporting Goods

- Renames the cooking activity to The Gathering and moves it to a dedicated clearing, separate from the family farm.
- Adds an outdoor gathering area with a family prep table, picnic benches, campfire and cast-iron cooking pot.
- Adds a modeled 3D Tuckers Sporting Goods storefront with siding, roof, awning, lettered sign, glass display windows, interior gear shelves and a walk-up interaction zone.
- Adds a top-bar shop button and a responsive catalog dialog. Players can also approach the storefront and press **E** to enter. Collision footprints preserve the storefront walls while leaving the entrance open in both the deterministic controller and Havok V2.
- Uses text-safe DOM rendering for all catalog entries and cleans up shop listeners, scene meshes, materials and textures on disposal.

## Shared family progression

- Extends the canonical save validator with bounded, allowlisted skill levels, owned equipment, equipped slots and pantry-pack counts. Existing version-3 saves migrate through defaults without losing coins, inventory, quests or player coordinates.
- Keeps the family's existing coin balance as the single currency for quests, farming, recipes and shop purchases.
- Adds River Pro Rod, Posey County Field Guide, Family Garden Tool Kit and River Trail Boots.
- Adds three-level Fishing Focus, Wildlife Tracking, Growing Skills and Gathering Cookery upgrades.
- Adds Family Pantry Packs with corn and fish ingredients.
- Adds Scout Training Whistle equipment and three-level Scout Partnership skill upgrades; their effects increase the actual Scout command bond, coin and XP rewards.
- Rebuilds Scout's Trail as a Babylon companion minigame with follow, sit, stay, fetch and track behaviors, persistent command counts, bond rewards and shared-wallet coin/XP rewards.
- Routes the fishing, cooking and Scout activity-hub entries and legacy bookmarked minigame URLs into the single Babylon runtime. Existing `rv-family-progress-v1` coins, ingredients, Scout bond, command counts, statistics, artifacts, lore and party selection migrate once into canonical save slot zero; existing canonical saves always take precedence.
- Applies upgrades to actual game rules: fishing timing tolerance, wildlife aim tolerance, crop growth duration, recipe coin rewards and movement speed.
- Persists purchases in the selected shared save slot through the existing IndexedDB-first storage adapter and localStorage compatibility mirror.

## Browser acceptance and release gates

The release candidate must pass the complete Babylon unit suite, production build and offline packaging, browser-suite integrity checks, desktop/mobile WebGL2 gameplay and physics acceptance, and the GitHub Pages deployment workflow on the exact merged commit.

The browser acceptance suite must continue to verify real gameplay state, real audio decoding/playback, player movement, jump landing, collision behavior, the Gathering storefront, shop proximity interaction, purchases and save reloads. Tests must not forge runtime state or bypass the player-facing interaction path.

## Version metadata

- `game/package.json`: **1.17.0**
- `game/package-lock.json` and root package entry: **1.17.0**
- Repository README, game guide and in-game title screen: **1.17.0**

## Deployment status

This file documents the release candidate. It does not claim that the candidate has merged to `main`, that GitHub Pages has deployed this version, or that physical-device rendering has been certified. Those claims require successful checks and deployment evidence tied to the final main commit.
