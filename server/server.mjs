import { createServer } from 'node:http'
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  formatBoard,
  isPlausibleName,
  isPlausibleScore,
  isPlausibleScoreRate,
  maxScoreForEpisode,
  parseSubmission,
} from './leaderboard.mjs'
import { RUN_TOKEN_TTL_MS, createRunToken, verifyRunToken } from './runTokens.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const seedPath = process.env.SCORES_SEED || join(here, 'seed-2008.json')
const dataDir = process.env.SCORES_DATA_DIR || join(here, '..', '.data')
const dataFile = process.env.SCORES_FILE || join(dataDir, 'scores.json')
const host = process.env.HOST || '0.0.0.0'
const port = Number(process.env.PORT || 8081)
const tokenSecret = process.env.SCORES_TOKEN_SECRET || randomBytes(32).toString('hex')
const adminToken = process.env.SCORES_ADMIN_TOKEN || ''
const maxBodyBytes = 4096
const rateLimitMax = Number(process.env.SCORES_RATE_LIMIT || 20)
const nameRateLimitMax = Number(process.env.SCORES_NAME_RATE_LIMIT || 5)
const startRateLimitMax = Number(process.env.SCORES_START_RATE_LIMIT || 60)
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
    if (
      !entry ||
      typeof entry.name !== 'string' ||
      !isPlausibleName(entry.name) ||
      !isPlausibleScore(entry.score) ||
      (episode !== undefined && !isPlausibleScore(entry.score, episode)) ||
      typeof entry.date !== 'string' ||
      Number.isNaN(Date.parse(entry.date)) ||
      (hidden !== undefined && typeof hidden !== 'boolean')
    ) {
      throw new Error(`Invalid score entry in ${dataFile}`)
    }
    return {
      name: entry.name,
      score: entry.score,
      date: entry.date,
      ...(episode !== undefined ? { episode } : {}),
      ...(hidden ? { hidden: true } : {}),
    }
  })
}

const live = await loadLive()
let writeQueue = Promise.resolve()

async function saveLive() {
  await mkdir(dataDir, { recursive: true })
  const tmp = `${dataFile}.${process.pid}.tmp`
  await writeFile(tmp, JSON.stringify({ submissions: live }, null, 2) + '\n')
  await rename(tmp, dataFile)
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

function moderateSubmission(id, hidden) {
  const index = id - 1
  const run = writeQueue.then(async () => {
    const previous = live[index]
    if (!previous) return null
    if (Boolean(previous.hidden) === hidden) return { entry: previous, changed: false }
    const updated = { ...previous }
    if (hidden) updated.hidden = true
    else delete updated.hidden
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
    hidden: Boolean(entry.hidden),
  }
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
        let result
        try {
          result = await moderateSubmission(id, hidden)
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
        const maxScore = maxScoreForEpisode(run.episode)
        if (maxScore === null || run.startScore > maxScore || parsed.score > maxScore) {
          return send(res, 400, { error: 'Score is not plausible for this episode.' })
        }
        if (!isPlausibleScoreRate(parsed.score, run.startScore, Date.now() - run.issued)) {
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
        const entry = {
          name: parsed.name,
          score: parsed.score,
          date: new Date().toISOString(),
          episode: run.episode,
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
