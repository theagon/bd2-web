# Brave Dwarves: Creeping Shadows — web port (work in progress)

This folder is the start of an in-repo browser port for **Brave Dwarves: Creeping Shadows**
(GameOver-Games / Nival Interactive, 2006). It is not playable yet: the game is a compiled
32-bit Direct3D 9 title, so the web edition has to be rebuilt from its data files, and only
the first steps exist so far.

## What is here

- `tools/rf.mjs` — reader for the game's `*.dat` resource archives
  ("GameOverGames' Resource File"). All six archives parse completely:
  `scenario.dat` (20,666 records: 20,300 XML + 366 Lua), `texture.dat` (1,471: DDS/TGA),
  `geometry.dat` (1,508: 1,492 `.cls` collision meshes + 16 `models.joint`),
  `main.dat` (2,092: `.x`/`.baf` models and animations, `.sef`/`.fx` effects, `.mot` motion paths,
  `.movie` scenes, fonts, textures), `sound.dat` (750 WAV) and `speech.dat` (115 WAV).
- `tools/export.mjs` — unpacks the archives into a plain folder for inspection and conversion:
  `node tools/export.mjs <installed-app-dir> <out-dir> [archive.dat ...]`

The original disc data is not stored in this repository.

## Game data notes (for the next steps)

- `scenario.dat` holds the whole data-driven game: zone scene graphs (`levelXX/zone01/zone01.xml`,
  object hierarchy with 3x3 transform + translation per object), per-object properties
  (`levelXX/properties/*.xml`: geometry, collision, item, Barrier, seffect, Path, ...), Lua
  scripts (`levelXX/scripts/*.lua`, `common/scenario/*.lua`) and UI dialogs
  (`common/ui/**/*.xml`, a `*Dialog { ... }` text format with `*INCLUDE` sprites and text ids).
  Levels: 00 (menu/town) and 01–10 plus extra 87/95/99.
- `geometry.dat`: `levelXX/meshes/<object name>.cls` are collision triangle sets
  (u32 0, u32 count, `count` triangles of three `(x, y, z, 1)` vertices). `models.joint` files
  hold vertex arrays (positions, normals, extra 16-byte attributes) for the visible level geometry
  and still need index/material decoding.
- `main.dat`: `common/skin/*.xml` map characters/objects to DirectX `.x` models, `.baf`
  animations and `texture0..3` names. The `.x` files are binary DirectX models with the
  `bzip` compression flag (not plain bzip2). `common/shaders` has the `.fx` shaders.
- `texture.dat`: `common/textures/**` DDS (DXT) and TGA, including `ui/` menu art,
  `particles/`, characters, levels and `maps/`.
- Lua gameplay code expects the original engine API (`dlg_load`, `gm_run`, `object_get_pos`,
  `scene_*`, ...), which the browser engine would have to provide.

## Plan

1. Decode `models.joint` (indices, materials, texture binding) and convert level scenes to glTF or
   a compact JSON mesh format; decode textures to PNG/WebP.
2. Bring up a Three.js scene that renders a real level (`level00` town) with its textures.
3. Move characters/items from `.x`/`.baf`, add movement, collision from `.cls` and a Lua layer for
   the existing scenario scripts; then menus and dialogs from `common/ui`.
4. Add `Dockerfile`, `nginx.conf` (serving under `/creeping/`), tests, and wire the `creeping`
   service into the root `compose.yaml` once a playable build exists.
