import { expect, test, waitForInput, type Page } from './fixtures'

const url = process.env.GAME_URL || 'http://127.0.0.1:8082/'

async function canvasHash(page: Page) {
  return page.locator('canvas').evaluate((canvas) => {
    const data = (canvas as HTMLCanvasElement).getContext('2d')!.getImageData(0, 0, 800, 600)
      .data
    let hash = 2166136261
    for (let i = 0; i < data.length; i += 4) {
      hash = Math.imul(hash ^ data[i], 16777619)
      hash = Math.imul(hash ^ data[i + 1], 16777619)
      hash = Math.imul(hash ^ data[i + 2], 16777619)
    }
    return hash >>> 0
  })
}

test('first visit shows the original title screen before the main menu', async ({ page }: { page: Page }) => {
  const errors: string[] = []
  const requested: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('request', (request) => requested.push(request.url()))
  await page.addInitScript(() => {
    const fills: string[] = []
    ;(window as unknown as { __fills: string[] }).__fills = fills
    const original = CanvasRenderingContext2D.prototype.fillText
    CanvasRenderingContext2D.prototype.fillText = function (text, ...args) {
      fills.push(String(text))
      return original.call(this, text, ...args)
    }
  })
  await page.goto(url)
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-screen', 'title')
  await expect(canvas).not.toHaveAttribute('data-menu')
  await expect
    .poll(() => requested.some((file) => /title1\.jpg/i.test(file)))
    .toBe(true)
  const titleHash = await canvasHash(page)
  await expect
    .poll(() =>
      page.evaluate(() => (window as unknown as { __fills: string[] }).__fills),
    )
    .toEqual(
      expect.arrayContaining([
        'Press any key to continue',
        'v.1.40',
      ]),
    )

  await page.keyboard.press('KeyA')
  await expect(canvas).toHaveAttribute('data-screen', 'menu')
  await expect(canvas).toHaveAttribute('data-menu', 'new')
  await expect.poll(() => canvasHash(page)).not.toBe(titleHash)
  expect(errors).toEqual([])
})

test('clicking the title screen starts the main menu', async ({ page }: { page: Page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(url)
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-screen', 'title')
  await canvas.click({ position: { x: 400, y: 300 } })
  await expect(canvas).toHaveAttribute('data-screen', 'menu')
  await expect(canvas).toHaveAttribute('data-menu', 'new')
  expect(errors).toEqual([])
})

test('the main menu Exit entry returns to the title screen', async ({ page }: { page: Page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(url)
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-screen', 'title')
  await page.keyboard.press('Enter')
  await expect(canvas).toHaveAttribute('data-screen', 'menu')
  await waitForInput(page)
  for (let i = 0; i < 7; i++) await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(canvas).toHaveAttribute('data-screen', 'title')
  await expect(canvas).not.toHaveAttribute('data-menu')
  expect(errors).toEqual([])
})
