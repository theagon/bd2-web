import { solid } from './movement'
import type { Item, Room } from './world'

const EPISODE_KEY = 'KeyMain'
const UNTOUCHABLE = new Set([EPISODE_KEY, 'Teleport'])

// Episode counters follow the original NOT_TOUCH / ADD_EPISODE_KEY rules.
export function countsTowardItemTotal(name: string) {
  return !UNTOUCHABLE.has(name) && !name.startsWith('Arrow')
}

export function countCollectibleItems(rooms: Record<number, Room>) {
  return Object.values(rooms).reduce(
    (sum, room) => sum + room.items.filter((item) => countsTowardItemTotal(item.name)).length,
    0,
  )
}

export function countHiddenGems(rooms: Record<number, Room>) {
  return Object.values(rooms).reduce(
    (sum, room) => sum + (room.hiddenItems?.length ?? 0),
    0,
  )
}

export const ItemMotion = {
  Resting: 0,
  Targeted: 1,
  Popping: 2,
} as const

export type ItemState = {
  motion: number
  vx: number
  vy: number
  insideSolid: boolean
  targetX: number
  targetY: number
  expiresAt: number
}

function stateFor(states: Map<Item, ItemState>, item: Item) {
  let state = states.get(item)
  if (!state) {
    state = {
      motion: ItemMotion.Resting,
      vx: 0,
      vy: 0,
      insideSolid: false,
      targetX: 0,
      targetY: 0,
      expiresAt: Infinity,
    }
    states.set(item, state)
  }
  return state
}

export function popOut(item: Item, states: Map<Item, ItemState>) {
  const state = stateFor(states, item)
  state.motion = ItemMotion.Popping
  state.vy = -10 - Math.floor(Math.random() * 5)
  state.insideSolid = true
  const push = 1 + Math.floor(Math.random() * 5)
  state.vx = item.x > 400 ? -push : push
}

export const HIDDEN_ITEM_LIFETIME = 30000

export function flyTo(item: Item, x: number, y: number, states: Map<Item, ItemState>) {
  const state = stateFor(states, item)
  state.targetX = Math.trunc(x)
  state.targetY = Math.trunc(y)
  state.motion = ItemMotion.Targeted
}

export function revealHiddenItems(
  room: Room,
  states: Map<Item, ItemState>,
  x: number,
  y: number,
  radius: number,
  now: number,
) {
  const popped: Item[] = []
  if (!room.hiddenItems?.length) return popped
  const remaining: Item[] = []
  for (const item of room.hiddenItems) {
    if (Math.trunc(Math.hypot(item.x - x, item.y - y)) > radius) {
      remaining.push(item)
      continue
    }
    const column = Math.trunc(item.x * 0.0625)
    let row = Math.max(0, Math.trunc(item.y * 0.0625))
    if (column < 0 || column >= 50 || row >= 35) continue
    let buried = true
    for (; row < 35; row++) {
      if (!solid(room.grid[row]?.[column])) {
        buried = false
      } else if (!buried) {
        item.secret = true
        popOut(item, states)
        stateFor(states, item).expiresAt = now + HIDDEN_ITEM_LIFETIME
        room.items.push(item)
        popped.push(item)
        break
      }
    }
  }
  room.hiddenItems = remaining
  return popped
}

export function updateRoomItems(
  room: Room,
  states: Map<Item, ItemState>,
  picked: Set<Item>,
  now: number,
) {
  const breakable = [...room.layers].reverse().find((layer) => layer[4] === 'break')
  const removed: Item[] = []
  let score = 0

  for (const item of room.items) {
    if (picked.has(item)) continue
    const state = stateFor(states, item)

    if (state.motion === ItemMotion.Resting) {
      if (item.x < 0 || item.x >= 800 || item.y < 0 || item.y >= 544) {
        removed.push(item)
        continue
      }
    } else if (state.motion === ItemMotion.Targeted) {
      const dx = state.targetX - item.x
      const dy = state.targetY - item.y
      if (
        Math.abs(state.targetX - Math.trunc(item.x)) < 8 &&
        Math.abs(state.targetY - Math.trunc(item.y)) < 8
      ) {
        item.x = state.targetX
        item.y = state.targetY
        state.motion = ItemMotion.Resting
      } else {
        const distance = Math.hypot(dx, dy)
        if (distance) {
          item.x = Math.fround(item.x + (dx * 8) / distance)
          item.y = Math.fround(item.y + (dy * 8) / distance)
        }
      }
    } else {
      const fall = state.vy
      item.x += state.vx
      item.y += fall
      state.vy = Math.min(0xf, fall + 1)
      if (state.vy >= 0xb) {
        const column = Math.trunc(item.x * 0.0625)
        const row = Math.trunc(item.y * 0.0625)
        if (column >= 0 && column < 50 && row >= 0 && row < 35) {
          if (!solid(room.grid[row]?.[column])) state.insideSolid = false
          else if (!state.insideSolid) {
            state.motion = ItemMotion.Resting
            item.y = row * 16 - 16
          }
        }
      }
    }

    if (item.name.toLowerCase() === 'arrowdig' && state.motion === ItemMotion.Resting) {
      if (!breakable) {
        score += item.score
        removed.push(item)
        continue
      }
      item.x = Math.trunc(breakable[1] + (breakable[5] ?? 0) / 2) + 40
      item.y = Math.trunc(breakable[2] + (breakable[6] ?? 0) / 2)
    }

    if (state.expiresAt <= now) removed.push(item)
  }

  return { removed, score }
}
