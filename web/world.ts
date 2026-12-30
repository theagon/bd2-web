import Phaser from 'phaser'
import { Level } from './movement'

export type Clip = {
  width: number
  height: number
  collisionWidth?: number
  collisionHeight?: number
  offsetX?: number
  timeline: Record<string, [number, number, string][]>
}
const TRITON_OFFSET_X = 30

export function collisionSize(clip: Clip | undefined, fallbackWidth = 32, fallbackHeight = 32) {
  return {
    width: clip?.collisionWidth ?? clip?.width ?? fallbackWidth,
    height: clip?.collisionHeight ?? clip?.height ?? fallbackHeight,
  }
}

export function creatureDisplayOrigin(clip: Clip | undefined, type: string, direction: number) {
  if (!clip) return null
  const offset = clip.offsetX ?? (type === '-bb-_Triton' ? TRITON_OFFSET_X : 0)
  return { x: clip.width / 2 - direction * offset, y: clip.height - 2 }
}

export type Item = { name: string; x: number; y: number; score: number; slot?: number; secret?: boolean }
export type Enemy = { type_name: string; x: number; y: number; dir: number; hp: number; boss: boolean }
export type SoundRecord = [string, number, number, number, number, number]
export type GlobalSounds = Record<string, Record<string, string>>
type Color = [number, number, number]
export type Light = [number, number, number, Color, number?, Color?]
export type Layer = [string, number, number, boolean, string, number?, number?, number?, string?, boolean?]
const CAGE_TILES = new Set(['tile172', 'tile97', 'tile173'])
export type Room = {
  clear: number
  hazards: Record<number, number>
  water?: Record<number, number>
  grid: string[]
  items: Item[]
  hiddenItems?: Item[]
  enemies: Enemy[]
  messages: { x: number; y: number; text: string; active?: boolean }[]
  layers: Layer[]
  background: string
  ambient: Color
  mode: number
  lights: Light[]
  sounds?: SoundRecord[]
  links?: number[]
}
export type Episode = Level & {
  name: string
  title?: string
  playlist: import('./music').Track[]
  hp: Record<string, number>
  rooms: Record<number, Room>
  keys: number
  opened: string
  lift: string
  routes: [number, number][][]
  portals: { id: number; room: number; x: number; y: number; disabled: boolean; dest: number; kind: number }[]
  globalSounds?: GlobalSounds
}
export type Algorithm = { name: string; params: [number, number] }
export type Weapon = {
  speed: number
  range: number
  reloadMs: number
  strength: number
  solid: boolean
  invisible: boolean
  ignoreObstacles: boolean
  showHiddenItems: boolean
  unlimited: boolean
  start: Algorithm
  movement: Algorithm
  hit: Algorithm
  sound: string
  effect: Algorithm
  light: { color: number[]; radius: number; delay: number }
}
export type World = {
  assets: Record<string, [string, number]>
  episodes: { name: string; title?: string; count: number }[]
  menuPlaylist?: import('./music').Track[]
  musicLoops?: Record<string, import('./music').MusicLoop>
  clips: Record<string, Clip>
  goods: import('./shop').Product[]
  items?: Record<string, import('./items').ItemDefinition>
  samples: Record<string, string>
  terrificSamples?: string[]
  sampleMaxSources?: Record<string, number>
  strings?: Record<string, string>
  arsenal: Record<string, { size: [number, number]; levels: Weapon[] }>
  defaults: Record<
    string,
    { offset: [number, number]; slots: { slot: number; weapon: string; level: number }[] }
  >
}

export const FALLBACK_TERRIFIC_SAMPLES = ['forest.wolf', 'mines.rumble']

export function isTerrificSample(
  world: Pick<World, 'terrificSamples'> | undefined,
  name: string,
) {
  const id = name.toLowerCase()
  return (world?.terrificSamples ?? FALLBACK_TERRIFIC_SAMPLES).some(
    (sample) => sample.toLowerCase() === id,
  )
}

export function paint(
  scene: Phaser.Scene,
  surface: Phaser.Textures.CanvasTexture,
  room: Room,
  opened?: string,
  options: { parentMode?: boolean } = {},
) {
  const ctx = surface.context
  const image = (id: string) => scene.textures.get(id).getSourceImage() as HTMLImageElement
  if (room.background && scene.textures.exists(room.background)) {
    ctx.fillStyle = ctx.createPattern(image(room.background), 'repeat')!
    ctx.fillRect(0, 0, 800, 544)
  } else {
    ctx.fillStyle = '#000000'
    ctx.fillRect(0, 0, 800, 544)
  }
  for (const [id, x, y, flip, kind, , , , name, terrific] of room.layers) {
    if (kind === 'faith' || kind === 'broken') continue
    // The current pack predates terrific export metadata, so its three cage
    // scenery tiles remain as a name-free fallback. New exports carry the
    // element name and TERRIFIC flag in the reserved trailing slots.
    if (options.parentMode && (terrific || name?.toLowerCase().startsWith('cage') || CAGE_TILES.has(id)))
      continue
    const tile = image(kind === 'gate' && opened ? opened : id)
    ctx.save()
    ctx.translate(x + (flip ? tile.width : 0), y)
    if (flip) ctx.scale(-1, 1)
    ctx.drawImage(tile, 0, 0)
    ctx.restore()
  }
  surface.refresh()
}

export class Lift {
  x: number
  y: number
  target = 1
  readonly route: [number, number][]
  readonly width = 128
  readonly height: number
  readonly platform = { x: 0, y: 0, width: this.width, height: 0 }
  constructor(
    route: [number, number][],
    public sprite: Phaser.GameObjects.Image,
  ) {
    this.route = route.slice(0, 32)
    ;[this.x, this.y] = this.route[0]
    this.height = sprite.height || 32
    this.platform.height = this.height
  }
  move(room: number) {
    const [tx, ty] = this.route[this.target % this.route.length]
    const dx = tx - this.x
    const dy = ty - this.y
    if (Math.abs(dx) < 2 && Math.abs(dy) < 2) {
      this.x = tx
      this.y = ty
      this.target = (this.target + 1) % this.route.length
    } else {
      const scale = 2 / Math.hypot(dx, dy)
      this.x = Math.fround(this.x + dx * scale)
      this.y = Math.fround(this.y + dy * scale)
    }
    this.project(room)
  }
  project(room: number) {
    const x = Math.trunc(this.x) - (room % 80) * 800
    const y = Math.trunc(this.y) - Math.floor(room / 80) * 544
    this.sprite.setPosition(x, y - (this.height === 64 ? 32 : 0))
    this.platform.x = x
    this.platform.y = y
  }
}
