import * as THREE from 'three';
import { fetchGzBuffer } from './util';

interface BafTrack {
  keys: Float32Array | null;
  single: Float32Array | null;
}

interface BafClip {
  name: string;
  duration: number;
  tracks: BafTrack[];
}

export class BafData {
  bones: string[];
  clips: Map<string, BafClip>;

  constructor(buffer: ArrayBuffer) {
    const dv = new DataView(buffer);
    const td = new TextDecoder();
    let p = 0;
    const readU32 = () => { const v = dv.getUint32(p, true); p += 4; return v; };
    const readU16 = () => { const v = dv.getUint16(p, true); p += 2; return v; };
    const readF64 = () => { const v = dv.getFloat64(p, true); p += 8; return v; };
    const readStr = () => {
      const len = readU16();
      const s = td.decode(new Uint8Array(buffer, p, len));
      p += len;
      return s;
    };
    const boneCount = readU32();
    const animCount = readU32();
    this.bones = [];
    for (let i = 0; i < boneCount; i++) this.bones.push(readStr());
    this.clips = new Map();
    for (let a = 0; a < animCount; a++) {
      const name = readStr();
      const duration = readF64();
      const tc = readU32();
      const tracks: BafTrack[] = [];
      for (let t = 0; t < tc; t++) {
        const keys = readU32();
        if (keys === 0) { tracks.push({ keys: null, single: null }); continue; }
        const arr = new Float32Array(buffer.slice(p, p + keys * 40));
        p += keys * 40;
        if (keys === 1) tracks.push({ keys: null, single: arr });
        else tracks.push({ keys: arr, single: null });
      }
      this.clips.set(name, { name, duration, tracks });
    }
  }

  static async load(url: string): Promise<BafData> {
    return new BafData(await fetchGzBuffer(url));
  }
}

interface BoundTrack {
  node: THREE.Object3D;
  keys: Float32Array | null;
  single: Float32Array | null;
}

const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();

export class BafPlayer {
  private data: BafData;
  private nodes: (THREE.Object3D | null)[];
  private clip: BafClip | null = null;
  private bound: BoundTrack[] = [];
  private bindPos: THREE.Vector3[] = [];
  private bindQuat: THREE.Quaternion[] = [];
  private bindScale: THREE.Vector3[] = [];
  time = 0;
  duration = 0;
  speed = 1;
  loop = true;
  playing = false;
  onFinish: (() => void) | null = null;

  constructor(root: THREE.Object3D, data: BafData) {
    this.data = data;
    const byName = new Map<string, THREE.Object3D>();
    root.traverse(o => { if (o.name && !byName.has(o.name)) byName.set(o.name, o); });
    this.nodes = data.bones.map(n => byName.get(n) || null);
    for (const n of this.nodes) {
      if (!n) { this.bindPos.push(new THREE.Vector3()); this.bindQuat.push(new THREE.Quaternion()); this.bindScale.push(new THREE.Vector3(1, 1, 1)); continue; }
      this.bindPos.push(n.position.clone());
      this.bindQuat.push(n.quaternion.clone());
      this.bindScale.push(n.scale.clone());
    }
  }

  has(name: string): boolean { return this.data.clips.has(name); }

  play(name: string, opts?: { loop?: boolean; speed?: number; onFinish?: () => void; restart?: boolean }): boolean {
    const clip = this.data.clips.get(name);
    if (!clip) return false;
    if (this.clip === clip && !opts?.restart && this.playing) {
      if (opts?.loop !== undefined) this.loop = opts.loop;
      if (opts?.speed !== undefined) this.speed = opts.speed;
      return true;
    }
    this.clip = clip;
    this.time = 0;
    this.duration = Math.max(clip.duration, 0.001);
    this.speed = opts?.speed ?? 1;
    this.loop = opts?.loop ?? true;
    this.onFinish = opts?.onFinish ?? null;
    this.playing = true;
    this.bound = [];
    for (let i = 0; i < clip.tracks.length && i < this.nodes.length; i++) {
      const node = this.nodes[i];
      const tr = clip.tracks[i];
      if (!node) continue;
      this.bound.push({ node, keys: tr.keys, single: tr.single });
    }
    this.apply(0);
    return true;
  }

  stop() { this.playing = false; }

  update(dt: number) {
    if (!this.playing || !this.clip) return;
    this.time += dt * this.speed;
    if (this.time >= this.duration) {
      if (this.loop) {
        this.time = this.time % this.duration;
      } else {
        this.time = this.duration;
        this.playing = false;
        this.apply(this.time);
        const cb = this.onFinish;
        this.onFinish = null;
        if (cb) cb();
        return;
      }
    }
    this.apply(this.time);
  }

  private apply(t: number) {
    for (let i = 0; i < this.nodes.length; i++) {
      const node = this.nodes[i];
      if (!node) continue;
      node.position.copy(this.bindPos[i]);
      node.quaternion.copy(this.bindQuat[i]);
      node.scale.copy(this.bindScale[i]);
    }
    const f = this.duration > 0 ? t / this.duration : 0;
    for (const b of this.bound) {
      if (b.single) {
        this.writeKey(b.node, b.single, 0);
      } else if (b.keys) {
        const n = b.keys.length / 10;
        const k = Math.min(n - 1, Math.max(0, f * (n - 1)));
        const i0 = Math.floor(k), i1 = Math.min(n - 1, i0 + 1), a = k - i0;
        const o0 = i0 * 10, o1 = i1 * 10;
        const arr = b.keys;
        _q.set(-arr[o0], -arr[o0 + 1], arr[o0 + 2], arr[o0 + 3]);
        _q2.set(-arr[o1], -arr[o1 + 1], arr[o1 + 2], arr[o1 + 3]);
        b.node.quaternion.copy(_q.slerp(_q2, a));
        b.node.scale.set(
          arr[o0 + 4] + (arr[o1 + 4] - arr[o0 + 4]) * a,
          arr[o0 + 5] + (arr[o1 + 5] - arr[o0 + 5]) * a,
          arr[o0 + 6] + (arr[o1 + 6] - arr[o0 + 6]) * a
        );
        b.node.position.set(
          arr[o0 + 7] + (arr[o1 + 7] - arr[o0 + 7]) * a,
          arr[o0 + 8] + (arr[o1 + 8] - arr[o0 + 8]) * a,
          -(arr[o0 + 9] + (arr[o1 + 9] - arr[o0 + 9]) * a)
        );
      }
    }
  }

  private writeKey(node: THREE.Object3D, arr: Float32Array, o: number) {
    node.quaternion.set(-arr[o], -arr[o + 1], arr[o + 2], arr[o + 3]);
    node.scale.set(arr[o + 4], arr[o + 5], arr[o + 6]);
    node.position.set(arr[o + 7], arr[o + 8], -arr[o + 9]);
  }
}

export class GlbPlayer {
  private mixer: THREE.AnimationMixer;
  private clips: Map<string, THREE.AnimationClip>;
  private current: THREE.AnimationAction | null = null;
  private currentName = '';
  private onFinish: (() => void) | null = null;
  speed = 1;
  playing = false;

  constructor(root: THREE.Object3D, clips: THREE.AnimationClip[]) {
    this.mixer = new THREE.AnimationMixer(root);
    this.clips = new Map(clips.map(c => [c.name, c]));
    this.mixer.addEventListener('finished', () => {
      this.playing = false;
      const cb = this.onFinish;
      this.onFinish = null;
      if (cb) cb();
    });
  }

  has(name: string): boolean { return this.clips.has(name); }

  play(name: string, opts?: { loop?: boolean; speed?: number; onFinish?: () => void; restart?: boolean }): boolean {
    const clip = this.clips.get(name);
    if (!clip) return false;
    const loop = opts?.loop ?? true;
    if (this.current && this.currentName === name && !opts?.restart && this.playing) {
      this.current.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
      this.current.timeScale = opts?.speed ?? 1;
      return true;
    }
    if (this.current) this.current.fadeOut(0.12);
    const action = this.mixer.clipAction(clip);
    action.reset();
    action.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
    action.clampWhenFinished = !loop;
    action.timeScale = opts?.speed ?? 1;
    action.fadeIn(0.12);
    action.play();
    this.current = action;
    this.currentName = name;
    this.speed = opts?.speed ?? 1;
    this.playing = true;
    this.onFinish = opts?.onFinish ?? null;
    return true;
  }

  stop() { this.current?.stop(); this.current = null; this.playing = false; }
  update(dt: number) { this.mixer.update(dt); }
}

export type AnimPlayer = BafPlayer | GlbPlayer;
