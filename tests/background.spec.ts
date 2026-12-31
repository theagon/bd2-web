import { expect, test, waitForInput } from './fixtures'
import { Combat } from '../web/combat'
import { Monster } from '../web/monsters'
import { ItemMotion, flyTo, popOut, updateRoomItems, type ItemState } from '../web/items'
import { Hero } from '../web/movement'
import { Inventory } from '../web/shop'
import { collisionSize, type Enemy, type Episode, type Item, type World } from '../web/world'

const url = process.env.GAME_URL || 'http://127.0.0.1:8082/'
let world: World
let base: Episode

test.beforeAll(async ({ request }) => {
  world = await (await request.get(url + 'game/world.json')).json()
  base = await (await request.get(url + 'game/episode0.json')).json()
})

function fakeScene() {
  const sounds: string[] = []
  const sprite = (x: number, y: number, key: string) => ({
    x,
    y,
    key,
    width: world.clips[key]?.width ?? 32,
    height: world.clips[key]?.height ?? 32,
    frame: 0,
    visible: true,
    destroyed: false,
    setOrigin() {
      return this
    },
    setDepth() {
      return this
    },
    setPosition(nx: number, ny: number) {
      this.x = nx
      this.y = ny
      return this
    },
    setFrame(frame: number) {
      this.frame = frame
      return this
    },
    setVisible(visible: boolean) {
      this.visible = visible
      return this
    },
    play() {
      return this
    },
    stop() {
      return this
    },
    setCrop() {
      return this
    },
    destroy() {
      this.destroyed = true
    },
  })
  return {
    sounds,
    scene: {
      add: { sprite, image: sprite },
      sound: { play: (name: string) => sounds.push(name) },
    },
  }
}

function testEpisode(currentEnemies: Enemy[], neighbourEnemies: Enemy[]) {
  const episode: Episode = structuredClone(base)
  episode.start = 965
  episode.player = [395, 399]
  episode.portals = []
  episode.keys = 0
  const floor = Array.from({ length: 35 }, (_, row) =>
    (row < 25 ? '.' : '#').repeat(50),
  )
  const makeRoom = (enemies: Enemy[]) => ({
    ...episode.rooms[965],
    grid: floor,
    items: [],
    enemies,
    hazards: {},
    messages: [],
    layers: [],
    clear: 0,
  })
  episode.rooms = {
    964: makeRoom(neighbourEnemies),
    965: makeRoom(currentEnemies),
    966: makeRoom([]),
    885: makeRoom([]),
  }
  return episode
}

test('background monsters move without a target and never fire or play a targeting sound', () => {
  const types = [
    'Bat',
    'Bee',
    'Frog',
    'Fly',
    'Spider',
    'Archer',
    'Ghost',
    'Helicopter',
    'Lepr',
    'Fish',
    'Zealot',
    'Snake',
    'WoodArcher',
    'Dendroid',
    'Orc',
    'Pikeman',
    'Skeleton',
    '-bb-_Knight',
    '-bb-_Triton',
    '-bb-_Gribarus',
    '-bb-_Golem',
    '-bb-_Golem2',
    '-bb-_Bee',
  ]
  for (const type of types) {
    const data = { type_name: type, x: 180, y: 399, dir: 1, hp: 500, boss: false }
    const sprite = {
      x: 180,
      y: 399,
      width: collisionSize(world.clips[type]).width,
      height: collisionSize(world.clips[type]).height,
      setFrame() {},
      setPosition(x: number, y: number) {
        this.x = x
        this.y = y
        return this
      },
    }
    let fired = 0
    let sound = 0
    const shots = {
      now: 0,
      fire() {
        fired++
        return true
      },
      releaseSpores() {
        fired++
        return true
      },
    }
    const unit = new Monster(
      data,
      sprite,
      world,
      shots as never,
      () => false,
      true,
      Infinity,
      () => '.',
      () => sound++,
    )
    for (let i = 0; i < 400; i++) {
      shots.now += 16
      unit.tick(null, false, false, false)
    }
    expect(Number.isFinite(sprite.x + sprite.y), type).toBe(true)
    expect(fired, type).toBe(0)
    expect(sound, type).toBe(0)
  }

  const frogData = { type_name: 'Frog', x: 180, y: 399, dir: 1, hp: 60, boss: false }
  const frogSprite = {
    x: 180,
    y: 399,
    width: collisionSize(world.clips.Frog).width,
    height: collisionSize(world.clips.Frog).height,
    setFrame() {},
    setPosition() {
      return this
    },
  }
  const shots = { now: 0, fire: () => true }
  const frog = new Monster(
    frogData,
    frogSprite,
    world,
    shots as never,
    (_, y) => y >= 400,
    true,
    Infinity,
    () => '.',
    () => {},
  )
  for (let i = 0; i < 5; i++) {
    shots.now += 16
    frog.tick(null, false, false)
  }
  expect(frogSprite.x).toBeGreaterThan(180)
})

test('neighbours regenerate, respawn only while away and drop expired summons', () => {
  const alive: Enemy = { type_name: 'Frog', x: 200, y: 399, dir: 1, hp: 60, boss: false }
  const archer: Enemy = { type_name: 'Archer', x: 600, y: 399, dir: 0, hp: 100, boss: false }
  const episode = testEpisode([], [alive, archer])
  const { scene } = fakeScene()
  const hero = new Hero(episode)
  const inv = new Inventory(1, world.goods)
  const combat = new Combat(scene as never, hero, inv, world, episode)
  const group = { add() {}, removeAll() {} }
  combat.enter(episode.rooms[965].enemies, group as never)
  combat.tick(false)
  const internal = combat as unknown as {
    rooms: Map<number, { units: Monster[] }>
    originals: Map<Enemy, { max: number; revive: number }>
    now: number
  }
  const neighbour = internal.rooms.get(964)!.units
  expect(neighbour).toHaveLength(2)
  const frog = neighbour.find((u) => u.type === 'Frog')!
  const original = internal.originals.get(alive)!
  expect(original.max).toBe(60)
  frog.data.hp = 20
  for (let i = 0; i < 5; i++) combat.tick(false)
  expect(frog.data.hp).toBe(25)
  expect(frog.body.x).toBeGreaterThan(alive.x)
  for (let i = 0; i < 500; i++) combat.tick(false)
  expect(combat.shots.shots).toHaveLength(0)
  expect(inv.hp).toBe(inv.maxHp)

  // A dead current-room creature waits even after its timer; it respawns once
  // the player moves away and the room is updated as a neighbour.
  episode.rooms[965].enemies.push({ type_name: 'Frog', x: 300, y: 399, dir: 0, hp: 60, boss: false })
  combat.leave()
  combat.enter(episode.rooms[965].enemies, group as never)
  const deadData = episode.rooms[965].enemies[0]
  deadData.hp = 0
  combat.tick(false)
  expect(combat.units.some((u) => u.data === deadData)).toBe(false)
  const deadOriginal = internal.originals.get(deadData)!
  deadOriginal.revive = internal.now
  combat.tick(false)
  expect(combat.units.some((u) => u.data === deadData)).toBe(false)

  hero.room = 964
  combat.leave()
  combat.enter(episode.rooms[964].enemies, group as never)
  combat.surprise(100, 200)
  expect(combat.units.some((u) => u.expires !== Infinity)).toBe(true)
  combat.tick(false)
  expect(internal.rooms.get(965)!.units.some((u) => u.data === deadData)).toBe(true)
  expect(deadData.hp).toBe(deadOriginal.max)

  hero.room = 966
  combat.leave()
  combat.enter(episode.rooms[966].enemies, group as never)
  combat.tick(false)
  expect(internal.rooms.get(964)!.units.some((u) => u.expires !== Infinity)).toBe(false)
})

test('item motion follows the last breakable, drops dig hints and handles bounded motion', () => {
  const room = structuredClone(base.rooms[965])
  room.items = [
    { name: 'ArrowDig', x: 120, y: 160, score: 500 },
    { name: 'SilverCoin', x: 400, y: 400, score: 10 },
    { name: 'SilverCoin', x: 900, y: 400, score: 10 },
  ]
  room.layers = [
    ['tile', 100, 120, false, 'break', 32, 32, 5],
    ['tile', 300, 200, false, 'break', 64, 32, 5],
    ['tile', 500, 200, false, 'broken', 64, 32, 0],
  ]
  const states = new Map<Item, ItemState>()
  const picked = new Set<Item>()
  let result = updateRoomItems(room, states, picked, 0)
  expect(result).toEqual({ removed: [room.items[2]], score: 0, popups: [] })
  picked.add(room.items[2])
  expect(room.items[0].x).toBe(372)
  expect(room.items[0].y).toBe(216)

  room.layers = room.layers.filter((layer) => layer[4] !== 'break')
  result = updateRoomItems(room, states, picked, 16)
  expect(result).toEqual({
    removed: [room.items[0]],
    score: 500,
    popups: [{ x: 372, y: 216, value: 500 }],
  })

  const item: Item = { name: 'GemRed', x: 100, y: 100, score: 10 }
  const target = new Map<Item, ItemState>()
  flyTo(item, 140, 100, target)
  updateRoomItems({ ...room, items: [item] }, target, new Set(), 0)
  updateRoomItems({ ...room, items: [item] }, target, new Set(), 16)
  updateRoomItems({ ...room, items: [item] }, target, new Set(), 32)
  updateRoomItems({ ...room, items: [item] }, target, new Set(), 48)
  updateRoomItems({ ...room, items: [item] }, target, new Set(), 64)
  updateRoomItems({ ...room, items: [item] }, target, new Set(), 80)
  expect(item).toMatchObject({ x: 140, y: 100 })
  expect(target.get(item)!.motion).toBe(ItemMotion.Resting)

  const popped: Item = { name: 'GemBlue', x: 300, y: 300, score: 10 }
  const popStates = new Map<Item, ItemState>()
  popOut(popped, popStates)
  expect(popStates.get(popped)!.motion).toBe(ItemMotion.Popping)
  for (let tick = 0; tick < 100; tick++)
    updateRoomItems({ ...room, items: [popped] }, popStates, new Set(), tick * 16)
  expect(popped.y).toBeGreaterThan(300)
})

test('a neighbouring ArrowDig disappears, awards its score and shows a popup', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.addInitScript(() => {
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
  await page.route('**/game/episode0.json', async (route) => {
    const response = await route.fetch()
    const episode: Episode = await response.json()
    const current = episode.rooms[episode.start]
    current.enemies = []
    current.items = []
    current.hazards = {}
    current.messages = []
    current.clear = 0
    const neighbour = episode.rooms[episode.start - 1]
    neighbour.enemies = []
    neighbour.hazards = {}
    neighbour.clear = 0
    neighbour.messages = []
    neighbour.layers = neighbour.layers.filter((layer) => layer[4] !== 'break')
    neighbour.items = [{ name: 'ArrowDig', x: 400, y: 300, score: 500 }]
    episode.portals = []
    await route.fulfill({ response, json: episode })
  })
  await page.goto(url + '?episode=1')
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-room', '965')
  await expect(canvas).toHaveAttribute('data-episode', 'Forest2')
  await expect
    .poll(() =>
      page.evaluate(() => {
        const scene = window.__bd2game?.scene.scenes[0]
        return scene?.combat?.popups?.count ?? 0
      }),
    )
    .toBe(1)
  const popup = await page.evaluate(() => {
    const scene = window.__bd2game?.scene.scenes[0]
    const active = scene?.combat?.popups?.slots.find(Boolean)
    return active
      ? {
          // The first popup starts at dy = -3 and gains one unit every 11 ticks.
          // Recover its spawn position independently of drift and browser polling time.
          originX: active.x - active.dx * ((active.dy + 3) * 11 + active.ticks),
          y: active.y,
          value: active.value,
          digits: active.images.map((image) => image.frame.name),
        }
      : null
  })
  expect(popup).not.toBeNull()
  expect(popup).toMatchObject({ value: 500, digits: [5, 0, 0] })
  expect(popup!.originX).toBe(400)
  expect(popup!.y).toBeGreaterThan(200)
  expect(popup!.y).toBeLessThanOrEqual(300)
  await page.waitForTimeout(250)
  await page.keyboard.press('Escape')
  await expect(page.locator('#pad')).toHaveClass(/selecting/)
  await page.keyboard.press('s')
  await waitForInput(page)
  await page.keyboard.press('Enter')
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('bd2.save.1')))
    .not.toBeNull()
  const save = await page.evaluate(() => JSON.parse(localStorage.getItem('bd2.save.1')!))
  expect(save.score).toBe(500)
  expect(save.items).toBe(0)
  expect(save.taken).not.toContain('4_12_400_300')
  expect(errors).toEqual([])
})
