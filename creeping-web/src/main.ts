import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

interface MeshData { name: string; tex: string | null; positions: number[]; normals: number[]; uvs: number[]; indices: number[] }
interface Level { level: string; meshes: Record<string, MeshData>; instances: { mesh: string; matrix: number[] }[] }

const app = document.getElementById('app')!;
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0a1420);
scene.fog = new THREE.Fog(0x0a1420, 80, 220);
const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 1000);
const url = new URLSearchParams(location.search);
const base = (import.meta as any).env?.BASE_URL || './';
camera.position.set(Number(url.get('x') ?? 18), Number(url.get('y') ?? 22), Number(url.get('z') ?? 32));
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(Number(url.get('tx') ?? -6), Number(url.get('ty') ?? 2), Number(url.get('tz') ?? -14));
controls.update();

scene.add(new THREE.HemisphereLight(0xbfd8ff, 0x5a4a35, 2.4));
const sun = new THREE.DirectionalLight(0xffe2b0, 2.6); sun.position.set(40, 60, 25); scene.add(sun);
const fill = new THREE.DirectionalLight(0x9fb8ff, 1.0); fill.position.set(-30, 20, -40); scene.add(fill);

const loader = new THREE.TextureLoader();
const level: Level = await (await fetch(`${base}game/level00.json`)).json();
const materials = new Map<string, THREE.Material>();
const geoms = new Map<string, THREE.BufferGeometry>();
for (const [key, m] of Object.entries(level.meshes)) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(m.positions, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(m.normals, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(m.uvs, 2));
  if (m.normals.every((v) => v === 0)) g.computeVertexNormals();
  g.setIndex(m.indices);
  geoms.set(key, g);
}
function matFor(tex: string | null): THREE.Material {
  const k = tex ?? '__none';
  if (materials.has(k)) return materials.get(k)!;
  const mat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, color: tex ? 0xffffff : 0x888888 });
  if (tex) { mat.map = loader.load(`${base}game/level00/${tex}.png`); mat.map.flipY = false; }
  materials.set(k, mat); return mat;
}
const only = url.get('only')?.split(','); const not = url.get('not')?.split(',');
for (const inst of level.instances) {
  const m = level.meshes[inst.mesh]; if (!m) continue;
  if (only && !only.includes(inst.mesh)) continue;
  if (not && not.includes(inst.mesh)) continue;
  const mesh = new THREE.Mesh(geoms.get(inst.mesh)!, matFor(m.tex));
  mesh.matrixAutoUpdate = false; mesh.matrix.fromArray(inst.matrix); mesh.matrixWorldNeedsUpdate = true;
  scene.add(mesh);
}

addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
renderer.setAnimationLoop(() => { controls.update(); renderer.render(scene, camera); });
(window as any).__ready = true;
