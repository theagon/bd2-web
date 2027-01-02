#!/usr/bin/env node
// Converts Creeping Shadows UI art and audio into compact browser assets:
//   node tools/convert-ui.mjs <export-dir> <out-dir>
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { decodeDDS, decodeTGA, encodePNG } from './convert.mjs';

const [exportDir, outDir] = process.argv.slice(2);
if (!exportDir || !outDir) {
  console.error('usage: node tools/convert-ui.mjs <export-dir> <out-dir>');
  process.exit(1);
}

const uiOut = path.join(outDir, 'ui');
const audioOut = path.join(outDir, 'audio');
fs.mkdirSync(uiOut, { recursive: true });
fs.mkdirSync(audioOut, { recursive: true });

function decodeImage(file) {
  const buf = fs.readFileSync(file);
  const ext = path.extname(file).toLowerCase();
  if (ext === '.dds') return decodeDDS(buf);
  if (ext === '.tga') return decodeTGA(buf);
  throw new Error('unsupported image ' + file);
}

function convertImage(src, name) {
  const file = path.join(exportDir, 'texture/common/textures', src);
  const img = decodeImage(file);
  fs.writeFileSync(path.join(uiOut, name + '.png'), encodePNG(img.width, img.height, img.rgba));
  console.log('ui', name, img.width + 'x' + img.height);
}

const images = [
  ['ui/menu/main_bg.tga', 'main_bg'],
  ['ui/menu/menu_bg.tga', 'menu_bg'],
  ['ui/menu/button.tga', 'button'],
  ['ui/menu/button2.tga', 'button2'],
  ['ui/menu/menu_btn_p.tga', 'button_hover'],
  ['ui/menu/tablet.tga', 'tablet'],
  ['logo/gamelogo.tga', 'logo'],
  ['ui/char_images/thorvald.dds', 'thorvald'],
  ['ui/char_images/fafnir.dds', 'fafnir'],
  ['ui/char_images/sly.dds', 'sly'],
  ['ui/char_images/triton.dds', 'triton'],
  ['ui/char_images/shaman.dds', 'shaman'],
  ['ui/char_images/spider.dds', 'spider'],
  ['ui/char_images/king_triton.dds', 'king_triton'],
  ['maps/level1_map.tga', 'map_level1'],
  ['maps/level2_map.tga', 'map_level2'],
  ['maps/level3_map.tga', 'map_level3'],
  ['maps/map_4level.tga', 'map_level4'],
  ['maps/map_5level01.tga', 'map_level5'],
  ['maps/map_6level.tga', 'map_level6'],
  ['maps/map_7level.tga', 'map_level7'],
  ['maps/map_8level.tga', 'map_level8'],
  ['maps/map_9level01.tga', 'map_level9'],
  ['ui/boss_hp.tga', 'boss_hp'],
];
for (const [src, name] of images) {
  try { convertImage(src, name); } catch (e) { console.warn('skip', src, String(e.message || e)); }
}

function convertAudio(src, name, opts) {
  const file = path.join(exportDir, 'sound/common', src);
  if (!fs.existsSync(file)) { console.warn('missing audio', src); return; }
  const out = path.join(audioOut, name + '.ogg');
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', file, ...opts, out]);
  console.log('audio', name, (fs.statSync(out).size / 1024).toFixed(0) + 'KB');
}

const music = ['level1', 'level2', 'level3', 'level4', 'level5', 'level6', 'level7', 'level8', 'level9', 'action', 'action_boss', 'main_theme'];
for (const m of music) convertAudio(`music/${m}.wav`, m, ['-ac', '2', '-ar', '44100', '-c:a', 'libvorbis', '-q:a', m.startsWith('level') ? '1' : '2']);

const sfx = [
  ['sound/items/coin1.wav', 'coin1'], ['sound/items/coin2.wav', 'coin2'], ['sound/items/coin3.wav', 'coin3'],
  ['sound/items/crystal1.wav', 'crystal1'], ['sound/items/crystal2.wav', 'crystal2'], ['sound/items/crystal3.wav', 'crystal3'],
  ['sound/items/health.wav', 'health'], ['sound/items/music_key.wav', 'key'], ['sound/items/cristals_all.wav', 'crystal_all'],
  ['sound/weapons/weapons/axe/axe_swish.wav', 'axe_swish'], ['sound/weapons/weapons/axe/axe_hit.wav', 'axe_hit'], ['sound/weapons/weapons/axe/axe_hitchar.wav', 'axe_hitchar'],
  ['sound/weapons/weapons/staff/staff_shoot.wav', 'staff_shoot'], ['sound/weapons/weapons/staff/staff_sphere.wav', 'staff_sphere'], ['sound/weapons/weapons/staff/magic_effect.wav', 'magic_effect'],
  ['sound/heroes/magus/staff_shot_flying.wav', 'staff_flying'], ['sound/heroes/magus/staff_shot_explosion.wav', 'staff_explosion'],
  ['sound/heroes/warrior/swish_left.wav', 'swish_left'], ['sound/heroes/warrior/swish_right.wav', 'swish_right'], ['sound/heroes/warrior/stap_body.wav', 'stab_body'], ['sound/heroes/warrior/stap_body_block.wav', 'stab_block'],
  ['sound/enemyes/spider/attack.wav', 'spider_attack'], ['sound/enemyes/spider/damage.wav', 'spider_damage'], ['sound/enemyes/spider/death.wav', 'spider_death'],
  ['sound/enemyes/triton/club_swish1.wav', 'club_swish'], ['sound/enemyes/triton/club_hit1.wav', 'club_hit'], ['sound/enemyes/triton/damage3.wav', 'triton_damage'], ['sound/enemyes/triton/death.wav', 'triton_death'], ['sound/enemyes/triton/growling.wav', 'triton_growl'],
  ['sound/enemyes/triton_shaman/fireball_shoot.wav', 'fireball_shoot'], ['sound/enemyes/triton_shaman/fireball_explosion.wav', 'fireball_explosion'], ['sound/enemyes/triton_shaman/growling2.wav', 'shaman_growl'],
  ['sound/sounds_of_objects_in_use/lever_switching.wav', 'lever'],
  ['sound/footsteps/gravel_step1.wav', 'step1'], ['sound/footsteps/gravel_step2.wav', 'step2'], ['sound/footsteps/gravel_step3.wav', 'step3'],
  ['sound/ambient/bird1.wav', 'bird1'], ['sound/ambient/bird5.wav', 'bird5'], ['sound/ambient/brook.wav', 'brook'],
];
for (const [src, name] of sfx) convertAudio(src, name, ['-ac', '1', '-ar', '32000', '-c:a', 'libvorbis', '-q:a', '1']);
