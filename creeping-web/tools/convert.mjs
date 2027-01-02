#!/usr/bin/env node
// Converts an exported Creeping Shadows level (from tools/export.mjs) into a browser-friendly scene:
//   node tools/convert.mjs <export-dir> <level> <out-dir>
// Reads  <export>/scenario/<level>/zone01/zone01.xml
//        <export>/geometry/<level>/meshes/models.joint
//        <export>/texture/common/textures/**.dds|tga
// Writes <out-dir>/<level>.json, <out-dir>/<level>/*.png
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

// ---------- tiny PNG writer ----------
const crcTable = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(buf) { let c = 0xffffffff; for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function pngChunk(type, data) { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type, 'latin1'), data]); const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td)); return Buffer.concat([len, td, crc]); }
export function encodePNG(width, height, rgba) {
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = 6;
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) { raw[y * (width * 4 + 1)] = 0; Buffer.from(rgba.buffer, rgba.byteOffset + y * width * 4, width * 4).copy(raw, y * (width * 4 + 1) + 1); }
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), pngChunk('IHDR', ihdr), pngChunk('IDAT', zlib.deflateSync(raw, { level: 9 })), pngChunk('IEND', Buffer.alloc(0))]);
}

// ---------- image decoders ----------
function c565(c) { const r = (c >> 11) & 31, g = (c >> 5) & 63, b = c & 31; return [Math.round(r * 255 / 31), Math.round(g * 255 / 63), Math.round(b * 255 / 31)]; }
export function decodeDDS(buf) {
  if (buf.toString('latin1', 0, 4) !== 'DDS ') throw new Error('not DDS');
  const height = buf.readUInt32LE(12), width = buf.readUInt32LE(16);
  const fourCC = buf.toString('latin1', 84, 88);
  const out = new Uint8Array(width * height * 4);
  let p = 128;
  if (fourCC === 'DXT1' || fourCC === 'DXT3' || fourCC === 'DXT5') {
    const bw = Math.max(1, Math.ceil(width / 4)), bh = Math.max(1, Math.ceil(height / 4));
    const blockBytes = fourCC === 'DXT1' ? 8 : 16;
    for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) {
      const base = p + (by * bw + bx) * blockBytes;
      const c0 = buf.readUInt16LE(base + (fourCC === 'DXT1' ? 0 : 8)), c1 = buf.readUInt16LE(base + (fourCC === 'DXT1' ? 2 : 10));
      const bits = buf.readUInt32LE(base + (fourCC === 'DXT1' ? 4 : 12));
      const [r0, g0, b0] = c565(c0), [r1, g1, b1] = c565(c1);
      let pal = [[r0, g0, b0, 255], [r1, g1, b1, 255], [0, 0, 0, 255], [0, 0, 0, 255]];
      if (fourCC === 'DXT1') {
        if (c0 > c1) { for (let k = 0; k < 3; k++) pal[2][k] = Math.round((2 * pal[0][k] + pal[1][k]) / 3); for (let k = 0; k < 3; k++) pal[3][k] = Math.round((pal[0][k] + 2 * pal[1][k]) / 3); }
        else { for (let k = 0; k < 3; k++) pal[2][k] = Math.round((pal[0][k] + pal[1][k]) / 2); pal[3][3] = 0; }
      } else {
        for (let k = 0; k < 3; k++) { pal[2][k] = Math.round((2 * pal[0][k] + pal[1][k]) / 3); pal[3][k] = Math.round((pal[0][k] + 2 * pal[1][k]) / 3); }
      }
      const aBits = fourCC === 'DXT1' ? null : (fourCC === 'DXT3' ? buf.readBigUInt64LE(base) : null);
      const a5 = fourCC === 'DXT5' ? [buf[base], buf[base + 1]] : null; const a5bits = fourCC === 'DXT5' ? (BigInt(buf[base + 2]) | (BigInt(buf[base + 3]) << 8n) | (BigInt(buf[base + 4]) << 16n) | (BigInt(buf[base + 5]) << 24n) | (BigInt(buf[base + 6]) << 32n) | (BigInt(buf[base + 7]) << 40n)) : 0n;
      for (let py = 0; py < 4; py++) for (let px = 0; px < 4; px++) {
        const x = bx * 4 + px, y = by * 4 + py; if (x >= width || y >= height) continue;
        const idx = (bits >> (2 * (py * 4 + px))) & 3; const col = pal[idx];
        let a = col[3];
        if (fourCC === 'DXT3') a = Math.round((Number((aBits >> BigInt(4 * (py * 4 + px))) & 0xfn) * 17));
        else if (fourCC === 'DXT5') { const code = Number((a5bits >> BigInt(3 * (py * 4 + px))) & 7n); a = code === 0 ? a5[0] : code === 1 ? a5[1] : code < 6 ? Math.round(((7 - code) * a5[0] + (code - 1) * a5[1]) / 6) : (code === 6 ? 0 : 255); }
        const o = (y * width + x) * 4; out[o] = col[0]; out[o + 1] = col[1]; out[o + 2] = col[2]; out[o + 3] = a;
      }
    }
    return { width, height, rgba: out };
  }
  if (fourCC === '\0\0\0\0') {
    const bpp = buf.readUInt32LE(88) / 8;
    const rMask = buf.readUInt32LE(92), gMask = buf.readUInt32LE(96), bMask = buf.readUInt32LE(100), aMask = buf.readUInt32LE(104);
    const maskShift = (m) => { let s = 0; while (m && !(m & 1)) { m >>>= 1; s++; } return s; };
    const maskMax = (m) => { let v = m >>> maskShift(m); return v || 1; };
    const rs = maskShift(rMask), gs = maskShift(gMask), bs = maskShift(bMask), as = maskShift(aMask);
    const rm = maskMax(rMask), gm = maskMax(gMask), bm = maskMax(bMask), am = maskMax(aMask);
    for (let i = 0, n = width * height; i < n; i++) {
      const s = p + i * bpp;
      let val = 0;
      for (let k = 0; k < bpp; k++) val |= buf[s + k] << (8 * k);
      out[i * 4] = Math.round(((val & rMask) >>> rs) * 255 / rm);
      out[i * 4 + 1] = Math.round(((val & gMask) >>> gs) * 255 / gm);
      out[i * 4 + 2] = Math.round(((val & bMask) >>> bs) * 255 / bm);
      out[i * 4 + 3] = aMask ? Math.round(((val & aMask) >>> as) * 255 / am) : 255;
    }
    return { width, height, rgba: out };
  }
  throw new Error('unsupported DDS fourCC ' + JSON.stringify(fourCC));
}
export function decodeTGA(buf) {
  const idLen = buf[0], type = buf[2], w = buf.readUInt16LE(12), h = buf.readUInt16LE(14), bpp = buf[16], desc = buf[17];
  if (type !== 2 && type !== 10) throw new Error('unsupported TGA type ' + type);
  const px = bpp / 8, out = new Uint8Array(w * h * 4); let p = 18 + idLen; let i = 0;
  const put = (o, s) => { out[o] = buf[s + 2]; out[o + 1] = buf[s + 1]; out[o + 2] = buf[s]; out[o + 3] = px === 4 ? buf[s + 3] : 255; };
  const n = w * h;
  while (i < n) {
    if (type === 2) { put(i * 4, p); p += px; i++; }
    else { const hdr = buf[p++]; const cnt = (hdr & 0x7f) + 1; if (hdr & 0x80) { for (let k = 0; k < cnt; k++) { put((i + k) * 4, p); p += px; } p += 0; } else { for (let k = 0; k < cnt; k++) { put((i + k) * 4, p + k * px); } p += cnt * px; } i += cnt; }
  }
  // origin handling: flip vertically if origin is top (bit 5 set means top-left)
  if (desc & 0x20) { const row = Buffer.alloc(w * 4); for (let y = 0; y < h / 2; y++) { const a = y * w * 4, b2 = (h - 1 - y) * w * 4; Buffer.from(out.buffer, a, w * 4).copy(row); Buffer.from(out.buffer, b2, w * 4).copy(out.buffer, a, w * 4); row.copy(out.buffer, b2); } }
  return { width: w, height: h, rgba: out };
}

// ---------- zone01.xml ----------
function parseZone(xml) {
  xml = xml.replace(/^\uFEFF/, '');
  const re = /<object name="([^"]+)">|<transform>([^<]+)<\/transform>|<\/object>/g;
  const instances = new Map(); const stack = []; let cur = null; let m;
  const mul = (a, b) => { const r = new Array(16).fill(0); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) for (let k = 0; k < 4; k++) r[j * 4 + i] += a[k * 4 + i] * b[j * 4 + k]; return r; };
  const ident = [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1];
  while ((m = re.exec(xml))) {
    if (m[0] === '</object>') { stack.pop(); continue; }
    if (m[1] !== undefined) { cur = { name: m[1], local: ident }; stack.push(cur); const key = m[1].toLowerCase(); (instances.get(key) || instances.set(key, []).get(key)).push(cur); continue; }
    if (m[2] !== undefined && cur) { const f = m[2].trim().split(/\s+/).map(Number); cur.local = [f[0], f[3], f[6], 0, f[1], f[4], f[7], 0, f[2], f[5], f[8], 0, f[9], f[10], f[11], 1]; }
  }
  // compute world matrices (parent chain via re-walk: simpler second pass with stack using same regex)
  return instances;
}
function worldMatrices(xml) {
  const re = /<object name="([^"]+)">|<transform>([^<]+)<\/transform>|<\/object>/g;
  const ident = [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1];
  const mul = (a, b) => { const r = new Array(16).fill(0); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) for (let k = 0; k < 4; k++) r[j * 4 + i] += a[k * 4 + i] * b[j * 4 + k]; return r; };
  const stack = []; let cur = null; const out = new Map(); let m;
  while ((m = re.exec(xml))) {
    if (m[0] === '</object>') { stack.pop(); cur = stack[stack.length - 1] || null; continue; }
    if (m[1] !== undefined) { cur = { name: m[1], local: ident, world: null }; stack.push(cur); continue; }
    if (m[2] !== undefined && cur) { const f = m[2].trim().split(/\s+/).map(Number); cur.local = [f[0], f[3], f[6], 0, f[1], f[4], f[7], 0, f[2], f[5], f[8], 0, f[9], f[10], f[11], 1]; }
  }
  // re-walk computing world in order (parent world known when child opens because transforms appear right after open tag in file order? transforms appear inside object before children -> do lazy computation)
  // Simpler: third pass building tree.
  const root = { name: '', local: ident, children: [] }; const st = [root];
  re.lastIndex = 0;
  while ((m = re.exec(xml))) {
    if (m[0] === '</object>') { st.pop(); continue; }
    if (m[1] !== undefined) { const node = { name: m[1], local: ident, children: [] }; st[st.length - 1].children.push(node); st.push(node); continue; }
    if (m[2] !== undefined) { const f = m[2].trim().split(/\s+/).map(Number); st[st.length - 1].local = [f[0], f[3], f[6], 0, f[1], f[4], f[7], 0, f[2], f[5], f[8], 0, f[9], f[10], f[11], 1]; }
  }
  (function walk(node, parent) { node.world = mul(parent, node.local); for (const c of node.children) walk(c, node.world); })(root, ident);
  (function collect(node) { for (const c of node.children) { const k = c.name.toLowerCase().replace(/\(\d+\)$/, ''); if (!out.has(k)) out.set(k, []); out.get(k).push(c.world); collect(c); } })(root);
  return out;
}

// ---------- models.joint ----------
export function parseJoint(buf) {
  const nM = buf.readUInt32LE(0); let p = 4; const buffers = [];
  for (let m = 0; m < nM; m++) {
    const id = buf.readUInt32LE(p), nVerts = buf.readUInt32LE(p + 4); p += 8;
    const arrays = {};
    for (;;) {
      const bytes = buf.readUInt32LE(p), stride = buf.readUInt32LE(p + 4), flag = buf.readUInt32LE(p + 8);
      if (bytes === 0 && stride === 0 && flag === 0) { p += 12; continue; }
      if (stride >= 2 && stride <= 64 && bytes > 0 && bytes === nVerts * stride) { arrays[flag] = { stride, at: p + 12 }; p += 12 + bytes; continue; }
      break;
    }
    buffers.push({ id, nVerts, arrays });
  }
  const nObj = buf.readUInt32LE(p); p += 4; const objects = [];
  for (let i = 0; i < nObj; i++) {
    const len = buf.readUInt32LE(p); const name = buf.toString('latin1', p + 4, p + 4 + len); p += 4 + len;
    const meshId = buf.readUInt32LE(p); const bbox = []; for (let k = 0; k < 6; k++) bbox.push(buf.readFloatLE(p + 4 + k * 4));
    const vcount = buf.readUInt32LE(p + 28); p += 32;
    // base vertex offset in the shared buffer, base*12 twice, flags, ... ; then index count
    const hdr = []; for (let k = 0; k < 5; k++) { hdr.push(buf.readUInt32LE(p)); p += 4; }
    const base = hdr[0];
    const idxCount = buf.readUInt32LE(p); p += 4;
    const indices = new Uint16Array(idxCount); for (let k = 0; k < idxCount; k++) indices[k] = buf.readUInt16LE(p + k * 2); p += idxCount * 2;
    // numeric block until first length-prefixed printable string
    const nums = [];
    for (;;) {
      const v = buf.readUInt32LE(p); const l = buf.readUInt32LE(p + 4);
      if (l >= 3 && l <= 48 && p + 8 + l <= buf.length && [...buf.subarray(p + 8, p + 8 + l)].every(c => c >= 0x20 && c < 0x7f) && /^[A-Za-z0-9_]/.test(buf.toString('latin1', p + 8, p + 9))) break;
      nums.push(v); p += 4;
    }
    const strings = [];
    for (;;) {
      if (p + 4 > buf.length) break;
      const l = buf.readUInt32LE(p);
      if (l >= 1 && l <= 64 && p + 4 + l <= buf.length && [...buf.subarray(p + 4, p + 4 + l)].every(c => c >= 0x20 && c < 0x7f) && /^[A-Za-z0-9_]/.test(buf.toString('latin1', p + 4, p + 5))) {
        // stop if this looks like the next record's nameLen (i.e. following u32 is a mesh id)? handled by loop end check
        strings.push(buf.toString('latin1', p + 4, p + 4 + l)); p += 4 + l;
        // strings are followed either by another string (len) or next record; check next u32 looks like nameLen & following is name:
        if (p + 4 <= buf.length) { const nl = buf.readUInt32LE(p); if (nl >= 4 && nl <= 64 && p + 4 + nl + 4 <= buf.length && [...buf.subarray(p + 4, p + 4 + nl)].every(c => c >= 0x20 && c < 0x7f)) { const nid = buf.readUInt32LE(p + 4 + nl); if (buffers.some(b => b.id === nid)) break; } }
        continue;
      }
      // small numeric separator inside string list
      if (p + 8 <= buf.length) { const nv = buf.readUInt32LE(p); const l2 = buf.readUInt32LE(p + 4); if (l2 >= 1 && l2 <= 64 && p + 8 + l2 <= buf.length && [...buf.subarray(p + 8, p + 8 + l2)].every(c => c >= 0x20 && c < 0x7f)) { strings.push('#' + nv); p += 4; continue; } }
      break;
    }
    objects.push({ name, meshId, bbox, vcount, base, idxCount, indices, nums, strings });
  }
  return { buffers, objects, end: p, raw: buf };
}

// ---------- CLI ----------
export function worldMatrices2(xml) { return worldMatrices(xml); }
function main() {
  const [exportDir = '.local-dist/export', level = 'level00', outDir = 'public/game'] = process.argv.slice(2);
  const zoneFile = path.join(exportDir, 'scenario', level, 'zone01', 'zone01.xml');
  const jointFile = path.join(exportDir, 'geometry', level, 'meshes', 'models.joint');
  const xml = fs.readFileSync(zoneFile, 'latin1');
  const world = worldMatrices(xml);
  const j = parseJoint(fs.readFileSync(jointFile));
  console.log(level, 'buffers', j.buffers.length, 'objects', j.objects.length, 'parsed-ok', j.end === fs.statSync(jointFile).size);
  // texture index
  const texRoot = path.join(exportDir, 'texture', 'common', 'textures');
  const texMap = new Map();
  (function idx(dir) { if (!fs.existsSync(dir)) return; for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const p = path.join(dir, e.name); if (e.isDirectory()) idx(p); else { const base = e.name.replace(/\.[a-z0-9]+$/i, '').toLowerCase(); if (!texMap.has(base)) texMap.set(base, []); texMap.get(base).push(p); } } })(texRoot);
  fs.mkdirSync(path.join(outDir, level), { recursive: true });
  const meshOut = {}; const instances = []; const decoded = new Map();
  const order = (arr) => [...arr].sort((a, b) => (a.length - b.length) || (a < b ? -1 : 1));
  function pickTexture(strings) {
    const names = strings.filter(s => s !== 'default' && !s.startsWith('#')).map(s => s.toLowerCase());
    const cands = names.filter(n => texMap.has(n));
    if (!cands.length) return null;
    const score = (n) => { const p = texMap.get(n)[0].toLowerCase(); let sc = 0; if (p.includes('lightmap')) sc += 4; if (p.includes('blendmap')) sc += 2; if (!p.includes('\\level1\\') && !p.includes('/level1/')) sc += 1; return sc + (n.length / 100); };
    cands.sort((a, b) => score(a) - score(b));
    return cands[0];
  }
  function ensurePng(texName) {
    if (!texName || decoded.has(texName)) return texName;
    const file = texMap.get(texName)[0];
    try {
      const buf = fs.readFileSync(file);
      const img = /\.dds$/i.test(file) ? decodeDDS(buf) : decodeTGA(buf);
      fs.writeFileSync(path.join(outDir, level, texName + '.png'), encodePNG(img.width, img.height, img.rgba));
      decoded.set(texName, { file: path.basename(file), w: img.width, h: img.height });
    } catch (err) { console.error('texture failed', texName, file, err.message); decoded.set(texName, null); return null; }
    return texName;
  }
  let found = 0, missing = 0; const missingNames = [];
  for (const o of j.objects) {
    const b = j.buffers.find(b => b.id === o.meshId); if (!b) { console.log('no buffer for', o.name); continue; }
    const posArr = b.arrays[1], nrmArr = b.arrays[16];
    const nV = o.vcount, base = o.base;
    const pos = new Float32Array(nV * 3), nrm = new Float32Array(nV * 3);
    for (let i = 0; i < nV * 3; i++) pos[i] = Math.round(j.raw.readFloatLE(posArr.at + (base * 3 + i) * 4) * 1000) / 1000;
    if (nrmArr) for (let i = 0; i < nV * 3; i++) nrm[i] = Math.round(j.raw.readFloatLE(nrmArr.at + (base * 3 + i) * 4) * 1000) / 1000;
    const uvArr = b.arrays[256] || b.arrays[1024];
    const uvOff = b.arrays[256] ? 0 : 24; // stride 16: u,v at +0,+4; stride 32 room mesh: u,v at +24,+28
    const uvs = new Float32Array(nV * 2);
    if (uvArr) for (let i = 0; i < nV; i++) { uvs[i * 2] = Math.round(j.raw.readFloatLE(uvArr.at + (base + i) * uvArr.stride + uvOff) * 1000) / 1000; uvs[i * 2 + 1] = Math.round(j.raw.readFloatLE(uvArr.at + (base + i) * uvArr.stride + uvOff + 4) * 1000) / 1000; }
    const tex = pickTexture(o.strings); const png = ensurePng(tex);
    const key = o.name.toLowerCase();
    meshOut[key] = { name: o.name, tex: png, positions: Array.from(pos), normals: Array.from(nrm), uvs: Array.from(uvs), indices: Array.from(o.indices) };
    const mats = world.get(key);
    if (mats && mats.length) { found += mats.length; for (const m of mats) instances.push({ mesh: key, matrix: m.map(v => Math.round(v * 1e5) / 1e5) }); }
    else { missing++; missingNames.push(o.name); instances.push({ mesh: key, matrix: [1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1] }); }
  }
  fs.writeFileSync(path.join(outDir, level + '.json'), JSON.stringify({ level, meshes: meshOut, instances, textures: Object.fromEntries(decoded) }));
  console.log('meshes', Object.keys(meshOut).length, 'instances', instances.length, 'placed', found, 'without zone match', missing, missingNames.slice(0, 6).join(', '));
  console.log('textures decoded', decoded.size, 'failed', [...decoded.values()].filter(v => !v).length);
}
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) main();
