import { test, expect, type Page } from './fixtures'
import { Inventory, Shop, shopBackground, type Product } from '../web/shop'
import type { Episode, World } from '../web/world'

const url = process.env.GAME_URL || 'http://127.0.0.1:8082/'

function baseSave(overrides: Record<string, unknown> = {}) {
  return {
    episode: 0,
    episodePath: 'Forest2',
    hero: 1,
    levelX: 5,
    levelY: 12,
    heroX: 395,
    heroY: 399,
    score: 0,
    lives: 1,
    hp: 100,
    defhp: 100,
    keys: 0,
    compass: false,
    pendant: false,
    map: false,
    moneyBet: 0,
    moneyWon: 0,
    items: 0,
    secretItems: 0,
    belt: [
      { name: 'bt_charge', level: 1, ammo: 500, item: false },
      ...Array.from({ length: 5 }, () => ({ name: '', level: 0, ammo: 0, item: false })),
    ],
    visited: ['5_12'],
    keysLeft: [],
    taken: [],
    ...overrides,
  }
}

async function quietEpisode(page: Page) {
  await page.route('**/game/episode0.json', async (route) => {
    const response = await route.fetch()
    const episode: Episode = await response.json()
    for (const room of Object.values(episode.rooms)) {
      room.enemies = []
      room.hazards = {}
      room.messages = []
      room.items = []
    }
    episode.portals = []
    await route.fulfill({ response, json: episode })
  })
}

async function seedSave(page: Page, save: Record<string, unknown>) {
  await page.addInitScript(
    ({ key, pending, value }) => {
      localStorage.setItem(key, JSON.stringify(value))
      sessionStorage.setItem(pending, '1')
    },
    { key: 'bd2.save.1', pending: 'bd2.pending-load', value: save },
  )
}

async function regionHash(page: Page, x: number, y: number, width: number, height: number) {
  return page.locator('canvas').evaluate(
    (canvas, box) => {
      const data = (canvas as HTMLCanvasElement)
        .getContext('2d')!
        .getImageData(box.x, box.y, box.width, box.height).data
      let hash = 2166136261
      for (let i = 0; i < data.length; i += 4) {
        hash = Math.imul(hash ^ data[i], 16777619)
        hash = Math.imul(hash ^ data[i + 1], 16777619)
        hash = Math.imul(hash ^ data[i + 2], 16777619)
      }
      return hash >>> 0
    },
    { x, y, width, height },
  )
}

function fakeShopScene(world: World) {
  const sounds: string[] = []
  const images: string[] = []
  const texture = () => {
    const context = {
      font: '',
      textAlign: 'left',
      textBaseline: 'alphabetic',
      fillStyle: '',
      save() {},
      restore() {},
      measureText: (text: string) => ({ width: text.length * 10 }),
      fillText() {},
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
      setPosition(x: number) {
        value.x = x
        return value
      },
    }
    return value
  }
  const image = (x: number, y: number, key: string) => {
    images.push(key)
    const value = {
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
  const scene = {
    cache: { json: { get: () => world } },
    add: {
      container,
      sprite,
      image,
      rectangle: image,
    },
    textures: {
      exists: () => false,
      remove() {},
      createCanvas: texture,
    },
    sound: {
      play(name: string) {
        sounds.push(name)
      },
    },
    time: { now: 120000 },
    game: { canvas: { dataset: {} as Record<string, string> } },
  }
  return { scene, sounds, images }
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

test('shop background follows active episode playtime in five minute halves', () => {
  expect(shopBackground(0)).toBe('Shop2')
  expect(shopBackground(299999)).toBe('Shop2')
  expect(shopBackground(300000)).toBe('Shop1')
  expect(shopBackground(599999)).toBe('Shop1')
  expect(shopBackground(600000)).toBe('Shop2')
  expect(shopBackground(900000)).toBe('Shop1')
})

test('shop selects its background from playtime and resets the wave timer on entry', () => {
  const run = (playTime: number) => {
    const world = fakeWorld()
    const { scene, sounds, images } = fakeShopScene(world)
    const inv = new Inventory(1, world.goods)
    const shop = new Shop(
      scene as never,
      inv,
      () => {},
      () => {},
      () => {},
      () => {},
      () => playTime,
    )
    const reset = shop as unknown as { nextWave: number }
    reset.nextWave = 999999
    shop.open()
    shop.update(0)
    return { sounds, images }
  }

  const early = run(0)
  expect(early.images).toContain('Shop2')
  expect(early.images).not.toContain('Shop1')
  expect(early.sounds).toContain('shop.wave')

  const late = run(300000)
  expect(late.images).toContain('Shop1')
  expect(late.images).not.toContain('Shop2')
})

test('HUD heart animates towards current HP instead of snapping', async ({ page }, info) => {
  test.setTimeout(30000)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await quietEpisode(page)
  await seedSave(page, baseSave({ hp: 100 }))
  await page.goto(url + '?episode=1')
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-room', '965')

  const frames = await page.evaluate(async () => {
    const canvas = document.querySelector('canvas') as HTMLCanvasElement
    const ctx = canvas.getContext('2d')!
    const hashes = new Set<number>()
    const start = performance.now()
    while (performance.now() - start < 2400) {
      await new Promise(requestAnimationFrame)
      const data = ctx.getImageData(90, 550, 50, 41).data
      let hash = 2166136261
      for (let i = 0; i < data.length; i += 4) {
        hash = Math.imul(hash ^ data[i], 16777619)
        hash = Math.imul(hash ^ data[i + 1], 16777619)
        hash = Math.imul(hash ^ data[i + 2], 16777619)
      }
      hashes.add(hash >>> 0)
    }
    return hashes.size
  })
  expect(frames).toBeGreaterThan(10)
  await page.screenshot({ path: info.outputPath('hud-heart.png') })
  expect(errors).toEqual([])
})

test('HUD shows limited slot 0 ammo and hides unlimited weapons in any slot', async ({ browser }) => {
  test.setTimeout(40000)
  const run = async (belt: unknown[]) => {
    const context = await browser.newContext({ viewport: { width: 800, height: 600 } })
    const page = await context.newPage()
    await quietEpisode(page)
    await seedSave(page, baseSave({ belt }))
    await page.goto(url + '?episode=1')
    await expect(page.locator('canvas')).toHaveAttribute('data-room', '965')
    const hash = await regionHash(page, 276, 577, 44, 11)
    await context.close()
    return hash
  }
  const empty = Array.from({ length: 5 }, () => ({ name: '', level: 0, ammo: 0, item: false }))

  const slot0Low = await run([{ name: 'bt_fireball', level: 1, ammo: 123, item: false }, ...empty])
  const slot0High = await run([{ name: 'bt_fireball', level: 1, ammo: 456, item: false }, ...empty])
  expect(slot0Low).not.toBe(slot0High)

  const unsupported = (ammo: number) => [
    { name: 'bt_charge', level: 1, ammo: 500, item: false },
    { name: 'bt_charge', level: 1, ammo, item: false },
    ...empty.slice(2),
  ]
  const slot1Low = await run(unsupported(123))
  const slot1High = await run(unsupported(456))
  expect(slot1Low).toBe(slot1High)
})

test('shop draws the HUD panel above the shop background and under the dwarf', async ({
  page,
}, info) => {
  test.setTimeout(45000)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.route('**/game/episode0.json', async (route) => {
    const response = await route.fetch()
    const episode: Episode = await response.json()
    const room = episode.rooms[episode.start]
    room.enemies = []
    room.hazards = {}
    room.messages = []
    room.clear = 0
    room.items = []
    episode.portals = [
      { room: episode.start, id: 1, x: 362, y: 340, disabled: false, kind: 2, dest: 0 },
    ]
    await route.fulfill({ response, json: episode })
  })
  await seedSave(page, baseSave({ score: 1234 }))
  await page.goto(url + '?episode=1')
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-room', '965')
  await page.keyboard.down('ArrowDown')
  await expect(page.locator('#pad')).toHaveClass(/selecting/)
  await page.keyboard.up('ArrowDown')
  await page.waitForTimeout(2300)

  const matches = await canvas.evaluate(async (element) => {
    const image = new Image()
    image.src = '/game/panel.png'
    await image.decode()
    const reference = document.createElement('canvas')
    reference.width = 800
    reference.height = 114
    const ref = reference.getContext('2d')!
    ref.drawImage(image, 0, 0)
    const expected = ref.getImageData(150, 50, 1, 1).data
    const actual = (element as HTMLCanvasElement)
      .getContext('2d')!
      .getImageData(150, 536, 1, 1).data
    return [actual[0] === expected[0], actual[1] === expected[1], actual[2] === expected[2]]
  })
  expect(matches).toEqual([true, true, true])
  await page.screenshot({ path: info.outputPath('shop-hud.png') })
  expect(errors).toEqual([])
})
