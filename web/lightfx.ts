import type { Room } from './world'

export type RGB = [number, number, number]
export type StaticLight = [number, number, number, RGB]
export type CoronaEffect = {
  x: number
  y: number
  baseX: number
  baseY: number
  color: RGB
  type: number
}
export type FireEffect = {
  x: number
  y: number
  halfWidth: number
  halfHeight: number
}
export type LightEffectsPlan = {
  coronas: CoronaEffect[]
  fires: FireEffect[]
  extraLights: StaticLight[]
}

const MAX_STATIC_LIGHTS = 31
const MAX_CORONAS = 32
const MAX_FIRES = 32

export const FIRE_SIZE = 64
export const FIRE_BUFFER_SIZE = 0x1080
export const FIRE_INTERVAL = 0x20
export const FIRE_V_MAX = 0.96875

export const CORONA_JITTER: Record<number, number> = { 1: 2, 3: 2, 5: 0 }
export const CORONA_HALF_SIZE: Record<number, number> = { 1: 16, 3: 48, 5: 64 }
export function coronaHalfSize(type: number, index: number, frame: number) {
  if (type !== 5) return CORONA_HALF_SIZE[type] ?? 0
  const phase = index * 0x20 + frame
  return (phase & 0x20) === 0 ? 0x20 - (phase & 0x1f) : phase & 0x1f
}
export const CORONA_FRAMES: Record<number, [number, number, number, number]> = {
  1: [0, 0, 32, 32],
  3: [96, 0, 64, 64],
  5: [160, 0, 64, 64],
}
export const FIRE_HALF_SIZE: Record<number, [number, number]> = {
  2: [32, 32],
  4: [16, 32],
  6: [4, 16],
}

export const randomInt = () => Math.floor(Math.random() * 32768)

export function planLightEffects(lights: Room['lights']): LightEffectsPlan {
  const plan: LightEffectsPlan = { coronas: [], fires: [], extraLights: [] }
  const source = lights.slice(0, MAX_STATIC_LIGHTS)
  let count = source.length
  for (const [x, y, , color, rawType, color2] of source) {
    const type = Number(rawType)
    if (type === 1 || type === 3 || type === 5) {
      if (plan.coronas.length < MAX_CORONAS) {
        const shade = type === 5 ? color : (color2 ?? color)
        plan.coronas.push({
          x,
          y,
          baseX: x,
          baseY: y,
          color: [shade[0], shade[1], shade[2]],
          type,
        })
      }
    }
    if (type === 2 || type === 4 || type === 6) {
      const [halfWidth, halfHeight] = FIRE_HALF_SIZE[type] ?? [0, 0]
      if (plan.fires.length < MAX_FIRES) {
        plan.fires.push({ x, y, halfWidth, halfHeight })
      }
      if (count < MAX_STATIC_LIGHTS) {
        plan.extraLights.push([x, y, 64, [255, 255, 255]])
        count++
      }
    }
  }
  return plan
}

export function staticRoomLights(lights: Room['lights'], extra: StaticLight[] = []) {
  const source = lights
    .slice(0, MAX_STATIC_LIGHTS)
    .map(([x, y, radius, color]) => [x, y, radius, color] as StaticLight)
  return [...source, ...extra]
}

export function addFireLights(lights: Room['lights']) {
  let added = 0
  for (const [x, y, , , rawType] of lights.slice(0, MAX_STATIC_LIGHTS)) {
    const type = Number(rawType)
    if (type !== 2 && type !== 4 && type !== 6) continue
    if (lights.length >= MAX_STATIC_LIGHTS) break
    lights.push([x, y, 64, [255, 255, 255], 0, [0, 0, 0]])
    added++
  }
  return added
}

export function coolFire(source: Uint8Array) {
  const target = new Uint8Array(FIRE_BUFFER_SIZE)
  const width = FIRE_SIZE
  for (let i = width + 1; i < width + 1 + (width * width - 2); i++) {
    const sum =
      source[i - width - 1] +
      source[i - width] +
      source[i - width + 1] +
      source[i - 1] +
      source[i + 1] +
      source[i + width - 1] +
      source[i + width] +
      source[i + width + 1]
    let value = sum >> 3
    if (sum !== 0 && 5 < value) value -= 5
    target[i - width] = value
  }
  return target
}

export const FIRE_PALETTE: RGB[] = Array.from({ length: 256 }, (_, i) => [
  Math.min(255, i * 3),
  Math.min(255, Math.max(0, i * 2 - 40)),
  Math.min(255, Math.max(0, i - 64)),
])
