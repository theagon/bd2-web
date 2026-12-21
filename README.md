<p align="center">
  <a href="https://bravedwarves.com/"><img src="docs/screenshots/banner.jpg" width="100%" alt="Brave Dwarves 2 Deluxe — Web Edition"></a>
</p>

<p align="center">
  <strong><a href="https://bravedwarves.com/">▶ Play in your browser</a></strong> ·
  <a href="#run-locally">Run locally</a> ·
  <a href="docs/DEVELOPMENT.md">Develop</a> ·
  <a href="README.ru.md">Русский</a>
</p>

# Brave Dwarves 2 Deluxe

Pick **Fafnir** or **Thorvald**, hunt for keys and gems, and spend your treasure at the shop. The first adventure begins outside a little house under a very big moon.

More than twenty years after GameOver-Games released Brave Dwarves 2, its original creator is bringing the English Deluxe 1.32 edition back to the browser. The port uses the original artwork, maps, sounds and music, with the gameplay rebuilt in TypeScript and Phaser 3.

**26 episodes** · **2,738 rooms** · **20 music tracks** · **800 × 600** · **Keyboard and touch**

| Thorvald · Forest2 | Fafnir · Mines2 |
| :---: | :---: |
| ![Thorvald in the moonlit forest](docs/screenshots/forest.jpg) | ![Fafnir in the gem mines](docs/screenshots/mines.jpg) |
| **Forest · Boss fight** | **Shop · Choose a weapon or switch heroes** |
| ![Fafnir fighting the forest boss](docs/screenshots/boss.jpg) | ![Six items for sale in the shop](docs/screenshots/shop.jpg) |

## Run locally

Install Docker with Compose v2 or newer and use Linux containers. The first build needs internet access for base images and dependencies.

- **Complete ZIP** — extract it and open the directory containing `compose.yaml`. The assets are included.
- **Git clone or GitHub source ZIP** — copy the matching `bd2-assets-v1.tar.gz` into `assets/` next to [SHA256SUMS](assets/SHA256SUMS). Leave it compressed. The pack is currently available locally from the maintainer only.

On Windows, double-click **start.bat**. On any platform, run

```sh
docker compose up -d --build --wait game
```

Open [localhost:8082](http://127.0.0.1:8082/). To stop, run `docker compose down` or use **stop.bat**. To change the port, copy [.env.example](.env.example) to `.env` and set `BD2_PORT`.

## How to play

| Action | Key |
| --- | --- |
| Walk · climb | ← → · ↑ ↓ |
| Jump · attack | Space · Left Ctrl |
| Previous · next weapon | Z · X |
| Use a door, portal or shop | ↓ |
| Pause or resume · leave the shop | Esc |
| Select episode · select dwarf in the menu | ← → · ↑ ↓ |
| Start a new game · confirm a purchase | Enter |
| Toggle fullscreen | F |

On a phone, turn the screen sideways. Slide a thumb across the directional pad and use the other thumb to jump or attack. [Keyboard layout](docs/screenshots/desktop.jpg) · [Touch preview](https://bravedwarves.com/?touch=1)

![Touch controls on either side of the game in landscape mode](docs/screenshots/touch.jpg)

## Work on the game

Use the same asset pack for development. Run the Vite service and open [localhost:5182](http://127.0.0.1:5182/).

```sh
docker compose up -d --build --wait dev
```

Save CSS to see changes during play. Saving TypeScript or HTML reloads the page and restarts the episode. See the [development guide](docs/DEVELOPMENT.md) for tests and the [code map](docs/ARCHITECTURE.md) for game systems.

**Port status** · All episodes load in the browser. Full playthroughs and exact behaviour against the original executable still need verification. Saves, equipment carryover between episodes, background rooms and the shop slot machine remain unfinished.

Found a difference? Include the dwarf, episode, room number shown outside the frame, browser, steps to reproduce and what you expected. For a gameplay change, add a focused regression test and describe the original behaviour in the pull request.

## Host your own copy

You can host the game for free. Keep the **GameOver-Games, Ltd.** credit visible and link to **[bravedwarves.com](https://bravedwarves.com/)**. See [hosting instructions](docs/SELF_HOSTING.md) and [asset permissions](ASSETS-LICENSE.md). The asset permissions cover the game resources only.

Original game © 2002–2004 GameOver-Games, Ltd.
