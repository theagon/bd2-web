import Phaser from 'phaser'
import {
  cellSize,
  LightGrid,
  lineBlocked,
  type DetailLevel,
  type DynamicLights,
} from './lightgrid'
import {
  addFireLights,
  coronaHalfSize,
  CORONA_FRAMES,
  CORONA_HALF_SIZE,
  CORONA_JITTER,
  coolFire,
  FIRE_BUFFER_SIZE,
  FIRE_INTERVAL,
  FIRE_PALETTE,
  FIRE_SIZE,
  FIRE_V_MAX,
  planLightEffects,
  randomInt,
  staticRoomLights,
  type LightEffectsPlan,
} from './lightfx'
import type { Room } from './world'

export { LightGrid, lineBlocked, playerLightColor, rgbColor } from './lightgrid'
export type { DetailLevel, DynamicLights } from './lightgrid'
export {
  addFireLights,
  coolFire,
  FIRE_HALF_SIZE,
  FIRE_PALETTE,
  FIRE_SIZE,
  planLightEffects,
  staticRoomLights,
} from './lightfx'

const PLAY_WIDTH = 800
const PLAY_HEIGHT = 544
const CORONA_CANVAS = 128
const CORONA_FRAME_MS = 16
const MAX_EFFECT_ELAPSED = 250
const FIRE_HEIGHT = Math.round(FIRE_SIZE * FIRE_V_MAX)

export class Lighting implements DynamicLights {
  private grid: LightGrid
  private texture: Phaser.Textures.CanvasTexture
  private image: Phaser.GameObjects.Image
  private overlayImage: Phaser.GameObjects.Image
  private pixels!: ImageData
  private effectTexture: Phaser.Textures.CanvasTexture
  private effectImage: Phaser.GameObjects.Image
  private effectContext: CanvasRenderingContext2D
  private effectPlan: LightEffectsPlan = { coronas: [], fires: [], extraLights: [] }
  private coronaImage: CanvasImageSource | null = null
  private tintCanvas: HTMLCanvasElement
  private tintContext: CanvasRenderingContext2D
  private fireCanvas: HTMLCanvasElement
  private fireContext: CanvasRenderingContext2D
  private fireImage: ImageData
  private fireBuffer = new Uint8Array(FIRE_BUFFER_SIZE)
  private fireReady = false
  private lastFireUpdate = 0
  private drawCounter = 1
  private lastEffectTime = -1
  private effectElapsed = 0
  private now = 0
  private extraLights = 0
  private fireCounts = new WeakMap<Room['lights'], number>()

  constructor(
    scene: Phaser.Scene,
    detail: DetailLevel = 2,
  ) {
    this.grid = new LightGrid(detail)
    const renderer = scene.game.renderer as unknown as { blendModes?: string[] }
    if (renderer.blendModes) {
      renderer.blendModes[Phaser.BlendModes.MULTIPLY] = 'multiply'
      renderer.blendModes[Phaser.BlendModes.ADD] = 'lighter'
    }
    this.texture = scene.textures.createCanvas('light-grid', 1, 1)!
    this.image = scene.add
      .image(0, 0, 'light-grid')
      .setOrigin(0)
      .setDepth(-5.5)
    this.overlayImage = scene.add
      .image(0, 0, 'light-grid')
      .setOrigin(0)
      .setDepth(80)
      .setVisible(false)
      .setBlendMode(Phaser.BlendModes.MULTIPLY)
    this.resize()
    this.effectTexture = scene.textures.createCanvas(
      'light-effects',
      PLAY_WIDTH,
      PLAY_HEIGHT,
    )!
    this.effectContext = this.effectTexture.context
    this.effectImage = scene.add
      .image(0, 0, 'light-effects')
      .setOrigin(0)
      .setDepth(-5.75)
      .setBlendMode(Phaser.BlendModes.ADD)
    if (scene.textures.exists('corona')) {
      this.coronaImage = scene.textures
        .get('corona')
        .getSourceImage() as CanvasImageSource
    }
    const document = scene.game.canvas.ownerDocument
    this.tintCanvas = document.createElement('canvas')
    this.tintCanvas.width = CORONA_CANVAS
    this.tintCanvas.height = CORONA_CANVAS
    this.tintContext = this.tintCanvas.getContext('2d')!
    this.fireCanvas = document.createElement('canvas')
    this.fireCanvas.width = FIRE_SIZE
    this.fireCanvas.height = FIRE_SIZE
    this.fireContext = this.fireCanvas.getContext('2d')!
    this.fireImage = this.fireContext.createImageData(FIRE_SIZE, FIRE_SIZE)
    scene.events.on(Phaser.Scenes.Events.PRE_RENDER, this.preRender, this)
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      scene.events.off(Phaser.Scenes.Events.PRE_RENDER, this.preRender, this)
    })
  }

  private preRender() {
    this.advanceDrawCounter(performance.now())
    this.drawEffects()
  }

  private advanceDrawCounter(now: number) {
    if (this.lastEffectTime < 0) {
      this.lastEffectTime = now
      return
    }
    const elapsed = Math.min(Math.max(now - this.lastEffectTime, 0), MAX_EFFECT_ELAPSED)
    this.lastEffectTime = now
    this.effectElapsed += elapsed
    if (this.effectElapsed < CORONA_FRAME_MS) return
    this.drawCounter += Math.trunc(this.effectElapsed / CORONA_FRAME_MS)
    this.effectElapsed %= CORONA_FRAME_MS
  }

  setRoom(room: Room) {
    const added = addFireLights(room.lights)
    this.extraLights = (this.fireCounts.get(room.lights) ?? 0) + added
    this.fireCounts.set(room.lights, this.extraLights)
    this.effectPlan = planLightEffects(room.lights)
  }

  configure(room: Room, detail: DetailLevel, parentMode = false) {
    if (this.grid.cell !== cellSize(detail)) {
      this.grid = new LightGrid(detail)
      this.resize()
    }
    const ambient = room.ambient.map((value) =>
      Math.min(255, value + (parentMode ? 50 : 0)),
    ) as [number, number, number]
    this.grid.computeStatic(
      ambient,
      staticRoomLights(room.lights),
      (x0, y0, x1, y1) => lineBlocked(room.grid, x0, y0, x1, y1),
    )
    this.image.setVisible(true)
    this.image.setBlendMode(Phaser.BlendModes.MULTIPLY)
    this.render()
  }

  setOverlayVisible(visible: boolean) {
    this.overlayImage.setVisible(visible)
  }

  addDynamicLight(
    x: number,
    y: number,
    radius: number,
    color: number,
    duration: number,
  ) {
    this.grid.addDynamicLight(x, y, radius, color, duration)
  }

  get gridView() {
    return this.grid
  }

  get dynamicCount() {
    return this.grid.dynamicCount
  }

  get effectCounts() {
    return {
      coronas: this.effectPlan.coronas.length,
      fires: this.effectPlan.fires.length,
      extraLights: this.extraLights,
    }
  }

  tick() {
    this.grid.tick()
  }

  render(now?: number) {
    if (now !== undefined) this.now = now
    this.grid.fill(this.pixels.data)
    this.texture.context.putImageData(this.pixels, 0, 0)
    this.texture.refresh()
  }

  private drawEffects() {
    const ctx = this.effectContext
    ctx.globalCompositeOperation = 'source-over'
    ctx.clearRect(0, 0, PLAY_WIDTH, PLAY_HEIGHT)
    ctx.globalCompositeOperation = 'lighter'
    ctx.imageSmoothingEnabled = false
    this.drawCoronas(ctx)
    if (this.effectPlan.fires.length > 0) {
      this.updateFire()
      this.drawFires(ctx)
    }
    ctx.globalCompositeOperation = 'source-over'
    this.effectTexture.refresh()
  }

  private drawCoronas(ctx: CanvasRenderingContext2D) {
    const image = this.coronaImage
    if (!image) return
    this.effectPlan.coronas.forEach((corona, index) => {
      const frame = CORONA_FRAMES[corona.type]
      let half = CORONA_HALF_SIZE[corona.type] ?? 0
      const jitterRange = CORONA_JITTER[corona.type] ?? 0
      const jitter = jitterRange === 0 ? 0 : randomInt() % jitterRange
      if (!frame || half === 0) return
      if (corona.type === 5) {
        half = coronaHalfSize(5, index, this.drawCounter)
        if (half === 0) {
          corona.x = (randomInt() & 0x1f) - 0x10 + corona.baseX
          corona.y = (randomInt() & 0x1f) - 0x10 + corona.baseY
          return
        }
      }
      const size = half * 2
      const [r, g, b] = corona.color
      const tint = this.tintContext
      tint.globalCompositeOperation = 'source-over'
      tint.clearRect(0, 0, size, size)
      tint.imageSmoothingEnabled = false
      tint.drawImage(
        image,
        frame[0],
        frame[1],
        frame[2],
        frame[3],
        0,
        0,
        size,
        size,
      )
      tint.globalCompositeOperation = 'multiply'
      tint.fillStyle = `rgb(${r},${g},${b})`
      tint.fillRect(0, 0, size, size)
      ctx.drawImage(
        this.tintCanvas,
        0,
        0,
        size,
        size,
        corona.x - half,
        corona.y + jitter - half,
        size,
        size,
      )
    })
  }

  private updateFire() {
    if (this.fireReady && this.now - this.lastFireUpdate <= FIRE_INTERVAL) return
    this.lastFireUpdate = this.now
    const buffer = this.fireBuffer
    buffer.copyWithin(0, 0x40, 0x40 + 0x3f0 * 4)
    const hotSpots = (randomInt() & 3) * 2 + 0x18
    for (let i = 0; i < hotSpots; i++) {
      buffer[(randomInt() & 0x1f) + 0xfd0] = ((randomInt() % 0x37) - 0x38) & 0xff
    }
    const coreSpots = Math.trunc(((randomInt() & 3) + 0xc) / 2)
    for (let i = 0; i < coreSpots; i++) {
      buffer[(randomInt() & 0xf) + 0xf98] = ((randomInt() % 0x37) - 0x38) & 0xff
    }
    this.fireBuffer = coolFire(buffer)
    const pixels = this.fireImage.data
    for (let i = 0; i < FIRE_SIZE * FIRE_SIZE; i++) {
      const [r, g, b] = FIRE_PALETTE[this.fireBuffer[i]]
      pixels[i * 4] = r
      pixels[i * 4 + 1] = g
      pixels[i * 4 + 2] = b
      pixels[i * 4 + 3] = 255
    }
    this.fireContext.putImageData(this.fireImage, 0, 0)
    this.fireReady = true
  }

  private drawFires(ctx: CanvasRenderingContext2D) {
    if (!this.fireReady) return
    for (const fire of this.effectPlan.fires) {
      ctx.drawImage(
        this.fireCanvas,
        0,
        0,
        FIRE_SIZE,
        FIRE_HEIGHT,
        fire.x - fire.halfWidth,
        fire.y - fire.halfHeight * 2,
        fire.halfWidth * 2,
        fire.halfHeight * 2,
      )
    }
  }

  private resize() {
    this.texture.setSize(this.grid.columns, this.grid.rows)
    this.pixels = this.texture.context.createImageData(
      this.grid.columns,
      this.grid.rows,
    )
    this.image.setDisplaySize(PLAY_WIDTH, PLAY_HEIGHT)
    this.overlayImage.setDisplaySize(PLAY_WIDTH, PLAY_HEIGHT)
  }
}
