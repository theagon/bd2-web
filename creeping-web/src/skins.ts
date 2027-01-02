import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as skeletonClone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { BafData, BafPlayer, GlbPlayer, type AnimPlayer } from './baf';
import type { SkinManifestEntry } from './types';
import { assetUrl, fetchGzJson } from './util';

const HEIGHTS: Record<string, number> = {
  gnome_warrior: 1.55,
  gnome_mage: 1.55,
  triton_warrior: 1.55,
  triton_shaman: 1.55,
  spider: 0.85,
  spider_boss: 4.2,
  sly: 1.35,
  chicken: 0.45,
  carpet: 2.2,
  nest: 0.25,
  stick: 2.2,
  sly_mimics: 1.4,
  first_triton: 1.55,
  second_triton: 1.55,
  guard: 1.55,
  miller: 1.55,
  knight: 1.85,
  shadow: 1.7,
  father: 1.75,
  triton_king: 2.3,
  fire_ifrit_mage: 1.9,
  pigmy_warrior: 1.1,
  pigmy_shooter: 1.1,
  pigmy_commander: 1.2,
  cobble_drop: 1.2,
  ice_specter: 1.7,
  slug: 0.5,
  shaggy_beast: 1.9,
  ghost: 1.7,
};

interface LoadedSkin {
  entry: SkinManifestEntry;
  gltf: any;
  texture: THREE.Texture | null;
  baf: BafData | null;
}

export class SkinLibrary {
  private manifest: Record<string, SkinManifestEntry> = {};
  private cache = new Map<string, Promise<LoadedSkin>>();
  private loader = new GLTFLoader();
  private texLoader = new THREE.TextureLoader();

  async init() {
    this.manifest = await fetchGzJson<Record<string, SkinManifestEntry>>('game/skins.json');
  }

  entry(name: string): SkinManifestEntry | undefined { return this.manifest[name]; }

  async preload(names: string[]) {
    await Promise.all(names.map(async (n) => {
      if (!this.manifest[n]) return;
      let p = this.cache.get(n);
      if (!p) { p = this.load(n); this.cache.set(n, p); }
      try { await p; } catch { /* ignore */ }
    }));
  }

  private async load(name: string): Promise<LoadedSkin> {
    const entry = this.manifest[name];
    if (!entry) throw new Error(`unknown skin ${name}`);
    const gltf = await this.loader.loadAsync(assetUrl('game/' + entry.glb));
    let texture: THREE.Texture | null = null;
    if (entry.texture) {
      texture = await this.texLoader.loadAsync(assetUrl('game/' + entry.texture));
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.flipY = false;
    }
    let baf: BafData | null = null;
    if (entry.baf) baf = await BafData.load('game/' + entry.baf);
    return { entry, gltf, texture, baf };
  }

  async create(name: string): Promise<{ root: THREE.Group; model: THREE.Object3D; player: AnimPlayer; entry: SkinManifestEntry; height: number }> {
    let p = this.cache.get(name);
    if (!p) { p = this.load(name); this.cache.set(name, p); }
    const data = await p;
    const model = skeletonClone(data.gltf.scene);
    const mat = new THREE.MeshStandardMaterial({
      map: data.texture,
      color: 0xffffff,
      roughness: 0.82,
      metalness: 0.05,
      side: THREE.DoubleSide,
    });
    model.traverse((o: any) => {
      if (o.isMesh || o.isSkinnedMesh) {
        o.material = mat;
        o.frustumCulled = false;
        o.castShadow = true;
        o.receiveShadow = false;
      }
    });
    model.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(model);
    const size = new THREE.Vector3();
    box.getSize(size);
    const center = new THREE.Vector3();
    box.getCenter(center);
    const targetHeight = HEIGHTS[name] ?? 1.5;
    const s = size.y > 1e-5 ? targetHeight / size.y : 1;
    model.scale.setScalar(s);
    model.position.set(-center.x * s, -box.min.y * s, -center.z * s);
    const root = new THREE.Group();
    root.add(model);
    let player: AnimPlayer;
    if (data.baf) player = new BafPlayer(model, data.baf);
    else player = new GlbPlayer(model, data.gltf.animations || []);
    return { root, model, player, entry: data.entry, height: targetHeight };
  }
}
