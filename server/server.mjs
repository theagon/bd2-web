import { createServer } from 'node:http'
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  MAX_REASON_LENGTH,
  MAX_SCORE,
  REPEATED_CLIENT_LIMIT,
  REPEATED_CLIENT_WINDOW_MS,
  SUSPICIOUS_FLAGS,
  formatBoard,
  formatGlobalStats,
  isPlausibleName,
  isPlausibleScore,
  isPlausibleScoreRate,
  maxScoreForEpisode,
  normalizeStatsSnapshot,
  parseStatsSync,
  parseSubmission,
  STATS_CLIENT_PATTERN,
  suspiciousFlags,
} from './leaderboard.mjs'
import { RUN_TOKEN_TTL_MS, createRunToken, verifyRunToken } from './runTokens.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const seedPath = process.env.SCORES_SEED || join(here, 'seed-2008.json')
const dataDir = process.env.SCORES_DATA_DIR || join(here, '..', '.data')
const dataFile = process.env.SCORES_FILE || join(dataDir, 'scores.json')
const statsFile = process.env.SCORES_STATS_FILE || join(dataDir, 'stats.json')
const host = process.env.HOST || '0.0.0.0'
const port = Number(process.env.PORT || 8081)
const tokenSecret = process.env.SCORES_TOKEN_SECRET || randomBytes(32).toString('hex')
const adminToken = process.env.SCORES_ADMIN_TOKEN || ''
const maxBodyBytes = 4096
const rateLimitMax = Number(process.env.SCORES_RATE_LIMIT || 20)
const nameRateLimitMax = Number(process.env.SCORES_NAME_RATE_LIMIT || 5)
const startRateLimitMax = Number(process.env.SCORES_START_RATE_LIMIT || 60)
const statsRateLimitMax = Number(process.env.SCORES_STATS_RATE_LIMIT || 60)
const rateLimitWindowMs = 10 * 60 * 1000
const duplicateWindowMs = rateLimitWindowMs

const seed = JSON.parse(await readFile(seedPath, 'utf8'))
if (
  !Array.isArray(seed) ||
  !seed.every(
    (entry) =>
      entry &&
      typeof entry.name === 'string' &&
      typeof entry.score === 'number' &&
      Number.isInteger(entry.score),
  )
) {
  throw new Error(`Invalid seed score file: ${seedPath}`)
}

function isIsoDate(value) {
  return typeof value === 'string' && !Number.isNaN(Date.parse(value))
}

function isReasonableReason(value) {
  return typeof value === 'string' && value.length > 0 && value.length <= MAX_REASON_LENGTH
}

function isModerationRecord(value) {
  return (
    !!value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    (value.action === 'hide' || value.action === 'restore') &&
    isIsoDate(value.at) &&
    (value.reason === undefined || isReasonableReason(value.reason))
  )
}

function isFlagsList(value) {
  return (
    Array.isArray(value) &&
    value.length <= SUSPICIOUS_FLAGS.length &&
    new Set(value).size === value.length &&
    value.every((flag) => SUSPICIOUS_FLAGS.includes(flag))
  )
}

async function loadLive() {
  let raw
  try {
    raw = await readFile(dataFile, 'utf8')
  } catch (error) {
    if (error.code === 'ENOENT') return []
    throw error
  }
  const parsed = JSON.parse(raw)
  const list = Array.isArray(parsed) ? parsed : parsed?.submissions
  if (!Array.isArray(list)) throw new Error(`Invalid score data file: ${dataFile}`)
  return list.map((entry) => {
    const episode = entry?.episode
    const hidden = entry?.hidden
    const startScore = entry?.startScore
    const elapsedMs = entry?.elapsedMs
    const client = entry?.client
    const flags = entry?.flags
    const hiddenAt = entry?.hiddenAt
    const hiddenReason = entry?.hiddenReason
    const moderation = entry?.moderation
    const maxScore = maxScoreForEpisode(episode) ?? MAX_SCORE
    if (
      !entry ||
      typeof entry.name !== 'string' ||
      !isPlausibleName(entry.name) ||
      !isPlausibleScore(entry.score) ||
      (episode !== undefined && !isPlausibleScore(entry.score, episode)) ||
      !isIsoDate(entry.date) ||
      (hidden !== undefined && typeof hidden !== 'boolean') ||
      (startScore !== undefined &&
        (!Number.isInteger(startScore) || startScore < 0 || startScore > maxScore)) ||
      (elapsedMs !== undefined && (!Number.isInteger(elapsedMs) || elapsedMs < 0)) ||
      (client !== undefined && (typeof client !== 'string' || !/^[a-f0-9]{16}$/.test(client))) ||
      (flags !== undefined && !isFlagsList(flags)) ||
      (hiddenAt !== undefined && !isIsoDate(hiddenAt)) ||
      (hiddenReason !== undefined && !isReasonableReason(hiddenReason)) ||
      (moderation !== undefined &&
        (!Array.isArray(moderation) || !moderation.every(isModerationRecord)))
    ) {
      throw new Error(`Invalid score entry in ${dataFile}`)
    }
    return {
      name: entry.name,
      score: entry.score,
      date: entry.date,
      ...(episode !== undefined ? { episode } : {}),
      ...(startScore !== undefined ? { startScore } : {}),
      ...(elapsedMs !== undefined ? { elapsedMs } : {}),
      ...(client !== undefined ? { client } : {}),
      ...(flags && flags.length ? { flags: [...flags] } : {}),
      ...(hidden ? { hidden: true } : {}),
      ...(hiddenAt !== undefined ? { hiddenAt } : {}),
      ...(hiddenReason !== undefined ? { hiddenReason } : {}),
      ...(moderation !== undefined
        ? { moderation: moderation.map((record) => ({ ...record })) }
        : {}),
    }
  })
}

async function loadStatsSnapshots() {
  let raw
  try {
    raw = await readFile(statsFile, 'utf8')
  } catch (error) {
    if (error.code === 'ENOENT') return new Map()
    throw error
  }
  const parsed = JSON.parse(raw)
  const clients = parsed?.clients
  if (!clients || typeof clients !== 'object' || Array.isArray(clients)) {
    throw new Error(`Invalid stats data file: ${statsFile}`)
  }
  const snapshots = new Map()
  for (const [client, record] of Object.entries(clients)) {
    const stats = normalizeStatsSnapshot(record?.stats)
    if (
      !STATS_CLIENT_PATTERN.test(client) ||
      !record ||
      typeof record !== 'object' ||
      !isIsoDate(record.updatedAt) ||
      !stats
    ) {
      throw new Error(`Invalid stats entry in ${statsFile}`)
    }
    snapshots.set(client, { updatedAt: record.updatedAt, stats })
  }
  return snapshots
}

const live = await loadLive()
const statsSnapshots = await loadStatsSnapshots()
let writeQueue = Promise.resolve()
let statsWriteQueue = Promise.resolve()

async function saveLive() {
  await mkdir(dataDir, { recursive: true })
  const tmp = `${dataFile}.${process.pid}.tmp`
  await writeFile(tmp, JSON.stringify({ submissions: live }, null, 2) + '\n')
  await rename(tmp, dataFile)
}

async function saveStatsSnapshots() {
  await mkdir(dataDir, { recursive: true })
  const clients = Object.fromEntries(
    [...statsSnapshots].sort(([left], [right]) => left.localeCompare(right)),
  )
  const tmp = `${statsFile}.${process.pid}.tmp`
  await writeFile(tmp, JSON.stringify({ clients }, null, 2) + '\n')
  await rename(tmp, statsFile)
}

function addStatsSnapshot(client, stats) {
  const run = statsWriteQueue.then(async () => {
    const previous = statsSnapshots.get(client)
    const record = { updatedAt: new Date().toISOString(), stats }
    statsSnapshots.set(client, record)
    try {
      await saveStatsSnapshots()
    } catch (error) {
      if (previous) statsSnapshots.set(client, previous)
      else statsSnapshots.delete(client)
      throw error
    }
    return record
  })
  statsWriteQueue = run.then(
    () => {},
    () => {},
  )
  return run
}

function addSubmission(entry) {
  const run = writeQueue.then(async () => {
    live.push(entry)
    try {
      await saveLive()
    } catch (error) {
      live.pop()
      throw error
    }
    return entry
  })
  writeQueue = run.then(
    () => {},
    () => {},
  )
  return run
}

function moderateSubmission(id, hidden, reason = '') {
  const index = id - 1
  const run = writeQueue.then(async () => {
    const previous = live[index]
    if (!previous) return null
    if (Boolean(previous.hidden) === hidden) return { entry: previous, changed: false }
    const at = new Date().toISOString()
    const updated = { ...previous }
    if (hidden) {
      updated.hidden = true
      updated.hiddenAt = at
      if (reason) updated.hiddenReason = reason
      else delete updated.hiddenReason
    } else {
      delete updated.hidden
      delete updated.hiddenAt
      delete updated.hiddenReason
    }
    const record = {
      action: hidden ? 'hide' : 'restore',
      at,
      ...(reason ? { reason } : {}),
    }
    updated.moderation = [...(previous.moderation || []), record].slice(-20)
    live[index] = updated
    try {
      await saveLive()
    } catch (error) {
      live[index] = previous
      throw error
    }
    return { entry: updated, changed: true }
  })
  writeQueue = run.then(
    () => {},
    () => {},
  )
  return run
}

function adminEntry(entry, index) {
  return {
    id: index + 1,
    name: entry.name,
    score: entry.score,
    date: entry.date,
    ...(entry.episode !== undefined ? { episode: entry.episode } : {}),
    ...(entry.startScore !== undefined ? { startScore: entry.startScore } : {}),
    ...(entry.elapsedMs !== undefined ? { elapsedMs: entry.elapsedMs } : {}),
    ...(entry.client !== undefined ? { client: entry.client } : {}),
    ...(entry.flags !== undefined ? { flags: [...entry.flags] } : {}),
    hidden: Boolean(entry.hidden),
    ...(entry.hiddenAt !== undefined ? { hiddenAt: entry.hiddenAt } : {}),
    ...(entry.hiddenReason !== undefined ? { hiddenReason: entry.hiddenReason } : {}),
    ...(entry.moderation !== undefined
      ? { moderation: entry.moderation.map((record) => ({ ...record })) }
      : {}),
  }
}

function parseModerationReason(value) {
  if (value === undefined) return { reason: '' }
  if (typeof value !== 'string') return { error: 'Reason must be a string.' }
  const reason = value
    .replace(/[\p{Cc}\p{Cf}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (reason.length > MAX_REASON_LENGTH) {
    return { error: `Reason cannot exceed ${MAX_REASON_LENGTH} characters.` }
  }
  return { reason }
}

function hashClient(req) {
  return createHmac('sha256', tokenSecret).update(clientIp(req)).digest('hex').slice(0, 16)
}

function isAdminAuthorized(req) {
  const header = req.headers.authorization
  if (typeof header !== 'string' || !header.startsWith('Bearer ')) return false
  const actual = Buffer.from(header.slice('Bearer '.length))
  const expected = Buffer.from(adminToken)
  return actual.length === expected.length && timingSafeEqual(actual, expected)
}

const rateHits = new Map()
const nameHits = new Map()
const startHits = new Map()
const statsHits = new Map()
const usedRuns = new Map()

function rateLimit(hits, key, max) {
  const now = Date.now()
  const active = (hits.get(key) || []).filter((time) => now - time < rateLimitWindowMs)
  if (active.length >= max) {
    hits.set(key, active)
    return Math.max(1, Math.ceil((rateLimitWindowMs - (now - active[0])) / 1000))
  }
  active.push(now)
  hits.set(key, active)
  if (hits.size > 1000) {
    for (const [stored, times] of hits) {
      if (!times.some((time) => now - time < rateLimitWindowMs)) hits.delete(stored)
    }
  }
  return 0
}

function isRunUsed(run, now = Date.now()) {
  const expiry = usedRuns.get(run.nonce)
  return expiry !== undefined && expiry > now
}

function claimRun(run, now = Date.now()) {
  if (isRunUsed(run, now)) return false
  usedRuns.set(run.nonce, run.issued + RUN_TOKEN_TTL_MS)
  if (usedRuns.size > 5000) {
    for (const [nonce, expiry] of usedRuns) {
      if (expiry <= now) usedRuns.delete(nonce)
    }
  }
  return true
}

function isDuplicate(name, score, now = Date.now()) {
  const key = name.toLowerCase()
  for (let index = live.length - 1; index >= 0; index--) {
    const entry = live[index]
    if (now - Date.parse(entry.date) > duplicateWindowMs) break
    if (entry.score === score && entry.name.toLowerCase() === key) return true
  }
  return false
}

function send(res, status, payload, headers = {}) {
  if (res.writableEnded) return
  const body = JSON.stringify(payload)
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...headers,
  })
  res.end(body)
}

async function readJson(req) {
  const contentType = req.headers['content-type'] || ''
  if (!/^application\/json(?:;|$)/i.test(contentType.trim())) {
    const error = new Error('Content-Type must be application/json.')
    error.status = 415
    throw error
  }
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > maxBodyBytes) {
      const error = new Error('Request body too large.')
      error.status = 413
      throw error
    }
    chunks.push(chunk)
  }
  if (!size) {
    const error = new Error('Request body is empty.')
    error.status = 400
    throw error
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    const error = new Error('Request body must be valid JSON.')
    error.status = 400
    throw error
  }
}

async function readOptionalJson(req) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > maxBodyBytes) {
      const error = new Error('Request body too large.')
      error.status = 413
      throw error
    }
    chunks.push(chunk)
  }
  if (!size) return {}
  const contentType = req.headers['content-type'] || ''
  if (!/^application\/json(?:;|$)/i.test(contentType.trim())) {
    const error = new Error('Content-Type must be application/json.')
    error.status = 415
    throw error
  }
  let data
  try {
    data = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    const error = new Error('Request body must be valid JSON.')
    error.status = 400
    throw error
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    const error = new Error('Request body must be a JSON object.')
    error.status = 400
    throw error
  }
  return data
}

function clientIp(req) {
  const forwarded = req.headers['x-real-ip']
  if (typeof forwarded === 'string' && forwarded.trim()) return forwarded.trim()
  return req.socket.remoteAddress || 'unknown'
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', 'http://localhost')
    if (url.pathname === '/admin' || url.pathname.startsWith('/admin/')) {
      if (!adminToken) return send(res, 404, { error: 'Not found.' })
      if (!isAdminAuthorized(req)) {
        return send(res, 401, { error: 'Unauthorized.' }, { 'WWW-Authenticate': 'Bearer' })
      }
      if (url.pathname === '/admin/scores') {
        if (req.method !== 'GET') {
          return send(res, 405, { error: 'Method not allowed.' }, { Allow: 'GET' })
        }
        return send(res, 200, {
          submissions: live.map((entry, index) => adminEntry(entry, index)),
        })
      }
      const match = /^\/admin\/scores\/([1-9]\d*)\/(hide|restore)$/.exec(url.pathname)
      if (match) {
        if (req.method !== 'POST') {
          return send(res, 405, { error: 'Method not allowed.' }, { Allow: 'POST' })
        }
        const id = Number(match[1])
        if (!Number.isSafeInteger(id)) return send(res, 404, { error: 'Live score not found.' })
        const hidden = match[2] === 'hide'
        let reason = ''
        try {
          const body = await readOptionalJson(req)
          const parsedReason = parseModerationReason(body.reason)
          if (parsedReason.error) return send(res, 400, { error: parsedReason.error })
          reason = parsedReason.reason
        } catch (error) {
          return send(
            res,
            error.status || 400,
            { error: error.message },
            error.status === 413 ? { Connection: 'close' } : {},
          )
        }
        let result
        try {
          result = await moderateSubmission(id, hidden, reason)
        } catch (error) {
          console.error('Could not update score', error)
          return send(res, 500, { error: 'Could not update score.' })
        }
        if (!result) return send(res, 404, { error: 'Live score not found.' })
        return send(res, 200, {
          ok: true,
          changed: result.changed,
          entry: adminEntry(result.entry, id - 1),
        })
      }
      return send(res, 404, { error: 'Not found.' })
    }
    if (url.pathname === '/api/health') {
      if (req.method !== 'GET') return send(res, 405, { error: 'Method not allowed.' }, { Allow: 'GET' })
      return send(res, 200, { ok: true })
    }
    if (url.pathname === '/api/scores/start') {
      if (req.method !== 'POST') {
        return send(res, 405, { error: 'Method not allowed.' }, { Allow: 'POST' })
      }
      let body
      try {
        body = await readJson(req)
      } catch (error) {
        return send(
          res,
          error.status || 400,
          { error: error.message },
          error.status === 413 ? { Connection: 'close' } : {},
        )
      }
      const startRetry = rateLimit(startHits, clientIp(req), startRateLimitMax)
      if (startRetry) {
        return send(
          res,
          429,
          { error: 'Too many score run requests. Please try again later.' },
          { 'Retry-After': String(startRetry) },
        )
      }
      const data = body && typeof body === 'object' && !Array.isArray(body) ? body : {}
      const maxScore = maxScoreForEpisode(data.episode)
      if (maxScore === null) return send(res, 400, { error: 'Episode is required.' })
      const startScore = data.startScore === undefined ? 0 : data.startScore
      if (!Number.isInteger(startScore) || startScore < 0 || startScore > maxScore) {
        return send(res, 400, { error: 'Invalid starting score.' })
      }
      return send(res, 200, {
        token: createRunToken(data.episode, tokenSecret, Date.now(), startScore),
        maxScore,
      })
    }
    if (url.pathname === '/api/stats') {
      if (req.method === 'GET') {
        const snapshots = [...statsSnapshots.values()].map((record) => record.stats)
        return send(res, 200, formatGlobalStats(live, snapshots))
      }
      if (req.method === 'POST') {
        let body
        try {
          body = await readJson(req)
        } catch (error) {
          return send(
            res,
            error.status || 400,
            { error: error.message },
            error.status === 413 ? { Connection: 'close' } : {},
          )
        }
        const parsed = parseStatsSync(body)
        if (parsed.error) return send(res, 400, { error: parsed.error })
        const retryAfter = rateLimit(statsHits, clientIp(req), statsRateLimitMax)
        if (retryAfter) {
          return send(
            res,
            429,
            { error: 'Too many stats updates. Please try again later.' },
            { 'Retry-After': String(retryAfter) },
          )
        }
        try {
          await addStatsSnapshot(parsed.client, parsed.stats)
        } catch (error) {
          console.error('Could not save stats', error)
          return send(res, 500, { error: 'Could not save stats.' })
        }
        return send(res, 200, { ok: true })
      }
      return send(res, 405, { error: 'Method not allowed.' }, { Allow: 'GET, POST' })
    }
    if (url.pathname === '/api/scores') {
      if (req.method === 'GET') return send(res, 200, formatBoard(seed, live))
      if (req.method === 'POST') {
        let body
        try {
          body = await readJson(req)
        } catch (error) {
          return send(
            res,
            error.status || 400,
            { error: error.message },
            error.status === 413 ? { Connection: 'close' } : {},
          )
        }
        const parsed = parseSubmission(body)
        if (parsed.error) return send(res, 400, { error: parsed.error })
        const run = verifyRunToken(body.token, tokenSecret)
        if (!run) return send(res, 400, { error: 'Run token is missing, invalid or expired.' })
        const now = Date.now()
        const elapsedMs = now - run.issued
        const maxScore = maxScoreForEpisode(run.episode)
        if (maxScore === null || run.startScore > maxScore || parsed.score > maxScore) {
          return send(res, 400, { error: 'Score is not plausible for this episode.' })
        }
        if (!isPlausibleScoreRate(parsed.score, run.startScore, elapsedMs)) {
          return send(res, 400, { error: 'Score increased too quickly for this run.' })
        }
        const retryAfter = rateLimit(rateHits, clientIp(req), rateLimitMax)
        if (retryAfter) {
          return send(
            res,
            429,
            { error: 'Too many score submissions. Please try again later.' },
            { 'Retry-After': String(retryAfter) },
          )
        }
        const nameRetryAfter = rateLimit(nameHits, parsed.name.toLowerCase(), nameRateLimitMax)
        if (nameRetryAfter) {
          return send(
            res,
            429,
            { error: 'Too many score submissions for this name. Please try again later.' },
            { 'Retry-After': String(nameRetryAfter) },
          )
        }
        if (isRunUsed(run)) {
          return send(res, 409, { error: 'Run token has already been used.' })
        }
        if (isDuplicate(parsed.name, parsed.score)) {
          return send(res, 409, { error: 'Duplicate score submission.' })
        }
        claimRun(run)
        const client = hashClient(req)
        const recentClientSubmissions = live.filter((existing) => {
          const age = now - Date.parse(existing.date)
          return (
            existing.client === client &&
            age >= 0 &&
            age <= REPEATED_CLIENT_WINDOW_MS
          )
        }).length
        const flags = suspiciousFlags({
          score: parsed.score,
          episode: run.episode,
          startScore: run.startScore,
          elapsedMs,
        })
        if (recentClientSubmissions >= REPEATED_CLIENT_LIMIT) flags.push('repeated-client')
        const entry = {
          name: parsed.name,
          score: parsed.score,
          date: new Date(now).toISOString(),
          episode: run.episode,
          startScore: run.startScore,
          elapsedMs,
          client,
          ...(flags.length ? { flags } : {}),
        }
        try {
          await addSubmission(entry)
        } catch (error) {
          console.error('Could not save score', error)
          return send(res, 500, { error: 'Could not save score.' })
        }
        const payload = formatBoard(seed, live)
        return send(res, 201, { ok: true, entry: payload.recent[0] })
      }
      return send(res, 405, { error: 'Method not allowed.' }, { Allow: 'GET, POST' })
    }
    return send(res, 404, { error: 'Not found.' })
  } catch (error) {
    console.error('Unhandled request error', error)
    if (!res.headersSent) send(res, 500, { error: 'Internal server error.' })
    else res.end()
  }
})

server.listen(port, host, () => {
  const address = server.address()
  const actualPort = typeof address === 'object' && address ? address.port : port
  console.log(`Scores API listening on http://${host}:${actualPort}`)
})

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    server.close(() => process.exit(0))
  })
}
