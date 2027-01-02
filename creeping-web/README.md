# Brave Dwarves: Creeping Shadows — web port (work in progress)

Browser port of **Brave Dwarves: Creeping Shadows** (GameOver-Games / Nival Interactive, 2006),
built from the game's own data files. It is served at `/creeping/` beside the other Brave
Dwarves games.

## Status

- The browser build renders the original **level 00 town** (the game's hub level): 21 meshes,
  31 placed instances, textured terrain, mountains, houses, trees, fences, the well and the mill,
  converted from `level00` of the retail game data.
- Not yet ported: playable heroes, monsters, physics/collision, Lua scenario logic, UI dialogs,
  other levels. The page is currently a free-camera viewer of the level.

## Run

With the site stack: `docker compose up -d --build --wait game` from the repository root, then
open `/creeping/`. Standalone development:

```sh
npm install
npm run dev        # http://localhost:5176/
npm run build      # tsc --noEmit && vite build
```

## Original game data

The retail game files are not in Git (~2.6 GB, and they belong to GameOver-Games, Ltd.). Keep the
extracted retail `PackedData` folder — the six `*.dat` archives plus `bin/` and `dbg/` — in a
sibling folder next to this repository (it is git-ignored, like `bd2-web-original/` for Brave
Dwarves 2):

```text
bd2-web/
  creeping-web/
  creeping-web-original/    main.dat scenario.dat texture.dat geometry.dat sound.dat speech.dat bin/ dbg/
```

The same files are attached to the draft GitHub release **creeping-original-v1** as
`creeping-web-original.zip` (1.54 GiB, SHA-256
`444f0f01c2b32fcefe2b01cb41914a833dffaa945de8812c5fe1cd1c1ca9a8bf`) — download it with a
logged-in GitHub account while the release is a draft, or publish the release first. They also sit
inside the original `BDCS_DVD` disc image (`DATA2.CAB`, extract with unshield).
With that folder in place, from `creeping-web/`:

```sh
npm run export     # node tools/export.mjs ../creeping-web-original .local-dist/export
npm run convert    # node tools/convert.mjs .local-dist/export level00 public/game
npm run convert -- .local-dist/export level01 public/game   # another level
```

`npm run export` unpacks all six archives into `.local-dist/export/`; `npm run convert` turns one
level into `public/game/<level>.json` + PNG textures. To continue on another computer, copy
`creeping-web-original/` beside the cloned repository.

## Tools

- `tools/rf.mjs` — reader for the game's `*.dat` resource archives ("GameOverGames' Resource File").
- `tools/export.mjs` — unpacks the archives into a plain folder:
  `node tools/export.mjs <installed-app-dir> <out-dir> [archive.dat ...]`
  (verified on the retail data: 6 archives, 26,000+ records).
- `tools/convert.mjs` — converts an exported level into `public/game/<level>.json` + PNG textures:
  `node tools/convert.mjs <export-dir> level00 public/game`

The converted `level00` output under `public/game/` is committed, so the viewer runs without the
retail files.

## Data formats (reverse engineered)

- **Resource archives** (`*.dat`): 32-byte magic `GameOverGames' Resource File`, u32 version,
  u16 record count, cp1251 title, then chained records: 30-byte header (record tag, name offset,
  next-record offset, content size), NUL-terminated backslash path, raw content.
  `scenario.dat` (20,666 XML/Lua), `texture.dat` (1,471 DDS/TGA), `geometry.dat` (1,492 `.cls`
  collision triangle sets + 16 `models.joint`), `main.dat` (2,092: `.x`/`.baf` models/animation,
  `.sef` effects, `.mot` paths, `.movie` scenes, fonts, textures), `sound.dat` (750 WAV),
  `speech.dat` (115 WAV).
- **Scene** (`scenario/<level>/zone01/zone01.xml`): nested `<object name>` with
  `<transform>` = row-major 3x3 rotation + translation; world = parent * local. Object names map
  to mesh records case-insensitively (trailing `(n)` duplicates share a mesh).
- **Level geometry** (`geometry/<level>/meshes/models.joint`): u32 mesh count, then per vertex
  buffer: id, vertex count, arrays `[u32 bytes][u32 stride][u32 semantic]` + data —
  `1` position (s12), `16` normal (s12), `32` packed colour, `256` UV (s16: u,v,u,v),
  `1024` room mesh (s32: 6 floats + u,v at +24,+28). After the buffers: u32 object count, then per
  object: name, mesh id, 6-float local bbox, vertex count, base vertex offset in the buffer
  (+ base*12 twice, flags, index offset), u16 index count, triangle indices relative to base,
  a numeric block, and material/texture names (e.g. `default`, `Kora2`, `Derevya_LM2`,
  `tree_crown2`). Texture names resolve to `common/textures/level1/<name>.dds`.
- **Textures**: DDS (DXT1/3/5, uncompressed) and TGA, decoded to PNG by `convert.mjs`.
- **Characters/items** (`main.dat` `common/skin/*.xml`): map to DirectX `.x` models (binary with
  the `bzip` flag, not plain bzip2), `.baf` animations and `texture0..3` names — still to decode.

## Next steps

1. Check texture assignment per material group (the numeric block after the indices) so each
   object uses its right texture instead of one per object.
2. Decode `.x`/`.baf` for the heroes and monsters, add movement, camera and collision from `.cls`.
3. Bring in the Lua scenario scripts and UI dialogs; convert the remaining levels.
