import { expect, test } from '@playwright/test'
import { LightGrid, lineBlocked, playerLightColor, rgbColor } from '../web/lightgrid'
import { Projectiles, type Shooter } from '../web/weapons'
import type { Episode, Room, World } from '../web/world'

const url = process.env.GAME_URL || 'http://127.0.0.1:8082/'
let world: World
test.beforeAll(async ({ request }) => {
  world = await (await request.get(url + 'game/world.json')).json()
})

const WHITE_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4////fwAJ+wP9KobjigAAAABJRU5ErkJggg==',
  'base64',
)

function sprite() {
  const value = {
    x: 0,
    y: 0,
    width: 32,
    height: 32,
    setOrigin: () => value,
    setDepth: () => value,
    setVisible: () => value,
    setPosition: () => value,
    setFrame: () => value,
    setCrop: () => value,
    setAlpha: () => value,
    play: () => value,
    stop: () => value,
    destroy: () => value,
  }
  return value
}

function makeShots() {
  const group = { add() {} }
  const scene = {
    add: { image: sprite, sprite },
    sound: { play() {} },
  }
  const shots = new Projectiles(
    scene as never,
    world,
    () => false,
    () => {},
    () => {},
  )
  shots.group = group as never
  return shots
}

function makeLights() {
  const added: [number, number, number, number, number][] = []
  return {
    added,
    lights: {
      addDynamicLight(x: number, y: number, radius: number, color: number, duration: number) {
        added.push([x, y, radius, color, duration])
      },
    },
  }
}

const owner: Shooter = {
  body: { x: 100, y: 300, width: 32, height: 32 },
  hostile: false,
  type: 'Dwarf1',
  dir: 1,
}

test('light grid uses reference resolutions, blur, occlusion and dynamic decay', () => {
  const low = new LightGrid(0)
  const medium = new LightGrid(1)
  const high = new LightGrid(2)
  expect([low.cell, low.columns, low.rows]).toEqual([32, 26, 18])
  expect([medium.cell, medium.columns, medium.rows]).toEqual([16, 51, 35])
  expect([high.cell, high.columns, high.rows]).toEqual([8, 101, 69])

  const ambient = new LightGrid(2)
  ambient.computeStatic([10, 20, 30], [])
  expect(ambient.colorAt(50, 34)).toEqual([10, 20, 30])

  const open = new LightGrid(2)
  open.computeStatic([0, 0, 0], [[400, 272, 80, [100, 200, 50]]])
  const blocked = new LightGrid(2)
  blocked.computeStatic(
    [0, 0, 0],
    [[400, 272, 80, [100, 200, 50]]],
    (_, __, x) => x > 400,
  )
  expect(open.colorAt(50, 34)[0]).toBeGreaterThan(0)
  expect(open.colorAt(52, 34)[0]).toBeGreaterThan(0)
  expect(blocked.colorAt(52, 34)).toEqual([0, 0, 0])
  expect(blocked.colorAt(50, 34)[0]).toBeLessThan(open.colorAt(50, 34)[0])

  const dynamic = new LightGrid(2)
  dynamic.computeStatic([0, 0, 0], [])
  dynamic.addDynamicLight(400, 272, 100, 0xffffff, 2)
  expect(dynamic.colorAt(50, 34)).toEqual([255, 255, 255])
  expect(dynamic.colorAt(55, 34)).toEqual([153, 153, 153])
  dynamic.tick()
  expect(dynamic.colorAt(55, 34)).toEqual([50, 50, 50])
  dynamic.tick()
  expect(dynamic.colorAt(55, 34)).toEqual([0, 0, 0])
  expect(dynamic.dynamicCount).toBe(0)

  dynamic.addDynamicLight(400, 272, 100, 0x000000, 1)
  expect(dynamic.dynamicCount).toBe(0)
  for (let i = 0; i < 70; i++)
    dynamic.addDynamicLight(400, 272, 100, 0x123456, 10)
  expect(dynamic.dynamicCount).toBe(63)
})

test('light lines block on solid cells and player light selects the water-cell quirk', () => {
  const grid = Array(35).fill('.'.repeat(50))
  grid[10] = grid[10].slice(0, 10) + '#' + grid[10].slice(11)
  expect(lineBlocked(grid, 0, 160, 400, 160)).toBe(true)
  expect(lineBlocked(grid, 0, 152, 400, 152)).toBe(false)
  expect(playerLightColor({ grid } as Room)).toBe(0xffffff)
  grid[34] = grid[34].slice(0, 49) + '~'
  expect(playerLightColor({ grid } as Room)).toBe(0x0000c8)
  expect(rgbColor([255, 100, 0])).toBe(0xff6400)
})

test('projectiles emit weapon lights while moving and a double-radius flash on removal', () => {
  const moving = makeLights()
  const shots = makeShots()
  shots.lights = moving.lights
  expect(shots.fire(owner, { ready: 0 }, 'bt_fireball')).toBe(true)
  shots.now = 0
  const bullet = shots.shots[0]
  const movedX = Math.trunc(bullet.x + Math.cos((bullet.angle * Math.PI) / 180) * bullet.speed)
  const movedY = Math.trunc(bullet.y + Math.sin((bullet.angle * Math.PI) / 180) * bullet.speed)
  shots.tick()
  expect(moving.added).toEqual([[movedX, movedY, 120, 0xff6400, 1]])

  const flashing = makeLights()
  const hitShots = makeShots()
  hitShots.lights = flashing.lights
  expect(hitShots.fire(owner, { ready: 0 }, 'bt_charge')).toBe(true)
  const charge = hitShots.shots[0]
  charge.age = 2
  let damage = 0
  hitShots.targets = [
    {
      x: charge.x,
      y: charge.y + 16,
      width: 32,
      height: 32,
      hostile: true,
      damage() {
        damage++
      },
    },
  ]
  hitShots.now = 16
  const x = Math.trunc(charge.x)
  const y = Math.trunc(charge.y)
  hitShots.tick()
  expect(damage).toBe(1)
  expect(hitShots.shots).toHaveLength(0)
  expect(flashing.added).toEqual([[x, y, 300, 0x3232ff, 25]])
})

async function openLitRoom(
  browser: import('@playwright/test').Browser,
  options: { message?: boolean; water?: boolean } = {},
) {
  const context = await browser.newContext({ viewport: { width: 800, height: 600 } })
  const page = await context.newPage()
  await page.addInitScript(() => {
    let phaser: unknown
    Object.defineProperty(window, 'Phaser', {
      configurable: true,
      get: () => phaser,
      set: (value: { Game?: unknown }) => {
        phaser = value
        if (value?.Game && !(value.Game as { __bd2Captured?: boolean }).__bd2Captured) {
          const Original = value.Game as new (...args: unknown[]) => unknown
          function CapturedGame(...args: unknown[]) {
            const game = new Original(...args)
            ;(window as unknown as { __bd2game: unknown }).__bd2game = game
            return game
          }
          CapturedGame.prototype = Original.prototype
          Object.setPrototypeOf(CapturedGame, Original)
          ;(CapturedGame as unknown as { __bd2Captured: boolean }).__bd2Captured = true
          value.Game = CapturedGame
        }
      },
    })
  })
  await page.route('**/game/tile29.png*', (route) =>
    route.fulfill({ contentType: 'image/png', body: WHITE_PNG }),
  )
  await page.route('**/game/episode0.json', async (route) => {
    const response = await route.fetch()
    const episode: Episode = await response.json()
    const room = episode.rooms[965]
    room.mode = 1
    room.layers = []
    room.enemies = []
    room.items = []
    room.hazards = {}
    room.lights = []
    room.ambient = [0, 0, 0]
    room.background = 'tile29'
    room.clear = 0
    delete room.hiddenItems
    room.messages = options.message
      ? [{ x: 400, y: 200, text: 'Light', active: true }]
      : []
    if (options.water) room.grid[34] = room.grid[34].slice(0, 49) + '~'
    episode.start = 965
    episode.player = [395, 397]
    episode.routes = []
    episode.portals = []
    await route.fulfill({ response, json: episode })
  })
  await page.goto(url + '?episode=1&hero=1')
  await expect(page.locator('canvas')).toHaveAttribute('data-room', '965')
  await page.waitForTimeout(120)
  return { context, page }
}

function pixel(
  page: import('@playwright/test').Page,
  x: number,
  y: number,
) {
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

test('browser combines the light grid with the room and adds player and message lights', async ({
  browser,
}) => {
  const { context, page } = await openLitRoom(browser, { message: true })
  const lights = () =>
    page.evaluate(() => {
      const scene = (window as unknown as { __bd2game: { scene: { scenes: { lighting: { visible?: boolean; image: { visible: boolean }; dynamicCount: number } }[] } } }).__bd2game.scene.scenes[0]
      return {
        visible: scene.lighting.image.visible,
        count: scene.lighting.dynamicCount,
      }
    })
  await expect.poll(lights).toEqual({ visible: true, count: 2 })
  const near = await pixel(page, 330, 357)
  expect(near[0]).toBeGreaterThan(40)
  expect(near[0]).toBe(near[1])
  expect(near[1]).toBe(near[2])
  expect(near[3]).toBe(255)
  const far = await pixel(page, 700, 300)
  expect(far).toEqual([0, 0, 0, 255])
  const glow = await pixel(page, 460, 172)
  expect(glow[0]).toBeGreaterThan(20)
  expect(glow[1]).toBeGreaterThan(20)
  expect(glow[2]).toBeLessThan(glow[0] / 2)

  await page.evaluate(() => {
    const scene = (window as unknown as { __bd2game: { scene: { scenes: { episode: Episode }[] } } }).__bd2game.scene.scenes[0]
    scene.episode.rooms[965].messages[0].active = false
  })
  await expect.poll(lights).toEqual({ visible: true, count: 1 })
  await context.close()
})

test('browser uses the blue player light when only the bottom-right room cell is water', async ({
  browser,
}) => {
  const { context, page } = await openLitRoom(browser, { water: true })
  const near = await pixel(page, 330, 357)
  expect(near[0]).toBe(0)
  expect(near[1]).toBe(0)
  expect(near[2]).toBeGreaterThan(30)
  expect(near[3]).toBe(255)
  await context.close()
})
