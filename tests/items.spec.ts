import { expect, test } from './fixtures'
import {
  advanceItemAnimator,
  createItemAnimator,
  itemAnimatorEvent,
  itemAnimatorFrame,
  itemBob,
  itemDefinition,
  itemSparklePoint,
  triangleWave,
} from '../web/items'
import type { Episode } from '../web/world'

const url = process.env.GAME_URL || 'http://127.0.0.1:8082/'

test('items bob with the original triangle wave and fall back for v1 packs', () => {
  expect(triangleWave(0, 50)).toBe(50)
  expect(triangleWave(10, 50)).toBe(40)
  expect(triangleWave(50, 50)).toBe(0)
  expect(triangleWave(60, 50)).toBe(10)
  expect(triangleWave(10, 0)).toBe(0)
  expect(itemBob(0, 0, 5)).toBe(10)
  expect(itemBob(10, 0, 5)).toBe(8)
  expect(itemBob(0, 3, 2)).toBe(11)
  expect(itemBob(10, 0, 0)).toBe(0)
  expect(itemDefinition(undefined, 'DiamondRed')).toEqual({ fly: 5, shine: 0 })
  expect(itemDefinition(undefined, 'GemWhite')).toEqual({ fly: 2, shine: 0 })
  expect(itemDefinition(undefined, 'KeyMain')).toEqual({ fly: 5, shine: 32 })
  expect(itemDefinition(undefined, 'SilverCoin')).toEqual({ fly: 0, shine: 128 })
  expect(itemDefinition(undefined, 'Unknown')).toEqual({ fly: 0, shine: 0 })
  expect(
    itemDefinition({ items: { diamondred: { fly: 9, shine: 7 } } }, 'DiamondRed'),
  ).toEqual({ fly: 9, shine: 7 })
})

test('item sparkles follow the original slot phase and frame bounds', () => {
  const world = { items: { silvercoin: { fly: 0, shine: 32 } }, clips: { SilverCoin: { width: 32, height: 48 } } }
  const item = { name: 'SilverCoin', x: 100, y: 200, slot: 3 }
  expect(itemSparklePoint(world, { ...item, name: 'GoldCoin' }, 3, () => 0)).toBeNull()
  expect(itemSparklePoint(world, item, 3, () => 0)).toBeNull()
  expect(itemSparklePoint(world, item, 28, () => 0)).toBeNull()
  expect(itemSparklePoint(world, item, 29, () => 0)).toEqual({ x: 92, y: 188 })
  expect(itemSparklePoint(world, item, 29, () => 0.99)).toEqual({ x: 100, y: 204 })
})

test('item animators advance on fixed 16 ms ticks and expose frame events', () => {
  const animator = createItemAnimator([
    [0, 64, 'closeteleport'],
    [1, 64, 'openteleport'],
    [2, 0, ''],
  ])
  advanceItemAnimator(animator)
  expect(itemAnimatorFrame(animator)).toBe(0)
  expect(itemAnimatorEvent(animator)).toBe('closeteleport')
  for (let i = 0; i < 3; i++) advanceItemAnimator(animator)
  expect(itemAnimatorFrame(animator)).toBe(0)
  advanceItemAnimator(animator)
  expect(itemAnimatorFrame(animator)).toBe(1)
  expect(itemAnimatorEvent(animator)).toBe('openteleport')
  for (let i = 0; i < 4; i++) advanceItemAnimator(animator)
  expect(itemAnimatorFrame(animator)).toBe(2)
  expect(itemAnimatorEvent(animator)).toBe('')
  advanceItemAnimator(animator)
  expect(itemAnimatorFrame(animator)).toBe(0)
  expect(itemAnimatorEvent(animator)).toBe('closeteleport')
  const empty = createItemAnimator([])
  advanceItemAnimator(empty)
  advanceItemAnimator(empty)
  expect(itemAnimatorFrame(empty)).toBe(0)
  expect(itemAnimatorEvent(empty)).toBe('')
})

test('browser shares item animation phases and freezes Phaser animations during pause overlays', async ({
  browser,
}) => {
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
  await page.route('**/game/episode0.json', async (route) => {
    const response = await route.fetch()
    const episode = (await response.json()) as Episode
    const room = episode.rooms[965]
    room.mode = 1
    room.ambient = [255, 255, 255]
    room.lights = []
    room.layers = []
    room.enemies = []
    room.hazards = {}
    room.messages = [{ x: 450, y: 397, text: 'Pause', active: true }]
    room.items = [
      { name: 'SilverCoin', x: 330, y: 300, score: 10 },
      { name: 'SilverCoin', x: 500, y: 300, score: 10 },
    ]
    delete room.hiddenItems
    room.clear = 0
    episode.start = 965
    episode.player = [395, 397]
    episode.portals = []
    episode.routes = []
    await route.fulfill({ response, json: episode })
  })
  await page.goto(url + '?episode=1&hero=1')
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-room', '965')
  const snapshot = () =>
    page.evaluate(() => {
      const state = (
        window as unknown as {
          __bd2game: {
            scene: {
              scenes: {
                itemSprites: Map<{ name: string }, { frame: { name: string } }>
                player: { frame: { name: string } }
                anims: { paused: boolean }
                dialog: { visible: boolean }
                frameCounter: number
              }[]
            }
          }
        }
      ).__bd2game.scene.scenes[0]
      const coins = [...state.itemSprites.entries()]
        .filter(([item]) => item.name === 'SilverCoin')
        .map(([, sprite]) => String(sprite.frame.name))
      return {
        coins,
        player: String(state.player.frame.name),
        paused: state.anims.paused,
        dialog: state.dialog.visible,
        frameCounter: state.frameCounter,
      }
    })

  const observed = new Set<string>()
  for (let i = 0; i < 16 && observed.size < 2; i++) {
    const value = await snapshot()
    expect(value.coins).toHaveLength(2)
    expect(value.coins[0]).toBe(value.coins[1])
    observed.add(value.coins[0])
    if (observed.size < 2) await page.waitForTimeout(30)
  }
  expect(observed.size).toBeGreaterThan(1)

  await page.keyboard.down('ArrowRight')
  await expect(canvas).toHaveAttribute('data-message', 'open', { timeout: 3000 })
  await page.keyboard.up('ArrowRight')
  const messageBefore = await snapshot()
  expect(messageBefore.paused).toBe(true)
  await page.waitForTimeout(300)
  const messageAfter = await snapshot()
  expect(messageAfter).toMatchObject({
    coins: messageBefore.coins,
    player: messageBefore.player,
    paused: true,
    frameCounter: messageBefore.frameCounter,
  })
  await page.keyboard.press('Escape')
  await expect(canvas).not.toHaveAttribute('data-message')
  await expect
    .poll(async () => (await snapshot()).coins.join())
    .not.toBe(messageAfter.coins.join())

  await page.keyboard.press('Tab')
  await expect(canvas).toHaveAttribute('data-screen', 'map')
  const mapBefore = await snapshot()
  expect(mapBefore.paused).toBe(true)
  await page.waitForTimeout(250)
  const mapAfter = await snapshot()
  expect(mapAfter).toMatchObject({
    coins: mapBefore.coins,
    player: mapBefore.player,
    paused: true,
    frameCounter: mapBefore.frameCounter,
  })
  await page.keyboard.press('Tab')
  await expect(canvas).not.toHaveAttribute('data-screen')
  await expect
    .poll(async () => (await snapshot()).paused)
    .toBe(false)

  await page.keyboard.press('Escape')
  await expect(canvas).toHaveAttribute('data-screen', 'exit')
  const exitBefore = await snapshot()
  expect(exitBefore.paused).toBe(true)
  await page.waitForTimeout(250)
  const exitAfter = await snapshot()
  expect(exitAfter).toMatchObject({
    coins: exitBefore.coins,
    player: exitBefore.player,
    paused: true,
    frameCounter: exitBefore.frameCounter,
  })
  await page.keyboard.press('Escape')
  await expect(canvas).not.toHaveAttribute('data-screen')

  await page.keyboard.press('s')
  await expect.poll(async () => (await snapshot()).dialog).toBe(true)
  const dialogBefore = await snapshot()
  expect(dialogBefore.paused).toBe(true)
  await page.waitForTimeout(250)
  const dialogAfter = await snapshot()
  expect(dialogAfter).toMatchObject({
    coins: dialogBefore.coins,
    player: dialogBefore.player,
    paused: true,
    frameCounter: dialogBefore.frameCounter,
  })
  await page.keyboard.press('Escape')
  await expect.poll(async () => (await snapshot()).dialog).toBe(false)
  await expect
    .poll(async () => (await snapshot()).coins.join())
    .not.toBe(dialogAfter.coins.join())
  await context.close()
})

test('browser runs portal animation events on global ticks and pauses them with overlays', async ({
  browser,
}) => {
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
  await page.route('**/game/world.json', async (route) => {
    const response = await route.fetch()
    const world = await response.json()
    world.clips.Teleport.timeline.goleft = [
      [0, 400, 'closeteleport'],
      [1, 1000, 'openteleport'],
    ]
    await route.fulfill({ response, json: world })
  })
  await page.route('**/game/episode0.json', async (route) => {
    const response = await route.fetch()
    const episode = (await response.json()) as Episode
    const room = episode.rooms[965]
    room.mode = 1
    room.ambient = [255, 255, 255]
    room.lights = []
    room.layers = []
    room.enemies = []
    room.hazards = {}
    room.messages = []
    room.items = [{ name: 'Teleport', x: 310, y: 350, score: 0 }]
    delete room.hiddenItems
    room.clear = 0
    episode.start = 965
    episode.player = [395, 397]
    episode.portals = [
      { id: 1, room: 965, x: 280, y: 340, disabled: false, dest: 0, kind: 1 },
    ]
    await route.fulfill({ response, json: episode })
  })
  await page.goto(url + '?episode=1&hero=1')
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-room', '965')
  const portalState = () =>
    page.evaluate(() => {
      const state = (
        window as unknown as {
          __bd2game: {
            scene: {
              scenes: {
                episode: {
                  portals: { disabled: boolean }[]
                  rooms: Record<number, { items: { name: string }[] }>
                }
                itemSprites: Map<{ name: string }, { frame: { name: string } }>
                anims: { paused: boolean }
              }[]
            }
          }
        }
      ).__bd2game.scene.scenes[0]
      const door = [...state.itemSprites.entries()].find(([item]) => item.name === 'Teleport')
      return {
        disabled: state.episode.portals[0].disabled,
        frame: door ? String(door[1].frame.name) : null,
        paused: state.anims.paused,
      }
    })
  await expect.poll(async () => (await portalState()).disabled).toBe(true)
  await expect.poll(async () => (await portalState()).disabled, { timeout: 2000 }).toBe(false)
  await page.keyboard.press('Escape')
  await expect(canvas).toHaveAttribute('data-screen', 'exit')
  const frozen = await portalState()
  expect(frozen).toMatchObject({ disabled: false, frame: '1', paused: true })
  await page.waitForTimeout(1200)
  expect(await portalState()).toMatchObject({
    disabled: false,
    frame: '1',
    paused: true,
  })
  await page.keyboard.press('Escape')
  await expect(canvas).not.toHaveAttribute('data-screen')
  await expect
    .poll(async () => (await portalState()).disabled, { timeout: 3000, intervals: [50] })
    .toBe(true)
  await context.close()
})
