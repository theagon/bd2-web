export const SCORES_ENDPOINT = './api/scores'
export const SCORES_START_ENDPOINT = './api/scores/start'

export interface GlobalBoardEntry {
  rank: number
  name: string
  score: number
  source: '2008' | 'live'
  date: string
}

export interface GlobalRecentEntry {
  name: string
  score: number
  date: string
  rank: number | null
}

export interface GlobalScores {
  board: GlobalBoardEntry[]
  recent: GlobalRecentEntry[]
  stats: {
    boardSize: number
    seeded: number
    live: number
    recent: number
    updated: string | null
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function isBoardEntry(value: unknown): value is GlobalBoardEntry {
  return (
    isObject(value) &&
    typeof value.rank === 'number' &&
    typeof value.name === 'string' &&
    typeof value.score === 'number' &&
    (value.source === '2008' || value.source === 'live') &&
    typeof value.date === 'string'
  )
}

function isRecentEntry(value: unknown): value is GlobalRecentEntry {
  return (
    isObject(value) &&
    typeof value.name === 'string' &&
    typeof value.score === 'number' &&
    typeof value.date === 'string' &&
    (value.rank === null || typeof value.rank === 'number')
  )
}

function isScores(value: unknown): value is GlobalScores {
  if (!isObject(value) || !Array.isArray(value.board) || !Array.isArray(value.recent)) return false
  if (!value.board.every(isBoardEntry) || !value.recent.every(isRecentEntry)) return false
  const stats = value.stats
  return (
    isObject(stats) &&
    typeof stats.boardSize === 'number' &&
    typeof stats.seeded === 'number' &&
    typeof stats.live === 'number' &&
    typeof stats.recent === 'number' &&
    (stats.updated === null || typeof stats.updated === 'string')
  )
}

const REQUEST_TIMEOUT_MS = 8000

async function request(url: string, init: RequestInit = {}, signal?: AbortSignal) {
  const controller = new AbortController()
  const abort = () => controller.abort()
  if (signal?.aborted) controller.abort()
  else signal?.addEventListener('abort', abort)
  const timer = setTimeout(abort, REQUEST_TIMEOUT_MS)
  try {
    return await fetch(url, { ...init, signal: controller.signal })
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', abort)
  }
}

export async function fetchGlobalScores(signal?: AbortSignal): Promise<GlobalScores> {
  const response = await request(
    SCORES_ENDPOINT,
    { headers: { Accept: 'application/json' } },
    signal,
  )
  if (!response.ok) throw new Error(`Scores request failed with ${response.status}`)
  const data: unknown = await response.json()
  if (!isScores(data)) throw new Error('Scores response had an unexpected shape')
  return data
}

export async function startGlobalScoreRun(
  episode: number,
  startScore = 0,
): Promise<string | null> {
  try {
    const response = await request(SCORES_START_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ episode, startScore }),
    })
    if (!response.ok) return null
    const data: unknown = await response.json()
    return isObject(data) && typeof data.token === 'string' ? data.token : null
  } catch {
    return null
  }
}

export async function submitGlobalScore(entry: {
  name: string
  score: number
  token: string
}): Promise<boolean> {
  try {
    const response = await request(SCORES_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(entry),
      keepalive: true,
    })
    return response.ok
  } catch {
    return false
  }
}
