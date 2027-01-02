import * as THREE from 'three';
import type { BarrierData, LevelData, PropData, RegionData, RespawnData } from './types';
import { assetUrl, decodeBase64Float32, fetchGzJson } from './util';
import { CollisionWorld } from './collision';

export class World {
  data!: LevelData;
  scene = new THREE.Scene();
  collision!: CollisionWorld;
  private geometries = new Map<string, THREE.BufferGeometry>();
  private materials = new Map<string, THREE.Material>();
  private objectMeshes = new Map<string, THREE.Object3D[]>();
  private nodeLower = new Map<string, string>();
  private propLower = new Map<string, string>();
  private respawnLower = new Map<string, string>();
  private regionLower = new Map<string, string>();
  private barrierLower = new Map<string, string>();
  private texLoader = new THREE.TextureLoader();
  private level = 'level01';
  private labelCache = new Map<string, string>();
  private baseMats = new Map<THREE.Object3D, THREE.Matrix4>();

  async load(level: string) {
    this.level = level;
    this.data = await fetchGzJson<LevelData>(`game/${level}.gzdata`);
    for (const k of Object.keys(this.data.nodes)) this.nodeLower.set(k.toLowerCase(), k);
    for (const k of Object.keys(this.data.props)) this.propLower.set(k.toLowerCase(), k);
    for (const k of Object.keys(this.data.respawns)) this.respawnLower.set(k.toLowerCase(), k);
    for (const k of Object.keys(this.data.regions)) this.regionLower.set(k.toLowerCase(), k);
    for (const k of Object.keys(this.data.barriers)) this.barrierLower.set(k.toLowerCase(), k);

    const scene = this.scene;
    scene.background = new THREE.Color(0x1a2c3e);
    scene.fog = new THREE.FogExp2(0x1a2c3e, 0.0032);
    scene.add(new THREE.HemisphereLight(0xdfeaff, 0x6b5a44, 2.4));
    scene.add(new THREE.AmbientLight(0xffffff, 0.85));
    const sun = new THREE.DirectionalLight(0xfff1cf, 2.6);
    sun.position.set(120, 180, 80);
    scene.add(sun);
    const fill = new THREE.DirectionalLight(0x87a7ff, 0.6);
    fill.position.set(-80, 60, -120);
    scene.add(fill);

    const tris = decodeBase64Float32(this.data.collision);
    this.collision = new CollisionWorld(tris, this.data.barriers);

    for (const [key, m] of Object.entries(this.data.meshes)) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(m.positions, 3));
      const cleanNormals = m.normals.length === m.positions.length && !m.normals.some(v => v == null || Number.isNaN(v)) && m.normals.some(v => v !== 0);
      if (cleanNormals) g.setAttribute('normal', new THREE.Float32BufferAttribute(m.normals, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(m.uvs, 2));
      if (!cleanNormals) g.computeVertexNormals();
      g.setIndex(m.indices);
      g.computeBoundingSphere();
      this.geometries.set(key, g);
    }
    for (const inst of this.data.instances) {
      const pos = inst.pos;
      if (Math.abs(pos[0]) > 5000 || Math.abs(pos[2]) > 5000 || pos[1] < -5000) continue;
      const g = this.geometries.get(inst.mesh);
      const m = this.data.meshes[inst.mesh];
      if (!g || !m) continue;
      const mat = this.matFor(m.tex);
      const mesh = new THREE.Mesh(g, mat);
      mesh.matrixAutoUpdate = false;
      mesh.matrix.fromArray(inst.matrix);
      mesh.matrixWorldNeedsUpdate = true;
      this.baseMats.set(mesh, mesh.matrix.clone());
      scene.add(mesh);
      const key = inst.name.toLowerCase();
      let arr = this.objectMeshes.get(key);
      if (!arr) { arr = []; this.objectMeshes.set(key, arr); }
      arr.push(mesh);
    }
  }

  private matFor(tex: string | null): THREE.Material {
    const k = tex ?? '__none';
    let mat = this.materials.get(k);
    if (mat) return mat;
    mat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, color: tex ? 0xffffff : 0x8a8a8a });
    if (tex) {
      const map = this.texLoader.load(assetUrl(`game/${this.level}/${tex}.png`));
      map.flipY = false;
      map.colorSpace = THREE.SRGBColorSpace;
      (mat as THREE.MeshLambertMaterial).map = map;
    }
    this.materials.set(k, mat);
    return mat;
  }

  prop(name: string): PropData | undefined {
    const k = this.propLower.get(name.toLowerCase());
    return k ? this.data.props[k] : undefined;
  }

  propName(name: string): string | null {
    return this.propLower.get(name.toLowerCase()) ?? null;
  }

  nodePos(name: string): THREE.Vector3 | null {
    const k = this.nodeLower.get(name.toLowerCase());
    if (!k) return null;
    const n = this.data.nodes[k];
    return new THREE.Vector3(n.p[0], n.p[1], n.p[2]);
  }

  nodeName(name: string): string | null { return this.nodeLower.get(name.toLowerCase()) ?? null; }

  instanceMeshes(name: string): THREE.Object3D[] { return this.objectMeshes.get(name.toLowerCase()) ?? []; }

  objectPos(name: string): THREE.Vector3 | null {
    const np = this.nodePos(name);
    if (np && Math.abs(np.y) < 5000 && (Math.abs(np.x) > 0.001 || Math.abs(np.z) > 0.001 || Math.abs(np.y) > 0.001)) return np;
    const ms = this.instanceMeshes(name);
    if (ms.length) {
      const v = new THREE.Vector3();
      ms[0].getWorldPosition(v);
      return v;
    }
    return np;
  }

  findObjectLike(hint: string): THREE.Vector3 | null {
    const low = hint.toLowerCase();
    const keys = Object.keys(this.data.nodes);
    for (const k of keys) {
      if (k.toLowerCase().includes(low)) {
        const p = this.data.nodes[k].p;
        if (Math.abs(p[1]) < 500) return new THREE.Vector3(p[0], p[1], p[2]);
      }
    }
    for (const [k, arr] of this.objectMeshes) {
      if (k.includes(low) && arr.length) {
        const v = new THREE.Vector3();
        arr[0].getWorldPosition(v);
        if (Math.abs(v.y) < 500) return v;
      }
    }
    return null;
  }

  region(lowerName: string): RegionData | undefined {
    const k = this.regionLower.get(lowerName.toLowerCase());
    return k ? this.data.regions[k] : undefined;
  }

  regionCenter(lowerName: string): THREE.Vector3 | null {
    const r = this.region(lowerName);
    if (!r) return null;
    const b = r.box;
    return new THREE.Vector3((b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2);
  }

  regionBox(lowerName: string): number[] | null {
    const r = this.region(lowerName);
    return r ? r.box : null;
  }

  inRegion(lowerName: string, x: number, y: number, z: number): boolean {
    const b = this.regionBox(lowerName);
    if (!b) return false;
    return x >= b[0] && x <= b[3] && y >= b[1] - 1.5 && y <= b[4] + 1.5 && z >= b[2] && z <= b[5];
  }

  respawn(name: string): RespawnData | undefined {
    const k = this.respawnLower.get(name.toLowerCase());
    return k ? this.data.respawns[k] : undefined;
  }


  moveObjectTo(name: string, x: number, y: number, z: number) {
    const names = [name.toLowerCase()];
    if (name.toLowerCase().endsWith('_collision')) names.push(name.toLowerCase().slice(0, -10));
    for (const nm of names) {
      const np = this.nodePos(nm);
      if (!np) continue;
      const dx = x - np.x, dy = y - np.y, dz = z - np.z;
      const arr = this.objectMeshes.get(nm);
      if (!arr) continue;
      for (const mesh of arr) {
        const base = this.baseMats.get(mesh);
        if (!base) continue;
        mesh.matrix.copy(base);
        mesh.matrix.elements[12] += dx;
        mesh.matrix.elements[13] += dy;
        mesh.matrix.elements[14] += dz;
        mesh.matrixWorldNeedsUpdate = true;
      }
    }
  }

  removeObject(name: string) {
    const arr = this.objectMeshes.get(name.toLowerCase());
    if (!arr) return;
    for (const o of arr) o.parent?.remove(o);
    this.objectMeshes.delete(name.toLowerCase());
  }

  hideObject(name: string, hidden: boolean) {
    const arr = this.objectMeshes.get(name.toLowerCase());
    if (!arr) return;
    for (const o of arr) o.visible = !hidden;
  }

  setBarrier(name: string, enabled: boolean) {
    const k = this.barrierLower.get(name.toLowerCase());
    if (k) this.collision.setBarrier(k, enabled);
  }

  barrier(name: string): { name: string; center: THREE.Vector3 } | null {
    const k = this.barrierLower.get(name.toLowerCase());
    if (!k) return null;
    const b: BarrierData = this.data.barriers[k];
    const c = new THREE.Vector3();
    for (const p of b.points) { c.x += p[0]; c.y += p[1]; c.z += p[2]; }
    c.multiplyScalar(1 / Math.max(1, b.points.length));
    return { name: k, center: c };
  }

  nearestBarrier(pos: THREE.Vector3, maxDist: number): string | null {
    let best: string | null = null, bestD = maxDist;
    for (const name of Object.keys(this.data.barriers)) {
      if (name.startsWith('r1b') || name.startsWith('r2b') || name.startsWith('r3b') || name.startsWith('r5b') || name.startsWith('r7b') || name.startsWith('r8b') || name.startsWith('r9b') || name.startsWith('cave')) continue;
      const b = this.barrier(name);
      if (!b) continue;
      const d = Math.hypot(b.center.x - pos.x, b.center.z - pos.z);
      if (d < bestD) { bestD = d; best = name; }
    }
    return best;
  }

  label(name: string): string {
    const cached = this.labelCache.get(name);
    if (cached) return cached;
    const s = name.replace(/\(\d+\)$/, '').replace(/\.layer\d+$/i, '').replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
    this.labelCache.set(name, s);
    return s;
  }
}
