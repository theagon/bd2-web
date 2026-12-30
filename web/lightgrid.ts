import { cellWater, solid } from './movement'
import type { Room } from './world'

export type DetailLevel = 0 | 1 | 2
type Color = [number, number, number]
type StaticLight = [number, number, number, Color]

const CELL_SIZES: Record<DetailLevel, number> = { 0: 32, 1: 16, 2: 8 }
const MAX_DYNAMIC_LIGHTS = 63
const PLAY_WIDTH = 800
const PLAY_HEIGHT = 544

export type OcclusionTest = (
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
) => boolean

export interface DynamicLights {
  addDynamicLight(
    x: number,
    y: number,
    radius: number,
    color: number,
    duration: number,
  ): void
}

interface DynamicLight {
  x: number
  y: number
  radius: number
  r: number
  g: number
  b: number
  framesLeft: number
  shrink: number
}

export function cellSize(detail: DetailLevel) {
  return CELL_SIZES[detail]
}

export function lineBlocked(
  grid: string[],
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
) {
  const dx = toX - fromX
  const dy = toY - fromY
  const length = Math.trunc(Math.sqrt(dx * dx + dy * dy))
  for (let step = 0; step < length; step += 4) {
    const x = fromX + Math.trunc((dx * step) / length)
    const y = fromY + Math.trunc((dy * step) / length)
    if (solid(grid[Math.trunc(y / 16)]?.[Math.trunc(x / 16)])) return true
  }
  return false
}

export function playerLightColor(room: Pick<Room, 'grid' | 'water'>) {
  return cellWater(room.grid, room.water, 34, 49) ? 0x0000c8 : 0xffffff
}

export function rgbColor(color: number[]) {
  return ((color[0] & 255) << 16) | ((color[1] & 255) << 8) | (color[2] & 255)
}

export class LightGrid {
  readonly cell: number
  readonly columns: number
  readonly rows: number
  private staticLight: Int32Array
  private dynamicLight: Int32Array
  private dynamicLights: DynamicLight[] = []

  constructor(detail: DetailLevel = 2) {
    this.cell = CELL_SIZES[detail]
    this.columns = Math.floor(PLAY_WIDTH / this.cell) + 1
    this.rows = Math.floor(PLAY_HEIGHT / this.cell) + 1
    const size = this.columns * this.rows * 3
    this.staticLight = new Int32Array(size)
    this.dynamicLight = new Int32Array(size)
  }

  computeStatic(
    ambient: [number, number, number],
    lights: StaticLight[],
    occluded?: OcclusionTest,
  ) {
    const grid = this.staticLight
    for (let i = 0; i < grid.length; i += 3) {
      grid[i] = ambient[0]
      grid[i + 1] = ambient[1]
      grid[i + 2] = ambient[2]
    }
    for (const [x, y, radius, color] of lights) {
      this.addLight(
        grid,
        x,
        y,
        radius,
        color[0],
        color[1],
        color[2],
        occluded,
      )
    }
    this.blur(grid)
  }

  addDynamicLight(
    x: number,
    y: number,
    radius: number,
    color: number,
    duration: number,
  ) {
    if ((color & 0xffffff) === 0 || this.dynamicLights.length >= MAX_DYNAMIC_LIGHTS)
      return
    const frames = Math.max(1, duration)
    this.dynamicLights.push({
      x,
      y,
      radius,
      r: (color >> 16) & 0xff,
      g: (color >> 8) & 0xff,
      b: color & 0xff,
      framesLeft: frames,
      shrink: Math.trunc(radius / frames),
    })
  }

  get dynamicCount() {
    return this.dynamicLights.length
  }

  tick() {
    for (const light of this.dynamicLights) {
      light.radius -= light.shrink
      light.framesLeft--
    }
    this.dynamicLights = this.dynamicLights.filter((light) => light.framesLeft > 0)
  }

  fill(data: Uint8ClampedArray) {
    const dynamic = this.dynamicLight
    dynamic.fill(0)
    for (const light of this.dynamicLights) {
      this.addLight(
        dynamic,
        light.x,
        light.y,
        light.radius,
        light.r,
        light.g,
        light.b,
      )
    }
    for (let i = 0; i < this.columns * this.rows; i++) {
      const offset = i * 3
      const target = i * 4
      data[target] = Math.min(255, this.staticLight[offset] + dynamic[offset])
      data[target + 1] = Math.min(
        255,
        this.staticLight[offset + 1] + dynamic[offset + 1],
      )
      data[target + 2] = Math.min(
        255,
        this.staticLight[offset + 2] + dynamic[offset + 2],
      )
      data[target + 3] = 255
    }
  }

  colorAt(column: number, row: number) {
    const data = new Uint8ClampedArray(this.columns * this.rows * 4)
    this.fill(data)
    const index = (row * this.columns + column) * 4
    return [data[index], data[index + 1], data[index + 2]] as Color
  }

  private addLight(
    grid: Int32Array,
    x: number,
    y: number,
    radius: number,
    r: number,
    g: number,
    b: number,
    occluded?: OcclusionTest,
  ) {
    if (radius <= 0) return
    const cell = this.cell
    const firstColumn = Math.max(0, Math.trunc((x - radius) / cell) - 1)
    const lastColumn = Math.min(this.columns, Math.trunc((x + radius) / cell) + 1)
    const firstRow = Math.max(0, Math.trunc((y - radius) / cell) - 1)
    const lastRow = Math.min(this.rows, Math.trunc((y + radius) / cell) + 1)
    for (let row = firstRow; row < lastRow; row++) {
      for (let column = firstColumn; column < lastColumn; column++) {
        const pointX = column * cell
        const pointY = row * cell
        if (occluded?.(x, y, pointX, pointY)) continue
        const factor = 1 - Math.hypot(pointX - x, pointY - y) / radius
        const index = (row * this.columns + column) * 3
        grid[index] = Math.min(
          255,
          grid[index] + Math.max(0, Math.trunc(r * factor)),
        )
        grid[index + 1] = Math.min(
          255,
          grid[index + 1] + Math.max(0, Math.trunc(g * factor)),
        )
        grid[index + 2] = Math.min(
          255,
          grid[index + 2] + Math.max(0, Math.trunc(b * factor)),
        )
      }
    }
  }

  private blur(grid: Int32Array) {
    const source = grid.slice()
    for (let row = 1; row < this.rows - 1; row++) {
      for (let column = 1; column < this.columns - 1; column++) {
        for (let channel = 0; channel < 3; channel++) {
          let sum = 0
          for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              sum +=
                source[((row + dy) * this.columns + column + dx) * 3 + channel]
            }
          }
          grid[(row * this.columns + column) * 3 + channel] = Math.trunc(sum / 9)
        }
      }
    }
  }
}
