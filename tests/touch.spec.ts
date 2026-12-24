import { test, expect } from '@playwright/test'

const url = process.env.GAME_URL || 'http://127.0.0.1:8082/'
test.use({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 3 })

test('phone controls stay outside the playfield in either orientation', async ({ page }) => {
  await page.goto(url + '?episode=1')
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-room', '965')
  await expect(page.locator('.guide')).toBeHidden()
  expect(await canvas.boundingBox()).toMatchObject({ width: 448, height: 336 })
  for (const [width, height] of [
    [844, 390],
    [844, 320],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height })
    const game = (await canvas.boundingBox())!
    expect(game.width / game.height).toBeCloseTo(4 / 3, 2)
    for (const control of await page.locator('#pad button:visible,#fullscreen:visible').all()) {
      const box = (await control.boundingBox())!
      expect(box.x >= 0 && box.y >= 0 && box.x + box.width <= width && box.y + box.height <= height).toBe(
        true,
      )
      expect(
        box.x + box.width <= game.x - 6 ||
          box.x >= game.x + game.width + 6 ||
          box.y + box.height <= game.y - 6 ||
          box.y >= game.y + game.height + 6,
      ).toBe(true)
    }
  }
})

test('two fingers, independent release, room transition, cancel and menu', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(url + '?episode=1')
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-room', '965')
  const client = await page.context().newCDPSession(page)
  const point = async (selector: string, id: number) => {
    const b = (await page.locator(selector).boundingBox())!
    return { id, x: b.x + b.width / 2, y: b.y + b.height / 2 }
  }
  const right = await point('[data-code="ArrowRight"]', 1)
  const jump = await point('#jump', 2)
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [right] })
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [right, jump] })
  await expect(page.locator('#pad .pressed')).toHaveCount(2)
  await page.waitForTimeout(140)
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [jump] })
  await expect(page.locator('#pad .pressed')).toHaveCount(1)
  await expect(canvas).toHaveAttribute('data-room', '966', { timeout: 6000 })
  await client.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] })
  await expect(page.locator('#pad .pressed')).toHaveCount(0)
  await page.locator('#pause').tap()
  await expect(page.locator('#attack')).toHaveText('OK')
  const support = page.locator('#pad .support')
  await expect(support).toBeVisible()
  await expect(support).toHaveAttribute('href', 'https://bravedwarves.com/support/')
  await page.locator('#jump').tap()
  await expect(support).toBeHidden()
  await expect(page.locator('#attack')).toHaveText('Attack')
  await expect(page.locator('#pad')).not.toHaveClass(/selecting/)

  // Pause returns to the game, then Exit to main menu reloads the menu.
  await page.locator('#pause').tap()
  await expect(page.locator('#pad')).toHaveClass(/selecting/)
  await page.locator('#attack').tap()
  await expect(page.locator('#pad')).not.toHaveClass(/selecting/)
  await page.locator('#pause').tap()
  await expect(page.locator('#pad')).toHaveClass(/selecting/)
  for (let i = 0; i < 4; i++) await page.locator('#dpad [data-code="ArrowDown"]').tap()
  await page.locator('#attack').tap()
  await expect(canvas).toHaveAttribute('data-menu', 'new')
  await expect(canvas).toHaveAttribute('data-screen', 'menu')
  expect(new URL(page.url()).searchParams.get('touch')).toBe('1')

  await page.locator('#attack').tap()
  await page.locator('#dpad [data-code="ArrowRight"]').tap()
  await page.locator('#attack').tap()
  await page.locator('#attack').tap()
  await expect(canvas).toHaveAttribute('data-episode', 'Forest2', { timeout: 12000 })
  expect(page.url()).toContain('episode=1')
  expect(page.url()).toContain('hero=2')
  expect(page.url()).toContain('touch=1')
  expect(errors).toEqual([])
})

test('canceling Load Game on a phone returns to the title menu', async ({ page }) => {
  await page.goto(url)
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-menu', 'new')
  const box = (await canvas.boundingBox())!
  await page.touchscreen.tap(box.x + box.width * 413 / 800, box.y + box.height * 335 / 600)
  await expect(canvas).toHaveAttribute('data-menu-load', 'true')
  await page.locator('#jump').tap()
  await expect(canvas).not.toHaveAttribute('data-menu-load')
  await expect(canvas).toHaveAttribute('data-menu', 'new')
  await expect(page.locator('#attack')).toHaveText('OK')
  await page.locator('#attack').tap()
  await page.locator('#attack').tap()
  await page.locator('#attack').tap()
  await expect(page).toHaveURL(/[?]episode=1&hero=1/)
})

test('first phone visit opens the New Game menu and starts the chosen episode', async ({ page }) => {
  await page.goto(url + '?touch=1')
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-menu', 'new')
  await expect(page.locator('#attack')).toHaveText('OK')
  await expect(page.locator('#map')).toBeHidden()
  await page.locator('#attack').tap()
  await page.locator('[data-code="ArrowRight"]').tap()
  await page.locator('#attack').tap()
  await page.locator('#attack').tap()
  await expect(page).toHaveURL(/[?]episode=1&hero=2&touch=1/)
  await expect(canvas).toHaveAttribute('data-episode', 'Forest2')
  await expect(canvas).not.toHaveAttribute('data-menu', 'new')
})

test('touch map button stays outside the playfield, hides in menus and toggles the map', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(url + '?touch=1')
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-screen', 'menu')
  const map = page.locator('#map')
  await expect(map).toBeHidden()
  await page.locator('#attack').tap()
  await expect(canvas).toHaveAttribute('data-screen', 'episodes')
  await expect(map).toBeHidden()
  await page.locator('#dpad [data-code="ArrowRight"]').tap()
  await page.locator('#attack').tap()
  await page.locator('#attack').tap()
  await expect(page).toHaveURL(/episode=1&hero=2&touch=1/)
  await expect(canvas).toHaveAttribute('data-room', '965', { timeout: 12000 })
  await expect(map).toBeVisible()
  await expect(map).toHaveAttribute('aria-label', 'Show map')
  const game = (await canvas.boundingBox())!
  const box = (await map.boundingBox())!
  expect(
    box.x + box.width <= game.x - 6 ||
      box.x >= game.x + game.width + 6 ||
      box.y + box.height <= game.y - 6 ||
      box.y >= game.y + game.height + 6,
  ).toBe(true)
  await map.tap()
  await expect(canvas).toHaveAttribute('data-screen', 'map')
  await expect(map).toBeVisible()
  await map.tap()
  await expect(canvas).not.toHaveAttribute('data-screen')
  await page.locator('#pause').tap()
  await expect(canvas).toHaveAttribute('data-screen', 'exit')
  await expect(map).toBeHidden()
  await page.locator('#attack').tap()
  await expect(canvas).not.toHaveAttribute('data-screen')
  await expect(map).toBeVisible()
  expect(errors).toEqual([])
})
