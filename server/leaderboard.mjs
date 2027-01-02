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
export const MAX_REASON_LENGTH = 200
export const SUSPICIOUS_CEILING_RATIO = 0.9
export const SUSPICIOUS_RATE_RATIO = 0.8
export const SUSPICIOUS_RATE_MIN_GAIN = 20000
export const SUSPICIOUS_START_RATIO = 0.5
export const SUSPICIOUS_START_WINDOW_MS = 5 * 60 * 1000
export const REPEATED_CLIENT_WINDOW_MS = 10 * 60 * 1000
export const REPEATED_CLIENT_LIMIT = 2
export const SUSPICIOUS_FLAGS = [
  'near-episode-ceiling',
  'fast-score-gain',
  'high-start-score',
  'repeated-client',
]
export const SEED_SOURCE = '2008'
export const LIVE_SOURCE = 'live'
export const SEED_DATE = '2008-09-19'
export const STATS_CLIENT_PATTERN = /^[a-f0-9]{32}$/
const LIFETIME_COUNTERS = [
  'playMs',
  'kills',
  'bossKills',
  'episodesCompleted',
  'deaths',
  'gameOvers',
  'roomsVisited',
  'itemsCollected',
  'keysCollected',
  'coinsCollected',
  'potionsUsed',
  'blocksBroken',
  'secretGems',
  'shopPurchases',
  'goldSpent',
  'moneyGambled',
  'moneyWon',
  'bestScore',
]
const OPTIONAL_LIFETIME_COUNTERS = new Set([
  'keysCollected',
  'coinsCollected',
  'potionsUsed',
  'blocksBroken',
  'moneyGambled',
  'moneyWon',
])
const MAX_COMPLETED_EPISODES = 64
const MAX_PURCHASED_ITEMS = 64
const MAX_NAMED_COUNTS = 64
const EPISODE_NAME_PATTERN = /^[\p{L}\p{N}_\- ]{1,64}$/u

function isCount(value) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

function cappedAdd(left, right) {
  return Math.min(Number.MAX_SAFE_INTEGER, left + right)
}

function parseNamedCounts(value, maxNames, fallback) {
  if (value === undefined && fallback !== undefined) return fallback
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const names = Object.keys(value)
  if (names.length > maxNames) return null
  const counts = {}
  for (const name of names) {
    const count = value[name]
    if (!EPISODE_NAME_PATTERN.test(name) || !isCount(count) || count < 1) return null
    counts[name] = count
  }
  return counts
}

export function normalizeStatsSnapshot(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const snapshot = {}
  for (const field of LIFETIME_COUNTERS) {
    if (value[field] === undefined && OPTIONAL_LIFETIME_COUNTERS.has(field)) {
      snapshot[field] = 0
      continue
    }
    if (!isCount(value[field])) return null
    snapshot[field] = value[field]
  }
  for (const field of ['dwarfMs', 'dwarfKills', 'dwarfEpisodesCompleted']) {
    const pair = value[field]
    if (pair === undefined && field === 'dwarfEpisodesCompleted') {
      snapshot[field] = [0, 0]
      continue
    }
    if (!Array.isArray(pair) || pair.length !== 2 || !isCount(pair[0]) || !isCount(pair[1])) {
      return null
    }
    snapshot[field] = [pair[0], pair[1]]
  }
  const completedEpisodes = parseNamedCounts(value.completedEpisodes, MAX_COMPLETED_EPISODES)
  if (!completedEpisodes) return null
  const purchasedItems = parseNamedCounts(value.purchasedItems, MAX_PURCHASED_ITEMS, {})
  if (!purchasedItems) return null
  const killsByEnemy = parseNamedCounts(value.killsByEnemy, MAX_NAMED_COUNTS, {})
  if (!killsByEnemy) return null
  const deathsByCause = parseNamedCounts(value.deathsByCause, MAX_NAMED_COUNTS, {})
  if (!deathsByCause) return null
  snapshot.completedEpisodes = completedEpisodes
  snapshot.purchasedItems = purchasedItems
  snapshot.killsByEnemy = killsByEnemy
  snapshot.deathsByCause = deathsByCause
  return snapshot
}

export function parseStatsSync(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Request body must be a JSON object.' }
  }
  if (typeof body.client !== 'string' || !STATS_CLIENT_PATTERN.test(body.client)) {
    return { error: 'Client id must be 32 lowercase hex characters.' }
  }
  const stats = normalizeStatsSnapshot(body.stats)
  if (!stats) return { error: 'Stats have an invalid shape.' }
  return { client: body.client, stats }
}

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

export function suspiciousFlags({ score, episode, startScore = 0, elapsedMs }) {
  const maxScore = maxScoreForEpisode(episode) ?? MAX_SCORE
  const flags = []
  const elapsedKnown = Number.isFinite(elapsedMs) && elapsedMs >= 0
  if (score >= Math.ceil(maxScore * SUSPICIOUS_CEILING_RATIO)) {
    flags.push('near-episode-ceiling')
  }
  if (
    startScore >= Math.ceil(maxScore * SUSPICIOUS_START_RATIO) ||
    (startScore > 0 &&
      elapsedKnown &&
      elapsedMs <= SUSPICIOUS_START_WINDOW_MS &&
      score >= SUSPICIOUS_RATE_MIN_GAIN &&
      startScore >= score * SUSPICIOUS_START_RATIO)
  ) {
    flags.push('high-start-score')
  }
  if (elapsedKnown) {
    const gained = Math.max(0, score - startScore)
    const allowance =
      SCORE_RATE_GRACE + Math.floor((elapsedMs / 60000) * MAX_SCORE_RATE_PER_MINUTE)
    if (gained >= SUSPICIOUS_RATE_MIN_GAIN && gained >= allowance * SUSPICIOUS_RATE_RATIO) {
      flags.push('fast-score-gain')
    }
  }
  return flags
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
      const rank = rankByOrder.get(seed.length + index)
      return {
        name: entry.name,
        score: entry.score,
        date: entry.date,
        rank,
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

export function formatGlobalStats(live, snapshots = []) {
  const visibleLive = live.filter((entry) => !entry.hidden)
  const players = new Set()
  const byEpisode = new Map()
  let totalScore = 0
  let bestScore = 0
  let firstSubmission = null
  let lastSubmission = null
  let firstTime = Infinity
  let lastTime = -Infinity
  for (const entry of visibleLive) {
    players.add(entry.name.trim().toLowerCase())
    totalScore += entry.score
    bestScore = Math.max(bestScore, entry.score)
    const time = Date.parse(entry.date)
    if (time < firstTime) {
      firstTime = time
      firstSubmission = entry.date
    }
    if (time > lastTime) {
      lastTime = time
      lastSubmission = entry.date
    }
    const episode = entry.episode
    if (!Number.isInteger(episode) || episode < 0) continue
    const current = byEpisode.get(episode) ?? {
      episode,
      submissions: 0,
      totalScore: 0,
      bestScore: 0,
    }
    current.submissions++
    current.totalScore += entry.score
    current.bestScore = Math.max(current.bestScore, entry.score)
    byEpisode.set(episode, current)
  }
  const submissions = visibleLive.length
  const episodes = [...byEpisode.values()]
    .sort((a, b) => a.episode - b.episode)
    .map((entry) => ({
      ...entry,
      averageScore: Math.round(entry.totalScore / entry.submissions),
    }))
  const lifetime = {
    players: snapshots.length,
    playMs: 0,
    dwarfMs: [0, 0],
    kills: 0,
    dwarfKills: [0, 0],
    killsByEnemy: {},
    dwarfEpisodesCompleted: [0, 0],
    bossKills: 0,
    episodesCompleted: 0,
    completedEpisodes: {},
    deaths: 0,
    deathsByCause: {},
    gameOvers: 0,
    roomsVisited: 0,
    itemsCollected: 0,
    keysCollected: 0,
    coinsCollected: 0,
    potionsUsed: 0,
    blocksBroken: 0,
    secretGems: 0,
    shopPurchases: 0,
    purchasedItems: {},
    goldSpent: 0,
    moneyGambled: 0,
    moneyWon: 0,
    bestScore: 0,
  }
  const completedTotals = new Map()
  const purchaseTotals = new Map()
  const enemyKillTotals = new Map()
  const deathCauseTotals = new Map()
  for (const snapshot of snapshots) {
    for (const field of LIFETIME_COUNTERS) {
      if (field === 'bestScore') continue
      const value = isCount(snapshot[field]) ? snapshot[field] : 0
      lifetime[field] = cappedAdd(lifetime[field], value)
    }
    for (const field of ['dwarfMs', 'dwarfKills', 'dwarfEpisodesCompleted']) {
      const pair = Array.isArray(snapshot[field]) ? snapshot[field] : []
      const first = isCount(pair[0]) ? pair[0] : 0
      const second = isCount(pair[1]) ? pair[1] : 0
      lifetime[field][0] = cappedAdd(lifetime[field][0], first)
      lifetime[field][1] = cappedAdd(lifetime[field][1], second)
    }
    const best = isCount(snapshot.bestScore) ? snapshot.bestScore : 0
    lifetime.bestScore = Math.max(lifetime.bestScore, best)
    const completed = snapshot.completedEpisodes
    if (completed && typeof completed === 'object' && !Array.isArray(completed)) {
      for (const [name, count] of Object.entries(completed)) {
        if (!isCount(count) || count <= 0) continue
        completedTotals.set(name, cappedAdd(completedTotals.get(name) ?? 0, count))
      }
    }
    const purchases = snapshot.purchasedItems
    if (purchases && typeof purchases === 'object' && !Array.isArray(purchases)) {
      for (const [name, count] of Object.entries(purchases)) {
        if (!isCount(count) || count <= 0) continue
        purchaseTotals.set(name, cappedAdd(purchaseTotals.get(name) ?? 0, count))
      }
    }
    const enemyKills = snapshot.killsByEnemy
    if (enemyKills && typeof enemyKills === 'object' && !Array.isArray(enemyKills)) {
      for (const [name, count] of Object.entries(enemyKills)) {
        if (!isCount(count) || count <= 0) continue
        enemyKillTotals.set(name, cappedAdd(enemyKillTotals.get(name) ?? 0, count))
      }
    }
    const deathCauses = snapshot.deathsByCause
    if (deathCauses && typeof deathCauses === 'object' && !Array.isArray(deathCauses)) {
      for (const [name, count] of Object.entries(deathCauses)) {
        if (!isCount(count) || count <= 0) continue
        deathCauseTotals.set(name, cappedAdd(deathCauseTotals.get(name) ?? 0, count))
      }
    }
  }
  lifetime.completedEpisodes = Object.fromEntries(
    [...completedTotals].sort(([left], [right]) => left.localeCompare(right)),
  )
  lifetime.purchasedItems = Object.fromEntries(
    [...purchaseTotals].sort(([left], [right]) => left.localeCompare(right)),
  )
  lifetime.killsByEnemy = Object.fromEntries(
    [...enemyKillTotals].sort(([left], [right]) => left.localeCompare(right)),
  )
  lifetime.deathsByCause = Object.fromEntries(
    [...deathCauseTotals].sort(([left], [right]) => left.localeCompare(right)),
  )
  return {
    players: players.size,
    submissions,
    totalScore,
    averageScore: submissions ? Math.round(totalScore / submissions) : 0,
    bestScore,
    firstSubmission,
    lastSubmission,
    episodes,
    lifetime,
  }
}
