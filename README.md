<p align="center">
  <a href="https://bravedwarves.com/"><img src="docs/screenshots/banner.jpg" width="100%" alt="Brave Dwarves 2 Deluxe — Web Edition"></a>
</p>

<p align="center">
  <strong><a href="https://bravedwarves.com/">▶ Play in your browser</a></strong> ·
  <a href="https://github.com/theagon/bd2-web/releases/latest/download/bd2-web.zip">Download ZIP</a> ·
  <a href="#run-locally">Run locally</a> ·
  <a href="docs/DEVELOPMENT.md">Develop</a> ·
  <a href="https://github.com/theagon/bd2-web/issues/new/choose">Report a bug</a> ·
  <a href="https://github.com/theagon/bd2-web/discussions">Discussions</a>
</p>

# Brave Dwarves 2 Deluxe

[![Build and tests](https://github.com/theagon/bd2-web/actions/workflows/ci.yml/badge.svg)](https://github.com/theagon/bd2-web/actions/workflows/ci.yml)

Pick **Fafnir** or **Thorvald**, hunt for keys and gems, and spend your treasure at the shop. The first adventure begins outside a little house under a very big moon.

More than twenty years after GameOver-Games released Brave Dwarves 2, its original creator is bringing the English Deluxe 1.32 edition back to the browser. The port uses the original artwork, maps, sounds and music, with the gameplay rebuilt in TypeScript and Phaser 3. The Deluxe menu, options, nine-page illustrated help, credits, local top scores, map overlay, completion summary and final ending are included. Names and scores entered on the Top scores screen are also submitted to the live global Top 100 on the Hall of Fame page, which merges new entries with the final 2008 online ranking.

**26 episodes** · **2,738 rooms** · **20 music tracks** · **800 × 600** · **Keyboard and touch**

| Thorvald · Forest2 | Fafnir · Mines2 |
| :---: | :---: |
| ![Thorvald in the moonlit forest](docs/screenshots/forest.jpg) | ![Fafnir in the gem mines](docs/screenshots/mines.jpg) |
| **Forest · Boss fight** | **Shop · Choose a weapon or switch heroes** |
| ![Fafnir fighting the forest boss](docs/screenshots/boss.jpg) | ![Six items for sale in the shop](docs/screenshots/shop.jpg) |

## Run locally

Install Docker with Compose v2 or newer and use Linux containers. The first build needs internet access for base images and dependencies.

- **[Complete ZIP](https://github.com/theagon/bd2-web/releases/latest/download/bd2-web.zip)** — extract it and open the directory containing `compose.yaml`. The assets are included.
- **Git clone or GitHub source ZIP** — download [bd2-assets-v6.tar.gz](https://github.com/theagon/bd2-web/releases/download/web-v0.6.0/bd2-assets-v6.tar.gz) into `assets/` next to [SHA256SUMS](assets/SHA256SUMS). Leave it compressed. You can also [start directly from a clone](docs/ASSETS.md#run-without-an-archive) using the verified GitHub release pack.

On Windows, double-click **start.bat**. On any platform, run

```sh
docker compose up -d --build --wait game
```

Open [localhost:8082](http://127.0.0.1:8082/). To stop, run `docker compose down` or use **stop.bat**. To change the port, copy [.env.example](.env.example) to `.env` and set `BD2_PORT`.

### Brave Dwarves 1 and Back for Treasures on the same site

### Brave Dwarves 1 and Back for Treasures on the same site

The combined site includes Brave Dwarves 1 at `/bd1/` and Back for Treasures at `/treasures/` from the `bd1-web/` project in this repository. A **Switch game** dropdown in the guide beside **Player stats** switches between all three games. The normal build serves all of them:

```sh
docker compose up -d --build --wait game
```

Open [localhost:8082/](http://127.0.0.1:8082/), [localhost:8082/bd1/](http://127.0.0.1:8082/bd1/) or [localhost:8082/treasures/](http://127.0.0.1:8082/treasures/). The `bd1` service builds `bd1-web/` and Nginx proxies both paths to it. For development, run `npm run dev:site` and `npm run dev:treasures` in `bd1-web/`, then start this project's Vite server; `/bd1/` and `/treasures/` are proxied automatically to ports 5174 and 5175.

### Creeping Shadows on the same site (in progress)

Brave Dwarves: Creeping Shadows is served at `/creeping/` from the `creeping-web/` project in this repository, and the **Switch game** dropdown lists it beside the other games. The normal build serves all of them:

```sh
docker compose up -d --build --wait game
```

Open [localhost:8082/creeping/](http://127.0.0.1:8082/creeping/). The `creeping` service builds `creeping-web/` and Nginx proxies the path to it. The port is in progress: the browser build currently renders the original level 00 town from the game's own geometry and textures (`models.joint` and `texture.dat`); heroes, monsters, physics and the remaining levels are still being ported. For development, run `npm run dev` in `creeping-web/` (port 5176); this project's Vite server proxies `/creeping/` to it.

## How to play

| Action | Key |
| --- | --- |
| Walk · climb | ← → · ↑ ↓ |
| Jump · attack | Space · Left Ctrl |
| Next weapon | Z or X |
| Use a door, portal or shop | ↓ |
| Show or close the map | Tab |
| Pause or resume · leave the shop | Esc |
| Change hero in the shop | C · click or tap the dwarf |
| Save / load in the pause menu | S / L |
| Select episode or dwarf in the menu | ← → · ↑ ↓ |
| Start a new game · confirm a purchase | Enter |
| Toggle fullscreen | F |

Choose **Begin play**, **Load game**, **Top scores**, **Options**, **How to play**, **Credits** or **Exit** from the main menu. Episode select starts with the hero choice and remembers completed episodes; each episode shows a preview image, locked episodes are dimmed and selecting one shows how to unlock it. Options hold music and sound volume, detail level, parent mode, gamepad input and rebindable keys. Settings and the top-ten score table stay in the browser. Parents can turn on parent mode to hide the cage scenery and brighten the room lighting. The map overlay shows visited rooms, while the Compass, Pendant and Map permanent items reveal remaining keys, portals and every room. Esc in a room opens a pause menu with Return, Options, Save, Load and Exit to main menu.

### Playing on a phone

**Full Screen** is the default on phones. Tap the title, choose **New game**, then tap a dwarf and an episode. Swipe the list to see more episodes. Tap a locked episode to see which one to finish first.

| Main menu | Episode selection |
| --- | --- |
| ![Mobile main menu over the moonlit forest](docs/screenshots/mobile-menu.jpg) | ![Episode list with room previews and locked episodes](docs/screenshots/mobile-episodes.jpg) |

Turn your phone sideways to play. Slide your left thumb between **Left** and **Right** to walk. Press the red up arrow on the right to jump. Slide that thumb onto the weapon to attack in the air. Slide from the weapon back to Jump to leap as soon as the strike finishes.

| Walking | On stairs |
| --- | --- |
| ![Left and Right on the left, Jump and Attack on the right](docs/screenshots/mobile.jpg) | ![Climb up and down above and below the walking arrows](docs/screenshots/mobile-stairs.jpg) |

The walking arrows stay in place. On stairs, hold the ladder button above them to climb or the one below to descend. Each appears only when you can move that way. Jump dims while climbing. Tap **Enter** above the weapon when a shop or portal opens.

The attack button shows your equipped weapon. Once you have a second weapon, tap the switcher beside Pause to choose one. You can also drag left from the switcher and release over a weapon, or hold the switcher to pin the belt. Tap the switcher again to collapse it.

Tap **Pause** to resume, open the map, save, load, change options or exit. The map fits the rooms you’ve explored and marks your room with a red X. **Back to game** closes the map. Tap **Continue** to put away a note.

| Pause | Map with portal markers |
| --- | --- |
| ![Pause actions on the original parchment](docs/screenshots/mobile-pause.jpg) | ![Explored rooms and portal markers](docs/screenshots/mobile-map.jpg) |

Choose **Save game** and tap an empty slot. Tap **Replace** to overwrite an existing save, or **Cancel** to keep it. Both **Load game** screens show the episode, dwarf, room and score for each save.

| Save from Pause | Load from the main menu |
| --- | --- |
| ![Five save slots on the full-screen parchment](docs/screenshots/mobile-save.jpg) | ![Saved dwarves, rooms and scores](docs/screenshots/mobile-load.jpg) |

Open **Options** from the main menu or Pause. Drag the volume sliders, choose a detail level or toggle child mode and gamepad support. **Touch controls** explains the gestures. Tap **Done** to save and return.

In the shop, tap an item to see its price, then **Buy** or **Cancel**. Tap the dwarf or **Switch dwarf** to change heroes. On the slot machine, tap an amount to add it to the bet, then **Spin** or **Clear bet**. **Back to shop** returns to the merchant.

| Note | Shop |
| --- | --- |
| ![A note with a Continue button](docs/screenshots/mobile-note.jpg) | ![Merchant’s shelves with prices and direct touch controls](docs/screenshots/mobile-shop.jpg) |

| Options | Slot machine |
| --- | --- |
| ![Volume sliders, graphics detail and game settings](docs/screenshots/mobile-options.jpg) | ![Bet amounts and Spin under the reels](docs/screenshots/mobile-slots.jpg) |

Choose **Pause → Layout → Classic** to keep the whole room visible with controls outside it. To switch back, tap **Layout → Full Screen** on the main menu or while paused. In portrait you can turn the phone or play Classic upright.

If you earn a high score, enter a leaderboard name and tap **Save score** or the keyboard’s **Done** key. Tap the name field to reopen the keyboard. A blank name saves as **Player**.

Open **Layout** to hide or show the browser bars separately. On phones without browser fullscreen, **How to hide browser bars** explains how to add the game to your Home Screen.

[Keyboard layout](docs/screenshots/desktop.jpg) · [Classic touch layout](docs/screenshots/touch.jpg) · [Touch preview](https://bravedwarves.com/?touch=1)

![Deluxe main menu, options, map and episode completion screens](docs/screenshots/deluxe.jpg)

[More Deluxe screens: hero and episode select, Help, Credits, Top scores, pause menu and ending](docs/screenshots/deluxe-screens.jpg)

<p align="center">
  <a href="https://bravedwarves.com/support/"><img src="https://bravedwarves.com/support/tavern-preview/01.png" width="640" alt="Fafnir and Thorvald by the tavern fire"></a>
  <br>
  <strong><a href="https://bravedwarves.com/support/">🍻 Buy the dwarves a beer</a></strong>
  <br>
  Visit the official tavern to raise a free toast or support the game.
</p>

## Cheat codes

Type these codes while playing. Any run that uses a cheat is left out of the top scores.

| Code | Effect |
| --- | --- |
| `giveallkeys` | Gives all keys for the current episode |
| `givemoney` | Adds 10,000 points |
| `givemap` | Gives the Map |
| `givecompas` | Gives the Compass |
| `theend` | Completes the current episode |

## Work on the game

Use the same asset pack for development. Run the Vite service and open [localhost:5182](http://127.0.0.1:5182/).

```sh
docker compose up -d --build --wait dev
```

Save CSS to see changes during play. Saving TypeScript or HTML reloads the page and restarts the episode. See the [development guide](docs/DEVELOPMENT.md) for tests and the [code map](docs/ARCHITECTURE.md) for game systems.

**Port status** · All episodes load in the browser. Five save slots, settings, top scores and completed-episode progress persist in the browser. Episode 1 is always available and each completed episode unlocks the next, so menu progression cannot soft-lock; corrupt stored progress falls back to a fresh start. Completing an episode shows the original completion summary and carries that hero's belt and owned permanent items into the next episode; score, lives, HP and map progress start fresh. Finishing episode 26 plays the ending, then returns through top scores to the main menu. Full playthroughs, physical devices, gamepads and exact behaviour against the original executable still need verification. The current room and its four neighbours simulate creatures and item motion in the background. Hidden gems inside mine and snow blocks pop out when revealed by crescent or exploding projectiles.

Found a difference? [Report a bug](https://github.com/theagon/bd2-web/issues/new/choose) with your dwarf, episode, room number and steps to reproduce it. Share memories, questions and ideas in [Discussions](https://github.com/theagon/bd2-web/discussions). Pull requests are closed for now. You can still fork the project and [test changes locally](CONTRIBUTING.md).

## Hosting and licensing

The web port code, conversion tools, tests and documentation text are available under the [MIT License](LICENSE). See [third-party notices](THIRD_PARTY_NOTICES.md) for bundled libraries. The bundled Aileron UI font is dedicated to the public domain under [CC0 1.0 Universal](https://creativecommons.org/publicdomain/zero/1.0/).

The original game art, maps, music, sound effects, font and imagery in the screenshots and banner are excluded from the MIT grant. See [asset permissions](ASSETS-LICENSE.md). You may [host the game for free](docs/SELF_HOSTING.md) with visible credit to **GameOver-Games, Ltd.** and a working **[bravedwarves.com](https://bravedwarves.com/)** link.

Original game © 2002–2004 GameOver-Games, Ltd.
