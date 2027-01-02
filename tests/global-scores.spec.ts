import { expect, test } from './fixtures'
import { spawn, spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  MAX_SCORE,
  formatBoard,
  formatGlobalStats,
  isPlausibleScore,
  isPlausibleScoreRate,
  parseStatsSync,
  parseSubmission,
  suspiciousFlags,
} from '../server/leaderboard.mjs'
import { RUN_TOKEN_TTL_MS, createRunToken, verifyRunToken } from '../server/runTokens.mjs'

const seed = JSON.parse(readFileSync(new URL('../server/seed-2008.json', import.meta.url), 'utf8'))
const serverPath = fileURLToPath(new URL('../server/server.mjs', import.meta.url))
const adminPath = fileURLToPath(new URL('../server/admin.mjs', import.meta.url))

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

async function startRun(base: string, episode = 25, startScore = 0) {
  const response = await fetch(`${base}/api/scores/start`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ episode, startScore }),
  })
  expect(response.status).toBe(200)
  return ((await response.json()) as { token: string }).token
}

function postScore(base: string, body: Record<string, unknown>) {
  return fetch(`${base}/api/scores`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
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
  expect(merged.recent.map((entry: { rank: number }) => entry.rank)).toEqual([39, 103, 104, 38])
  expect(merged.stats).toEqual({
    boardSize: 100,
    seeded: 100,
    live: 4,
    recent: 4,
    updated: '2026-12-28T10:03:00.000Z',
  })
})

test('formatBoard hides hidden live scores and restores them unchanged', () => {
  const visibleHigh = {
    name: 'Visible high',
    score: 500000,
    date: '2026-12-28T10:00:00.000Z',
    episode: 25,
  }
  const visibleLow = {
    name: 'Visible low',
    score: 5000,
    date: '2026-12-28T10:01:00.000Z',
    episode: 25,
  }
  const hidden = {
    name: 'Hidden',
    score: 550000,
    date: '2026-12-28T10:02:00.000Z',
    episode: 25,
    hidden: true,
  }
  const visibleOnly = formatBoard(seed, [visibleHigh, visibleLow])
  const moderated = formatBoard(seed, [visibleHigh, visibleLow, hidden])
  expect(moderated.board).toEqual(visibleOnly.board)
  expect(moderated.board.some((entry: { name: string }) => entry.name === 'Hidden')).toBe(false)
  expect(moderated.recent).toEqual(visibleOnly.recent)
  expect(moderated.stats).toEqual({
    boardSize: 100,
    seeded: 100,
    live: 2,
    recent: 2,
    updated: '2026-12-28T10:01:00.000Z',
  })
  expect(moderated.board[0]).toMatchObject({
    rank: 1,
    name: 'stasio kwiatkowski',
    score: 2125512962,
    source: '2008',
  })

  const restored = formatBoard(seed, [
    visibleHigh,
    visibleLow,
    { ...hidden, hidden: undefined },
  ])
  expect(restored.board.find((entry: { name: string }) => entry.name === 'Hidden')).toMatchObject({
    name: 'Hidden',
    score: 550000,
    source: 'live',
  })
  expect(restored.recent.map((entry: { name: string }) => entry.name)).toEqual([
    'Hidden',
    'Visible low',
    'Visible high',
  ])
  expect(restored.stats).toMatchObject({ live: 3, recent: 3, updated: hidden.date })
})

const emptyLifetime = {
  players: 0,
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

function snapshot(overrides: Record<string, unknown> = {}) {
  return {
    playMs: 1000,
    dwarfMs: [600, 400],
    kills: 3,
    dwarfKills: [2, 1],
    killsByEnemy: { Bat: 2, Orc: 1 },
    bossKills: 1,
    episodesCompleted: 1,
    dwarfEpisodesCompleted: [1, 0],
    completedEpisodes: { Forest2: 1 },
    deaths: 1,
    deathsByCause: { Orc: 1 },
    gameOvers: 0,
    roomsVisited: 10,
    itemsCollected: 5,
    keysCollected: 2,
    coinsCollected: 5,
    potionsUsed: 1,
    blocksBroken: 4,
    secretGems: 1,
    shopPurchases: 2,
    purchasedItems: { Ring1: 1 },
    goldSpent: 300,
    moneyGambled: 100,
    moneyWon: 40,
    bestScore: 1200,
    ...overrides,
  }
}

test('formatGlobalStats aggregates visible live submissions by player and episode', () => {
  const stats = formatGlobalStats([
    { name: 'Grace', score: 500000, date: '2026-12-28T10:00:00.000Z', episode: 25 },
    { name: 'grace', score: 10001, date: '2026-12-29T10:00:00.000Z', episode: 0 },
    { name: 'Ada', score: 20000, date: '2026-12-27T10:00:00.000Z', episode: 0 },
    { name: 'Hidden', score: 999999, date: '2026-12-30T10:00:00.000Z', episode: 25, hidden: true },
    { name: 'Legacy', score: 5000, date: '2026-12-26T10:00:00.000Z' },
  ])
  expect(stats).toEqual({
    players: 3,
    submissions: 4,
    totalScore: 535001,
    averageScore: 133750,
    bestScore: 500000,
    firstSubmission: '2026-12-26T10:00:00.000Z',
    lastSubmission: '2026-12-29T10:00:00.000Z',
    episodes: [
      { episode: 0, submissions: 2, totalScore: 30001, averageScore: 15001, bestScore: 20000 },
      { episode: 25, submissions: 1, totalScore: 500000, averageScore: 500000, bestScore: 500000 },
    ],
    lifetime: emptyLifetime,
  })
  expect(formatGlobalStats([])).toEqual({
    players: 0,
    submissions: 0,
    totalScore: 0,
    averageScore: 0,
    bestScore: 0,
    firstSubmission: null,
    lastSubmission: null,
    episodes: [],
    lifetime: emptyLifetime,
  })
})

test('formatGlobalStats sums lifetime snapshots and takes the best score', () => {
  const stats = formatGlobalStats([], [
    snapshot({
      completedEpisodes: { Forest2: 2, Mines: 1 },
      bestScore: 9000,
    }),
    snapshot({
      playMs: 2500,
      dwarfMs: [200, 2300],
      dwarfKills: [0, 4],
      kills: 4,
      roomsVisited: 25,
      completedEpisodes: { Forest2: 1, Mines2: 3 },
      purchasedItems: { Ring1: 1, ItemLife: 2 },
      bestScore: 4500,
    }),
  ])
  expect(stats.lifetime).toEqual({
    players: 2,
    playMs: 3500,
    dwarfMs: [800, 2700],
    kills: 7,
    dwarfKills: [2, 5],
    killsByEnemy: { Bat: 4, Orc: 2 },
    dwarfEpisodesCompleted: [2, 0],
    bossKills: 2,
    episodesCompleted: 2,
    completedEpisodes: { Forest2: 3, Mines: 1, Mines2: 3 },
    deaths: 2,
    deathsByCause: { Orc: 2 },
    gameOvers: 0,
    roomsVisited: 35,
    itemsCollected: 10,
    keysCollected: 4,
    coinsCollected: 10,
    potionsUsed: 2,
    blocksBroken: 8,
    secretGems: 2,
    shopPurchases: 4,
    purchasedItems: { ItemLife: 2, Ring1: 2 },
    goldSpent: 600,
    moneyGambled: 200,
    moneyWon: 80,
    bestScore: 9000,
  })
})

test('parseStatsSync validates clients and lifetime snapshots', () => {
  const client = 'a'.repeat(32)
  expect(parseStatsSync({ client, stats: snapshot() })).toEqual({
    client,
    stats: snapshot(),
  })
  expect(parseStatsSync(null)).toHaveProperty('error')
  expect(parseStatsSync({ client: 'short', stats: snapshot() })).toHaveProperty('error')
  expect(parseStatsSync({ client: 'A'.repeat(32), stats: snapshot() })).toHaveProperty('error')
  expect(parseStatsSync({ client, stats: null })).toHaveProperty('error')
  expect(parseStatsSync({ client, stats: snapshot({ playMs: -1 }) })).toHaveProperty('error')
  expect(parseStatsSync({ client, stats: snapshot({ kills: 1.5 }) })).toHaveProperty('error')
  expect(parseStatsSync({ client, stats: snapshot({ dwarfMs: [1] }) })).toHaveProperty('error')
  expect(
    parseStatsSync({ client, stats: snapshot({ completedEpisodes: { '<img>': 1 } }) }),
  ).toHaveProperty('error')
  expect(
    parseStatsSync({ client, stats: snapshot({ completedEpisodes: { Forest2: 0 } }) }),
  ).toHaveProperty('error')
  expect(
    parseStatsSync({ client, stats: snapshot({ purchasedItems: { '<img>': 1 } }) }),
  ).toHaveProperty('error')
  expect(
    parseStatsSync({ client, stats: snapshot({ purchasedItems: { Ring1: 0 } }) }),
  ).toHaveProperty('error')
  expect(
    parseStatsSync({ client, stats: snapshot({ dwarfEpisodesCompleted: [1] }) }),
  ).toHaveProperty('error')
  expect(
    parseStatsSync({ client, stats: snapshot({ killsByEnemy: { '<img>': 1 } }) }),
  ).toHaveProperty('error')
  expect(
    parseStatsSync({ client, stats: snapshot({ deathsByCause: { Orc: 0 } }) }),
  ).toHaveProperty('error')
  const legacy = snapshot()
  for (const field of [
    'keysCollected',
    'coinsCollected',
    'potionsUsed',
    'blocksBroken',
    'moneyGambled',
    'moneyWon',
    'purchasedItems',
    'dwarfEpisodesCompleted',
    'killsByEnemy',
    'deathsByCause',
  ]) {
    delete (legacy as Record<string, unknown>)[field]
  }
  expect(parseStatsSync({ client, stats: legacy })).toEqual({
    client,
    stats: snapshot({
      keysCollected: 0,
      coinsCollected: 0,
      potionsUsed: 0,
      blocksBroken: 0,
      moneyGambled: 0,
      moneyWon: 0,
      purchasedItems: {},
      dwarfEpisodesCompleted: [0, 0],
      killsByEnemy: {},
      deathsByCause: {},
    }),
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
  expect(parseSubmission({ name: 'Ada', score: MAX_SCORE })).toEqual({
    name: 'Ada',
    score: MAX_SCORE,
  })
  expect(parseSubmission({ name: '   ', score: 1 })).toHaveProperty('error')
  expect(parseSubmission({ name: '...', score: 1 })).toHaveProperty('error')
  expect(parseSubmission({ name: '!!!', score: 1 })).toHaveProperty('error')
  expect(parseSubmission({ name: 'Ada', score: 0 })).toHaveProperty('error')
  expect(parseSubmission({ name: 'Ada', score: 1.5 })).toHaveProperty('error')
  expect(parseSubmission({ name: 'Ada', score: MAX_SCORE + 1 })).toHaveProperty('error')
  expect(parseSubmission({ name: 'Ada', score: 2147483648 })).toHaveProperty('error')
  expect(parseSubmission({ name: 'Ada', score: '42' })).toHaveProperty('error')
  expect(parseSubmission(null)).toHaveProperty('error')
  expect(parseSubmission([])).toHaveProperty('error')
  expect(isPlausibleScore(153000, 0)).toBe(true)
  expect(isPlausibleScore(153001, 0)).toBe(false)
  expect(isPlausibleScore(500000, 25)).toBe(true)
  expect(isPlausibleScore(500000, 0)).toBe(false)
  expect(isPlausibleScoreRate(1000, 0, 0)).toBe(true)
  expect(isPlausibleScoreRate(2000, 0, 0)).toBe(false)
  expect(isPlausibleScoreRate(241000, 0, 60000)).toBe(true)
  expect(isPlausibleScoreRate(241001, 0, 60000)).toBe(false)
  expect(isPlausibleScoreRate(500, 5000, 60000)).toBe(true)
})

test('suspiciousFlags marks accepted scores for review', () => {
  expect(
    suspiciousFlags({ score: 50000, episode: 25, startScore: 0, elapsedMs: 300000 }),
  ).toEqual([])
  expect(
    suspiciousFlags({ score: 690000, episode: 25, startScore: 0, elapsedMs: 300000 }),
  ).toContain('near-episode-ceiling')
  expect(
    suspiciousFlags({ score: 200000, episode: 25, startScore: 0, elapsedMs: 60000 }),
  ).toContain('fast-score-gain')
  expect(
    suspiciousFlags({ score: 5000, episode: 25, startScore: 400000, elapsedMs: 1000 }),
  ).toEqual(['high-start-score'])
  expect(
    suspiciousFlags({ score: 690000, episode: 25, startScore: 689000, elapsedMs: 1000 }),
  ).toEqual(['near-episode-ceiling', 'high-start-score'])
  expect(
    suspiciousFlags({ score: 100000, episode: 25, startScore: 99000, elapsedMs: 1000 }),
  ).toEqual(['high-start-score'])
})

test('run tokens verify, reject tampering and expire', () => {
  const secret = 'test-secret'
  const now = Date.parse('2026-12-28T10:00:00.000Z')
  const token = createRunToken(25, secret, now, 5000)
  expect(verifyRunToken(token, secret, now + 1000)).toMatchObject({
    episode: 25,
    startScore: 5000,
  })
  expect(verifyRunToken(`${token}x`, secret, now)).toBeNull()
  expect(verifyRunToken(token, 'other-secret', now)).toBeNull()
  expect(verifyRunToken(token, secret, now + RUN_TOKEN_TTL_MS + 1)).toBeNull()
})

test('scores API serves the merged board, stores submissions and survives a restart', async () => {
  const dir = tempDir()
  let server = await startScores({ SCORES_DATA_DIR: dir, SCORES_RATE_LIMIT: '100' })
  try {
    const initial = await (await fetch(`${server.base}/api/scores`)).json()
    expect(initial.board).toHaveLength(100)
    expect(initial.board[0]).toMatchObject({ rank: 1, name: 'stasio kwiatkowski', source: '2008' })
    expect(initial.recent).toEqual([])
    const adminDisabled = await fetch(`${server.base}/admin/scores`)
    expect(adminDisabled.status).toBe(404)

    const startWrongMethod = await fetch(`${server.base}/api/scores/start`, { method: 'GET' })
    expect(startWrongMethod.status).toBe(405)
    expect(startWrongMethod.headers.get('allow')).toBe('POST')
    const startBadEpisode = await fetch(`${server.base}/api/scores/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ episode: 26 }),
    })
    expect(startBadEpisode.status).toBe(400)
    const startEmpty = await fetch(`${server.base}/api/scores/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    })
    expect(startEmpty.status).toBe(400)
    const startBadScore = await fetch(`${server.base}/api/scores/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ episode: 25, startScore: 690001 }),
    })
    expect(startBadScore.status).toBe(400)

    const badScore = await postScore(server.base, { name: 'Ada', score: 0 })
    expect(badScore.status).toBe(400)
    const badName = await postScore(server.base, { name: '   ', score: 100 })
    expect(badName.status).toBe(400)
    const symbolName = await postScore(server.base, { name: '!!!', score: 100 })
    expect(symbolName.status).toBe(400)
    const implausibleScore = await postScore(server.base, { name: 'Ada', score: MAX_SCORE + 1 })
    expect(implausibleScore.status).toBe(400)
    const missingToken = await postScore(server.base, { name: 'Ada', score: 100 })
    expect(missingToken.status).toBe(400)
    const earlyToken = await startRun(server.base, 0)
    const tooHighForEpisode = await postScore(server.base, {
      name: 'Ada',
      score: 153001,
      token: earlyToken,
    })
    expect(tooHighForEpisode.status).toBe(400)
    const fastToken = await startRun(server.base, 25)
    const tooFast = await postScore(server.base, {
      name: 'Ada',
      score: 10000,
      token: fastToken,
    })
    expect(tooFast.status).toBe(400)
    const badJson = await fetch(`${server.base}/api/scores`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{',
    })
    expect(badJson.status).toBe(400)
    const wrongType = await fetch(`${server.base}/api/scores`, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify({ name: 'Ada', score: 100 }),
    })
    expect(wrongType.status).toBe(415)
    const tooLarge = await fetch(`${server.base}/api/scores`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Ada', score: 100, padding: 'x'.repeat(5000) }),
    })
    expect(tooLarge.status).toBe(413)
    const wrongMethod = await fetch(`${server.base}/api/scores`, { method: 'PUT' })
    expect(wrongMethod.status).toBe(405)
    expect(wrongMethod.headers.get('allow')).toBe('GET, POST')

    const graceToken = await startRun(server.base, 25, 500000)
    const high = await postScore(server.base, {
      name: '  Grace  ',
      score: 500000,
      token: graceToken,
    })
    expect(high.status).toBe(201)
    const highBody = await high.json()
    expect(highBody).toMatchObject({
      ok: true,
      entry: { name: 'Grace', score: 500000, rank: 38 },
    })
    expect(Number.isNaN(Date.parse(highBody.entry.date))).toBe(false)

    const replayed = await postScore(server.base, {
      name: 'Grace',
      score: 500000,
      token: graceToken,
    })
    expect(replayed.status).toBe(409)
    const freshTokenSameEntry = await startRun(server.base, 25, 500000)
    const duplicate = await postScore(server.base, {
      name: 'grace',
      score: 500000,
      token: freshTokenSameEntry,
    })
    expect(duplicate.status).toBe(409)

    const low = await postScore(server.base, {
      name: 'Low score',
      score: 5000,
      token: await startRun(server.base, 25, 5000),
    })
    expect(low.status).toBe(201)
    expect((await low.json()).entry).toMatchObject({ rank: 102 })

    const after = await (await fetch(`${server.base}/api/scores`)).json()
    expect(after.board).toHaveLength(100)
    expect(after.board.find((entry: { name: string }) => entry.name === 'Grace')).toMatchObject({
      rank: 38,
      score: 500000,
      source: 'live',
    })
    expect(after.board.some((entry: { name: string }) => entry.name === 'Low score')).toBe(false)
    expect(after.recent.map((entry: { name: string }) => entry.name)).toEqual(['Low score', 'Grace'])
    expect(after.recent.map((entry: { rank: number }) => entry.rank)).toEqual([102, 38])
    expect(after.stats).toMatchObject({ live: 2, recent: 2 })

    const stored = JSON.parse(readFileSync(join(dir, 'scores.json'), 'utf8'))
    expect(stored.submissions.map((entry: { name: string }) => entry.name)).toEqual(['Grace', 'Low score'])
    expect(stored.submissions.map((entry: { episode: number }) => entry.episode)).toEqual([25, 25])
    expect(stored.submissions[0]).toMatchObject({
      startScore: 500000,
      flags: ['high-start-score'],
    })
    expect(stored.submissions[0].elapsedMs).toBeGreaterThanOrEqual(0)
    expect(stored.submissions[0].client).toMatch(/^[a-f0-9]{16}$/)
    expect(stored.submissions[1].flags).toBeUndefined()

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

test('stats API aggregates visible live scores and synced lifetime stats', async () => {
  const dir = tempDir()
  let server = await startScores({
    SCORES_DATA_DIR: dir,
    SCORES_RATE_LIMIT: '100',
    SCORES_STATS_RATE_LIMIT: '100',
  })
  const postStats = (base: string, body: unknown) =>
    fetch(`${base}/api/stats`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
  try {
    const empty = await (await fetch(`${server.base}/api/stats`)).json()
    expect(empty).toEqual({
      players: 0,
      submissions: 0,
      totalScore: 0,
      averageScore: 0,
      bestScore: 0,
      firstSubmission: null,
      lastSubmission: null,
      episodes: [],
      lifetime: emptyLifetime,
    })
    const wrongMethod = await fetch(`${server.base}/api/stats`, { method: 'PUT' })
    expect(wrongMethod.status).toBe(405)
    expect(wrongMethod.headers.get('allow')).toBe('GET, POST')

    const wrongType = await fetch(`${server.base}/api/stats`, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify({ client: 'a'.repeat(32), stats: snapshot() }),
    })
    expect(wrongType.status).toBe(415)
    expect((await postStats(server.base, { client: 'bad', stats: snapshot() })).status).toBe(400)
    expect(
      (await postStats(server.base, { client: 'a'.repeat(32), stats: snapshot({ kills: -1 }) })).status,
    ).toBe(400)

    for (const [name, score, episode] of [
      ['Grace', 10000, 0],
      ['Ada', 20000, 25],
      ['Grace', 15000, 25],
    ] as const) {
      const response = await postScore(server.base, {
        name,
        score,
        token: await startRun(server.base, episode, score),
      })
      expect(response.status).toBe(201)
    }

    const firstClient = 'a'.repeat(32)
    const secondClient = 'b'.repeat(32)
    expect(
      (
        await postStats(server.base, {
          client: firstClient,
          stats: snapshot({ completedEpisodes: { Forest2: 2, Mines: 1 }, bestScore: 9000 }),
        })
      ).status,
    ).toBe(200)
    expect(
      (
        await postStats(server.base, {
          client: firstClient,
          stats: snapshot({ playMs: 1500, kills: 4, completedEpisodes: { Forest2: 1 }, bestScore: 4000 }),
        })
      ).status,
    ).toBe(200)
    expect(
      (
        await postStats(server.base, {
          client: secondClient,
          stats: snapshot({
            playMs: 2500,
            dwarfMs: [200, 2300],
            kills: 4,
            dwarfKills: [0, 4],
            roomsVisited: 25,
            completedEpisodes: { Forest2: 1, Mines2: 3 },
            purchasedItems: { Ring1: 1, ItemLife: 2 },
            bestScore: 12000,
          }),
        })
      ).status,
    ).toBe(200)

    const stats = await (await fetch(`${server.base}/api/stats`)).json()
    expect(stats).toMatchObject({
      players: 2,
      submissions: 3,
      totalScore: 45000,
      averageScore: 15000,
      bestScore: 20000,
      episodes: [
        { episode: 0, submissions: 1, totalScore: 10000, averageScore: 10000, bestScore: 10000 },
        { episode: 25, submissions: 2, totalScore: 35000, averageScore: 17500, bestScore: 20000 },
      ],
      lifetime: {
        players: 2,
        playMs: 4000,
        dwarfMs: [800, 2700],
        kills: 8,
        dwarfKills: [2, 5],
        killsByEnemy: { Bat: 4, Orc: 2 },
        dwarfEpisodesCompleted: [2, 0],
        bossKills: 2,
        episodesCompleted: 2,
        completedEpisodes: { Forest2: 2, Mines2: 3 },
        deaths: 2,
        deathsByCause: { Orc: 2 },
        gameOvers: 0,
        roomsVisited: 35,
        itemsCollected: 10,
        keysCollected: 4,
        coinsCollected: 10,
        potionsUsed: 2,
        blocksBroken: 8,
        secretGems: 2,
        shopPurchases: 4,
        purchasedItems: { ItemLife: 2, Ring1: 2 },
        goldSpent: 600,
        moneyGambled: 200,
        moneyWon: 80,
        bestScore: 12000,
      },
    })
    expect(Number.isNaN(Date.parse(stats.firstSubmission))).toBe(false)
    expect(Number.isNaN(Date.parse(stats.lastSubmission))).toBe(false)
    expect(Date.parse(stats.lastSubmission)).toBeGreaterThanOrEqual(Date.parse(stats.firstSubmission))

    const stored = JSON.parse(readFileSync(join(dir, 'stats.json'), 'utf8'))
    expect(Object.keys(stored.clients).sort()).toEqual([firstClient, secondClient])
    expect(stored.clients[firstClient].stats.kills).toBe(4)

    await server.stop()
    server = await startScores({ SCORES_DATA_DIR: dir, SCORES_RATE_LIMIT: '100' })
    const restarted = await (await fetch(`${server.base}/api/stats`)).json()
    expect(restarted.lifetime).toMatchObject({
      players: 2,
      playMs: 4000,
      roomsVisited: 35,
      bestScore: 12000,
      completedEpisodes: { Forest2: 2, Mines2: 3 },
    })
  } finally {
    await server.stop()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('admin command hides and restores live scores without changing the 2008 board', async () => {
  const dir = tempDir()
  const adminToken = 'test-admin-token'
  const serverEnv = {
    SCORES_DATA_DIR: dir,
    SCORES_RATE_LIMIT: '100',
    SCORES_ADMIN_TOKEN: adminToken,
  }
  let server = await startScores(serverEnv)
  const admin = (...args: string[]) =>
    spawnSync(process.execPath, [adminPath, ...args], {
      env: {
        ...process.env,
        SCORES_ADMIN_URL: server.base,
        SCORES_ADMIN_TOKEN: adminToken,
      },
      encoding: 'utf8',
    })
  try {
    const unauthenticated = await fetch(`${server.base}/admin/scores`)
    expect(unauthenticated.status).toBe(401)
    const wrongToken = await fetch(`${server.base}/admin/scores`, {
      headers: { Authorization: 'Bearer wrong-token' },
    })
    expect(wrongToken.status).toBe(401)

    const posts = [
      ['Grace', 500000],
      ['Bad entry', 400000],
      ['Low score', 5000],
    ] as const
    for (const [name, score] of posts) {
      const response = await postScore(server.base, {
        name,
        score,
        token: await startRun(server.base, 25, score),
      })
      expect(response.status).toBe(201)
    }

    const before = await (await fetch(`${server.base}/api/scores`)).json()
    expect(before.board.some((entry: { name: string }) => entry.name === 'Bad entry')).toBe(true)
    expect(before.recent.map((entry: { name: string }) => entry.name)).toEqual([
      'Low score',
      'Bad entry',
      'Grace',
    ])

    const listed = admin('list')
    expect(listed.status).toBe(0)
    expect(listed.stdout).toMatch(
      /1\s+visible\s+25\s+500000\s+500000\s+\S+\s+high-start-score\s+\S+\s+-\s+Grace/,
    )
    expect(listed.stdout).toMatch(
      /2\s+visible\s+25\s+400000\s+400000\s+\S+\s+high-start-score\s+\S+\s+-\s+Bad entry/,
    )
    expect(listed.stdout).toMatch(
      /3\s+visible\s+25\s+5000\s+5000\s+\S+\s+repeated-client\s+\S+\s+-\s+Low score/,
    )
    const listedJson = admin('list', '--json')
    expect(listedJson.status).toBe(0)
    const listedEntries = JSON.parse(listedJson.stdout)
    expect(listedEntries[0]).toMatchObject({
      startScore: 500000,
      flags: ['high-start-score'],
    })
    expect(listedEntries[0].elapsedMs).toBeGreaterThanOrEqual(0)
    expect(listedEntries[0].client).toMatch(/^[a-f0-9]{16}$/)
    expect(listedEntries[2].flags).toEqual(['repeated-client'])
    const flagged = admin('list', '--flagged', '--json')
    expect(flagged.status).toBe(0)
    expect(JSON.parse(flagged.stdout)).toHaveLength(3)

    const hidden = admin('hide', '2', 'automated', 'cheat')
    expect(hidden.status).toBe(0)
    expect(hidden.stdout).toBe('Hidden live score #2 Bad entry (400000).\n')
    const hiddenAgain = admin('hide', '2', 'ignored')
    expect(hiddenAgain.status).toBe(0)
    expect(hiddenAgain.stdout).toBe('Live score #2 Bad entry (400000) is already hidden.\n')
    const hiddenDuplicate = await postScore(server.base, {
      name: 'Bad entry',
      score: 400000,
      token: await startRun(server.base, 25, 400000),
    })
    expect(hiddenDuplicate.status).toBe(409)

    const afterHide = await (await fetch(`${server.base}/api/scores`)).json()
    expect(afterHide.board).toHaveLength(100)
    expect(afterHide.board[0]).toMatchObject({
      rank: 1,
      name: 'stasio kwiatkowski',
      score: 2125512962,
      source: '2008',
    })
    expect(afterHide.board.some((entry: { name: string }) => entry.name === 'Bad entry')).toBe(
      false,
    )
    expect(afterHide.recent.map((entry: { name: string }) => entry.name)).toEqual([
      'Low score',
      'Grace',
    ])
    expect(afterHide.stats).toMatchObject({
      boardSize: 100,
      seeded: 100,
      live: 2,
      recent: 2,
    })
    expect(afterHide.board.some((entry: { source: string }) => entry.source === '2008')).toBe(true)

    const stored = JSON.parse(readFileSync(join(dir, 'scores.json'), 'utf8'))
    expect(stored.submissions.map((entry: { name: string }) => entry.name)).toEqual([
      'Grace',
      'Bad entry',
      'Low score',
    ])
    expect(stored.submissions[1]).toMatchObject({
      name: 'Bad entry',
      score: 400000,
      episode: 25,
      startScore: 400000,
      flags: ['high-start-score'],
      hidden: true,
      hiddenReason: 'automated cheat',
    })
    expect(Number.isNaN(Date.parse(stored.submissions[1].hiddenAt))).toBe(false)
    expect(stored.submissions[1].moderation).toHaveLength(1)
    expect(stored.submissions[1].moderation[0]).toMatchObject({
      action: 'hide',
      reason: 'automated cheat',
    })
    expect(stored.submissions[0].hidden).toBeUndefined()
    const hiddenList = admin('list', '--hidden', '--json')
    expect(hiddenList.status).toBe(0)
    const hiddenEntries = JSON.parse(hiddenList.stdout)
    expect(hiddenEntries).toHaveLength(1)
    expect(hiddenEntries[0]).toMatchObject({
      id: 2,
      name: 'Bad entry',
      hidden: true,
      hiddenReason: 'automated cheat',
    })
    const hiddenText = admin('list')
    expect(hiddenText.status).toBe(0)
    expect(hiddenText.stdout).toMatch(
      /2\s+hidden\s+25\s+400000\s+400000\s+\S+\s+high-start-score\s+\S+\s+automated cheat\s+Bad entry/,
    )

    await server.stop()
    server = await startScores(serverEnv)
    const restarted = await (await fetch(`${server.base}/api/scores`)).json()
    expect(restarted.board.some((entry: { name: string }) => entry.name === 'Bad entry')).toBe(
      false,
    )
    expect(restarted.recent.map((entry: { name: string }) => entry.name)).toEqual([
      'Low score',
      'Grace',
    ])

    const restored = admin('restore', '2', 'appeal', 'upheld')
    expect(restored.status).toBe(0)
    expect(restored.stdout).toBe('Restored live score #2 Bad entry (400000).\n')
    const restoredAgain = admin('restore', '2')
    expect(restoredAgain.status).toBe(0)
    expect(restoredAgain.stdout).toBe('Live score #2 Bad entry (400000) is already visible.\n')

    const afterRestore = await (await fetch(`${server.base}/api/scores`)).json()
    expect(
      afterRestore.board.find((entry: { name: string }) => entry.name === 'Bad entry'),
    ).toMatchObject({
      name: 'Bad entry',
      score: 400000,
      source: 'live',
    })
    expect(afterRestore.recent.map((entry: { name: string }) => entry.name)).toEqual([
      'Low score',
      'Bad entry',
      'Grace',
    ])
    expect(afterRestore.stats).toMatchObject({ live: 3, recent: 3 })
    const restoredStored = JSON.parse(readFileSync(join(dir, 'scores.json'), 'utf8'))
    expect(restoredStored.submissions[1].hidden).toBeUndefined()
    expect(restoredStored.submissions[1].hiddenAt).toBeUndefined()
    expect(restoredStored.submissions[1].hiddenReason).toBeUndefined()
    expect(restoredStored.submissions[1].flags).toEqual(['high-start-score'])
    expect(restoredStored.submissions[1].moderation).toHaveLength(2)
    expect(restoredStored.submissions[1].moderation[1]).toMatchObject({
      action: 'restore',
      reason: 'appeal upheld',
    })

    const missing = admin('hide', '99')
    expect(missing.status).toBe(1)
    expect(missing.stderr).toContain('Live score not found.')
    const invalidId = admin('hide', '0')
    expect(invalidId.status).toBe(1)
    expect(invalidId.stderr).toContain('positive whole number')
    const longReason = admin('hide', '1', 'x'.repeat(201))
    expect(longReason.status).toBe(1)
    expect(longReason.stderr).toContain('Reason cannot exceed 200 characters.')
    const longServerReason = await fetch(`${server.base}/admin/scores/1/hide`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ reason: 'x'.repeat(201) }),
    })
    expect(longServerReason.status).toBe(400)
  } finally {
    await server.stop()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('scores API stores review metadata and admin list shows flagged submissions', async () => {
  const dir = tempDir()
  const adminToken = 'test-admin-token'
  const server = await startScores({
    SCORES_DATA_DIR: dir,
    SCORES_RATE_LIMIT: '100',
    SCORES_ADMIN_TOKEN: adminToken,
  })
  const admin = (...args: string[]) =>
    spawnSync(process.execPath, [adminPath, ...args], {
      env: {
        ...process.env,
        SCORES_ADMIN_URL: server.base,
        SCORES_ADMIN_TOKEN: adminToken,
      },
      encoding: 'utf8',
    })
  try {
    const maxed = await postScore(server.base, {
      name: 'Maxed',
      score: 690000,
      token: await startRun(server.base, 25, 689000),
    })
    expect(maxed.status).toBe(201)
    const calm = await postScore(server.base, {
      name: 'Calm',
      score: 1000,
      token: await startRun(server.base, 25, 0),
    })
    expect(calm.status).toBe(201)

    const stored = JSON.parse(readFileSync(join(dir, 'scores.json'), 'utf8'))
    expect(stored.submissions[0]).toMatchObject({
      startScore: 689000,
      flags: ['near-episode-ceiling', 'high-start-score'],
    })
    expect(stored.submissions[1].flags).toBeUndefined()

    const flagged = admin('list', '--flagged', '--json')
    expect(flagged.status).toBe(0)
    const flaggedEntries = JSON.parse(flagged.stdout)
    expect(flaggedEntries).toHaveLength(1)
    expect(flaggedEntries[0]).toMatchObject({
      id: 1,
      name: 'Maxed',
      flags: ['near-episode-ceiling', 'high-start-score'],
    })
    const hidden = admin('list', '--hidden', '--json')
    expect(hidden.status).toBe(0)
    expect(JSON.parse(hidden.stdout)).toEqual([])
    const text = admin('list')
    expect(text.status).toBe(0)
    expect(text.stdout).toContain('Flags')
    expect(text.stdout).toMatch(/1\s+visible\s+25\s+690000\s+689000\s+\S+\s+near-episode-ceiling,high-start-score\s+\S+\s+-\s+Maxed/)
  } finally {
    await server.stop()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('scores API rejects expired run tokens', async () => {
  const dir = tempDir()
  const secret = 'expired-token-secret'
  const server = await startScores({
    SCORES_DATA_DIR: dir,
    SCORES_TOKEN_SECRET: secret,
  })
  try {
    const token = createRunToken(25, secret, Date.now() - RUN_TOKEN_TTL_MS - 1000)
    const expired = await postScore(server.base, { name: 'Ada', score: 1000, token })
    expect(expired.status).toBe(400)
    const data = await (await fetch(`${server.base}/api/scores`)).json()
    expect(data.recent).toEqual([])
  } finally {
    await server.stop()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('scores API rate-limits repeated submissions per client address', async () => {
  const dir = tempDir()
  const server = await startScores({ SCORES_DATA_DIR: dir, SCORES_RATE_LIMIT: '2' })
  try {
    const post = async (score: number) =>
      postScore(server.base, {
        name: 'Spam',
        score,
        token: await startRun(server.base),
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

test('scores API rate-limits repeated submissions per client name', async () => {
  const dir = tempDir()
  const server = await startScores({
    SCORES_DATA_DIR: dir,
    SCORES_RATE_LIMIT: '100',
    SCORES_NAME_RATE_LIMIT: '2',
  })
  try {
    const post = async (score: number) =>
      postScore(server.base, {
        name: 'Same name',
        score,
        token: await startRun(server.base),
      })
    expect((await post(100)).status).toBe(201)
    expect((await post(101)).status).toBe(201)
    const limited = await post(102)
    expect(limited.status).toBe(429)
    expect(Number(limited.headers.get('retry-after'))).toBeGreaterThan(0)
  } finally {
    await server.stop()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('scores API rate-limits run token requests per client address', async () => {
  const dir = tempDir()
  const server = await startScores({
    SCORES_DATA_DIR: dir,
    SCORES_START_RATE_LIMIT: '2',
  })
  try {
    const start = () =>
      fetch(`${server.base}/api/scores/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ episode: 25 }),
      })
    expect((await start()).status).toBe(200)
    expect((await start()).status).toBe(200)
    const limited = await start()
    expect(limited.status).toBe(429)
    expect(Number(limited.headers.get('retry-after'))).toBeGreaterThan(0)
  } finally {
    await server.stop()
    rmSync(dir, { recursive: true, force: true })
  }
})
