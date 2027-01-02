export interface MeshData {
  name: string;
  tex: string | null;
  positions: number[];
  normals: number[];
  uvs: number[];
  indices: number[];
}

export interface InstanceData {
  mesh: string;
  name: string;
  matrix: number[];
  pos: number[];
}

export interface NodeData {
  p: number[];
  m: number[];
  parent: string;
}

export interface PropData {
  type: string;
  script?: string;
  flags?: string;
  usable?: boolean;
  enable?: string;
  anim?: string;
  collision_check?: string;
  namespace?: string;
  id?: string;
  char?: string;
  effect?: string;
  sound?: string;
  loop?: string;
  start?: string;
  items?: { item: string; n: number; score: number; type: number }[];
  points?: Record<string, any>[];
  active?: string;
  automatic?: string;
  count?: string;
  random?: string;
  rtime?: string;
  [key: string]: any;
}

export interface RespawnData {
  enable: boolean;
  count: number;
  active: number;
  automatic: boolean;
  random: boolean;
  points: { creature: string; effect: string; graph: string; item: string; patrol: string; name: string; xyz: number[] }[];
}

export interface RegionData {
  box: number[];
  enable: boolean;
  script: string;
}

export interface BarrierData {
  points: number[][];
  loop: boolean;
}

export interface PathData {
  type: string;
  points: number[][];
  loop: boolean;
}

export interface LevelData {
  level: string;
  meshes: Record<string, MeshData>;
  instances: InstanceData[];
  nodes: Record<string, NodeData>;
  props: Record<string, PropData>;
  respawns: Record<string, RespawnData>;
  regions: Record<string, RegionData>;
  barriers: Record<string, BarrierData>;
  paths: Record<string, PathData>;
  collision: string;
  collisionCount: number;
  textures: Record<string, any>;
}

export interface SkinEvent {
  set: string;
  name: string;
  bone: string;
  part: number;
  value: string;
}

export interface SkinManifestEntry {
  glb: string;
  texture: string | null;
  baf: string | null;
  animations: Record<string, number>;
  events: SkinEvent[];
  clips: string[];
  allClips: string[];
  bounds: { min: number[]; max: number[]; animations: string[] };
  textures: string[];
}
