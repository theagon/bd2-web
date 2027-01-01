import { test, expect, type Page } from './fixtures'
import type { Episode, Room } from '../web/world'
import { touchedMessage, triangleWave } from '../web/messages'

const url = process.env.GAME_URL || 'http://127.0.0.1:8082/'
const WHITE_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4////fwAJ+wP9KobjigAAAABJRU5ErkJggg==',
  'base64',
)

type Message = Room['messages'][number]

async function routeRoom(page: Page, message: Message, background?: boolean) {
  const response = await page.request.get(url + 'game/episode0.json')
  const base = (await response.json()) as Episode
  const tile = base.rooms[base.start].background
  if (background) {
    await page.route('**/game/' + tile + '.png*', (route) =>
      route.fulfill({ contentType: 'image/png', body: WHITE_PNG }),
    )
  }
  await page.route('**/game/episode0.json', async (route) => {
    const res = await route.fetch()
    const episode = (await res.json()) as Episode
    const room = episode.rooms[episode.start]
    room.mode = 1
    room.ambient = [255, 255, 255]
    room.lights = []
    room.layers = []
    room.enemies = []
    room.hazards = {}
    room.items = []
    delete room.hiddenItems
    room.clear = 0
    room.messages = [message]
    await route.fulfill({ response: res, json: episode })
  })
}

async function pixel(page: Page, x: number, y: number) {
  return page.locator('canvas').evaluate(
    (canvas, [x, y]) =>
      Array.from(
        (canvas as HTMLCanvasElement)
          .getContext('2d')!
          .getImageData(x, y, 1, 1).data,
      ),
    [x, y],
  )
}

async function canvasHash(page: Page) {
  return page.locator('canvas').evaluate((canvas) => {
    const data = (canvas as HTMLCanvasElement).getContext('2d')!.getImageData(0, 0, 800, 600).data
    let hash = 2166136261
    for (let i = 0; i < data.length; i += 4) {
      hash = Math.imul(hash ^ data[i], 16777619)
      hash = Math.imul(hash ^ data[i + 1], 16777619)
      hash = Math.imul(hash ^ data[i + 2], 16777619)
    }
    return hash >>> 0
  })
}

async function scrollStats(page: Page) {
  return page.locator('canvas').evaluate((canvas) => {
    const data = (canvas as HTMLCanvasElement)
      .getContext('2d')!
      .getImageData(426, 365, 48, 80).data
    let count = 0
    let top = -1
    for (let y = 0; y < 80; y++) {
      for (let x = 0; x < 48; x++) {
        const i = (y * 48 + x) * 4
        if (data[i] !== 255 || data[i + 1] !== 255 || data[i + 2] !== 255) {
          count++
          if (top < 0) top = y
        }
      }
    }
    return { count, top }
  })
}

test('message touch bounds are exact and the scroll bobs', () => {
  const message = { x: 100, y: 100, text: '', active: true }
  expect(touchedMessage([message], 68, 68)).toBe(message)
  expect(touchedMessage([message], 68, 131)).toBe(message)
  expect(touchedMessage([message], 131, 131)).toBe(message)
  expect(touchedMessage([message], 67, 100)).toBeNull()
  expect(touchedMessage([message], 132, 100)).toBeNull()
  expect(touchedMessage([message], 100, 67)).toBeNull()
  expect(touchedMessage([message], 100, 132)).toBeNull()
  message.active = false
  expect(touchedMessage([message], 100, 100)).toBeNull()
  expect(triangleWave(0, 20)).toBe(20)
  expect(triangleWave(10, 20)).toBe(10)
  expect(triangleWave(20, 20)).toBe(0)
  expect(triangleWave(30, 20)).toBe(10)
})

test('active scroll bobs, touch opens parchment, pauses and consumes the message', async ({
  page,
}, info) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  const requested: string[] = []
  page.on('request', (request) => requested.push(request.url()))
  await routeRoom(page, { x: 450, y: 430, text: '\nCollect all golden keys\n\n<0xff0000>Red line' }, true)
  await page.goto(url + '?episode=1')
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-room', '965')
  await expect(canvas).not.toHaveAttribute('data-message')
  expect(requested.some((item) => item.includes('/game/scroll.png'))).toBe(true)

  await expect.poll(async () => (await scrollStats(page)).count).toBeGreaterThan(300)
  const first = await scrollStats(page)
  await expect.poll(async () => (await scrollStats(page)).top, { timeout: 3000 }).not.toBe(
    first.top,
  )
  await page.screenshot({ path: info.outputPath('message-active-scroll.png') })

  await page.keyboard.down('ArrowRight')
  await expect(canvas).toHaveAttribute('data-message', 'open')
  await page.keyboard.up('ArrowRight')
  await page.screenshot({ path: info.outputPath('message-open.png') })

  const parchment = await pixel(page, 400, 50)
  expect(parchment).not.toEqual([255, 255, 255, 255])

  const frozen = await canvasHash(page)
  await page.waitForTimeout(300)
  expect(await canvasHash(page)).toBe(frozen)
  await page.keyboard.down('ArrowLeft')
  await page.waitForTimeout(200)
  expect(await canvasHash(page)).toBe(frozen)
  await page.keyboard.up('ArrowLeft')
  await expect(canvas).toHaveAttribute('data-message', 'open')

  await page.keyboard.press('Escape')
  await expect(canvas).not.toHaveAttribute('data-message')
  await page.waitForTimeout(250)
  await expect(canvas).not.toHaveAttribute('data-message')
  expect(errors).toEqual([])
})

test('fire closes the message and it stays consumed', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await routeRoom(page, { x: 400, y: 430, text: 'Spawn message' })
  await page.goto(url + '?episode=1')
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-message', 'open')
  await page.keyboard.press('ControlLeft')
  await expect(canvas).not.toHaveAttribute('data-message')
  await page.waitForTimeout(250)
  await expect(canvas).not.toHaveAttribute('data-message')
  expect(errors).toEqual([])
})

test('Full Screen shows the note over the room until Continue is tapped', async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 844, height: 390 },
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 3,
  })
  const page = await context.newPage()
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await routeRoom(page, { x: 400, y: 430, text: 'Spawn message' })
  await page.goto(url + '?episode=1&touch=1')
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-message', 'open')
  await expect(page.locator('#note-text')).toHaveText('Spawn message')
  await expect(page.locator('#pad')).toBeHidden()
  await expect(page.locator('#controls-overlay')).toBeHidden()
  expect((await canvas.boundingBox())!.width).toBe(844)
  await page.locator('#close-note').tap()
  await expect(page.locator('#controls-overlay')).toBeVisible()
  await expect(canvas).not.toHaveAttribute('data-message')
  await page.waitForTimeout(250)
  await expect(canvas).not.toHaveAttribute('data-message')
  expect(errors).toEqual([])
  await context.close()
})

test('message trigger bounds include lower edges and exclude upper edges', async ({
  browser,
}) => {
  const message = (x: number, y: number) => ({ x, y, text: 'Edge' })
  const cases: Record<string, { message: Message; x: number; open: boolean }> = {
    lower: { message: message(432, 431), x: 400, open: true },
    xInside: { message: message(432, 431), x: 420, open: true },
    xBelow: { message: message(432, 431), x: 399, open: false },
    xUpper: { message: message(432, 431), x: 464, open: false },
    yUpper: { message: message(432, 367), x: 420, open: false },
  }
  const context = await browser.newContext({ viewport: { width: 800, height: 600 } })
  for (const [name, entry] of Object.entries(cases)) {
    const page = await context.newPage()
    await page.route('**/game/episode0.json', async (route) => {
      const res = await route.fetch()
      const episode = (await res.json()) as Episode
      const room = episode.rooms[episode.start]
      room.mode = 1
      room.ambient = [255, 255, 255]
      room.lights = []
      room.layers = []
      room.enemies = []
      room.hazards = {}
      room.items = []
      delete room.hiddenItems
      room.clear = 0
      room.messages = [entry.message]
      episode.player = [entry.x, 399]
      await route.fulfill({ response: res, json: episode })
    })
    await page.goto(url + '?episode=1')
    const canvas = page.locator('canvas')
    await expect(canvas).toHaveAttribute('data-room', '965')
    if (entry.open) {
      await expect(canvas).toHaveAttribute('data-message', 'open', { timeout: 3000 })
    } else {
      await page.waitForTimeout(300)
      await expect(canvas, name).not.toHaveAttribute('data-message')
    }
    await page.close()
  }
  await context.close()
})

test('old packs without scroll still open messages', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  const scrollRequests: string[] = []
  page.on('request', (request) => {
    if (request.url().includes('/game/scroll.png')) scrollRequests.push(request.url())
  })
  await page.route('**/game/world.json', async (route) => {
    const res = await route.fetch()
    const world = await res.json()
    delete world.assets['scroll.png']
    await route.fulfill({ response: res, json: world })
  })
  await routeRoom(page, { x: 400, y: 430, text: 'Legacy pack' })
  await page.goto(url + '?episode=1')
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-message', 'open')
  await page.keyboard.press('Escape')
  await expect(canvas).not.toHaveAttribute('data-message')
  expect(scrollRequests).toEqual([])
  expect(errors).toEqual([])
})
