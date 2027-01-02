# Game data

[Overview](../README.md) · [Development](DEVELOPMENT.md) · [Asset permissions](../ASSETS-LICENSE.md)

## Play or develop

The [complete ZIP](https://github.com/theagon/bd2-web/releases/latest/download/bd2-web.zip) includes the pack. With Git or a standard GitHub source ZIP, download the [matching pack](https://github.com/theagon/bd2-web/releases/download/web-v0.6.0/bd2-assets-v6.tar.gz) or [run without an archive](#run-without-an-archive). Place both files in the same folder when using a pack.

```text
assets/
  SHA256SUMS
  bd2-assets-v6.tar.gz
```

The [checksum file](../assets/SHA256SUMS) in Git defines the exact archive for this revision. Both Docker builds verify it before extraction. A failed check means you need a matching copy. Leave the checksum file unchanged.

The pack includes the 26 episode maps, the world manifest, sprites, interface images, original font, sounds and 20 music tracks. The CC0 UI font lives in `web/ui/fonts/`; converted help and menu images live in `web/ui/`. The same assets feed both Vite and Nginx. Each browser downloads what it needs as the game runs.

## Run without an archive

With Docker Compose, curl and Python 3.11 or newer, run the following from the repository root.

```sh
python tools/ci_assets.py
docker compose -f compose.yaml -f compose.ci.yaml up -d --build --wait game
```

Open [localhost:8082](http://127.0.0.1:8082/). The first command checks for a matching pack in `assets/` and `.local-dist/ci-packs/`. If necessary, it downloads the archive from the GitHub release pinned in [assets/RELEASE](../assets/RELEASE). It verifies the archive SHA-256 and every game file, including on cache hits. The second command mounts the verified files from `.local-dist/ci-game/` read-only into Nginx. Keep this directory in place while playing. Vite development still requires the pack in `assets/`.

## Maintainer workflow

Only maintainers with the original Deluxe 1.40 data and private conversion modules can regenerate the archive. Keep `bd2-web-original/Data/` and `bd2-web-original/tools/bd2/` out of Git. The normal Docker build excludes them.

- [export.py](../tools/export.py) converts maps, animation data, images and sounds. It writes resource sizes and content hashes into the manifest.
- [music.py](../tools/music.py) renders 18 MO3 and two IT modules to stereo Ogg Vorbis using libopenmpt.
- [pack.py](../tools/pack.py) checks the resource manifest and the episode and music counts, then packages the web data with the asset permissions.

Choose a new pack version before regenerating it and update the documentation accordingly. Build into a separate directory for inspection.

```sh
docker build -f tools/assets.Dockerfile --output type=local,dest=.local-dist/new-pack .
```

Inspect the archive and copy it and SHA256SUMS into `assets/`, then run the test suite. Commit the checksum with the code. Keep conversion layers and caches private. The optional `BD2_ASSET_BASE_URL` supplies an HTTPS directory for a missing archive. It is unset by default.

The packer also writes `ci.sha256`, the per-file manifest used by [GitHub Actions](../.github/workflows/ci.yml). Test a candidate locally with its pack in `assets/`. For a release, update `assets/RELEASE`, `assets/SHA256SUMS` and `assets/ci.sha256` together. The tag must point to a published GitHub release containing the exact archive before CI runs on a clean runner. A draft is private. Each change to these pins starts a fresh cache. CI never reads assets from the running game.

To build a complete ZIP from the current commit with Git and Python 3.11+, run `python tools/bundle.py`. The output is `.local-dist/bd2-web.zip`. Only files in HEAD and the verified pack are included.
