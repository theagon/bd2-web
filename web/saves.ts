import { episodeTitle } from './titles'
import { profileKey } from './profiles'

export const SAVE_SLOTS = 5
export const SAVE_PREFIX = 'bd2.save.'
export const PROGRESS_KEY = 'bd2.completed'
export const CARRY_KEY = 'bd2.carryover'
export const PERMANENT_ITEMS = ['ItemCompass', 'ItemPendant', 'ItemMap'] as const

export interface BeltSlotData {
  name: string
  level: number
  ammo: number
  item: boolean
}

export interface SaveData {
  episode: number
  episodePath: string
  hero: 1 | 2
  levelX: number
  levelY: number
  heroX: number
  heroY: number
  score: number
  lives: number
  hp: number
  defhp: number
  keys: number
  compass: boolean
  pendant: boolean
  map: boolean
  moneyBet: number
  moneyWon: number
  items: number
  secretItems: number
  belt: BeltSlotData[]
  visited: string[]
  keysLeft: string[]
  taken: string[]
  cheated?: boolean
}

export interface CarryData {
  from: number
  to: number
  hero: 1 | 2
  belt: BeltSlotData[]
  owned: string[]
}

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

function storage(): Store | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

function read<T>(key: string, fallback: T): T {
  try {
    const text = storage()?.getItem(key)
    return text ? (JSON.parse(text) as T) : fallback
  } catch {
    return fallback
  }
}

function write(key: string, value: unknown) {
  try {
    const store = storage()
    if (!store) return false
    store.setItem(key, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}

const number = (value: unknown, fallback = 0) =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback

const text = (value: unknown) => (typeof value === 'string' ? value : '')

const strings = (value: unknown) =>
  Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : []

function belt(value: unknown): BeltSlotData[] {
  const entries = Array.isArray(value) ? value : []
  return Array.from({ length: 6 }, (_, index) => {
    const slot =
      entries[index] && typeof entries[index] === 'object'
        ? (entries[index] as Partial<BeltSlotData>)
        : undefined
    return {
      name: text(slot?.name),
      level: Math.trunc(number(slot?.level)),
      ammo: Math.trunc(number(slot?.ammo)),
      item: !!slot?.item,
    }
  })
}

function validSave(value: unknown): value is Partial<SaveData> {
  if (!value || typeof value !== 'object') return false
  const save = value as Partial<SaveData>
  if (!Number.isInteger(save.episode) || save.episode! < 0 || save.episode! >= 26) return false
  if (save.hero !== 1 && save.hero !== 2) return false
  if (typeof save.levelX !== 'number' || !Number.isFinite(save.levelX)) return false
  if (typeof save.levelY !== 'number' || !Number.isFinite(save.levelY)) return false
  return true
}

export function readSave(slot: number, profile?: string): SaveData | null {
  const raw = read<unknown>(profileKey(`${SAVE_PREFIX}${slot}`, profile), null)
  if (!validSave(raw)) return null
  const save = raw as Partial<SaveData>
  return {
    episode: save.episode!,
    episodePath: text(save.episodePath),
    hero: save.hero as 1 | 2,
    levelX: Math.trunc(save.levelX!),
    levelY: Math.trunc(save.levelY!),
    heroX: Math.trunc(number(save.heroX)),
    heroY: Math.trunc(number(save.heroY)),
    score: Math.trunc(number(save.score)),
    lives: Math.trunc(number(save.lives, 1)),
    hp: Math.trunc(number(save.hp, 100)),
    defhp: Math.trunc(number(save.defhp, 100)),
    keys: Math.trunc(number(save.keys)),
    compass: !!save.compass,
    pendant: !!save.pendant,
    map: !!save.map,
    moneyBet: Math.trunc(number(save.moneyBet)),
    moneyWon: Math.trunc(number(save.moneyWon)),
    items: Math.trunc(number(save.items)),
    secretItems: Math.trunc(number(save.secretItems)),
    belt: belt(save.belt),
    visited: strings(save.visited),
    keysLeft: strings(save.keysLeft),
    taken: strings(save.taken),
    ...(save.cheated ? { cheated: true } : {}),
  }
}

export function writeSave(slot: number, data: SaveData, profile?: string) {
  return write(profileKey(`${SAVE_PREFIX}${slot}`, profile), data)
}

export function slotLabel(slot: number, episodes: { name: string; title?: string }[], profile?: string) {
  const save = readSave(slot, profile)
  const episode = save ? episodes[save.episode] : undefined
  return episode ? episodeTitle(episode) : ''
}

export function readCarry(profile?: string): CarryData | null {
  const raw = read<unknown>(profileKey(CARRY_KEY, profile), null)
  if (!raw || typeof raw !== 'object') return null
  const carry = raw as Partial<CarryData>
  if (!Number.isInteger(carry.from) || carry.from! < 0 || carry.from! >= 25) return null
  if (carry.to !== carry.from! + 1) return null
  if (carry.hero !== 1 && carry.hero !== 2) return null
  const owned = new Set(strings(carry.owned))
  return {
    from: carry.from!,
    to: carry.to,
    hero: carry.hero,
    belt: belt(carry.belt),
    owned: PERMANENT_ITEMS.filter((name) => owned.has(name)),
  }
}

export function writeCarry(data: CarryData, profile?: string) {
  write(profileKey(CARRY_KEY, profile), data)
}

export function clearCarry(profile?: string) {
  try {
    storage()?.removeItem(profileKey(CARRY_KEY, profile))
  } catch {}
}

export function takeCarry(episode: number, hero: 1 | 2, profile?: string): CarryData | null {
  const carry = readCarry(profile)
  if (!carry || carry.to !== episode || carry.hero !== hero) return null
  clearCarry(profile)
  return carry
}

export function itemId(room: number, item: { x: number; y: number }) {
  const column = room % 80
  const row = Math.floor(room / 80)
  return `${column}_${row}_${Math.trunc(item.x)}_${Math.trunc(item.y)}`
}

export class Progress {
  private completed: Set<string>
  private profile?: string

  constructor(profile?: string) {
    this.profile = profile
    this.completed = new Set(
      strings(read<unknown>(profileKey(PROGRESS_KEY, profile), [])).map((path) => path.toLowerCase()),
    )
  }

  get hasAny() {
    return this.completed.size > 0
  }

  isCompleted(path: string) {
    return this.completed.has(path.toLowerCase())
  }

  complete(path: string) {
    this.completed.add(path.toLowerCase())
    write(profileKey(PROGRESS_KEY, this.profile), [...this.completed])
  }
}

export function episodeUnlocked(
  episodes: readonly { name: string }[],
  progress: Pick<Progress, 'isCompleted'>,
  choice: number,
) {
  if (choice < 0 || choice >= episodes.length) return false
  return choice === 0 || progress.isCompleted(episodes[choice - 1].name)
}
