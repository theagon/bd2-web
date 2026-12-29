import { solid } from './movement'
import type { Layer, Room } from './world'
import type { Body } from './weapons'

function setCells(room: Room, layer: Layer, cell: string) {
  const [, x, y, , , w = 0, h = 0] = layer
  const first = Math.max(0, Math.floor(x / 16))
  const last = Math.min(50, first + Math.floor(w / 16))
  const top = Math.max(0, Math.floor(y / 16))
  const bottom = Math.min(35, top + Math.floor(h / 16))
  for (let j = top; j < bottom; j++) {
    const row = room.grid[j]
    if (last > first) room.grid[j] = row.slice(0, first) + cell.repeat(last - first) + row.slice(last)
  }
}

function liftOutOfSolid(
  room: Room,
  feet: { x: number; y: number },
  width: number,
  falling: boolean,
) {
  const half = Math.trunc(width / 2)
  const first = Math.max(0, Math.trunc((feet.x - half) / 16))
  const last = Math.min(49, Math.trunc((feet.x + half) / 16))
  const blocked = () => {
    const row = Math.trunc(feet.y / 16)
    for (let column = first; column <= last; column++) {
      if (solid(room.grid[row]?.[column])) return true
    }
    return false
  }
  const start = feet.y
  while (blocked()) feet.y--
  if (falling && start - feet.y > 10) feet.y = start
}

export function reveal(
  room: Room,
  feet: { x: number; y: number },
  options: { width?: number; falling?: boolean } = {},
) {
  for (const layer of room.layers) {
    const [, x, y, , kind, w = 0, h = 0] = layer
    if (kind !== 'faith' || feet.x < x || feet.x >= x + w || feet.y < y || feet.y >= y + h / 2) continue
    layer[4] = 'revealed'
    setCells(room, layer, '#')
    liftOutOfSolid(room, feet, options.width ?? 16, options.falling ?? false)
    return layer
  }
}

export type BlockHit = {
  result: 'hit' | 'broken'
  x: number
  y: number
  width: number
  height: number
}

export function hitBlockResult(room: Room, p: Body): BlockHit | undefined {
  for (const layer of room.layers) {
    const [, x, y, , kind, w = 0, h = 0, hits = 5] = layer
    if (kind !== 'break') continue
    const inside = (dx: number, dy: number) =>
      p.x + dx >= x && p.x + dx < x + w && p.y + dy >= y && p.y + dy < y + h
    if (
      !inside(0, 0) &&
      !inside(0, 16) &&
      !inside(0, -16) &&
      !inside(16, 0) &&
      !inside(-16, 0) &&
      ![2, 4, 8].some((n) => {
        const a = Math.floor(p.width / n),
          b = Math.floor(p.height / n)
        return inside(a, b) || inside(-a, b) || inside(a, -b) || inside(-a, -b)
      })
    )
      continue
    layer[7] = hits - 1
    if (hits > 1) return { result: 'hit', x, y, width: w, height: h }
    layer[4] = 'broken'
    setCells(room, layer, '.')
    return { result: 'broken', x, y, width: w, height: h }
  }
}

export function hitBlock(room: Room, p: Body) {
  return hitBlockResult(room, p)?.result
}
