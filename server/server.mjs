import { createServer } from 'node:http'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { formatBoard, isPlausibleName, isPlausibleScore, parseSubmission } from './leaderboard.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const seedPath = process.env.SCORES_SEED || join(here, 'seed-2008.json')
const dataDir = process.env.SCORES_DATA_DIR || join(here, '..', '.data')
const dataFile = process.env.SCORES_FILE || join(dataDir, 'scores.json')
const host = process.env.HOST || '0.0.0.0'
const port = Number(process.env.PORT || 8081)
const maxBodyBytes = 4096
const rateLimitMax = Number(process.env.SCORES_RATE_LIMIT || 20)
const rateLimitWindowMs = 10 * 60 * 1000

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
    if (
      !entry ||
      typeof entry.name !== 'string' ||
      !isPlausibleName(entry.name) ||
      !isPlausibleScore(entry.score) ||
      typeof entry.date !== 'string' ||
      Number.isNaN(Date.parse(entry.date))
    ) {
      throw new Error(`Invalid score entry in ${dataFile}`)
    }
    return { name: entry.name, score: entry.score, date: entry.date }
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

const rateHits = new Map()

function rateLimit(ip) {
  const now = Date.now()
  const active = (rateHits.get(ip) || []).filter((time) => now - time < rateLimitWindowMs)
  if (active.length >= rateLimitMax) {
    rateHits.set(ip, active)
    return Math.max(1, Math.ceil((rateLimitWindowMs - (now - active[0])) / 1000))
  }
  active.push(now)
  rateHits.set(ip, active)
  if (rateHits.size > 1000) {
    for (const [key, times] of rateHits) {
      if (!times.some((time) => now - time < rateLimitWindowMs)) rateHits.delete(key)
    }
  }
  return 0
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
    if (url.pathname === '/api/health') {
      if (req.method !== 'GET') return send(res, 405, { error: 'Method not allowed.' }, { Allow: 'GET' })
      return send(res, 200, { ok: true })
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
        const retryAfter = rateLimit(clientIp(req))
        if (retryAfter) {
          return send(
            res,
            429,
            { error: 'Too many score submissions. Please try again later.' },
            { 'Retry-After': String(retryAfter) },
          )
        }
        const entry = {
          name: parsed.name,
          score: parsed.score,
          date: new Date().toISOString(),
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
