import * as THREE from 'three';
import type { AnimPlayer } from './baf';
import { SkinLibrary } from './skins';

export type HeroKey = 'thorvald' | 'fafnir';
export type WeaponKind = 'none' | 'axe' | 'staff' | 'club' | 'claw' | 'spit' | 'fire';

export interface Fighter {
  id: number;
  kind: string;
  name: string;
  isHero: boolean;
  heroKey?: HeroKey;
  team: number;
  pos: THREE.Vector3;
  vy: number;
  grounded: boolean;
  yaw: number;
  radius: number;
  height: number;
  hp: number;
  maxHp: number;
  speed: number;
  root: THREE.Group;
  model: THREE.Object3D;
  player: AnimPlayer;
  alive: boolean;
  weapon: WeaponKind;
  attackCd: number;
  attackTimer: number;
  attackHit: boolean;
  attackCdMax: number;
  attackDmg: number;
  attackRange: number;
  ranged: boolean;
  aggro: number;
  home: THREE.Vector3;
  patrol: THREE.Vector3[];
  patrolIdx: number;
  patrolWait: number;
  state: string;
  respawnName: string;
  isBoss: boolean;
  animState: string;
  animLock: number;
  walkSoundT: number;
  hurtT: number;
  deadT: number;
  stuckT: number;
  lastX: number;
  lastZ: number;
  knockX: number;
  knockZ: number;
}

export interface EnemyStats {
  hp: number;
  speed: number;
  radius: number;
  height: number;
  weapon: WeaponKind;
  aggro: number;
  range: number;
  cd: number;
  dmg: number;
  ranged: boolean;
  boss?: boolean;
}

export const CREATURE_SKIN: Record<string, string> = {
  razor_blade: 'knight',
  incorporeal_knight: 'knight',
  creepy_shadow: 'shadow',
  triton_crossbow: 'triton_warrior',
  MirrorFafnir: 'gnome_mage',
  MirrorThorvald: 'gnome_warrior',
  KayaFather: 'father',
  fire_ifrit: 'fire_ifrit_mage',
};

export const ENEMY_STATS: Record<string, EnemyStats> = {
  razor_blade: { hp: 3, speed: 3.5, radius: 0.5, height: 1.7, weapon: 'club', aggro: 12, range: 2.2, cd: 1.5, dmg: 2, ranged: false },
  incorporeal_knight: { hp: 4, speed: 3.0, radius: 0.5, height: 1.8, weapon: 'club', aggro: 13, range: 2.2, cd: 1.5, dmg: 2, ranged: false },
  pigmy_warrior: { hp: 2, speed: 3.8, radius: 0.4, height: 1.1, weapon: 'club', aggro: 11, range: 1.8, cd: 1.2, dmg: 1, ranged: false },
  pigmy_shooter: { hp: 2, speed: 3.2, radius: 0.4, height: 1.1, weapon: 'fire', aggro: 14, range: 10, cd: 2.2, dmg: 2, ranged: true },
  pigmy_commander: { hp: 4, speed: 3.5, radius: 0.45, height: 1.2, weapon: 'club', aggro: 12, range: 2.0, cd: 1.4, dmg: 2, ranged: false },
  cobble_drop: { hp: 3, speed: 2.6, radius: 0.5, height: 1.2, weapon: 'club', aggro: 11, range: 1.8, cd: 1.4, dmg: 2, ranged: false },
  creepy_shadow: { hp: 3, speed: 3.5, radius: 0.45, height: 1.7, weapon: 'claw', aggro: 13, range: 1.9, cd: 1.3, dmg: 2, ranged: false },
  ice_specter: { hp: 4, speed: 3.2, radius: 0.45, height: 1.7, weapon: 'fire', aggro: 15, range: 10, cd: 2.3, dmg: 3, ranged: true },
  slug: { hp: 2, speed: 2.4, radius: 0.5, height: 0.6, weapon: 'claw', aggro: 10, range: 1.7, cd: 1.3, dmg: 1, ranged: false },
  fire_ifrit_mage: { hp: 4, speed: 3.4, radius: 0.45, height: 1.9, weapon: 'fire', aggro: 15, range: 10, cd: 2.2, dmg: 3, ranged: true },
  fire_ifrit: { hp: 4, speed: 3.4, radius: 0.45, height: 1.9, weapon: 'fire', aggro: 15, range: 10, cd: 2.2, dmg: 3, ranged: true },
  triton_crossbow: { hp: 3, speed: 3.2, radius: 0.45, height: 1.6, weapon: 'fire', aggro: 15, range: 11, cd: 2.4, dmg: 2, ranged: true },
  MirrorFafnir: { hp: 3, speed: 3.5, radius: 0.42, height: 1.5, weapon: 'staff', aggro: 14, range: 12, cd: 1.6, dmg: 2, ranged: true },
  MirrorThorvald: { hp: 4, speed: 4.2, radius: 0.42, height: 1.5, weapon: 'axe', aggro: 13, range: 2.2, cd: 0.9, dmg: 2, ranged: false },
  KayaFather: { hp: 8, speed: 2.8, radius: 0.5, height: 1.75, weapon: 'club', aggro: 14, range: 2.4, cd: 1.5, dmg: 3, ranged: false, boss: true },
  shaggy_beast: { hp: 6, speed: 4.2, radius: 0.6, height: 1.9, weapon: 'claw', aggro: 14, range: 2.2, cd: 1.3, dmg: 3, ranged: false },
  triton_king: { hp: 26, speed: 3.4, radius: 1.3, height: 2.3, weapon: 'fire', aggro: 26, range: 12, cd: 1.8, dmg: 4, ranged: true, boss: true },
  spider: { hp: 2, speed: 3.8, radius: 0.55, height: 0.8, weapon: 'claw', aggro: 11, range: 1.9, cd: 1.25, dmg: 2, ranged: false },
  triton_warrior: { hp: 3, speed: 3.2, radius: 0.45, height: 1.6, weapon: 'club', aggro: 13, range: 2.1, cd: 1.45, dmg: 2, ranged: false },
  triton_shaman: { hp: 3, speed: 2.6, radius: 0.45, height: 1.6, weapon: 'fire', aggro: 16, range: 11, cd: 2.6, dmg: 3, ranged: true },
  spider_boss: { hp: 36, speed: 4.0, radius: 1.7, height: 4.0, weapon: 'spit', aggro: 34, range: 13, cd: 1.9, dmg: 4, ranged: true, boss: true },
};

export const HERO_INFO: Record<HeroKey, { skin: string; name: string; maxHp: number; speed: number; radius: number; height: number; portrait: string }> = {
  thorvald: { skin: 'gnome_warrior', name: 'Thorvald', maxHp: 15, speed: 5.6, radius: 0.42, height: 1.5, portrait: 'game/ui/thorvald.png' },
  fafnir: { skin: 'gnome_mage', name: 'Fafnir', maxHp: 15, speed: 5.2, radius: 0.42, height: 1.5, portrait: 'game/ui/fafnir.png' },
};

let nextId = 1;

export async function createHero(skins: SkinLibrary, key: HeroKey, pos: THREE.Vector3, yaw = 0): Promise<Fighter> {
  const info = HERO_INFO[key];
  const sk = await skins.create(info.skin);
  const f: Fighter = {
    id: nextId++, kind: info.skin, name: info.name, isHero: true, heroKey: key, team: 0,
    pos: pos.clone(), vy: 0, grounded: true, yaw, radius: info.radius, height: info.height,
    hp: info.maxHp, maxHp: info.maxHp, speed: info.speed, root: sk.root, model: sk.model, player: sk.player,
    alive: true, weapon: 'none', attackCd: 0, attackTimer: 0, attackHit: false, attackCdMax: 0.5, attackDmg: 3,
    attackRange: 2.6, ranged: false, aggro: 0, home: pos.clone(), patrol: [], patrolIdx: 0, patrolWait: 0,
    state: 'idle', respawnName: '', isBoss: false, animState: '', animLock: 0, walkSoundT: 0, hurtT: 0,
    deadT: 0, stuckT: 0, lastX: pos.x, lastZ: pos.z, knockX: 0, knockZ: 0,
  };
  sk.root.position.copy(pos);
  sk.root.rotation.y = yaw;
  return f;
}

export async function createEnemy(skins: SkinLibrary, kind: string, name: string, pos: THREE.Vector3, respawnName: string, yaw: number, patrol: THREE.Vector3[]): Promise<Fighter> {
  const st = ENEMY_STATS[kind] ?? ENEMY_STATS.triton_warrior;
  const sk = await skins.create(CREATURE_SKIN[kind] ?? kind);
  const f: Fighter = {
    id: nextId++, kind, name, isHero: false, team: 1,
    pos: pos.clone(), vy: 0, grounded: true, yaw, radius: st.radius, height: st.height,
    hp: st.hp, maxHp: st.hp, speed: st.speed, root: sk.root, model: sk.model, player: sk.player,
    alive: true, weapon: st.weapon, attackCd: Math.random() * 0.6, attackTimer: 0, attackHit: false,
    attackCdMax: st.cd, attackDmg: st.dmg, attackRange: st.range, ranged: st.ranged, aggro: st.aggro,
    home: pos.clone(), patrol, patrolIdx: 0, patrolWait: Math.random() * 2, state: 'idle', respawnName: respawnName.toLowerCase(),
    isBoss: !!st.boss, animState: '', animLock: 0, walkSoundT: 0, hurtT: 0, deadT: 0, stuckT: 0,
    lastX: pos.x, lastZ: pos.z, knockX: 0, knockZ: 0,
  };
  sk.root.position.copy(pos);
  sk.root.rotation.y = yaw;
  return f;
}

export function animNames(f: Fighter): { idle: string; run: string; attack: string; damage: string; death: string; jump: string; battle: string } {
  const k = f.kind;
  const w = f.weapon;
  if (k === 'gnome_warrior') {
    const axe = w === 'axe';
    return {
      idle: axe ? 'idle1_with_axe' : 'idle1',
      run: axe ? 'run_forward_with_axe' : 'run_forward_no_axe',
      attack: 'hit_two_hands',
      damage: axe ? 'damage_with_axe' : 'damage',
      death: 'death',
      jump: axe ? 'fall_with_axe' : 'fall',
      battle: axe ? 'stand_with_axe' : 'stand_battle',
    };
  }
  if (k === 'gnome_mage') {
    const st = w === 'staff';
    return {
      idle: st ? 'idle2_with_staff' : 'idle2',
      run: st ? 'run_forward_with_staff' : 'run_forward_no_staff',
      attack: 'fast_spell_no_legs',
      damage: 'damage',
      death: 'death',
      jump: st ? 'fall_with_staff' : 'fall',
      battle: st ? 'stand_with_staff' : 'stand_battle',
    };
  }
  if (k === 'triton_warrior') return { idle: 'stand', run: 'run', attack: 'bonus1', damage: 'damage', death: 'death', jump: 'jump', battle: 'stand_battle' };
  if (k === 'triton_shaman') return { idle: 'stand', run: 'run', attack: 'ranged_hit_1_no_legs', damage: 'damage', death: 'death', jump: 'jump', battle: 'stand_stressed' };
  if (k === 'spider') return { idle: 'stand', run: 'forward_move', attack: 'close_attack', damage: 'damage', death: 'death', jump: 'stand', battle: 'battle_stand' };
  if (k === 'spider_boss') return { idle: 'stand', run: 'run_forward', attack: 'spit', damage: 'damage', death: 'death', jump: 'stand', battle: 'stand_battle' };
  if (k === 'sly') return { idle: 'sly_dyshet', run: 'sly_dyshet', attack: 'sly_grozit_palcem', damage: 'sly_ne_v_kurse', death: 'sly_ne_v_kurse', jump: 'sly_dyshet', battle: 'sly_smeh' };
  const pick = (cands: string[]) => { for (const c of cands) if (f.player.has(c)) return c; return ''; };
  const first = pick(['stand', 'idle1', 'idle', 'stand_battle', 'sly_dyshet']);
  return {
    idle: first,
    run: pick(['run', 'run_forward', 'walk_forward', 'forward_move', 'walk']) || first,
    attack: pick(['hit_two_hands', 'attack', 'atack1', 'hit1', 'attack1', 'close_attack', 'far_attack', 'spit', 'shoot', 'ranged_hit_1_no_legs', 'bonus1']) || first,
    damage: pick(['damage', 'damage_with_axe', 'hit1', 'hit']) || first,
    death: pick(['death', 'lie_death', 'die']) || first,
    jump: pick(['jump', 'fall']) || first,
    battle: pick(['stand_battle', 'stand_battle_wiht_gauntlet', 'stand_stressed']) || first,
  };
}

export function setAnim(f: Fighter, state: string, anim: string, loop: boolean, speed = 1, restart = false) {
  if (!anim) return;
  if (f.animState === state + ':' + anim && !restart) return;
  f.animState = state + ':' + anim;
  if (!f.player.play(anim, { loop, speed, restart })) {
    const a = animNames(f);
    if (anim !== a.idle) {
      if (f.player.play(a.idle, { loop: true, speed: 1 })) { f.animState = state + ':' + a.idle; }
    }
  }
  if (!loop) f.animLock = Math.max(f.animLock, 0.01);
}

export function selectLocomotion(f: Fighter, moving: boolean, inCombat: boolean) {
  const a = animNames(f);
  if (!f.grounded) { setAnim(f, 'jump', a.jump, true, 1); return; }
  if (moving) setAnim(f, 'run', a.run, true, 1.35);
  else if (inCombat && f.weapon !== 'none' && !f.isHero) setAnim(f, 'battle', a.battle, true, 1);
  else setAnim(f, 'idle', a.idle, true, 1);
}

export interface Pickup {
  script: string;
  kind: string;
  name: string;
  pos: THREE.Vector3;
  root: THREE.Object3D;
  value: number;
  taken: boolean;
  radius: number;
  label: string;
  bob: number;
  special: boolean;
  questOnly?: boolean;
  spider?: boolean;
}

const matCache = new Map<string, THREE.Material>();
function mat(key: string, params: THREE.MeshStandardMaterialParameters): THREE.Material {
  let m = matCache.get(key);
  if (!m) { m = new THREE.MeshStandardMaterial(params); matCache.set(key, m); }
  return m;
}

function makeItemMesh(script: string): { obj: THREE.Object3D; kind: string; radius: number; label: string; special: boolean } {
  const s = script.toLowerCase();
  if (s === 'coin_gold') {
    const g = new THREE.CylinderGeometry(0.2, 0.2, 0.06, 14);
    g.rotateX(Math.PI / 2);
    const m = new THREE.Mesh(g, mat('coin', { color: 0xffc93c, emissive: 0x6a4200, emissiveIntensity: 0.6, metalness: 0.85, roughness: 0.25 }));
    return { obj: m, kind: 'coin', radius: 1.35, label: 'Gold', special: false };
  }
  if (s.startsWith('crystall')) {
    const col = s.includes('blue') ? 0x5ec8ff : s.includes('red') ? 0xff5a5a : s.includes('purple') ? 0xc27bff : 0xffe066;
    const g = new THREE.OctahedronGeometry(0.26, 0);
    g.scale(0.8, 1.25, 0.8);
    const m = new THREE.Mesh(g, mat('crys' + col, { color: col, emissive: col, emissiveIntensity: 0.55, metalness: 0.3, roughness: 0.15, transparent: true, opacity: 0.95 }));
    return { obj: m, kind: 'crystal', radius: 1.45, label: 'Crystal', special: false };
  }
  if (s === 'bottle') {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.19, 10, 8), mat('potion', { color: 0xe33131, emissive: 0x5a0b0b, emissiveIntensity: 0.6, roughness: 0.2 }));
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.16, 8), mat('glass', { color: 0xd9e6e8, roughness: 0.15, transparent: true, opacity: 0.85 }));
    neck.position.y = 0.2;
    g.add(body, neck);
    return { obj: g, kind: 'potion', radius: 1.3, label: 'Health Potion', special: false };
  }
  if (s === 'sly_coin_1') {
    const g = new THREE.CylinderGeometry(0.38, 0.38, 0.1, 20);
    g.rotateX(Math.PI / 2);
    const m = new THREE.Mesh(g, mat('slycoin', { color: 0xffdf6b, emissive: 0xb57a00, emissiveIntensity: 1.1, metalness: 0.9, roughness: 0.15 }));
    return { obj: m, kind: 'quest', radius: 1.9, label: "Sly's Coin", special: true };
  }
  if (s === 'axe') {
    const g = new THREE.Group();
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 1.1, 8), mat('wood', { color: 0x6b431f, roughness: 0.8 }));
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.34, 0.08), mat('steel', { color: 0xb9c4cc, metalness: 0.8, roughness: 0.25 }));
    blade.position.set(0.2, 0.4, 0);
    g.add(handle, blade);
    g.rotation.z = -0.5;
    return { obj: g, kind: 'axe', radius: 1.9, label: "Thorvald's Axe", special: true };
  }
  if (s === 'staff') {
    const g = new THREE.Group();
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 1.25, 8), mat('wood', { color: 0x6b431f, roughness: 0.8 }));
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), mat('orb', { color: 0x58d8ff, emissive: 0x2f9dff, emissiveIntensity: 1.4, roughness: 0.1 }));
    orb.position.y = 0.72;
    g.add(rod, orb);
    g.rotation.z = 0.35;
    return { obj: g, kind: 'staff', radius: 1.9, label: "Fafnir's Staff", special: true };
  }
  if (s === 'matches') {
    const g = new THREE.Group();
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.2, 0.14), mat('matchbox', { color: 0xd9482b, emissive: 0x5a1506, emissiveIntensity: 0.5, roughness: 0.5 }));
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), mat('flame', { color: 0xffd24a, emissive: 0xff7a00, emissiveIntensity: 1.6 }));
    tip.position.set(0.2, 0.16, 0);
    g.add(box, tip);
    return { obj: g, kind: 'quest', radius: 1.9, label: 'Matches', special: true };
  }
  if (s === 'l1_r5_key') {
    const g = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.05, 8, 14), mat('key', { color: 0xffd36b, emissive: 0x6b4300, emissiveIntensity: 0.6, metalness: 0.8, roughness: 0.3 }));
    const stem = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.4, 0.07), mat('key', { color: 0xffd36b, emissive: 0x6b4300, emissiveIntensity: 0.6, metalness: 0.8, roughness: 0.3 }));
    stem.position.y = -0.32;
    g.add(ring, stem);
    return { obj: g, kind: 'key', radius: 1.9, label: 'Silver Key', special: true };
  }
  if (s.includes('scroll') || s === 'quest_scroll' || s === 'tip' || s === 'papir') {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.42, 8), mat('scroll', { color: 0xf1dfb5, emissive: 0x4a3a1a, emissiveIntensity: 0.3, roughness: 0.8 }));
    m.rotation.z = Math.PI / 2;
    return { obj: m, kind: 'scroll', radius: 1.6, label: 'Scroll', special: false };
  }
  if (s.includes('feather')) {
    const m = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.5, 6), mat('feather', { color: 0xf5f0e0, emissive: 0x555555, emissiveIntensity: 0.3 }));
    m.rotation.z = 0.8;
    return { obj: m, kind: 'feather', radius: 1.7, label: 'Feather', special: false };
  }
  const m = new THREE.Mesh(new THREE.DodecahedronGeometry(0.2, 0), mat('misc', { color: 0x8fd0a0, emissive: 0x2a5a36, emissiveIntensity: 0.5, roughness: 0.4 }));
  return { obj: m, kind: 'misc', radius: 1.6, label: 'Trinket', special: false };
}

export function createPickup(script: string, name: string, pos: THREE.Vector3): Pickup {
  const { obj, kind, radius, label, special } = makeItemMesh(script);
  obj.position.copy(pos);
  const root = new THREE.Group();
  root.position.copy(pos);
  obj.position.set(0, 0, 0);
  root.add(obj);
  return { script, kind, name, pos: pos.clone(), root, value: 1, taken: false, radius, label, bob: Math.random() * Math.PI * 2, special };
}

export interface Projectile {
  mesh: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  dmg: number;
  team: number;
  radius: number;
  splash: number;
  ownerId: number;
}

export function createProjectileMesh(kind: WeaponKind): THREE.Mesh {
  if (kind === 'staff') {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), new THREE.MeshBasicMaterial({ color: 0x7fe6ff }));
    return m;
  }
  if (kind === 'fire') {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), new THREE.MeshBasicMaterial({ color: 0xff8c2a }));
    return m;
  }
  const m = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 10), new THREE.MeshBasicMaterial({ color: 0x9dff6b }));
  return m;
}
