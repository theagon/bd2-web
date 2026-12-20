import { test, expect } from '@playwright/test'
import { ResourcePlan } from '../web/plan'
const url = process.env.GAME_URL || 'http://127.0.0.1:8082/'

test('all room, hero and store dependencies exist in the exported manifest', async ({ request }) => {
  const w = await (await request.get(url + 'game/world.json')).json()
  const missing = new Set<string>()
  let count = 0
  for (let i = 0; i < 26; i++) {
    const e = await (await request.get(url + 'game/episode' + i + '.json')).json()
    const plan = new ResourcePlan(w, e)
    const check = (group: Set<string>) => {
      for (const id of group) if (!w.assets[plan.file(id)]) missing.add(id)
    }
    check(plan.initial('Dwarf1'))
    check(plan.initial('Dwarf2'))
    check(plan.shop())
    for (const id in e.rooms) {
      count++
      check(plan.room(+id))
    }
  }
  expect([...missing]).toEqual([])
  expect(count).toBe(2738)
})

test('interrupted start retries only missing files and defers unrelated assets', async ({ page }) => {
  const files: string[] = []
  page.on('request', (req) => files.push(req.url()))
  await page.route('**/game/Dwarf1.png*', (r) => r.abort())
  await page.goto(url)
  await expect(page.locator('#retry')).toBeVisible({ timeout: 12000 })
  expect(files.some((f) => /Knight|Triton|Shop1|Dwarf2|\/music\//i.test(f))).toBe(false)
  await page.unroute('**/game/Dwarf1.png*')
  const response = page.waitForResponse('**/game/Dwarf1.png*')
  await page.locator('#retry').click()
  expect((await response).headers()['cache-control']).toContain('immutable')
  await expect(page.locator('#loading')).toBeHidden()
  expect(files.filter((f) => f.includes('world.json'))).toHaveLength(1)
})

test('slow adjacent room holds the transition until ready', async ({ page }) => {
  let release!: () => void
  const gate = new Promise<void>((resolve) => (release = resolve))
  await page.route('**/game/Snake.png*', async (r) => {
    await gate
    await r.continue()
  })
  await page.goto(url)
  const game = page.locator('canvas')
  await expect(game).toHaveAttribute('data-room', '965')
  await page.keyboard.down('ArrowRight')
  try {
    await expect(page.locator('#status')).toContainText('Loading room', { timeout: 6000 })
    await expect(game).toHaveAttribute('data-room', '965')
  } finally {
    release()
    await page.keyboard.up('ArrowRight')
  }
  await expect(game).toHaveAttribute('data-room', '966')
  await expect(page.locator('#loading')).toBeHidden()
})

test('fullscreen preserves native canvas and aspect ratio', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 })
  await page.goto(url)
  const game = page.locator('canvas')
  await expect(page.locator('#loading')).toBeHidden()
  expect(await game.boundingBox()).toMatchObject({ width: 800, height: 600 })
  await page.locator('#fullscreen').click()
  await expect(page.locator('#fullscreen')).toHaveAttribute('aria-label', 'Exit full screen')
  expect(await game.boundingBox()).toMatchObject({ width: 1024, height: 768 })
  await expect(game).toHaveAttribute('width', '800')
  await page.keyboard.press('f')
  await expect(page.locator('#fullscreen')).toHaveAttribute('aria-label', 'Full screen')
  expect(await game.boundingBox()).toMatchObject({ width: 800, height: 600 })
})
