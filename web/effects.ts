import type Phaser from 'phaser'
import type { ProjectileEffects } from './weapons'

type Particle = { sprite: Phaser.GameObjects.Image; dx: number; dy: number; age: number; row: number }
type Sparkle = { sprite: Phaser.GameObjects.Image; age: number }
const STAR_FRAMES = 6
const FALLBACK_STAR = 'sparkle'
type SparkleTexture = { frames?: Record<string, unknown> }

function leakedInteger(text: string) {
  let value = 0
  for (let i = 0; i < 4; i++) value |= (text.charCodeAt(i) || 0) << (i * 8)
  return value | 0
}

const randomInt = () => Math.floor(Math.random() * 32768)

export class Effects implements ProjectileEffects {
  private pool: Particle[] = []
  private sparkles: Sparkle[] = []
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
  tick() {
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
