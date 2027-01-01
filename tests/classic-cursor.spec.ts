import { expect, openMenu, test } from './fixtures'

const url = process.env.GAME_URL || 'http://127.0.0.1:8082/'
const handCursor = /^url\(.+\) 8 0, pointer$/

test('classic hand cursor stays on the game canvas across title, menu and play', async ({ page }) => {
  test.setTimeout(45000)
  await page.goto(url)
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-screen', 'title')
  expect(await canvas.evaluate((el) => getComputedStyle(el).cursor)).toMatch(handCursor)
  await openMenu(page)
  expect(await canvas.evaluate((el) => getComputedStyle(el).cursor)).toMatch(handCursor)
  await page.goto(url + '?episode=1&hero=1')
  await expect(canvas).toHaveAttribute('data-room', '965')
  expect(await canvas.evaluate((el) => getComputedStyle(el).cursor)).toMatch(handCursor)
})
