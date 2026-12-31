import { expect, test, waitForInput } from './fixtures'
import {
  HIDDEN_ITEM_LIFETIME,
  ItemMotion,
  hiddenGemScore,
  revealHiddenItems,
  updateRoomItems,
  type ItemState,
} from '../web/items'
import { Projectiles } from '../web/weapons'
import type { Episode, Item, Room, World } from '../web/world'

const url = process.env.GAME_URL || 'http://127.0.0.1:8082/'
let world: World

test.beforeAll(async ({ request }) => {
  world = await (await request.get(url + 'game/world.json')).json()
})

function makeRoom() {
  const grid = Array.from({ length: 35 }, () => '.'.repeat(50))
  const put = (column: number, row: number, cell = '#') => {
    grid[row] = grid[row].slice(0, column) + cell + grid[row].slice(column + 1)
  }
  const room = {
    grid,
    items: [],
    hiddenItems: [],
    enemies: [],
    messages: [],
    layers: [],
    hazards: {},
    background: 'tile0',
    ambient: [0, 0, 0],
    mode: 0,
    lights: [],
    clear: 0,
  } as unknown as Room
  return { room, put }
}

test('hidden gems award the Deluxe score of their matching gem color', () => {
  expect(hiddenGemScore('GemWhite')).toBe(25)
  expect(hiddenGemScore('GemRed')).toBe(10)
  expect(hiddenGemScore('GemGreen')).toBe(5)
  expect(hiddenGemScore('GemBlue')).toBe(15)
  expect(hiddenGemScore('GemPurple')).toBe(20)
  expect(hiddenGemScore('GoldCoin')).toBe(0)
})

test('revealing hidden gems checks radius, pops them out, lands and expires', () => {
  const { room, put } = makeRoom()
  // Rock cell at column 10, rows 10-11, with an empty gap and a floor below.
  put(10, 10)
  put(10, 11)
  for (let column = 0; column < 50; column++) put(column, 14)
  const gem: Item = { name: 'GemRed', x: 168, y: 168, score: 0 }
  room.hiddenItems = [gem]
  const states = new Map<Item, ItemState>()
  const kept = revealHiddenItems(room, states, 100, 168, 10, 1000)
  expect(kept).toEqual([])
  expect(room.hiddenItems).toEqual([gem])
  expect(room.items).toEqual([])

  const popped = revealHiddenItems(room, states, 168, 168, 10, 1000)
  expect(popped).toEqual([gem])
  expect(room.hiddenItems).toEqual([])
  expect(room.items).toEqual([gem])
  expect(gem.secret).toBe(true)
  expect(gem.score).toBe(10)
  expect(states.get(gem)).toMatchObject({
    motion: ItemMotion.Popping,
    insideSolid: true,
    expiresAt: 1000 + HIDDEN_ITEM_LIFETIME,
  })

  let landed = false
  for (let tick = 0; tick < 100; tick++) {
    const result = updateRoomItems(room, states, new Set(), 1000 + tick * 16)
    expect(result.removed).toEqual([])
    if (states.get(gem)!.motion === ItemMotion.Resting) {
      landed = true
      break
    }
  }
  expect(landed).toBe(true)
  expect(gem.y).toBe(14 * 16 - 16)

  const expired = updateRoomItems(room, states, new Set(), 1000 + HIDDEN_ITEM_LIFETIME)
  expect(expired).toEqual({ removed: [gem], score: 0, popups: [] })
})

test('hidden gems without a gap and floor below are lost', () => {
  const { room, put } = makeRoom()
  const buried: Item = { name: 'GemBlue', x: 168, y: 168, score: 0 }
  const open: Item = { name: 'GemGreen', x: 328, y: 168, score: 0 }
  room.hiddenItems = [buried, open]
  put(10, 10)
  put(10, 11)
  // Solid cells from the gem to the bottom have no gap, and no floor under
  // column 20, so neither hidden item can pop out.
  for (let row = 12; row < 35; row++) put(10, row)
  const states = new Map<Item, ItemState>()
  const popped = revealHiddenItems(room, states, 168, 168, 200, 0)
  expect(popped).toEqual([])
  expect(room.hiddenItems).toEqual([])
  expect(room.items).toEqual([])
  expect(states.size).toBe(0)
})

test('only projectiles with showHiddenItems reveal with their bitmap radius', () => {
  const sprite = () => ({
    setVisible() {
      return this
    },
    setPosition() {
      return this
    },
    play() {
      return this
    },
    destroy() {},
  })
  const scene = { sound: { play() {} }, add: { sprite } }
  const engine = new Projectiles(
    scene as never,
    world,
    () => false,
    () => {},
    () => {},
  )
  engine.group = { add() {} } as never
  const calls: { x: number; y: number; radius: number }[] = []
  engine.revealHidden = (x, y, radius) => calls.push({ x, y, radius })
  const owner = {
    body: { x: 120, y: 390, width: 96, height: 96 },
    type: 'Dwarf1',
    dir: 1,
    hostile: false,
  }
  engine.fire(owner, { ready: 0 }, 'bt_charge')
  engine.now = 16
  engine.tick()
  expect(calls).toEqual([])

  engine.shots = []
  engine.now = 32
  expect(engine.fire(owner, { ready: 0 }, 'bt_crescent')).toBe(true)
  expect(engine.shots).toHaveLength(8)
  engine.tick()
  expect(calls.length).toBeGreaterThanOrEqual(8)
  for (const call of calls) {
    expect(call.radius).toBe(Math.max(...world.arsenal.bt_crescent.size))
    expect(Number.isFinite(call.x + call.y)).toBe(true)
  }
})

test('gem-bearing episode data carries hidden gems and their clips', async ({ request }) => {
  const names = new Set<string>()
  let count = 0
  const episode: Episode = await (
    await request.get(url + 'game/episode2.json')
  ).json()
  for (const room of Object.values(episode.rooms)) {
    for (const item of room.hiddenItems ?? []) {
      names.add(item.name)
      count++
      expect(item.score === 0 || item.score === hiddenGemScore(item.name)).toBe(true)
      expect(world.clips[item.name]).toBeDefined()
    }
  }
  expect(count).toBeGreaterThan(0)
  expect(names).toEqual(new Set(['GemWhite', 'GemRed', 'GemGreen', 'GemBlue', 'GemPurple']))
})

test('a crescent reveals a buried gem that is collected as a secret item', async ({ page }) => {
  test.setTimeout(60000)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.addInitScript(() => {
    if (sessionStorage.getItem('hidden-gem-seeded')) return
    sessionStorage.setItem('hidden-gem-seeded', '1')
    localStorage.setItem(
      'bd2.carryover',
      JSON.stringify({
        from: 1,
        to: 2,
        hero: 1,
        belt: [{ name: 'bt_crescent', level: 1, ammo: 100, item: false }],
        owned: [],
      }),
    )
  })
  await page.route('**/game/episode2.json', async (route) => {
    const response = await route.fetch()
    const episode: Episode = await response.json()
    episode.player = [340, 399]
    episode.portals = []
    episode.keys = 0
    const room = episode.rooms[episode.start]
    room.grid = Array.from({ length: 35 }, (_, row) =>
      row >= 25 ? '#'.repeat(50) : '.'.repeat(50),
    )
    room.enemies = []
    room.items = []
    room.messages = []
    room.hazards = {}
    room.layers = []
    room.clear = 0
    room.hiddenItems = [{ name: 'GemRed', x: 384, y: 360, score: 0 }]
    await route.fulfill({ response, json: episode })
  })

  const canvas = page.locator('canvas')
  await page.goto(url + '?episode=3&hero=1')
  await expect(canvas).toHaveAttribute('data-episode', 'Mines2', { timeout: 12000 })
  await expect(page.locator('#loading')).toBeHidden({ timeout: 12000 })

  await page.keyboard.down('Control')
  await page.waitForTimeout(900)
  await page.keyboard.up('Control')
  await page.keyboard.down('ArrowRight')
  await page.waitForTimeout(1000)
  await page.keyboard.up('ArrowRight')

  await page.keyboard.press('Escape')
  await expect(page.locator('#pad')).toHaveClass(/selecting/)
  await page.keyboard.press('s')
  await waitForInput(page)
  await page.keyboard.press('Enter')
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('bd2.save.1')))
    .not.toBeNull()
  const save = await page.evaluate(() => JSON.parse(localStorage.getItem('bd2.save.1')!))
  expect(save).toMatchObject({
    episode: 2,
    episodePath: 'Mines2',
    hero: 1,
    score: 10,
    items: 0,
    secretItems: 1,
  })
  expect(errors).toEqual([])
})
