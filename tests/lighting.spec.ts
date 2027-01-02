import { expect, test } from './fixtures'
import { LightGrid, lineBlocked, playerLightColor, rgbColor } from '../web/lightgrid'
import {
  addFireLights,
  coronaHalfSize,
  FIRE_PALETTE,
  planLightEffects,
  staticRoomLights,
} from '../web/lightfx'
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

const CORONA_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAYAAACqaXHeAAAAlklEQVR4nO3QQRHAMADDsHX8Oacw9KiFwOezbd/Dfh2gNUAHaA3QAVoDdIDWAB2gNUAHaA3QAVoDdIDWAB2gNUAHaA3QAVoDdIDWAB2gNUAHaA3QAVoDdIDWAB2gNUAHaA3QAVoDdIDWAB2gNUAHaA3QAVoDdIDWAB2gNUAHaA3QAVoDdIDWAB2gNUAHaA3QAVoDdIB2AVU6BHwbzyZNAAAAAElFTkSuQmCC',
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

test('light metadata drives static coronas, fires and extra white fire lights', () => {
  const lights: Room['lights'] = [
    [100, 110, 200, [10, 20, 30], 1, [255, 0, 0]],
    [200, 210, 300, [0, 255, 0], 3, [0, 0, 255]],
    [300, 310, 400, [50, 60, 70], 5, [1, 2, 3]],
    [400, 410, 500, [0, 0, 0], 2, [0, 0, 0]],
    [500, 510, 600, [0, 0, 0], 4, [0, 0, 0]],
    [600, 610, 700, [0, 0, 0], 6, [0, 0, 0]],
    [700, 710, 800, [0, 0, 0]],
  ]
  const plan = planLightEffects(lights)
  expect(plan.coronas.map((corona) => [corona.type, corona.color])).toEqual([
    [1, [255, 0, 0]],
    [3, [0, 0, 255]],
    [5, [50, 60, 70]],
  ])
  expect(
    plan.fires.map((fire) => [fire.x, fire.y, fire.halfWidth, fire.halfHeight]),
  ).toEqual([
    [400, 410, 32, 32],
    [500, 510, 16, 32],
    [600, 610, 4, 16],
  ])
  expect(plan.extraLights).toEqual([
    [400, 410, 64, [255, 255, 255]],
    [500, 510, 64, [255, 255, 255]],
    [600, 610, 64, [255, 255, 255]],
  ])
  const statics = staticRoomLights(lights, plan.extraLights)
  expect(statics).toHaveLength(10)
  expect(statics.slice(7)).toEqual(plan.extraLights)

  const full = Array.from(
    { length: 31 },
    (_, i) => [i * 10, i * 10, 100, [0, 0, 0], 2, [0, 0, 0]] as Room['lights'][number],
  )
  expect(planLightEffects(full).extraLights).toEqual([])
  const almostFull = full.slice(0, 30)
  expect(planLightEffects(almostFull).extraLights).toEqual([
    [0, 0, 64, [255, 255, 255]],
  ])
  expect(planLightEffects(lights.slice(0, 1).map(([x, y, r, c]) => [x, y, r, c]))).toEqual({
    coronas: [],
    fires: [],
    extraLights: [],
  })
})

test('fire palette renders live buffer values as bright orange and yellow flames', () => {
  expect(FIRE_PALETTE[0]).toEqual([0, 0, 0])
  expect(FIRE_PALETTE[32]).toEqual([96, 24, 0])
  expect(FIRE_PALETTE[64]).toEqual([192, 88, 0])
  expect(FIRE_PALETTE[100]).toEqual([255, 160, 36])
  expect(FIRE_PALETTE[148]).toEqual([255, 255, 84])
  expect(FIRE_PALETTE[200]).toEqual([255, 255, 136])
  for (let i = 32; i <= 160; i++) {
    const [red, green, blue] = FIRE_PALETTE[i]
    expect(red).toBeGreaterThanOrEqual(96)
    expect(green).toBeGreaterThan(0)
    expect(blue).toBeLessThanOrEqual(255)
  }
})

test('type 5 coronas pulse from zero to 64 px on staggered phases', () => {
  expect([0, 1, 2, 31, 32, 33, 62, 63, 64].map((frame) => coronaHalfSize(5, 0, frame))).toEqual([
    32, 31, 30, 1, 0, 1, 30, 31, 32,
  ])
  expect(coronaHalfSize(5, 1, 1)).toBe(1)
  expect(coronaHalfSize(5, 1, 32)).toBe(32)
  expect(coronaHalfSize(1, 0, 10)).toBe(16)
  expect(coronaHalfSize(3, 0, 10)).toBe(48)
})

test('fire lights accumulate permanently in the room lights up to 31', () => {
  const lights: Room['lights'] = [
    [10, 20, 30, [0, 0, 0], 2, [0, 0, 0]],
    [40, 50, 60, [0, 0, 0], 4, [0, 0, 0]],
    [70, 80, 90, [0, 0, 0], 6, [0, 0, 0]],
    [100, 110, 120, [255, 255, 0], 1, [0, 0, 0]],
  ]
  expect(addFireLights(lights)).toBe(3)
  expect(lights.slice(4)).toEqual([
    [10, 20, 64, [255, 255, 255], 0, [0, 0, 0]],
    [40, 50, 64, [255, 255, 255], 0, [0, 0, 0]],
    [70, 80, 64, [255, 255, 255], 0, [0, 0, 0]],
  ])
  expect(lights).toHaveLength(7)
  expect(staticRoomLights(lights)).toHaveLength(7)
  expect(staticRoomLights(lights).slice(4)).toEqual([
    [10, 20, 64, [255, 255, 255]],
    [40, 50, 64, [255, 255, 255]],
    [70, 80, 64, [255, 255, 255]],
  ])

  const full = Array.from(
    { length: 30 },
    (_, i) => [i * 10, i * 10, 100, [0, 0, 0], 2, [0, 0, 0]] as Room['lights'][number],
  )
  expect(addFireLights(full)).toBe(1)
  expect(full).toHaveLength(31)
  expect(addFireLights(full)).toBe(0)
  expect(full).toHaveLength(31)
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
  options: {
    message?: boolean
    messageX?: number
    messageY?: number
    water?: boolean
    lights?: Room['lights']
    mode?: number
    ambient?: [number, number, number]
  } = {},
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
  await page.route('**/game/corona.png*', (route) =>
    route.fulfill({ contentType: 'image/png', body: CORONA_PNG }),
  )
  await page.route('**/game/world.json*', async (route) => {
    const response = await route.fetch()
    const json = await response.json()
    json.assets['corona.png'] ??= ['fixture', CORONA_PNG.length]
    await route.fulfill({ response, json })
  })
  await page.route('**/game/episode0.json', async (route) => {
    const response = await route.fetch()
    const episode: Episode = await response.json()
    const room = episode.rooms[965]
    room.mode = options.mode ?? 1
    room.layers = []
    room.enemies = []
    room.items = []
    room.hazards = {}
    room.lights = options.lights ?? []
    room.ambient = options.ambient ?? [0, 0, 0]
    room.background = 'tile29'
    room.clear = 0
    delete room.hiddenItems
    room.messages = options.message
      ? [
          {
            x: options.messageX ?? 400,
            y: options.messageY ?? 200,
            text: 'Light',
            active: true,
          },
        ]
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

test('browser renders static coronas, fire effects and white fire lights', async ({
  browser,
}) => {
  const { context, page } = await openLitRoom(browser, {
    lights: [
      [400, 272, 0, [0, 255, 0], 1, [255, 0, 0]],
      [300, 272, 0, [0, 0, 0], 3, [0, 0, 255]],
      [500, 300, 50, [0, 0, 0], 2, [255, 255, 0]],
    ],
  })
  const state = () =>
    page.evaluate(() => {
      const scene = (
        window as unknown as {
          __bd2game: {
            scene: {
              scenes: {
                lighting: {
                  effectCounts: { coronas: number; fires: number; extraLights: number }
                  effectImage: { blendMode: number; depth: number }
                  fireCanvas: HTMLCanvasElement
                  gridView: { colorAt(column: number, row: number): number[] }
                }
                textures: { get(key: string): { getSourceImage(): HTMLCanvasElement } }
              }[]
            }
          }
        }
      ).__bd2game.scene.scenes[0]
      const effectCanvas = scene.textures.get('light-effects').getSourceImage()
      const data = effectCanvas.getContext('2d')!.getImageData(0, 0, 800, 544).data
      const read = (x: number, y: number) =>
        Array.from(data.slice((y * 800 + x) * 4, (y * 800 + x) * 4 + 4))
      const firePixels = scene.lighting.fireCanvas
        .getContext('2d')!
        .getImageData(0, 0, 64, 64).data
      let fireMax = 0
      let fireBright = 0
      for (let i = 0; i < firePixels.length; i += 4) {
        fireMax = Math.max(fireMax, firePixels[i], firePixels[i + 1], firePixels[i + 2])
        if (firePixels[i] >= 200 && firePixels[i + 1] >= 80) fireBright++
      }
      return {
        counts: scene.lighting.effectCounts,
        blend: scene.lighting.effectImage.blendMode,
        depth: scene.lighting.effectImage.depth,
        red: read(400, 272),
        blue: read(300, 272),
        fireMax,
        fireBright,
        fireLight: scene.lighting.gridView.colorAt(62, 37),
      }
    })
  await expect.poll(state).toMatchObject({
    counts: { coronas: 2, fires: 1, extraLights: 1 },
    blend: 1,
    depth: -5.75,
    fireMax: expect.any(Number),
  })
  const value = await state()
  expect(value.fireMax).toBeGreaterThan(0)
  expect(value.fireBright).toBeGreaterThan(0)
  expect(value.red.slice(0, 3)).toEqual([255, 0, 0])
  expect(value.blue.slice(0, 3)).toEqual([0, 0, 255])
  expect(value.fireLight[0]).toBeGreaterThan(100)
  await context.close()
})

test('browser pulses type 5 minesShine coronas from zero to 64 px', async ({
  browser,
}) => {
  const { context, page } = await openLitRoom(browser, {
    lights: [[300, 272, 0, [0, 0, 255], 5, [0, 0, 0]]],
  })
  const result = await page.evaluate(() => {
    const scene = (
      window as unknown as {
        __bd2game: {
          scene: {
            scenes: {
              lighting: {
                drawCounter: number
                drawEffects(): void
                effectPlan: { coronas: { x: number; y: number; baseX: number; baseY: number }[] }
              }
              textures: { get(key: string): { getSourceImage(): HTMLCanvasElement } }
            }[]
          }
        }
      }
    ).__bd2game.scene.scenes[0]
    const lighting = scene.lighting
    const canvas = scene.textures.get('light-effects').getSourceImage()
    const ctx = canvas.getContext('2d')!
    const read = (x: number, y: number) => Array.from(ctx.getImageData(x, y, 1, 1).data)
    const corona = lighting.effectPlan.coronas[0]
    const random = Math.random
    try {
      Math.random = () => 20 / 32768
      corona.x = 300
      corona.y = 272
      lighting.drawCounter = 64
      lighting.drawEffects()
      const full = { center: read(300, 272), corner: read(330, 302) }
      lighting.drawCounter = 16
      lighting.drawEffects()
      const half = { center: read(300, 272), corner: read(330, 302) }
      lighting.drawCounter = 32
      lighting.drawEffects()
      const zero = { center: read(300, 272), corner: read(330, 302) }
      return { full, half, zero, x: corona.x, y: corona.y }
    } finally {
      Math.random = random
    }
  })
  expect(result.full.center.slice(0, 3)).toEqual([0, 0, 255])
  expect(result.full.corner.slice(0, 3)).toEqual([0, 0, 255])
  expect(result.half.center.slice(0, 3)).toEqual([0, 0, 255])
  expect(result.half.corner).toEqual([0, 0, 0, 0])
  expect(result.zero.center).toEqual([0, 0, 0, 0])
  expect(result.zero.corner).toEqual([0, 0, 0, 0])
  expect([result.x, result.y]).toEqual([304, 276])
  await context.close()
})

test('type 5 corona phase advances on the fixed 16 ms clock rather than render calls', async ({
  browser,
}) => {
  const { context, page } = await openLitRoom(browser, {
    lights: [[300, 272, 0, [0, 0, 255], 5, [0, 0, 0]]],
  })
  const result = await page.evaluate(() => {
    const scene = (
      window as unknown as {
        __bd2game: {
          scene: {
            scenes: {
              lighting: {
                drawCounter: number
                drawEffects(): void
                advanceDrawCounter(now: number): void
                lastEffectTime: number
                effectElapsed: number
              }
            }[]
          }
        }
      }
    ).__bd2game.scene.scenes[0]
    const lighting = scene.lighting
    lighting.drawCounter = 0
    lighting.lastEffectTime = -1
    lighting.effectElapsed = 0
    for (let i = 0; i < 5; i++) lighting.drawEffects()
    const afterDraws = lighting.drawCounter
    lighting.advanceDrawCounter(1000)
    for (let i = 0; i < 8; i++) lighting.advanceDrawCounter(1008 + i * 8)
    const afterHighRefresh = lighting.drawCounter
    for (let i = 0; i < 4; i++) lighting.advanceDrawCounter(1064 + (i + 1) * 16)
    const afterLowRefresh = lighting.drawCounter
    return { afterDraws, afterHighRefresh, afterLowRefresh }
  })
  expect(result.afterDraws).toBe(0)
  expect(result.afterHighRefresh).toBe(4)
  expect(result.afterLowRefresh).toBe(8)
  await context.close()
})

test('browser applies the multiply light grid for mode 0 rooms', async ({ browser }) => {
  const { context, page } = await openLitRoom(browser, {
    mode: 0,
    ambient: [64, 64, 64],
  })
  const visible = await page.evaluate(() => {
    const scene = (
      window as unknown as {
        __bd2game: { scene: { scenes: { lighting: { image: { visible: boolean } } }[] } }
      }
    ).__bd2game.scene.scenes[0]
    return scene.lighting.image.visible
  })
  expect(visible).toBe(true)
  const far = await pixel(page, 50, 300)
  expect(far[0]).toBeGreaterThan(40)
  expect(far[0]).toBeLessThan(120)
  expect(far[0]).toBe(far[1])
  expect(far[1]).toBe(far[2])
  expect(far[3]).toBe(255)
  await context.close()
})

test('browser accumulates permanent white lights for fires on repeated room entry', async ({
  browser,
}) => {
  const { context, page } = await openLitRoom(browser, {
    lights: [[300, 272, 40, [0, 0, 0], 2, [0, 0, 0]]],
  })
  const state = () =>
    page.evaluate(() => {
      const scene = (
        window as unknown as {
          __bd2game: {
            scene: {
              scenes: {
                episode: { rooms: Record<number, { lights: unknown[] }> }
                lighting: { effectCounts: { extraLights: number } }
                showRoom(): void
              }[]
            }
          }
        }
      ).__bd2game.scene.scenes[0]
      const room = scene.episode.rooms[965]
      return {
        length: room.lights.length,
        extra: scene.lighting.effectCounts.extraLights,
        last: room.lights.at(-1),
      }
    })
  expect(await state()).toEqual({
    length: 2,
    extra: 1,
    last: [300, 272, 64, [255, 255, 255], 0, [0, 0, 0]],
  })
  const repeated = await page.evaluate(() => {
    const state = (
      window as unknown as {
        __bd2game: {
          scene: {
            scenes: {
              episode: { rooms: Record<number, { lights: unknown[] }> }
              lighting: { effectCounts: { extraLights: number } }
              showRoom(): void
            }[]
          }
        }
      }
    ).__bd2game.scene.scenes[0]
    state.showRoom()
    state.showRoom()
    const room = state.episode.rooms[965]
    return {
      length: room.lights.length,
      extra: state.lighting.effectCounts.extraLights,
      last: room.lights.at(-1),
    }
  })
  expect(repeated).toEqual({
    length: 4,
    extra: 3,
    last: [300, 272, 64, [255, 255, 255], 0, [0, 0, 0]],
  })
  await context.close()
})

async function overlayState(page: import('@playwright/test').Page) {
  return page.evaluate(async () => {
    const game = (
      window as unknown as {
        __bd2game: {
          events: Phaser.Events.EventEmitter
          scene: {
            scenes: {
              hudPanel: { depth: number }
              hud: { depth: number }
              dialog: { depth: number; visible: boolean }
              uiImage: { depth: number; visible: boolean }
              lighting: { overlayImage: { visible: boolean } }
              screen: string
              openMessage: string | null
            }[]
          }
        }
      }
    ).__bd2game
    // Input changes overlay visibility before Phaser paints the new pixels.
    await new Promise<void>((resolve) => game.events.once('postrender', () => resolve()))
    const scene = game.scene.scenes[0]
    return {
      panelDepth: scene.hudPanel.depth,
      hudDepth: scene.hud.depth,
      dialogDepth: scene.dialog.depth,
      dialogVisible: scene.dialog.visible,
      uiDepth: scene.uiImage.depth,
      uiVisible: scene.uiImage.visible,
      pauseLights: scene.lighting.overlayImage.visible,
      screen: scene.screen,
      message: scene.openMessage !== null,
    }
  })
}

test('browser redraws the light grid under exit, dialog and message overlays but not the map', async ({
  browser,
}) => {
  const { context, page } = await openLitRoom(browser, { ambient: [128, 128, 128] })
  const lit = await pixel(page, 50, 300)
  expect(lit[0]).toBeGreaterThan(100)
  expect(lit[0]).toBeLessThan(160)

  await page.keyboard.press('Escape')
  await expect(page.locator('canvas')).toHaveAttribute('data-screen', 'exit')
  await expect.poll(() => overlayState(page)).toMatchObject({
    uiDepth: 90,
    uiVisible: true,
    pauseLights: true,
    panelDepth: 99,
    hudDepth: 100,
    dialogDepth: 95,
  })
  const exitPixel = await pixel(page, 50, 300)
  expect(exitPixel[0]).toBeGreaterThan(40)
  expect(exitPixel[0]).toBeLessThan(90)
  expect(await pixel(page, 50, 300)).toEqual(exitPixel)

  await page.waitForTimeout(200)
  await page.keyboard.press('Escape')
  await expect(page.locator('canvas')).not.toHaveAttribute('data-screen')
  await expect.poll(() => overlayState(page)).toMatchObject({
    uiVisible: false,
    pauseLights: false,
  })

  const mapPanel = await page.evaluate(async () => {
    const canvas = document.querySelector('canvas') as HTMLCanvasElement
    const img = new Image()
    img.src = '/game/panel.png'
    await img.decode()
    const expected = document.createElement('canvas')
    expected.width = 800
    expected.height = 114
    const ref = expected.getContext('2d')!
    ref.drawImage(img, 0, 0)
    const wanted = Array.from(ref.getImageData(750, 0, 1, 1).data)
    return { wanted }
  })
  await page.keyboard.press('Tab')
  await expect(page.locator('canvas')).toHaveAttribute('data-screen', 'map')
  await expect.poll(() => overlayState(page)).toMatchObject({
    uiDepth: 90,
    pauseLights: false,
    panelDepth: 99,
  })
  const mapPixel = await pixel(page, 750, 486)
  expect(mapPixel.slice(0, 3)).toEqual(mapPanel.wanted.slice(0, 3))
  await page.keyboard.press('Tab')
  await expect(page.locator('canvas')).not.toHaveAttribute('data-screen')

  await page.keyboard.press('s')
  await expect.poll(() => overlayState(page)).toMatchObject({
    dialogVisible: true,
    dialogDepth: 95,
    pauseLights: true,
    panelDepth: 99,
    hudDepth: 100,
  })
  const dialogPixel = await pixel(page, 50, 300)
  expect(dialogPixel[0]).toBeGreaterThan(40)
  expect(dialogPixel[0]).toBeLessThan(90)
  await page.waitForTimeout(200)
  await page.keyboard.press('Escape')
  await expect.poll(() => overlayState(page)).toMatchObject({
    dialogVisible: false,
    pauseLights: false,
  })
  await context.close()
})

test('browser redraws the light grid under an open message and keeps HUD above it', async ({
  browser,
}) => {
  const { context, page } = await openLitRoom(browser, {
    ambient: [128, 128, 128],
    message: true,
    messageX: 400,
    messageY: 397,
  })
  await expect(page.locator('canvas')).toHaveAttribute('data-message', 'open')
  await expect.poll(() => overlayState(page)).toMatchObject({
    uiDepth: 90,
    uiVisible: true,
    pauseLights: true,
    panelDepth: 99,
    hudDepth: 100,
    message: true,
  })
  const shaded = await pixel(page, 50, 300)
  expect(shaded[0]).toBeGreaterThan(40)
  expect(shaded[0]).toBeLessThan(90)
  await page.keyboard.press('Escape')
  await expect(page.locator('canvas')).not.toHaveAttribute('data-message')
  await expect.poll(() => overlayState(page)).toMatchObject({
    uiVisible: false,
    pauseLights: false,
  })
  const restored = await pixel(page, 50, 300)
  expect(restored[0]).toBeGreaterThan(100)
  expect(restored[0]).toBeLessThan(160)
  await context.close()
})

test('browser redraws corona effects every rendered frame while paused and freezes fire', async ({
  browser,
}) => {
  const { context, page } = await openLitRoom(browser, {
    ambient: [32, 32, 32],
    lights: [
      [300, 272, 0, [0, 0, 255], 1, [255, 0, 0]],
      [400, 320, 40, [0, 0, 0], 2, [255, 255, 0]],
    ],
  })
  await page.keyboard.press('Escape')
  await expect(page.locator('canvas')).toHaveAttribute('data-screen', 'exit')
  await page.waitForTimeout(120)
  const samples = await page.evaluate(async () => {
    const scene = (
      window as unknown as {
        __bd2game: {
          scene: {
            scenes: {
              lighting: {
                drawCounter: number
                fireBuffer: Uint8Array
              }
              textures: { get(key: string): { getSourceImage(): HTMLCanvasElement } }
            }[]
          }
        }
      }
    ).__bd2game.scene.scenes[0]
    const lighting = scene.lighting
    const canvas = scene.textures.get('light-effects').getSourceImage()
    const context = canvas.getContext('2d')!
    const hash = (data: Uint8ClampedArray | Uint8Array) => {
      let value = 2166136261
      for (let i = 0; i < data.length; i++) {
        value = Math.imul(value ^ data[i], 16777619)
      }
      return value >>> 0
    }
    const random = Math.random
    let calls = 0
    Math.random = () => (calls++ % 2 === 0 ? 0.1 : 0.9)
    const read = () => ({
      counter: lighting.drawCounter,
      effect: hash(context.getImageData(0, 0, 800, 544).data),
      fire: hash(lighting.fireBuffer),
    })
    const result: ReturnType<typeof read>[] = []
    try {
      for (let i = 0; i < 6; i++) {
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
        result.push(read())
      }
    } finally {
      Math.random = random
    }
    return result
  })
  expect(samples.at(-1)!.counter).toBeGreaterThanOrEqual(samples[0].counter + 4)
  expect(new Set(samples.map((sample) => sample.effect)).size).toBeGreaterThan(1)
  expect(new Set(samples.map((sample) => sample.fire)).size).toBe(1)
  await context.close()
})

test('browser message-open grid excludes fresh player and message lights', async ({
  browser,
}) => {
  const { context, page } = await openLitRoom(browser, {
    ambient: [128, 128, 128],
    message: true,
    messageX: 400,
    messageY: 397,
  })
  await expect(page.locator('canvas')).toHaveAttribute('data-message', 'open')
  const state = await page.evaluate(() => {
    const scene = (
      window as unknown as {
        __bd2game: {
          scene: {
            scenes: {
              lighting: {
                dynamicCount: number
                overlayImage: { visible: boolean }
                gridView: { colorAt(column: number, row: number): number[] }
              }
            }[]
          }
        }
      }
    ).__bd2game.scene.scenes[0]
    return {
      count: scene.lighting.dynamicCount,
      overlay: scene.lighting.overlayImage.visible,
      near: scene.lighting.gridView.colorAt(49, 45),
    }
  })
  expect(state).toEqual({
    count: 0,
    overlay: true,
    near: [128, 128, 128],
  })
  await context.close()
})
