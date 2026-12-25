import type Phaser from 'phaser'
import type { ProjectileEffects } from './weapons'

type Particle = { sprite: Phaser.GameObjects.Image; dx: number; dy: number; age: number; row: number }
export class Effects implements ProjectileEffects {
  private pool: Particle[] = []
  constructor(
    private scene: Phaser.Scene,
    private group: Phaser.GameObjects.Container,
  ) {}
  clear() {
    this.pool = []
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
  trail(x: number, y: number, angle: number, speed: number, age: number, name: string, count: number) {
    const row = ['red_particles', 'blue_particles', 'green_particles', 'white_particles'].indexOf(name)
    if (row < 0 || age % [1, 2, 2, 4][row]) return
    const offset = () => Math.floor((Math.random() * 2 - 1) * (row === 3 ? 16 : 8))
    for (let i = 0; i < count; i++) {
      if (row === 3) this.explode(x + offset(), y + offset(), 16)
      else
        this.emit(
          x + offset(),
          y + offset(),
          (speed * Math.cos(angle)) / 8,
          (speed * Math.sin(angle)) / 8,
          row + 3,
        )
    }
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
  }
}
