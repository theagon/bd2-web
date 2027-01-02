#!/usr/bin/env node
// Unpacks the original Brave Dwarves: Creeping Shadows resource archives into a plain directory tree.
// Usage: node tools/export.mjs <game-app-dir> <out-dir> [archive.dat ...]
//   <game-app-dir> is the installed "app" folder that holds main.dat, scenario.dat, texture.dat,
//   geometry.dat, sound.dat and speech.dat (same files on both known disc releases).
import fs from 'node:fs';
import path from 'node:path';
import { parseArchive, readEntry } from './rf.mjs';

const ARCHIVES = ['scenario.dat', 'texture.dat', 'geometry.dat', 'main.dat', 'sound.dat', 'speech.dat'];

const [gameDir, outDir, ...only] = process.argv.slice(2);
if (!gameDir || !outDir) {
  console.error('usage: node tools/export.mjs <game-app-dir> <out-dir> [archive.dat ...]');
  process.exit(2);
}
const wanted = only.length ? only : ARCHIVES;
const manifest = { archives: {} };

for (const name of wanted) {
  const file = path.join(gameDir, name);
  if (!fs.existsSync(file)) { console.error(`skip ${name}: not found in ${gameDir}`); continue; }
  const a = parseArchive(file);
  const fd = fs.openSync(file, 'r');
  const ext = {};
  let total = 0;
  for (const e of a.entries) {
    const rel = e.path.replace(/\\/g, '/');
    if (rel.includes('..') || path.isAbsolute(rel)) throw new Error(`refusing suspicious path ${e.path}`);
    const dest = path.join(outDir, name.replace(/\.dat$/, ''), rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, readEntry(fd, e));
    total += e.size;
    const x = (rel.match(/\.([A-Za-z0-9]+)$/) || [, '(none)'])[1].toLowerCase();
    ext[x] = (ext[x] || 0) + 1;
  }
  fs.closeSync(fd);
  manifest.archives[name] = { title: a.title, count: a.entries.length, bytes: total, extensions: ext };
  console.log(`${name}: ${a.entries.length} files, ${(total / 1048576).toFixed(1)} MB  [${a.title}]`);
}
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
console.log(`wrote ${path.join(outDir, 'manifest.json')}`);
