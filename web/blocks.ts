import type { Layer, Room } from './world'
import type { Body } from './weapons'

function setCells(room: Room, layer: Layer, cell: string) {
  const [, x, y, , , w = 0, h = 0] = layer
  for (let j = Math.max(0, Math.floor(y / 16)); j < Math.min(35, (y + h) / 16); j++) {
    const a = Math.max(0, Math.floor(x / 16)),
      b = Math.min(50, Math.floor((x + w) / 16))
    const row = room.grid[j]
    if (b > a) room.grid[j] = row.slice(0, a) + cell.repeat(b - a) + row.slice(b)
  }
}

export function reveal(room: Room, feet: { x: number; y: number }) {
  for (const layer of room.layers) {
    const [, x, y, , kind, w = 0, h = 0] = layer
    if (kind !== 'faith' || feet.x < x || feet.x >= x + w || feet.y < y || feet.y >= y + h / 2) continue
    layer[4] = 'revealed'
    setCells(room, layer, '#')
    feet.y = y - 1
    return layer
  }
}

export type BlockHit = { result: 'hit' | 'broken'; x: number; y: number }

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
    if (hits > 1) return { result: 'hit', x, y }
    layer[4] = 'broken'
    setCells(room, layer, '.')
    return { result: 'broken', x, y }
  }
}

export function hitBlock(room: Room, p: Body) {
  return hitBlockResult(room, p)?.result
}
