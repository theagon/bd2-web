import { expect, test } from './fixtures'
import { readStats } from '../web/playerStats'
import {
  STATS_CLIENT_KEY,
  StatsSync,
  getStatsClientId,
  statsPayload,
  syncGlobalStats,
} from '../web/statsSync'

function memoryStore(initial: Record<string, string> = {}) {
  const data = { ...initial }
  return {
    data,
    getItem(key: string) {
      return key in data ? data[key] : null
    },
    setItem(key: string, value: string) {
      data[key] = value
    },
  }
}

const activeStats = {
  playMs: 5000,
  dwarfMs: [3000, 2000] as [number, number],
  kills: 4,
  dwarfKills: [3, 1] as [number, number],
  killsByEnemy: { Bat: 2, Orc: 2 },
  bossKills: 1,
  episodesCompleted: 1,
  dwarfEpisodesCompleted: [1, 0] as [number, number],
  completedEpisodes: { Forest2: 1 },
  deaths: 1,
  deathsByCause: { Orc: 1 },
  gameOvers: 0,
  roomsVisited: 12,
  itemsCollected: 6,
  keysCollected: 2,
  coinsCollected: 9,
  potionsUsed: 1,
  blocksBroken: 3,
  secretGems: 2,
  shopPurchases: 1,
  purchasedItems: { Ring1: 1 },
  goldSpent: 150,
  moneyGambled: 100,
  moneyWon: 50,
  bestScore: 4200,
}

test('stats sync uses a stable browser client id and skips empty stats', async () => {
  const store = memoryStore()
  const first = getStatsClientId(store)
  expect(first).toMatch(/^[a-f0-9]{32}$/)
  expect(store.data[STATS_CLIENT_KEY]).toBe(first)
  expect(getStatsClientId(store)).toBe(first)

  const payload = statsPayload(activeStats, store)
  expect(payload).toEqual({ client: first, stats: activeStats })

  const empty = readStats(memoryStore())
  let calls = 0
  const fetchImpl = async () => {
    calls++
    return new Response(JSON.stringify({ ok: true }), { status: 200 })
  }
  expect(await syncGlobalStats(empty, { store, fetchImpl })).toBe(false)
  expect(calls).toBe(0)
})

test('stats sync posts the lifetime snapshot to the stats endpoint', async () => {
  const store = memoryStore()
  const requests: { url: string; init?: RequestInit }[] = []
  const fetchImpl = async (input: RequestInfo | URL, init?: RequestInit) => {
    requests.push({ url: String(input), init })
    return new Response(JSON.stringify({ ok: true }), { status: 200 })
  }
  expect(await syncGlobalStats(activeStats, { store, fetchImpl })).toBe(true)
  expect(requests).toHaveLength(1)
  expect(requests[0].url).toBe('./api/stats')
  expect(requests[0].init?.method).toBe('POST')
  expect(requests[0].init?.headers).toEqual({
    'Content-Type': 'application/json',
    Accept: 'application/json',
  })
  expect(JSON.parse(String(requests[0].init?.body))).toEqual({
    client: getStatsClientId(store),
    stats: activeStats,
  })

  const failing = async () => new Response('down', { status: 503 })
  expect(await syncGlobalStats(activeStats, { store, fetchImpl: failing })).toBe(false)
})

test('StatsSync flushes changed snapshots once until stats change', async () => {
  const originalFetch = globalThis.fetch
  let calls = 0
  globalThis.fetch = (async () => {
    calls++
    return new Response(JSON.stringify({ ok: true }), { status: 200 })
  }) as typeof fetch
  try {
    let snapshot = { ...activeStats }
    const sync = new StatsSync(() => snapshot)
    expect(await sync.flush()).toBe(true)
    expect(calls).toBe(1)
    expect(await sync.flush()).toBe(true)
    expect(calls).toBe(1)
    snapshot = { ...snapshot, roomsVisited: 13 }
    expect(await sync.flush()).toBe(true)
    expect(calls).toBe(2)
  } finally {
    globalThis.fetch = originalFetch
  }
})
