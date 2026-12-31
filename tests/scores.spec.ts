import { expect, openMenu, test, waitForInput, type Page } from './fixtures'
import { SCORES_KEY } from '../web/scores'
import type { Episode } from '../web/world'

const url = process.env.GAME_URL || 'http://127.0.0.1:8082/'

function baseSave(overrides: Record<string, unknown> = {}) {
  return {
    episode: 0,
    episodePath: 'Forest2',
    hero: 1,
    levelX: 5,
    levelY: 12,
    heroX: 395,
    heroY: 399,
    score: 0,
    lives: 1,
    hp: 100,
    defhp: 100,
    keys: 0,
    compass: false,
    pendant: false,
    map: false,
    moneyBet: 0,
    moneyWon: 0,
    items: 0,
    secretItems: 0,
    belt: [
      { name: 'bt_charge', level: 1, ammo: 500, item: false },
      ...Array.from({ length: 5 }, () => ({ name: '', level: 0, ammo: 0, item: false })),
    ],
    visited: ['5_12'],
    keysLeft: [],
    taken: [],
    ...overrides,
  }
}

async function clearForest2(page: Page) {
  await page.route('**/game/episode0.json', async (route) => {
    const response = await route.fetch()
    const episode: Episode = await response.json()
    episode.portals = []
    episode.keys = 0
    for (const room of Object.values(episode.rooms)) {
      room.enemies = []
      room.items = []
      room.messages = []
      room.hazards = {}
      room.clear = 0
      delete room.hiddenItems
    }
    await route.fulfill({ response, json: episode })
  })
}

test('pause Exit submits the run score, ignores Escape while naming and saves the name', async ({
  page,
}) => {
  test.setTimeout(30000)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.route('**/api/**', (route) => route.abort())
  await clearForest2(page)
  await page.addInitScript(
    ({ key, save }) => localStorage.setItem(key, JSON.stringify(save)),
    { key: 'bd2.save.1', save: baseSave({ score: 5000 }) },
  )
  await page.goto(url)
  await openMenu(page)
  const canvas = page.locator('canvas')
  await page.keyboard.press('l')
  await waitForInput(page)
  await page.keyboard.press('Enter')
  await expect(canvas).toHaveAttribute('data-room', '965')
  await expect(canvas).not.toHaveAttribute('data-screen')

  await page.keyboard.press('Escape')
  await expect(canvas).toHaveAttribute('data-screen', 'exit')
  await waitForInput(page)
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(canvas).toHaveAttribute('data-screen', 'scores')

  await page.keyboard.type('Da')
  await page.keyboard.press('Escape')
  await expect(canvas).toHaveAttribute('data-screen', 'scores')
  expect(await page.evaluate((key) => localStorage.getItem(key), SCORES_KEY)).toBeNull()

  // Windows key auto-repeat types into the name field.
  await page.evaluate(() => {
    window.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'x', code: 'KeyX', repeat: true, bubbles: true }),
    )
  })
  await page.waitForTimeout(650)
  await page.keyboard.press('Enter')
  await expect
    .poll(() => page.evaluate((key) => localStorage.getItem(key), SCORES_KEY))
    .not.toBeNull()
  const scores = JSON.parse(
    (await page.evaluate((key) => localStorage.getItem(key), SCORES_KEY))!,
  ) as { name: string; score: number }[]
  expect(scores.map((entry) => entry.score)).toEqual([
    20000, 18000, 16000, 14000, 12000, 10000, 8000, 6000, 5000, 4000,
  ])
  expect(scores[8]).toEqual({ name: 'Dax', score: 5000 })

  await page.waitForTimeout(300)
  await page.keyboard.press('Enter')
  await expect(canvas).toHaveAttribute('data-screen', 'menu')
  await expect(canvas).toHaveAttribute('data-menu', 'new')
  expect(new URL(page.url()).search).toBe('')
  expect(errors).toEqual([])
})

test('game over advances with fire held through death', async ({ page }) => {
  test.setTimeout(30000)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.route('**/game/episode0.json', async (route) => {
    const response = await route.fetch()
    const episode: Episode = await response.json()
    episode.portals = []
    episode.keys = 0
    for (const room of Object.values(episode.rooms)) {
      room.enemies = []
      room.items = []
      room.messages = []
      room.hazards = {}
      room.clear = 0
      delete room.hiddenItems
    }
    const hazards: Record<number, number> = {}
    for (let column = 0; column < 50; column++) hazards[22 * 50 + column] = 2000
    episode.rooms[episode.start].hazards = hazards
    await route.fulfill({ response, json: episode })
  })
  await page.goto(url + '?episode=1&hero=1')
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-room', '965')
  await page.keyboard.down('Control')
  await page.keyboard.down('ArrowRight')
  try {
    // Held fire skips game over and the read-only score screen, returning to the menu.
    await expect(canvas).toHaveAttribute('data-screen', 'menu', { timeout: 12000 })
  } finally {
    await page.keyboard.up('ArrowRight')
    await page.keyboard.up('Control')
  }
  expect(errors).toEqual([])
})
