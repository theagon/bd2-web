import { expect, test } from '@playwright/test'
import { UI_FONT } from '../web/draw'

const url = process.env.GAME_URL || 'http://127.0.0.1:8082/'

test('UI text uses the bundled CC0 Aileron font instead of Tahoma', async ({ page }) => {
  const errors: string[] = []
  const requested: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('request', (request) => requested.push(request.url()))
  await page.goto(url)
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-menu', 'new')
  expect(UI_FONT).toBe('Aileron')
  expect(requested.some((file) => /aileron-latin-400-normal.*\.woff2/.test(file))).toBe(true)
  expect(requested.some((file) => /aileron-latin-700-normal.*\.woff2/.test(file))).toBe(true)
  expect(requested.some((file) => /tahoma\.ttf/i.test(file))).toBe(false)
  const faces = await page.evaluate(async () => {
    await document.fonts.ready
    return [...document.fonts]
      .filter((face) => face.family.replace(/^["']|["']$/g, '') === 'Aileron')
      .map((face) => ({ weight: face.weight, status: face.status }))
      .sort((a, b) => a.weight.localeCompare(b.weight))
  })
  expect(faces).toEqual([
    { weight: '400', status: 'loaded' },
    { weight: '700', status: 'loaded' },
  ])
  expect(await page.evaluate(() => document.fonts.check('20px Aileron'))).toBe(true)
  expect(await page.evaluate(() => document.fonts.check('bold 20px Aileron'))).toBe(true)
  expect(errors).toEqual([])
})
