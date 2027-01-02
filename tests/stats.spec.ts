import { expect, test, type Page } from './fixtures'
import type { Episode } from '../web/world'

const local = process.env.GAME_URL || 'http://127.0.0.1:8082/'
const origin = 'https://bravedwarves.com'
const STATS_KEY = 'bd2.stats'

test.afterEach(async ({ page }) => {
  await page.unrouteAll({ behavior: 'ignoreErrors' })
})

test('stats page is linked from the guide and shows an empty state', async ({ page }) => {
  await page.goto(local)
  const link = page.locator('.guide .page-link[href="./stats.html"]')
  await expect(link).toBeVisible()
  await expect(link).toHaveAttribute('href', './stats.html')
  await expect(link).toHaveText('Player stats')
  await link.click()
  await expect(page).toHaveURL(/\/stats\.html$/)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Player stats')
  await expect(page.locator('#empty')).toBeVisible()
  await expect(page.locator('#stat-play')).toHaveText('0s')
  await expect(page.locator('#stat-kills')).toHaveText('0')
  await expect(page.locator('#dwarves .dwarf')).toHaveCount(2)
  await expect(page.locator('#dwarves .dwarf[data-dwarf="1"] h3')).toHaveText('Fafnir')
  await expect(page.locator('#dwarves .dwarf[data-dwarf="2"] h3')).toHaveText('Thorvald')
  await expect(page.locator('#dwarves .dwarf[data-dwarf="1"] dd[data-field="time"]')).toHaveText('0s')
  await expect(page.locator('#episodes-empty')).toBeVisible()
  await expect(page.locator('#episodes-wrap')).toBeHidden()
  await expect(page.getByRole('link', { name: '← Play Brave Dwarves 2' })).toHaveAttribute(
    'href',
    './',
  )
})

test('stats page renders saved lifetime totals, dwarves and completed episodes', async ({
  page,
}) => {
  await page.addInitScript(
    ([key, value]) => localStorage.setItem(key, value),
    [
      STATS_KEY,
      JSON.stringify({
        playMs: 3723000,
        dwarfMs: [1200000, 2523000],
        kills: 1234,
        dwarfKills: [1000, 234],
        killsByEnemy: { Orc: 700, Bat: 500, '-bb-_Golem': 2 },
        bossKills: 12,
        episodesCompleted: 3,
        dwarfEpisodesCompleted: [2, 1],
        completedEpisodes: { Forest2: 2, Mines: 1 },
        deaths: 5,
        deathsByCause: { Orc: 3, Hazards: 2 },
        gameOvers: 2,
        roomsVisited: 321,
        itemsCollected: 45,
        keysCollected: 9,
        coinsCollected: 120,
        potionsUsed: 4,
        blocksBroken: 17,
        secretGems: 6,
        shopPurchases: 7,
        purchasedItems: { Ring1: 4, ItemLife: 3 },
        goldSpent: 8900,
        moneyGambled: 1200,
        moneyWon: 450,
        bestScore: 1234567,
      }),
    ],
  )
  await page.goto(new URL('stats.html', local).href)
  await expect(page.locator('#empty')).toBeHidden()
  await expect(page.locator('#stat-play')).toHaveText('1h 2m 3s')
  await expect(page.locator('#stat-kills')).toHaveText('1,234')
  await expect(page.locator('#stat-boss-kills')).toHaveText('12')
  await expect(page.locator('#stat-episodes')).toHaveText('3')
  await expect(page.locator('#stat-deaths')).toHaveText('5')
  await expect(page.locator('#stat-top-death')).toHaveText('Orc (3)')
  await expect(page.locator('#stat-game-overs')).toHaveText('2')
  await expect(page.locator('#stat-rooms')).toHaveText('321')
  await expect(page.locator('#stat-items')).toHaveText('45')
  await expect(page.locator('#stat-keys')).toHaveText('9')
  await expect(page.locator('#stat-coins')).toHaveText('120')
  await expect(page.locator('#stat-potions')).toHaveText('4')
  await expect(page.locator('#stat-blocks')).toHaveText('17')
  await expect(page.locator('#stat-secret-gems')).toHaveText('6')
  await expect(page.locator('#stat-purchases')).toHaveText('7')
  await expect(page.locator('#stat-gold-spent')).toHaveText('8,900')
  await expect(page.locator('#stat-gold-gambled')).toHaveText('1,200')
  await expect(page.locator('#stat-gold-won')).toHaveText('450')
  await expect(page.locator('#stat-best-score')).toHaveText('1,234,567')
  await expect(page.locator('#dwarves .dwarf[data-dwarf="1"] dd[data-field="time"]')).toHaveText('20m 0s')
  await expect(page.locator('#dwarves .dwarf[data-dwarf="1"] dd[data-field="kills"]')).toHaveText('1,000')
  await expect(page.locator('#dwarves .dwarf[data-dwarf="1"] dd[data-field="episodes"]')).toHaveText('2')
  await expect(page.locator('#dwarves .dwarf[data-dwarf="2"] dd[data-field="time"]')).toHaveText('42m 3s')
  await expect(page.locator('#dwarves .dwarf[data-dwarf="2"] dd[data-field="kills"]')).toHaveText('234')
  await expect(page.locator('#dwarves .dwarf[data-dwarf="2"] dd[data-field="episodes"]')).toHaveText('1')
  await expect(page.locator('#episodes-empty')).toBeHidden()
  await expect(page.locator('#episodes-wrap')).toBeVisible()
  await expect(page.locator('#enemies-empty')).toBeHidden()
  await expect(page.locator('#enemies-wrap')).toBeVisible()
  const enemyRows = page.locator('#enemies-body tr')
  await expect(enemyRows).toHaveCount(3)
  await expect(enemyRows.nth(0)).toContainText('Orc')
  await expect(enemyRows.nth(0)).toContainText('700')
  await expect(enemyRows.nth(1)).toContainText('Bat')
  await expect(enemyRows.nth(1)).toContainText('500')
  await expect(enemyRows.nth(2)).toContainText('Golem')
  await expect(enemyRows.nth(2)).toContainText('2')
  await expect(page.locator('#death-causes-empty')).toBeHidden()
  await expect(page.locator('#death-causes-wrap')).toBeVisible()
  const causeRows = page.locator('#death-causes-body tr')
  await expect(causeRows).toHaveCount(2)
  await expect(causeRows.nth(0)).toContainText('Orc')
  await expect(causeRows.nth(0)).toContainText('3')
  await expect(causeRows.nth(1)).toContainText('Hazards')
  await expect(causeRows.nth(1)).toContainText('2')
  const rows = page.locator('#episodes-body tr')
  await expect(rows).toHaveCount(2)
  await expect(rows.nth(0)).toContainText('Moon walk')
  await expect(rows.nth(0)).toContainText('2')
  await expect(rows.nth(1)).toContainText('Old mine')
  await expect(rows.nth(1)).toContainText('1')
  await expect(page.locator('#purchases-empty')).toBeHidden()
  await expect(page.locator('#purchases-wrap')).toBeVisible()
  const purchaseRows = page.locator('#purchases-body tr')
  await expect(purchaseRows).toHaveCount(2)
  await expect(purchaseRows.nth(0)).toContainText('Brave Ring')
  await expect(purchaseRows.nth(0)).toContainText('4')
  await expect(purchaseRows.nth(1)).toContainText('Life')
  await expect(purchaseRows.nth(1)).toContainText('3')
  await expect(page.locator('#dwarves .dwarf img')).toHaveCount(2)
})

test('stats page shows global community totals, lifetime aggregates and episode breakdown', async ({
  page,
}) => {
  await page.route('**/api/stats', (route) =>
    route.fulfill({
      json: {
        players: 12,
        submissions: 20,
        totalScore: 3456789,
        averageScore: 172839,
        bestScore: 500000,
        firstSubmission: '2026-12-01T10:00:00.000Z',
        lastSubmission: '2026-12-29T10:00:00.000Z',
        episodes: [
          { episode: 0, submissions: 12, totalScore: 1200000, averageScore: 100000, bestScore: 200000 },
          { episode: 25, submissions: 8, totalScore: 2256789, averageScore: 282099, bestScore: 500000 },
        ],
        lifetime: {
          players: 9,
          playMs: 7384000,
          dwarfMs: [3000000, 4384000],
          kills: 4321,
          dwarfKills: [3000, 1321],
          killsByEnemy: { Bat: 2500, Orc: 1821 },
          dwarfEpisodesCompleted: [4, 1],
          bossKills: 9,
          episodesCompleted: 5,
          completedEpisodes: { Forest2: 3, Mines: 2 },
          deaths: 11,
          deathsByCause: { Hazards: 6, Archer: 5 },
          gameOvers: 4,
          roomsVisited: 777,
          itemsCollected: 88,
          keysCollected: 25,
          coinsCollected: 340,
          potionsUsed: 18,
          blocksBroken: 45,
          secretGems: 12,
          shopPurchases: 15,
          purchasedItems: { Ring1: 7, ItemLife: 5, ItemCompass: 3 },
          goldSpent: 23400,
          moneyGambled: 5600,
          moneyWon: 2100,
          bestScore: 600000,
        },
      },
    }),
  )
  await page.goto(new URL('stats.html', local).href)
  await expect(page.locator('#global-loading')).toBeHidden()
  await expect(page.locator('#global-unavailable')).toBeHidden()
  await expect(page.locator('#global-content')).toBeVisible()
  await expect(page.locator('#global-stat-play')).toHaveText('2h 3m 4s')
  await expect(page.locator('#global-stat-kills')).toHaveText('4,321')
  await expect(page.locator('#global-stat-boss-kills')).toHaveText('9')
  await expect(page.locator('#global-stat-episodes')).toHaveText('5')
  await expect(page.locator('#global-stat-deaths')).toHaveText('11')
  await expect(page.locator('#global-stat-top-death')).toHaveText('Hazards (6)')
  await expect(page.locator('#global-stat-game-overs')).toHaveText('4')
  await expect(page.locator('#global-stat-rooms')).toHaveText('777')
  await expect(page.locator('#global-stat-items')).toHaveText('88')
  await expect(page.locator('#global-stat-keys')).toHaveText('25')
  await expect(page.locator('#global-stat-coins')).toHaveText('340')
  await expect(page.locator('#global-stat-potions')).toHaveText('18')
  await expect(page.locator('#global-stat-blocks')).toHaveText('45')
  await expect(page.locator('#global-stat-secret-gems')).toHaveText('12')
  await expect(page.locator('#global-stat-purchases')).toHaveText('15')
  await expect(page.locator('#global-stat-gold-spent')).toHaveText('23,400')
  await expect(page.locator('#global-stat-gold-gambled')).toHaveText('5,600')
  await expect(page.locator('#global-stat-gold-won')).toHaveText('2,100')
  await expect(page.locator('#global-stat-best-score')).toHaveText('600,000')
  const globalDwarfOne = page.locator('#global-dwarves .dwarf[data-dwarf="1"]')
  const globalDwarfTwo = page.locator('#global-dwarves .dwarf[data-dwarf="2"]')
  await expect(page.locator('#global-dwarves .dwarf')).toHaveCount(2)
  await expect(globalDwarfOne.locator('dd[data-field="time"]')).toHaveText('50m 0s')
  await expect(globalDwarfOne.locator('dd[data-field="kills"]')).toHaveText('3,000')
  await expect(globalDwarfOne.locator('dd[data-field="episodes"]')).toHaveText('4')
  await expect(globalDwarfTwo.locator('dd[data-field="time"]')).toHaveText('1h 13m 4s')
  await expect(globalDwarfTwo.locator('dd[data-field="kills"]')).toHaveText('1,321')
  await expect(globalDwarfTwo.locator('dd[data-field="episodes"]')).toHaveText('1')
  const completedRows = page.locator('#global-completed-body tr')
  await expect(completedRows).toHaveCount(2)
  await expect(completedRows.nth(0)).toContainText('Moon walk')
  await expect(completedRows.nth(0)).toContainText('3')
  await expect(completedRows.nth(1)).toContainText('Old mine')
  await expect(completedRows.nth(1)).toContainText('2')
  const globalEnemyRows = page.locator('#global-enemies-body tr')
  await expect(globalEnemyRows).toHaveCount(2)
  await expect(globalEnemyRows.nth(0)).toContainText('Bat')
  await expect(globalEnemyRows.nth(0)).toContainText('2,500')
  await expect(globalEnemyRows.nth(1)).toContainText('Orc')
  await expect(globalEnemyRows.nth(1)).toContainText('1,821')
  const globalCauseRows = page.locator('#global-death-causes-body tr')
  await expect(globalCauseRows).toHaveCount(2)
  await expect(globalCauseRows.nth(0)).toContainText('Hazards')
  await expect(globalCauseRows.nth(0)).toContainText('6')
  await expect(globalCauseRows.nth(1)).toContainText('Archer')
  await expect(globalCauseRows.nth(1)).toContainText('5')
  const globalPurchaseRows = page.locator('#global-purchases-body tr')
  await expect(globalPurchaseRows).toHaveCount(3)
  await expect(globalPurchaseRows.nth(0)).toContainText('Brave Ring')
  await expect(globalPurchaseRows.nth(0)).toContainText('7')
  await expect(globalPurchaseRows.nth(1)).toContainText('Life')
  await expect(globalPurchaseRows.nth(1)).toContainText('5')
  await expect(globalPurchaseRows.nth(2)).toContainText('Compass')
  await expect(globalPurchaseRows.nth(2)).toContainText('3')
  await expect(page.locator('#global-players')).toHaveText('12')
  await expect(page.locator('#global-submissions')).toHaveText('20')
  await expect(page.locator('#global-total-score')).toHaveText('3,456,789')
  await expect(page.locator('#global-average-score')).toHaveText('172,839')
  await expect(page.locator('#global-best-score')).toHaveText('500,000')
  await expect(page.locator('#global-updated')).toContainText('first posted 2026-12-01')
  await expect(page.locator('#global-updated')).toContainText('latest 2026-12-29')
  const rows = page.locator('#global-episodes-body tr')
  await expect(rows).toHaveCount(2)
  await expect(rows.nth(0)).toContainText('Moon walk')
  await expect(rows.nth(0)).toContainText('12')
  await expect(rows.nth(0)).toContainText('100,000')
  await expect(rows.nth(0)).toContainText('200,000')
  await expect(rows.nth(1)).toContainText('Two Trees')
  await expect(rows.nth(1)).toContainText('282,099')
})

test('stats page keeps local stats when global stats are unavailable', async ({ page }) => {
  await page.route('**/api/stats', (route) => route.fulfill({ status: 503, body: 'down' }))
  await page.goto(new URL('stats.html', local).href)
  await expect(page.locator('#global-loading')).toBeHidden()
  await expect(page.locator('#global-unavailable')).toBeVisible()
  await expect(page.locator('#global-content')).toBeHidden()
  await expect(page.locator('#empty')).toBeVisible()
  await expect(page.locator('#stat-play')).toHaveText('0s')
})

test('stats page ignores corrupt storage and escapes episode names', async ({ page }) => {
  await page.goto(new URL('stats.html', local).href)
  await page.evaluate((key) => localStorage.setItem(key, '{not json'), STATS_KEY)
  await page.reload()
  await expect(page.locator('#empty')).toBeVisible()
  await expect(page.locator('#stat-play')).toHaveText('0s')

  await page.evaluate(
    ([key, value]) => localStorage.setItem(key, value),
    [
      STATS_KEY,
      JSON.stringify({
        playMs: 5000,
        completedEpisodes: { '<img src=x onerror=window.hacked=1>': 1 },
      }),
    ],
  )
  await page.reload()
  await expect(page.locator('#empty')).toBeHidden()
  await expect(page.locator('#enemies-empty')).toBeVisible()
  await expect(page.locator('#death-causes-empty')).toBeVisible()
  const rows = page.locator('#episodes-body tr')
  await expect(rows).toHaveCount(1)
  await expect(rows.first()).toContainText('<img src=x onerror=window.hacked=1>')
  await expect(page.locator('#episodes-body img')).toHaveCount(0)
  expect(await page.evaluate(() => (window as { hacked?: number }).hacked)).toBeUndefined()
})

async function serveFinish(page: Page) {
  await page.route('**/*', async (route) => {
    try {
      const url = new URL(route.request().url())
      if (url.origin !== origin) return await route.abort()
      const response = await page.request.get(local + url.pathname.slice(1) + url.search)
      if (url.pathname !== '/game/episode0.json') return await route.fulfill({ response })
      const ep: Episode = await response.json()
      const room = ep.rooms[ep.start]
      room.enemies = []
      room.clear = 1
      return await route.fulfill({ response, json: ep })
    } catch (error) {
      if (page.isClosed() || String(error).includes('Target page, context or browser has been closed')) return
      throw error
    }
  })
}

test('finishing an episode saves lifetime stats for the active dwarf', async ({ page }) => {
  await serveFinish(page)
  await page.goto(origin + '/?episode=1&hero=2')
  await expect(page.locator('canvas')).toHaveAttribute('data-room', '965')
  await page.keyboard.down('Space')
  await expect
    .poll(
      () =>
        page.evaluate((key) => {
          const raw = localStorage.getItem(key)
          return raw ? JSON.parse(raw).episodesCompleted : 0
        }, STATS_KEY),
      { timeout: 25000 },
    )
    .toBe(1)
  await page.keyboard.up('Space')
  const saved = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '{}'), STATS_KEY)
  expect(saved.completedEpisodes).toEqual({ Forest2: 1 })
  expect(saved.dwarfMs[1]).toBeGreaterThan(0)
  expect(saved.dwarfMs[0]).toBe(0)
  expect(saved.playMs).toBeGreaterThan(0)
  expect(saved.roomsVisited).toBeGreaterThan(0)
})

test('deaths from a hazard are saved and a final life counts as a game over', async ({ page }) => {
  await page.route('**/*', async (route) => {
    try {
      const url = new URL(route.request().url())
      if (url.origin !== origin) return await route.abort()
      const response = await page.request.get(local + url.pathname.slice(1) + url.search)
      if (url.pathname !== '/game/episode0.json') return await route.fulfill({ response })
      const ep: Episode = await response.json()
      const room = ep.rooms[ep.start]
      room.enemies = []
      room.clear = 0
      room.hazards = { [22 * 50 + 24]: 2000 }
      return await route.fulfill({ response, json: ep })
    } catch (error) {
      if (page.isClosed() || String(error).includes('Target page, context or browser has been closed')) return
      throw error
    }
  })
  await page.goto(origin + '/?episode=1')
  await expect(page.locator('canvas')).toHaveAttribute('data-room', '965')
  await expect
    .poll(
      () =>
        page.evaluate((key) => {
          const raw = localStorage.getItem(key)
          const data = raw ? JSON.parse(raw) : null
          return data ? [data.deaths, data.gameOvers] : [0, 0]
        }, STATS_KEY),
      { timeout: 25000 },
    )
    .toEqual([2, 1])
  const saved = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '{}'), STATS_KEY)
  expect(saved.dwarfMs[0]).toBeGreaterThan(0)
  expect(saved.dwarfMs[1]).toBe(0)
  expect(saved.bestScore).toBeGreaterThanOrEqual(0)
  expect(saved.deathsByCause).toEqual({ Hazards: 2 })
})
