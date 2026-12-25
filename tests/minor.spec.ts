import { test, expect, type Page } from '@playwright/test'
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

async function quietEpisode(page: Page, configure?: (episode: Episode) => void) {
  await page.route('**/game/episode0.json', async (route) => {
    const response = await route.fetch()
    const episode: Episode = await response.json()
    for (const room of Object.values(episode.rooms)) {
      room.enemies = []
      room.hazards = {}
      room.messages = []
      room.items = []
    }
    configure?.(episode)
    await route.fulfill({ response, json: episode })
  })
}

async function seedSave(page: Page, save: Record<string, unknown>) {
  await page.addInitScript((value) => {
    localStorage.setItem('bd2.save.1', JSON.stringify(value))
    sessionStorage.setItem('bd2.pending-load', '1')
  }, save)
}

async function regionHash(page: Page, x: number, y: number, width: number, height: number) {
  return page.locator('canvas').evaluate(
    (canvas, box) => {
      const data = (canvas as HTMLCanvasElement)
        .getContext('2d')!
        .getImageData(box.x, box.y, box.width, box.height).data
      let hash = 2166136261
      for (let i = 0; i < data.length; i += 4) {
        hash = Math.imul(hash ^ data[i], 16777619)
        hash = Math.imul(hash ^ data[i + 1], 16777619)
        hash = Math.imul(hash ^ data[i + 2], 16777619)
      }
      return hash >>> 0
    },
    { x, y, width, height },
  )
}

test('minimap shows an unvisited cell when its relative index was visited', async ({ browser }) => {
  const sample = async (visited: string[]) => {
    const context = await browser.newContext({ viewport: { width: 800, height: 600 } })
    const page = await context.newPage()
    await quietEpisode(page)
    await seedSave(page, baseSave({ visited }))
    const cells = page.waitForResponse((response) => response.url().includes('cells')).catch(() => null)
    await page.goto(url + '?episode=1')
    await cells
    const canvas = page.locator('canvas')
    await expect(canvas).toHaveAttribute('data-room', '965')
    await page.waitForTimeout(150)
    // Cell (i = 4, j = 2) is room (4, 12) = 964, not visited in either save.
    const hash = await regionHash(page, 201, 563, 10, 10)
    await context.close()
    return hash
  }

  const plain = await sample(['5_12'])
  const quirk = await sample(['5_12', '4_2'])
  expect(quirk).not.toBe(plain)
})

test('saved belt level is preserved instead of forced to one', async ({ page }) => {
  test.setTimeout(30000)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await quietEpisode(page)
  await seedSave(page, baseSave({
    belt: [
      { name: 'bt_charge', level: 2, ammo: 500, item: false },
      ...Array.from({ length: 5 }, () => ({ name: '', level: 0, ammo: 0, item: false })),
    ],
  }))
  await page.goto(url + '?episode=1')
  await expect(page.locator('canvas')).toHaveAttribute('data-room', '965')
  await page.keyboard.press('Escape')
  await expect(page.locator('#pad')).toHaveClass(/selecting/)
  await page.keyboard.press('s')
  await page.keyboard.press('Enter')
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('bd2.save.1')!))
  expect(saved.belt[0]).toEqual({ name: 'bt_charge', level: 2, ammo: 500, item: false })
  expect(errors).toEqual([])
})

test('boss health bar draws below creatures and the player', async ({ page }) => {
  test.setTimeout(30000)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await quietEpisode(page, (episode) => {
    episode.rooms[episode.start].enemies = [
      { type_name: '-bb-_Gribarus', x: 300, y: 140, hp: 10000, dir: 1, boss: true },
    ]
  })
  await page.goto(url + '?episode=1&hero=1')
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-room', '965')
  const pixel = (x: number, y: number) =>
    canvas.evaluate(
      (element, point) => {
        const data = (element as HTMLCanvasElement)
          .getContext('2d')!
          .getImageData(point[0], point[1], 1, 1).data
        return [data[0], data[1], data[2]]
      },
      [x, y],
    )
  const bar = await pixel(560, 70)
  expect(bar[0]).toBeGreaterThan(100)
  expect(bar[1]).toBeLessThan(50)
  // The boss sprite covers this point inside the health bar area.
  const creature = await pixel(296, 77)
  expect(creature).not.toEqual(bar)
  expect(creature[0]).toBeLessThan(80)
  expect(errors).toEqual([])
})
