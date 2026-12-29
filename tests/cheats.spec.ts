import { expect, test, waitForInput, type Page } from './fixtures'
import { SAVE_PREFIX } from '../web/saves'
import { SCORES_KEY } from '../web/scores'

const url = process.env.GAME_URL || 'http://127.0.0.1:8082/'

async function saveSlot(page: Page, slot: number) {
  const canvas = page.locator('canvas')
  await page.keyboard.press('Escape')
  await expect(page.locator('#pad')).toHaveClass(/selecting/)
  await page.keyboard.press('s')
  await waitForInput(page)
  for (let i = 1; i < slot; i++) await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(canvas).not.toHaveAttribute('data-screen')
}

async function readSlot(page: Page, slot: number) {
  return page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)!),
    `${SAVE_PREFIX}${slot}`,
  )
}

async function finishWithEnd(page: Page) {
  const canvas = page.locator('canvas')
  await page.keyboard.type('theend')
  await expect(canvas).toHaveAttribute('data-screen', 'completed', { timeout: 12000 })
  await page.waitForTimeout(250)
  await page.keyboard.press('Enter')
  await expect(canvas).toHaveAttribute('data-screen', 'scores')
}

test('archived cheat codes change the run and disqualify its score', async ({ page, request }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  const episode = await (await request.get(url + 'game/episode0.json')).json()
  await page.goto(url + '?episode=1&hero=1')
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-room', '965')
  await expect(page.locator('#loading')).toBeHidden()

  await page.keyboard.type('givemoney'.repeat(20))
  await expect(canvas).toHaveAttribute('data-cheated', 'true')
  await saveSlot(page, 1)
  expect(await readSlot(page, 1)).toMatchObject({ score: 200000, cheated: true })

  await page.keyboard.type('givemap')
  await page.keyboard.type('givecompas')
  await saveSlot(page, 2)
  expect(await readSlot(page, 2)).toMatchObject({ map: true, compass: true, cheated: true })

  await page.keyboard.type('giveallkeys')
  await expect(page.locator('#pad')).not.toHaveClass(/selecting/)
  await saveSlot(page, 3)
  const keys = await readSlot(page, 3)
  expect(keys).toMatchObject({ keys: episode.keys, cheated: true })
  expect(keys.keysLeft).toEqual([])

  await finishWithEnd(page)
  expect(await page.evaluate((key) => localStorage.getItem(key), SCORES_KEY)).toBeNull()
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('bd2.completed')!))).toContain(
    'forest2',
  )
  expect(errors).toEqual([])
})

test('a cheated save stays ineligible after loading', async ({ page }) => {
  await page.goto(url + '?episode=1&hero=1')
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-room', '965')
  await page.keyboard.type('givemoney'.repeat(20))
  await saveSlot(page, 1)

  await page.reload()
  await expect(canvas).toHaveAttribute('data-room', '965')
  await page.keyboard.press('Escape')
  await expect(page.locator('#pad')).toHaveClass(/selecting/)
  await page.keyboard.press('l')
  await waitForInput(page)
  await page.keyboard.press('Enter')
  await expect(canvas).not.toHaveAttribute('data-screen')
  await expect(canvas).toHaveAttribute('data-cheated', 'true')

  await finishWithEnd(page)
  expect(await page.evaluate((key) => localStorage.getItem(key), SCORES_KEY)).toBeNull()
})
