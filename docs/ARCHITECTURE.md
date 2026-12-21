# How the port works

[Overview](../README.md) · [Development](DEVELOPMENT.md) · [Game data](ASSETS.md)

The browser runs the entire simulation. Nginx serves static files in a normal installation. During development Vite serves the same game data and loads the TypeScript modules directly.

## From the URL to the first room

1. [main.ts](../web/main.ts) reads `episode` (1–26) and `hero` (1 for Fafnir, 2 for Thorvald). Phaser loads `game/world.json` and the selected episode. JSON file numbers start at zero.
2. [plan.ts](../web/plan.ts) builds the list of resources for the current room. [resources.ts](../web/resources.ts) loads missing textures and sounds. A room transition waits for its required resources.
3. After 350 ms the loader can prefetch neighbours, portal destinations and the shop. The browser's data saver preference disables prefetch. Required assets take priority after the current batch finishes.
4. [music.ts](../web/music.ts) starts the episode playlist after user interaction. Entering the shop pauses it and plays the shop theme.

## Where to start editing

| Area | Source |
| --- | --- |
| Scene, menu, transitions and fixed 16 ms ticks | [main.ts](../web/main.ts) |
| Movement and collisions | [movement.ts](../web/movement.ts), [blocks.ts](../web/blocks.ts) |
| Map types, room drawing and lifts | [world.ts](../web/world.ts) |
| Enemy behaviour and special bosses | [monsters.ts](../web/monsters.ts) |
| Damage, projectiles and effects | [combat.ts](../web/combat.ts), [weapons.ts](../web/weapons.ts), [effects.ts](../web/effects.ts) |
| Inventory, prices and character changes | [shop.ts](../web/shop.ts) |
| Loading overlay, keyboard guide, fullscreen and touch | [screen.ts](../web/screen.ts), [touch.ts](../web/touch.ts), [index.html](../web/index.html) |
| Official site analytics and active time | [analytics.ts](../web/analytics.ts), [playtime.ts](../web/playtime.ts) |

## Reproducing a room transition

A room ID is `x + 80 × y`. In Forest2, walk left from room 965 to room 964 (4, 12). Ride the lift up to room 884 (4, 11). The room origin changes as the camera crosses the boundary. That offset must be excluded from lift movement on the following tick.

[The lift tests](../tests/lift.spec.ts) cover both riding back down and jumping off near the top. [The reference tests](../tests/reference.spec.ts) cover selected movement and enemy rules. These checks cover individual behaviours. Full episode playthroughs still need human verification.
