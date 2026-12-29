import type Phaser from 'phaser'
import { cellWater, solid } from './movement'
import type { ProjectileEffects } from './weapons'
import type { Room } from './world'

type Slot = {
  type: number
  sprite?: Phaser.GameObjects.Image
  x: number
  y: number
  frame: number
  counter: number
  life: number
  vy: number
  dx: number
  dy: number
  age: number
  row: number
}
type WaterCell = { index: number; water: number }
const MAX_PARTICLES = 300
const STAR_FRAMES = 6
const FALLBACK_STAR = 'sparkle'
const BUBBLE_FRAMES = 20
const BUBBLE_LIFE = 150
type SparkleTexture = { frames?: Record<string, unknown> }

function emptySlot(): Slot {
  return { type: 0, x: 0, y: 0, frame: 0, counter: 0, life: 0, vy: 0, dx: 0, dy: 0, age: 0, row: 0 }
}

function waterType(hazard: number | undefined) {
  if (hazard === 8) return 3
  if (hazard === 10) return 2
  return 1
}

function leakedInteger(text: string) {
  let value = 0
  for (let i = 0; i < 4; i++) value |= (text.charCodeAt(i) || 0) << (i * 8)
  return value | 0
}

const randomInt = () => Math.floor(Math.random() * 32768)

export class Effects implements ProjectileEffects {
  private slots: Slot[] = Array.from({ length: MAX_PARTICLES }, emptySlot)
  private waterCells: WaterCell[] = []
  private grid: string[] = []
  private waterMap?: Record<number, number>
  private starKey = 'stars'
  constructor(
    private scene: Phaser.Scene,
    private group: Phaser.GameObjects.Container,
  ) {
    this.starKey = this.resolveStarKey()
  }
  get sparkles() {
    return this.slots.filter((slot) => slot.type === 100 && slot.sprite)
  }
  get bubbles() {
    return this.slots.filter((slot) => slot.type >= 1 && slot.type <= 3 && slot.sprite)
  }
  private hasStarFrames(key: string) {
    const textures = this.scene.textures
    if (!textures?.exists || !textures.exists(key)) return false
    const texture = textures.get?.(key) as SparkleTexture | undefined
    if (!texture?.frames) return false
    for (let i = 0; i < STAR_FRAMES; i++) if (!texture.frames[String(i)]) return false
    return true
  }
  private ensureFallbackStar() {
    const textures = this.scene.textures
    if (!textures?.exists || !textures.createCanvas) return false
    if (!textures.exists(FALLBACK_STAR)) {
      const canvas = textures.createCanvas(FALLBACK_STAR, 72, 12)
      if (canvas) {
        const ctx = canvas.context
        ctx.fillStyle = '#ffffff'
        for (let i = 0; i < STAR_FRAMES; i++) {
          const arm = i + 1
          const cx = i * 12 + 6
          const cy = 6
          ctx.fillRect(cx - 1, cy - 1 - arm, 2, arm * 2 + 2)
          ctx.fillRect(cx - 1 - arm, cy - 1, arm * 2 + 2, 2)
        }
        for (let i = 0; i < STAR_FRAMES; i++) canvas.add(i, 0, i * 12, 0, 12, 12)
        canvas.refresh()
      }
    }
    return this.hasStarFrames(FALLBACK_STAR)
  }
  private resolveStarKey() {
    const textures = this.scene.textures
    if (!textures?.exists || !textures.createCanvas) return this.starKey
    if (this.hasStarFrames('stars')) return 'stars'
    if (this.ensureFallbackStar()) return FALLBACK_STAR
    return ''
  }
  private release(slot: Slot) {
    if (slot.sprite) {
      slot.sprite.destroy()
      slot.sprite = undefined
    }
    slot.type = 0
  }
  private nextFree() {
    return this.slots.find((slot) => slot.type === 0)
  }
  clear() {
    for (const slot of this.slots) if (slot.type !== 0) this.release(slot)
  }
  clearFirst(count: number) {
    for (const slot of this.slots.slice(0, Math.min(count, MAX_PARTICLES))) {
      if (slot.type !== 0) this.release(slot)
    }
  }
  setRoom(room: Pick<Room, 'grid' | 'hazards' | 'water'>) {
    this.grid = room.grid ?? []
    this.waterMap = room.water
    this.waterCells = []
    for (let row = 0; row < 35; row++) {
      for (let column = 0; column < 50; column++) {
        if (!cellWater(this.grid, this.waterMap, row, column)) continue
        this.waterCells.push({
          index: row * 50 + column,
          water: waterType(room.hazards?.[row * 50 + column]),
        })
      }
    }
  }
  private spawnBubble(cell: WaterCell) {
    const slot = this.nextFree()
    if (!slot) return
    const x = (cell.index % 50) * 16
    const y = Math.trunc(cell.index / 50) * 16
    const sprite = this.scene.add.image(x, y, 'particles', (cell.water - 1) * BUBBLE_FRAMES)
    sprite.setOrigin(0).setVisible(false)
    this.group.add(sprite)
    Object.assign(slot, {
      type: cell.water,
      sprite,
      x,
      y,
      frame: 0,
      counter: 1,
      life: BUBBLE_LIFE,
      vy: -1,
      dx: 0,
      dy: 0,
      age: 0,
      row: 0,
    })
  }
  private spawnSpark(x: number, y: number, dx: number, dy: number, row: number) {
    const slot = this.nextFree()
    if (!slot) return undefined
    const sprite = this.scene.add.image(x, y, 'particles', row * 20 + 2)
    sprite.setOrigin(0)
    this.group.add(sprite)
    Object.assign(slot, {
      type: row + 1,
      sprite,
      x,
      y,
      frame: 0,
      counter: 0,
      life: 0,
      vy: 0,
      dx,
      dy,
      age: 0,
      row,
    })
    return slot
  }
  private spawnExplosion(x: number, y: number, size: number, rise: number) {
    const type = size === 16 ? 0xfd : size === 32 ? 0xfe : 0xff
    const victim = this.slots.find((slot) => slot.type < 0x80)
    if (victim) this.release(victim)
    const slot = this.nextFree()
    if (!slot) return undefined
    const sprite = this.scene.add.image(x, y, 'explode' + size, 0)
    sprite.setVisible(false)
    this.group.add(sprite)
    Object.assign(slot, {
      type,
      sprite,
      x,
      y,
      frame: 0,
      counter: 0,
      life: 0,
      vy: rise === 0xff ? (type !== 0xff ? 1 : 0) - 3 : rise,
      dx: 0,
      dy: rise === 0xff ? (type !== 0xff ? 1 : 0) - 3 : rise,
      age: 0,
      row: -1,
    })
    return slot
  }
  burst(x: number, y: number) {
    this.clearFirst(170)
    for (let i = 0; i < 170; i++) {
      const a = (Math.floor(Math.random() * 360) * Math.PI) / 180
      const speed = (100 + Math.floor(Math.random() * 700)) / 200
      this.spawnSpark(x, y, speed * Math.cos(a), speed * Math.sin(a), 3)
    }
  }
  explode(x: number, y: number, size = 64, rise = 0xff) {
    return this.spawnExplosion(x, y, size, rise)
  }
  trail(
    x: number,
    y: number,
    angle: number,
    speed: number,
    age: number,
    name: string,
    count: number,
    moveStart = '',
    spread = 0,
  ) {
    const row = ['red_particles', 'blue_particles', 'green_particles', 'white_particles'].indexOf(name)
    if (row < 0 || age % [1, 2, 2, 4][row]) return
    const offset = () => Math.floor((Math.random() * 2 - 1) * 8)
    if (row === 3) {
      const spreadX = spread || 16
      const spreadY = leakedInteger(moveStart) || 16
      const dx = Math.cos(angle) * speed
      const dy = Math.sin(angle) * speed
      for (let i = 0; i < count; i++) {
        const px = Math.trunc((randomInt() % Math.imul(spreadX, 2)) - spreadX + x)
        const py = Math.trunc((randomInt() % Math.imul(spreadY, 2)) - spreadY + y)
        const particle = this.explode(px, py, 16, 0)
        if (particle) {
          particle.dx = dx * 0.25
          particle.dy = dy * 0.25
        }
      }
      return
    }
    for (let i = 0; i < count; i++) {
      this.spawnSpark(
        x + offset(),
        y + offset(),
        (speed * Math.cos(angle)) / 8,
        (speed * Math.sin(angle)) / 8,
        row + 3,
      )
    }
  }
  sparkle(x: number, y: number) {
    const textures = this.scene.textures
    if (textures && typeof textures.createCanvas === 'function' && !textures.exists(this.starKey)) {
      this.starKey = this.resolveStarKey()
      if (!this.starKey) return
    }
    if (!this.starKey) return
    const slot = this.nextFree()
    if (!slot) return
    const sprite = this.scene.add.image(Math.trunc(x), Math.trunc(y), this.starKey, 0)
    sprite.setOrigin(0).setVisible(false)
    this.group.add(sprite)
    Object.assign(slot, {
      type: 100,
      sprite,
      x: Math.trunc(x),
      y: Math.trunc(y),
      frame: 0,
      counter: 0,
      life: 0,
      vy: 0,
      dx: 0,
      dy: 0,
      age: 0,
      row: 0,
    })
  }
  private tickBubble(slot: Slot) {
    slot.y += slot.vy
    const column = Math.max(0, Math.min(49, Math.trunc(slot.x * 0.0625)))
    const row = Math.max(0, Math.min(34, Math.trunc(slot.y * 0.0625)))
    const cell = this.grid[row]?.[column]
    if (solid(cell) || !cellWater(this.grid, this.waterMap, row, column)) {
      this.release(slot)
      return
    }
    slot.counter--
    if (slot.counter === 0) {
      slot.frame++
      slot.counter = 2
      slot.vy = -3
      if (slot.frame > BUBBLE_FRAMES) {
        this.release(slot)
        return
      }
    } else {
      slot.vy = 0
    }
    slot.life--
    if (slot.life === 0) {
      this.release(slot)
      return
    }
    const sprite = slot.sprite!
    sprite.x = slot.x
    sprite.y = slot.y
    sprite.setVisible(slot.frame > 0)
    if (slot.frame > 0) sprite.setFrame((slot.type - 1) * BUBBLE_FRAMES + slot.frame - 1)
  }
  private tickSpark(slot: Slot) {
    slot.age++
    const sprite = slot.sprite!
    sprite.x += slot.dx
    sprite.y += slot.dy
    const frame = 2 + Math.ceil(slot.age / 2)
    if (
      frame >= 20 ||
      sprite.x < 0 ||
      sprite.x >= 800 ||
      sprite.y < 0 ||
      sprite.y >= 544
    ) {
      this.release(slot)
      return
    }
    sprite.setFrame(slot.row * 20 + frame)
  }
  private tickExplosion(slot: Slot) {
    slot.age++
    const sprite = slot.sprite!
    sprite.x += slot.dx
    sprite.y += slot.dy
    const frame = Math.max(0, 5 - Math.floor((50 - 2 * slot.age) / 8))
    if (
      slot.age >= 24 ||
      sprite.x < 0 ||
      sprite.x >= 800 ||
      sprite.y < 0 ||
      sprite.y >= 544
    ) {
      this.release(slot)
      return
    }
    sprite.setVisible(frame > 0)
    sprite.setFrame(frame)
  }
  private tickSparkle(slot: Slot) {
    slot.age++
    if (slot.age >= 36) {
      this.release(slot)
      return
    }
    const frame = Math.max(0, 6 - Math.trunc((72 - (slot.age - 1) * 2) / 12))
    slot.sprite!.setVisible(frame > 0)
    if (frame > 0) slot.sprite!.setFrame(frame - 1)
  }
  tick(frameCounter?: number) {
    if (frameCounter !== undefined && (frameCounter & 3) === 0 && this.waterCells.length) {
      const random = Math.floor(Math.random() * 32768)
      this.spawnBubble(this.waterCells[random % this.waterCells.length])
    }
    for (const slot of this.slots) {
      if (slot.type === 0) continue
      if (slot.type >= 1 && slot.type <= 3) this.tickBubble(slot)
      else if (slot.type >= 4 && slot.type <= 6) this.tickSpark(slot)
      else if (slot.type === 100) this.tickSparkle(slot)
      else this.tickExplosion(slot)
    }
  }
}
