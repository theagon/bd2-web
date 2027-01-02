# Developing Brave Dwarves 2

[Overview](../README.md) · [Code map](ARCHITECTURE.md) · [Game data](ASSETS.md) · [Hosting](SELF_HOSTING.md)

## Start Vite

Use Docker Compose with Linux containers. From a clone, put the [asset pack](ASSETS.md) in `assets/`. The complete ZIP already includes it. Run from the project root.

```sh
docker compose up -d --build --wait dev
docker compose logs -f dev
```

Open [the New Game menu](http://127.0.0.1:5182/), [the starting room](http://127.0.0.1:5182/?episode=1) or [episode 2 as Thorvald](http://127.0.0.1:5182/?episode=2&hero=2). Press Ctrl+C to leave the logs. The container keeps running. Compose activates the dev profile when you name the service explicitly.

| Change | What to expect |
| --- | --- |
| Save `web/guide.css` or `web/touch.css` | Vite updates the styles. The current game continues. |
| Edit game logic or HTML | The page reloads. The episode and hero in the URL are preserved. In-memory progress resets. |
| Change dependencies, Dockerfile, or pack | Repeat the build command above. |
| Port 5182 in use | Set `BD2_DEV_PORT` in the root `.env` and repeat the command. |

Docker mounts only `web/` as read-only source. Vite polls for changes across Docker Desktop file sharing. The image contains dependencies and the unpacked resources. You can run the Nginx game on port 8082 at the same time. Stop only Vite with `docker compose stop dev`.

For touch input, open [the phone layout](http://127.0.0.1:5182/?touch=1) and set a landscape viewport of 844 × 390. Keep Vite on loopback. Use the [Nginx build](SELF_HOSTING.md) to test on another device.

## Check a change

Vite transpiles TypeScript during development. Run the compiler and test the built game before sharing a build.

```sh
docker compose exec dev npx tsc --noEmit
docker compose run --rm --build tests
```

The test service starts the Nginx build and runs Playwright in Chromium. To run just the lift regression, use `docker compose run --rm --build tests npm test -- tests/lift.spec.ts`. If port 8082 is busy, set `BD2_PORT` to an unused port. Stopping the test runner leaves the game available.

To run the phone checks tagged `@webkit`, leave the built game running and run `npm ci`, `npx playwright install webkit` and `npm run test:webkit` on the host. Set `GAME_URL` if the game is served somewhere other than `http://127.0.0.1:8082/`. The default Chromium suite still runs these checks.

## Testing a local change

1. Start a branch from the latest GitHub main. Keep the change focused on one behaviour.
2. Reproduce the issue. Write down the episode, room, dwarf and input sequence. Include the browser and viewport for display issues.
3. Add a regression test in [tests](../tests/). For example, [lift.spec.ts](../tests/lift.spec.ts) checks that the player reaches the room above and remains there.
4. Explain any difference from the original Deluxe release and the result of your checks. Include before and after screenshots for visible changes.

Keep original data, the game pack, local configuration and test output outside the commit. The project aims to preserve the original gameplay. Discuss changes to difficulty or new mechanics separately.
