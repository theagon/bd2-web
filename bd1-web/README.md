# Brave Dwarves: Web Edition

Browser port of the original **Brave Dwarves** (2001, GameOver-Games / Alawar Entertainment) and **Brave Dwarves: Back for Treasures** (2004) built with Vite, TypeScript and Phaser 3. It runs the original level data, tiles, sprites, items, music and sound effects from the Windows releases at 800x600.

## Run locally

With Docker Compose:

```bash
docker compose up -d --build --wait game
```

Open `http://localhost:8083/` (set `BD1_PORT` in `.env` to change it).

With Node:

```bash
npm install
npm run assets
npm run dev -- --host 0.0.0.0
```

The converted browser assets are included in `web/public/game` and `web/public/game-bfrt`. `npm run assets` reads the extracted original `Data` folder from `../../bd1-web-original/Data` and rebuilds `web/public/game`; `npm run assets:bfrt` reads `../../bfrt-web-original/Data` and rebuilds `web/public/game-bfrt`. Both need Python 3 with Pillow and `ffmpeg` built with libopenmpt for the IT and MO3 music tracks.

The image and Nginx config also answer under `/bd1/` and `/treasures/`, so both games sit beside Brave Dwarves 2 on the same domain. The `bd2-web` Compose stack builds this project as the `bd1` service and routes `/bd1/` and `/treasures/` to it. For integrated development, run `npm run dev:site` and `npm run dev:treasures` here and start the `bd2-web` Vite server, which proxies `/bd1/` to port 5174 and `/treasures/` to port 5175.

## Build and test

```bash
npm run build
CHROMIUM_PATH=/usr/bin/chromium npm test
```

The production build is written to `web/dist`.

## Controls

| Action | Keys |
| --- | --- |
| Move | Left / Right arrows or A / D |
| Climb ladders | Up / Down arrows or W / S |
| Jump | Space |
| Fire / attack | Left Ctrl or J |
| Next / previous orb or weapon | X / E and Z / Q, or Tab |
| Pause | Escape or P |

Menus work with the arrow keys, Enter, Space and the mouse. Volumes and progress are stored in `localStorage`.

## Content

- All 50 story levels plus the 5 bonus levels, with theme tiles for Living quarters, Mines, Misterious forest, Inferno and Clay caves.
- Magician with fire, water, air and earth orbs and energy upgrades, and the Warrior with whip, axe, morning star and hammer.
- Original monsters and bosses, collectible gems, keys, potions, shields and other pickups.
- Level completion opens the stone door once the three key diamonds are found. Boss levels open the exit when the boss is defeated.
- Back for Treasures adds all 100 story levels plus 5 bonus levels, its own title art, help pages, music, sounds and creature frame sets, with separate saved progress.
- Title, story, help, options, high score, password level select, pause, ending and game over screens.
- Both games use the same dark guide shell as Brave Dwarves 2, with a Switch game dropdown for Brave Dwarves 2, Brave Dwarves 1 and Back for Treasures.
- Original OGG conversions of the IT and MO3 soundtracks and WAV or OGG sound effects.

## Layout

- `tools/export.py` converts original Brave Dwarves assets and levels into `web/public/game`.
- `tools/export_bfrt.py` converts Back for Treasures assets, creature sheets and levels into `web/public/game-bfrt`.
- `web/scene.ts` contains menus, gameplay, physics, combat, HUD and progression.
- `web/config.ts` holds constants, flag values and monster definitions.
- `tests/smoke.spec.ts` and `tests/bfrt.spec.ts` cover menus, movement, ladders, spells, doors, boss exits and Back for Treasures level flow.

## Notes

- This is a clean-room web implementation using the original data files. Level scripts and some animations are reimplemented from the observed data and differ in small details from the 2001 executable.
- The original art, levels, music, sounds and fonts belong to their respective rights holders. They are not covered by any open-source license.
- Brave Dwarves is a trademark of its respective owner. This project is a fan preservation port.
