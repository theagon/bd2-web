# How the port works

[Overview](../README.md) · [Development](DEVELOPMENT.md) · [Game data](ASSETS.md)

The browser runs the entire simulation. Nginx serves static files in a normal installation. During development Vite serves the same game data and loads the TypeScript modules directly.

## From the URL to the first room

1. [main.ts](../web/main.ts) reads `episode` (1–26) and `hero` (1 for Fafnir, 2 for Thorvald). Without an `episode` parameter the first visit opens the New Game menu. Phaser loads `game/world.json` and the selected episode. JSON file numbers start at zero.
2. [plan.ts](../web/plan.ts) builds the list of resources for the current room. [resources.ts](../web/resources.ts) loads missing textures and sounds. A room transition waits for its required resources.
3. After 350 ms the loader can prefetch neighbours, portal destinations and the shop. The browser's data saver preference disables prefetch. Required assets take priority after the current batch finishes.
4. [music.ts](../web/music.ts) starts the episode playlist after user interaction. Entering the shop pauses it and plays the shop theme; the shop slot machine plays Forest and restores the shop theme on exit.

## Where to start editing

| Area | Source |
| --- | --- |
| Scene, menu, transitions and fixed 16 ms ticks | [main.ts](../web/main.ts) |
| Movement and collisions | [movement.ts](../web/movement.ts), [blocks.ts](../web/blocks.ts) |
| Map types, room drawing and lifts | [world.ts](../web/world.ts) |
| Item motion and dig hints | [items.ts](../web/items.ts) |
| Enemy behaviour and special bosses | [monsters.ts](../web/monsters.ts) |
| Damage, projectiles and effects | [combat.ts](../web/combat.ts), [weapons.ts](../web/weapons.ts), [effects.ts](../web/effects.ts) |
| Inventory, prices, shop and slot machine | [shop.ts](../web/shop.ts), [machine.ts](../web/machine.ts) |
| Save slots and completed episodes | [saves.ts](../web/saves.ts) |
| Held keys and touch controls | [controls.ts](../web/controls.ts), [touch.ts](../web/touch.ts) |
| Loading overlay, keyboard guide and fullscreen | [screen.ts](../web/screen.ts), [index.html](../web/index.html) |
| Official site analytics and active time | [analytics.ts](../web/analytics.ts), [playtime.ts](../web/playtime.ts) |

## Reproducing a room transition

A room ID is `x + 80 × y`. In Forest2, walk left from room 965 to room 964 (4, 12). Ride the lift up to room 884 (4, 11). The room origin changes as the camera crosses the boundary. That offset must be excluded from lift movement on the following tick.

[The lift tests](../tests/lift.spec.ts) cover both riding back down and jumping off near the top. [Core tests](../tests/core.spec.ts) cover movement and collision rules. [Reference tests](../tests/reference.spec.ts) exercise enemy behaviour using game data. Full episode playthroughs still need human verification.

## Touch viewport

In touch mode the root and game shell are pinned to the visual viewport with `touch-action: none` and `user-scalable=no`. [touch.ts](../web/touch.ts) also cancels iOS Safari pinch gesture events, multi-touch moves and double-tap zooms, so accidental two-thumb gestures cannot leave the playfield zoomed or panned to one side. [Touch tests](../tests/touch.spec.ts) cover the viewport lock and layout in both orientations.

## Background rooms

The current room and its four orthogonal neighbours advance each tick. Creatures persist across room changes; away from the current room they regenerate 1 HP per tick, and dead non-boss creatures respawn after 180 seconds only while off-screen. Temporary summons expire and are removed everywhere. Only the current screen targets the player or fires shots, summons and explosions. Item motion runs on all five rooms: out-of-bounds items disappear, dig hints follow the last remaining breakable block and award their score when no breakable blocks remain, and targeted or popped items use the original trajectories.

## Equipment carryover

Finishing an episode records the selected hero's six belt slots (weapon ammo and remaining item time) and owned permanent items (Compass, Pendant, Map) in `localStorage` under `bd2.carryover`, targeting the next episode and the same hero. Starting that episode consumes the record once. Score, lives, HP, keys, visited rooms and collected items reset for the new episode. Starting another episode or hero leaves it pending; finishing the final episode clears it. Loading a save restores that slot's own episode, hero, belt and progress. A reload after the handoff starts the episode from its default loadout unless it was saved.

## Hidden gems

The exporter assigns one hidden gem to each non-secret `GEM_INSIDE` block (mine and snow blocks), cycling `GemWhite`, `GemRed`, `GemGreen`, `GemBlue` and `GemPurple` in room order and seeding a stable position inside the block. Hidden gems are stored separately from room items and included in the room resource plan.

Projectiles with `SHOW_HIDDEN_ITEMS` (`bt_crescent` and `bt_explode`) reveal hidden gems whose distance from the projectile is within the projectile bitmap's largest side. A revealed gem survives only when its column has an empty cell above a solid floor below it; otherwise it is lost. Surviving gems pop out with the original upward/falling motion, play their item sound, disappear after 30 seconds, and are collected through normal item collision. Collected hidden gems increment the save's secret-gem counter instead of the ordinary collected-item counter.

## Fidelity notes

The data reference is the English Deluxe 1.32 release. The 1.40 sources inform selected behaviour checks. Map order follows Levels.txt. Episode menus and labels display the localized `Episode_<path>` names from `str_eng.txt` while the level paths remain internal identifiers. The importer skips New6_Winter/Level_015 because it lacks a second coordinate. In Last1, missing gate definitions fall back to the episode's Openwodgate pair.

The game imports 39 weapon definitions including enemy shots and secondary effects. Each dwarf has a separate belt. Shops draw six offers from 21 products. Six special bosses have custom behaviour. The boss health bar combines the health of enemies flagged as bosses. Clearing the final room starts a 600-tick countdown. The save/load dialog uses the original parchment, Zepplin font and animated ArrowRight cursor. The shop uses the original Zepplin text layout and ArrowUp cursor; spot 0 opens the slot machine with its original background, chain, reels, system Tahoma menu with an Arial or sans-serif fallback, betting limits and payouts. Pressing `C` or clicking the dwarf swaps the active hero without changing the shop layout; each hero's six offers stay fixed for that shop visit, including sold shelves. The shop hint shows `Change hero: C / click or tap dwarf`. Episode carryover is keyed to the next episode and hero; the original executable's exact reset rule could not be checked and the reference remakes reset each episode's loadout, so this browser rule remains an inferred extension to verify. Hidden gem positions are random in the original at episode load; the exporter precomputes stable positions so packed episode hashes stay reproducible. The Deluxe item animations `items/unknown.anm` (`DiamondPurple`) and `items/gempurple.anm` use black `COLORKEY 0` instead of the default magenta key. Runtime resource loading keys those sheets after RGB565 conversion so the v1 pack renders transparent backgrounds, while `tools/export.py` emits transparent pixels for regenerated packs.

The music player follows the episode playlists and durations in music_list.ini, looping each theme until its 100-tick fade. The rendered tracks differ from the original BASS 2.1 mixer and surround output. See [asset conversion](ASSETS.md).

On a loading error, Retry re-requests missing files. Failure to load the initial JSON requires a page reload. Fullscreen keeps the internal 800 × 600 resolution and the 4:3 aspect ratio; vendor-prefixed fullscreen calls are used where available. Touch mode keeps the fullscreen button visible, and when the browser has no Fullscreen API (iOS Safari) the button explains how to add the game to the Home Screen. The iOS web-app meta tags let that Home Screen launch open without the browser toolbar. Touch tests emulate a phone in Chromium. Check Safari separately on an iPhone.
