import type Phaser from 'phaser'
import { ResourcePlan } from './plan'
import { keyOutBlack } from './colorkey'
import { loading } from './screen'

const blackKeyed = new Set(['GemPurple', 'DiamondPurple'])

const sizes: Record<string, [number, number]> = {
  particles: [5, 5],
  stars: [12, 12],
  explode16: [16, 16],
  explode32: [32, 32],
  explode64: [64, 64],
  digits: [10, 20],
  digitsRed: [10, 20],
  smallDigits: [8, 11],
}

// Phaser's loader is shared by the scene. Complete the active batch before
// switching queues. A room the player has entered always outranks prefetch.
export class Resources {
  private ready = new Set<string>()
  private pending: Set<string>[] = []
  private busy = false
  private required?: { ids: Set<string>; done: () => void; label: string }
  private timer?: number
  get waiting() {
    return !!this.required
  }
  constructor(
    private scene: Phaser.Scene,
    public plan: ResourcePlan,
  ) {}

  private missing(ids: Set<string>) {
    return [...ids].filter((k) => !this.ready.has(k))
  }

  require(ids: Set<string>, label: string, done: () => void) {
    if (!this.missing(ids).length) {
      done()
      return
    }
    this.required = { ids, label, done }
    loading.show(label)
    this.pump()
  }

  warm(room: number) {
    this.pending = []
    window.clearTimeout(this.timer)
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection
    if (connection?.saveData) return
    this.timer = window.setTimeout(() => {
      this.pending = this.plan.nearby(room)
      this.pump()
    }, 350)
  }

  private keyOutBlack(key: string) {
    const source = this.scene.textures.get(key).source[0]
    const image = source.image
    if (!(image instanceof HTMLImageElement)) return
    const canvas = document.createElement('canvas')
    canvas.width = source.width
    canvas.height = source.height
    const context = canvas.getContext('2d', { willReadFrequently: true })!
    context.drawImage(image, 0, 0)
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height)
    keyOutBlack(pixels.data)
    context.putImageData(pixels, 0, 0)
    source.source = canvas
    source.image = canvas
    source.isCanvas = true
  }

  private pump() {
    if (this.busy) return
    const request = this.required
    const group = request?.ids ?? this.pending.shift()
    if (!group) return
    const missing = this.missing(group)
    if (!missing.length) {
      if (request) {
        this.required = undefined
        request.done()
        loading.hide()
      }
      this.pump()
      return
    }
    this.busy = true
    const load = this.scene.load
    const { assets, clips } = this.plan.world
    const weights = new Map<string, number>()
    let total = 0,
      loaded = 0
    for (const id of missing) {
      const file = this.plan.file(id)
      const [version, bytes] = assets[file]
      const path = file + '?v=' + version
      const clip = clips[id]
      const size = clip ? [clip.width, clip.height] : sizes[id]
      weights.set(id, bytes)
      total += bytes
      if (size) load.spritesheet(id, path, { frameWidth: size[0], frameHeight: size[1] })
      else if (file.endsWith('.ogg')) load.audio(id, path)
      else load.image(id, path)
    }
    const progress = (key: string) => {
      if (blackKeyed.has(key)) this.keyOutBlack(key)
      this.ready.add(key)
      loaded += weights.get(key) ?? 0
      if (request) loading.progress(loaded, total)
      const clip = clips[key]
      if (clip)
        for (const [action, seq] of Object.entries(clip.timeline)) {
          this.scene.anims.create({
            key: key + action,
            repeat: -1,
            frameRate: 1000,
            frames: seq.map(([frame, ms]) => ({ key, frame, duration: Math.max(0, ms - 1) })),
          })
        }
    }
    load.on('filecomplete', progress)
    load.once('complete', () => {
      load.off('filecomplete', progress)
      this.busy = false
      if (request && this.missing(request.ids).length) {
        loading.error(() => {
          loading.show(request.label)
          this.pump()
        })
        return
      }
      this.pump()
    })
    load.start()
  }
}
