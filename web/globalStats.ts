export const STATS_ENDPOINT = './api/stats'

export interface GlobalEpisodeStats {
  episode: number
  submissions: number
  totalScore: number
  bestScore: number
  averageScore: number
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
    value.episodes.every(isEpisodeStats)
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
