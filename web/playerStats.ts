export const STATS_KEY = 'bd2.stats'

export type DwarfId = 1 | 2

export interface PlayerStatsData {
  playMs: number
  dwarfMs: [number, number]
  kills: number
  dwarfKills: [number, number]
  bossKills: number
  episodesCompleted: number
  completedEpisodes: Record<string, number>
  deaths: number
  gameOvers: number
  roomsVisited: number
  itemsCollected: number
  secretGems: number
  shopPurchases: number
  goldSpent: number
  bestScore: number
}

type Store = Pick<Storage, 'getItem' | 'setItem'>

export const DWARVES = [
  { id: 1, name: 'Fafnir', icon: './game/Dwarf1Icon.png' },
  { id: 2, name: 'Thorvald', icon: './game/Dwarf2Icon.png' },
] as const

function defaultStore(): Store | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

function amount(value: unknown) {
  const number = typeof value === 'number' && Number.isFinite(value) ? value : 0
  return Math.min(Number.MAX_SAFE_INTEGER, Math.max(0, Math.trunc(number)))
}

function pair(value: unknown): [number, number] {
  const list = Array.isArray(value) ? value : []
  return [amount(list[0]), amount(list[1])]
}

function episodeCounts(value: unknown) {
  const counts: Record<string, number> = {}
  if (!value || typeof value !== 'object' || Array.isArray(value)) return counts
  for (const [name, count] of Object.entries(value)) {
    if (name && amount(count) > 0) counts[name] = amount(count)
  }
  return counts
}

function normalize(raw: unknown): PlayerStatsData {
  const value =
    raw && typeof raw === 'object' && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {}
  const completedEpisodes = episodeCounts(value.completedEpisodes)
  return {
    playMs: amount(value.playMs),
    dwarfMs: pair(value.dwarfMs),
    kills: amount(value.kills),
    dwarfKills: pair(value.dwarfKills),
    bossKills: amount(value.bossKills),
    episodesCompleted: amount(value.episodesCompleted),
    completedEpisodes,
    deaths: amount(value.deaths),
    gameOvers: amount(value.gameOvers),
    roomsVisited: amount(value.roomsVisited),
    itemsCollected: amount(value.itemsCollected),
    secretGems: amount(value.secretGems),
    shopPurchases: amount(value.shopPurchases),
    goldSpent: amount(value.goldSpent),
    bestScore: amount(value.bestScore),
  }
}

export function readStats(store: Store | null = defaultStore()): PlayerStatsData {
  try {
    const text = store?.getItem(STATS_KEY)
    return normalize(text ? JSON.parse(text) : null)
  } catch {
    return normalize(null)
  }
}

export function hasRecordedStats(data: PlayerStatsData) {
  return (
    data.playMs > 0 ||
    data.dwarfMs[0] > 0 ||
    data.dwarfMs[1] > 0 ||
    data.kills > 0 ||
    data.dwarfKills[0] > 0 ||
    data.dwarfKills[1] > 0 ||
    data.bossKills > 0 ||
    data.episodesCompleted > 0 ||
    Object.keys(data.completedEpisodes).length > 0 ||
    data.deaths > 0 ||
    data.gameOvers > 0 ||
    data.roomsVisited > 0 ||
    data.itemsCollected > 0 ||
    data.secretGems > 0 ||
    data.shopPurchases > 0 ||
    data.goldSpent > 0 ||
    data.bestScore > 0
  )
}

export class PlayerStats {
  private data: PlayerStatsData
  private unsavedMs = 0
  private dirty = false

  constructor(private store: Store | null = defaultStore()) {
    this.data = readStats(store)
    if (typeof window !== 'undefined') {
      window.addEventListener('pagehide', () => this.flush())
      window.addEventListener('beforeunload', () => this.flush())
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) this.flush()
      })
    }
  }

  snapshot(): PlayerStatsData {
    return {
      ...this.data,
      dwarfMs: [...this.data.dwarfMs] as [number, number],
      dwarfKills: [...this.data.dwarfKills] as [number, number],
      completedEpisodes: { ...this.data.completedEpisodes },
    }
  }

  private index(dwarf: number) {
    return dwarf === 2 ? 1 : 0
  }

  private touch() {
    this.dirty = true
    this.write()
  }

  private write() {
    try {
      this.store?.setItem(STATS_KEY, JSON.stringify(this.data))
      this.dirty = false
      return true
    } catch {
      return false
    }
  }

  flush() {
    if (!this.dirty && this.unsavedMs === 0) return
    this.unsavedMs = 0
    this.write()
  }

  tick(deltaMs: number, dwarf: DwarfId) {
    const delta = Math.min(250, Math.max(0, Number.isFinite(deltaMs) ? deltaMs : 0))
    if (delta <= 0) return
    const index = this.index(dwarf)
    this.data.playMs += delta
    this.data.dwarfMs[index] += delta
    this.unsavedMs += delta
    if (this.unsavedMs >= 1000) {
      this.unsavedMs = 0
      this.write()
    } else {
      this.dirty = true
    }
  }

  kill(dwarf: DwarfId, boss = false) {
    this.data.kills++
    this.data.dwarfKills[this.index(dwarf)]++
    if (boss) this.data.bossKills++
    this.touch()
  }

  completeEpisode(name: string, dwarf: DwarfId, score: number) {
    this.data.episodesCompleted++
    if (name) {
      this.data.completedEpisodes[name] = (this.data.completedEpisodes[name] ?? 0) + 1
    }
    this.data.bestScore = Math.max(this.data.bestScore, amount(score))
    this.touch()
  }

  death(dwarf: DwarfId, score: number, gameOver: boolean) {
    this.data.deaths++
    if (gameOver) this.data.gameOvers++
    this.data.bestScore = Math.max(this.data.bestScore, amount(score))
    this.touch()
  }

  collect(secret: boolean) {
    if (secret) this.data.secretGems++
    else this.data.itemsCollected++
    this.touch()
  }

  purchase(price: number) {
    this.data.shopPurchases++
    this.data.goldSpent += amount(price)
    this.touch()
  }

  visitRoom() {
    this.data.roomsVisited++
    this.touch()
  }
}

export function formatDuration(ms: number) {
  const totalSeconds = Math.floor(amount(ms) / 1000)
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  if (hours > 0) return `${hours}h ${minutes}m ${seconds}s`
  if (minutes > 0) return `${minutes}m ${seconds}s`
  return `${seconds}s`
}

export function formatNumber(value: number) {
  return amount(value).toLocaleString('en-US')
}
