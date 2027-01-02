#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { decodeDDS, decodeTGA, encodePNG, parseJoint } from './convert.mjs';

const ident = [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1];

function mul(a, b) {
  const r = new Array(16).fill(0);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) for (let k = 0; k < 4; k++) r[j * 4 + i] += a[k * 4 + i] * b[j * 4 + k];
  return r;
}

function parseLocal(text) {
  const f = text.trim().split(/\s+/).map(Number);
  return [f[0], f[3], f[6], 0, f[1], f[4], f[7], 0, f[2], f[5], f[8], 0, f[9], f[10], f[11], 1];
}

function parseZone(xml) {
  xml = xml.replace(/^\uFEFF/, '');
  const re = /<object name="([^"]+)">|<transform>([^<]+)<\/transform>|<\/object>/g;
  const root = { name: '', local: ident, world: ident, children: [] };
  const stack = [root];
  let m;
  while ((m = re.exec(xml))) {
    if (m[0] === '</object>') { stack.pop(); continue; }
    if (m[1] !== undefined) {
      const node = { name: m[1], local: ident, world: ident, children: [] };
      stack[stack.length - 1].children.push(node);
      stack.push(node);
      continue;
    }
    if (m[2] !== undefined) stack[stack.length - 1].local = parseLocal(m[2]);
  }
  const nodes = [];
  (function walk(node, parentWorld, parentName) {
    node.world = mul(parentWorld, node.local);
    if (node.name) nodes.push({ name: node.name, parent: parentName, matrix: node.world, pos: [node.world[12], node.world[13], node.world[14]] });
    for (const c of node.children) walk(c, node.world, node.name || parentName);
  })(root, ident, '');
  return nodes;
}

function attr(attrs, name) {
  const m = new RegExp(name.replace(/\./g, '\\.') + '="([^"]*)"').exec(attrs);
  return m ? m[1] : undefined;
}

function parseProps(xml) {
  const out = { raw: {} };
  const type = /<type>([^<]*)<\/type>/.exec(xml);
  if (!type) return null;
  out.type = type[1].trim();
  if (out.type === 'Pvs') return null;
  const simple = ['script','flags','anim','collision_check','namespace','id','char','effect','sound','loop','start','update_object','motion','active','automatic','count','random','rtime','sfx','variance','fade','size','sizemax','sizemin','sizetype','model','action','water','speed','mode','mass','fixed','delay','damage_value','effect_type','enable','appear','disappear','character_appear','character_disappear','inactive','walkable','ignore_collision','no_gravity','rotate','movable','bullet','check_point','mon_point','parent','multiselect'];
  for (const tag of simple) {
    const m = new RegExp('<' + tag + '>([^<]*)</' + tag + '>').exec(xml);
    if (m) out[tag] = m[1].trim();
  }
  if (/<usable>\s*<\/usable>|<usable\s*\/>/.test(xml)) out.usable = true;
  const items = [];
  for (const m of xml.matchAll(/<item\s+([^>]*)>([^<]*)<\/item>/g)) {
    const a = m[1];
    items.push({ item: attr(a, 'item'), n: Number(attr(a, 'n') ?? 0), score: Number(attr(a, 'score') ?? 0), type: Number(attr(a, 'type') ?? 0) });
  }
  if (items.length) out.items = items;
  const points = [];
  for (const m of xml.matchAll(/<point\s+([^>]*)>([^<]*)<\/point>/g)) {
    const a = m[1];
    const p = { n: Number(attr(a, 'n') ?? points.length) };
    for (const k of ['xyz.x','xyz.y','xyz.z','ypr.x','ypr.y','ypr.z','height','creature','effect','graph','item','name','patrol','type','id','angle']) {
      const v = attr(a, k);
      if (v !== undefined) p[k] = /^-?\d+(\.\d+)?$/.test(v) ? Number(v) : v;
    }
    points.push(p);
  }
  if (points.length) {
    points.sort((a, b) => a.n - b.n);
    out.points = points;
  }
  const arcs = [];
  for (const m of xml.matchAll(/<arc\s+([^>]*)>([^<]*)<\/arc>/g)) {
    const a = m[1];
    arcs.push({ from: attr(a, 'from'), to: attr(a, 'to'), n: Number(attr(a, 'n') ?? 0), name: attr(a, 'name') ?? '', type: Number(attr(a, 'type') ?? 0) });
  }
  if (arcs.length) out.arcs = arcs;
  const linked = [...xml.matchAll(/<linked_object>([^<]*)<\/linked_object>/g)].map(m => m[1].trim());
  if (linked.length) out.linked = linked;
  return out;
}

function textureIndex(texRoot) {
  const map = new Map();
  (function idx(dir) {
    if (!fs.existsSync(dir)) return;
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) idx(p);
      else {
        const base = e.name.replace(/\.[a-z0-9]+$/i, '').toLowerCase();
        if (!map.has(base)) map.set(base, []);
        map.get(base).push(p);
      }
    }
  })(texRoot);
  return map;
}

function pickTexture(strings, texMap) {
  const names = strings.filter(s => s !== 'default' && !s.startsWith('#')).map(s => s.toLowerCase());
  const cands = names.filter(n => texMap.has(n));
  if (!cands.length) return null;
  const score = (n) => {
    const p = texMap.get(n)[0].toLowerCase();
    let sc = 0;
    if (p.includes('lightmap')) sc += 4;
    if (p.includes('blendmap')) sc += 2;
    if (!p.includes('\\level1\\') && !p.includes('/level1/')) sc += 1;
    return sc + (n.length / 100);
  };
  cands.sort((a, b) => score(a) - score(b));
  return cands[0];
}

function decodeTextureFile(file) {
  const buf = fs.readFileSync(file);
  return /\.dds$/i.test(file) ? decodeDDS(buf) : decodeTGA(buf);
}

export function convertLevel(exportDir, level, outDir) {
  const zoneFiles = [path.join(exportDir, 'scenario', level, 'zone01', 'zone01.xml'), path.join(exportDir, 'scenario', level, 'zone01', 'add_zone01.xml')];
  const decoder = new TextDecoder('windows-1251');
  const nodes = [];
  for (const f of zoneFiles) {
    if (!fs.existsSync(f)) continue;
    const xml = decoder.decode(fs.readFileSync(f));
    nodes.push(...parseZone(xml));
  }
  const nodeByName = new Map();
  const nodeByLower = new Map();
  for (const n of nodes) {
    nodeByName.set(n.name, n);
    const k = n.name.toLowerCase();
    if (!nodeByLower.has(k)) nodeByLower.set(k, n);
  }
  const jointFile = path.join(exportDir, 'geometry', level, 'meshes', 'models.joint');
  const joint = parseJoint(fs.readFileSync(jointFile));
  const texRoot = path.join(exportDir, 'texture');
  const texMap = textureIndex(texRoot);
  const texOutDir = path.join(outDir, level);
  fs.mkdirSync(texOutDir, { recursive: true });
  const decoded = new Map();
  function ensurePng(texName) {
    if (!texName || decoded.has(texName)) return texName;
    const file = texMap.get(texName)[0];
    try {
      const img = decodeTextureFile(file);
      fs.writeFileSync(path.join(texOutDir, texName + '.png'), encodePNG(img.width, img.height, img.rgba));
      decoded.set(texName, { file: path.basename(file), w: img.width, h: img.height });
    } catch (err) {
      console.error('texture failed', texName, file, err.message);
      decoded.set(texName, null);
      return null;
    }
    return texName;
  }
  const meshOut = {};
  for (const o of joint.objects) {
    const b = joint.buffers.find(b => b.id === o.meshId);
    if (!b) continue;
    const posArr = b.arrays[1], nrmArr = b.arrays[16];
    if (!posArr) continue;
    const nV = o.vcount, base = o.base;
    const pos = new Array(nV * 3).fill(0), nrm = new Array(nV * 3).fill(0), uvs = new Array(nV * 2).fill(0);
    for (let i = 0; i < nV * 3; i++) pos[i] = Math.round(joint.raw.readFloatLE(posArr.at + (base * 3 + i) * 4) * 1000) / 1000;
    if (nrmArr) for (let i = 0; i < nV * 3; i++) nrm[i] = Math.round(joint.raw.readFloatLE(nrmArr.at + (base * 3 + i) * 4) * 1000) / 1000;
    const uvArr = b.arrays[256] || b.arrays[1024];
    const uvOff = b.arrays[256] ? 0 : 24;
    if (uvArr) for (let i = 0; i < nV; i++) {
      uvs[i * 2] = Math.round(joint.raw.readFloatLE(uvArr.at + (base + i) * uvArr.stride + uvOff) * 1000) / 1000;
      uvs[i * 2 + 1] = Math.round(joint.raw.readFloatLE(uvArr.at + (base + i) * uvArr.stride + uvOff + 4) * 1000) / 1000;
    }
    const tex = pickTexture(o.strings, texMap);
    const png = ensurePng(tex);
    const key = o.name.toLowerCase();
    meshOut[key] = { name: o.name, tex: png, positions: pos, normals: nrm, uvs, indices: Array.from(o.indices) };
  }
  const instances = [];
  for (const n of nodes) {
    const low = n.name.toLowerCase();
    const base = low.replace(/\(\d+\)$/, '');
    const key = meshOut[low] ? low : (meshOut[base] ? base : null);
    if (key) {
      instances.push({ mesh: key, name: n.name, matrix: n.matrix.map(v => Math.round(v * 1e5) / 1e5), pos: n.pos.map(v => Math.round(v * 1000) / 1000) });
    }
  }
  const props = {};
  const respawns = {};
  const regions = {};
  const barriers = {};
  const paths = {};
  const propsDir = path.join(exportDir, 'scenario', level, 'properties');
  if (fs.existsSync(propsDir)) {
    for (const f of fs.readdirSync(propsDir)) {
      if (!f.endsWith('.xml')) continue;
      const name = f.slice(0, -4);
      if (!nodeByLower.has(name.toLowerCase())) continue;
      const xml = decoder.decode(fs.readFileSync(path.join(propsDir, f)));
      const p = parseProps(xml);
      if (!p) continue;
      const entry = { type: p.type };
      for (const k of Object.keys(p)) if (k !== 'type' && k !== 'raw') entry[k] = p[k];
      if (entry.type === 'Region') {
        const pts = (entry.points || []).map(pt => [pt['xyz.x'] ?? 0, pt['xyz.y'] ?? 0, pt['xyz.z'] ?? 0]);
        if (pts.length >= 2) {
          const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), zs = pts.map(p => p[2]);
          regions[name] = { box: [Math.min(...xs), Math.min(...ys), Math.min(...zs), Math.max(...xs), Math.max(...ys), Math.max(...zs)], enable: entry.enable !== '0', script: entry.script || '' };
        }
      } else if (entry.type === 'Barrier') {
        const pts = (entry.points || []).map(pt => [pt['xyz.x'] ?? 0, pt['xyz.y'] ?? 0, pt['xyz.z'] ?? 0]);
        barriers[name] = { points: pts, loop: entry.loop === '1' };
      } else if (entry.type === 'Path' || entry.type === 'Ladder' || entry.type === 'Edge') {
        const pts = (entry.points || []).map(pt => [pt['xyz.x'] ?? 0, pt['xyz.y'] ?? 0, pt['xyz.z'] ?? 0]);
        paths[name] = { type: entry.type, points: pts, loop: entry.loop === '1' };
      } else if (entry.type === 'Respawn') {
        const pts = (entry.points || []).map(pt => ({ creature: pt.creature || '', effect: pt.effect || '', graph: pt.graph || '', item: pt.item || '', patrol: pt.patrol || '', name: pt.name || '', xyz: [pt['xyz.x'] ?? 0, pt['xyz.y'] ?? 0, pt['xyz.z'] ?? 0] }));
        respawns[name] = { enable: entry.enable !== '0', count: Number(entry.count ?? pts.length), active: Number(entry.active ?? 0), automatic: entry.automatic !== '0', random: entry.random === '1', points: pts };
      }
      delete entry.points;
      props[name] = entry;
    }
  }
  const collisionFiles = path.join(exportDir, 'geometry', level, 'meshes');
  const tris = [];
  for (const f of fs.readdirSync(collisionFiles)) {
    if (!f.endsWith('.cls')) continue;
    const name = f.slice(0, -4);
    const node = nodeByLower.get(name.toLowerCase());
    if (!node) continue;
    const b = fs.readFileSync(path.join(collisionFiles, f));
    const n = b.readUInt32LE(4);
    const m = node.matrix;
    const base = 8;
    for (let t = 0; t < n; t++) {
      for (let k = 0; k < 3; k++) {
        const o = base + (t * 3 + k) * 16;
        const x = b.readFloatLE(o), y = b.readFloatLE(o + 4), z = b.readFloatLE(o + 8);
        tris.push(
          Math.round((m[0] * x + m[4] * y + m[8] * z + m[12]) * 1000) / 1000,
          Math.round((m[1] * x + m[5] * y + m[9] * z + m[13]) * 1000) / 1000,
          Math.round((m[2] * x + m[6] * y + m[10] * z + m[14]) * 1000) / 1000
        );
      }
    }
  }
  const collision = Buffer.from(new Float32Array(tris).buffer);
  const nodesOut = {};
  for (const n of nodes) {
    if (!n.name) continue;
    nodesOut[n.name] = { p: n.pos.map(v => Math.round(v * 1000) / 1000), m: n.matrix.map(v => Math.round(v * 1e5) / 1e5), parent: n.parent };
  }
  const data = {
    level,
    meshes: meshOut,
    instances,
    nodes: nodesOut,
    props,
    respawns,
    regions,
    barriers,
    paths,
    collision: collision.toString('base64'),
    collisionCount: tris.length / 9,
    textures: Object.fromEntries(decoded),
  };
  const json = JSON.stringify(data);
  fs.writeFileSync(path.join(outDir, level + '.gzdata'), zlib.gzipSync(json, { level: 9 }));
  console.log(level, 'meshes', Object.keys(meshOut).length, 'instances', instances.length, 'nodes', Object.keys(nodesOut).length, 'props', Object.keys(props).length, 'respawns', Object.keys(respawns).length, 'collision tris', tris.length / 9, 'textures', decoded.size, 'json', (json.length / 1048576).toFixed(1) + 'MB', 'gz', (fs.statSync(path.join(outDir, level + '.gzdata')).size / 1048576).toFixed(1) + 'MB');
}

const [exportDir = '../creeping-web-original', level = 'level01', outDir = 'public/game'] = process.argv.slice(2);
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  convertLevel(path.resolve(exportDir), level, path.resolve(outDir));
}
