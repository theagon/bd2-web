import { expect, openMenu, test, waitForInput, type Page } from './fixtures'
import { Inventory, Shop, type Product } from '../web/shop'
import type { SampleAudio } from '../web/sound'
import type { Episode, World } from '../web/world'

const url = process.env.GAME_URL || 'http://127.0.0.1:8082/'

function fakeShopScene(world: World) {
  const texture = () => {
    const context = {
      font: '',
      textAlign: 'left',
      textBaseline: 'alphabetic',
      fillStyle: '',
      measureText: (text: string) => ({ width: text.length * 10 }),
      save() {},
      restore() {},
      fillText() {},
      clearRect() {},
      drawImage() {},
    }
    return { context, refresh() {} }
  }
  const container = () => {
    const value = {
      visible: false,
      depth: 0,
      setVisible(visible: boolean) {
        value.visible = visible
        return value
      },
      setDepth(depth: number) {
        value.depth = depth
        return value
      },
      add() {
        return value
      },
      removeAll() {},
    }
    return value
  }
  const sprite = () => {
    const value = {
      x: 0,
      visible: false,
      anims: { currentFrame: { index: 1 }, isPlaying: false },
      setOrigin() {
        return value
      },
      setInteractive() {
        return value
      },
      on() {
        return value
      },
      play() {
        return value
      },
      stop() {
        return value
      },
      setFrame() {
        return value
      },
      setVisible(visible: boolean) {
        value.visible = visible
        return value
      },
      setTexture() {
        return value
      },
      setPosition(x: number, y: number) {
        value.x = x
        value.y = y
        return value
      },
    }
    return value
  }
  const image = (x: number, y: number, key: string) => {
    const value = {
      x,
      y,
      key,
      setOrigin() {
        return value
      },
      setInteractive() {
        return value
      },
      on() {
        return value
      },
    }
    return value
  }
  return {
    scene: {
      cache: { json: { get: () => world } },
      add: { container, sprite, image, rectangle: image },
      textures: { exists: () => false, remove() {}, createCanvas: texture },
      sound: { play() {} },
      time: { now: 1000 },
      game: { canvas: { dataset: {} as Record<string, string> } },
    },
  }
}

function fakeWorld(): World {
  return {
    goods: [
      {
        name: 'WeaponFireball',
        title: 'Fireball',
        price: 100,
        hero: 0,
        weapon: 'bt_fireball',
        quantity: 100,
        time: 0,
      },
      {
        name: 'Ring1',
        title: 'Ring of Bravery',
        price: 200,
        hero: 0,
        weapon: '',
        quantity: 0,
        time: 60,
      },
    ] as Product[],
    arsenal: {},
    clips: {},
    strings: {},
    samples: {},
    episodes: [],
    defaults: {},
    assets: {},
  }
}

function captureAudio(soundVolume = 50, musicVolume = 25) {
  const calls: [string, number | undefined, number | undefined][] = []
  const audio: SampleAudio = {
    soundVolume: () => soundVolume,
    musicVolume: () => musicVolume,
    play: (name, volume, pan) => {
      calls.push([name, volume, pan])
    },
  }
  return { calls, audio }
}

test('shop ambience uses the original sound volume modulus and right-hand pan range', () => {
  const world = fakeWorld()
  const { scene } = fakeShopScene(world)
  const { calls, audio } = captureAudio()
  const inv = new Inventory(1, world.goods)
  inv.score = 1000
  const shop = new Shop(
    scene as never,
    inv,
    () => {},
    () => {},
    () => {},
    () => {},
    () => 0,
    audio,
  )
  const internal = shop as unknown as { nextWave: number; phase: string }
  const random = Math.random
  Math.random = () => 0.75
  try {
    shop.open()
    internal.nextWave = 0
    shop.update(0)
    expect(calls).toEqual([['shop.wave', 26, 76]])
    internal.nextWave = 0
    shop.update(0)
    internal.nextWave = 0
    shop.update(0)
    expect(calls).toEqual([
      ['shop.wave', 26, 76],
      ['shop.wave', 26, 76],
      ['shop.wave', 26, 76],
      ['shop.gulls', 26, 76],
    ])
    calls.length = 0
    internal.phase = 'buy'
    shop.key('ArrowRight', false)
    shop.key('Enter', false)
    shop.key('KeyC', false)
    expect(calls).toEqual([
      ['shop.cash', 25, 50],
      ['shop.chain', 25, 50],
    ])
  } finally {
    Math.random = random
  }
})

test('shop ambience stays silent when the sound volume is zero', () => {
  const world = fakeWorld()
  const { scene } = fakeShopScene(world)
  const { calls, audio } = captureAudio(0, 25)
  const inv = new Inventory(1, world.goods)
  const shop = new Shop(
    scene as never,
    inv,
    () => {},
    () => {},
    () => {},
    () => {},
    () => 0,
    audio,
  )
  const internal = shop as unknown as { nextWave: number }
  shop.open()
  internal.nextWave = 0
  shop.update(0)
  expect(calls).toEqual([])
})

async function captureBrowserSounds(page: Page) {
  await page.evaluate(() => {
    const state = window.__bd2game.scene.scenes[0]
    const calls: { key: string; config?: Record<string, unknown> }[] = []
    window.__soundCalls = calls
    const add = state.sound.add.bind(state.sound)
    state.sound.add = (key: string) => {
      const voice = add(key)
      const play = voice.play.bind(voice)
      voice.play = (config?: Record<string, unknown>) => {
        calls.push({ key, config: config && { ...config } })
        return play(config)
      }
      return voice
    }
  })
}

async function installCapture(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('bd2.settings', JSON.stringify({ musicVolume: 25, soundVolume: 50 }))
    let phaser
    Object.defineProperty(window, 'Phaser', {
      configurable: true,
      get: () => phaser,
      set: (value) => {
        phaser = value
        if (value?.Game && !value.Game.__bd2Captured) {
          const Original = value.Game
          function CapturedGame(...args) {
            const game = new Original(...args)
            window.__bd2game = game
            return game
          }
          CapturedGame.prototype = Original.prototype
          Object.setPrototypeOf(CapturedGame, Original)
          CapturedGame.__bd2Captured = true
          value.Game = CapturedGame
        }
      },
    })
  })
}

test('shop and machine sounds use music volume and centered pan', async ({ page }) => {
  test.setTimeout(60000)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await installCapture(page)
  await page.route('**/game/episode0.json', async (route) => {
    const response = await route.fetch()
    const episode: Episode = await response.json()
    const room = episode.rooms[episode.start]
    room.enemies = []
    room.hazards = {}
    room.messages = []
    room.clear = 0
    room.items = [{ name: 'GoldCoin', x: 395, y: 380, score: 1000 }]
    episode.portals = [
      { room: episode.start, id: 1, x: 362, y: 340, disabled: false, kind: 2, dest: 0 },
    ]
    await route.fulfill({ response, json: episode })
  })
  await page.goto(url + '?episode=1&hero=1')
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-room', '965')
  await captureBrowserSounds(page)
  await page.evaluate(() => {
    const state = window.__bd2game.scene.scenes[0]
    state.inv.score = 5000
    state.showHud()
    Math.random = () => 0.75
  })
  await page.keyboard.down('ArrowDown')
  await expect(page.locator('#pad')).toHaveClass(/selecting/)
  await page.keyboard.up('ArrowDown')
  await expect
    .poll(() => page.evaluate(() => window.__bd2game.scene.scenes[0].shop?.phase))
    .toBe('buy')
  await waitForInput(page)
  await page.keyboard.press('ArrowRight')
  await waitForInput(page)
  await page.keyboard.press('Enter')
  await expect
    .poll(() =>
      page.evaluate(() =>
        window.__soundCalls.some((call) => call.key === 'shop.cash'),
      ),
    )
    .toBe(true)
  await waitForInput(page)
  await page.keyboard.press('ArrowLeft')
  await waitForInput(page)
  await page.keyboard.press('Enter')
  await expect
    .poll(() => page.evaluate(() => window.__bd2game.scene.scenes[0].machine?.active))
    .toBe(true)
  await waitForInput(page)
  await page.keyboard.press('Enter')
  for (let i = 0; i < 6; i++) {
    await waitForInput(page)
    await page.keyboard.press('ArrowDown')
  }
  await waitForInput(page)
  await page.keyboard.press('Enter')
  await expect
    .poll(() =>
      page.evaluate(() =>
        window.__soundCalls.some((call) => call.key === 'shop.chain2'),
      ),
    )
    .toBe(true)
  const calls = await page.evaluate(() => window.__soundCalls)
  const configs = (key: string) =>
    calls.filter((call) => call.key === key).map((call) => call.config)
  // Phaser now applies the 50% sound level to each voice before playback.
  expect(configs('shop.wave')[0]).toEqual({ volume: 0.26, pan: 0.76 })
  expect(configs('shop.cash').length).toBeGreaterThanOrEqual(2)
  for (const config of configs('shop.cash')) expect(config).toEqual({ volume: 0.25, pan: 0.5 })
  for (const config of configs('shop.chain')) expect(config).toEqual({ volume: 0.25, pan: 0.5 })
  expect(configs('shop.chain2').length).toBeGreaterThan(0)
  for (const config of configs('shop.chain2')) expect(config).toEqual({ volume: 0.25, pan: 0.5 })
  expect(errors).toEqual([])
})

test('options sound preview uses centered pan and the selected sound volume', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await installCapture(page)
  await page.goto(url)
  await openMenu(page)
  await waitForInput(page)
  await page.keyboard.press('ArrowDown')
  await waitForInput(page)
  await page.keyboard.press('ArrowDown')
  await waitForInput(page)
  await page.keyboard.press('ArrowDown')
  await waitForInput(page)
  await page.keyboard.press('Enter')
  await expect(page.locator('canvas')).toHaveAttribute('data-screen', 'options')
  await waitForInput(page)
  await page.keyboard.press('ArrowDown')
  await captureBrowserSounds(page)
  await waitForInput(page)
  await page.keyboard.press('ArrowRight')
  await expect
    .poll(() =>
      page.evaluate(() =>
        window.__soundCalls.some((call) => call.key === 'weapon.fireball'),
      ),
    )
    .toBe(true)
  const state = await page.evaluate(() => {
    const scene = window.__bd2game.scene.scenes[0]
    return {
      calls: window.__soundCalls.filter((call) => call.key === 'weapon.fireball'),
      soundVolume: scene.settings.data.soundVolume,
    }
  })
  expect(state.calls[0].config).toEqual({ volume: 0.55, pan: 0.5 })
  expect(state.soundVolume).toBe(55)
  expect(errors).toEqual([])
})
