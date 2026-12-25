import type Phaser from 'phaser'
import { random } from './weapons'

const MAX_POPUPS = 32

type Popup = {
  x: number
  y: number
  value: number
  dx: number
  dy: number
  ticks: number
  images: Phaser.GameObjects.Image[]
}

export class ScorePopups {
  private slots: (Popup | null)[] = new Array(MAX_POPUPS).fill(null)
  private group?: Phaser.GameObjects.Container

  constructor(private scene: Phaser.Scene) {
    const textures = scene.textures
    if (!textures?.exists || textures.exists('digitsRed') || !textures.exists('digits')) return
    const source = textures.get('digits').getSourceImage() as CanvasImageSource
    const red = textures.createCanvas('digitsRed', 100, 20)
    if (!red) return
    const ctx = red.context
    ctx.drawImage(source, 0, 0)
    ctx.globalCompositeOperation = 'source-in'
    ctx.fillStyle = '#ff0000'
    ctx.fillRect(0, 0, 100, 20)
    for (let i = 0; i < 10; i++) red.add(i, 0, i * 10, 0, 10, 20)
    red.refresh()
  }

  attach(group: Phaser.GameObjects.Container) {
    this.group = group
  }

  get count() {
    return this.slots.filter(Boolean).length
  }

  clear() {
    for (const popup of this.slots) {
      if (!popup) continue
      for (const image of popup.images) image.destroy()
    }
    this.slots.fill(null)
  }

  add(x: number, y: number, value: number) {
    const index = this.slots.findIndex((slot) => slot === null)
    if (index < 0) return
    const popup: Popup = {
      x,
      y,
      value,
      dx: random(6) - 3,
      dy: (index & 1) !== 0 ? -2 : -3,
      ticks: 0,
      images: [],
    }
    if (value < 0) popup.dy *= -2
    const key = value < 1 && this.scene.textures?.exists('digitsRed') ? 'digitsRed' : 'digits'
    popup.images = Array.from(String(Math.abs(value)), (digit, i) => {
      const image = this.scene.add.image(x + i * 11, y, key, Number(digit)).setOrigin(0)
      this.group?.add(image)
      return image
    })
    this.slots[index] = popup
  }

  tick() {
    this.slots.forEach((popup, index) => {
      if (!popup) return
      popup.x += popup.dx
      popup.y += popup.value < 1 ? -popup.dy : popup.dy
      popup.ticks++
      if (popup.ticks > 10) {
        popup.dy++
        popup.ticks = 0
      }
      if (popup.x < 0 || popup.x > 799 || popup.y < 0 || popup.y > 599) {
        for (const image of popup.images) image.destroy()
        this.slots[index] = null
        return
      }
      popup.images.forEach((image, i) => image.setPosition(popup.x + i * 11, popup.y))
    })
  }
}
