# Contributing to Brave Dwarves 2

The reference for gameplay is the English Deluxe 1.32 release. We welcome bug fixes, browser compatibility improvements, tests, documentation and accessibility work. Please discuss new mechanics and difficulty changes in an issue before coding.

## Report a problem

Use the [bug report form](https://github.com/theagon/bd2-web/issues/new?template=bug_report.yml). Include your dwarf, episode, room, browser, device and exact steps. Leave fullscreen to see the room number. A short recording or a comparison with the original game helps.

## Submit a change

1. Start a branch from the latest main. Keep each pull request focused on one change.
2. Follow the [development guide](docs/DEVELOPMENT.md). Write documentation, comments and user-facing text in English.
3. Add a regression test when fixing gameplay. Use [core tests](tests/core.spec.ts) for rules that can run with a small synthetic level.
4. Describe what you tested. Include before and after screenshots for visible changes. Keep local settings, original game files, game archives and test artifacts out of Git.
5. Check both jobs in the pull request. Open the Actions run for logs and failure reports.

## Run checks without the game pack

```sh
docker build --target checks -t bd2-web:checks .
docker run --rm --network none bd2-web:checks
```

The build compiles TypeScript and creates a production client. The tests exercise movement, collisions, blocks, inventory, knight jumps and playtime without game files.

## Run the full suite

With the local pack, run `docker compose run --rm --build tests`. The [CI workflow](.github/workflows/ci.yml) runs the full suite separately on pull requests targeting main and pushes to main. It verifies all published game files against SHA-256, including cache hits. Only missing or corrupt files are fetched from the official site. Tests run against Nginx on the runner. No deployment credentials are required.

To reproduce that setup from the project root without a pack, use Python 3.11+ and Docker. The initial fetch uses about 120 MiB. Keep the local cache for later runs.

```sh
python tools/ci_assets.py
docker compose -p bd2-ci -f compose.yaml -f compose.ci.yaml run --build --rm tests
docker compose -p bd2-ci -f compose.yaml -f compose.ci.yaml down
```

Stop any game occupying port 8082 first or set a different `BD2_PORT`. Failed browser checks upload a Playwright report, available screenshots and Nginx logs for seven days.

## Licensing

By contributing code or documentation text, you agree to license your contributions under the [MIT License](LICENSE). Submit only material you have permission to share. Original game content is governed by the [asset terms](ASSETS-LICENSE.md).
