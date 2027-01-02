# Hosting the game

[Overview](../README.md) · [Game data](ASSETS.md) · [Asset permissions](../ASSETS-LICENSE.md)

You may host the game for free with visible credit to GameOver-Games, Ltd. and a working [bravedwarves.com](https://bravedwarves.com/) link. The game page already includes both.

## One machine

Use the complete ZIP or provide the matching archive in `assets/`. In the directory containing [compose.yaml](../compose.yaml), run

```sh
docker compose up -d --build --wait game
docker compose ps
```

Open [the game](http://127.0.0.1:8082/). If the build reports a missing archive or checksum mismatch, check [the asset guide](ASSETS.md). To stop only the game, use `docker compose stop game`.

## All Brave Dwarves games

The same `docker compose up -d --build --wait game` build serves Brave Dwarves 2 at `/`, Brave Dwarves 1 at `/bd1/` and Back for Treasures at `/treasures/`. The `bd1` service builds the `bd1-web/` project in this repository, and Nginx proxies both paths to it. The guide beside the game offers a **Switch game** dropdown for all three games. If the site uses an external reverse proxy, forward the whole host as before; no extra path rules are needed.

Brave Dwarves: Creeping Shadows is served at `/creeping/` by the `creeping` service, built from `creeping-web/` in this repository, and appears in the **Switch game** dropdown. The port is in progress: the page currently shows the original level 00 town rendered from the game's geometry and textures.

## Test on a phone over Wi-Fi

Create a local `compose.override.yaml` and replace the example address with the computer's LAN IPv4 address. This adds a second binding alongside localhost.

```yaml
services:
  game:
    ports:
      - "192.168.1.100:${BD2_PORT:-8082}:8080"
```

Run `docker compose up -d --wait game`. On the same network, open `http://192.168.1.100:8082/?touch=1` with the correct IP and port. Test in landscape and portrait. Remove the override and repeat the command to return to localhost only.

## Your own domain

Put an HTTPS reverse proxy in front of the game at the root of your domain. For a proxy on the same host, forward requests to `127.0.0.1:8082`. Keep query strings in the cache key. [Nginx](../nginx.conf) revalidates the manifest and episode JSON while versioned resources can be cached for a year.

The browser runs the game. Your server needs no user accounts or analytics service; the included tracker runs only on the official domain. The `scores` service keeps global Top 100 submissions and anonymous lifetime stats snapshots in the `scores-data` Docker volume (`scores.json` and `stats.json`), so back up that volume if you want to preserve them. Deploy the game and scores services and keep the Vite development server local.

## Moderate live scores

To enable moderation, add a private `SCORES_ADMIN_TOKEN` to your local `.env` file, for example `SCORES_ADMIN_TOKEN=replace-with-a-long-random-value`, and recreate the `scores` service. Keep the token out of Git. Without it, the admin command is disabled. Hidden live scores disappear from both Top 100 and New scores; restored scores return to both. The original 2008 entries cannot be changed by this command.

Accepted submissions keep the starting score, elapsed run time, a truncated HMAC of the client address and advisory flags (`near-episode-ceiling`, `fast-score-gain`, `high-start-score`, `repeated-client`) so suspicious runs can be reviewed. Flags never hide a score automatically. Use `list --flagged` or `list --hidden` to filter rows and `list --json` for full records with run metadata and moderation history. Hide and restore accept an optional reason, stored with the action timestamp.

```sh
docker compose up -d --force-recreate scores
docker compose exec scores node server/admin.mjs list
docker compose exec scores node server/admin.mjs list --flagged
docker compose exec scores node server/admin.mjs hide 3 "suspicious score"
docker compose exec scores node server/admin.mjs restore 3 "reviewed"
```

Use the id printed by `list`, not a Top 100 rank. Ids are 1-based positions in the stored live list, so keep hidden entries in place and do not reorder or compact `scores.json`. Hiding and restoring take effect immediately and survive restarts.

The support link opens the [official tavern](https://bravedwarves.com/support/) in a new tab. On touch screens, open the pause menu to find it. The game runs independently of the tavern. The ZIP and Docker game image contain no payment details or tavern videos.
