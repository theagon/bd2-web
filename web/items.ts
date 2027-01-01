import { solid } from './movement'
import type { Item, Room } from './world'

export type ItemDefinition = { fly: number; shine: number }
export type ClipFrame = [number, number, string]
export type ItemAnimatorState = {
  frames: ClipFrame[]
  index: number
  age: number
  started: boolean
}

export function createItemAnimator(frames: ClipFrame[]): ItemAnimatorState {
  return { frames, index: 0, age: 0, started: false }
}

export function advanceItemAnimator(animator: ItemAnimatorState) {
  if (!animator.frames.length) return
  if (!animator.started) {
    animator.started = true
    animator.index = 0
    animator.age = 0
    return
  }
  animator.age += 16
  const delay = Math.max(0, animator.frames[animator.index]?.[1] ?? 0)
  if (animator.age < delay) return
  animator.age = 0
  animator.index = (animator.index + 1) % animator.frames.length
}

export function itemAnimatorFrame(animator: ItemAnimatorState) {
  return animator.frames[animator.index]?.[0] ?? 0
}

export function itemAnimatorEvent(animator: ItemAnimatorState) {
  return animator.frames[animator.index]?.[2] ?? ''
}

// v1 packs predate the exported Items.ini metadata.
const LEGACY_ITEMS: Record<string, ItemDefinition> = {
  silvercoin: { fly: 0, shine: 128 },
  goldcoin: { fly: 0, shine: 0 },
  diamondred: { fly: 5, shine: 0 },
  diamondwhite: { fly: 2, shine: 0 },
  diamondgreen: { fly: 5, shine: 0 },
  diamondpurple: { fly: 5, shine: 0 },
  diamondblue: { fly: 5, shine: 0 },
  gemwhite: { fly: 2, shine: 0 },
  gemgreen: { fly: 2, shine: 0 },
  gemblue: { fly: 2, shine: 0 },
  gemred: { fly: 2, shine: 0 },
  gempurple: { fly: 2, shine: 0 },
  bottle1: { fly: 5, shine: 64 },
  bottle2: { fly: 5, shine: 0 },
  chest01: { fly: 0, shine: 0 },
  bag: { fly: 1, shine: 0 },
  bagsurprise: { fly: 1, shine: 0 },
  keymain: { fly: 5, shine: 32 },
  arrowleft: { fly: 0, shine: 0 },
  arrowright: { fly: 0, shine: 0 },
  arrowdown: { fly: 0, shine: 0 },
  arrowup: { fly: 0, shine: 0 },
  arrowjump: { fly: 0, shine: 0 },
  arrowdig: { fly: 0, shine: 0 },
  teleport: { fly: 0, shine: 0 },
}

export function itemDefinition(world: { items?: Record<string, ItemDefinition> } | undefined, name: string) {
  return world?.items?.[name.toLowerCase()] ?? LEGACY_ITEMS[name.toLowerCase()] ?? { fly: 0, shine: 0 }
}

const HIDDEN_GEM_SCORES: Record<string, number> = {
  gemwhite: 25,
  gemred: 10,
  gemgreen: 5,
  gemblue: 15,
  gempurple: 20,
}

export function hiddenGemScore(name: string) {
  return HIDDEN_GEM_SCORES[name.toLowerCase()] ?? 0
}

export function itemSparklePoint(
  world: { clips?: Record<string, { width: number; height: number }>; items?: Record<string, ItemDefinition> },
  item: { name: string; x: number; y: number; slot?: number },
  counter: number,
  random = Math.random,
) {
  const { shine } = itemDefinition(world, item.name)
  const clip = world.clips?.[item.name]
  if (!shine || !clip) return null
  if ((counter + (item.slot ?? 0)) % shine !== 0) return null
  const halfWidth = clip.width >> 1
  const halfHeight = clip.height >> 1
  if (halfWidth <= 0 || halfHeight <= 0) return null
  const left = Math.trunc(item.x) - Math.trunc(clip.width / 2) + Math.trunc(halfWidth / 2)
  const top = Math.trunc(item.y) - Math.trunc(clip.height / 2) + Math.trunc(halfHeight / 2)
  const pick = () => Math.floor(random() * 32768)
  return { x: left + (pick() % halfWidth), y: top + (pick() % halfHeight) }
}

export function triangleWave(counter: number, period: number) {
  if (period === 0) return 0
  const phase = counter % period
  return Math.trunc(counter / period) % 2 === 0 ? period - phase : phase
}

export function itemBob(frame: number, slot: number, fly: number) {
  return fly === 0 ? 0 : Math.trunc(triangleWave(frame, (slot & 15) + fly * 10) / fly)
}

export function inPickupBox(
  item: { x: number; y: number },
  hero: { x: number; y: number },
  height: number,
  halfWidth = 48,
) {
  return (
    item.x > hero.x - halfWidth &&
    item.x < hero.x + halfWidth &&
    item.y > hero.y - height &&
    item.y < hero.y
  )
}

const EPISODE_KEY = 'KeyMain'
const UNTOUCHABLE = new Set(['Teleport'])

// Pickups follow NOT_TOUCH; episode totals also omit ADD_EPISODE_KEY, while
// collecting a key still increments the collected counter (original quirk).
export function countsTowardCollected(name: string) {
  return !UNTOUCHABLE.has(name) && !name.startsWith('Arrow')
}

export function countsTowardItemTotal(name: string) {
  return name !== EPISODE_KEY && countsTowardCollected(name)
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
        if (!item.score) item.score = hiddenGemScore(item.name)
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
  const popups: { x: number; y: number; value: number }[] = []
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
        popups.push({
          x: Math.trunc(item.x),
          y: Math.trunc(item.y),
          value: item.score,
        })
        removed.push(item)
        continue
      }
      item.x = Math.trunc(breakable[1] + (breakable[5] ?? 0) / 2) + 40
      item.y = Math.trunc(breakable[2] + (breakable[6] ?? 0) / 2)
    }

    if (state.expiresAt <= now) removed.push(item)
  }

  return { removed, score, popups }
}
