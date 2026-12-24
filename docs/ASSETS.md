# Game data

[Overview](../README.md) · [Development](DEVELOPMENT.md) · [Asset permissions](../ASSETS-LICENSE.md)

## Play or develop

The [complete ZIP](https://github.com/theagon/bd2-web/releases/latest/download/bd2-web.zip) includes the pack. With Git or a standard GitHub source ZIP, download the [matching pack](https://github.com/theagon/bd2-web/releases/download/web-v0.2.0/bd2-assets-v2.tar.gz) or [run without an archive](#run-without-an-archive). Place both files in the same folder when using a pack.

```text
assets/
  SHA256SUMS
  bd2-assets-v2.tar.gz
```

The [checksum file](../assets/SHA256SUMS) in Git defines the exact archive for this revision. Both Docker builds verify it before extraction. A failed check means you need a matching copy. Leave the checksum file unchanged.

The pack includes the 26 episode maps, the world manifest, sprites, interface images, font, sounds and 20 music tracks. The same assets feed both Vite and Nginx. Each browser downloads what it needs as the game runs.

## Run without an archive

With Docker Compose and Python 3.11 or newer, run the following from the repository root.

```sh
python tools/ci_assets.py
docker compose -f compose.yaml -f compose.ci.yaml up -d --build --wait game
```

Open [localhost:8082](http://127.0.0.1:8082/). The first command verifies each file against the SHA-256 manifest and downloads missing files from the official site. The second mounts the verified cache read-only into the game container. Keep the cache in place while playing. This mode supports the Nginx game and tests. The Vite development service needs the pack.

## Maintainer workflow

Only maintainers with the original 1.32 data and private conversion modules can regenerate the archive. Keep `bd2-web-original/Data/` and `bd2-web-original/tools/bd2/` out of Git. The normal Docker build excludes them.

- [export.py](../tools/export.py) converts maps, animation data, images and sounds. It writes resource sizes and content hashes into the manifest.
- [music.py](../tools/music.py) renders 18 MO3 and two IT modules to stereo Ogg Vorbis using libopenmpt.
- [pack.py](../tools/pack.py) checks the resource manifest and the episode and music counts, then packages the web data with the asset permissions.

Choose a new pack version before regenerating it and update the documentation accordingly. Build into a separate directory for inspection.

```sh
docker build -f tools/assets.Dockerfile --output type=local,dest=.local-dist/new-pack .
```

Inspect the archive and copy it and SHA256SUMS into `assets/`, then run the test suite. Commit the checksum with the code. Keep conversion layers and caches private. The optional `BD2_ASSET_BASE_URL` supplies an HTTPS directory for a missing archive. It is unset by default.

The packer also writes `ci.sha256`, the per-file manifest used by [GitHub Actions](../.github/workflows/ci.yml). Update [the CI manifest](../assets/ci.sha256) only when the corresponding files are available at the official site. Keep this manifest separate from the archive checksum. A new manifest starts a fresh cache. If a deployed file changes unexpectedly, investigate before updating its hash.

To build a complete ZIP from the current commit with Git and Python 3.11+, run `python tools/bundle.py`. The output is `.local-dist/bd2-web.zip`. Only files in HEAD and the verified pack are included.
