export const STATS_ENDPOINT = './api/stats'

export interface GlobalEpisodeStats {
  episode: number
  submissions: number
  totalScore: number
  bestScore: number
  averageScore: number
}

export interface GlobalLifetimeStats {
  players: number
  playMs: number
  dwarfMs: [number, number]
  kills: number
  dwarfKills: [number, number]
  killsByEnemy: Record<string, number>
  dwarfEpisodesCompleted: [number, number]
  bossKills: number
  episodesCompleted: number
  completedEpisodes: Record<string, number>
  deaths: number
  deathsByCause: Record<string, number>
  gameOvers: number
  roomsVisited: number
  itemsCollected: number
  keysCollected: number
  coinsCollected: number
  potionsUsed: number
  blocksBroken: number
  secretGems: number
  shopPurchases: number
  purchasedItems: Record<string, number>
  goldSpent: number
  moneyGambled: number
  moneyWon: number
  bestScore: number
}

export interface GlobalStats {
  players: number
  submissions: number
  totalScore: number
  averageScore: number
  bestScore: number
  firstSubmission: string | null
  lastSubmission: string | null
  episodes: GlobalEpisodeStats[]
  lifetime: GlobalLifetimeStats
}

function isObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function isCount(value: unknown) {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0
}

function isEpisodeStats(value: unknown): value is GlobalEpisodeStats {
  return (
    isObject(value) &&
    isCount(value.episode) &&
    isCount(value.submissions) &&
    isCount(value.totalScore) &&
    isCount(value.bestScore) &&
    isCount(value.averageScore)
  )
}

function isPair(value: unknown): value is [number, number] {
  return Array.isArray(value) && value.length === 2 && isCount(value[0]) && isCount(value[1])
}

function isCompletedEpisodes(value: unknown) {
  return (
    isObject(value) &&
    Object.entries(value).every(([name, count]) => name.length > 0 && isCount(count))
  )
}

function isLifetimeStats(value: unknown): value is GlobalLifetimeStats {
  return (
    isObject(value) &&
    isCount(value.players) &&
    isCount(value.playMs) &&
    isPair(value.dwarfMs) &&
    isCount(value.kills) &&
    isPair(value.dwarfKills) &&
    isCompletedEpisodes(value.killsByEnemy) &&
    isPair(value.dwarfEpisodesCompleted) &&
    isCount(value.bossKills) &&
    isCount(value.episodesCompleted) &&
    isCompletedEpisodes(value.completedEpisodes) &&
    isCount(value.deaths) &&
    isCompletedEpisodes(value.deathsByCause) &&
    isCount(value.gameOvers) &&
    isCount(value.roomsVisited) &&
    isCount(value.itemsCollected) &&
    isCount(value.keysCollected) &&
    isCount(value.coinsCollected) &&
    isCount(value.potionsUsed) &&
    isCount(value.blocksBroken) &&
    isCount(value.secretGems) &&
    isCount(value.shopPurchases) &&
    isCompletedEpisodes(value.purchasedItems) &&
    isCount(value.goldSpent) &&
    isCount(value.moneyGambled) &&
    isCount(value.moneyWon) &&
    isCount(value.bestScore)
  )
}

function isGlobalStats(value: unknown): value is GlobalStats {
  return (
    isObject(value) &&
    isCount(value.players) &&
    isCount(value.submissions) &&
    isCount(value.totalScore) &&
    isCount(value.averageScore) &&
    isCount(value.bestScore) &&
    (value.firstSubmission === null || typeof value.firstSubmission === 'string') &&
    (value.lastSubmission === null || typeof value.lastSubmission === 'string') &&
    Array.isArray(value.episodes) &&
    value.episodes.every(isEpisodeStats) &&
    isLifetimeStats(value.lifetime)
  )
}

export async function fetchGlobalStats(signal?: AbortSignal): Promise<GlobalStats> {
  const controller = new AbortController()
  const abort = () => controller.abort()
  if (signal?.aborted) controller.abort()
  else signal?.addEventListener('abort', abort)
  const timer = setTimeout(abort, 8000)
  try {
    const response = await fetch(STATS_ENDPOINT, {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    })
    if (!response.ok) throw new Error(`Stats request failed with ${response.status}`)
    const data: unknown = await response.json()
    if (!isGlobalStats(data)) throw new Error('Stats response had an unexpected shape')
    return data
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', abort)
  }
}
