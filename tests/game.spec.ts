import { test, expect, waitForInput } from './fixtures'
import { Hero, Level, solid } from '../web/movement'

const url = process.env.GAME_URL || 'http://127.0.0.1:8082/'
let level: Level
test.beforeAll(async ({ request }) => {
  level = await (await request.get(url + 'game/episode0.json')).json()
})

test('first visit shows the title, opens the main menu, selects a hero and starts episode one', async ({ page }) => {
  await page.goto(url)
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-screen', 'title')
  await expect(canvas).not.toHaveAttribute('data-menu')
  await page.keyboard.press('Enter')
  await expect(canvas).toHaveAttribute('data-menu', 'new')
  await expect(canvas).toHaveAttribute('data-screen', 'menu')
  await waitForInput(page)
  await page.keyboard.press('Escape')
  await expect(canvas).toHaveAttribute('data-menu', 'new')
  await expect(canvas).toHaveAttribute('data-screen', 'menu')
  await page.keyboard.press('Enter')
  await expect(canvas).toHaveAttribute('data-screen', 'episodes')
  await expect(canvas).not.toHaveAttribute('data-episode-status')
  await waitForInput(page)
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Enter')
  await expect(canvas).toHaveAttribute('data-episode-status', 'open')
  await page.waitForTimeout(150)
  // The second episode stays locked until the first one is completed.
  await page.keyboard.press('ArrowDown')
  await expect(canvas).toHaveAttribute('data-episode-status', 'locked')
  await page.keyboard.press('Enter')
  await page.waitForTimeout(150)
  expect(page.url()).not.toContain('episode=')
  await expect(canvas).toHaveAttribute('data-screen', 'episodes')
  await page.keyboard.press('ArrowUp')
  await expect(canvas).toHaveAttribute('data-episode-status', 'open')
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/[?]episode=1&hero=2/)
  await expect(canvas).toHaveAttribute('data-episode', 'Forest2')
  await expect(canvas).not.toHaveAttribute('data-menu', 'new')
})

test('Forest2 spawn, jump and landing', () => {
  const h = new Hero(level)
  h.tick(0, false)
  expect(h.y).toBe(397)
  h.tick(0, false)
  expect(h.y).toBe(399)
  for (let i = 0; i < 36; i++) h.tick(0, i === 0)
  expect(h.y).toBe(235)
  for (let i = 0; i < 33; i++) h.tick(0, false)
  expect(h.y).toBe(399)
})

test('cross both room boundaries and return', () => {
  for (const axis of [-1, 1]) {
    const h = new Hero(level)
    for (let i = 0; i < 140; i++) h.tick(axis, false)
    expect(h.room).toBe(level.start + axis)
    for (let i = 0; i < 140; i++) h.tick(-axis, false)
    expect([h.room, h.x, h.y]).toEqual([level.start, 395, 399])
  }
})

test('walking left into the Forest2 terrace climbs its one-tile steps without falling', () => {
  const h = new Hero(level)
  h.room = 966
  h.x = 500
  h.y = 431
  for (let i = 0; i < 50; i++) h.tick(-1, false)
  expect([h.room, h.y]).toEqual([966, 415])
  expect(h.x).toBeLessThan(360)
  for (let i = 0; i < 50; i++) h.tick(-1, false)
  expect([h.room, h.y]).toEqual([966, 399])
  expect(h.x).toBeGreaterThan(190)
  for (let i = 0; i < 20; i++) h.tick(-1, false)
  expect([h.room, h.y]).toEqual([966, 399])
  expect(h.x).toBeGreaterThan(130)
})

test('Forest room 1377 cannot walk into the solid edge of room 1376', async ({ request }) => {
  const forest = await (await request.get(url + 'game/episode1.json')).json()
  const h = new Hero(forest)
  h.room = 1377
  h.x = 8
  h.y = 463
  for (let i = 0; i < 80; i++) h.tick(-1, false)
  expect([h.room, h.x, h.y]).toEqual([1377, 8, 463])
})

test('framing, pickup, combat and pause menu', async ({ page }, info) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.url())
  })
  await page.goto(url + '?episode=1')
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-episode', 'Forest2')
  await expect(page.locator('#room-name')).toHaveText('Moon walk')
  const score = () =>
    canvas.evaluate((canvas) => {
      const ctx = (canvas as HTMLCanvasElement).getContext('2d')!
      return Array.from(ctx.getImageData(612, 556, 40, 20).data).reduce((a, b) => a + b, 0)
    })
  for (const [width, height, w, h] of [
    [2560, 1440, 800, 600],
    [1920, 1080, 800, 600],
    [640, 540, 640, 480],
    [840, 640, 800, 600],
  ]) {
    await page.setViewportSize({ width, height })
    await expect
      .poll(() => canvas.boundingBox())
      .toEqual({
        x: (width - w) / 2,
        y: (height - h) / 2,
        width: w,
        height: h,
      })
  }
  await page.screenshot({ path: info.outputPath('start.png') })
  const initial = await score()
  await page.keyboard.down('Control')
  await page.keyboard.down('ArrowRight')
  await page.keyboard.down('Space')
  await expect.poll(score).not.toBe(initial)
  await page.keyboard.up('Space')
  await page.keyboard.up('ArrowRight')
  await page.keyboard.up('Control')

  // Pause opens the exit menu; Options returns to it and Exit goes through top scores to the main menu.
  await page.keyboard.press('Escape')
  await expect(canvas).toHaveAttribute('data-screen', 'exit')
  await expect(page.locator('#pad')).toHaveClass(/selecting/)
  await waitForInput(page)
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(canvas).toHaveAttribute('data-screen', 'options')
  await waitForInput(page)
  await page.keyboard.press('Escape')
  await expect(canvas).toHaveAttribute('data-screen', 'exit')
  await page.screenshot({ path: info.outputPath('menu.png') })
  await waitForInput(page)
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(canvas).toHaveAttribute('data-screen', 'scores')
  await page.waitForTimeout(300)
  await page.keyboard.press('Enter')
  await expect(canvas).toHaveAttribute('data-menu', 'new')
  await expect(canvas).toHaveAttribute('data-screen', 'menu')
  await waitForInput(page)
  expect(page.url()).not.toContain('episode=')

  await page.keyboard.press('Enter')
  await expect(canvas).toHaveAttribute('data-screen', 'episodes')
  await waitForInput(page)
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Enter')
  await waitForInput(page)
  await page.keyboard.press('Enter')
  await expect(canvas).toHaveAttribute('data-episode', 'Forest2', { timeout: 12000 })
  expect(page.url()).toContain('episode=1')
  expect(page.url()).toContain('hero=2')
  expect(errors).toEqual([])
})

test('purple gem and diamond render without an opaque black background', async ({ page }) => {
  await page.route('**/game/episode0.json', async (route) => {
    const response = await route.fetch()
    const ep = await response.json()
    const room = ep.rooms[ep.start]
    room.background = 'tile29'
    room.layers = []
    room.mode = 1
    room.ambient = [255, 255, 255]
    room.lights = []
    room.enemies = []
    room.messages = []
    room.items = [
      { name: 'GemPurple', x: 400, y: 300, score: 20 },
      { name: 'DiamondPurple', x: 300, y: 300, score: 40 },
    ]
    await route.fulfill({ response, json: ep })
  })
  // Use a solid white room background so black keyed pixels are unambiguous.
  await page.route('**/game/tile29.png*', (route) =>
    route.fulfill({
      contentType: 'image/png',
      body: Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4////fwAJ+wP9KobjigAAAABJRU5ErkJggg==',
        'base64',
      ),
    }),
  )
  await page.goto(url + '?episode=1&hero=1')
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-room', '965')
  const pixel = (x: number, y: number) =>
    canvas.evaluate(
      (canvas, [x, y]) =>
        Array.from((canvas as HTMLCanvasElement).getContext('2d')!.getImageData(x, y, 1, 1).data),
      [x, y],
    )
  await expect.poll(() => pixel(393, 293)).toEqual([255, 255, 255, 255])
  await expect.poll(() => pixel(285, 285)).toEqual([255, 255, 255, 255])
  await expect.poll(() => pixel(400, 300)).not.toEqual([255, 255, 255, 255])
})

test('support opens the official tavern without loading its media in the game', async ({ page }) => {
  const media: string[] = []
  page.on('request', request => {
    if (/\/support\/|tavern|\.mp4/i.test(request.url())) media.push(request.url())
  })
  await page.goto(url + '?episode=1&beer=1&mode=video')
  await expect(page.locator('canvas')).toHaveAttribute('data-episode', 'Forest2')
  const link = page.locator('.guide .support')
  await expect(link).toBeVisible()
  await expect(link).toHaveAttribute('href', 'https://bravedwarves.com/support/')
  await expect(link).toHaveAttribute('target', '_blank')
  await expect(link).toHaveAttribute('rel', 'noopener noreferrer')
  expect(media).toEqual([])
})

test('all episodes load from the release image', async ({ page, request }) => {
  test.setTimeout(180000)
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.url())
  })
  const { episodes } = await (await request.get(url + 'game/world.json')).json()
  expect(episodes).toHaveLength(26)
  let count = 0
  for (const [i, ep] of episodes.entries()) {
    await page.goto(url + '?episode=' + (i + 1) + '&hero=' + (1 + (i % 2)))
    await expect(page.locator('canvas')).toHaveAttribute('data-episode', ep.name, { timeout: 10000 })
    await page.waitForFunction(() => document.querySelector('canvas')?.dataset.room)
    count += ep.count
    expect(errors).toEqual([])
  }
  expect(count).toBe(2738)
  for (const path of ['bd2-web-original/archive/BD2.dat', 'tools/export.py', 'package.json']) {
    expect((await request.get(url + path)).status()).toBe(404)
  }
})

test('Forest2 falling at room 164 lands on the solid top of room 244', () => {
  const h = new Hero(level)
  h.room = 164
  h.x = 727
  h.y = 500
  for (let i = 0; i < 80; i++) h.tick(0, false)
  expect([h.room, h.y]).toEqual([164, 543])
})

test('Castle room 699 cannot jump into the solid ceiling of room 619', async ({ request }) => {
  const castle = await (await request.get(url + 'game/episode5.json')).json()
  const h = new Hero(castle)
  h.room = 699
  h.x = 120
  h.y = 95
  for (let i = 0; i < 60; i++) {
    h.tick(0, i === 0)
    expect(h.room).toBe(699)
    expect(solid(castle.rooms[h.room].grid[Math.floor(h.y / 16)]?.[Math.floor(h.x / 16)])).toBe(false)
  }
  expect(h.y).toBe(95)
})
