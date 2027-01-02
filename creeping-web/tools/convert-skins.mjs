#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawnSync } from 'node:child_process';
import { decodeDDS, decodeTGA, encodePNG } from './convert.mjs';

const decoder = new TextDecoder('windows-1251');

function findFile(root, rel) {
  const p = path.join(root, rel.replace(/\\/g, '/'));
  if (fs.existsSync(p)) return p;
  const base = path.basename(rel.replace(/\\/g, '/')).toLowerCase();
  let found = null;
  (function walk(dir) {
    if (found || !fs.existsSync(dir)) return;
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const q = path.join(dir, e.name);
      if (e.isDirectory()) walk(q);
      else if (e.name.toLowerCase() === base) { found = q; return; }
    }
  })(root);
  return found;
}

function inflateX(buf) {
  if (buf.toString('latin1', 0, 12) !== 'xof 0303bzip') {
    let text = buf.toString('latin1').replace(/\0/g, '');
    text = text.replace(/;\r?\n\s*0;\r?\n\s*;\r?\n\s*;\r?\n/g, ';\n    0;\n    ');
    return Buffer.from(text, 'latin1');
  }
  const total = buf.readUInt32LE(16) - 16;
  let pos = 20;
  let out = Buffer.alloc(0);
  while (pos < buf.length && out.length < total) {
    const usize = buf.readUInt16LE(pos);
    const clen = buf.readUInt16LE(pos + 2) - 2;
    pos += 6;
    const dict = out.subarray(Math.max(0, out.length - 32768));
    const chunk = zlib.inflateRawSync(buf.subarray(pos, pos + clen), { dictionary: dict });
    out = Buffer.concat([out, chunk]);
    pos += clen;
    if (chunk.length !== usize) throw new Error('chunk size mismatch');
  }
  if (out.length !== total) throw new Error('decompressed size mismatch ' + out.length + ' ' + total);
  return Buffer.concat([Buffer.from('xof 0303bin 0032'), out]);
}

function parseBaf(buf, wanted) {
  const boneCount = buf.readUInt32LE(0);
  const animCount = buf.readUInt32LE(4);
  let p = 8;
  const bones = [];
  for (let i = 0; i < boneCount; i++) {
    const len = buf.readUInt32LE(p); p += 4;
    bones.push(buf.toString('latin1', p, p + len)); p += len;
  }
  const anims = [];
  for (let a = 0; a < animCount; a++) {
    const len = buf.readUInt32LE(p); p += 4;
    const name = buf.toString('latin1', p, p + len); p += len;
    const duration = buf.readDoubleLE(p); p += 8;
    const tracks = [];
    for (let t = 0; t < boneCount; t++) {
      const keys = buf.readUInt32LE(p); p += 4;
      const start = p;
      p += keys * 40;
      tracks.push({ keys, start });
    }
    anims.push({ name, duration, tracks });
  }
  const keep = wanted && wanted.size ? anims.filter(a => wanted.has(a.name)) : anims;
  const out = [];
  const boneNames = bones.map(b => Buffer.from(b, 'latin1'));
  const parts = [];
  const header = Buffer.alloc(8);
  header.writeUInt32LE(boneNames.length, 0);
  header.writeUInt32LE(keep.length, 4);
  parts.push(header);
  for (const b of boneNames) {
    const l = Buffer.alloc(2); l.writeUInt16LE(b.length, 0); parts.push(l, b);
  }
  for (const a of keep) {
    const nb = Buffer.from(a.name, 'latin1');
    const h = Buffer.alloc(2 + nb.length + 8);
    h.writeUInt16LE(nb.length, 0);
    nb.copy(h, 2);
    h.writeDoubleLE(a.duration, 2 + nb.length);
    parts.push(h);
    const tc = Buffer.alloc(4); tc.writeUInt32LE(boneCount, 0); parts.push(tc);
    for (const tr of a.tracks) {
      const k = tr.keys;
      const kc = Buffer.alloc(4);
      if (k === 0) { kc.writeUInt32LE(0, 0); parts.push(kc); continue; }
      const stride = 40;
      const first = buf.subarray(tr.start, tr.start + stride);
      let constant = true;
      for (let i = 1; i < k && constant; i++) {
        for (let j = 0; j < 10; j++) {
          const a = first.readFloatLE(j * 4), b = buf.readFloatLE(tr.start + i * stride + j * 4);
          if (Math.abs(a - b) > 1e-4) { constant = false; break; }
        }
      }
      if (constant) {
        kc.writeUInt32LE(1, 0); parts.push(kc, Buffer.from(first));
      } else {
        kc.writeUInt32LE(k, 0); parts.push(kc, Buffer.from(buf.subarray(tr.start, tr.start + k * stride)));
      }
    }
  }
  return { buffer: Buffer.concat(parts), animations: keep.map(a => a.name), allAnimations: anims.map(a => a.name) };
}

function parseSkinXml(xml) {
  const get = (tag) => { const m = new RegExp('<' + tag + '>([^<]*)</' + tag + '>').exec(xml); return m ? m[1].trim() : null; };
  const textures = [];
  for (let i = 0; i < 4; i++) { const t = get('texture' + i); if (t && t !== 'default') textures.push(t); }
  const animations = {};
  const am = /<animations>([\s\S]*?)<\/animations>/.exec(xml);
  if (am) {
    for (const m of am[1].matchAll(/<([A-Za-z0-9_]+)>([^<]*)<\/\1>/g)) animations[m[1]] = Number(m[2]);
  }
  const events = [];
  const em = /<events>([\s\S]*?)<\/events>/.exec(xml);
  if (em) {
    for (const m of em[1].matchAll(/<event\s+set="([^"]*)"\s+name="([^"]*)"\s+bone="([^"]*)"\s+part="([^"]*)">([^<]*)<\/event>/g)) {
      events.push({ set: m[1], name: m[2], bone: m[3], part: Number(m[4]), value: m[5] });
    }
  }
  return {
    model: get('model'),
    modelAnimations: get('model_animations'),
    baf: get('baf'),
    textures,
    animations,
    events,
  };
}

function glbBounds(file) {
  const b = fs.readFileSync(file);
  const jlen = b.readUInt32LE(12);
  const json = JSON.parse(b.subarray(20, 20 + jlen).toString('utf8'));
  let min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const m of json.meshes || []) {
    for (const p of m.primitives || []) {
      const acc = json.accessors[p.attributes.POSITION];
      if (!acc || !acc.min) continue;
      for (let i = 0; i < 3; i++) { min[i] = Math.min(min[i], acc.min[i]); max[i] = Math.max(max[i], acc.max[i]); }
    }
  }
  return { min, max, animations: (json.animations || []).map(a => a.name) };
}

export function convertSkin(exportDir, outDir, skinName, manifest) {
  const skinFile = [path.join(exportDir, 'scenario', 'common', 'skin', skinName + '.xml'), path.join(exportDir, 'scenario', 'level01', 'skin', skinName + '.xml')].find(f => fs.existsSync(f));
  if (!skinFile) { console.error('skin xml missing', skinName); return; }
  const xml = decoder.decode(fs.readFileSync(skinFile));
  const info = parseSkinXml(xml);
  const skinOut = path.join(outDir, 'skins', skinName);
  fs.mkdirSync(skinOut, { recursive: true });
  const mainRoot = path.join(exportDir, 'main');
  let glbPath = null;
  let usedBaf = null;
  const animNames = new Set(Object.keys(info.animations));
  try {
    const useModel = info.model && findFile(mainRoot, info.model);
    const animFile = info.modelAnimations && findFile(mainRoot, info.modelAnimations);
    const bafFile = info.baf && findFile(mainRoot, info.baf);
    let srcX = null;
    let fromBaf = false;
    if (useModel && bafFile) {
      srcX = useModel;
      fromBaf = true;
    } else if (animFile) {
      srcX = animFile;
      fromBaf = false;
    } else if (useModel) {
      srcX = useModel;
    }
    if (!srcX) throw new Error('no model file');
    const raw = fs.readFileSync(srcX);
    const xbuf = inflateX(raw);
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'creep-x-'));
    const inX = path.join(tmpDir, 'model.x');
    fs.writeFileSync(inX, xbuf);
    const outGlb = path.join(skinOut, 'model.glb');
    const res = spawnSync('assimp', ['export', inX, outGlb], { encoding: 'utf8', maxBuffer: 1024 * 1024 * 64 });
    fs.rmSync(tmpDir, { recursive: true, force: true });
    if (res.status !== 0 || !fs.existsSync(outGlb)) throw new Error('assimp failed: ' + (res.stderr || res.stdout || '').slice(-300));
    glbPath = `skins/${skinName}/model.glb`;
    if (fromBaf && bafFile) {
      let wanted = animNames.size ? animNames : null;
      if (skinName === 'gnome_warrior' || skinName === 'gnome_mage') {
        const re = /^(idle|stand|run|walk|wark|turn|damage|death|hit_|jump|fall|land|fly|look_|salute|dance|cannot|drown|ladder|fire_with|gun_|shoot|staff|sphere|cast|hammer|axe_|swim|stunt|stun|stressed|battle|intimidate|panic|sleeps|patrul|spell|push|push_back|snowball)/;
        wanted = new Set([...(wanted || [])].filter(n => re.test(n)));
      }
      const baf = parseBaf(fs.readFileSync(bafFile), wanted);
      fs.writeFileSync(path.join(skinOut, 'anim.gzdata'), zlib.gzipSync(baf.buffer, { level: 9 }));
      usedBaf = { animations: baf.animations, all: baf.allAnimations };
    }
    const tex = info.textures[0] ? findFile(path.join(exportDir, 'texture'), info.textures[0] + '.dds') || findFile(path.join(exportDir, 'texture'), info.textures[0] + '.tga') : null;
    let texPath = null;
    if (tex) {
      const buf = fs.readFileSync(tex);
      const img = /\.dds$/i.test(tex) ? decodeDDS(buf) : decodeTGA(buf);
      const texName = path.basename(tex).replace(/\.[^.]+$/, '').toLowerCase() + '.png';
      fs.writeFileSync(path.join(skinOut, texName), encodePNG(img.width, img.height, img.rgba));
      texPath = `skins/${skinName}/${texName}`;
    }
    const bounds = glbBounds(outGlb);
    manifest[skinName] = {
      glb: glbPath,
      texture: texPath,
      baf: usedBaf ? `skins/${skinName}/anim.gzdata` : null,
      animations: info.animations,
      events: info.events,
      clips: usedBaf ? usedBaf.animations : bounds.animations,
      allClips: usedBaf ? usedBaf.all : bounds.animations,
      bounds,
      textures: info.textures,
    };
    console.log(skinName, 'glb', (fs.statSync(outGlb).size / 1024).toFixed(0) + 'KB', usedBaf ? `baf ${usedBaf.animations.length}/${usedBaf.all.length} gz ${(fs.statSync(path.join(skinOut, 'anim.gzdata')).size / 1024).toFixed(0)}KB` : `clips ${bounds.animations.length}`, texPath ? 'tex' : 'no-tex');
  } catch (err) {
    console.error('skin failed', skinName, err.message);
  }
}

const [exportDir = '../creeping-web-original', outDir = 'public/game', listArg = ''] = process.argv.slice(2);
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  const manifestPath = path.join(path.resolve(outDir), 'skins.json');
  let manifest = {};
  if (fs.existsSync(manifestPath)) { try { manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')); } catch { manifest = {}; } }
  const list = listArg ? listArg.split(',') : ['gnome_warrior','gnome_mage','spider','spider_boss','triton_warrior','triton_shaman','sly','chicken','carpet','nest','stick','sly_mimics'];
  for (const s of list) convertSkin(path.resolve(exportDir), path.resolve(outDir), s.trim(), manifest);
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
}
