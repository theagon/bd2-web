#!/usr/bin/env node
// Exports original Lua scenario/object scripts and scenario XML event groups.
//   node tools/convert-scripts.mjs <export-dir> <out-dir>
import fs from 'node:fs';
import path from 'node:path';

const [exportDir, outDir] = process.argv.slice(2);
if (!exportDir || !outDir) {
  console.error('usage: node tools/convert-scripts.mjs <export-dir> <out-dir>');
  process.exit(1);
}
const decoder = new TextDecoder('windows-1251');
const scenDir = path.join(exportDir, 'scenario');

function readText(file) {
  return decoder.decode(fs.readFileSync(file)).replace(/\r/g, '').replace(/\u0000/g, '');
}

function walk(dir, filter) {
  const res = [];
  if (!fs.existsSync(dir)) return res;
  for (const name of fs.readdirSync(dir)) {
    const p = path.join(dir, name);
    const st = fs.statSync(p);
    if (st.isDirectory()) res.push(...walk(p, filter));
    else if (filter(p)) res.push(p);
  }
  return res;
}

function parseXml(src) {
  const root = { name: '#root', attrs: {}, children: [], text: '' };
  const stack = [root];
  let i = 0;
  while (i < src.length) {
    const lt = src.indexOf('<', i);
    if (lt < 0) break;
    if (lt > i) stack[stack.length - 1].text += src.slice(i, lt);
    if (src.startsWith('<!--', lt)) {
      const end = src.indexOf('-->', lt + 4);
      i = end < 0 ? src.length : end + 3;
      continue;
    }
    if (src.startsWith('<?', lt) || src.startsWith('<!', lt)) {
      const end = src.indexOf('>', lt + 2);
      i = end < 0 ? src.length : end + 1;
      continue;
    }
    const gt = src.indexOf('>', lt);
    if (gt < 0) break;
    const raw = src.slice(lt + 1, gt).trim();
    i = gt + 1;
    if (!raw) continue;
    if (raw.startsWith('/')) {
      if (stack.length > 1) stack.pop();
      continue;
    }
    const selfClose = raw.endsWith('/');
    const body = selfClose ? raw.slice(0, -1).trim() : raw;
    const m = body.match(/^([^\s]+)([\s\S]*)$/);
    if (!m) continue;
    const el = { name: m[1], attrs: {}, children: [], text: '' };
    for (const a of m[2].matchAll(/([\w:-]+)\s*=\s*"([^"]*)"/g)) el.attrs[a[1]] = a[2];
    stack[stack.length - 1].children.push(el);
    if (!selfClose) stack.push(el);
  }
  return root;
}

function collectGroups(el, out, file) {
  const events = el.children.filter(c => c.name.toLowerCase() === 'event');
  if (events.length && el.name !== '#root') {
    const key = el.name.toLowerCase();
    const group = out[key] || (out[key] = { name: el.name, file, events: [] });
    for (const ev of events) {
      const get = (n) => { const c = ev.children.find(x => x.name.toLowerCase() === n); return c ? c.text.trim() : ''; };
      const enabledRaw = get('enabled').toLowerCase();
      const entry = {
        name: ev.attrs.name || '',
        method: get('runmethod').toLowerCase(),
        script: get('script_file'),
        func: get('script_function'),
        enabled: enabledRaw === '' ? true : enabledRaw === 'true' || enabledRaw === '1',
      };
      const dup = group.events.find(e => e.name.toLowerCase() === entry.name.toLowerCase() && e.method === entry.method && e.func === entry.func);
      if (!dup) group.events.push(entry);
    }
  }
  for (const c of el.children) {
    if (c.name.toLowerCase() === 'event') continue;
    collectGroups(c, out, file);
  }
}

const lua = {};
const groups = {};
const alias = {};
let luaCount = 0;

function addLua(scope, file, keyOverride) {
  let key = keyOverride || path.basename(file, '.lua').toLowerCase();
  const src = readText(file);
  if (lua[key] && lua[key] !== src) {
    if (!keyOverride) {
      key = `${scope}/${key}`;
    }
  }
  lua[key] = src;
  if (!alias[key] && (keyOverride || !key.includes('/'))) {
    const arr = alias[key] || (alias[key] = []);
    if (!arr.includes(scope)) arr.push(scope);
  }
  luaCount++;
}

function addXml(file, scope) {
  const src = readText(file);
  if (!/<event\b/i.test(src)) return;
  const root = parseXml(src);
  const local = {};
  collectGroups(root, local, path.basename(file));
  for (const [k, g] of Object.entries(local)) {
    if (scope !== 'common' && !groups[k]) {
      groups[k] = { ...g, scope };
    } else if (scope !== 'common' && groups[k]) {
      groups[k] = { ...g, scope };
    } else {
      groups[k] = { ...g, scope };
    }
  }
}

const commonLuaDir = path.join(scenDir, 'common/scripts');
for (const f of walk(commonLuaDir, p => p.endsWith('.lua'))) addLua('common', f, path.basename(f, '.lua').toLowerCase());
const commonScenDir = path.join(scenDir, 'common/scenario');
for (const f of walk(commonScenDir, p => p.endsWith('.lua'))) addLua('common', f, path.basename(f, '.lua').toLowerCase());
for (const f of walk(commonScenDir, p => p.endsWith('.xml'))) addXml(f, 'common');

const levelScopes = {};
for (const name of fs.readdirSync(scenDir)) {
  if (!/^level\d+$/.test(name)) continue;
  const scope = name;
  levelScopes[scope] = true;
  const sd = path.join(scenDir, scope, 'scenario');
  for (const f of walk(sd, p => p.endsWith('.lua'))) {
    const base = path.basename(f, '.lua').toLowerCase();
    if (lua[base] !== undefined && !lua[base].includes('__scope__')) {
      const scoped = `${scope}/${base}`;
      lua[scoped] = readText(f);
      const arr = alias[base] || (alias[base] = []);
      arr.push(scoped);
    } else {
      addLua(scope, f, base);
    }
  }
  for (const f of walk(sd, p => p.endsWith('.xml'))) addXml(f, scope);
  const scriptsDir = path.join(scenDir, scope, 'scripts');
  for (const f of walk(scriptsDir, p => p.endsWith('.lua'))) {
    const base = path.basename(f, '.lua').toLowerCase();
    if (lua[base] !== undefined) {
      const scoped = `${scope}/${base}`;
      lua[scoped] = readText(f);
      const arr = alias[base] || (alias[base] = []);
      arr.push(scoped);
    } else {
      addLua(scope, f, base);
    }
  }
}

const out = { lua, groups, alias };
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'scripts.json'), JSON.stringify(out));
console.log('scripts.json lua', Object.keys(lua).length, 'groups', Object.keys(groups).length, 'size', (fs.statSync(path.join(outDir, 'scripts.json')).size / 1024).toFixed(1) + 'KB');
