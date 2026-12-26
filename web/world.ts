import Phaser from 'phaser'
import { Level } from './movement'

export type Clip = { width: number; height: number; timeline: Record<string, [number, number, string][]> }
export type Item = { name: string; x: number; y: number; score: number; slot?: number; secret?: boolean }
export type Enemy = { type_name: string; x: number; y: number; dir: number; hp: number; boss: boolean }
export type SoundRecord = [string, number, number, number, number, number]
export type GlobalSounds = Record<string, Record<string, string>>
type Color = [number, number, number]
export type Layer = [string, number, number, boolean, string, number?, number?, number?, string?, boolean?]
const CAGE_TILES = new Set(['tile172', 'tile97', 'tile173'])
export type Room = {
  clear: number
  hazards: Record<number, number>
  grid: string[]
  items: Item[]
  hiddenItems?: Item[]
  enemies: Enemy[]
  messages: { x: number; y: number; text: string; active?: boolean }[]
  layers: Layer[]
  background: string
  ambient: Color
  mode: number
  lights: [number, number, number, Color][]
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
  clips: Record<string, Clip>
  goods: import('./shop').Product[]
  items?: Record<string, import('./items').ItemDefinition>
  samples: Record<string, string>
  strings?: Record<string, string>
  arsenal: Record<string, { size: [number, number]; levels: Weapon[] }>
  defaults: Record<
    string,
    { offset: [number, number]; slots: { slot: number; weapon: string; level: number }[] }
  >
}

export function paint(
  scene: Phaser.Scene,
  surface: Phaser.Textures.CanvasTexture,
  room: Room,
  opened?: string,
  options: { detail?: 0 | 1 | 2; parentMode?: boolean } = {},
) {
  const ctx = surface.context
  const image = (id: string) => scene.textures.get(id).getSourceImage() as HTMLImageElement
  ctx.fillStyle = ctx.createPattern(image(room.background), 'repeat')!
  ctx.fillRect(0, 0, 800, 544)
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
  if (room.mode) {
    const detail = options.detail ?? 2
    const scale = detail === 0 ? 4 : detail === 1 ? 2 : 1
    const width = Math.max(1, Math.floor(800 / scale))
    const height = Math.max(1, Math.floor(544 / scale))
    const light = document.createElement('canvas')
    light.width = width
    light.height = height
    const map = light.getContext('2d')!
    const ambient = room.ambient.map((value) =>
      Math.min(255, value + (options.parentMode ? 50 : 0)),
    )
    map.fillStyle = 'rgb(' + ambient.join(',') + ')'
    map.fillRect(0, 0, width, height)
    map.globalCompositeOperation = 'lighter'
    map.scale(1 / scale, 1 / scale)
    for (const [x, y, r, color] of room.lights) {
      if (r <= 0) continue
      const g = map.createRadialGradient(x, y, 0, x, y, r)
      g.addColorStop(0, 'rgb(' + color.join(',') + ')')
      g.addColorStop(1, 'rgba(' + color.join(',') + ',0)')
      map.fillStyle = g
      map.fillRect(x - r, y - r, r * 2, r * 2)
    }
    ctx.save()
    ctx.globalCompositeOperation = room.mode === 1 ? 'multiply' : 'lighter'
    ctx.imageSmoothingEnabled = detail === 2
    ctx.drawImage(light, 0, 0, width, height, 0, 0, 800, 544)
    ctx.restore()
  }
  surface.refresh()
}

export class Lift {
  x: number
  y: number
  target = 1
  constructor(
    public route: [number, number][],
    public sprite: Phaser.GameObjects.Image,
  ) {
    ;[this.x, this.y] = route[0]
  }
  move(room: number) {
    const [tx, ty] = this.route[this.target % this.route.length]
    const distance = Math.hypot(tx - this.x, ty - this.y)
    if (distance <= 2) {
      this.x = tx
      this.y = ty
      this.target++
    } else {
      this.x += (2 * (tx - this.x)) / distance
      this.y += (2 * (ty - this.y)) / distance
    }
    this.project(room)
  }
  project(room: number) {
    this.sprite.setPosition(
      Math.round(this.x) - (room % 80) * 800,
      Math.round(this.y) - Math.floor(room / 80) * 544,
    )
  }
}
