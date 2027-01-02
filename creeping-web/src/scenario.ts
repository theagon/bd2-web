import * as THREE from 'three';
import { LuaVM, type LuaValue } from './lua';
import { animNames, createEnemy, createPickup, setAnim } from './entities';

interface EventDef {
  name: string;
  method: string;
  script: string;
  func: string;
  enabled: boolean;
}

interface GroupDef {
  name: string;
  file: string;
  scope: string;
  events: EventDef[];
}

interface ScriptData {
  lua: Record<string, string>;
  groups: Record<string, GroupDef>;
  alias: Record<string, string[]>;
}

interface GroupState {
  def: GroupDef;
  active: boolean;
  enabled: Record<string, boolean>;
}

interface Timer {
  fn: string;
  env: string;
  self: string | null;
  at: number;
}

interface CallbackRef {
  fn: string;
  env: string;
}

interface MovieState {
  name: string;
  callbacks: Record<string, CallbackRef | null>;
  special: boolean;
  started: boolean;
  finished: boolean;
  autoAt: number;
}

interface LuaDialog {
  speaker: string;
  text: string;
  hideAt: number;
}

const UI_GROUPS = new Set(['money_panel', 'life_panel', 'gamemenu', 'level_map', 'parallax', 'weapon_chooser', 'boss_panel', 'l5_map']);
const HERO_GROUPS: Record<string, string> = { hero_thorvald: 'Thorvald', hero_fafnir: 'Fafnir' };

export class Scenario {
  game: any;
  vm = new LuaVM();
  data: ScriptData | null = null;
  active = false;
  ready = false;
  levelId = 'level01';
  private groups = new Map<string, GroupState>();
  private timers: Timer[] = [];
  private vars = new Map<string, LuaValue>();
  private attrs = new Map<string, LuaValue>();
  private localVars = new Map<string, LuaValue>();
  private callbacks = new Map<string, CallbackRef>();
  private customActions = new Map<string, CallbackRef>();
  private anims = new Map<string, { dir: number; t: number; dur: number; reset?: number }>();
  private usable = new Map<string, boolean>();
  private regionInside = new Map<string, Set<string>>();
  private barrierInside = new Map<string, Set<string>>();
  private barrierEnabled = new Map<string, boolean>();
  private enemiesByObj = new Map<string, any>();
  private objByEnemy = new Map<any, string>();
  private pickupsByObj = new Map<string, any>();
  private chars = new Map<string, any>();
  private respawnCbs = new Map<string, CallbackRef>();
  private respawnKilledPos = new Map<string, number[]>();
  private enemyCounter = 1;
  private itemCounter = 1;
  private deletedObjects = new Set<string>();
  private pendingRespawnAdd = new Map<string, string>();
  private movables = new Map<string, { vy: number; grounded: boolean }>();
  private lastHeroPos = new Map<string, THREE.Vector3>();
  private dlgCounter = 1;
  private dialogSpeaker = 'Thorvald';
  private lastDialogText = '';
  private movie: MovieState | null = null;
  private luaDialog: LuaDialog | null = null;
  objectiveShown: string[] = [];
  objectiveDone = new Set<string>();
  currentObjective = '';
  scores = { score: 0, crystals: 0 };
  inputEnabled = true;
  shopHandler = '';
  shopOpen = false;
  private lastDt = 0;

  constructor(game: any) {
    this.game = game;
  }

  async load(levelId: string): Promise<void> {
    this.levelId = levelId;
    this.reset();
    if (!this.data) {
      this.data = await this.fetchData();
    }
    const d = this.data;
    this.vm = new LuaVM();
    this.registerHosts();
    this.groups.clear();
    for (const [k, g] of Object.entries(d.groups)) this.groups.set(k.toLowerCase(), { def: g, active: false, enabled: {} });
    this.vars.clear();
    this.attrs.clear();
    this.localVars.clear();
    this.callbacks.clear();
    this.customActions.clear();
    this.anims.clear();
    this.usable.clear();
    this.regionInside.clear();
    this.barrierInside.clear();
    this.barrierEnabled.clear();
    this.enemiesByObj.clear();
    this.objByEnemy.clear();
    this.pickupsByObj.clear();
    this.chars.clear();
    this.respawnCbs.clear();
    this.respawnKilledPos.clear();
    this.deletedObjects.clear();
    this.pendingRespawnAdd.clear();
    this.movables.clear();
    this.lastHeroPos.clear();
    for (const [pname, prop] of Object.entries<any>(this.game.world.data.props)) {
      if (prop.movable !== undefined) this.movables.set(pname.toLowerCase(), { vy: 0, grounded: true });
    }
    for (const h of ['thorvald', 'fafnir']) this.lastHeroPos.set(h, this.game.heroes[h].pos.clone());
    this.timers.length = 0;
    this.objectiveShown = [];
    this.objectiveDone.clear();
    this.currentObjective = '';
    this.scores = { score: 0, crystals: 0 };
    this.inputEnabled = true;
    this.movie = null;
    this.luaDialog = null;
    this.active = true;
    this.ready = true;
  }

  private async fetchData(): Promise<ScriptData> {
    const res = await fetch('/game/scripts.json');
    return await res.json() as ScriptData;
  }

  private reset() {
    this.vm = new LuaVM();
  }

  deactivate() {
    this.active = false;
    this.ready = false;
    this.movie = null;
  }

  private resolveScript(name: string): string | null {
    if (!name || !this.data) return null;
    let n = name.trim().toLowerCase().replace(/\\/g, '/');
    const slash = n.lastIndexOf('/');
    if (slash >= 0) n = n.slice(slash + 1);
    n = n.replace(/\.lua$/, '');
    if (this.data.lua[n] !== undefined) return n;
    const scoped = `${this.levelId}/${n}`;
    if (this.data.lua[scoped] !== undefined) return scoped;
    const arr = this.data.alias[n];
    if (arr) {
      if (arr.includes(this.levelId)) return `${this.levelId}/${n}`;
      if (arr.includes('common')) return n;
      return arr[0];
    }
    return null;
  }

  private ensureScript(name: string): string | null {
    const key = this.resolveScript(name);
    if (!key || !this.data) return null;
    if (!this.vm.hasEnv(key) || !this.vm.getEnvVar(key, '__loaded_ok')) {
      const ok = this.vm.loadIntoEnv(key, key, this.data.lua[key]);
      if (ok) this.vm.setEnvVar(key, '__loaded_ok', 1);
    }
    return key;
  }

  private includeModule(name: string, envKey: string): boolean {
    const key = this.resolveScript(name);
    if (!key || !this.data) return false;
    return this.vm.loadIntoEnv(envKey, key, this.data.lua[key]);
  }

  hasScript(name: string): boolean {
    return !!this.resolveScript(name);
  }

  private resolveObjectName(name: string): string {
    return String(name ?? '').trim();
  }

  private objKey(name: string, sub = ''): string {
    return `${this.resolveObjectName(name).toLowerCase()}|${sub.toLowerCase()}`;
  }

  private luaText(section: string, who: string, id: string): string {
    const texts = this.game.texts;
    const secs = texts.phrasesBySection ?? {};
    const lowSec = section.toLowerCase(), lowWho = who.toLowerCase();
    let sec: Record<string, Record<string, string>> | undefined;
    for (const [k, v] of Object.entries(secs)) if (k.toLowerCase() === lowSec) { sec = v as any; break; }
    if (!sec && lowSec === 'default') {
      const ph = texts.phrases ?? {};
      const out: Record<string, Record<string, string>> = {};
      for (const [k, v] of Object.entries(ph)) out[k] = v as any;
      sec = out;
    }
    if (!sec) return '';
    for (const [ck, cv] of Object.entries(sec)) {
      if (ck.toLowerCase() === lowWho) return (cv as any)[id] ?? '';
    }
    for (const cv of Object.values(sec)) {
      const v = (cv as any)[id];
      if (v !== undefined) return v;
    }
    return '';
  }

  private heroObj(name: string): any | null {
    const low = String(name ?? '').toLowerCase();
    if (low === 'thorvald') return this.game.heroes.thorvald;
    if (low === 'fafnir') return this.game.heroes.fafnir;
    for (const [k, v] of this.chars) if (k === low) return v;
    if (this.enemiesByObj.has(low)) return this.enemiesByObj.get(low);
    return null;
  }

  private posOf(name: string): THREE.Vector3 | null {
    const raw = String(name ?? '');
    const low = raw.toLowerCase();
    if (this.posOverride?.has(low)) return this.posOverride.get(low)!;
    const kx = this.objKey(raw, 'a:origin.x'), ky = this.objKey(raw, 'a:origin.y'), kz = this.objKey(raw, 'a:origin.z');
    if (this.attrs.has(kx) && this.attrs.has(ky) && this.attrs.has(kz)) {
      return new THREE.Vector3(Number(this.attrs.get(kx)) || 0, Number(this.attrs.get(ky)) || 0, Number(this.attrs.get(kz)) || 0);
    }
    const hero = this.heroObj(raw);
    if (hero && hero.pos) return hero.pos;
    if (low === 'sly') return this.game.sly.pos;
    if (low === 'camera') return this.game.camera.position;
    const pick = this.pickupsByObj.get(low);
    if (pick) return pick.pos;
    const np = this.game.world.objectPos(raw);
    if (np) return np;
    const like = this.game.world.findObjectLike(raw);
    if (like) return like;
    const reg = this.game.world.regionCenter(low);
    if (reg) return reg;
    const bar = this.game.world.barrier(low);
    if (bar) return bar.center;
    return null;
  }

  private spawnEnemyNamed(kind: string, name: string, pos: THREE.Vector3, respawnKey = '', yaw = 0): Promise<any> {
    const g = this.game;
    const gy = g.world.collision.trisCount > 0 ? g.groundAt(pos.x, pos.z, pos.y + 2, 0.42) : pos.y;
    return createEnemy(g.skins, kind, kind, new THREE.Vector3(pos.x, gy, pos.z), respawnKey, yaw, []).then((e: any) => {
      e.luaName = name.toLowerCase();
      this.enemiesByObj.set(e.luaName, e);
      this.objByEnemy.set(e, e.luaName);
      g.enemies.push(e);
      g.world.scene.add(e.root);
      setAnim(e, 'idle', animNames(e).idle, true, 1);
      e.player.update(0);
      const pr = this.pendingRespawnAdd.get(name.toLowerCase());
      if (pr) { e.respawnName = pr; this.pendingRespawnAdd.delete(name.toLowerCase()); }
      const lvAgg = this.localVars.get(this.objKey(e.respawnName || name, 'lv:agressive'));
      if (lvAgg === true || lvAgg === 1 || lvAgg === 'true' || lvAgg === '1') e.aggro = 999;
      const ag = this.attrs.get(this.objKey(name, 'a:agressive'));
      const on = ag === true || ag === 1 || ag === 'true' || ag === '1';
      if (!on) { e.aggro = 0; e.state = 'idle'; }
      return e;
    });
  }

  registerEnemy(e: any) {
    if (this.objByEnemy.has(e)) return;
    const key = `${e.respawnName || 'enemy'}#${this.enemyCounter++}`;
    e.luaName = key;
    this.enemiesByObj.set(key, e);
    this.objByEnemy.set(e, key);
    const lv = this.localVars.get(this.objKey(e.respawnName || '', 'lv:agressive'));
    if (lv === true || lv === 1 || lv === 'true' || lv === '1') e.aggro = 999;
  }

  registerPickup(p: any) {
    const key = String(p.name ?? '').toLowerCase();
    if (key) this.pickupsByObj.set(key, p);
  }

  unregisterPickup(p: any) {
    for (const [k, v] of this.pickupsByObj) if (v === p) this.pickupsByObj.delete(k);
  }

  private fireCallback(cb: CallbackRef, args: LuaValue[], self: string | null) {
    if (!cb || !cb.fn) return undefined;
    const key = this.ensureScript(cb.env) ?? cb.env;
    if (!key || !this.vm.hasFunction(key, cb.fn)) return undefined;
    return this.vm.call(key, cb.fn, args, self);
  }

  private hasEventFunc(envKey: string, fn: string): boolean {
    const k = this.ensureScript(envKey);
    return !!k && this.vm.hasFunction(k, fn);
  }

  fireObject(obj: string, event: string, args: LuaValue[] = []): unknown {
    const name = this.resolveObjectName(obj);
    const cb = this.callbacks.get(this.objKey(name, event));
    if (cb) return this.fireCallback(cb, args, name);
    const script = this.scriptForObject(name);
    if (script) {
      const env = this.ensureScript(script);
      if (env && this.vm.hasFunction(env, event)) return this.vm.call(env, event, args, name);
    }
    return undefined;
  }

  private scriptForObject(name: string): string | null {
    const low = name.toLowerCase();
    const prop = this.game.world.prop(name);
    if (prop?.script) return prop.script;
    const reg = this.game.world.region(low);
    if (reg?.script) return reg.script;
    return null;
  }

  startLevel(): void {
    if (!this.active) return;
    const num = parseInt(this.levelId.replace('level', ''), 10);
    const groupsToTry = [`level${String(num).padStart(2, '0')}`, `level0${num}`, `level${num}`];
    let started = false;
    for (const g of groupsToTry) {
      if (this.groups.has(g)) {
        this.gmRun(g);
        this.gmEnable(g, 'new_game');
        started = true;
        break;
      }
    }
    if (!started) {
      this.gmRun(`level${num}_scenario`);
    }
  }

  // ---------- group / event system ----------

  private gmRun(name: string) {
    const key = String(name ?? '').toLowerCase();
    if (key === 'end_level') { this.game.levelComplete(); return; }
    if (key === 'game_over') { this.game.gameOver(); return; }
    if (key === 'shop_level1') {
      let st = this.groups.get(key);
      if (!st) { st = { def: { name, file: '', scope: '', events: [] }, active: false, enabled: {} }; this.groups.set(key, st); }
      st.active = true;
      this.shopOpen = true;
      this.game.ui.toast('Магазин: нажмите E, чтобы выйти');
      return;
    }
    if (UI_GROUPS.has(key)) {
      let st = this.groups.get(key);
      if (!st) { st = { def: { name, file: '', scope: '', events: [] }, active: false, enabled: {} }; this.groups.set(key, st); }
      st.active = true;
      return;
    }
    let st = this.groups.get(key);
    if (!st) {
      this.vm.recordError(`gm_run: unknown group ${name}`);
      return;
    }
    if (st.active) return;
    st.active = true;
    for (const ev of st.def.events) {
      if (ev.method === 'onstart' || (ev.name === '' && (ev.method === 'oneshot' || ev.method === 'onshot') && ev.enabled)) {
        this.callEvent(st, ev, []);
      } else if (ev.name !== '') {
        st.enabled[ev.name.toLowerCase()] = ev.enabled;
      }
    }
  }

  private gmStop(name: string) {
    const key = String(name ?? '').toLowerCase();
    if (key === 'shop_level1') this.shopOpen = false;
    const st = this.groups.get(key);
    if (!st) return;
    for (const ev of [...st.def.events]) {
      if (ev.method === 'onstop') this.callEvent(st, ev, []);
    }
    st.active = false;
  }

  private gmEnable(name: string, eventName?: string) {
    if (eventName === undefined) {
      for (const st of this.groups.values()) {
        if (!st.active) continue;
        const ev = st.def.events.find(e => e.name.toLowerCase() === name.toLowerCase());
        if (ev) {
          st.enabled[ev.name.toLowerCase()] = true;
          if (ev.method === 'oneshot' || ev.method === 'onshot') this.callEvent(st, ev, []);
          return;
        }
      }
      return;
    }
    const key = String(name ?? '').toLowerCase();
    const st = this.groups.get(key);
    if (!st) return;
    const ev = st.def.events.find(e => e.name.toLowerCase() === eventName.toLowerCase());
    if (!ev) return;
    st.enabled[ev.name.toLowerCase()] = true;
    if (ev.method === 'oneshot' || ev.method === 'onshot') { this.callEvent(st, ev, []); return; }
    if (!st.active) return;
  }

  private gmDisable(name: string, eventName?: string) {
    if (eventName === undefined) {
      for (const st of this.groups.values()) {
        if (!st.active) continue;
        const ev = st.def.events.find(e => e.name.toLowerCase() === name.toLowerCase());
        if (ev) { st.enabled[ev.name.toLowerCase()] = false; return; }
      }
      return;
    }
    const st = this.groups.get(String(name ?? '').toLowerCase());
    if (!st) return;
    for (const ev of st.def.events) if (ev.name.toLowerCase() === eventName.toLowerCase()) st.enabled[ev.name.toLowerCase()] = false;
  }

  private callEvent(st: GroupState, ev: EventDef, args: LuaValue[]) {
    if (!ev.func || !ev.script) return undefined;
    const env = this.ensureScript(ev.script);
    if (!env) return undefined;
    if (!this.vm.hasFunction(env, ev.func)) {
      this.vm.recordError(`missing function ${ev.script}:${ev.func}`);
      return undefined;
    }
    return this.vm.call(env, ev.func, args, null);
  }

  fireTab(): boolean {
    if (!this.active) return false;
    const heroGroup = this.game.active === 'thorvald' ? 'hero_thorvald' : 'hero_fafnir';
    let anyHero = false;
    const heroStates: [GroupState, EventDef][] = [];
    for (const st of this.groups.values()) {
      if (!st.active) continue;
      const key = st.def.name.toLowerCase();
      for (const ev of st.def.events) {
        if (ev.method !== 'ontab') continue;
        if (ev.name !== '' && st.enabled[ev.name.toLowerCase()] === false) continue;
        if (key === heroGroup) { heroStates.push([st, ev]); anyHero = true; continue; }
        const res = this.callEvent(st, ev, []) as { ok: boolean; results: LuaValue[] } | undefined;
        if (res && res.results.length && res.results[0] === false) return true;
      }
    }
    if (anyHero) {
      for (const [st, ev] of heroStates) {
        if (!st.active) continue;
        this.callEvent(st, ev, []);
      }
      return true;
    }
    return false;
  }

  // ---------- update ----------

  closeShop() {
    if (!this.shopOpen) return;
    this.shopOpen = false;
    this.gmStop('shop_level1');
    const cb = this.customActions.get(this.objKey('sly', 'act:shop_terminate'));
    if (cb) this.fireCallback(cb, [''], 'sly');
    this.game.ui.toast('Магазин закрыт');
  }

  update(dt: number) {
    if (!this.active || !this.ready) return;
    if (this.shopOpen) { this.game.ui.setPrompt('Выйти из магазина (E)'); return; }
    this.lastDt = dt;
    const now = performance.now();
    if (this.timers.length) {
      const due = this.timers.filter(t => t.at <= now);
      if (due.length) {
        this.timers = this.timers.filter(t => t.at > now);
        for (const t of due) {
          const env = this.ensureScript(t.env);
          if (env && this.vm.hasFunction(env, t.fn)) this.vm.call(env, t.fn, [], t.self);
        }
      }
    }
    if (this.luaDialog && now >= this.luaDialog.hideAt) {
      if (!this.movie) this.game.ui.closeDialog();
      this.luaDialog = null;
    }
    if (this.movie && !this.movie.finished) {
      const m = this.movie;
      if (m.started && now >= m.autoAt) this.finishMovie(false);
    }
    for (const n of [...this.anims.keys()]) {
      const a = this.anims.get(n)!;
      a.t += dt;
      if (a.t >= a.dur) {
        this.anims.delete(n);
        this.fireObject(n, 'on_animation_end', []);
        this.fireObject(n, 'on_end_animation', []);
      }
    }
    for (const st of this.groups.values()) {
      if (!st.active || UI_GROUPS.has(st.def.name.toLowerCase())) continue;
      for (const ev of st.def.events) {
        if (ev.method !== 'perframe') continue;
        if (ev.name !== '' && st.enabled[ev.name.toLowerCase()] === false) continue;
        this.callEvent(st, ev, [dt]);
      }
    }
    this.updateMovables(dt);
    this.updateTriggers();
    this.updatePrompt();
    if (this.movie) this.game.ui.setPrompt(null);
  }


  private updateMovables(dt: number) {
    if (!this.movables.size || this.movie) return;
    const g = this.game;
    const hasCol = g.world.collision.trisCount > 0;
    for (const [name, st] of this.movables) {
      const base = this.posOf(name);
      if (!base) continue;
      const freeze = this.localVars.get(this.objKey(name, 'lv:freeze'));
      const frozen = freeze === 'ok' || freeze === '1';
      let px = base.x, py = base.y, pz = base.z;
      if (!frozen) {
        let gy = -Infinity;
        if (hasCol) {
          const floor = g.groundAt(px, pz, py + 0.6, 0.45);
          gy = floor;
        }
        if (py > gy + 0.03) {
          st.vy -= 20 * dt;
          py += st.vy * dt;
          if (py <= gy) { py = gy; st.vy = 0; st.grounded = true; }
          else st.grounded = false;
          this.setAttrRaw(name, 'origin.x', px);
          this.setAttrRaw(name, 'origin.y', py);
          this.setAttrRaw(name, 'origin.z', pz);
          g.world.moveObjectTo(name, px, py, pz);
        } else if (!st.grounded) {
          py = gy; st.vy = 0; st.grounded = true;
          this.setAttrRaw(name, 'origin.y', py);
          g.world.moveObjectTo(name, px, py, pz);
        }
        const usableVal = this.usable.get(name);
        if (usableVal === true || (usableVal === undefined && !frozen)) {
          for (const hk of ['thorvald', 'fafnir']) {
            const h = g.heroes[hk];
            if (!h.alive) continue;
            const last = this.lastHeroPos.get(hk);
            const mdx = h.pos.x - (last?.x ?? h.pos.x), mdz = h.pos.z - (last?.z ?? h.pos.z);
            const mlen = Math.hypot(mdx, mdz);
            if (mlen < 0.002) continue;
            const ox = h.pos.x - px, oz = h.pos.z - pz;
            const od = Math.hypot(ox, oz);
            if (od > 2.0 || od < 0.01) continue;
            if (Math.abs(h.pos.y - py) > 1.8) continue;
            const dot = (-mdx * ox - mdz * oz) / (mlen * od);
            if (dot < 0.45) continue;
            const sp = Math.min(3.2, Math.max(1.5, mlen / Math.max(dt, 0.001) * 0.6));
            const posObj = { x: px, y: py, z: pz };
            if (hasCol) {
              g.world.collision.move(posObj, (-ox / od) * sp, 0, (-oz / od) * sp, dt, 0.55, 1.4, true, false, 0, 0);
            } else {
              posObj.x += (-ox / od) * sp * dt;
              posObj.z += (-oz / od) * sp * dt;
            }
            px = posObj.x; pz = posObj.z;
            this.setAttrRaw(name, 'origin.x', px);
            this.setAttrRaw(name, 'origin.y', py);
            this.setAttrRaw(name, 'origin.z', pz);
            g.world.moveObjectTo(name, px, py, pz);
            break;
          }
        }
      }
    }
    for (const hk of ['thorvald', 'fafnir']) {
      const h = g.heroes[hk];
      this.lastHeroPos.get(hk)?.copy(h.pos);
    }
  }

  private updateTriggers() {
    if (this.movie) return;
    const g = this.game;
    const heroes: [string, any][] = [['Thorvald', g.heroes.thorvald], ['Fafnir', g.heroes.fafnir]];
    const world = g.world;
    for (const [rname, rdata] of Object.entries<any>(world.data.regions)) {
      const key = rname.toLowerCase();
      const prop = world.prop(rname);
      let enabled = this.usable.get(key);
      if (enabled === undefined) enabled = prop ? prop.enable === '1' : false;
      if (!enabled) { this.regionInside.delete(key); continue; }
      let inside = this.regionInside.get(key);
      if (!inside) { inside = new Set(); this.regionInside.set(key, inside); }
      for (const [hname, h] of heroes) {
        if (!h.alive) { if (inside.has(hname)) { inside.delete(hname); this.fireRegion(rname, rdata, 'leave', hname); } continue; }
        const b = rdata.box;
        const isIn = h.pos.x >= b[0] && h.pos.x <= b[3] && h.pos.y >= b[1] - 2 && h.pos.y <= b[4] + 2.5 && h.pos.z >= b[2] && h.pos.z <= b[5];
        const was = inside.has(hname);
        if (isIn && !was) { inside.add(hname); this.fireRegion(rname, rdata, 'enter', hname); }
        else if (!isIn && was) { inside.delete(hname); this.fireRegion(rname, rdata, 'leave', hname); }
      }
    }
    for (const bname of Object.keys(world.data.barriers)) {
      const key = bname.toLowerCase();
      if (this.barrierEnabled.get(key) === false) { this.barrierInside.delete(key); continue; }
      const bar = world.barrier(bname);
      const bl = world.data.barriers[Object.keys(world.data.barriers).find(k => k.toLowerCase() === key)!];
      if (!bar || !bl || !bl.points.length) continue;
      let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9, minZ = 1e9, maxZ = -1e9;
      for (const p of bl.points) {
        minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]);
        minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]);
        minZ = Math.min(minZ, p[2]); maxZ = Math.max(maxZ, p[2]);
      }
      let inside = this.barrierInside.get(key);
      if (!inside) { inside = new Set(); this.barrierInside.set(key, inside); }
      for (const [hname, h] of heroes) {
        if (!h.alive) continue;
        const near = h.pos.x >= minX - 0.85 && h.pos.x <= maxX + 0.85 && h.pos.z >= minZ - 0.85 && h.pos.z <= maxZ + 0.85 && h.pos.y >= minY - 1.2 && h.pos.y <= maxY + 2.4;
        const was = inside.has(hname);
        if (near && !was) { inside.add(hname); this.fireObject(bname, 'on_enter', [hname]); }
        else if (!near && was) { inside.delete(hname); this.fireObject(bname, 'on_leave', [hname]); }
      }
    }
  }

  private fireRegion(rname: string, rdata: any, phase: 'enter' | 'leave', hname: string) {
    if (phase === 'enter') {
      const cbEnter = this.callbacks.get(this.objKey(rname, 'on_enter'));
      const script = rdata.script ? this.resolveScript(rdata.script) : null;
      if (script) {
        const env = this.ensureScript(script);
        if (env) {
          if (this.vm.hasFunction(env, 'on_select')) { this.vm.call(env, 'on_select', [hname], rname); return; }
          if (this.vm.hasFunction(env, 'on_enter')) { this.vm.call(env, 'on_enter', [hname], rname); return; }
        }
      }
      if (cbEnter) this.fireCallback(cbEnter, [hname], rname);
      else this.fireObject(rname, 'on_enter', [hname]);
    } else {
      const cb = this.callbacks.get(this.objKey(rname, 'on_leave'));
      if (cb) this.fireCallback(cb, [hname], rname);
      else {
        this.fireObject(rname, 'on_leave', [hname]);
        this.fireObject(rname, 'on_leave_all', [hname]);
      }
    }
  }

  regenUsableList(): { name: string; pos: THREE.Vector3; label: string }[] {
    const out: { name: string; pos: THREE.Vector3; label: string }[] = [];
    if (!this.active) return out;
    for (const [pname, prop] of Object.entries<any>(this.game.world.data.props)) {
      if (prop.type !== 'geometry' || !prop.usable || !prop.script) continue;
      const key = pname.toLowerCase();
      if (this.usable.get(key) === false) continue;
      const pos = this.game.world.objectPos(pname);
      if (!pos || Math.abs(pos.y) > 500) continue;
      out.push({ name: this.game.world.nodeName(pname) ?? pname, pos, label: 'Использовать' });
    }
    for (const [obj, cb] of this.callbacks) {
      if (!obj.endsWith('|on_use') || !cb) continue;
      const name = obj.slice(0, -7);
      if (this.usable.get(name) === false) continue;
      if (out.some(o => o.name.toLowerCase() === name)) continue;
      const pos = this.posOf(name);
      if (pos) out.push({ name, pos, label: 'Использовать' });
    }
    return out;
  }

  nearestUsable(hero: any): { name: string; pos: THREE.Vector3; dist: number } | null {
    let best: { name: string; pos: THREE.Vector3; dist: number } | null = null;
    for (const u of this.regenUsableList()) {
      const dx = u.pos.x - hero.pos.x, dz = u.pos.z - hero.pos.z;
      if (Math.abs(u.pos.y - hero.pos.y) > 3.2) continue;
      const d = Math.hypot(dx, dz);
      if (d < 3.0 && (!best || d < best.dist)) best = { name: u.name, pos: u.pos, dist: d };
    }
    return best;
  }

  private updatePrompt() {
    if (this.movie || this.shopOpen) return;
    const hero = this.game.activeHero();
    if (!hero.alive) return;
    const u = this.nearestUsable(hero);
    if (u) this.game.ui.setPrompt('Использовать');
    else this.game.ui.setPrompt(null);
  }

  interact(heroName: string): boolean {
    if (!this.active) return false;
    const hero = this.heroObj(heroName);
    if (!hero) return false;
    const near = this.nearestUsable(hero);
    if (!near) return false;
    this.fireObject(near.name, 'on_use', [heroName]);
    return true;
  }

  onPickup(p: any, heroName: string): boolean {
    if (!this.active) return false;
    const objName = String(p.name ?? '');
    const low = objName.toLowerCase();
    this.pickupsByObj.set(low, p);
    let handled = false;
    const script = String(p.script ?? '').toLowerCase();
    const env = this.resolveScript(script);
    if (env) {
      const e = this.ensureScript(env);
      if (e && this.vm.hasFunction(e, 'on_pickup')) {
        this.vm.call(e, 'on_pickup', [heroName], objName);
        handled = true;
      }
    }
    const cb = this.callbacks.get(this.objKey(objName, 'on_pickup'));
    if (cb && cb.fn) {
      this.fireCallback(cb, [heroName], objName);
      handled = true;
    }
    if (!this.deletedObjects.has(low)) {
      const del = this.callbacks.get(this.objKey(objName, 'on_delete'));
      if (del && del.fn) {
        this.deletedObjects.add(low);
        this.fireCallback(del, [objName], objName);
      }
    }
    return handled;
  }

  onEnemyDeath(enemy: any): boolean {
    if (!this.active) return false;
    const selfName = enemy.luaName ?? this.objByEnemy.get(enemy) ?? String(enemy.respawnName ?? '');
    if (enemy.respawnName) this.respawnKilledPos.set(enemy.respawnName.toLowerCase(), [enemy.pos.x, enemy.pos.y, enemy.pos.z]);
    let handled = false;
    const respawnKey = String(enemy.respawnName ?? '').toLowerCase();
    if (respawnKey) {
      const cb = this.respawnCbs.get(`${respawnKey}|on_death`);
      if (cb) { handled = true; this.fireCallback(cb, [selfName], selfName); }
    }
    const deathCb = this.callbacks.get(this.objKey(selfName, 'on_death'));
    if (deathCb) { handled = true; this.fireCallback(deathCb, [selfName], selfName); }
    else {
      const script = this.scriptForObject(selfName);
      if (script) {
        const env = this.ensureScript(script);
        if (env && this.vm.hasFunction(env, 'on_death')) { this.vm.call(env, 'on_death', [selfName], selfName); handled = true; }
      }
    }
    const objCb = this.callbacks.get(this.objKey(selfName, 'on_delete'));
    if (objCb) { handled = true; this.fireCallback(objCb, [selfName], selfName); }
    else if (this.scriptForObject(selfName)) {
      const r = this.fireObject(selfName, 'on_delete', [selfName]);
      if (r !== undefined) handled = true;
    }
    if (respawnKey) {
      const alive = this.game.enemies.filter((e: any) => e.alive && e.respawnName === respawnKey).length;
      const pending = this.game.pendingSpawns.get(respawnKey) ?? 0;
      if (alive === 0 && pending === 0) {
        const cb = this.respawnCbs.get(`${respawnKey}|on_all_monster_die`);
        if (cb) this.fireCallback(cb, [respawnKey], respawnKey);
        this.fireObject(respawnKey, 'on_all_monster_die', []);
      }
    }
    return handled;
  }

  // ---------- movies and dialogs ----------

  private showMovieDialog(movieName: string) {
    const texts = this.game.texts;
    const secs = texts.phrasesBySection ?? {};
    const norm = movieName.toLowerCase();
    const pages: { portrait: string; name: string; text: string }[] = [];
    const speakerInfo = (who: string): { name: string; portrait: string } => {
      const low = who.toLowerCase();
      if (low.includes('fafnir')) return { name: 'Фафнир', portrait: 'game/ui/fafnir.png' };
      if (low.includes('thorvald')) return { name: 'Торвальд', portrait: 'game/ui/thorvald.png' };
      if (low.includes('sly')) return { name: 'Слай', portrait: 'game/ui/sly.png' };
      if (low.includes('author')) return { name: 'Летопись', portrait: 'game/ui/scroll.png' };
      return { name: who, portrait: 'game/ui/scroll.png' };
    };
    for (const [k, v] of Object.entries<any>(secs)) {
      if (k.toLowerCase() === norm) {
        for (const [who, ch] of Object.entries<any>(v)) {
          const info = speakerInfo(who);
          for (const t of Object.values<string>(ch)) {
            const clean = String(t).replace(/<[^>]+>/g, '').trim();
            if (clean) pages.push({ portrait: info.portrait, name: info.name, text: clean });
          }
        }
        break;
      }
    }
    if (pages.length) {
      this.game.ui.showDialog(pages, () => { this.movieSkipByAdvance(); });
      if (this.movie) this.movie.autoAt = performance.now() + Math.max(9000, pages.length * 2600);
    } else {
      this.game.ui.setPrompt(null);
    }
  }

  private movieCaption(name: string): string {
    const low = name.toLowerCase();
    if (low === 'intro' || low.startsWith('intro')) return 'Пролог';
    return 'Сцена';
  }

  private startMoviePlayback() {
    const m = this.movie;
    if (!m || m.started) return;
    m.started = true;
    m.autoAt = performance.now() + 6000;
    this.showMovieDialog(m.name);
    const low = m.name.toLowerCase();
    if (low === 'sly_give_axe') this.moveHiddenItem('axe1', 1.6);
    if (low === 'sly_give_staff') this.moveHiddenItem('staff1', 1.6);
    if (low === 'scene3') this.movieSpawnSpiders();
    if (low === 'scene10') this.movieSpawnScene10();
    if (low === 'scene27') this.movieBossSpawn();
  }

  private moveHiddenItem(objName: string, dist: number) {
    const hero = this.game.heroes[this.game.active === 'fafnir' ? 'fafnir' : 'thorvald'];
    const pick = this.pickupsByObj.get(objName.toLowerCase());
    const rx = Math.sin(hero.yaw), rz = Math.cos(hero.yaw);
    const x = hero.pos.x + rx * dist, z = hero.pos.z + rz * dist;
    const y = this.game.world.collision.trisCount > 0 ? this.game.groundAt(x, z, hero.pos.y + 2.5, 0.35) : hero.pos.y;
    if (pick) {
      pick.pos.set(x, y + 0.45, z);
      pick.root.position.copy(pick.pos);
      pick.root.visible = true;
      pick.taken = false;
    } else {
      this.createItemAtLua('axe', objName, x, y + 0.45, z);
     }
  }

  private createItemAtLua(script: string, name: string, x: number, y: number, z: number) {
    const g = this.game;
    const p = createPickup(script.toLowerCase(), name, new THREE.Vector3(x, y, z));
    g.pickups.push(p);
    g.world.scene.add(p.root);
    this.pickupsByObj.set(name.toLowerCase(), p);
    return name;
  }

  private movieSpawnSpiders() {
    const f = this.game.heroes.fafnir;
    const base = f.pos.clone();
    for (const nm of ['spider', 'spider2']) {
      const off = nm === 'spider' ? [-3.2, 0, -2.4] : [3.0, 0, -2.6];
      void this.spawnEnemyNamed('spider', nm, new THREE.Vector3(base.x + off[0], base.y + 0.3, base.z + off[2]));
    }
  }

  private movieSpawnScene10() {
    const h = this.game.heroes.thorvald;
    const base = h.pos.clone();
    const names = ['Scene10.triton_warrior', 'Scene10.triton_warrior2'];
    names.forEach((nm, i) => {
      void this.spawnEnemyNamed('triton_warrior', nm, new THREE.Vector3(base.x + 4 + i * 1.8, base.y + 0.3, base.z - 3.5));
    });
  }

  private movieBossSpawn() {
    void this.spawnEnemyNamed('spider_boss', 'spider_boss', new THREE.Vector3(413, 0, 213)).then((e: any) => {
      this.game.boss = e;
      this.game.ui.setBoss('Королева пауков', 1);
    });
  }

  private finishMovie(skip: boolean) {
    const m = this.movie;
    if (!m || m.finished) return;
    m.finished = true;
    this.movie = null;
    this.game.ui.setCinematic?.(false);
    this.game.ui.closeDialog();
    const onStop = m.callbacks['on_stop'];
    const onEnd = m.callbacks['on_end_playing'];
    const onEscape = m.callbacks['on_escape'];
    if (skip && onEscape && onEscape.fn) {
      this.fireCallback(onEscape, [], null);
      if (onEnd && onEnd.fn) this.fireCallback(onEnd, [], null);
      return;
    }
    if (onStop && onStop.fn) this.fireCallback(onStop, [], null);
    if (onEnd && onEnd.fn) this.fireCallback(onEnd, [], null);
  }

  skipMovie(): boolean {
    if (!this.movie) return false;
    if (!this.movie.started) this.startMoviePlayback();
    this.finishMovie(true);
    return true;
  }

  movieSkipByAdvance() {
    if (this.movie) this.finishMovie(false);
  }

  isCinematic(): boolean {
    return !!this.movie;
  }

  advanceDialog(): boolean {
    if (this.movie) {
      this.movieSkipByAdvance();
      return true;
    }
    return false;
  }

  // ---------- host API ----------

  private registerHosts() {
    const h = (name: string, fn: (args: LuaValue[]) => any) => this.vm.installHost(name, (args) => fn(args));
    const num = (v: any, d = 0) => {
      if (typeof v === 'number') return v;
      if (typeof v === 'string') { const n = parseFloat(v); return Number.isNaN(n) ? d : n; }
      if (typeof v === 'boolean') return v ? 1 : 0;
      return d;
    };
    const str = (v: any) => v === null || v === undefined ? '' : String(v);
    const truthy = (v: any) => {
      if (typeof v === 'string') return v !== '' && v !== '0' && v.toLowerCase() !== 'false' && v.toLowerCase() !== 'nil';
      return !!v;
    };
    const g = this.game;

    h('using', (a) => {
      const cur = this.vm.currentEnv();
      if (!cur) return 0;
      this.vm.setEnvVar(cur, '__using', 1);
      const ok = this.includeModule(str(a[0]), cur);
      void ok;
      return 0;
    });

    h('dbg_log', (a) => { if (a.length) console.debug('[lua]', ...a.map(str)); return 0; });

    h('script_set_timeout', (a) => {
      const fn = str(a[0]);
      const t = num(a[1], 0);
      const env = this.vm.currentEnv();
      if (!fn || !env) return 0;
      this.timers = this.timers.filter(x => !(x.fn === fn && x.env === env));
      const self = this.vm.getEnvVar(env, 'self');
      this.timers.push({ fn, env, self: self === null ? null : String(self), at: performance.now() + Math.max(0, t) * 1000 });
      return 0;
    });
    h('script_disable_timeout', (a) => {
      const fn = str(a[0]);
      const env = this.vm.currentEnv();
      this.timers = this.timers.filter(x => !(x.fn === fn && (!env || x.env === env)));
      return 0;
    });

    h('gm_set_var', (a) => {
      this.vars.set(str(a[0]).toLowerCase(), a[1] === undefined ? null : a[1]);
      return 0;
    });
    h('gm_get_var', (a) => {
      const k = str(a[0]).toLowerCase();
      if (this.vars.has(k)) return this.vars.get(k) as any;
      return a.length > 1 ? a[1] : 0;
    });
    h('gm_run', (a) => { this.gmRun(str(a[0])); return 0; });
    h('gm_stop', (a) => { this.gmStop(str(a[0])); return 0; });
    h('gm_enable', (a) => { this.gmEnable(str(a[0]), a.length > 1 ? str(a[1]) : undefined); return 0; });
    h('gm_disable', (a) => { this.gmDisable(str(a[0]), a.length > 1 ? str(a[1]) : undefined); return 0; });
    h('gm_is_enabled', (a) => {
      const key = str(a[0]).toLowerCase();
      const st = this.groups.get(key);
      if (!st) return 0;
      if (a.length > 1) {
        const en = st.enabled[str(a[1]).toLowerCase()];
        return st.active && en !== false ? 1 : 0;
      }
      return st.active ? 1 : 0;
    });
    h('gm_is_started', (a) => {
      const st = this.groups.get(str(a[0]).toLowerCase());
      return st && st.active ? 1 : 0;
    });
    h('gm_resume', (a) => {
      const key = str(a[0]).toLowerCase();
      const st = this.groups.get(key);
      if (st) {
        for (const ev of st.def.events) if (ev.method === 'onresume') this.callEvent(st, ev, []);
        if (st.active) return 0;
        // fall back to onstart if group wasn't active
        for (const ev of st.def.events) if (ev.method === 'onstart') this.callEvent(st, ev, []);
        return 0;
      }
      if (key === 'hero_thorvald' || key === 'hero_fafnir') this.setActiveHeroFromLua(key === 'hero_thorvald' ? 'Thorvald' : 'Fafnir');
      return 0;
    });
    h('gm_lower_priority', () => 0);
    h('gm_prevent_event', () => 0);
    h('gm_disable_input', () => 0);
    h('gm_reload_keys', () => 0);
    h('gm_user_input_enable', (a) => { this.inputEnabled = truthy(a[0]); if (!this.inputEnabled) g.keys.clear(); return 0; });
    h('gm_key_pressed', () => 0);
    h('gm_restart', () => { g.restartLevel(); return 0; });
    h('gm_restart_level', () => { g.restartLevel(); return 0; });
    h('gm_get_text', (a) => this.luaText(str(a[0]), str(a[1]), str(a[2])));
    h('gm_SetLevelFolder', () => 0);
    h('gm_server_init', () => 0);
    h('gm_server_release', () => 0);
    h('servers_release', () => 0);
    h('gm_savegame', () => { g.saveGame(true); return 0; });
    h('gm_loadgame', () => 0);
    h('gm_save_exists', () => 0);
    h('gm_save_getcaption', () => '');
    h('gm_restart_level', () => 0);
    h('gm_getcfgvalue', (a) => a[1] ?? 0);
    h('gm_getcfgvalue_default', (a) => a[1] ?? 0);
    h('gm_setcfgvalue', () => 0);
    h('gm_get_profile', () => '');
    h('gm_get_profiles_count', () => 1);
    h('gm_get_selected_profile', () => 0);
    h('gm_select_profile', () => 0);

    // objectives
    h('objective_show_bis', (a) => {
      const id = str(a[0]);
      if (this.objectiveDone.has(id)) return 0;
      if (this.objectiveShown.includes(id)) return 0;
      this.objectiveShown.push(id);
      this.currentObjective = id;
      this.syncObjective();
      g.ui.toast('Новое задание: ' + this.objName(id));
      return 1;
    });
    h('objective_complete_bis', (a) => {
      const id = str(a[0]);
      if (this.objectiveDone.has(id)) return 0;
      if (!this.objectiveShown.includes(id)) this.objectiveShown.push(id);
      this.objectiveDone.add(id);
      g.ui.toast('Задание выполнено: ' + this.objName(id));
      if (this.currentObjective === id) {
        const remaining = this.objectiveShown.filter(x => !this.objectiveDone.has(x));
        this.currentObjective = remaining.length ? remaining[remaining.length - 1] : '';
      }
      this.syncObjective();
      return 1;
    });
    h('objective_get_name', (a) => this.objName(str(a[0])));
    h('objective_get_desc', (a) => this.objDesc(str(a[0])));
    h('objective_get_state', (a) => {
      const id = str(a[0]);
      if (this.objectiveDone.has(id)) return 2;
      if (this.objectiveShown.includes(id)) return 1;
      return 0;
    });
    h('objective_get_pos', (a) => {
      const pos = this.objPos(str(a[0]));
      return pos ? [pos.x, pos.y, pos.z] : [0, 0, 0];
    });
    h('objective_get', () => this.currentObjective);
    h('objective_get_parent', () => '');
    h('objectives_clear', () => { this.objectiveShown = []; this.objectiveDone.clear(); this.currentObjective = ''; this.syncObjective(); return 0; });

    // text / dialog
    h('dlg_load', () => this.dlgCounter++);
    h('dlg_terminate', (a) => { if (num(a[0], 0) === 0) return 0; return 0; });
    h('dlg_domodal', () => 0);
    h('dlg_ddx', (a) => {
      const field = str(a[1]);
      if (field.toLowerCase() === 'portrait') return 0;
      if (field.toLowerCase() === 'text' || field.toLowerCase() === 'phrase2' || field.toLowerCase() === 'text1' || field.toLowerCase() === 'text2') {
        this.lastDialogText = str(a[2]).replace(/<[^>]+>/g, '').trim();
      }
      return 0;
    });
    h('dlg_ddx_int', () => 0);
    h('dlg_setiprop', (a) => {
      if (str(a[1]).toLowerCase() === 'portrait' && str(a[2]).toLowerCase() === 'normal') this.dialogSpeaker = str(a[3]);
      return 0;
    });
    h('dlg_getiprop', () => 0);
    h('dlg_get_pathname', () => '');
    h('dlg_tree_additem', () => 0);
    h('dlg_tree_getselection', () => 0);
    h('dlg_tree_scrolldown', () => 0);
    h('dlg_tree_scrollup', () => 0);
    h('dlg_tree_setdata', () => 0);
    h('scene_show_text', (a) => {
      if (this.movie) return 0;
      const text = str(a[0]).replace(/<[^>]+>/g, '').trim();
      const speaker = this.dialogSpeaker || 'Thorvald';
      const portrait = speaker.toLowerCase().includes('fafnir') ? 'game/ui/fafnir.png' : 'game/ui/thorvald.png';
      const name = speaker.toLowerCase().includes('fafnir') ? 'Фафнир' : 'Торвальд';
      g.ui.showDialog([{ portrait, name, text }]);
      this.luaDialog = { speaker, text, hideAt: performance.now() + 4500 };
      return 0;
    });
    h('scene_hide_text', () => {
      if (!this.movie) g.ui.closeDialog();
      this.luaDialog = null;
      return 0;
    });
    h('scene_show_stripes', () => 0);
    h('scene_hide_stripes', () => 0);
    h('show_stripes', () => 0);
    h('hide_stripes', () => 0);
    h('scene_apply_posteffect', (a) => {
      const eff = str(a[0]).toLowerCase();
      if (eff === 'fade') {
        const toDark = num(a[2], 0) >= 1;
        if (num(a[1], 0) <= 0.01 || toDark) g.ui.fade(toDark && num(a[3], 1) >= 1 ? false : false);
      }
      return 0;
    });
    h('scene_add_score', (a) => { g.gold += Math.round(num(a[0], 0)); this.scores.score = g.gold; g.updateStats(); return 0; });
    h('scene_get_score', () => g.gold);
    h('scene_reset_score', () => { g.gold = 0; g.updateStats(); return 0; });
    h('scene_add_crystals', (a) => { g.crystals += Math.round(num(a[0], 0)); g.updateStats(); return 0; });
    h('scene_get_crystals', () => g.crystals);
    h('scene_get_warning_level', () => 0);
    h('scene_delete_all_by_type', (a) => {
      const t = str(a[0]).toLowerCase();
      for (const e of g.enemies) {
        if (!e.alive) continue;
        if (e.kind.toLowerCase() === t || (e.luaName || '').toLowerCase().includes(t)) g.applyDamage(e, 99999, g.activeHero());
      }
      return 0;
    });
    h('scene_selected_object', () => '');
    h('scene_get_current_pvs', () => '');
    h('scene_load', () => 0);
    h('scene_action', () => 0);
    h('scene_clear_restore_info', () => 0);
    h('show_loading_screen', () => 0);

    // sound
    h('create_sound', (a) => {
      const snd = str(a[3]);
      const s = snd.toLowerCase();
      if (s.includes('coin') || s.includes('money')) g.audio.sfx('coin1', 0.45, 1);
      else if (s.includes('lever')) g.audio.sfx('lever', 0.5, 1);
      else if (s.includes('crystal')) g.audio.sfx('crystal1', 0.45, 1);
      return 0;
    });
    h('sound_play', (a) => { const s = str(a[0]).toLowerCase(); if (s.includes('coin')) g.audio.sfx('coin1', 0.45, 1); return 0; });
    h('play_sound', (a) => { const s = str(a[0]).toLowerCase(); if (s.includes('coin')) g.audio.sfx('coin1', 0.45, 1); return 0; });
    h('sound_stop', () => 0);
    h('sound_length', () => 0);
    h('sound_set_sound', () => 0);
    h('sound_set_params', () => 0);
    h('music_reset', () => { return 0; });
    h('music_set_level', (a) => { const s = str(a[0]).toLowerCase(); const m = s.match(/level(\d)/); if (m) g.playMusicSafe?.(`level${m[1]}`); return 0; });
    h('music_set_action', () => { g.musicActionName = 'action'; return 0; });
    h('music_set_boss', () => { g.musicBossName = 'action_boss'; return 0; });
    h('music_force_explore', () => 0);

    // movies
    h('play_movie', (a) => {
      const name = str(a[0]);
      const cb = str(a[1]);
      const env = this.vm.currentEnv();
      this.movie = {
        name,
        callbacks: {
          on_stop: cb ? { fn: cb, env } : null,
          on_end_playing: { fn: 'stop_playing_movie', env },
          on_escape: null,
        },
        special: false,
        started: false,
        finished: false,
        autoAt: 0,
      };
      this.startMoviePlayback();
      const skip = num(a[2], 0);
      void skip;
      return 0;
    });
    h('play_special_movie', (a) => {
      const name = str(a[0]);
      const cb = str(a[1]);
      const env = this.vm.currentEnv();
      this.movie = {
        name,
        callbacks: { on_stop: cb ? { fn: cb, env } : null },
        special: true,
        started: false,
        finished: false,
        autoAt: 0,
      };
      this.startMoviePlayback();
      return 0;
    });
    h('cinema_selectmovie', (a) => {
      if (!this.movie) {
        this.movie = { name: str(a[0]), callbacks: {}, special: false, started: false, finished: false, autoAt: 0 };
      } else {
        this.movie.name = str(a[0]);
      }
      return 0;
    });
    h('cinema_setcallback', (a) => {
      if (!this.movie) return 0;
      const ev = str(a[0]).toLowerCase();
      const fn = str(a[1]);
      const env = this.vm.currentEnv();
      this.movie.callbacks[ev] = fn ? { fn, env } : null;
      return 0;
    });
    h('cinema_play', () => { this.startMoviePlayback(); return 0; });
    h('cinema_stop', () => { if (this.movie) this.movie.finished = true; this.movie = null; g.ui.closeDialog(); g.ui.setCinematic?.(false); return 0; });
    h('cinema_setplaymode', () => 0);
    h('cinema_setaskmode', () => 0);
    h('restore_camera', () => 0);
    h('camera_set_mode', (a) => { const who = str(a[1]); if (who) this.setActiveHeroFromLua(who); return 0; });
    h('camera_get_mode', () => 1);
    h('camera_can_switch', () => (this.movie ? 0 : 1));
    h('camera_set_fov', () => 0);
    h('camera_get_fov', () => 48);
    h('camera_get_pos', () => [g.camera.position.x, g.camera.position.y, g.camera.position.z]);
    h('fadehalf', () => 0);
    h('fadefull', () => 0);
    h('starting_fade', () => 0);
    h('just_stop_movie', () => 0);
    h('unfreeze_input', () => { this.inputEnabled = true; return 0; });

    // characters
    const charFrom = (who: any) => this.heroObj(str(who));
    h('character_giveweapon', (a) => {
      const who = str(a[0]);
      const w = str(a[1]).toLowerCase();
      const hero = charFrom(who);
      if (hero) {
        const map: Record<string, any> = { axe: 'axe', staff: 'staff', hammer: 'club', club: 'club', sword: 'axe' };
        if (w.includes('tomato') || w.includes('carrot') || w.includes('chicken') || w.includes('rifle') || w.includes('gun') || w.includes('fast_stuff') || w === 'kite') hero.weapon = 'fire';
        else hero.weapon = map[w] ?? 'axe';
        if (who.toLowerCase() === 'fafnir' && (w === 'staff' || w === 'hammer')) hero.weapon = 'staff';
        if (who.toLowerCase() === 'thorvald' && w === 'staff') hero.weapon = 'staff';
        g.updateHeroCards(true);
      }
      return 0;
    });
    h('character_removeweapon', (a) => {
      const hero = charFrom(a[0]);
      if (hero && str(a[1]).toLowerCase() !== '') hero.weapon = 'none';
      g.updateHeroCards(true);
      return 0;
    });
    h('character_haveweapon', (a) => {
      const hero = charFrom(a[0]);
      const w = str(a[1]).toLowerCase();
      if (!hero) return 0;
      if (w === 'axe' && hero.weapon === 'axe') return 1;
      if (w === 'staff' && hero.weapon === 'staff') return 1;
      if (w === 'hammer' && hero.weapon === 'club') return 1;
      return 0;
    });
    h('character_has_weapon', (a) => {
      const hero = charFrom(a[0]);
      return hero && hero.weapon !== 'none' ? 1 : 0;
    });
    h('character_getweapon', (a) => {
      const hero = charFrom(a[0]);
      return hero ? hero.weapon : 'none';
    });
    h('character_get_weapons', () => '');
    h('character_use_weapon', () => 0);
    h('character_set_weapon_effect', () => 0);
    h('character_try_use', (a) => {
      const who = str(a[0]);
      const hero = charFrom(who);
      return hero && hero.alive ? 1 : 0;
    });
    h('character_try_push', (a) => {
      const who = str(a[0]).toLowerCase();
      return who === 'thorvald' ? 1 : 0;
    });
    h('character_setmode', (a) => {
      const who = str(a[0]);
      const mode = num(a[1], 0);
      if (who.toLowerCase() === 'thorvald' || who.toLowerCase() === 'fafnir') {
        if (mode === 0) this.setActiveHeroFromLua(who);
      }
      return 0;
    });
    h('character_getmode', (a) => {
      const who = str(a[0]).toLowerCase();
      return g.active === who ? 0 : 1;
    });
    h('character_setfriend', (a) => {
      const who = str(a[0]).toLowerCase();
      const target = str(a[1]);
      if (who === 'thorvald' || who === 'fafnir') {
        g.luaFollow = target !== '';
      }
      return 0;
    });
    h('character_setgraph', (a) => {
      const who = str(a[0]);
      const low = who.toLowerCase();
      const enemy = this.enemiesByObj.get(low);
      if (enemy) { enemy.graphActive = true; }
      return 0;
    });
    h('character_get_visibility', () => 1);
    h('character_set_visibility', (a) => {
      const who = str(a[0]);
      const vis = num(a[1], 1);
      const hero = charFrom(who);
      if (hero) {
        hero.root.visible = vis > 0.01;
        hero.luaVisibility = vis;
      }
      return 0;
    });
    h('character_get_health', (a) => { const hero = charFrom(a[0]); return hero ? hero.hp : 0; });
    h('character_get_health_max', (a) => { const hero = charFrom(a[0]); return hero ? hero.maxHp : 0; });
    h('character_givehealth', (a) => {
      const hero = charFrom(a[0]);
      if (hero) { hero.hp = Math.min(hero.maxHp, hero.hp + num(a[1], 1)); g.updateHeroCards(true); }
      return 0;
    });
    h('character_immortal', () => 0);
    h('character_kill', (a) => {
      const hero = charFrom(a[0]);
      if (hero && hero.alive) g.applyDamage(hero, 99999, { pos: hero.pos.clone(), id: 0 } as any);
      return 0;
    });
    h('character_limit_fall_speed', () => 0);
    h('character_reset_animation', () => 0);
    h('character_set_animation', () => 0);
    h('character_set_visibility', () => 0);
    h('character_enable_effect', () => 0);
    h('character_is_effect_enabled', () => 0);
    h('character_addammo', () => 0);
    h('character_get_water_threat', () => 0);
    h('character_strike', () => 0);
    h('character_text_read', (a) => {
      const who = str(a[0]);
      const ns = str(a[1]);
      const id = str(a[2]);
      const text = this.luaText(ns, who, id) || this.luaText('Default', who, id);
      if (text) {
        const speaker = who.toLowerCase() === 'fafnir' ? 'Фафнир' : 'Торвальд';
        const portrait = who.toLowerCase() === 'fafnir' ? 'game/ui/fafnir.png' : 'game/ui/thorvald.png';
        g.ui.showDialog([{ portrait, name: speaker, text }]);
      }
      return 0;
    });
    h('character_appear', (a) => {
      const name = str(a[0]).toLowerCase();
      const x = num(a[3], 0), y = num(a[4], 0), z = num(a[5], 0);
      g.moveSly(x, z);
      const sly = g.sly;
      sly.pos.set(x, y - 0.6, z);
      sly.root.position.copy(sly.pos);
      sly.root.visible = true;
      this.chars.set(name, { pos: sly.pos, root: sly.root, fighter: sly });
      const selfName = name;
      this.timers.push({ fn: '', env: '', self: null, at: 0 });
      this.timers.pop();
      setTimeout(() => { if (this.active) this.fireObject(selfName, 'apear_effect', []); }, 600);
      return 0;
    });
    h('character_disapear', (a) => {
      const name = str(a[0]).toLowerCase();
      if (name === 'sly' || this.chars.has(name)) {
        g.sly.root.visible = false;
      }
      return 0;
    });

    // objects
    const objectsPos = (name: string) => this.posOf(name);
    h('object_get_pos', (a) => {
      const p = objectsPos(str(a[0])) ?? new THREE.Vector3(0, 0, 0);
      if (a.length > 1) {
        const c = Math.floor(num(a[1], 0));
        if (c === 0) return p.x;
        if (c === 1) return p.y;
        if (c === 2) return p.z;
        if (c === 3) return 0;
        return 0;
      }
      return [p.x, p.y, p.z];
    });
    h('object_get_coords', (a) => {
      const p = objectsPos(str(a[0])) ?? new THREE.Vector3(0, 0, 0);
      return [p.x, p.y, p.z];
    });
    h('object_set_pos', (a) => {
      const name = str(a[0]);
      const x = num(a[1], 0), y = num(a[2], 0), z = num(a[3], 0);
      const hero = this.heroObj(name);
      if (hero && hero.pos) {
        hero.pos.set(x, y, z); hero.root.position.copy(hero.pos); hero.vy = 0; hero.grounded = true;
      } else {
        const pick = this.pickupsByObj.get(name.toLowerCase());
        if (pick) {
          pick.pos.set(x, y, z);
          pick.root.position.copy(pick.pos);
          if (y > -500) { pick.root.visible = !pick.taken; }
        }
      }
      this.setAttrRaw(name, 'origin.x', x);
      this.setAttrRaw(name, 'origin.y', y);
      this.setAttrRaw(name, 'origin.z', z);
      g.world.moveObjectTo(name, x, y, z);
      return 0;
    });
    h('object_set_pos_L6', (a) => 0);
    h('object_get_attr', (a) => this.getAttr(str(a[0]), str(a[1]), a.length > 2 ? a[2] : 0));
    h('object_set_attr', (a) => { this.setAttr(str(a[0]), str(a[1]), a[2] === undefined ? null : a[2]); return 0; });
    h('object_get_local_var', (a) => {
      const k = this.objKey(str(a[0]), 'lv:' + str(a[1]));
      if (this.localVars.has(k)) return this.localVars.get(k) as any;
      const prop = g.world.prop(str(a[0]));
      if (prop) {
        const key = str(a[1]).toLowerCase();
        if (key === 'anim' && prop.anim) return String(prop.anim);
        if ((key === 'items_count' || key === 'item_count') && Array.isArray(prop.items)) return prop.items.length;
        if (key.startsWith('item_') && Array.isArray(prop.items)) {
          const idx = parseInt(key.slice(5), 10);
          const it = prop.items.find((x: any) => Number(x.n) === idx) ?? prop.items[idx];
          if (it) return String(it.item);
        }
        if ((key === 'namespace' || key === 'char' || key === 'id') && prop[key]) return String(prop[key]);
      }
      return a.length > 2 ? a[2] : 0;
    });
    h('object_set_local_var', (a) => {
      const k = this.objKey(str(a[0]), 'lv:' + str(a[1]));
      this.localVars.set(k, a[2] === undefined ? null : a[2]);
      return 0;
    });
    h('object_set_callback', (a) => {
      const obj = this.resolveObjectName(str(a[0]));
      const ev = str(a[1]);
      const fn = str(a[2]);
      const k = this.objKey(obj, ev);
      if (!fn) this.callbacks.delete(k);
      else this.callbacks.set(k, { fn, env: this.vm.currentEnv() });
      return 0;
    });
    h('object_set_custom_action', (a) => {
      const k = this.objKey(str(a[0]), 'act:' + str(a[1]));
      const fn = str(a[2]);
      if (!fn) this.customActions.delete(k);
      else this.customActions.set(k, { fn, env: this.vm.currentEnv() });
      return 0;
    });
    h('object_remove_custom_action', (a) => { this.customActions.delete(this.objKey(str(a[0]), 'act:' + str(a[1]))); return 0; });
    h('object_call_custom_action', (a) => {
      const obj = str(a[0]);
      const act = str(a[1]);
      const cb = this.customActions.get(this.objKey(obj, 'act:' + act));
      if (cb) {
        this.includeModule(cb.env, cb.env);
        this.fireCallback(cb, [str(a[2])], obj);
      }
      return 0;
    });
    h('object_enable_use', (a) => {
      const name = str(a[0]);
      this.usable.set(name.toLowerCase(), true);
      this.vm.setEnvVar(name.toLowerCase(), 'use', 1);
      return 0;
    });
    h('object_disable_use', (a) => {
      const name = str(a[0]);
      this.usable.set(name.toLowerCase(), false);
      return 0;
    });
    h('object_delete', (a) => {
      const name = str(a[0]);
      const low = name.toLowerCase();
      const enemy = this.enemiesByObj.get(low);
      if (enemy) {
        enemy.alive = false;
        enemy.root.visible = false;
        this.enemiesByObj.delete(low);
        this.objByEnemy.delete(enemy);
      }
      const pick = this.pickupsByObj.get(low);
      if (pick) {
        pick.taken = true;
        pick.root.visible = false;
      }
      const hero = this.heroObj(name);
      if (hero && hero.root) hero.root.visible = false;
      if (low === 'sly') g.sly.root.visible = false;
      const prop = g.world.prop(name);
      if (prop?.type === 'Barrier' || g.world.data.barriers[low]) {
        g.world.setBarrier(name, false);
        this.barrierEnabled.set(low, false);
      }
      g.world.hideObject(name, true);
      g.world.removeObject(name);
      if (!this.deletedObjects.has(low)) {
        this.deletedObjects.add(low);
        this.fireObject(name, 'on_delete', []);
      }
      return 0;
    });
    h('object_get_hor_distance', (a) => {
      const p1 = objectsPos(str(a[0])), p2 = objectsPos(str(a[1]));
      if (!p1 || !p2) return 0;
      return Math.hypot(p1.x - p2.x, p1.z - p2.z);
    });
    h('object_get_hor_size', () => 1);
    h('object_get_bbox', (a) => {
      const p = objectsPos(str(a[0])) ?? new THREE.Vector3();
      return [p.x - 1, p.y - 1, p.z - 1, p.x + 1, p.y + 1, p.z + 1];
    });
    h('is_objects_intersected', (a) => this.objectsIntersect(str(a[0]), str(a[1])));
    h('is_complete_inside', (a) => this.objectsIntersect(str(a[0]), str(a[1])));
    h('object_getparent', () => '');
    h('object_setparent', () => 0);
    h('object_create', (a) => {
      const name = str(a[0]);
      const x = num(a[2], 0), y = num(a[3], 0), z = num(a[4], 0);
      const p = new THREE.Vector3(x, y, z);
      this.posOverride = this.posOverride ?? new Map();
      this.posOverride.set(name.toLowerCase(), p);
      return name;
    });
    h('object_move_to', () => 0);
    h('object_face_to', () => 0);
    h('object_physics_ignore_collision', () => 0);
    h('object_physics_enable_update', () => 0);
    h('object_physics_set_force', () => 0);
    h('object_physics_transparent_for_raycast', () => 0);
    h('object_push_render_param', () => 0);
    h('object_attach_effect', () => 0);
    h('create_ray', () => 0);
    h('object_action', (a) => {
      const who = str(a[0]);
      const action = str(a[1]).toLowerCase();
      if (action === 'use') {
        this.fireObject(who, 'on_use', [str(a[2])]);
        return 0;
      }
      if (action === 'acquire_weapon') {
        const cb = this.callbacks.get(this.objKey(who, 'on_weapon_acquired'));
        if (cb) {
          setTimeout(() => { if (this.active) this.fireCallback(cb, [], who); }, 900);
        }
        if (who.toLowerCase() === 'thorvald' || who.toLowerCase() === 'fafnir') {
          const hero = this.heroObj(who);
          if (hero) hero.attackCd = 1.0;
        }
      }
      return 0;
    });
    h('object_animation_start', (a) => {
      const name = str(a[0]);
      const low = name.toLowerCase();
      const enemy = this.enemiesByObj.get(low);
      if (enemy) return 0;
      const dur = 0.5;
      this.anims.set(low, { dir: 1, t: 0, dur });
      this.fireObject(name, 'on_animation_start', []);
      return 0;
    });
    h('object_animation_start_reverse', (a) => {
      const name = str(a[0]);
      const dur = 0.5;
      this.anims.set(name.toLowerCase(), { dir: -1, t: 0, dur });
      this.fireObject(name, 'on_animation_start', []);
      return 0;
    });
    h('object_animation_stop', (a) => { this.anims.delete(str(a[0]).toLowerCase()); return 0; });
    h('object_animation_reset_pos', (a) => {
      const name = str(a[0]);
      this.anims.delete(name.toLowerCase());
      this.localVars.set(this.objKey(name, 'animpos'), num(a[1], 0));
      return 0;
    });
    h('object_animation_set_speed', () => 0);
    h('object_animation_at_end', (a) => { if (a[0]) this.fireObject(str(a[0]), 'on_animation_end', []); return 0; });
    h('object_animation_at_start', (a) => { if (a[0]) this.fireObject(str(a[0]), 'on_animation_start', []); return 0; });
    h('object_set_callback', (a) => {
      const obj = this.resolveObjectName(str(a[0]));
      const ev = str(a[1]);
      const fn = str(a[2]);
      const k = this.objKey(obj, ev);
      if (!fn) this.callbacks.delete(k);
      else this.callbacks.set(k, { fn, env: this.vm.currentEnv() });
      return 0;
    });
    h('barrier_set_crate_only', () => 0);
    h('create_special_effect', () => 0);
    h('apply_effect', () => 0);
    h('create_sceneskin', () => '');
    h('sceneskin_set_animation', () => 0);
    h('skin_animation', () => 0);
    h('item_set_special_effect', (a) => {
      const eff = str(a[1]).toLowerCase();
      if (eff.includes('money')) g.audio.sfx('coin2', 0.4, 1.05);
      else if (eff.includes('key')) g.audio.sfx('key', 0.55, 1);
      else if (eff.includes('crystal')) g.audio.sfx('crystal1', 0.45, 1);
      return 0;
    });

    // items
    const createItemAt = (script: string, name: string, x: number, y: number, z: number) => {
      const objName = name || `${script}#${this.itemCounter++}`;
      const low = objName.toLowerCase();
      const existing = this.pickupsByObj.get(low);
      if (existing && !existing.taken) return objName;
      const pos = new THREE.Vector3(x, y, z);
      if (g.world.collision.trisCount > 0) {
        const gy = g.groundAt(x, z, y + 2.5, 0.35);
        if (Math.abs(gy - y) < 2.5) pos.y = Math.max(gy, y - 2.0) + 0.35;
      }
      const p = createPickup(script.toLowerCase(), objName, pos);
      const prop = g.world.prop(script);
      if (prop?.script) p.script = String(prop.script).toLowerCase();
      g.pickups.push(p);
      g.world.scene.add(p.root);
      this.pickupsByObj.set(low, p);
      return objName;
    };
    const itemNameFrom = (script: string, name: string, x: number, y: number, z: number, parent?: string) => {
      const base = name || `${script}#${this.itemCounter++}`;
      if (parent && !/^[A-Za-z0-9_.#-]+$/.test(base)) return base;
      if (parent) {
        const p = this.pickupsByObj.get(str(parent).toLowerCase());
        if (p) {
          p.taken = true;
          p.root.visible = false;
          this.unregisterPickup(p);
          const idx = g.pickups.indexOf(p);
          if (idx >= 0) g.pickups.splice(idx, 1);
        }
      }
      return createItemAt(script, base, x, y, z);
    };
    h('item_create', (a) => {
      const script = str(a[0]);
      const nm = str(a[1]);
      const x = num(a[2], 0), y = num(a[3], 0), z = num(a[4], 0);
      const parent = a.length > 5 ? str(a[5]) : '';
      return itemNameFrom(script, nm, x, y, z, parent || undefined);
    });
    h('item_create_on_floor', (a) => {
      const script = str(a[0]);
      const nm = str(a[1]);
      const x = num(a[2], 0), y = num(a[3], 0), z = num(a[4], 0);
      const parent = a.length > 5 ? str(a[5]) : '';
      return itemNameFrom(script, nm, x, y, z, parent || undefined);
    });
    h('create_item', (a) => {
      const script = str(a[0]);
      const nm = str(a[1]);
      const x = num(a[2], 0), y = num(a[3], 0), z = num(a[4], 0);
      const parent = a.length > 5 ? str(a[5]) : '';
      return itemNameFrom(script, nm, x, y, z, parent || undefined);
    });
    h('item_pickup', (a) => {
      const itemName = str(a[0]);
      const heroName = str(a[1]) || 'Thorvald';
      const p = this.pickupsByObj.get(itemName.toLowerCase());
      if (p && !p.taken) {
        p.taken = true;
        p.root.visible = false;
        this.onPickup(p, heroName);
      }
      return 0;
    });

    // respawns
    h('respawn_enable', (a) => {
      const name = str(a[0]);
      const on = truthy(a[1]);
      if (on) g.enableRespawn(name, false);
      else this.killRespawn(name);
      return 0;
    });
    h('respawn_enable_point', (a) => { g.enableRespawn(str(a[0]), false); return 0; });
    h('respawn_get_count', (a) => {
      const key = str(a[0]).toLowerCase();
      let n = 0;
      for (const e of g.enemies) if (e.alive && e.respawnName === key) n++;
      n += g.pendingSpawns.get(key) ?? 0;
      return n;
    });
    h('respawn_get_died_pos', (a) => {
      const p = this.respawnKilledPos.get(str(a[0]).toLowerCase());
      return p ?? [0, 0, 0];
    });
    h('respawn_set_callback', (a) => {
      const key = `${str(a[0]).toLowerCase()}|${str(a[1]).toLowerCase()}`;
      const fn = str(a[2]);
      if (!fn) this.respawnCbs.delete(key);
      else this.respawnCbs.set(key, { fn, env: this.vm.currentEnv() });
      return 0;
    });
    h('respawn_add_object', (a) => {
      const respawn = str(a[0]).toLowerCase();
      const obj = str(a[1]);
      const e = this.enemiesByObj.get(obj.toLowerCase());
      if (e) {
        e.respawnName = respawn;
      } else {
        this.pendingRespawnAdd.set(obj.toLowerCase(), respawn);
      }
      return 0;
    });
    h('respawn_kill_all', (a) => { this.killRespawn(str(a[0])); return 0; });
    h('respawn_reset', (a) => {
      const name = str(a[0]);
      this.killRespawn(name, true);
      return 0;
    });
    h('monster_create_group', (a) => {
      const respawn = str(a[0]);
      const count = Math.max(1, Math.round(num(a[1], 1)));
      for (let i = 0; i < count; i++) g.enableRespawn(respawn, false);
      return 0;
    });
    h('character_setfriend', () => 0);

    // regions / scene queries
    h('is_room_in_pvs', () => 1);
    h('is_object_selected', () => 0);
    h('region_get_rnd', (a) => {
      const r = g.world.region(str(a[0]));
      if (!r) return 0;
      const axis = Math.floor(num(a[1], 0));
      const lo = r.box[axis], hi = r.box[axis + 3];
      return lo + Math.random() * (hi - lo);
    });
    h('get_position_on_path', (a) => {
      const pathName = str(a[0]);
      const who = str(a[1]);
      const dist = num(a[2], 3);
      const offset = num(a[3], 0);
      const path = g.world.data.paths[pathName] ?? Object.entries<any>(g.world.data.paths).find(([k]) => k.toLowerCase() === pathName.toLowerCase())?.[1];
      const hero = this.heroObj(who);
      if (!path || !path.points.length) {
        const p = hero ? hero.pos : new THREE.Vector3();
        return [p.x + 2, p.y, p.z + 2];
      }
      const pts = path.points;
      let best = pts[0];
      if (hero) {
        let bd = 1e12;
        for (const p of pts) {
          const d = Math.hypot(p[0] - hero.pos.x, p[2] - hero.pos.z);
          if (d < bd) { bd = d; best = p; }
        }
      }
      return [best[0] + offset, best[1], best[2] + dist * 0];
    });

    h('custom_check_bit', () => 0);
    h('graph_enable_arc', () => 0);
    h('graph_disable_arc', () => 0);
    h('render_ismodevalid', () => 1);
    h('render_savesshot', () => 0);
    h('teleport_wayout', () => 0);
    h('shop_set_handler', (a) => { this.shopHandler = str(a[0]); return 0; });
    h('script_remote_call', (a) => {
      const script = this.resolveScript(str(a[0]));
      if (!script) return 0;
      const env = this.ensureScript(script);
      if (!env) return 0;
      const fn = str(a[1]);
      if (!this.vm.hasFunction(env, fn)) return 0;
      const args = a.slice(2);
      const res = this.vm.call(env, fn, args, args.length ? String(args[0]) : null);
      return res.ok && res.results.length ? res.results.map(v => v === null ? null : v) as any : 0;
    });
    h('gm_get_objective', () => this.currentObjective);
    h('gm_get_objective_name', (a) => this.objName(str(a[0]) || this.currentObjective));
    h('gm_get_objective_desc', (a) => this.objDesc(str(a[0]) || this.currentObjective));
    h('gm_get_objective_pos', (a) => { const p = this.objPos(str(a[0]) || this.currentObjective); return p ? [p.x, p.y, p.z] : [0, 0, 0]; });
    void h;
  }

  private posOverride: Map<string, THREE.Vector3> | null = null;

  private setActiveHeroFromLua(who: string) {
    const g = this.game;
    const key = who.toLowerCase() === 'fafnir' ? 'fafnir' : 'thorvald';
    if (g.active !== key) {
      g.active = key;
      g.updateHeroCards?.(true);
      g.ui.setHero?.(key, { hp: g.heroes[key].hp, maxHp: g.heroes[key].maxHp, weapon: g.heroes[key].weapon, active: true, alive: g.heroes[key].alive });
    }
  }

  private killRespawn(name: string, silent = false) {
    const key = name.toLowerCase();
    for (const e of [...this.game.enemies]) {
      if (e.alive && e.respawnName === key) {
        if (silent) { e.alive = false; e.root.visible = false; }
        else this.game.applyDamage(e, 99999, this.game.activeHero());
      }
    }
  }

  private objectsIntersect(a: string, b: string): number {
    const al = a.toLowerCase(), bl = b.toLowerCase();
    const ga = this.game.world.region(al);
    const gb = this.game.world.region(bl);
    const reg = gb ?? ga;
    const target = gb ? a : b;
    if (reg) {
      const p = this.posOf(target);
      if (p) {
        const bx = reg.box;
        if (p.x >= bx[0] - 0.2 && p.x <= bx[3] + 0.2 && p.y >= bx[1] - 2.5 && p.y <= bx[4] + 2.5 && p.z >= bx[2] - 0.2 && p.z <= bx[5] + 0.2) return 1;
      }
    }
    const pa = this.posOf(a), pb = this.posOf(b);
    if (!pa || !pb) return 0;
    return Math.hypot(pa.x - pb.x, pa.y - pb.y, pa.z - pb.z) < 2.2 ? 1 : 0;
  }

  private getAttr(name: string, key: string, def: LuaValue): LuaValue {
    const k = this.objKey(name, 'a:' + key.toLowerCase());
    if (this.attrs.has(k)) return this.attrs.get(k) as LuaValue;
    const lk = key.toLowerCase();
    if (lk === 'origin.x' || lk === 'origin.y' || lk === 'origin.z') {
      const p = this.posOf(name);
      if (p) return lk === 'origin.x' ? p.x : lk === 'origin.y' ? p.y : p.z;
      return 0;
    }
    return def;
  }

  private setAttrRaw(name: string, key: string, val: LuaValue) {
    this.attrs.set(this.objKey(name, 'a:' + key.toLowerCase()), val);
  }

  private setAttr(name: string, key: string, val: LuaValue) {
    this.setAttrRaw(name, key, val);
    const lk = key.toLowerCase();
    if (lk === 'agressive' || lk === 'aggressive') {
      const e = this.heroObj(name);
      const on = val === true || val === 1 || val === 'true' || val === '1';
      if (e && !e.isHero) {
        e.luaAgressive = on;
        e.aggro = on ? 999 : 0;
      }
    }
  }

  private objName(id: string): string {
    const ql = this.game.texts.questsByLevel?.[this.levelId];
    return ql?.short?.[id] ?? this.game.texts.quests?.short?.[id] ?? this.game.questFallback?.(id) ?? id;
  }

  private objDesc(id: string): string {
    const ql = this.game.texts.questsByLevel?.[this.levelId];
    return ql?.full?.[id] ?? this.game.texts.quests?.full?.[id] ?? this.game.questFallbackDesc?.(id) ?? '';
  }

  private objPos(id: string): THREE.Vector3 | null {
    const defs = this.game.texts.levelMissions?.[this.levelId] ?? [];
    const def = defs.find((d: any) => d.id === id);
    if (!def) return null;
    return this.game.resolveMissionTarget ? this.game.resolveMissionTarget(def) : null;
  }

  syncObjective() {
    const g = this.game;
    if (!this.currentObjective) {
      g.ui.setObjective('Задание', '');
      g.questTarget = null;
      return;
    }
    g.ui.setObjective(this.objName(this.currentObjective), this.objDesc(this.currentObjective));
    g.questTarget = this.objPos(this.currentObjective);
  }

  snapshot() {
    return {
      active: this.active,
      objective: this.currentObjective,
      shown: [...this.objectiveShown],
      done: [...this.objectiveDone],
      groups: [...this.groups.values()].filter(s => s.active).map(s => s.def.name),
      timers: this.timers.length,
      movie: this.movie?.name ?? null,
      errors: this.vm.errors.slice(-10),
    };
  }
}
