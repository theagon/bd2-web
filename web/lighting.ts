import Phaser from 'phaser'
import {
  cellSize,
  LightGrid,
  lineBlocked,
  type DetailLevel,
  type DynamicLights,
} from './lightgrid'
import type { Room } from './world'

export { LightGrid, lineBlocked, playerLightColor, rgbColor } from './lightgrid'
export type { DetailLevel, DynamicLights } from './lightgrid'

const PLAY_WIDTH = 800
const PLAY_HEIGHT = 544

export class Lighting implements DynamicLights {
  private grid: LightGrid
  private texture: Phaser.Textures.CanvasTexture
  private image: Phaser.GameObjects.Image
  private pixels!: ImageData

  constructor(
    scene: Phaser.Scene,
    detail: DetailLevel = 2,
  ) {
    this.grid = new LightGrid(detail)
    const renderer = scene.game.renderer as unknown as { blendModes?: string[] }
    if (renderer.blendModes)
      renderer.blendModes[Phaser.BlendModes.MULTIPLY] = 'multiply'
    this.texture = scene.textures.createCanvas('light-grid', 1, 1)!
    this.image = scene.add
      .image(0, 0, 'light-grid')
      .setOrigin(0)
      .setDepth(-5.5)
    this.resize()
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
      room.lights,
      (x0, y0, x1, y1) => lineBlocked(room.grid, x0, y0, x1, y1),
    )
    this.image.setVisible(room.mode !== 0)
    this.image.setBlendMode(Phaser.BlendModes.MULTIPLY)
    this.render()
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

  tick() {
    this.grid.tick()
  }

  render() {
    this.grid.fill(this.pixels.data)
    this.texture.context.putImageData(this.pixels, 0, 0)
    this.texture.refresh()
  }

  private resize() {
    this.texture.setSize(this.grid.columns, this.grid.rows)
    this.pixels = this.texture.context.createImageData(
      this.grid.columns,
      this.grid.rows,
    )
    this.image.setDisplaySize(PLAY_WIDTH, PLAY_HEIGHT)
  }
}
