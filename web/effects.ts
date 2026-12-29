import type Phaser from 'phaser'
import { cellWater, solid } from './movement'
import type { ProjectileEffects } from './weapons'
import type { Room } from './world'

type Particle = { sprite: Phaser.GameObjects.Image; dx: number; dy: number; age: number; row: number }
type Sparkle = { sprite: Phaser.GameObjects.Image; age: number }
type Bubble = {
  sprite: Phaser.GameObjects.Image
  x: number
  y: number
  type: number
  frame: number
  counter: number
  life: number
  vy: number
}
type WaterCell = { index: number; water: number }
const STAR_FRAMES = 6
const FALLBACK_STAR = 'sparkle'
const BUBBLE_FRAMES = 20
const BUBBLE_LIFE = 150
type SparkleTexture = { frames?: Record<string, unknown> }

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
  private pool: Particle[] = []
  private sparkles: Sparkle[] = []
  private bubbles: Bubble[] = []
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
  clear() {
    this.pool = []
    this.sparkles = []
    for (const bubble of this.bubbles) bubble.sprite.destroy()
    this.bubbles = []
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
    const x = (cell.index % 50) * 16
    const y = Math.trunc(cell.index / 50) * 16
    const sprite = this.scene.add.image(x, y, 'particles', (cell.water - 1) * BUBBLE_FRAMES)
    sprite.setOrigin(0).setVisible(false)
    this.group.add(sprite)
    this.bubbles.push({
      sprite,
      x,
      y,
      type: cell.water,
      frame: 0,
      counter: 1,
      life: BUBBLE_LIFE,
      vy: -1,
    })
  }
  private tickBubbles(frameCounter?: number) {
    if (frameCounter !== undefined && (frameCounter & 3) === 0 && this.waterCells.length) {
      const random = Math.floor(Math.random() * 32768)
      this.spawnBubble(this.waterCells[random % this.waterCells.length])
    }
    this.bubbles = this.bubbles.filter((bubble) => {
      bubble.y += bubble.vy
      const column = Math.max(0, Math.min(49, Math.trunc(bubble.x * 0.0625)))
      const row = Math.max(0, Math.min(34, Math.trunc(bubble.y * 0.0625)))
      const cell = this.grid[row]?.[column]
      if (solid(cell) || !cellWater(this.grid, this.waterMap, row, column)) {
        bubble.sprite.destroy()
        return false
      }
      bubble.counter--
      if (bubble.counter === 0) {
        bubble.frame++
        bubble.counter = 2
        bubble.vy = -3
        if (bubble.frame > BUBBLE_FRAMES) {
          bubble.sprite.destroy()
          return false
        }
      } else {
        bubble.vy = 0
      }
      bubble.life--
      if (bubble.life === 0) {
        bubble.sprite.destroy()
        return false
      }
      bubble.sprite.x = bubble.x
      bubble.sprite.y = bubble.y
      bubble.sprite.setVisible(bubble.frame > 0)
      if (bubble.frame > 0)
        bubble.sprite.setFrame((bubble.type - 1) * BUBBLE_FRAMES + bubble.frame - 1)
      return true
    })
  }
  private emit(x: number, y: number, dx: number, dy: number, row: number, size = 0) {
    if (this.pool.length >= 300) return
    const sprite = this.scene.add.image(x, y, size ? 'explode' + size : 'particles', size ? 0 : row * 20 + 2)
    if (!size) sprite.setOrigin(0)
    else sprite.setVisible(false)
    this.group.add(sprite)
    this.pool.push({ sprite, dx, dy, row, age: 0 })
  }
  burst(x: number, y: number) {
    for (let i = this.pool.length - 1; i >= 0 && this.pool.length > 130; i--) {
      if (this.pool[i].row >= 0) this.pool.splice(i, 1)[0].sprite.destroy()
    }
    for (let i = 0; i < 170; i++) {
      const a = (Math.floor(Math.random() * 360) * Math.PI) / 180
      const speed = (100 + Math.floor(Math.random() * 700)) / 200
      this.emit(x, y, speed * Math.cos(a), speed * Math.sin(a), 3)
    }
  }
  explode(x: number, y: number, size = 64) {
    this.emit(x, y, 0, size === 64 ? -3 : -2, -1, size)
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
  ) {
    const row = ['red_particles', 'blue_particles', 'green_particles', 'white_particles'].indexOf(name)
    if (row < 0 || age % [1, 2, 2, 4][row]) return
    const spread = () => Math.floor((Math.random() * 2 - 1) * 8)
    if (row === 3) {
      const spreadX = 16
      const spreadY = leakedInteger(moveStart) || 16
      for (let i = 0; i < count; i++) {
        const px = (randomInt() % Math.imul(spreadX, 2)) - spreadX + x
        const py = (randomInt() % Math.imul(spreadY, 2)) - spreadY + y
        this.explode(px, py, 16)
      }
      return
    }
    for (let i = 0; i < count; i++) {
      this.emit(
        x + spread(),
        y + spread(),
        (speed * Math.cos(angle)) / 8,
        (speed * Math.sin(angle)) / 8,
        row + 3,
      )
    }
  }
  sparkle(x: number, y: number) {
    if (this.sparkles.length >= 300) return
    const textures = this.scene.textures
    if (textures && typeof textures.createCanvas === 'function' && !textures.exists(this.starKey)) {
      this.starKey = this.resolveStarKey()
      if (!this.starKey) return
    }
    const sprite = this.scene.add.image(Math.trunc(x), Math.trunc(y), this.starKey, 0)
    sprite.setOrigin(0).setVisible(false)
    this.group.add(sprite)
    this.sparkles.push({ sprite, age: 0 })
  }
  tick(frameCounter?: number) {
    this.tickBubbles(frameCounter)
    this.pool = this.pool.filter((p) => {
      p.age++
      const s = p.sprite
      s.x += p.dx
      s.y += p.dy
      const frame =
        p.row < 0 ? Math.max(0, 5 - Math.floor((50 - 2 * p.age) / 8)) : 2 + Math.ceil(p.age / 2)
      if ((p.row < 0 ? p.age >= 24 : frame >= 20) || s.x < 0 || s.x >= 800 || s.y < 0 || s.y >= 544) {
        s.destroy()
        return false
      }
      if (p.row < 0) s.setVisible(frame > 0)
      s.setFrame(p.row < 0 ? frame : p.row * 20 + frame)
      return true
    })
    this.sparkles = this.sparkles.filter((sparkle) => {
      sparkle.age++
      if (sparkle.age >= 36) {
        sparkle.sprite.destroy()
        return false
      }
      const frame = Math.max(0, 6 - Math.trunc((72 - (sparkle.age - 1) * 2) / 12))
      sparkle.sprite.setVisible(frame > 0)
      if (frame > 0) sparkle.sprite.setFrame(frame - 1)
      return true
    })
  }
}
