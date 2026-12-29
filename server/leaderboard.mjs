export const BOARD_SIZE = 100
export const RECENT_LIMIT = 50
export const EPISODE_MAX_SCORES = [
  153000, 366000, 122000, 346000, 94000, 469000, 298000, 339000, 325000, 236000, 110000,
  419000, 174000, 272000, 261000, 158000, 234000, 278000, 191000, 272000, 267000, 212000,
  509000, 532000, 609000, 690000,
]
export const MAX_SCORE = Math.max(...EPISODE_MAX_SCORES)
export const MAX_SCORE_RATE_PER_MINUTE = 240000
export const SCORE_RATE_GRACE = 1000
export const MAX_NAME_LENGTH = 31
export const SEED_SOURCE = '2008'
export const LIVE_SOURCE = 'live'
export const SEED_DATE = '2008-09-19'

export function normalizeName(value) {
  if (typeof value !== 'string') return null
  const name = value
    .replace(/[\p{Cc}\p{Cf}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_NAME_LENGTH)
  return name || null
}

export function isPlausibleName(name) {
  return /[\p{L}\p{N}]/u.test(name)
}

export function maxScoreForEpisode(episode) {
  return Number.isInteger(episode) && episode >= 0 && episode < EPISODE_MAX_SCORES.length
    ? EPISODE_MAX_SCORES[episode]
    : null
}

export function isPlausibleScore(score, episode) {
  if (!Number.isInteger(score) || score < 1) return false
  if (episode === undefined) return score <= MAX_SCORE
  const limit = maxScoreForEpisode(episode)
  return limit !== null && score <= limit
}

export function isPlausibleScoreRate(score, startScore, elapsedMs) {
  if (!Number.isFinite(elapsedMs) || elapsedMs < 0) return false
  const gained = Math.max(0, score - startScore)
  return gained <= SCORE_RATE_GRACE + Math.floor((elapsedMs / 60000) * MAX_SCORE_RATE_PER_MINUTE)
}

export function parseSubmission(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Request body must be a JSON object.' }
  }
  const name = normalizeName(body.name)
  if (!name) return { error: 'Name is required.' }
  if (!isPlausibleName(name)) {
    return { error: 'Name must contain at least one letter or number.' }
  }
  const score = typeof body.score === 'number' ? body.score : NaN
  if (!Number.isInteger(score) || score < 1) {
    return { error: 'Score must be a positive whole number.' }
  }
  if (score > MAX_SCORE) {
    return { error: `Score cannot exceed ${MAX_SCORE}.` }
  }
  return { name, score }
}

export function formatBoard(seed, live, limit = BOARD_SIZE, recentLimit = RECENT_LIMIT) {
  const visibleLive = live.filter((entry) => !entry.hidden)
  const entries = [
    ...seed.map((entry, index) => ({
      name: entry.name,
      score: entry.score,
      source: SEED_SOURCE,
      date: SEED_DATE,
      order: index,
    })),
    ...visibleLive.map((entry, index) => ({
      name: entry.name,
      score: entry.score,
      source: LIVE_SOURCE,
      date: entry.date,
      order: seed.length + index,
    })),
  ]
  const ranked = [...entries]
    .sort((a, b) => b.score - a.score || a.order - b.order)
    .map((entry, index) => ({ ...entry, rank: index + 1 }))
  const rankByOrder = new Map(ranked.map((entry) => [entry.order, entry.rank]))
  const board = ranked.slice(0, limit).map(({ order, ...entry }) => entry)
  const recent = visibleLive
    .map((entry, index) => {
      const rank = rankByOrder.get(seed.length + index) ?? null
      return {
        name: entry.name,
        score: entry.score,
        date: entry.date,
        rank: rank !== null && rank <= limit ? rank : null,
      }
    })
    .reverse()
    .slice(0, recentLimit)

  return {
    board,
    recent,
    stats: {
      boardSize: limit,
      seeded: seed.length,
      live: visibleLive.length,
      recent: recent.length,
      updated: visibleLive.length ? visibleLive[visibleLive.length - 1].date : null,
    },
  }
}
