# Brave Dwarves: Creeping Shadows — web port (work in progress)

Browser port of **Brave Dwarves: Creeping Shadows** (GameOver-Games / Nival Interactive, 2006),
built from the game's own data files. It is served at `/creeping/` beside the other Brave
Dwarves games.

## Status

The whole campaign (levels 1-9) plus the town hub (level 0) is now converted and playable:

- All 10 levels are converted with the original 3D geometry, textures, props, items, chests,
  levers, save gates, regions, barriers, patrol paths and collision triangles.
- 29 original skinned characters are converted (heroes, tritons, spiders, pigmies, knights,
  shadows, spectres, ifrits, the Triton King and others) with BAF/GLB animations.
- Every level has original music (`level1`..`level9`, `action`, `action_boss`, `main_theme`),
  its own minimap from the original map texture and original Russian quest texts.
- Level 1 is scripted in detail (tutorial, Sly, axe/staff, spiders, swamp chest, Spider Queen).
- Levels 2-9 use the original mission targets from `common/missions.xml` and their Russian short
  and full descriptions as a sequential objective chain, with the HUD marker and minimap guiding
  the player. Finishing a level unlocks the next one via "Следующий уровень".
- The main menu and pause menu let the player jump directly to any level 0-9.
- Still approximate for a 100% match: Lua puzzle mechanics (crates, platform switches, kites,
  stealth buttons, web burning, mirror puzzles, Vahur boss fight), cutscene movies, shop,
  options/help/credits screens and the three minigames (levels 87, 95, 99).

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
npm run export
for l in level00 level01 level02 level03 level04 level05 level06 level07 level08 level09; do node tools/convert-level.mjs .local-dist/export $l public/game; done
node tools/convert-skins.mjs .local-dist/export public/game gnome_warrior,gnome_mage,spider,spider_boss,triton_warrior,triton_shaman,sly,knight,shadow,father,triton_king,fire_ifrit_mage,pigmy_warrior,pigmy_shooter,pigmy_commander,cobble_drop,ice_specter,slug,shaggy_beast,ghost
node tools/convert-ui.mjs .local-dist/export public/game
node tools/convert-text.mjs .local-dist/export public/game
```

`npm run export` unpacks all six archives into `.local-dist/export/`; the converters write
`public/game/level01.gzdata` + PNG textures, `skins/` (GLB + BAF `anim.gzdata`), `ui/` PNGs,
`audio/*.ogg` and `text_ru.json`. `assimp` and `ffmpeg` are needed for skins and audio.
To continue on another computer, copy `creeping-web-original/` beside the cloned repository.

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

## Port tools

- `tools/convert-level.mjs` - level geometry, textures, props, regions, barriers, collision.
- `tools/convert-skins.mjs` - `.x`/`.baf` skin models and animations to GLB/BAF.
- `tools/convert-ui.mjs` - UI art and music/SFX conversion.
- `tools/convert-text.mjs` - Russian interface, quest and Sly dialogue texts.

## Next steps

1. Port the scenario Lua mechanics and cutscenes (movie player, crate pushing, platform
   switches, Fafnir's button, web burning, Vahur rescue, boss sequence).
2. Add the remaining levels 2-9 with the same conversion pipeline and scenario scripts.
3. Rebuild the original main menu, options, help, credits, shop and save/load dialogs from the
   original UI layouts and textures.
