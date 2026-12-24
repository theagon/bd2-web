export const SAVE_SLOTS = 5
export const SAVE_PREFIX = 'bd2.save.'
export const PROGRESS_KEY = 'bd2.completed'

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
}

type Store = Pick<Storage, 'getItem' | 'setItem'>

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
    storage()?.setItem(key, JSON.stringify(value))
  } catch {}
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

export function readSave(slot: number): SaveData | null {
  const raw = read<unknown>(`${SAVE_PREFIX}${slot}`, null)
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
  }
}

export function writeSave(slot: number, data: SaveData) {
  write(`${SAVE_PREFIX}${slot}`, data)
}

export function slotLabel(slot: number, episodeNames: string[]) {
  const save = readSave(slot)
  return save ? (episodeNames[save.episode] ?? '') : ''
}

export function itemId(room: number, item: { x: number; y: number }) {
  const column = room % 80
  const row = Math.floor(room / 80)
  return `${column}_${row}_${Math.trunc(item.x)}_${Math.trunc(item.y)}`
}

export class Progress {
  private completed: Set<string>

  constructor() {
    this.completed = new Set(
      strings(read<unknown>(PROGRESS_KEY, [])).map((path) => path.toLowerCase()),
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
    write(PROGRESS_KEY, [...this.completed])
  }
}
