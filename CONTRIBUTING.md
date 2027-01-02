# Contributing to Brave Dwarves 2

The reference for gameplay is the original English Deluxe release. Pull requests are closed for now. We welcome bug reports, browser compatibility findings and accessibility feedback. Use [Discussions](https://github.com/theagon/bd2-web/discussions) for questions and ideas.

## Report a problem

Use the [bug report form](https://github.com/theagon/bd2-web/issues/new?template=bug_report.yml). Include your dwarf, episode, room, browser, device and exact steps. Leave fullscreen to see the room number. A short recording or a comparison with the original game helps.

## Try a fix in your fork

Follow the [development guide](docs/DEVELOPMENT.md). Add a regression test for gameplay fixes. Use [core tests](tests/core.spec.ts) for rules that can run with a small synthetic level. Keep local settings, original game files, game archives and test artifacts out of Git.

## Run checks without the game pack

```sh
docker build --target checks -t bd2-web:checks .
docker run --rm --network none bd2-web:checks
```

The build compiles TypeScript and creates a production client. The tests exercise movement, collisions, blocks, inventory, knight jumps and playtime without game files.

## Run the full suite

With the local pack, run `docker compose run --rm --build tests`. The [CI workflow](.github/workflows/ci.yml) runs on pushes to main and manual dispatch. It downloads the pinned archive from GitHub Releases and caches it. Each run verifies the archive and all game files against SHA-256. Tests run against Nginx on the runner. No deployment credentials are required.

To reproduce that setup from the project root without a pack, use Python 3.11+, curl and Docker. The initial fetch uses about 100 MiB. Keep the local cache for later runs.

```sh
python tools/ci_assets.py
docker compose -p bd2-ci -f compose.yaml -f compose.ci.yaml run --build --rm tests
docker compose -p bd2-ci -f compose.yaml -f compose.ci.yaml down
```

Stop any game occupying port 8082 first or set a different `BD2_PORT`. Failed browser checks upload a Playwright report, available screenshots and Nginx logs for seven days.

## Licensing

By contributing code or documentation text, you agree to license your contributions under the [MIT License](LICENSE). Submit only material you have permission to share. Original game content is governed by the [asset terms](ASSETS-LICENSE.md).
