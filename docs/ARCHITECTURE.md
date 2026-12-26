# How the port works

[Overview](../README.md) · [Development](DEVELOPMENT.md) · [Game data](ASSETS.md)

The browser runs the entire simulation. Nginx serves static files in a normal installation. During development Vite serves the same game data and loads the TypeScript modules directly.

## From the URL to the first room

1. [main.ts](../web/main.ts) reads `episode` (1–26) and `hero` (1 for Fafnir, 2 for Thorvald). Without an `episode` parameter the first visit opens the main menu. Phaser loads `game/world.json` and the selected episode. JSON file numbers start at zero.
2. [plan.ts](../web/plan.ts) builds the list of resources for the current room, help pages and results screen. [resources.ts](../web/resources.ts) loads missing textures and sounds. A room transition waits for its required resources.
3. After 350 ms the loader can prefetch neighbours, portal destinations and the shop. The browser's data saver preference disables prefetch. Required assets take priority after the current batch finishes.
4. [music.ts](../web/music.ts) starts the episode playlist after user interaction and applies the music volume from settings. Entering the shop pauses it and plays the shop theme; the shop slot machine plays Forest and restores the shop theme on exit. The completion screen plays Shop, the final ending plays Bonus, and returning to the main menu restores the saved playlist. Help also borrows the Shop theme and restores it on return. Reloading the loading state shows `ui/loading.jpg`.

## Where to start editing

| Area | Source |
| --- | --- |
| Scene, screen state machine, transitions and fixed 16 ms ticks | [main.ts](../web/main.ts) |
| Menus, help/credits text, UI images, loading art and previews | [ui.ts](../web/ui.ts), [draw.ts](../web/draw.ts), [ui/](../web/ui/) |
| Movement and collisions | [movement.ts](../web/movement.ts), [blocks.ts](../web/blocks.ts) |
| Map types, room drawing and lifts | [world.ts](../web/world.ts) |
| Item motion, dig hints and completion item rules | [items.ts](../web/items.ts) |
| Enemy behaviour and special bosses | [monsters.ts](../web/monsters.ts) |
| Damage, projectiles and effects | [combat.ts](../web/combat.ts), [weapons.ts](../web/weapons.ts), [effects.ts](../web/effects.ts) |
| Inventory, prices, shop and slot machine | [shop.ts](../web/shop.ts), [machine.ts](../web/machine.ts) |
| Save slots and completed episodes | [saves.ts](../web/saves.ts) |
| Options, key bindings and local top scores | [settings.ts](../web/settings.ts), [scores.ts](../web/scores.ts) |
| Gamepad polling and action mapping | [gamepad.ts](../web/gamepad.ts) |
| Episode borders, world map cells and map overlay data | [maps.ts](../web/maps.ts) |
| Held keys and touch controls | [controls.ts](../web/controls.ts), [touch.ts](../web/touch.ts) |
| Loading overlay, keyboard guide and fullscreen | [screen.ts](../web/screen.ts), [index.html](../web/index.html) |
| Official site analytics and active time | [analytics.ts](../web/analytics.ts), [playtime.ts](../web/playtime.ts) |

## Deluxe screens and input

A single 800 × 600 Phaser CanvasTexture (`ui-overlay`) draws the Deluxe screens over the game: main menu, episode/hero select, top scores, options, help, credits, episode completion, final ending, pause/exit menu, map and game over. The current screen is exposed as `data-screen` on the game canvas for tests and styling; the canvas also keeps `data-menu="new"`, `data-menu-load`, `data-room`, `data-episode`, `data-hero` and `data-storage-error`. The main menu keeps the selected episode playlist until an overlay changes it. The pause menu (`Esc` in a room) offers Return to the game, Options/Controls, Save, Load and Exit to main menu; Save and Load open the parchment slot dialog. `S`/`L` remain gameplay shortcuts. Exit to main menu reloads the page so nothing from the finished episode remains.

Episode select shows portrait choices for the two dwarves, then episode titles, completion colouring, the original episode preview and selection frame. Only episode 1 and completed episodes can start from the menu; direct `?episode=` URLs are not gated. Loading preview images and help assets happens on demand and redraws the overlay when an image finishes loading. The nine help pages use the original text and images from `web/ui/text/` and `web/ui/`; credits uses the original credits art and text. Help, completion and ending keep an overlay animation clock: the dwarf help pages alternate Strike1 and GO1, the teleport and key pages advance their item animations, and the trader cycles Ask1/Ask2/Ask3 while Help also plays randomized `shop.wave` ambient and every third `shop.gulls` sample. Completion animates the trader at its summary and the ending keeps the hero on the looping stay animation with the trader asking; entering each screen resets its animation state.

Options are stored under `localStorage['bd2.settings']` and normalized on read. Defaults match the Deluxe settings: music 20, sound 40, detail 2 (high), parent mode off, gamepad off, keys `ArrowLeft`, `ArrowRight`, `ArrowUp`, `ArrowDown`, `Space`, `ControlLeft`, `KeyZ` (next weapon) and `Tab` (map). Volume steps are 5 percent with the original 0/100 endpoints. Detail 0/1/2 renders room lighting at 1/4, 1/2 and full resolution. Parent mode brightens the ambient light by 50 and skips cages: legacy `tile172`, `tile97`, `tile173` tiles, names beginning with `Cage`, and future layer metadata (`terrific` or element name in the reserved trailing slots). The exporter writes that metadata for new packs; the current v1 pack predates it and relies on the legacy tile fallback. Key capture clears any duplicate binding, restores the previous key on `Esc`, and ignores gamepad confirm/back except Back cancelling capture.

The map overlay (`Tab`, the touch Map button, or gamepad View/Select) draws `ui/cells.png` frames over `ui/gamemap.png`: open/closed walls, `cell_hasbeen`, `cell_current`, and optional `cell_key` and `cell_teleport` markers. Visited rooms are always shown; `ItemMap` reveals all rooms, `ItemCompass` reveals remaining `KeyMain` keys, and `ItemPendant` reveals non-kind-3 portals. Border coordinates come from the original episode INIs with a room-extent fallback for unknown episodes. Touch map controls remain outside the playfield in portrait and landscape and hide when `#pad.selecting` is active. The HUD minimap draws the same cells and walls for the 10 × 5 window around the current room and keeps the original quirk where visiting a room at minimap index `(i, j)` also reveals that window cell as `cell_present` when it is otherwise unvisited.

Local top scores live under `localStorage['bd2.scores']`. Ten default reference entries (20000 down to 2000) fill an untouched table. A qualifying score is inserted in descending order, stable on ties, and the player types a name (up to 31 characters) before the table is saved. Game over opens top scores after a short delay; finishing an episode shows the completion summary with time, collected/total items, secret gems, gambling totals and score. Completion item totals and counts exclude `KeyMain`, `Teleport` and `Arrow*`, matching original `Items.ini` `NOT_TOUCH`/`ADD_EPISODE_KEY` rules; hidden gems have their own counter. Leaving completion opens top scores (unless the score qualifies, in which case name entry runs first). Finishing episode 26 instead plays the ending animation, then opens top scores after 60 ticks, and returns to the main menu.

Gamepad support is off until enabled in Options. `gamepad.ts` polls standard-mapped pads, requires a neutral state before the first press, ignores input while the page is unfocused/hidden, and maps D-pad/stick and face/shoulder buttons to menu actions and gameplay movement/fire/next/map/pause. In gameplay, directions/jump/fire are polled as held actions, while View toggles the map, Start/Back opens the pause menu, and Y/LB/RB switches weapons. During options key capture only Back is forwarded, cancelling capture.

## Room messages

Up to five messages per room from the episode JSON scroll in place: the exporter saves the `sprites.frm` `message` frame as `scroll.png` (`0,0,48,50`), and `ResourcePlan` includes it in the initial and room resource sets when the pack provides it. Older packs without `scroll.png` skip the sprite without failing. While a message is active, `scroll` is drawn at `(x - 24, y - 60 + triangleWave(frameCounter, 20))`, bobbing on the simulation tick and hidden once consumed. The loader tolerates the asset missing from `world.json`.

Touching the player's position within `[x - 32, x + 32)` and `[y - 32, y + 32)` consumes a message, pauses simulation and the game clock, and opens the centred `message.png` parchment on the `ui-overlay` CanvasTexture. Message text is drawn in Zepplin 20 at `(parchmentX + 64, 100)` and `P.S. Press fire to continue` in Zepplin 16 at `(parchmentX + 64, 400)`, both colour `#af7000`, with colour tags and newlines handled by `draw.ts`. While open, the canvas exposes `data-message="open"`; `Esc`, the fire action, or `Enter` closes it and resumes play. Other keys are ignored. Consumed messages stay consumed for the session; loading a save restores all room messages from fresh episode data, matching the original loader. The exporter writes `scroll.png` and the manifest includes it automatically.

## Reproducing a room transition

A room ID is `x + 80 × y`. In Forest2, walk left from room 965 to room 964 (4, 12). Ride the lift up to room 884 (4, 11). The room origin changes as the camera crosses the boundary. That offset must be excluded from lift movement on the following tick.

[The lift tests](../tests/lift.spec.ts) cover both riding back down and jumping off near the top. [Core tests](../tests/core.spec.ts) cover movement and collision rules. [Reference tests](../tests/reference.spec.ts) exercise enemy behaviour using game data. Full episode playthroughs still need human verification.

## Touch viewport

In touch mode the root and game shell are pinned to the visual viewport with `touch-action: none` and `user-scalable=no`. [touch.ts](../web/touch.ts) also cancels iOS Safari pinch gesture events, multi-touch moves and double-tap zooms, so accidental two-thumb gestures cannot leave the playfield zoomed or panned to one side. [Touch tests](../tests/touch.spec.ts) cover the viewport lock and layout in both orientations.

## Background rooms

The current room and its four orthogonal neighbours advance each tick. Creatures persist across room changes; away from the current room they regenerate 1 HP per tick, and dead non-boss creatures respawn after 180 seconds only while off-screen. Temporary summons expire and are removed everywhere. Only the current screen targets the player or fires shots, summons and explosions. Item motion runs on all five rooms: out-of-bounds items disappear, dig hints follow the last remaining breakable block and award their score when no breakable blocks remain, and targeted or popped items use the original trajectories.

## Equipment carryover

Finishing an episode records the selected hero's six belt slots (weapon ammo and remaining item time) and owned permanent items (Compass, Pendant, Map) in `localStorage` under `bd2.carryover`, targeting the next episode and the same hero. Starting that episode consumes the record once. Score, lives, HP, keys, visited rooms and collected items reset for the new episode. Starting another episode or hero leaves it pending; finishing the final episode clears it and leads into the ending. Loading a save restores that slot's own episode, hero, belt and progress; belt slots preserve their saved level, and weapons use that level when firing. A reload after the handoff starts the episode from its default loadout unless it was saved.

## Hidden gems

The exporter assigns one hidden gem to each non-secret `GEM_INSIDE` block (mine and snow blocks), cycling `GemWhite`, `GemRed`, `GemGreen`, `GemBlue` and `GemPurple` in room order and seeding a stable position inside the block. Hidden gems are stored separately from room items and included in the room resource plan.

Projectiles with `SHOW_HIDDEN_ITEMS` (`bt_crescent` and `bt_explode`) reveal hidden gems whose distance from the projectile is within the projectile bitmap's largest side. A revealed gem survives only when its column has an empty cell above a solid floor below it; otherwise it is lost. Surviving gems pop out with the original upward/falling motion, play their item sound, disappear after 30 seconds, and are collected through normal item collision. Collected hidden gems increment the save's secret-gem counter instead of the ordinary collected-item counter.

## Ambient and gameplay sounds

[ambient.ts](../web/ambient.ts) implements the original ambient sound system. The exporter parses each room's 78-byte sound records and 32-bit link list into `sounds` and `links`, and each episode's `Levels/<Name>/global_sounds.ini` into `globalSounds`. It exports every `Sound/*.ini` group, including the ambient groups and the gameplay sounds `Level.WaterSplash`, `Creatures.Ghost` and `Creatures.Skel_Down`, to `<group>.<name>.ogg` sample entries. Local room sounds are filtered to defined samples, capped at eight and cached per screen; global sounds are scheduled for the episode and muted while the player is on a linked screen, but keep rescheduling. Playback applies the original timing, volume clamp and pan `trunc(x * 100 / 800)`.

[plan.ts](../web/plan.ts) preloads the current room's local sounds, global sounds, and `Level.WaterSplash` for rooms containing water, along with `Creatures.Ghost` and `Creatures.Skel_Down` for their actors. Sample entries are added only when both the `world.samples` entry and its `world.assets` file exist, so v1 packs without these fields or files continue to load and simply skip missing ambient/gameplay audio. [main.ts](../web/main.ts) updates ambient scheduling on each fixed 16 ms tick while gameplay is active and reloads global sounds when an episode or save loads. It plays the water splash when the dwarf enters a `~` water cell; [monsters.ts](../web/monsters.ts) triggers the ghost appearance sound when the ghost rises into flight and the archer sinking sound when the skeleton archer starts returning underground.

## Fidelity notes

The data reference is the English Deluxe 1.32 release. The 1.40 sources inform selected behaviour checks. Map order follows Levels.txt. Episode menus and labels display the localized `Episode_<path>` names from `str_eng.txt` while the level paths remain internal identifiers. The importer skips New6_Winter/Level_015 because it lacks a second coordinate. In Last1, missing gate definitions fall back to the episode's Openwodgate pair.

The Fire Ring fires the equipped weapon automatically using its normal reload and ammo. Ghost shots steal 1 to 4 score within 50 px of the player centre and show a red score popup. A blocked Knight still takes full damage. Gribarus seed transformations keep their random speed or summon a creature with an explosion, and dying removes untransformed seeds. Storm and storm99 track separate groups, and storm99 uses bt_storm99 orbiters. The game imports 39 weapon definitions including enemy shots and secondary effects. Each dwarf has a separate belt. Shops draw six offers from 21 products. Six special bosses have custom behaviour. The boss health bar combines the health of enemies flagged as bosses and draws behind creatures and the player, matching the original room layer order. Clearing the final room starts a 600-tick countdown. The save/load dialog uses the original parchment, Zepplin font and animated ArrowRight cursor. The shop uses the original Zepplin text layout and ArrowUp cursor; spot 0 opens the slot machine with its original background, chain, reels, system Tahoma menu with an Arial or sans-serif fallback, betting limits and payouts. Pressing `C` or clicking the dwarf swaps the active hero without changing the shop layout; each hero's six offers stay fixed for that shop visit, including sold shelves. The shop hint shows `Change hero: C / click or tap dwarf`. Episode carryover is keyed to the next episode and hero; the original executable's exact reset rule could not be checked and the reference remakes reset each episode's loadout, so this browser rule remains an inferred extension to verify. Hidden gem positions are random in the original at episode load; the exporter precomputes stable positions so packed episode hashes stay reproducible. The Deluxe item animations `items/unknown.anm` (`DiamondPurple`) and `items/gempurple.anm` use black `COLORKEY 0` instead of the default magenta key. Runtime resource loading keys those sheets after RGB565 conversion so the v1 pack renders transparent backgrounds, while `tools/export.py` emits transparent pixels for regenerated packs.

The HUD panel and heart draw above the shop background and below the dwarf; the heart animates one HP per frame, limited weapons show ammo in every belt slot while unlimited weapons hide it, the shop picture alternates every five minutes of active episode play time and shop ambience restarts on re-entry.

The music player follows the episode playlists and durations in music_list.ini, loops each theme until its 100-tick fade, and scales playback by the Options music volume. The title/main menu continues the selected episode's playlist instead of switching to the root `Data/music_list.ini` (`Mines2`, `Mines2`, `Shop`) used by Deluxe, because the v1 web pack stores episode playlists only; the rendered tracks also differ from the original BASS 2.1 mixer and surround output. See [asset conversion](ASSETS.md). The keyboard next-weapon key defaults to `Z` with `X` also accepted while `Z` is unchanged, matching the original defaults; the touch previous button has no default keyboard binding. Deluxe features outside the web remake's scope (demo nag, registration, online score posting and the old editor) are intentionally omitted. `tools/export.py` emits layer element names and `TERRIFIC` flags when future packs are generated so parent mode can hide cages without tile ID fallbacks; until then the three known cage tiles are hidden by ID.

On a loading error, Retry re-requests missing files. Failure to load the initial JSON requires a page reload. Fullscreen keeps the internal 800 × 600 resolution and the 4:3 aspect ratio; vendor-prefixed fullscreen calls are used where available. Touch mode keeps the fullscreen button visible, and when the browser has no Fullscreen API (iOS Safari) the button explains how to add the game to the Home Screen. The iOS web-app meta tags let that Home Screen launch open without the browser toolbar. Touch tests emulate a phone in Chromium. Check Safari separately on an iPhone.
