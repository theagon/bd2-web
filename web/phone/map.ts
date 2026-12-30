import { WorldCell } from '../maps'
import { byId, type PhoneHost } from './host'

const sides = [WorldCell.WallTop, WorldCell.WallRight, WorldCell.WallBottom, WorldCell.WallLeft]

function path(shape: string, style: string, rotation = 0) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  node.setAttribute('d', shape)
  node.setAttribute('class', style)
  if (rotation) node.setAttribute('transform', 'rotate(' + rotation + ')')
  return node
}

// A room occupies 20 units. Fit the discovered area with space for exits,
// keeping the first room legible without revealing the unexplored map.
export function renderMap(host: PhoneHost) {
  const rooms = host.mapRooms()
  const current = host.hero.room
  const [found, total] = host.keys()
  byId('map-title').textContent = byId('room-name').textContent
  byId('map-room').textContent = 'Room ' + current + '  ·  X ' + (current % 80) + '  ·  Y ' + Math.floor(current / 80)
  byId('map-progress').textContent = 'Keys ' + found + ' / ' + total + '  ·  Score ' + host.inventory.score
  byId('map-key').hidden = !rooms.some((room) => room.key)
  byId('map-portal').hidden = !rooms.some((room) => room.portal)

  const chart = byId('map-rooms')
  if (!rooms.length) {
    chart.replaceChildren()
    return
  }
  const columns = rooms.map((room) => room.column)
  const rows = rooms.map((room) => room.row)
  const bounds = (values: number[]) => {
    const min = Math.min(...values)
    const max = Math.max(...values)
    const size = Math.max(54, (max - min) * 20 + 36)
    return { start: (min + max) * 10 - size / 2, size }
  }
  const x = bounds(columns)
  const y = bounds(rows)
  chart.setAttribute('viewBox', [x.start, y.start, x.size, y.size].join(' '))
  chart.setAttribute('aria-label', 'Room map. You are in room ' + current)
  const tiles = rooms.map((room) => {
    const tile = document.createElementNS('http://www.w3.org/2000/svg', 'g')
    tile.setAttribute('transform', 'translate(' + room.column * 20 + ' ' + room.row * 20 + ')')
    tile.append(path('M-9 -9H9V9H-9Z', room.visited ? 'visited' : 'unvisited'))
    sides.forEach((side, index) => {
      const wall = room.walls & side ? 'M-9 -9H9' : 'M-9 -9H-4M4 -9H9'
      tile.append(path(wall, 'wall', 90 * index))
      if (rooms.length === 1 && !(room.walls & side))
        tile.append(path('M-2.5 -12L0 -15L2.5 -12Z', 'opening', 90 * index))
    })
    if (room.key) tile.append(path('M-8 -8h5v5h-5Z', 'key'))
    if (room.portal) tile.append(path('M3 3h5v5H3Z', 'portal'))
    if (room.column + 80 * room.row === current)
      tile.append(path('M-4 -4L4 4M-4 4L4 -4', 'current'))
    return tile
  })
  chart.replaceChildren(...tiles)
}
