import { expect, test } from '@playwright/test'
import { spawn } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { formatBoard, parseSubmission } from '../server/leaderboard.mjs'

const seed = JSON.parse(readFileSync(new URL('../server/seed-2008.json', import.meta.url), 'utf8'))
const serverPath = fileURLToPath(new URL('../server/server.mjs', import.meta.url))

function freePort() {
  return new Promise<number>((resolve, reject) => {
    const probe = createServer()
    probe.once('error', reject)
    probe.listen(0, '127.0.0.1', () => {
      const address = probe.address()
      const port = typeof address === 'object' && address ? address.port : 0
      probe.close(() => resolve(port))
    })
  })
}

async function startScores(env: Record<string, string> = {}) {
  const port = await freePort()
  let logs = ''
  const child = spawn(process.execPath, [serverPath], {
    env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  child.stdout.on('data', (chunk) => (logs += chunk))
  child.stderr.on('data', (chunk) => (logs += chunk))
  const base = `http://127.0.0.1:${port}`
  await expect
    .poll(
      async () => {
        try {
          return (await fetch(`${base}/api/health`)).status
        } catch {
          return 0
        }
      },
      { timeout: 8000, message: () => logs },
    )
    .toBe(200)
  return {
    base,
    stop: async () => {
      if (child.exitCode !== null) return
      const exited = new Promise<void>((resolve) => child.once('exit', () => resolve()))
      child.kill('SIGTERM')
      const timer = setTimeout(() => {
        if (child.exitCode === null) child.kill('SIGKILL')
      }, 2000)
      await exited
      clearTimeout(timer)
    },
  }
}

function tempDir() {
  return mkdtempSync(join(tmpdir(), 'bd2-scores-'))
}

test('formatBoard merges new submissions into the 100-entry 2008 board', () => {
  const untouched = formatBoard(seed, [])
  expect(untouched.board).toHaveLength(100)
  expect(untouched.board[0]).toEqual({
    rank: 1,
    name: 'stasio kwiatkowski',
    score: 2125512962,
    source: '2008',
    date: '2008-09-19',
  })
  expect(untouched.board[99]).toMatchObject({ rank: 100, name: 'wl', score: 141389, source: '2008' })
  expect(untouched.recent).toEqual([])
  expect(untouched.stats).toEqual({
    boardSize: 100,
    seeded: 100,
    live: 0,
    recent: 0,
    updated: null,
  })

  const live = [
    { name: 'High', score: 500000, date: '2026-12-28T10:00:00.000Z' },
    { name: 'Low', score: 5000, date: '2026-12-28T10:01:00.000Z' },
    { name: 'Tie', score: 141389, date: '2026-12-28T10:02:00.000Z' },
    { name: 'High two', score: 500000, date: '2026-12-28T10:03:00.000Z' },
  ]
  const merged = formatBoard(seed, live)
  expect(merged.board).toHaveLength(100)
  expect(merged.board.find((entry: { name: string }) => entry.name === 'High')).toMatchObject({
    rank: 38,
    score: 500000,
    source: 'live',
    date: '2026-12-28T10:00:00.000Z',
  })
  expect(merged.board.find((entry: { name: string }) => entry.name === 'High two')).toMatchObject({
    rank: 39,
    source: 'live',
  })
  expect(merged.board.some((entry: { name: string }) => entry.name === 'Low')).toBe(false)
  expect(merged.board.some((entry: { name: string }) => entry.name === 'Tie')).toBe(false)
  expect(merged.board.some((entry: { name: string }) => entry.name === 'wl')).toBe(false)
  expect(merged.board[99].score).toBeGreaterThan(141802)
  expect(merged.recent.map((entry: { name: string }) => entry.name)).toEqual([
    'High two',
    'Tie',
    'Low',
    'High',
  ])
  expect(merged.recent.map((entry: { rank: number | null }) => entry.rank)).toEqual([
    39,
    null,
    null,
    38,
  ])
  expect(merged.stats).toEqual({
    boardSize: 100,
    seeded: 100,
    live: 4,
    recent: 4,
    updated: '2026-12-28T10:03:00.000Z',
  })
})

test('parseSubmission trims names and rejects invalid submissions', () => {
  expect(parseSubmission({ name: '  Ada\u0000\nLovelace  ', score: 42 })).toEqual({
    name: 'Ada Lovelace',
    score: 42,
  })
  expect(parseSubmission({ name: 'Ada\u200B\nLovelace', score: 42 })).toEqual({
    name: 'Ada Lovelace',
    score: 42,
  })
  expect(parseSubmission({ name: 'x'.repeat(40), score: 1 })).toEqual({
    name: 'x'.repeat(31),
    score: 1,
  })
  expect(parseSubmission({ name: 'Ada', score: 1000000 })).toEqual({
    name: 'Ada',
    score: 1000000,
  })
  expect(parseSubmission({ name: '   ', score: 1 })).toHaveProperty('error')
  expect(parseSubmission({ name: '...', score: 1 })).toHaveProperty('error')
  expect(parseSubmission({ name: '!!!', score: 1 })).toHaveProperty('error')
  expect(parseSubmission({ name: 'Ada', score: 0 })).toHaveProperty('error')
  expect(parseSubmission({ name: 'Ada', score: 1.5 })).toHaveProperty('error')
  expect(parseSubmission({ name: 'Ada', score: 1000001 })).toHaveProperty('error')
  expect(parseSubmission({ name: 'Ada', score: 2147483648 })).toHaveProperty('error')
  expect(parseSubmission({ name: 'Ada', score: '42' })).toHaveProperty('error')
  expect(parseSubmission(null)).toHaveProperty('error')
  expect(parseSubmission([])).toHaveProperty('error')
})

test('scores API serves the merged board, stores submissions and survives a restart', async () => {
  const dir = tempDir()
  let server = await startScores({ SCORES_DATA_DIR: dir, SCORES_RATE_LIMIT: '100' })
  try {
    const initial = await (await fetch(`${server.base}/api/scores`)).json()
    expect(initial.board).toHaveLength(100)
    expect(initial.board[0]).toMatchObject({ rank: 1, name: 'stasio kwiatkowski', source: '2008' })
    expect(initial.recent).toEqual([])

    const badScore = await fetch(`${server.base}/api/scores`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Ada', score: 0 }),
    })
    expect(badScore.status).toBe(400)
    const badName = await fetch(`${server.base}/api/scores`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: '   ', score: 100 }),
    })
    expect(badName.status).toBe(400)
    const symbolName = await fetch(`${server.base}/api/scores`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: '!!!', score: 100 }),
    })
    expect(symbolName.status).toBe(400)
    const implausibleScore = await fetch(`${server.base}/api/scores`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Ada', score: 1000001 }),
    })
    expect(implausibleScore.status).toBe(400)
    const badJson = await fetch(`${server.base}/api/scores`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{',
    })
    expect(badJson.status).toBe(400)
    const tooLarge = await fetch(`${server.base}/api/scores`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Ada', score: 100, padding: 'x'.repeat(5000) }),
    })
    expect(tooLarge.status).toBe(413)
    const wrongMethod = await fetch(`${server.base}/api/scores`, { method: 'PUT' })
    expect(wrongMethod.status).toBe(405)
    expect(wrongMethod.headers.get('allow')).toBe('GET, POST')

    const high = await fetch(`${server.base}/api/scores`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: '  Grace  ', score: 500000 }),
    })
    expect(high.status).toBe(201)
    const highBody = await high.json()
    expect(highBody).toMatchObject({
      ok: true,
      entry: { name: 'Grace', score: 500000, rank: 38 },
    })
    expect(Number.isNaN(Date.parse(highBody.entry.date))).toBe(false)

    const low = await fetch(`${server.base}/api/scores`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Low score', score: 5000 }),
    })
    expect(low.status).toBe(201)
    expect((await low.json()).entry).toMatchObject({ rank: null })

    const after = await (await fetch(`${server.base}/api/scores`)).json()
    expect(after.board).toHaveLength(100)
    expect(after.board.find((entry: { name: string }) => entry.name === 'Grace')).toMatchObject({
      rank: 38,
      score: 500000,
      source: 'live',
    })
    expect(after.board.some((entry: { name: string }) => entry.name === 'Low score')).toBe(false)
    expect(after.recent.map((entry: { name: string }) => entry.name)).toEqual(['Low score', 'Grace'])
    expect(after.recent.map((entry: { rank: number | null }) => entry.rank)).toEqual([null, 38])
    expect(after.stats).toMatchObject({ live: 2, recent: 2 })

    const stored = JSON.parse(readFileSync(join(dir, 'scores.json'), 'utf8'))
    expect(stored.submissions.map((entry: { name: string }) => entry.name)).toEqual(['Grace', 'Low score'])

    await server.stop()
    server = await startScores({ SCORES_DATA_DIR: dir, SCORES_RATE_LIMIT: '100' })
    const restarted = await (await fetch(`${server.base}/api/scores`)).json()
    expect(restarted.recent.map((entry: { name: string }) => entry.name)).toEqual(['Low score', 'Grace'])
    expect(restarted.board.find((entry: { name: string }) => entry.name === 'Grace')).toMatchObject({
      rank: 38,
      source: 'live',
    })
  } finally {
    await server.stop()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('scores API rate-limits repeated submissions per client address', async () => {
  const dir = tempDir()
  const server = await startScores({ SCORES_DATA_DIR: dir, SCORES_RATE_LIMIT: '2' })
  try {
    const post = (score: number) =>
      fetch(`${server.base}/api/scores`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Spam', score }),
      })
    expect((await post(100)).status).toBe(201)
    expect((await post(101)).status).toBe(201)
    const limited = await post(102)
    expect(limited.status).toBe(429)
    expect(Number(limited.headers.get('retry-after'))).toBeGreaterThan(0)
    const data = await (await fetch(`${server.base}/api/scores`)).json()
    expect(data.recent).toHaveLength(2)
  } finally {
    await server.stop()
    rmSync(dir, { recursive: true, force: true })
  }
})
