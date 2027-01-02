import { expect, test } from './fixtures'
import {
  PlayerStats,
  STATS_KEY,
  formatDuration,
  formatNumber,
  readStats,
} from '../web/playerStats'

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

test('readStats tolerates missing, corrupt and out-of-range data', () => {
  const empty = readStats(memoryStore())
  expect(empty).toEqual({
    playMs: 0,
    dwarfMs: [0, 0],
    kills: 0,
    dwarfKills: [0, 0],
    killsByEnemy: {},
    bossKills: 0,
    episodesCompleted: 0,
    dwarfEpisodesCompleted: [0, 0],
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
  })
  expect(readStats(memoryStore({ [STATS_KEY]: '{broken' })).playMs).toBe(0)
  expect(readStats(null).kills).toBe(0)

  const mixed = readStats(
    memoryStore({
      [STATS_KEY]: JSON.stringify({
        playMs: -50,
        dwarfMs: [1200.9, 'nope'],
        kills: '12',
        dwarfKills: [7, -2],
        killsByEnemy: { Bat: 2, Orc: 0, Bad: -1 },
        bossKills: 2.8,
        episodesCompleted: 3,
        dwarfEpisodesCompleted: [2, 1],
        completedEpisodes: { Forest2: 2, Mines: 0, Bad: -1, '': 1 },
        deaths: 4,
        deathsByCause: { Orc: 3, Hazards: 1, Bad: 0 },
        gameOvers: 1,
        roomsVisited: 5,
        itemsCollected: 6,
        keysCollected: 2,
        coinsCollected: 9,
        potionsUsed: 3,
        blocksBroken: 4,
        secretGems: 7,
        shopPurchases: 8,
        purchasedItems: { Ring1: 3, ItemLife: 0, Bad: -1, '': 1 },
        goldSpent: 9,
        moneyGambled: 110,
        moneyWon: 250,
        bestScore: 10000,
        extra: 'ignored',
      }),
    }),
  )
  expect(mixed).toEqual({
    playMs: 0,
    dwarfMs: [1200, 0],
    kills: 0,
    dwarfKills: [7, 0],
    killsByEnemy: { Bat: 2 },
    bossKills: 2,
    episodesCompleted: 3,
    dwarfEpisodesCompleted: [2, 1],
    completedEpisodes: { Forest2: 2 },
    deaths: 4,
    deathsByCause: { Orc: 3, Hazards: 1 },
    gameOvers: 1,
    roomsVisited: 5,
    itemsCollected: 6,
    keysCollected: 2,
    coinsCollected: 9,
    potionsUsed: 3,
    blocksBroken: 4,
    secretGems: 7,
    shopPurchases: 8,
    purchasedItems: { Ring1: 3 },
    goldSpent: 9,
    moneyGambled: 110,
    moneyWon: 250,
    bestScore: 10000,
  })

  expect(readStats(memoryStore({ [STATS_KEY]: '[]' })).kills).toBe(0)
  expect(readStats(memoryStore({ [STATS_KEY]: 'null' })).kills).toBe(0)
})

test('PlayerStats tracks time per dwarf, caps ticks and flushes to storage', () => {
  const store = memoryStore()
  const stats = new PlayerStats(store)
  stats.tick(100, 1)
  stats.tick(250, 2)
  stats.tick(-10, 1)
  stats.tick(Number.NaN, 1)
  expect(stats.snapshot().playMs).toBe(350)
  expect(stats.snapshot().dwarfMs).toEqual([100, 250])
  expect(store.data[STATS_KEY]).toBeUndefined()

  stats.flush()
  expect(JSON.parse(store.data[STATS_KEY]).playMs).toBe(350)

  for (let i = 0; i < 4; i++) stats.tick(250, 2)
  expect(JSON.parse(store.data[STATS_KEY]).playMs).toBe(1350)
  expect(JSON.parse(store.data[STATS_KEY]).dwarfMs).toEqual([100, 1250])

  stats.tick(50, 1)
  expect(JSON.parse(store.data[STATS_KEY]).playMs).toBe(1350)
  stats.flush()
  expect(JSON.parse(store.data[STATS_KEY]).playMs).toBe(1400)

  const reloaded = new PlayerStats(store)
  expect(reloaded.snapshot().playMs).toBe(1400)
  expect(reloaded.snapshot().dwarfMs).toEqual([150, 1250])
})

test('PlayerStats aggregates kills, episodes, deaths, pickups, purchases and rooms', () => {
  const store = memoryStore()
  const stats = new PlayerStats(store)
  stats.kill(1, false, 'Bat')
  stats.kill(2, true, 'Orc')
  stats.completeEpisode('Forest2', 2, 1200)
  stats.completeEpisode('Forest2', 1, 5000)
  stats.completeEpisode('', 1, 300)
  stats.death(1, 9000, false, 'Hazards')
  stats.death(2, 100, true, 'Orc')
  stats.collect(true)
  stats.collect(false)
  stats.collect(false)
  stats.key()
  stats.key()
  stats.coin()
  stats.coin()
  stats.coin()
  stats.potion()
  stats.block()
  stats.block()
  stats.block()
  stats.gamble(100, 40)
  stats.gamble(50, 0)
  stats.purchase('Ring1', 150)
  stats.purchase('ItemLife', 75)
  stats.visitRoom()
  stats.visitRoom()
  stats.visitRoom()

  const data = readStats(store)
  expect(data.kills).toBe(2)
  expect(data.dwarfKills).toEqual([1, 1])
  expect(data.killsByEnemy).toEqual({ Bat: 1, Orc: 1 })
  expect(data.bossKills).toBe(1)
  expect(data.episodesCompleted).toBe(3)
  expect(data.dwarfEpisodesCompleted).toEqual([2, 1])
  expect(data.completedEpisodes).toEqual({ Forest2: 2 })
  expect(data.deaths).toBe(2)
  expect(data.deathsByCause).toEqual({ Hazards: 1, Orc: 1 })
  expect(data.gameOvers).toBe(1)
  expect(data.bestScore).toBe(9000)
  expect(data.secretGems).toBe(1)
  expect(data.itemsCollected).toBe(2)
  expect(data.keysCollected).toBe(2)
  expect(data.coinsCollected).toBe(3)
  expect(data.potionsUsed).toBe(1)
  expect(data.blocksBroken).toBe(3)
  expect(data.shopPurchases).toBe(2)
  expect(data.purchasedItems).toEqual({ Ring1: 1, ItemLife: 1 })
  expect(data.goldSpent).toBe(225)
  expect(data.moneyGambled).toBe(150)
  expect(data.moneyWon).toBe(40)
  expect(data.roomsVisited).toBe(3)
})

test('formatDuration and formatNumber present values consistently', () => {
  expect(formatDuration(0)).toBe('0s')
  expect(formatDuration(999)).toBe('0s')
  expect(formatDuration(1000)).toBe('1s')
  expect(formatDuration(61000)).toBe('1m 1s')
  expect(formatDuration(3600000)).toBe('1h 0m 0s')
  expect(formatDuration(3661000)).toBe('1h 1m 1s')
  expect(formatDuration(-5)).toBe('0s')
  expect(formatDuration(Number.NaN)).toBe('0s')

  expect(formatNumber(0)).toBe('0')
  expect(formatNumber(1234)).toBe('1,234')
  expect(formatNumber(1234567)).toBe('1,234,567')
  expect(formatNumber(-10)).toBe('0')
  expect(formatNumber(Number.POSITIVE_INFINITY)).toBe('0')
})
