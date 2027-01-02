#!/usr/bin/env node
// Extracts original Russian interface, quest and character text:
//   node tools/convert-text.mjs <export-dir> <out-dir>
import fs from 'node:fs';
import path from 'node:path';

const [exportDir, outDir] = process.argv.slice(2);
if (!exportDir || !outDir) {
  console.error('usage: node tools/convert-text.mjs <export-dir> <out-dir>');
  process.exit(1);
}
const decoder = new TextDecoder('windows-1251');
const textDir = path.join(exportDir, 'scenario/common/text');

function unescapeXml(s) {
  return s.replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}

const out = { interface: {}, quests: { short: {}, full: {} }, phrases: {}, slyBlocks: [] };

const iface = decoder.decode(fs.readFileSync(path.join(textDir, 'interface.xml')));
for (const sec of iface.matchAll(/<(mainmenu|gamemenu|options|common|shop|profile|credits|help)>([\s\S]*?)<\/\1>/g)) {
  const name = sec[1];
  const phrases = {};
  for (const p of sec[2].matchAll(/<phrase id="([^"]+)">([^<]*)<\/phrase>/g)) phrases[p[1]] = unescapeXml(p[2].trim());
  if (Object.keys(phrases).length) out.interface[name] = phrases;
}

out.questsByLevel = {};
for (let lvl = 1; lvl <= 9; lvl++) {
  const qf = path.join(textDir, `quests_lvl${lvl}.xml`);
  if (!fs.existsSync(qf)) continue;
  const quests = decoder.decode(fs.readFileSync(qf));
  const lq = { short: {}, full: {} };
  for (const kind of ['short_desc', 'full_desc']) {
    const sec = quests.match(new RegExp(`<${kind}>([\\s\\S]*?)</${kind}>`));
    if (!sec) continue;
    const target = kind === 'short_desc' ? lq.short : lq.full;
    for (const p of sec[1].matchAll(/<phrase id="([^"]+)">([^<]*)<\/phrase>/g)) target[p[1]] = unescapeXml(p[2].trim());
  }
  out.questsByLevel[`level0${lvl}`] = lq;
  if (lvl === 1) { out.quests.short = lq.short; out.quests.full = lq.full; }
}

const missionsXml = decoder.decode(fs.readFileSync(path.join(exportDir, 'scenario/common/missions.xml')));
const missions = [];
for (const m of missionsXml.matchAll(/<mission\s+([^>]+)>/g)) {
  const attrs = {};
  for (const a of m[1].matchAll(/(\w+)="([^"]*)"/g)) attrs[a[1]] = a[2];
  if (!attrs.id || attrs.id === 'id') continue;
  if (!missions.some(x => x.id === attrs.id)) missions.push(attrs);
}
const mentions = {};
const scenDir = path.join(exportDir, 'scenario');
for (const lvlDir of fs.readdirSync(scenDir)) {
  if (!/^level\d+$/.test(lvlDir)) continue;
  const sd = path.join(scenDir, lvlDir, 'scenario');
  if (!fs.existsSync(sd)) continue;
  for (const f of fs.readdirSync(sd)) {
    if (!f.endsWith('.lua')) continue;
    const src = decoder.decode(fs.readFileSync(path.join(sd, f)));
    for (const mm of src.matchAll(/objective_(?:show|complete)\s*\(\s*"([^"]+)"/g)) {
      const id = mm[1];
      if (!mentions[id]) mentions[id] = {};
      mentions[id][lvlDir] = (mentions[id][lvlDir] || 0) + 1;
    }
  }
}
out.levelMissions = {};
for (const m of missions) {
  const mv = mentions[m.id];
  if (!mv) continue;
  const lvl = Object.entries(mv).sort((a, b) => b[1] - a[1])[0][0];
  if (!out.levelMissions[lvl]) out.levelMissions[lvl] = [];
  const target = { id: m.id };
  if (m.object) target.object = m.object;
  if (m.xyz) target.xyz = m.xyz.split(/\s+/).map(Number);
  if (m.add) target.add = m.add.split(/\s+/).map(Number);
  out.levelMissions[lvl].push(target);
}

out.phrasesBySection = {};
for (const file of ['phrase.xml', 'phrase2.xml', 'phrase_add.xml']) {
  const xmlAll = decoder.decode(fs.readFileSync(path.join(textDir, file)));
  for (const sec of xmlAll.matchAll(/<(\w+)>([\s\S]*?)<\/\1>/g)) {
    const secName = sec[1];
    if (secName === 'text') continue;
    if (!out.phrasesBySection[secName]) out.phrasesBySection[secName] = {};
    for (const ch of sec[2].matchAll(/<(\w+)>([\s\S]*?)<\/\1>/g)) {
      const chName = ch[1];
      if (ch[1].includes('<phrase') === false && !/<phrase\s/.test(ch[2])) continue;
      if (!out.phrasesBySection[secName][chName]) out.phrasesBySection[secName][chName] = {};
      for (const p of ch[2].matchAll(/<phrase id="([^"]*)">([^<]*)<\/phrase>/g)) out.phrasesBySection[secName][chName][p[1]] = unescapeXml(p[2].trim());
    }
  }
}

for (const file of ['phrase.xml', 'phrase2.xml', 'phrase_add.xml']) {
  const xml = decoder.decode(fs.readFileSync(path.join(textDir, file)));
  if (file === 'phrase.xml') {
    for (const m of xml.matchAll(/<Sly>([\s\S]*?)<\/Sly>/g)) {
      const block = {};
      for (const p of m[1].matchAll(/<phrase id="([^"]+)">([^<]*)<\/phrase>/g)) block[p[1]] = unescapeXml(p[2].trim());
      if (Object.keys(block).length) out.slyBlocks.push(block);
    }
  }
  const def = xml.match(/<Default>([\s\S]*?)<\/Default>/);
  if (def) {
    for (const ch of def[1].matchAll(/<(\w+)>([\s\S]*?)<\/\1>/g)) {
      const name = ch[1];
      if (!out.phrases[name]) out.phrases[name] = {};
      for (const p of ch[2].matchAll(/<phrase id="([^"]+)">([^<]*)<\/phrase>/g)) out.phrases[name][p[1]] = unescapeXml(p[2].trim());
    }
  }
}

fs.writeFileSync(path.join(outDir, 'text_ru.json'), JSON.stringify(out));
console.log('text_ru.json', (fs.statSync(path.join(outDir, 'text_ru.json')).size / 1024).toFixed(1) + 'KB', 'levels', Object.keys(out.levelMissions).length, 'missions', Object.values(out.levelMissions).reduce((n, a) => n + a.length, 0));
