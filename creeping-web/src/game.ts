import * as THREE from 'three';
import { World } from './world';
import { SkinLibrary } from './skins';
import { Ui } from './ui';
import { AudioManager } from './audio';
import {
  animNames, createEnemy, createHero, createPickup, createProjectileMesh, ENEMY_STATS,
  HERO_INFO, selectLocomotion, setAnim,
  type Fighter, type HeroKey, type Pickup, type Projectile, type WeaponKind,
} from './entities';
import type { PropData } from './types';
import { clamp, dist2, fetchGzJson } from './util';
import { Scenario } from './scenario';

const SAVE_KEY = 'creeping_shadows_save_v1';

interface Useable {
  name: string;
  label: string;
  kind: 'chest' | 'lever' | 'save' | 'inspect';
  pos: THREE.Vector3;
  used: boolean;
  prop: PropData;
}

interface SaveData {
  level?: string;
  stage: number;
  gold: number;
  crystals: number;
  potions: number;
  kills: number;
  thorvald: { hp: number; alive: boolean; weapon: WeaponKind };
  fafnir: { hp: number; alive: boolean; weapon: WeaponKind };
  active: HeroKey;
  pos: number[];
  time: number;
}

const QUEST_RESPAWNS: [string, number][] = [
  ['room2_triton1', 6], ['room2_triton2', 6], ['room2_triton3', 6], ['room2_triton4', 6], ['room2_triton5', 6], ['room2_triton6', 6],
  ['room3_towershaman1', 9], ['room3_warrior2_quest', 9],
  ['room5_quest01', 10], ['room5_warrior_quest1', 10],
];

const STAGE_QUESTS = ['Coin1', 'Coin2', 'Spiders1', 'Spiders2', 'Spiders3', 'Spiders4', 'Swamp1', 'Swamp2', 'Swamp3', 'Staff1', 'Staff2', 'Vahur1', 'Vahur2', 'Vahur3', 'Web1', 'Web2', 'Boss', 'Victory'];

const RU_FALLBACK: Record<string, [string, string]> = {
  Boss: ['Одолеть Королеву пауков', 'Огромная паучиха преграждает путь к выходу из пещеры. Торвальд и Фафнир должны одолеть её вместе.'],
  Victory: ['Уровень завершен', 'Ползучие тени отступили, и долина снова свободна.'],
};

interface TextData {
  interface: Record<string, Record<string, string>>;
  quests: { short: Record<string, string>; full: Record<string, string> };
  questsByLevel?: Record<string, { short: Record<string, string>; full: Record<string, string> }>;
  levelMissions?: Record<string, MissionDef[]>;
  phrases: Record<string, Record<string, string>>;
  slyBlocks: Record<string, string>[];
}

interface MissionDef { id: string; object?: string; xyz?: number[]; add?: number[]; }
interface MissionState { id: string; obj?: string; xyz?: number[]; add?: number[]; pos: THREE.Vector3 | null; }

export class Game {
  renderer: THREE.WebGLRenderer;
  camera = new THREE.PerspectiveCamera(48, innerWidth / innerHeight, 0.1, 1800);
  world = new World();
  skins = new SkinLibrary();
  ui: Ui;
  audio = new AudioManager();
  heroes!: Record<HeroKey, Fighter>;
  active: HeroKey = 'thorvald';
  enemies: Fighter[] = [];
  pickups: Pickup[] = [];
  projectiles: Projectile[] = [];
  usables: Useable[] = [];
  saves: { x: number; z: number }[] = [];
  spawnedRespawns = new Set<string>();
  pendingSpawns = new Map<string, number>();
  stage = 0;
  gold = 0;
  crystals = 0;
  potions = 0;
  kills = 0;
  timePlayed = 0;
  inGame = false;
  paused = false;
  ended = false;
  keys = new Set<string>();
  camYaw = 0.6;
  camPitch = 0.64;
  camDist = 14;
  camTarget = new THREE.Vector3();
  camPos = new THREE.Vector3();
  marker!: THREE.Group;
  markerTilt!: THREE.Mesh;
  ring!: THREE.Mesh;
  sly!: Fighter;
  slyPos = new THREE.Vector3();
  boss: Fighter | null = null;
  questTarget: THREE.Vector3 | null = null;
  leverUsedStage: Record<number, boolean> = {};
  lastSavePos = new THREE.Vector3(19.6, 0.2, -38.3);
  private lastTime = performance.now();
  private combatT = 0;
  private musicT = 0;
  private mapT = 0;
  private objT = 0;
  private stepT = 0;
  private mats = new Map<Fighter, THREE.MeshStandardMaterial[]>();
  private hudCache = new Map<string, string>();
  private dialogFreeze = false;
  private pointer = { down: false, moved: 0, x: 0, y: 0, button: 0 };
  private initialPickupsCount = 0;
  private openedBarriers = new Set<string>();
  texts: TextData = { interface: {}, quests: { short: {}, full: {} }, phrases: {}, slyBlocks: [] };
  private spiderCoins = 0;
  private staffStageT = 0;
  private swampSpawned = false;
  private bossTried = false;
  private stageEnteredAt = 0;
  levelId = 'level01';
  levelNum = 1;
  genericMode = false;
  missions: MissionState[] = [];
  missionIndex = 0;
  missionTotal = 0;
  missionAutoT = 0;
  scenario = new Scenario(this);
  luaFollow = true;
  musicActionName = 'action';
  musicBossName = 'action_boss';

  constructor(ui: Ui) {
    this.ui = ui;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.setSize(innerWidth, innerHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    document.getElementById('app')!.appendChild(this.renderer.domElement);
    this.bindInput();
    addEventListener('resize', () => {
      this.camera.aspect = innerWidth / innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(innerWidth, innerHeight);
    });
  }

  async init() {
    this.ui.setLoading(0.1, 'Загрузка уровня...');
    await Promise.all([this.world.load('level01'), this.skins.init(), fetchGzJson<TextData>('game/text_ru.json').then(t => { this.texts = t; })]);
    this.ui.setLoading(0.55, 'Пробуждение героев...');
    const startT = new THREE.Vector3(19.6113, 0.157, -38.2888);
    const startF = new THREE.Vector3(17.387, 0.152, -37.7237);
    this.heroes = {
      thorvald: await createHero(this.skins, 'thorvald', startT, this.camYaw + Math.PI),
      fafnir: await createHero(this.skins, 'fafnir', startF, this.camYaw + Math.PI),
    };
    this.world.scene.add(this.heroes.thorvald.root, this.heroes.fafnir.root);
    const slySk = await this.skins.create('sly');
    const slyGround = this.groundAt(13.8, -34.6, 2.5, 0.6);
    this.sly = {
      id: 9999, kind: 'sly', name: 'Sly', isHero: false, team: 2, pos: new THREE.Vector3(13.8, slyGround, -34.6), vy: 0, grounded: true,
      yaw: 2.2, radius: 0.5, height: 1.35, hp: 99, maxHp: 99, speed: 0, root: slySk.root, model: slySk.model, player: slySk.player,
      alive: true, weapon: 'none', attackCd: 0, attackTimer: 0, attackHit: false, attackCdMax: 1, attackDmg: 0, attackRange: 1,
      ranged: false, aggro: 0, home: new THREE.Vector3(13.8, slyGround, -34.6), patrol: [], patrolIdx: 0, patrolWait: 0,
      state: 'idle', respawnName: '', isBoss: false, animState: '', animLock: 0, walkSoundT: 0, hurtT: 0, deadT: 0, stuckT: 0,
      lastX: 0, lastZ: 0, knockX: 0, knockZ: 0,
    };
    this.slyPos.copy(this.sly.pos);
    this.sly.root.position.copy(this.sly.pos);
    this.world.scene.add(this.sly.root);
    setAnim(this.sly, 'idle', 'sly_dyshet', true, 1);
    this.buildMarker();
    this.buildUsables();
    this.spawnItems();
    this.spawnExplicitItems();
    this.ui.setLoading(0.68, 'Пробуждение существ...');
    for (const [name, r] of Object.entries(this.world.data.respawns)) {
      if (r.enable) this.enableRespawn(name, false);
    }
    this.initialPickupsCount = this.pickups.length;
    this.lastSavePos.copy(startT);
    this.resetCamera();
  }

  private buildMarker() {
    const g = new THREE.Group();
    const beamMat = new THREE.MeshBasicMaterial({ color: 0xffd35e, transparent: true, opacity: 0.3, depthWrite: false });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.3, 22, 10, 1, true), beamMat);
    beam.position.y = 11;
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.5, 0), new THREE.MeshBasicMaterial({ color: 0xffe28a }));
    gem.position.y = 2.6;
    g.add(beam, gem);
    g.visible = false;
    this.marker = g;
    this.markerTilt = gem;
    this.world.scene.add(g);
    this.ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.62, 0.055, 8, 30),
      new THREE.MeshBasicMaterial({ color: 0xffe08a, transparent: true, opacity: 0.85, depthWrite: false })
    );
    this.ring.rotation.x = Math.PI / 2;
    this.world.scene.add(this.ring);
  }

  private buildUsables() {
    for (const [pname, prop] of Object.entries(this.world.data.props)) {
      if (prop.type !== 'geometry' || !prop.usable) continue;
      const script = (prop.script || '').toLowerCase();
      let kind: Useable['kind'] | null = null;
      if (script === 'chest') kind = 'chest';
      else if (script.includes('rychag')) kind = 'lever';
      else if (script.includes('dver') || script.includes('ukazatel') || script.includes('kolonna') || script.includes('hidden') || script === 'l1_r5_push') kind = 'inspect';
      if (kind) {
        const pos = this.world.objectPos(pname);
        if (!pos || Math.abs(pos.y) > 500) continue;
        const display = this.world.nodeName(pname) ?? pname;
        const label = kind === 'chest' ? 'Open chest' : kind === 'lever' ? 'Pull lever' : 'Inspect';
        this.usables.push({ name: display, label, kind, pos, used: false, prop });
      }
      if (script === 'save') {
        const pos = this.world.objectPos(pname);
        if (pos && Math.abs(pos.y) < 500) {
          this.usables.push({ name: this.world.nodeName(pname) ?? pname, label: 'Save progress', kind: 'save', pos, used: false, prop });
          this.saves.push({ x: pos.x, z: pos.z });
        }
      }
    }
  }

  private spawnItems() {
    for (const [pname, prop] of Object.entries(this.world.data.props)) {
      if (prop.type !== 'item') continue;
      const script = (prop.script || '').toLowerCase();
      if (script === 'tip') continue;
      const nodeName = this.world.nodeName(pname);
      const npos = nodeName ? this.world.nodePos(nodeName) : null;
      if (!npos) continue;
      const hidden = npos.y < -1000;
      if (!hidden && Math.abs(npos.y) > 500) continue;
      const pos = new THREE.Vector3(npos.x, npos.y + 0.45, npos.z);
      const pickup = createPickup(script, pname, pos);
      if (script === 'coin_gold') pickup.value = Math.random() < 0.18 ? 2 : 1;
      if (hidden) pickup.root.visible = false;
      this.pickups.push(pickup);
      this.world.scene.add(pickup.root);
    }
  }

  private spawnExplicitItems() {
    const coinPos = this.world.nodePos('SlyCoin');
    if (coinPos && !this.pickups.some(p => p.script === 'sly_coin_1')) {
      const p = createPickup('sly_coin_1', 'SlyCoin', new THREE.Vector3(coinPos.x, coinPos.y + 0.5, coinPos.z));
      this.pickups.push(p);
      this.world.scene.add(p.root);
    }
    const matchesPos = this.world.nodePos('Matches.Layer1');
    if (matchesPos) {
      const p = createPickup('matches', 'Matches.Layer1', new THREE.Vector3(matchesPos.x, matchesPos.y + 0.6, matchesPos.z));
      this.pickups.push(p);
      this.world.scene.add(p.root);
    }
  }

  private groundAt(x: number, z: number, fromY = 50, radius = 0.45): number {
    const g = this.world.collision.findGround(x, z, radius, fromY, 0.8, 8);
    if (g !== null) return g;
    const g2 = this.world.collision.findGround(x, z, radius, fromY, 4, 30);
    return g2 ?? fromY;
  }

  resetCamera() {
    this.camYaw = 0.6;
    this.camPitch = 0.64;
    this.camDist = 14;
    const a = this.activeHero();
    this.camTarget.set(a.pos.x, a.pos.y + 1.15, a.pos.z);
  }

  private gameText(section: string, id: string): string {
    return this.texts.interface[section]?.[id] ?? '';
  }

  private slyLine(key: string, fallback = ''): string {
    for (const b of this.texts.slyBlocks) if (b[key]) return b[key];
    return fallback;
  }

  private questShort(id: string): string {
    return RU_FALLBACK[id]?.[0] ?? this.texts.quests.short[id] ?? id;
  }

  private questFull(id: string): string {
    return RU_FALLBACK[id]?.[1] ?? this.texts.quests.full[id] ?? '';
  }

  private heroName(h: Fighter): string {
    return h.heroKey === 'thorvald' ? 'Торвальд' : h.heroKey === 'fafnir' ? 'Фафнир' : h.name;
  }

  private exploreMusic(): string {
    return this.levelNum >= 1 && this.levelNum <= 9 ? `level${this.levelNum}` : 'level1';
  }

  private missionShort(id: string): string {
    return this.texts.questsByLevel?.[this.levelId]?.short?.[id] ?? this.texts.questsByLevel?.[this.levelId]?.full?.[id] ?? id;
  }

  private missionFull(id: string): string {
    return this.texts.questsByLevel?.[this.levelId]?.full?.[id] ?? '';
  }

  resolveMissionTarget(def: { object?: string; xyz?: number[]; add?: number[] }): THREE.Vector3 | null {
    let pos: THREE.Vector3 | null = null;
    if (def.object) {
      const nodeName = this.world.nodeName(def.object);
      const p = this.world.objectPos(def.object);
      if (p && Math.abs(p.y) < 5000 && !(nodeName && Math.abs(p.x) < 1e-4 && Math.abs(p.y) < 1e-4 && Math.abs(p.z) < 1e-4)) pos = p.clone();
      else pos = this.world.findObjectLike(def.object);
    }
    if (!pos && def.xyz && def.xyz.length >= 3) pos = new THREE.Vector3(def.xyz[0], def.xyz[1], def.xyz[2]);
    if (pos && def.add) { pos.x += def.add[0] || 0; pos.y += def.add[1] || 0; pos.z += def.add[2] || 0; }
    return pos;
  }

  private buildMissions(levelId: string) {
    const defs = this.texts.levelMissions?.[levelId] ?? [];
    this.missions = defs.map(d => ({ id: d.id, obj: d.object, xyz: d.xyz, add: d.add, pos: this.resolveMissionTarget(d) }));
    this.missionIndex = 0;
    this.missionTotal = this.missions.length;
    this.missionAutoT = 0;
    this.stage = 0;
  }

  private clearLevelObjects() {
    for (const p of this.projectiles) this.world.scene.remove(p.mesh);
    this.projectiles.length = 0;
    for (const e of this.enemies) this.world.scene.remove(e.root);
    this.enemies.length = 0;
    for (const p of this.pickups) this.world.scene.remove(p.root);
    this.pickups.length = 0;
    this.usables.length = 0;
    this.saves.length = 0;
    this.mats.clear();
    this.world.scene.remove(this.sly.root);
    if (this.marker) this.world.scene.remove(this.marker);
    if (this.ring) this.world.scene.remove(this.ring);
    for (const h of Object.values(this.heroes)) this.world.scene.remove(h.root);
  }

  private placeHeroes(levelId: string) {
    const t = this.heroes.thorvald, f = this.heroes.fafnir;
    let base: THREE.Vector3 | null = null;
    if (levelId === 'level01') base = new THREE.Vector3(19.6113, 0.157, -38.2888);
    else if (levelId === 'level02') base = new THREE.Vector3(4.7, -1.5, -13.7);
    else {
      for (const key of ['gnome_warrior', 'gnome_war', 'gnome_mage', 'gnome_mag']) {
        const r = this.world.respawn(key);
        if (r && r.points.length) { base = new THREE.Vector3(r.points[0].xyz[0], r.points[0].xyz[1], r.points[0].xyz[2]); break; }
      }
      if (!base) {
        const m = this.missions.find(x => x.pos);
        if (m && m.pos) base = m.pos.clone();
      }
      if (!base) {
        const first = Object.values(this.world.data.respawns).find(r => r.points.length);
        if (first) base = new THREE.Vector3(first.points[0].xyz[0], first.points[0].xyz[1], first.points[0].xyz[2]);
      }
      if (!base) {
        const inst = this.world.data.instances.find(i => Math.abs(i.pos[1]) < 500);
        if (inst) base = new THREE.Vector3(inst.pos[0], inst.pos[1] + 0.5, inst.pos[2]);
      }
      if (!base) base = new THREE.Vector3(0, 1, 0);
    }
    const hasCol = this.world.collision.trisCount > 0;
    let ty = base.y;
    if (hasCol) ty = this.groundAt(base.x, base.z, base.y + 2.5, 0.42);
    const fx = base.x - 1.3, fz = base.z - 0.9;
    let fy = base.y;
    if (hasCol) fy = this.groundAt(fx, fz, base.y + 2.5, 0.42);
    t.pos.set(base.x, ty, base.z);
    f.pos.set(fx, fy, fz);
    for (const h of [t, f]) {
      h.alive = true; h.root.visible = true; h.vy = 0; h.grounded = true;
      h.knockX = 0; h.knockZ = 0; h.attackTimer = 0; h.attackCd = 0; h.animLock = 0; h.animState = ''; h.hurtT = 0; h.deadT = 0;
      h.yaw = this.camYaw + Math.PI;
      h.root.position.copy(h.pos);
      h.root.rotation.y = h.yaw;
    }
    this.lastSavePos.copy(t.pos);
  }

  async loadLevel(levelId: string, opts: { keepInventory?: boolean; fullHeal?: boolean } = {}) {
    this.paused = true;
    this.ui.setPrompt(null);
    this.ui.closeDialog();
    this.clearLevelObjects();
    await this.scenario.load(levelId);
    this.luaFollow = true;
    this.levelId = levelId;
    this.levelNum = parseInt(levelId.replace('level', ''), 10) || 0;
    this.world = new World();
    await this.world.load(levelId);
    const scene = this.world.scene;
    scene.add(this.marker, this.ring);
    for (const h of Object.values(this.heroes)) scene.add(h.root);
    this.spawnedRespawns.clear();
    this.pendingSpawns.clear();
    this.openedBarriers.clear();
    this.boss = null;
    this.bossTried = false;
    this.swampSpawned = false;
    this.spiderCoins = 0;
    this.staffStageT = 0;
    this.combatT = 0;
    this.hudCache.clear();
    this.ended = false;
    const t = this.heroes.thorvald, f = this.heroes.fafnir;
    if (!opts.keepInventory) {
      t.weapon = 'none'; f.weapon = 'none';
      this.gold = 0; this.crystals = 0; this.potions = 0; this.kills = 0; this.timePlayed = 0;
      if (this.levelNum >= 2) { t.weapon = 'axe'; f.weapon = 'staff'; }
    }
    if (opts.fullHeal || !opts.keepInventory) { t.hp = t.maxHp; f.hp = f.maxHp; }
    t.alive = true; f.alive = true; t.root.visible = true; f.root.visible = true;
    this.buildUsables();
    this.spawnItems();
    if (levelId === 'level01') this.spawnExplicitItems();
    this.buildMissions(levelId);
    this.stageEnteredAt = performance.now();
    this.genericMode = !this.scenario.active && this.levelNum !== 1;
    this.initialPickupsCount = this.pickups.length;
    if (levelId === 'level01') {
      this.moveSly(13.8, -34.6);
      this.sly.yaw = 2.2;
      scene.add(this.sly.root);
      this.sly.root.visible = true;
      for (const [name, r] of Object.entries(this.world.data.respawns)) if (r.enable && r.points.length && !name.toLowerCase().includes('gnome')) this.enableRespawn(name, false);
    } else {
      this.sly.pos.set(0, -9999, 0);
      this.sly.root.position.copy(this.sly.pos);
      this.sly.root.visible = false;
      for (const [name, r] of Object.entries(this.world.data.respawns)) {
        if (!r.points.length || name.toLowerCase().includes('gnome')) continue;
        if (this.scenario.active && !r.enable) continue;
        this.enableRespawn(name, !this.scenario.active);
      }
    }
    for (const p of this.pickups) this.scenario.registerPickup(p);
    this.placeHeroes(levelId);
    this.ui.setBoss('', null);
    this.ui.setLevel(this.levelNum);
    this.resetCamera();
    this.ui.setLevel(this.levelNum);
    this.updateHeroCards(true);
    this.updateStats();
    if (!this.scenario.active && levelId === 'level01') this.onStageEnter(0, true);
    this.updateObjective();
    this.musicT = 1;
    this.paused = false;
    if (this.scenario.active) {
      for (const p of this.pickups) this.scenario.registerPickup(p);
      this.scenario.startLevel();
      this.scenario.syncObjective();
    }
  }

  async startAtLevel(levelId: string) {
    this.audio.unlock();
    this.ui.hideTitle();
    this.ui.hideEnd();
    this.ui.hidePause();
    this.ui.showHud();
    this.inGame = true;
    this.paused = false;
    this.ended = false;
    this.keys.clear();
    this.active = 'thorvald';
    this.ui.setLoading(0.2, 'Загрузка уровня...');
    await this.loadLevel(levelId, { keepInventory: false, fullHeal: true });
    this.inGame = true; this.paused = false; this.ended = false;
    this.resetCamera();
    this.updateHeroCards(true);
    this.updateObjective();
    this.updateStats();
    this.audio.playMusic(this.exploreMusic());
    this.ui.toast(levelId === 'level01' ? 'Крепкие Орешки: Ползучие Тени' : (this.levelNum === 0 ? 'Город гномов' : `Уровень ${this.levelNum}`));
  }

  async nextLevel() {
    if (this.levelNum >= 9) return;
    const next = `level0${this.levelNum + 1}`;
    this.ui.hideEnd();
    this.ui.fade(true);
    await new Promise(r => setTimeout(r, 380));
    await this.loadLevel(next, { keepInventory: true, fullHeal: true });
    this.inGame = true; this.paused = false; this.ended = false;
    this.resetCamera();
    this.updateHeroCards(true);
    this.updateObjective();
    this.audio.playMusic(this.exploreMusic());
    this.ui.toast(`Уровень ${this.levelNum}`);
    this.ui.fade(false);
  }

  levelComplete() {
    if (this.ended) return;
    this.ended = true;
    this.audio.playMusic('main_theme');
    this.ui.setBoss('', null);
    const stats = { gold: this.gold, crystals: this.crystals, kills: this.kills, time: this.formatTime(this.timePlayed) };
    if (this.levelNum >= 9) {
      this.deleteSave();
      const txt = this.missionFull('victory') || 'Вахур побеждён, и Мир Теней снова свободен!';
      this.ui.showEnd(true, stats, false, 'Победа!', txt);
    } else {
      this.saveGame(true);
      this.ui.showEnd(true, stats, true, `Уровень ${this.levelNum} завершен!`, 'Путь к спасению Вахура продолжается. Впереди новые земли, загадки и враги.');
    }
  }

  private advanceMission() {
    this.missionIndex++;
    this.stage = this.missionIndex;
    this.stageEnteredAt = performance.now();
    this.missionAutoT = 0;
    if (this.missionIndex >= this.missions.length) { this.levelComplete(); return; }
    const m = this.missions[this.missionIndex];
    this.audio.sfx('crystal2', 0.45, 1.1);
    this.updateObjective();
    this.ui.toast('Задание: ' + this.missionShort(m.id));
    this.saveGame(true);
  }

  private updateGenericQuest(dt: number) {
    if (this.levelNum === 0) return;
    if (performance.now() - this.stageEnteredAt < 2200) return;
    const m = this.missions[this.missionIndex];
    if (!m) { this.levelComplete(); return; }
    if (!m.pos) {
      const def = this.texts.levelMissions?.[this.levelId]?.[this.missionIndex];
      if (def) m.pos = this.resolveMissionTarget(def);
    }
    if (!m.pos) {
      this.missionAutoT += dt;
      if (this.missionAutoT > 1.0) this.advanceMission();
      return;
    }
    const a = this.activeHero(), c = this.companion();
    const near = (h: Fighter) => h.alive && Math.hypot(h.pos.x - m.pos!.x, h.pos.z - m.pos!.z) < 5.5 && Math.abs(h.pos.y - m.pos!.y) < 6.5;
    if (near(a) || near(c)) this.advanceMission();
  }

  questFallback(id: string): string { return this.texts.quests.short[id] ?? id; }
  questFallbackDesc(id: string): string { return this.texts.quests.full[id] ?? ''; }
  playMusicSafe(name: string) { this.audio.playMusic(name); }

  activeHero(): Fighter { return this.heroes[this.active]; }
  companion(): Fighter { return this.heroes[this.active === 'thorvald' ? 'fafnir' : 'thorvald']; }

  hasSave(): boolean {
    try { return !!localStorage.getItem(SAVE_KEY); } catch { return false; }
  }

  private resetState() {
    this.stage = 0;
    this.gold = 0; this.crystals = 0; this.potions = 0; this.kills = 0; this.timePlayed = 0;
    this.spiderCoins = 0; this.staffStageT = 0; this.swampSpawned = false; this.bossTried = false;
    this.boss = null;
    this.ui.setBoss('', null);
    this.ui.closeDialog();
    for (const p of this.projectiles) this.world.scene.remove(p.mesh);
    this.projectiles.length = 0;
    for (const e of this.enemies) this.world.scene.remove(e.root);
    this.enemies.length = 0;
    this.spawnedRespawns.clear();
    this.pendingSpawns.clear();
    this.mats.clear();
    while (this.pickups.length > this.initialPickupsCount) {
      const p = this.pickups.pop()!;
      this.world.scene.remove(p.root);
    }
    for (const p of this.pickups) { p.taken = false; p.root.visible = true; }
    for (const u of this.usables) u.used = false;
    for (const b of ['tutorialbarrier_01', 'tutorialbarrier_02', 'tutorialbarrier_03', 'barrierboss']) this.world.setBarrier(b, true);
    for (const b of this.openedBarriers) this.world.setBarrier(b, true);
    this.openedBarriers.clear();
    this.combatT = 0;
    this.hudCache.clear();
    const t = this.heroes.thorvald, f = this.heroes.fafnir;
    t.weapon = 'none'; f.weapon = 'none';
    t.hp = t.maxHp; f.hp = f.maxHp;
    t.alive = true; f.alive = true;
    t.root.visible = true; f.root.visible = true;
    t.pos.set(19.6113, 0.157, -38.2888); f.pos.set(17.387, 0.152, -37.7237);
    for (const h of [t, f]) {
      h.vy = 0; h.grounded = true; h.knockX = 0; h.knockZ = 0; h.attackTimer = 0; h.attackCd = 0; h.animLock = 0; h.animState = ''; h.hurtT = 0;
      h.yaw = this.camYaw + Math.PI;
      h.root.position.copy(h.pos);
      h.root.rotation.y = h.yaw;
    }
    this.moveSly(13.8, -34.6);
    this.sly.yaw = 2.2;
    this.lastSavePos.set(19.6113, 0.157, -38.2888);
    for (const [name, r] of Object.entries(this.world.data.respawns)) {
      if (r.enable) this.enableRespawn(name, false);
    }
    this.updateStats();
  }

  startNew() {
    void this.startAtLevel('level01');
  }

  async continueGame() {
    if (!(await this.loadSave())) return;
    this.audio.unlock();
    this.ui.hideTitle();
    this.ui.hideEnd();
    this.ui.showHud();
    this.inGame = true;
    this.paused = false;
    this.ended = false;
    this.keys.clear();
    this.resetCamera();
    this.audio.playMusic(this.exploreMusic());
    this.ui.toast('Игра загружена');
  }

  saveGame(silent = false) {
    const t = this.heroes.thorvald, f = this.heroes.fafnir, a = this.activeHero();
    const data: SaveData = {
      level: this.levelId,
      stage: this.stage, gold: this.gold, crystals: this.crystals, potions: this.potions, kills: this.kills,
      thorvald: { hp: t.hp, alive: t.alive, weapon: t.weapon },
      fafnir: { hp: f.hp, alive: f.alive, weapon: f.weapon },
      active: this.active, pos: [a.pos.x, a.pos.y, a.pos.z], time: this.timePlayed,
    };
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(data)); } catch { /* ignore */ }
    if (!silent) this.ui.toast('Игра сохранена');
  }

  async loadSave(): Promise<boolean> {
    let raw: string | null = null;
    try { raw = localStorage.getItem(SAVE_KEY); } catch { return false; }
    if (!raw) return false;
    let data: SaveData;
    try { data = JSON.parse(raw) as SaveData; } catch { return false; }
    const lvl = data.level && /^level\d+$/.test(data.level) ? data.level : 'level01';
    if (lvl !== this.levelId) await this.loadLevel(lvl, { keepInventory: true });
    this.applySave(data);
    return true;
  }

  private applySave(data: SaveData) {
    this.stage = 0;
    this.gold = data.gold; this.crystals = data.crystals; this.potions = data.potions; this.kills = data.kills || 0;
    this.timePlayed = data.time || 0;
    const t = this.heroes.thorvald, f = this.heroes.fafnir;
    t.weapon = data.thorvald.weapon || 'none'; f.weapon = data.fafnir.weapon || 'none';
    t.hp = Math.max(1, data.thorvald.hp); f.hp = Math.max(1, data.fafnir.hp);
    t.alive = true; f.alive = true;
    t.root.visible = true; f.root.visible = true;
    this.active = data.active || 'thorvald';
    const a = this.activeHero(), c = this.companion();
    const px = data.pos?.[0] ?? 19.6, py = data.pos?.[1] ?? 0.2, pz = data.pos?.[2] ?? -38.3;
    a.pos.set(px, py, pz); a.grounded = true; a.vy = 0; a.animState = '';
    a.root.position.copy(a.pos);
    let cg = py;
    if (this.world.collision.trisCount > 0) cg = this.groundAt(px - 1.3, pz - 1.0, py + 2.5, 0.42);
    c.pos.set(px - 1.3, cg, pz - 1.0); c.grounded = true; c.vy = 0; c.animState = ''; c.root.position.copy(c.pos);
    this.lastSavePos.copy(a.pos);
    this.mats.clear();
    for (const e of this.enemies) this.world.scene.remove(e.root);
    this.enemies.length = 0;
    this.projectiles.length = 0;
    this.spawnedRespawns.clear();
    this.pendingSpawns.clear();
    this.boss = null;
    this.bossTried = false;
    this.swampSpawned = false;
    this.spiderCoins = 0;
    this.staffStageT = 0;
    this.openedBarriers.clear();
    while (this.pickups.length > this.initialPickupsCount) {
      const p = this.pickups.pop()!;
      this.world.scene.remove(p.root);
    }
    for (const p of this.pickups) { p.taken = false; p.root.visible = true; }
    for (const u of this.usables) u.used = false;
    this.ended = false;
    this.ui.hideEnd();
    this.ui.setBoss('', null);
    if (this.genericMode) {
      for (const [name, r] of Object.entries(this.world.data.respawns)) {
        if (r.points.length && !name.toLowerCase().includes('gnome')) this.enableRespawn(name, false);
      }
      this.missionIndex = Math.max(0, Math.min(this.missions.length - 1, data.stage || 0));
      this.stage = this.missionIndex;
      this.missionAutoT = 0;
      this.updateHeroCards(true);
      this.updateObjective();
      return;
    }
    for (const name of Object.keys(this.world.data.respawns)) {
      const r = this.world.data.respawns[name];
      if (r.enable) this.enableRespawn(name, false);
    }
    this.stage = data.stage;
    for (const [name, threshold] of QUEST_RESPAWNS) {
      if (this.stage >= threshold) this.enableRespawn(name, false);
    }
    this.world.setBarrier('tutorialbarrier_01', this.stage <= 3);
    this.world.setBarrier('barrierboss', this.stage < 15);
    this.onStageEnter(this.stage, true);
    this.updateHeroCards(true);
    this.updateObjective();
  }

  deleteSave() { try { localStorage.removeItem(SAVE_KEY); } catch { /* ignore */ } }

  restartLevel() {
    this.deleteSave();
    this.paused = false;
    this.ui.hidePause();
    this.ui.hideEnd();
    this.ended = false;
    this.ui.showHud();
    this.inGame = true;
    void this.startAtLevel(this.levelId);
  }

  quitToTitle() {
    this.inGame = false;
    this.paused = false;
    this.ended = false;
    this.ui.hidePause();
    this.ui.hideEnd();
    this.audio.playMusic('main_theme');
    this.ui.showTitle(this.hasSave());
  }

  togglePause() {
    if (!this.inGame || this.ended) return;
    this.paused = !this.paused;
    if (this.paused) {
      this.ui.showPause(`Золото: ${this.gold}  ·  Кристаллы: ${this.crystals}  ·  Побеждено: ${this.kills}`, this.hasSave());
    } else this.ui.hidePause();
  }

  enableRespawn(name: string, announce = true) {
    const key = name.toLowerCase();
    if (this.spawnedRespawns.has(key)) return;
    const r = this.world.respawn(key);
    if (!r || !r.points.length) { this.spawnedRespawns.add(key); return; }
    this.spawnedRespawns.add(key);
    this.pendingSpawns.set(key, (this.pendingSpawns.get(key) ?? 0) + r.points.length);
    for (const pt of r.points) {
      const kind = pt.creature;
      if (!ENEMY_STATS[kind]) { this.pendingSpawns.set(key, (this.pendingSpawns.get(key) ?? 1) - 1); continue; }
      const patrol: THREE.Vector3[] = [];
      if (pt.patrol) {
        const path = this.world.data.paths[pt.patrol] ?? this.world.data.paths[this.world.data.paths[pt.patrol.toLowerCase()] ? pt.patrol.toLowerCase() : ''];
        if (path) for (const p of path.points) patrol.push(new THREE.Vector3(p[0], p[1], p[2]));
      }
      const x = pt.xyz[0], z = pt.xyz[2];
      const y = this.groundAt(x, z, pt.xyz[1] + 0.15, 0.5);
      const base = new THREE.Vector3(x, y, z);
      createEnemy(this.skins, kind, kind, base, key, Math.random() * Math.PI * 2, patrol).then((e) => {
        this.pendingSpawns.set(key, Math.max(0, (this.pendingSpawns.get(key) ?? 1) - 1));
        this.enemies.push(e);
        this.world.scene.add(e.root);
        setAnim(e, 'idle', animNames(e).idle, true, 1);
        e.player.update(0);
        if (this.scenario.active) this.scenario.registerEnemy(e);
      }).catch((err) => {
        console.warn('spawn failed', kind, err);
        this.pendingSpawns.set(key, Math.max(0, (this.pendingSpawns.get(key) ?? 1) - 1));
      });
    }
  }

  aliveCount(prefixes: string[]): number {
    let n = 0;
    for (const e of this.enemies) {
      if (e.alive && prefixes.some(p => e.respawnName === p || e.respawnName.startsWith(p))) n++;
    }
    for (const [k, v] of this.pendingSpawns) {
      if (prefixes.some(p => k === p || k.startsWith(p))) n += v;
    }
    return n;
  }

  inRegion(name: string, margin = 0): boolean {
    const b = this.world.regionBox(name);
    if (!b) return false;
    for (const h of [this.heroes.thorvald, this.heroes.fafnir]) {
      if (!h.alive) continue;
      if (h.pos.x >= b[0] - margin && h.pos.x <= b[3] + margin && h.pos.y >= b[1] - 2 && h.pos.y <= b[4] + 2 && h.pos.z >= b[2] - margin && h.pos.z <= b[5] + margin) return true;
    }
    return false;
  }

  private regionCenter(name: string, dy = 0): THREE.Vector3 | null {
    const c = this.world.regionCenter(name);
    if (c) c.y += dy;
    return c;
  }

  setStage(n: number) {
    if (n === this.stage) return;
    this.stage = n;
    this.onStageEnter(n);
    this.updateObjective();
    if (n < 17) this.saveGame(true);
    if (n >= 1 && n <= 16) this.audio.sfx('crystal2', 0.45, 1.1);
    const id = STAGE_QUESTS[Math.min(n, STAGE_QUESTS.length - 1)];
    this.ui.toast('Задание: ' + this.questShort(id));
  }

  private onStageEnter(n: number, silent = false) {
    this.stageEnteredAt = performance.now();
    this.world.setBarrier('tutorialbarrier_01', n >= 4);
    this.world.setBarrier('tutorialbarrier_02', n >= 6);
    this.world.setBarrier('tutorialbarrier_03', n >= 10);
    this.world.setBarrier('barrierboss', n < 15);
    if (n <= 4) this.moveSly(13.8, -34.6);
    else if (n === 5) this.moveSly(84.5, -48.5);
    else this.moveSly(13.8, -34.6);
    if (n >= 11 && !this.swampSpawned) {
      this.swampSpawned = true;
      for (const nm of ['room2_triton1', 'room2_triton2', 'room2_triton3', 'room2_triton4', 'room2_triton5']) this.enableRespawn(nm, false);
    }
    if (n >= 16 && !this.boss && !this.bossTried) this.spawnBoss();
    if (n === 17 && !silent) {
      this.ended = true;
      this.audio.playMusic('main_theme');
      this.ui.setBoss('', null);
      this.deleteSave();
      this.ui.showEnd(true, { gold: this.gold, crystals: this.crystals, kills: this.kills, time: this.formatTime(this.timePlayed) });
    }
  }

  private moveSly(x: number, z: number) {
    const y = this.groundAt(x, z, 1.6, 0.45);
    this.sly.pos.set(x, y, z);
    this.sly.root.position.copy(this.sly.pos);
    this.sly.root.visible = true;
  }

  private spawnExtraSpiders() {
    const pts = [[85.0, -43.0], [87.5, -45.8]];
    this.pendingSpawns.set('fafnir_spider', (this.pendingSpawns.get('fafnir_spider') ?? 0) + pts.length);
    for (const [x, z] of pts) {
      const y = this.groundAt(x, z, 1.5, 0.5);
      createEnemy(this.skins, 'spider', 'spider', new THREE.Vector3(x, y, z), 'fafnir_spider', Math.random() * Math.PI * 2, []).then((e) => {
        this.pendingSpawns.set('fafnir_spider', Math.max(0, (this.pendingSpawns.get('fafnir_spider') ?? 1) - 1));
        e.state = 'chase';
        this.enemies.push(e);
        this.world.scene.add(e.root);
        setAnim(e, 'idle', animNames(e).idle, true, 1);
        e.player.update(0);
      }).catch(() => {
        this.pendingSpawns.set('fafnir_spider', Math.max(0, (this.pendingSpawns.get('fafnir_spider') ?? 1) - 1));
      });
    }
  }

  private spawnBoss() {
    this.bossTried = true;
    const c = this.regionCenter('l1_r11_1') ?? new THREE.Vector3(416, -5.4, 212);
    const y = this.groundAt(c.x, c.z, -4.5, 1.6);
    const base = new THREE.Vector3(c.x, y, c.z);
    createEnemy(this.skins, 'spider_boss', 'Королева пауков', base, 'spider_boss', Math.PI, []).then((b) => {
      this.boss = b;
      this.enemies.push(b);
      this.world.scene.add(b.root);
      setAnim(b, 'idle', animNames(b).idle, true, 1);
      b.player.update(0);
      this.ui.setBoss('Королева пауков', 1);
      this.updateObjective();
      this.audio.sfx('shaman_growl', 0.8, 0.7);
      this.ui.toast('Королева пауков пробудилась!');
      this.audio.playMusic('action_boss');
    }).catch((err) => console.warn('boss spawn failed', err));
  }

  currentTarget(): THREE.Vector3 | null {
    switch (this.stage) {
      case 0: {
        const p = this.pickups.find(x => x.script === 'sly_coin_1' && !x.taken);
        return p ? p.pos : new THREE.Vector3(7.86, 0.6, -33.23);
      }
      case 1: case 7: case 8: return this.sly.pos;
      case 2: { const u = this.usables.find(x => x.kind === 'lever' && x.name.toLowerCase().startsWith('rychag1_r1')); return u ? u.pos : null; }
      case 3: case 4: case 9: return new THREE.Vector3(87, this.groundAt(87, -44, 3, 0.5) + 0.5, -44);
      case 5: return this.regionCenter('start_fafnir_rgn', 0.5);
      case 6: { const u = this.usables.find(x => x.kind === 'chest' && x.name.toLowerCase().startsWith('sunduk1_r1')); return u ? u.pos : new THREE.Vector3(-40.4, 9.2, 11.9); }
      case 10: return this.regionCenter('tutorial_l5', 0.5);
      case 11: return this.regionCenter('l1_r3_1', 0.5);
      case 12: return this.regionCenter('l1_r5_1', 0.5);
      case 13: return this.regionCenter('l1_r8_1', 0.5);
      case 14: { const p = this.pickups.find(x => x.script === 'matches' && !x.taken); return p ? p.pos : this.world.nodePos('Matches.Layer1'); }
      case 15: return this.regionCenter('l1_r11_1', 0.5);
      case 16: return this.boss ? this.boss.pos.clone().setY(this.boss.pos.y + 2) : this.regionCenter('l1_r11_1', 0.5);
      default: return null;
    }
  }

  updateObjective() {
    if (this.scenario.active) {
      if (this.boss && this.boss.alive) this.ui.setBoss('Королева пауков', this.boss.hp / this.boss.maxHp);
      else this.ui.setBoss('', null);
      this.updateStats();
      return;
    }
    if (this.genericMode) {
      if (this.levelNum === 0) {
        this.ui.setObjective('Город гномов', 'Ползучие тени ещё не добрались сюда. Выберите другой уровень в меню паузы, чтобы продолжить путь.');
        this.questTarget = null;
        return;
      }
      const m = this.missions[this.missionIndex];
      if (!m) { this.ui.setObjective('Уровень пройден', ''); this.questTarget = null; return; }
      this.ui.setObjective(this.missionShort(m.id), this.missionFull(m.id));
      this.questTarget = m.pos;
      return;
    }
    const idx = Math.min(this.stage, STAGE_QUESTS.length - 1);
    const id = STAGE_QUESTS[idx];
    let extra = this.questFull(id);
    if (this.stage === 3) extra += `\nПауков осталось: ${this.aliveCount(['room2_spider'])}`;
    else if (this.stage === 4) extra += `\nМонет собрано: ${Math.min(4, this.spiderCoins)} / 4`;
    else if (this.stage === 9) extra += `\nПауков осталось: ${this.aliveCount(['fafnir_spider'])}`;
    else if (this.stage === 16 && this.boss) extra += `\nЗдоровье Королевы: ${Math.ceil(this.boss.hp)} / ${this.boss.maxHp}`;
    this.ui.setObjective(this.questShort(id), extra);
    this.questTarget = this.currentTarget();
  }

  private formatTime(s: number): string {
    const m = Math.floor(s / 60), sec = Math.floor(s % 60);
    return `${m}:${sec.toString().padStart(2, '0')}`;
  }

  bindInput() {
    addEventListener('keydown', (e) => {
      if (e.code === 'Tab' || (this.inGame && !this.paused && ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code))) e.preventDefault();
      if (e.repeat) return;
      this.keys.add(e.code);
      this.audio.unlock();
      if (!this.inGame) return;
      if (e.code === 'Escape' || e.code === 'KeyP') { if (this.scenario.isCinematic()) { this.scenario.skipMovie(); return; } if (this.ui.dialogOpen()) return; this.togglePause(); return; }
      if (this.paused || this.ended) return;
      if (e.code === 'KeyE') { if (this.scenario.shopOpen) this.scenario.closeShop(); else if (this.scenario.isCinematic()) this.scenario.advanceDialog(); else if (this.ui.dialogOpen()) this.ui.advanceDialog(); else this.interact(); return; }
      if (e.code === 'Tab') { this.switchHero(); return; }
      if (e.code === 'KeyM') { this.ui.toggleMap(); return; }
      if (e.code === 'KeyJ') { if (!this.ui.dialogOpen()) this.startAttack(this.activeHero(), true); return; }
      if (e.code === 'KeyH') { this.drinkPotion(); return; }
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
    const el = this.renderer.domElement;
    el.addEventListener('contextmenu', e => e.preventDefault());
    el.addEventListener('pointerdown', (e) => {
      this.audio.unlock();
      if (!this.inGame || this.paused) return;
      this.pointer.down = true; this.pointer.moved = 0; this.pointer.x = e.clientX; this.pointer.y = e.clientY; this.pointer.button = e.button;
      el.setPointerCapture?.(e.pointerId);
    });
    addEventListener('pointermove', (e) => {
      if (!this.pointer.down || !this.inGame || this.paused) return;
      const dx = e.movementX ?? 0, dy = e.movementY ?? 0;
      this.pointer.moved += Math.abs(dx) + Math.abs(dy);
      this.camYaw -= dx * 0.005;
      this.camPitch = clamp(this.camPitch + dy * 0.004, 0.16, 1.35);
    });
    addEventListener('pointerup', (e) => {
      if (!this.pointer.down) return;
      const wasClick = this.pointer.moved < 6 && this.pointer.button === 0;
      this.pointer.down = false;
      if (!this.inGame || this.paused || this.ended) return;
      if (this.ui.dialogOpen()) { if (wasClick) this.ui.advanceDialog(); return; }
      if (wasClick) this.startAttack(this.activeHero(), true);
    });
    addEventListener('wheel', (e) => {
      if (!this.inGame) return;
      this.camDist = clamp(this.camDist + Math.sign(e.deltaY) * 1.1, 6.5, 28);
    }, { passive: true });
    this.ui.init({
      onNew: () => this.startNew(),
      onContinue: () => this.continueGame(),
      onResume: () => this.togglePause(),
      onSave: () => { this.saveGame(); this.paused = false; this.ui.hidePause(); },
      onLoad: () => { this.ui.hidePause(); this.paused = false; void this.loadSave().then((ok) => { if (ok) { this.resetCamera(); this.audio.playMusic(this.exploreMusic()); this.ui.toast('Игра загружена'); } }); },
      onRestart: () => this.restartLevel(),
      onQuit: () => this.quitToTitle(),
      onEndTitle: () => this.quitToTitle(),
      onEndRetry: () => { this.ui.hideEnd(); if (this.hasSave()) void this.continueGame(); else this.restartLevel(); },
      onNextLevel: () => { void this.nextLevel(); },
      onSelectLevel: (levelId) => { if (this.paused) { this.ui.hidePause(); this.paused = false; } void this.startAtLevel(levelId); },
    });
  }

  switchHero() {
    const other: HeroKey = this.active === 'thorvald' ? 'fafnir' : 'thorvald';
    const o = this.heroes[other];
    if (!o.alive) { this.ui.toast(`${this.heroName(o)} пал!`); return; }
    if (this.ui.dialogOpen()) return;
    if (this.scenario.active && this.scenario.fireTab()) { this.updateHeroCards(true); return; }
    this.active = other;
    this.audio.sfx('swish_right', 0.4, 1.2);
    this.updateHeroCards(true);
    this.ring.position.set(o.pos.x, o.pos.y + 0.07, o.pos.z);
  }

  updateHeroCards(force = false) {
    for (const key of ['thorvald', 'fafnir'] as HeroKey[]) {
      const h = this.heroes[key];
      const weaponName = h.weapon === 'axe' ? 'Топор' : h.weapon === 'staff' ? 'Посох' : h.weapon === 'club' ? 'Молот' : h.weapon === 'claw' ? 'Лапы' : h.weapon === 'fire' ? 'Огонь' : h.weapon === 'spit' ? 'Плевок' : 'Без оружия';
      const sig = `${Math.round(h.hp)}|${h.alive}|${this.active === key}|${h.weapon}`;
      if (!force && this.hudCache.get(key) === sig) continue;
      this.hudCache.set(key, sig);
      this.ui.setHero(key, { hp: h.hp, maxHp: h.maxHp, weapon: weaponName, active: this.active === key, alive: h.alive });
    }
  }

  updateStats() { this.ui.setStats(this.gold, this.crystals, this.potions); }

  private getMats(f: Fighter): THREE.MeshStandardMaterial[] {
    let arr = this.mats.get(f);
    if (!arr) {
      arr = [];
      f.model.traverse((o: any) => { if (o.isMesh && o.material && o.material.emissive) arr!.push(o.material); });
      this.mats.set(f, arr);
    }
    return arr;
  }

  private flashHurt(f: Fighter) {
    for (const m of this.getMats(f)) { m.emissive.setHex(0xff2a1a); m.emissiveIntensity = 0.95; }
  }

  private clearHurt(f: Fighter) {
    for (const m of this.getMats(f)) { m.emissive.setHex(0x000000); m.emissiveIntensity = 0; }
  }

  startAttack(f: Fighter, manual: boolean) {
    if (!f.alive || f.attackCd > 0 || f.attackTimer > 0) return;
    if (f === this.activeHero() && this.ui.dialogOpen()) return;
    const a = animNames(f);
    let cd = 0.55, speed = 1.5;
    if (f.kind === 'gnome_warrior') {
      f.attackDmg = f.weapon === 'axe' ? 3 : 1;
      f.attackRange = f.weapon === 'axe' ? 2.8 : 1.9;
      f.ranged = false;
      cd = 0.5;
      this.audio.sfx(f.weapon === 'axe' ? 'axe_swish' : 'swish_left', manual ? 0.55 : 0.35, 0.9 + Math.random() * 0.2);
    } else if (f.kind === 'gnome_mage') {
      f.attackDmg = f.weapon === 'staff' ? 3 : 1;
      f.ranged = true;
      f.attackRange = 16;
      cd = 0.62;
      speed = 1.35;
      this.audio.sfx('staff_shoot', manual ? 0.55 : 0.35, 0.9 + Math.random() * 0.2);
    } else {
      f.attackDmg = ENEMY_STATS[f.kind]?.dmg ?? 2;
      f.attackRange = ENEMY_STATS[f.kind]?.range ?? 2;
      cd = f.attackCdMax;
      speed = 1.3;
      const snd = f.kind === 'spider' ? 'spider_attack' : f.kind === 'triton_shaman' ? 'fireball_shoot' : f.kind === 'spider_boss' ? 'spider_attack' : (Math.random() < 0.5 ? 'club_swish' : 'swish_left');
      this.audio.sfx(snd, 0.42, 0.85 + Math.random() * 0.25);
    }
    f.attackCd = cd;
    f.attackTimer = 0.46;
    f.attackHit = false;
    f.animLock = 0.52;
    if (f.isHero) this.combatT = Math.max(this.combatT, 2);
    setAnim(f, 'attack', a.attack, false, speed, true);
  }

  private faceNearestEnemy(f: Fighter, maxDist: number): Fighter | null {
    let best: Fighter | null = null, bestD = maxDist;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const dx = e.pos.x - f.pos.x, dz = e.pos.z - f.pos.z;
      if (Math.abs(e.pos.y - f.pos.y) > 3.5) continue;
      const d = Math.hypot(dx, dz);
      if (d < bestD) { bestD = d; best = e; }
    }
    if (best) f.yaw = Math.atan2(best.pos.x - f.pos.x, best.pos.z - f.pos.z);
    return best;
  }

  private resolveAttack(f: Fighter) {
    if (f.ranged) {
      const target = this.enemies.find(e => e.alive && e === this.faceNearestEnemy(f, f.isHero ? 18 : f.aggro + 6));
      let dirX = Math.sin(f.yaw), dirZ = Math.cos(f.yaw);
      if (target) {
        const ty = target.pos.y + target.height * 0.55;
        const dx = target.pos.x - f.pos.x, dy = ty - (f.pos.y + f.height * 0.62), dz = target.pos.z - f.pos.z;
        const len = Math.hypot(dx, dy, dz) || 1;
        dirX = dx / len;
        this.spawnProjectile(f, new THREE.Vector3(dx / len, dy / len, dz / len));
      } else this.spawnProjectile(f, new THREE.Vector3(dirX, 0, dirZ).normalize());
      return;
    }
    if (!f.isHero) {
      const h = this.nearestAliveHero(f.pos, f.attackRange + 1.0);
      if (h) {
        f.yaw = Math.atan2(h.pos.x - f.pos.x, h.pos.z - f.pos.z);
        this.applyDamage(h, f.attackDmg, f);
      }
      return;
    }
    let hit = false;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const dx = e.pos.x - f.pos.x, dz = e.pos.z - f.pos.z;
      const d = Math.hypot(dx, dz);
      if (d > f.attackRange + e.radius || Math.abs(e.pos.y - f.pos.y) > 2.6) continue;
      const dot = d > 0.05 ? (Math.sin(f.yaw) * dx + Math.cos(f.yaw) * dz) / d : 1;
      if (dot < -0.15 && d > 1.0) continue;
      this.applyDamage(e, f.attackDmg, f);
      hit = true;
    }
    if (hit) this.audio.sfx(f.weapon === 'axe' ? 'axe_hitchar' : 'stab_body', 0.55, 0.95 + Math.random() * 0.1);
    else this.audio.sfx(f.weapon === 'axe' ? 'stab_ground' : 'stab_block', 0.22, 1);
  }

  private spawnProjectile(f: Fighter, dir: THREE.Vector3) {
    const kind: WeaponKind = f.kind === 'gnome_mage' ? 'staff' : f.kind === 'triton_shaman' ? 'fire' : 'spit';
    const mesh = createProjectileMesh(kind);
    const start = new THREE.Vector3(f.pos.x + dir.x * 0.7, f.pos.y + f.height * 0.62, f.pos.z + dir.z * 0.7);
    mesh.position.copy(start);
    this.world.scene.add(mesh);
    const speed = kind === 'staff' ? 19 : kind === 'fire' ? 11 : 13;
    const dmg = kind === 'staff' ? f.attackDmg : (ENEMY_STATS[f.kind]?.dmg ?? 2);
    const add = (d: THREE.Vector3) => {
      const m = createProjectileMesh(kind);
      m.position.copy(start);
      this.world.scene.add(m);
      this.projectiles.push({ mesh: m, pos: start.clone(), vel: d.clone().multiplyScalar(speed), life: 2.6, dmg, team: f.team, radius: kind === 'spit' ? 0.6 : 0.45, splash: kind === 'spit' ? 1.6 : 0, ownerId: f.id });
    };
    if (f.isBoss) {
      const base = Math.atan2(dir.x, dir.z);
      for (const off of [-0.28, 0, 0.28]) {
        const a = base + off;
        const len = Math.hypot(dir.x, dir.z, dir.y) || 1;
        add(new THREE.Vector3(Math.sin(a), dir.y / len, Math.cos(a)).normalize());
      }
    } else add(dir);
    this.audio.sfx(kind === 'staff' ? 'staff_flying' : kind === 'fire' ? 'fireball_shoot' : 'spit', 0.4, 1);
  }

  private nearestAliveHero(pos: THREE.Vector3, maxDist: number): Fighter | null {
    let best: Fighter | null = null, bestD = maxDist;
    for (const h of [this.heroes.thorvald, this.heroes.fafnir]) {
      if (!h.alive) continue;
      const d = Math.hypot(h.pos.x - pos.x, h.pos.z - pos.z);
      if (Math.abs(h.pos.y - pos.y) > 6) continue;
      if (d < bestD) { bestD = d; best = h; }
    }
    return best;
  }

  applyDamage(target: Fighter, dmg: number, source: Fighter) {
    if (!target.alive) return;
    target.hp -= dmg;
    target.hurtT = 0.2;
    this.flashHurt(target);
    const dx = target.pos.x - source.pos.x, dz = target.pos.z - source.pos.z;
    const d = Math.hypot(dx, dz) || 1;
    const kb = target.isBoss ? 0.4 : target.isHero ? 1.8 : 2.6;
    target.knockX += (dx / d) * kb;
    target.knockZ += (dz / d) * kb;
    if (target.isHero) {
      this.ui.flashDamage();
      this.audio.sfx('stab_body', 0.5, 0.9);
      this.combatT = 4;
      if (target === this.activeHero()) this.updateHeroCards();
    } else {
      this.combatT = Math.max(this.combatT, 5);
      if (target.state === 'idle' || target.state === 'patrol' || target.state === 'return') target.state = 'chase';
      const snd = target.kind === 'spider' ? 'spider_damage' : target.kind === 'spider_boss' ? 'triton_damage' : target.kind === 'triton_shaman' ? 'triton_damage' : 'triton_damage';
      this.audio.sfx(snd, 0.42, 0.9 + Math.random() * 0.25);
    }
    if (target.hp <= 0) this.killFighter(target, source);
  }

  private killFighter(f: Fighter, source?: Fighter) {
    f.alive = false;
    f.hp = 0;
    f.attackTimer = 0;
    const a = animNames(f);
    setAnim(f, 'death', a.death, false, 1.1, true);
    f.deadT = 0;
    if (f.isHero) {
      f.root.visible = true;
      this.ui.flashDamage();
      this.audio.sfx('triton_death', 0.6, 0.8);
      this.ui.toast(`${this.heroName(f)} пал!`);
      this.updateHeroCards(true);
      const other = this.heroes[this.active === 'thorvald' ? 'fafnir' : 'thorvald'];
      if (other.alive) {
        this.switchHero();
        this.ui.toast(`Вы переключились на ${this.heroName(other)}`);
      } else this.gameOver();
      return;
    }
    this.kills++;
    if (this.scenario.active) {
      const handled = this.scenario.onEnemyDeath(f);
      if (f === this.boss) { this.ui.setBoss('', null); }
      this.audio.sfx(f.kind === 'spider' ? 'spider_death' : 'triton_death', 0.5, 0.9 + Math.random() * 0.2);
      if (!handled && !f.isBoss) this.dropLoot(f.pos, 1 + (Math.random() < 0.3 ? 1 : 0), Math.random() < 0.22 ? 1 : 0);
      return;
    }
    if (f.isBoss) {
      this.ui.setBoss('', null);
      this.audio.sfx('spider_death', 0.9, 0.7);
      this.dropLoot(f.pos, 8, 4);
      this.setStage(17);
      return;
    }
    this.audio.sfx(f.kind === 'spider' ? 'spider_death' : 'triton_death', 0.5, 0.9 + Math.random() * 0.2);
    if (f.kind === 'spider' && this.stage === 3) {
      this.dropSpiderCoin(f.pos);
    } else {
      this.dropLoot(f.pos, 1 + (Math.random() < 0.3 ? 1 : 0), Math.random() < 0.22 ? 1 : 0);
    }
    if (this.stage === 3 || this.stage === 4 || this.stage === 9 || this.stage === 11) this.updateObjective();
    void source;
  }

  private dropLoot(pos: THREE.Vector3, coins: number, crystals: number) {
    const add = (script: string, ox: number, oz: number) => {
      const g = this.groundAt(pos.x + ox, pos.z + oz, pos.y + 1.5, 0.3);
      const p = createPickup(script, 'drop', new THREE.Vector3(pos.x + ox, Math.max(g, pos.y) + 0.45, pos.z + oz));
      this.pickups.push(p);
      this.world.scene.add(p.root);
    };
    for (let i = 0; i < coins; i++) {
      const a = Math.random() * Math.PI * 2, r = 0.5 + Math.random() * 1.1;
      add('coin_gold', Math.cos(a) * r, Math.sin(a) * r);
    }
    for (let i = 0; i < crystals; i++) {
      const a = Math.random() * Math.PI * 2, r = 0.6 + Math.random() * 0.9;
      add(Math.random() < 0.5 ? 'crystall_blue' : 'crystall_yellow', Math.cos(a) * r, Math.sin(a) * r);
    }
  }

  private dropSpiderCoin(pos: THREE.Vector3) {
    const ox = (Math.random() - 0.5) * 1.2, oz = (Math.random() - 0.5) * 1.2;
    const g = this.groundAt(pos.x + ox, pos.z + oz, pos.y + 1.5, 0.3);
    const p = createPickup('coin_gold', 'spider_drop', new THREE.Vector3(pos.x + ox, Math.max(g, pos.y) + 0.45, pos.z + oz));
    p.spider = true;
    p.value = 1;
    this.pickups.push(p);
    this.world.scene.add(p.root);
  }

  gameOver() {
    this.ended = true;
    this.audio.playMusic('main_theme');
    this.ui.setBoss('', null);
    this.ui.showEnd(false, { gold: this.gold, crystals: this.crystals, kills: this.kills, time: this.formatTime(this.timePlayed) });
  }

  private collectPickup(p: Pickup) {
    if (p.taken) return;
    p.taken = true;
    p.root.visible = false;
    if (this.scenario.active) {
      const heroName = this.active === 'thorvald' ? 'Thorvald' : 'Fafnir';
      if (this.scenario.onPickup(p, heroName)) { this.updateStats(); this.scenario.syncObjective(); return; }
    }
    const s = p.script.toLowerCase();
    if (p.spider) {
      this.spiderCoins++;
      this.gold += p.value;
      this.audio.sfx('coin' + (1 + Math.floor(Math.random() * 3)), 0.4, 0.95 + Math.random() * 0.15);
      this.updateObjective();
    } else if (s === 'coin_gold') {
      this.gold += p.value;
      this.audio.sfx('coin' + (1 + Math.floor(Math.random() * 3)), 0.4, 0.95 + Math.random() * 0.15);
    } else if (s.startsWith('crystall')) {
      this.crystals += 1;
      this.audio.sfx('crystal' + (1 + Math.floor(Math.random() * 3)), 0.5, 0.95 + Math.random() * 0.15);
    } else if (s === 'bottle') {
      this.potions += 1;
      this.ui.toast('Подобрано зелье здоровья');
      this.audio.sfx('health', 0.5, 1);
    } else if (s === 'sly_coin_1') {
      this.audio.sfx('key', 0.6, 1);
      this.ui.toast('Монета Слая подобрана');
      if (this.stage === 0) this.setStage(1);
    } else if (s === 'matches') {
      this.audio.sfx('key', 0.7, 0.9);
      if (this.stage === 14) { this.ui.toast('Спички найдены!'); this.setStage(15); }
      else { this.ui.toast('Спички найдены'); if (this.stage < 14) this.ui.toast('Спички ещё пригодятся'); }
    } else if (s === 'l1_r5_key') {
      this.audio.sfx('key', 0.6, 1);
      this.ui.toast('Подобран серебряный ключ');
    } else if (p.special) {
      this.audio.sfx('key', 0.6, 1);
      this.ui.toast(`${p.label} подобран`);
    } else {
      this.gold += 1;
      this.audio.sfx('coin1', 0.35, 1.1);
      if (p.label !== 'Trinket' && p.label !== 'Gold') this.ui.toast(`Подобрано: ${p.label}`);
    }
    this.updateStats();
  }

  private drinkPotion() {
    const h = this.activeHero();
    if (!h.alive || this.potions <= 0 || h.hp >= h.maxHp) return;
    this.potions--;
    h.hp = Math.min(h.maxHp, h.hp + 5);
    this.audio.sfx('health', 0.6, 1.05);
    this.ui.toast(`${this.heroName(h)} выпивает зелье (+5 HP)`);
    this.updateStats();
    this.updateHeroCards(true);
  }

  private interact() {
    if (!this.inGame || this.paused || this.ended) return;
    const h = this.activeHero();
    if (!h.alive) return;
    if (this.scenario.active) {
      const heroName = this.active === 'thorvald' ? 'Thorvald' : 'Fafnir';
      if (this.scenario.interact(heroName)) { this.updateHeroCards(true); return; }
    }
    if (dist2(h.pos.x, h.pos.z, this.sly.pos.x, this.sly.pos.z) < 2.9 && Math.abs(h.pos.y - this.sly.pos.y) < 2.5) {
      this.talkSly();
      return;
    }
    let best: Useable | null = null, bestD = 2.9;
    for (const u of this.usables) {
      const d = dist2(h.pos.x, h.pos.z, u.pos.x, u.pos.z);
      if (d < bestD && Math.abs(h.pos.y - u.pos.y) < 2.8) { bestD = d; best = u; }
    }
    if (!best) return;
    if (best.kind === 'chest') {
      if (best.used) { this.ui.toast('Сундук пуст'); return; }
      best.used = true;
      this.audio.sfx('lever', 0.5, 1.2);
      const items = best.prop.items ?? [];
      let count = 0;
      for (const it of items) {
        const a = Math.random() * Math.PI * 2, r = 0.6 + Math.random() * 0.9;
        const x = best.pos.x + Math.cos(a) * r, z = best.pos.z + Math.sin(a) * r;
        const y = this.groundAt(x, z, best.pos.y + 1.8, 0.3);
        const p = createPickup((it.item || 'coin_gold').toLowerCase(), 'chest', new THREE.Vector3(x, Math.max(y, best.pos.y) + 0.45, z));
        if (p.script === 'coin_gold' && it.type === 1) p.value = Math.max(1, Number(it.score) || 2);
        if (p.script.includes('scroll')) p.label = 'Свиток';
        this.pickups.push(p); this.world.scene.add(p.root);
        count++;
      }
      this.audio.sfx('coin2', 0.5, 1);
      this.ui.toast(`Сундук открыт (предметов: ${count})`);
      if (this.stage === 6 && best.name.toLowerCase().startsWith('sunduk1_r1')) this.setStage(7);
    } else if (best.kind === 'lever') {
      if (best.used) { return; }
      if (this.stage === 2 && best.name.toLowerCase().startsWith('rychag1_r1') && this.active !== 'fafnir') {
        const line = this.texts.phrases.Thorvald?.['Lever_answer1'] ?? 'Слишком сложный механизм. Только Фафнир разберётся.';
        this.ui.showDialog([{ portrait: 'game/ui/thorvald.png', name: 'Торвальд', text: line }]);
        return;
      }
      best.used = true;
      this.audio.sfx('lever', 0.7, 0.95);
      const barrier = this.world.nearestBarrier(best.pos, 80);
      if (barrier) { this.world.setBarrier(barrier, false); this.openedBarriers.add(barrier); this.ui.toast('Рядом открылись ворота'); }
      else this.ui.toast('Механизм щёлкнул где-то в стене');
      if (this.stage === 2 && best.name.toLowerCase().startsWith('rychag1_r1')) { this.leverUsedStage[2] = true; this.setStage(3); }
    } else if (best.kind === 'save') {
      h.hp = h.maxHp;
      const other = this.companion();
      if (other.alive) other.hp = other.maxHp;
      this.lastSavePos.copy(h.pos);
      this.audio.sfx('crystal_all', 0.6, 1);
      this.saveGame();
      this.ui.toast('Здоровье восстановлено, игра сохранена');
      this.updateHeroCards(true);
    } else {
      this.ui.toast('Здесь ничего интересного');
    }
  }

  private talkSly() {
    const portrait = 'game/ui/sly.png';
    const say = (lines: string[], onDone?: () => void) => {
      this.ui.showDialog(lines.map(text => ({ portrait, name: 'Слай', text })), onDone);
    };
    const b10 = this.texts.slyBlocks.find(b => b.Axe) ?? {};
    if (this.stage === 0) {
      say(['Моя монета закатилась за камень возле дома. Достань её, Торвальд, а я пока присмотрю за хозяйством.']);
      return;
    }
    if (this.stage === 1) {
      const lines = [this.slyLine('coin1'), this.slyLine('coin2'), this.slyLine('coin3'), b10.Axe ?? 'Ну вот. Теперь этот топор по праву принадлежит тебе. Держи!'].filter(Boolean);
      say(lines, () => {
        this.heroes.thorvald.weapon = 'axe';
        this.heroes.thorvald.animState = '';
        this.audio.sfx('magic_effect', 0.7, 1);
        this.ui.toast('Торвальд получил топор!');
        this.updateHeroCards(true);
        this.setStage(2);
      });
      return;
    }
    if (this.stage === 2) {
      say([this.slyLine('ironic2', 'Ну что, Фафнир, зажжёшь свет надежды в этой дыре? Дёрни рычаг в туннеле!'), b10.Back_to_house ?? '']);
      return;
    }
    if (this.stage === 5) {
      const lines = [this.slyLine('chest1'), this.slyLine('chest2'), this.slyLine('chest3')].filter(Boolean);
      say(lines.length ? lines : ['Недалеко от дома, на болоте, я видел интереснейший сундучок. Доберись до него, Фафнир!'], () => {
        this.moveSly(13.8, -34.6);
        this.setStage(6);
      });
      return;
    }
    if (this.stage === 7) {
      const staffLine = b10.Staff ?? 'Сомнительное сокровище, но обещание торговца дороже любого золота! Вот тебе посох, служивший многим поколениям пастухов. Э… я хотел сказать: магов!';
      say([staffLine], () => {
        this.heroes.fafnir.weapon = 'staff';
        this.heroes.fafnir.animState = '';
        this.audio.sfx('magic_effect', 0.7, 1.1);
        this.ui.toast('Фафнир получил посох!');
        this.updateHeroCards(true);
        this.staffStageT = 0;
        this.setStage(8);
      });
      return;
    }
    if (this.stage === 8) {
      say([this.slyLine('Staff', 'Как по заказу. Можешь испытать посох в деле.')]);
      return;
    }
    if (this.stage === 3 || this.stage === 4) {
      say(['Пауки в загоне к востоку отсюда! Собери монеты, которые они обронили.']);
      return;
    }
    if (this.stage === 9) {
      say(['Отличная работа, Фафнир! Теперь возвращайтесь к дому.']);
      return;
    }
    if (this.stage === 10) {
      say([this.slyLine('enter', 'Иногда вместо того, чтобы искать выход, нужно найти вход.')]);
      return;
    }
    if (this.stage === 11) {
      const lines = [this.slyLine('no_time'), this.slyLine('balloon'), this.slyLine('prompting')].filter(Boolean);
      say(lines.length ? lines : ['У нас очень мало времени, братья.']);
      return;
    }
    if (this.stage === 14) {
      say(['Спички лежат в подземелье с колоннами. Ищите вход вниз!']);
      return;
    }
    say(['Не отставайте, братья! Тени не ждут.']);
  }

  private updateCompanion(dt: number, frozen: boolean) {
    const comp = this.companion();
    const active = this.activeHero();
    if (!comp.alive) return;
    if (!frozen) {
      const d = dist2(comp.pos.x, comp.pos.z, active.pos.x, active.pos.z);
      if (d > 55) {
        const g = this.groundAt(active.pos.x - Math.sin(active.yaw) * 1.6, active.pos.z - Math.cos(active.yaw) * 1.6, active.pos.y + 2.5, comp.radius);
        comp.pos.set(active.pos.x - Math.sin(active.yaw) * 1.6, g, active.pos.z - Math.cos(active.yaw) * 1.6);
        comp.vy = 0; comp.grounded = true;
      }
      let target: Fighter | null = null, bestD = 11;
      for (const e of this.enemies) {
        if (!e.alive) continue;
        if (Math.abs(e.pos.y - comp.pos.y) > 4) continue;
        const eToActive = dist2(e.pos.x, e.pos.z, active.pos.x, active.pos.z);
        const eToComp = dist2(e.pos.x, e.pos.z, comp.pos.x, comp.pos.z);
        if (eToActive > 16 && eToComp > 9) continue;
        const dd = eToComp;
        if (dd < bestD) { bestD = dd; target = e; }
      }
      let vx = 0, vz = 0;
      const attacking = comp.attackTimer > 0;
      if (this.scenario.active && !this.luaFollow) {
        target = null;
        vx = 0; vz = 0;
        comp.yaw = Math.atan2(active.pos.x - comp.pos.x, active.pos.z - comp.pos.z);
      } else if (target) {
        const dx = target.pos.x - comp.pos.x, dz = target.pos.z - comp.pos.z;
        const dd = Math.hypot(dx, dz) || 1;
        const wantRange = comp.kind === 'gnome_mage' ? 9 : Math.max(1.6, comp.attackRange - 0.8);
        comp.yaw = Math.atan2(dx, dz);
        if (comp.attackCd <= 0 && comp.attackTimer <= 0 && dd <= (comp.kind === 'gnome_mage' ? 14 : comp.attackRange + target.radius)) {
          this.startAttack(comp, false);
        } else if (dd > wantRange) {
          const sp = attacking ? comp.speed * 0.35 : comp.speed;
          vx = (dx / dd) * sp; vz = (dz / dd) * sp;
        }
      } else {
        const dx = active.pos.x - comp.pos.x, dz = active.pos.z - comp.pos.z;
        const dd = Math.hypot(dx, dz) || 1;
        if (dd > 3.2) {
          const sp = (attacking ? comp.speed * 0.35 : comp.speed) * (dd > 12 ? 1.25 : 1);
          vx = (dx / dd) * sp; vz = (dz / dd) * sp;
          comp.yaw = Math.atan2(dx, dz);
        } else comp.yaw = Math.atan2(active.pos.x - comp.pos.x, active.pos.z - comp.pos.z);
      }
      const moving = Math.hypot(vx, vz) > 0.2;
      const res = this.world.collision.move(comp.pos, vx + comp.knockX, comp.vy, vz + comp.knockZ, dt, comp.radius, comp.height, comp.grounded, false, 9.5, 24);
      comp.vy = res.vy; comp.grounded = res.grounded;
      comp.knockX *= Math.exp(-9 * dt); comp.knockZ *= Math.exp(-9 * dt);
      if (comp.attackTimer <= 0 && comp.animLock <= 0) selectLocomotion(comp, moving, !!target);
    }
    const dA = dist2(comp.pos.x, comp.pos.z, active.pos.x, active.pos.z);
    if (dA < 75) {
      comp.player.update(dt);
      this.tickFighterTimers(comp, dt);
    }
    comp.root.position.copy(comp.pos);
    comp.root.rotation.y = comp.yaw;
  }

  private tickFighterTimers(f: Fighter, dt: number) {
    if (f.attackCd > 0) f.attackCd -= dt;
    if (f.hurtT > 0) { f.hurtT -= dt; if (f.hurtT <= 0) this.clearHurt(f); }
    if (f.animLock > 0) f.animLock -= dt;
    if (f.attackTimer > 0) {
      f.attackTimer -= dt;
      if (!f.attackHit && f.attackTimer <= 0.24) {
        f.attackHit = true;
        this.resolveAttack(f);
      }
      if (f.attackTimer <= 0) { f.attackTimer = 0; f.animLock = 0; }
    }
    if (f.isHero && f.alive && f.grounded) {
      if (f.hp > 0 && f.hp <= f.maxHp * 0.35 && this.potions > 0 && f === this.activeHero()) this.drinkPotion();
    }
  }

  private updateEnemies(dt: number, frozen: boolean) {
    const active = this.activeHero();
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      const dToActive = dist2(e.pos.x, e.pos.z, active.pos.x, active.pos.z);
      const near = dToActive < 95;
      if (!e.alive) {
        e.deadT += dt;
        if (near) e.player.update(dt);
        if (e.deadT > 3 && e.root.visible) {
          e.pos.y -= dt * 0.35;
          e.root.position.y = e.pos.y;
        }
        if (e.deadT > 7) {
          this.world.scene.remove(e.root);
          this.enemies.splice(i, 1);
        }
        continue;
      }
      if (frozen || !near) continue;
      e.attackCd -= dt;
      if (e.hurtT > 0) { e.hurtT -= dt; if (e.hurtT <= 0) this.clearHurt(e); }
      if (e.animLock > 0) e.animLock -= dt;
      if (e.attackTimer > 0) {
        e.attackTimer -= dt;
        if (!e.attackHit && e.attackTimer <= 0.24) {
          e.attackHit = true;
          this.resolveAttack(e);
        }
        if (e.attackTimer <= 0) { e.attackTimer = 0; e.animLock = 0; }
      }
      const hero = this.nearestAliveHero(e.pos, e.aggro);
      let vx = 0, vz = 0, moving = false, inCombat = false;
      if (hero) {
        inCombat = true;
        if (e.state === 'idle' || e.state === 'patrol' || e.state === 'return') {
          e.state = 'chase';
          if (e.kind === 'triton_warrior' || e.kind === 'triton_shaman') this.audio.sfx('triton_growl', 0.3, 0.9 + Math.random() * 0.2);
        }
        const dx = hero.pos.x - e.pos.x, dz = hero.pos.z - e.pos.z;
        const dd = Math.hypot(dx, dz) || 1;
        const dy = hero.pos.y - e.pos.y;
        const inRange = e.ranged ? dd <= e.attackRange && Math.abs(dy) < 8 : dd <= e.attackRange + hero.radius;
        if (!e.isBoss || (dd > 5 || Math.random() < 0.5)) e.yaw = Math.atan2(dx, dz);
        if (inRange) {
          if (e.attackCd <= 0 && e.attackTimer <= 0) this.startAttack(e, false);
        } else if (Math.abs(dy) < 6) {
          const sp = e.attackTimer > 0 ? e.speed * 0.3 : e.speed;
          if (e.isBoss && dd < 5) { vx = (-dz / dd) * sp * 0.7; vz = (dx / dd) * sp * 0.7; }
          else { vx = (dx / dd) * sp; vz = (dz / dd) * sp; }
          moving = true;
        }
      } else {
        if (e.state === 'chase') e.state = 'return';
        const homeD = dist2(e.pos.x, e.pos.z, e.home.x, e.home.z);
        if (e.state === 'return' && homeD > 1.5) {
          const dx = e.home.x - e.pos.x, dz = e.home.z - e.pos.z;
          const dd = Math.hypot(dx, dz) || 1;
          vx = (dx / dd) * e.speed * 0.8; vz = (dz / dd) * e.speed * 0.8; moving = true;
          e.yaw = Math.atan2(dx, dz);
        } else if (e.patrol.length > 1) {
          if (e.state !== 'patrol') { e.state = 'patrol'; e.patrolWait = 0; }
          if (e.patrolWait > 0) e.patrolWait -= dt;
          else {
            const pt = e.patrol[e.patrolIdx % e.patrol.length];
            const dx = pt.x - e.pos.x, dz = pt.z - e.pos.z;
            const dd = Math.hypot(dx, dz);
            if (dd < 1.2) { e.patrolIdx = (e.patrolIdx + 1) % e.patrol.length; e.patrolWait = 1 + Math.random() * 1.5; }
            else { vx = (dx / dd) * e.speed * 0.55; vz = (dz / dd) * e.speed * 0.55; moving = true; e.yaw = Math.atan2(dx, dz); }
          }
        } else if (e.state === 'return' && homeD <= 1.5) e.state = 'idle';
      }
      if (moving && e.attackTimer <= 0) {
        const res = this.world.collision.move(e.pos, vx + e.knockX, e.vy, vz + e.knockZ, dt, e.radius, e.height, e.grounded, false, 9.5, 24);
        e.vy = res.vy; e.grounded = res.grounded;
      } else {
        const res = this.world.collision.move(e.pos, e.knockX, e.vy, e.knockZ, dt, e.radius, e.height, e.grounded, false, 9.5, 24);
        e.vy = res.vy; e.grounded = res.grounded;
      }
      e.knockX *= Math.exp(-10 * dt); e.knockZ *= Math.exp(-10 * dt);
      if (e.attackTimer <= 0 && e.animLock <= 0) selectLocomotion(e, moving, inCombat);
      if (moving) {
        e.stuckT += dt;
        if (e.stuckT > 1.2) {
          const moved = Math.hypot(e.pos.x - e.lastX, e.pos.z - e.lastZ);
          if (moved < 0.25) {
            const ang = Math.random() * Math.PI * 2;
            const sx = e.pos.x + Math.sin(ang) * 0.9, sz = e.pos.z + Math.cos(ang) * 0.9;
            const g = this.groundAt(sx, sz, e.pos.y + 1.2, e.radius);
            if (Math.abs(g - e.pos.y) < 1.5) { e.pos.x = sx; e.pos.z = sz; }
          }
          e.stuckT = 0; e.lastX = e.pos.x; e.lastZ = e.pos.z;
        }
      }
      e.root.position.copy(e.pos);
      e.root.rotation.y = e.yaw;
      if (dToActive < 75) e.player.update(dt);
      if (e.isBoss) this.ui.setBoss('Королева пауков', e.hp / e.maxHp);
    }
  }

  private updateProjectiles(dt: number) {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      const step = p.vel.clone().multiplyScalar(dt);
      p.pos.add(step);
      p.mesh.position.copy(p.pos);
      let remove = p.life <= 0;
      if (!remove) {
        const targets = p.team === 0 ? this.enemies : [this.heroes.thorvald, this.heroes.fafnir];
        for (const t of targets) {
          if (!t.alive) continue;
          const dx = t.pos.x - p.pos.x, dz = t.pos.z - p.pos.z;
          const dy = t.pos.y + t.height * 0.5 - p.pos.y;
          if (Math.hypot(dx, dz) < t.radius + p.radius && Math.abs(dy) < t.height * 0.7 + p.radius) {
            const owner = p.team === 0 ? this.heroes.thorvald : (this.enemies.find(e => e.id === p.ownerId) ?? this.activeHero());
            this.applyDamage(t, p.dmg, owner);
            if (p.splash > 0) {
              for (const t2 of targets) {
                if (t2 === t || !t2.alive) continue;
                if (Math.hypot(t2.pos.x - p.pos.x, t2.pos.z - p.pos.z) < p.splash) this.applyDamage(t2, Math.ceil(p.dmg / 2), owner);
              }
            }
            this.audio.sfx(p.team === 0 ? 'staff_explosion' : 'fireball_explosion', 0.35, 1.1);
            remove = true;
            break;
          }
        }
      }
      if (!remove) {
        const g = this.world.collision.findGround(p.pos.x, p.pos.z, 0.1, p.pos.y + 0.4, 0.2, 0.8);
        if (g !== null && p.pos.y <= g + 0.1) remove = true;
      }
      if (remove) {
        this.world.scene.remove(p.mesh);
        p.mesh.geometry.dispose();
        (p.mesh.material as THREE.Material).dispose();
        this.projectiles.splice(i, 1);
      }
    }
  }

  private updatePickups(dt: number) {
    const active = this.activeHero();
    const comp = this.companion();
    const aPos = active.pos, cPos = comp.pos;
    for (const p of this.pickups) {
      if (p.taken) continue;
      const dx = p.pos.x - aPos.x, dz = p.pos.z - aPos.z;
      const dxc = p.pos.x - cPos.x, dzc = p.pos.z - cPos.z;
      const near = dx * dx + dz * dz < 3600 || dxc * dxc + dzc * dzc < 3600;
      if (!near) continue;
      p.bob += dt * (p.special ? 2.2 : 1.4);
      p.root.position.y = p.pos.y + Math.sin(p.bob) * 0.14;
      p.root.rotation.y += dt * (p.special ? 2.4 : 1.7);
      if (p.special) p.root.scale.setScalar(1.1 + Math.sin(p.bob * 1.7) * 0.08);
      if (active.alive) {
        const d = Math.hypot(dx, dz);
        if (d < p.radius && Math.abs(aPos.y + 0.8 - p.pos.y) < 2.4) { this.collectPickup(p); continue; }
      }
      if (comp.alive) {
        const d = Math.hypot(dxc, dzc);
        if (d < p.radius * 0.85 && Math.abs(cPos.y + 0.8 - p.pos.y) < 2.4) this.collectPickup(p);
      }
    }
  }

  private updatePrompt() {
    if (this.scenario.active) return;
    const h = this.activeHero();
    if (!h.alive || this.ui.dialogOpen()) { this.ui.setPrompt(null); return; }
    if (dist2(h.pos.x, h.pos.z, this.sly.pos.x, this.sly.pos.z) < 2.9 && Math.abs(h.pos.y - this.sly.pos.y) < 2.5) {
      this.ui.setPrompt('Говорить со Слаем');
      return;
    }
    let label: string | null = null, bestD = 2.9;
    for (const u of this.usables) {
      if (u.used) continue;
      const d = dist2(h.pos.x, h.pos.z, u.pos.x, u.pos.z);
      if (d < bestD && Math.abs(h.pos.y - u.pos.y) < 2.8) { bestD = d; label = u.kind === 'chest' ? 'Открыть сундук' : u.kind === 'lever' ? 'Дёрнуть рычаг' : u.kind === 'save' ? 'Сохранить игру' : 'Осмотреть'; }
    }
    this.ui.setPrompt(label);
  }

  private updateQuest(dt: number) {
    const s = this.stage;
    switch (s) {
      case 3:
        if (this.aliveCount(['room2_spider']) === 0) this.setStage(4);
        break;
      case 4:
        if (this.spiderCoins >= 4) { this.moveSly(84.5, -48.5); this.setStage(5); this.ui.toast('Слай появился у загона!'); }
        break;
      case 8:
        this.staffStageT += dt;
        if (performance.now() - this.stageEnteredAt > 1200) { this.spawnExtraSpiders(); this.setStage(9); }
        break;
      case 9:
        if (this.aliveCount(['fafnir_spider']) === 0) this.setStage(10);
        break;
      case 10:
        if (this.inRegion('tutorial_l5', 1) || this.inRegion('start_fafnir_rgn', 2)) { this.setStage(11); this.ui.toast('Обучение завершено!'); }
        break;
      case 11:
        if (this.inRegion('feya_rgn2', 2) && !this.swampSpawned) {
          this.swampSpawned = true;
          for (const nm of ['room2_triton1', 'room2_triton2', 'room2_triton3', 'room2_triton4', 'room2_triton5']) this.enableRespawn(nm, false);
        }
        if (this.inRegion('l1_r3_1', 1)) this.setStage(12);
        break;
      case 12:
        if (this.inRegion('l1_r5_1', 1)) this.setStage(13);
        break;
      case 13:
        if (this.inRegion('l1_r8_1', 1)) this.setStage(14);
        break;
      case 14:
        if (this.pickups.find(p => p.script === 'matches' && p.taken)) this.setStage(15);
        break;
      case 15:
        if (this.inRegion('l1_r11_1', 2)) this.setStage(16);
        break;
      case 16:
        if (this.boss && !this.boss.alive && !this.ended) this.setStage(17);
        break;
      default: break;
    }
  }

  private checkHeroFall() {
    const a = this.activeHero();
    if (a.alive && (a.pos.y < -70 || Math.abs(a.pos.x) > 1200 || Math.abs(a.pos.z) > 1200)) {
      const g = this.groundAt(this.lastSavePos.x, this.lastSavePos.z, this.lastSavePos.y + 3, a.radius);
      a.pos.set(this.lastSavePos.x, g, this.lastSavePos.z);
      a.vy = 0; a.grounded = true;
      this.ui.toast('You were pulled back to safety');
    }
  }

  private updateGame(dt: number) {
    this.timePlayed += dt;
    if (this.scenario.active) this.scenario.update(dt);
    const active = this.activeHero();
    const comp = this.companion();
    const dialogOpen = this.ui.dialogOpen();
    const frozen = dialogOpen || this.scenario.isCinematic() || !this.scenario.inputEnabled;

    if (!frozen) {
      let ix = 0, iz = 0;
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) iz += 1;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) iz -= 1;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) ix += 1;
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) ix -= 1;
      if (this.keys.has('KeyQ')) this.camYaw += dt * 1.8;
      if (this.keys.has('KeyR')) this.camYaw -= dt * 1.8;
      const fx = -Math.sin(this.camYaw), fz = -Math.cos(this.camYaw);
      const rx = Math.cos(this.camYaw), rz = -Math.sin(this.camYaw);
      let mx = fx * iz + rx * ix, mz = fz * iz + rz * ix;
      const mlen = Math.hypot(mx, mz);
      const moving = active.alive && mlen > 0.05;
      if (moving) { mx /= mlen; mz /= mlen; }
      const jump = active.alive && this.keys.has('Space') && active.grounded;
      const speed = active.speed * (active.attackTimer > 0 ? 0.4 : 1);
      if (active.alive) {
        const res = this.world.collision.move(active.pos, mx * speed + active.knockX, active.vy, mz * speed + active.knockZ, dt, active.radius, active.height, active.grounded, jump, 9.5, 24);
        active.vy = res.vy; active.grounded = res.grounded;
        active.knockX *= Math.exp(-10 * dt); active.knockZ *= Math.exp(-10 * dt);
        if (moving) {
          if (active.attackTimer <= 0) active.yaw = Math.atan2(mx, mz);
          this.stepT += dt;
          if (this.stepT > 0.31 && active.grounded) {
            this.stepT = 0;
            this.audio.sfx('step' + (1 + Math.floor(Math.random() * 3)), 0.24, 0.9 + Math.random() * 0.2);
          }
        }
        if (active.attackTimer <= 0 && active.animLock <= 0) selectLocomotion(active, moving, false);
        if (active.attackTimer <= 0 && active.attackCd <= 0 && !active.grounded) setAnim(active, 'jump', animNames(active).jump, true, 1);
      }
      this.tickFighterTimers(active, dt);
      active.root.position.copy(active.pos);
      active.root.rotation.y = active.yaw;
      active.player.update(dt);

      this.updateCompanion(dt, false);
      this.updateEnemies(dt, false);
      this.updateProjectiles(dt);
      this.updatePickups(dt);
      this.checkHeroFall();
      if (this.scenario.active) {
        /* quest logic driven by original Lua scripts */
      } else if (this.genericMode) this.updateGenericQuest(dt);
      else {
        this.updateQuest(dt);
        if (this.stage === 16 && this.boss && !this.boss.alive && !this.ended) this.setStage(17);
      }

      if (active.alive && active.hp < active.maxHp * 0.35 && this.potions > 0) this.drinkPotion();

    } else {
      for (const f of [active, comp]) if (f.alive) f.player.update(dt);
    }

    visual: {
      this.sly.player.update(dt);
      this.sly.root.position.copy(this.sly.pos);
      this.sly.root.rotation.y = this.sly.yaw;
      const mouth = this.sly.pos;
      if (active.alive && dist2(active.pos.x, active.pos.z, mouth.x, mouth.z) < 8) {
        this.sly.yaw = Math.atan2(active.pos.x - mouth.x, active.pos.z - mouth.z);
      }

      this.ring.position.set(active.pos.x, active.pos.y + 0.06, active.pos.z);
      this.ring.visible = active.alive;

      const target = this.questTarget;
      if (target) {
        this.marker.visible = !this.ended && (this.stage !== 17);
        this.marker.position.set(target.x, target.y, target.z);
        this.markerTilt.rotation.y += dt * 1.6;
        this.markerTilt.position.y = 2.6 + Math.sin(performance.now() / 320) * 0.25;
      } else this.marker.visible = false;

      this.combatT = Math.max(0, this.combatT - dt);
      this.objT += dt;
      if (this.objT > 0.25) { this.objT = 0; this.updateObjective(); }

      const ct = this.camTarget;
      const want = new THREE.Vector3(active.pos.x, active.pos.y + 1.15, active.pos.z);
      ct.lerp(want, 1 - Math.exp(-9 * dt));
      const horiz = Math.cos(this.camPitch) * this.camDist;
      const cp = this.camPos;
      cp.set(ct.x + Math.sin(this.camYaw) * horiz, ct.y + Math.sin(this.camPitch) * this.camDist, ct.z + Math.cos(this.camYaw) * horiz);
      const cg = this.world.collision.findGround(cp.x, cp.z, 0.25, cp.y + 1.6, 0.5, 60);
      if (cg !== null && cp.y < cg + 0.9) cp.y = cg + 0.9;
      this.camera.position.copy(cp);
      this.camera.lookAt(ct);

      this.updateHeroCards();
      this.updatePrompt();

      this.mapT += dt;
      if (this.mapT > 0.08) {
        this.mapT = 0;
        const enemies = this.enemies.filter(e => e.alive && Math.abs(e.pos.x - active.pos.x) < 90 && Math.abs(e.pos.z - active.pos.z) < 90).map(e => ({ x: e.pos.x, z: e.pos.z, boss: e.isBoss }));
        this.ui.drawMinimap({
          px: active.pos.x, pz: active.pos.z, yaw: active.yaw,
          companion: comp.alive ? { x: comp.pos.x, z: comp.pos.z } : undefined,
          enemies, target: this.questTarget ? { x: this.questTarget.x, z: this.questTarget.z } : undefined,
          saves: this.saves,
        });
      }

      this.musicT += dt;
      if (this.musicT > 0.45) {
        this.musicT = 0;
        if (this.ended) { /* keep end music */ }
        else if (this.boss && this.boss.alive) this.audio.playMusic('action_boss');
        else {
          const danger = this.combatT > 0 || this.enemies.some(e => e.alive && (e.state === 'chase' || e.attackTimer > 0) && dist2(e.pos.x, e.pos.z, active.pos.x, active.pos.z) < 26);
          this.audio.playMusic(danger ? 'action' : this.exploreMusic());
        }
      }
    }
  }

  startLoop() {
    this.lastTime = performance.now();
    this.renderer.setAnimationLoop((now) => {
      const dt = Math.min(0.05, (now - this.lastTime) / 1000);
      this.lastTime = now;
      if (this.inGame && !this.paused) {
        if (!this.ended) this.updateGame(dt);
        else {
          const active = this.activeHero();
          if (active.alive) active.player.update(dt);
          for (const e of this.enemies) if (e.alive) e.player.update(dt);
        }
      }
      this.audio.update(dt);
      this.renderer.render(this.world.scene, this.camera);
    });
  }
}
