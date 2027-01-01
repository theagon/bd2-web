import { expect, test, type Page } from './fixtures'
import { Combat } from '../web/combat'
import { Effects } from '../web/effects'
import { Hero } from '../web/movement'
import { Monster } from '../web/monsters'
import { Inventory } from '../web/shop'
import { Projectiles, touches, type Body } from '../web/weapons'
import type { Enemy, Episode, World } from '../web/world'

const url = process.env.GAME_URL || 'http://127.0.0.1:8082/'
let world: World

test.beforeAll(async ({ request }) => {
  world = await (await request.get(url + 'game/world.json')).json()
})

function withRandom<T>(value: number, run: () => T) {
  const original = Math.random
  Math.random = () => value
  try {
    return run()
  } finally {
    Math.random = original
  }
}

function fakeScene() {
  const plays: { key: string; pan?: number }[] = []
  const sprite = () => {
    const item = {
      x: 0,
      y: 0,
      visible: true,
      destroyed: false,
      setVisible(value: boolean) {
        item.visible = value
        return item
      },
      setPosition() {
        return item
      },
      setFrame() {
        return item
      },
      play() {
        return item
      },
      setOrigin() {
        return item
      },
      stop() {
        return item
      },
      setDepth() {
        return item
      },
      setCrop() {
        return item
      },
      destroy() {
        item.destroyed = true
      },
    }
    return item
  }
  const scene = {
    add: {
      sprite,
      image: () => sprite(),
      container: () => ({ add() {}, setVisible() {} }),
    },
    sound: {
      play(key: string, config?: { pan?: number }) {
        plays.push({ key, pan: config?.pan })
        return true
      },
    },
  }
  const group = { add() {} }
  return { scene, group, plays }
}

function makeEngine(
  wall: (x: number, y: number) => boolean = () => false,
  source: World = world,
) {
  const { scene, group, plays } = fakeScene()
  const spawned: { name: string; x: number; y: number }[] = []
  const exploded: { x: number; y: number; size?: number }[] = []
  const drained: { x: number; y: number; limit: number }[] = []
  const burstPoints: { x: number; y: number }[] = []
  const shots = new Projectiles(
    scene as never,
    source,
    wall,
    (name, x, y) => spawned.push({ name, x, y }),
    (p, limit) => drained.push({ x: p.x, y: p.y, limit }),
  )
  shots.group = group as never
  shots.effects = {
    burst: (x, y) => {
      burstPoints.push({ x, y })
    },
    explode: (x, y, size) => {
      exploded.push({ x, y, size })
    },
    trail() {},
  }
  return {
    shots,
    scene,
    plays,
    spawned,
    exploded,
    drained,
    burstPoints,
  }
}

function captureEffects() {
  const images: {
    x: number
    y: number
    key: string
    frame: number
    visible: boolean
    destroyed: boolean
    setOrigin(): unknown
    setVisible(value: boolean): unknown
    setFrame(value: number): unknown
    destroy(): void
  }[] = []
  const scene = {
    add: {
      image(x: number, y: number, key: string, frame = 0) {
        const image = {
          x,
          y,
          key,
          frame,
          visible: true,
          destroyed: false,
          setOrigin() {
            return image
          },
          setVisible(value: boolean) {
            image.visible = value
            return image
          },
          setFrame(value: number) {
            image.frame = value
            return image
          },
          destroy() {
            image.destroyed = true
          },
        }
        images.push(image)
        return image
      },
    },
  }
  return { images, effects: new Effects(scene as never, { add() {} } as never) }
}

function playerOwner(hostile = false) {
  return {
    body: { x: 80, y: 175, width: 96, height: 80 },
    dir: 1,
    type: hostile ? 'Ghost' : 'Dwarf2',
    hostile,
  }
}

function episodeFor(rooms: number[]) {
  const grid = Array.from({ length: 35 }, (_, row) => (row < 25 ? '.' : '#').repeat(50))
  return {
    hp: { Bat: 10 },
    rooms: Object.fromEntries(
      rooms.map((id) => [
        id,
        {
          clear: 0,
          hazards: {},
          grid,
          items: [],
          hiddenItems: [],
          enemies: [],
          messages: [],
          layers: [],
          mode: 0,
        },
      ]),
    ),
  } as unknown as Episode
}

function makeCombat(rooms = [0]) {
  const { scene, group, plays } = fakeScene()
  const inv = new Inventory(1, world.goods)
  const hero = { room: rooms[0], x: 200, y: 300, direction: 'right', action: 'go1', slow: 0 }
  const episode = episodeFor(rooms)
  const combat = new Combat(scene as never, hero as never, inv, world, episode)
  combat.enter([], group as never)
  return { combat, inv, hero, scene, group, plays, episode }
}

test('SLOW applies independently of damage gates, lasts 62 ticks and does not refresh', () => {
  const { combat, inv, hero } = makeCombat()
  const hurt = (combat as unknown as { hurt(power: number, hit: string): void }).hurt.bind(
    combat,
  )
  hurt(0, 'slow')
  expect(hero.slow).toBe(62)
  hero.slow = 10
  hurt(0, 'slow')
  expect(hero.slow).toBe(10)
  hero.slow = 0
  inv.hp = 100
  inv.belt.slots[1] = { name: 'Ring1', item: true, remaining: 10, ready: 0, level: 1 }
  hurt(25, '')
  expect(inv.hp).toBe(100)
  hurt(0, 'slow')
  expect(hero.slow).toBe(62)
  hero.slow = 0
  combat.immune = 50
  hurt(25, '')
  expect(inv.hp).toBe(100)
  hurt(0, 'slow')
  expect(hero.slow).toBe(62)
})

test('ice keeps strength 40 and occupancy tracks truncated columns after landing', () => {
  const { shots } = makeEngine()
  const owner = playerOwner()
  const slot = { ready: 0 }
  const random = Math.random
  Math.random = () => 0
  try {
    expect(shots.fire(owner, slot, 'bt_ice')).toBe(true)
    const ice = shots.shots.filter((shot) => shot.name === 'bt_ice')
    expect(ice.length).toBeGreaterThan(0)
    expect(ice.every((shot) => shot.power === 40)).toBe(true)
    for (const shot of ice) {
      shot.y = 10
      shot.group = 1
    }
    shots.now = 16
    shots.tick()
    expect(ice.every((shot) => shot.power === 40)).toBe(true)
    expect(ice.every((shot) => !shot.solid && !shot.ignore && shot.group === 0)).toBe(true)
    const count = shots.shots.filter((shot) => shot.name === 'bt_ice').length
    slot.ready = 0
    shots.now = 32
    expect(shots.fire(owner, slot, 'bt_ice')).toBe(true)
    expect(shots.shots.filter((shot) => shot.name === 'bt_ice')).toHaveLength(count)
  } finally {
    Math.random = random
  }
})

test('Gribarus seed transformation emits one small explosion at truncated coordinates', () => {
  const { shots, exploded, spawned, burstPoints } = makeEngine()
  const owner = {
    body: { x: 100, y: 100, width: 128, height: 128 },
    dir: 1,
    type: '-bb-_Gribarus',
    hostile: true,
  }
  withRandom(0.3, () => {
    expect(shots.fire(owner, { ready: 0 }, 'bt_gribarus')).toBe(true)
    const seed = shots.shots[0]
    seed.x = 10.9
    seed.y = 20.2
    expect(shots.releaseSpores(1)).toBe(true)
  })
  expect(burstPoints).toEqual([])
  expect(exploded).toEqual([{ x: 10, y: 20, size: 16 }])
  expect(spawned).toEqual([{ name: 'Bee', x: 10, y: 20 }])
})

test('homing seek turns by the fixed integer step and may overshoot its target', () => {
  const { shots } = makeEngine()
  shots.fire(playerOwner(), { ready: 0 }, 'bt_fireball')
  const bullet = shots.shots[0] as unknown as {
    x: number
    y: number
    angle: number
    seek(target: { x: number; y: number }, step?: number): void
  }
  bullet.x = 100
  bullet.y = 100
  bullet.angle = 0
  bullet.seek({ x: 100, y: 99 })
  expect(bullet.angle).toBe(350)
  bullet.angle = 80
  bullet.seek({ x: 100, y: 101 })
  expect(bullet.angle).toBe(90)
  bullet.seek({ x: 100, y: 101 })
  expect(bullet.angle).toBe(100)
  bullet.seek({ x: 100, y: 101 })
  expect(bullet.angle).toBe(90)
})

test('first storm cast clears ungrouped projectiles and mixed casts collide on group numbers', () => {
  const { shots } = makeEngine()
  const owner = playerOwner()
  expect(shots.fire(owner, { ready: 0 }, 'bt_charge')).toBe(true)
  expect(shots.shots).toHaveLength(1)
  expect(shots.shots[0].group).toBe(0)
  withRandom(0, () => {
    expect(shots.fire(owner, { ready: 0 }, 'bt_storm')).toBe(true)
  })
  expect(shots.shots.some((shot) => shot.name === 'bt_charge')).toBe(false)
  expect(shots.shots).toHaveLength(31)
  expect(shots.shots.every((shot) => shot.group === 1)).toBe(true)
})

test('projectile terrain probes span the bitmap and roller snaps after rolling', () => {
  const golemWalls = (x: number, y: number) =>
    Math.floor(x / 16) === 4 && Math.floor(y / 16) === 7
  const golem = makeEngine(golemWalls)
  const golemOwner = { ...playerOwner(), body: { x: 80, y: 140, width: 96, height: 80 } }
  golem.shots.fire(golemOwner, { ready: 0 }, 'bt_golem')
  expect(golem.shots.shots[0].x).toBe(100)
  expect(golem.shots.shots[0].y).toBe(87)

  const rollerWalls = (x: number, y: number) => {
    const column = Math.floor(x / 16)
    const row = Math.floor(y / 16)
    return row >= 10 || (row === 9 && column >= 9)
  }
  const roller = makeEngine(rollerWalls)
  roller.shots.fire(playerOwner(), { ready: 0 }, 'bt_roller')
  const bullet = roller.shots.shots[0]
  expect([bullet.x, bullet.y]).toEqual([100, 135])
  roller.shots.now = 16
  roller.shots.tick()
  expect([bullet.x, bullet.y]).toEqual([110, 135])
  roller.shots.now = 32
  roller.shots.tick()
  expect([bullet.x, bullet.y]).toEqual([120, 119])
})

test('stone rain truncates spawn x, advances twice while entering and clears without y threshold', () => {
  const source: World = {
    ...world,
    arsenal: {
      ...world.arsenal,
      bt_stone_rain: {
        ...world.arsenal.bt_stone_rain,
        levels: world.arsenal.bt_stone_rain.levels.map((level) => ({
          ...level,
          start: { ...level.start, params: [7, 20] as [number, number] },
        })),
      },
    },
  }
  const { shots } = makeEngine(() => false, source)
  withRandom(0.99, () => {
    shots.fire(playerOwner(), { ready: 0 }, 'bt_stone_rain')
  })
  expect(shots.shots.map((shot) => shot.x)).toEqual([114, 228, 342, 457, 571, 685, 800])
  const stone = shots.shots[0]
  expect(stone.phase).toBe(-1)
  expect(stone.invisible).toBe(true)
  expect(stone.ignore).toBe(true)
  expect(stone.y).toBeLessThan(-90)
  const startY = stone.y
  shots.now = 16
  shots.tick()
  expect(stone.phase).toBe(0)
  expect(stone.invisible).toBe(false)
  expect(stone.ignore).toBe(false)
  expect(stone.y).toBeCloseTo(startY + 3 * 5 * Math.sin((70 * Math.PI) / 180), 2)
})

test('stone rain rolling outcome snaps to ground and keeps its launch angle', () => {
  const wall = (_x: number, y: number) => Math.floor(y / 16) >= 10
  const { shots } = makeEngine(wall)
  withRandom(0, () => {
    shots.fire(playerOwner(), { ready: 0 }, 'bt_stone_rain')
  })
  const stone = shots.shots[0]
  shots.shots = [stone]
  stone.phase = 0
  stone.x = 100
  stone.y = 140
  stone.angle = 70
  stone.facing = 1
  stone.invisible = false
  stone.ignore = false
  stone.turn = 0
  withRandom(0.6, () => {
    shots.now = 16
    shots.tick()
  })
  expect(stone.phase).toBe(3)
  expect(stone.angle).toBe(70)
  expect(stone.y).toBe(135)
})

test('full projectile pool still reloads, plays sound and consumes limited ammo', () => {
  const { shots, plays } = makeEngine()
  shots.shots = Array.from({ length: 100 }, () => ({})) as never
  const slot = { ready: 0 }
  shots.now = 500
  expect(shots.fire(playerOwner(), slot, 'bt_charge')).toBe(true)
  expect(slot.ready).toBe(500 + world.arsenal.bt_charge.levels[0].reloadMs)
  expect(plays.some((play) => play.key === 'weapon.charge')).toBe(true)
  expect(shots.shots).toHaveLength(100)

  const { combat, inv } = makeCombat()
  inv.belt.slots[0] = { name: 'bt_crescent', level: 1, item: false, remaining: 5, ready: 0 }
  combat.shots.now = 0
  combat.shots.shots = Array.from({ length: 100 }, () => ({})) as never
  const owner = { body: { x: 200, y: 300, width: 96, height: 80 }, dir: 1, type: 'Dwarf1', hostile: false }
  const fired = (
    combat as unknown as {
      fireWeapon(owner: unknown, slot: typeof inv.weapon): boolean
    }
  ).fireWeapon(owner, inv.weapon)
  expect(fired).toBe(true)
  expect(inv.weapon.remaining).toBe(4)
})

test('aimed monster shots and projectile angles are truncated integer degrees', () => {
  const target = { x: 220, y: 410, width: 64, height: 64 }
  const calls: { angle?: number; owner: Monster }[] = []
  const data = { type_name: 'Orc', x: 180, y: 399, dir: 1, hp: 500, boss: false }
  const body = {
    x: 180,
    y: 399,
    width: world.clips.Orc.width,
    height: world.clips.Orc.height,
    setFrame() {},
    setPosition(x: number, y: number) {
      body.x = x
      body.y = y
      return body
    },
  }
  const shots = {
    now: 0,
    fire(_owner: Monster, _slot: unknown, _weapon: string, _level?: number, angle?: number) {
      calls.push({ angle, owner: unit })
      return true
    },
  }
  const wall = (_x: number, y: number) => y >= 400
  const cell = (_x: number, y: number) => (y >= 400 ? '#' : '.')
  const unit = new Monster(
    data as Enemy,
    body,
    world,
    shots as never,
    wall,
    true,
    Infinity,
    cell,
    () => {},
  )
  for (let i = 0; i < 200 && !calls.length; i++) {
    shots.now += 16
    unit.tick(target, false, false)
  }
  expect(calls.length).toBeGreaterThan(0)
  const fired = calls[0]
  const degrees =
    (Math.atan2(target.y - fired.owner.body.y, target.x - fired.owner.body.x) * 180) /
    Math.PI
  expect(fired.angle).toBe(Math.trunc(degrees < 0 ? degrees + 360 : degrees))
  expect(Number.isInteger(fired.angle)).toBe(true)

  const engine = makeEngine()
  engine.shots.fire(playerOwner(), { ready: 0 }, 'bt_charge', 1, 123.9)
  expect(engine.shots.shots[0].angle).toBe(123)
})

test('homing selects by feet distance and drainGold requires the nearest target to be the dwarf', () => {
  const { shots, drained } = makeEngine()
  shots.fire(playerOwner(), { ready: 0 }, 'bt_fireball')
  const bullet = shots.shots[0]
  bullet.x = 0
  bullet.y = 0
  const tall = { x: 0, y: 0, width: 10, height: 200, hostile: true, damage() {} }
  const nearCenter = { x: 20, y: 0, width: 10, height: 10, hostile: true, damage() {} }
  shots.targets = [tall, nearCenter]
  const aim = (shots as unknown as { aim(b: unknown): { x: number; y: number } }).aim(bullet)
  expect(aim).toEqual({ x: 0, y: -100 })

  const ghost = makeEngine()
  ghost.shots.fire(playerOwner(true), { ready: 0 }, 'bt_ghost')
  const orb = ghost.shots.shots[0]
  orb.x = 0
  orb.y = 0
  const player = { x: 30, y: 0, width: 32, height: 64, hostile: false, player: true, damage() {} }
  const ally = { x: 10, y: 0, width: 32, height: 64, hostile: false, damage() {} }
  ghost.shots.targets = [player, ally]
  ;(ghost.shots as unknown as { finish(b: unknown): void }).finish(orb)
  expect(ghost.drained).toEqual([])
  ghost.shots.targets = [player]
  ;(ghost.shots as unknown as { finish(b: unknown): void }).finish(orb)
  expect(ghost.drained).toEqual([{ x: 0, y: 0, limit: 5 }])
})

test('room transitions preserve projectiles, effects and score popups while replacing room creatures', () => {
  const { combat, hero, group } = makeCombat([0, 1])
  combat.popups.add(120, 80, 10)
  combat.effects.explode(200, 200, 64)
  combat.shots.fire(playerOwner(), { ready: 0 }, 'bt_charge')
  const popupCount = combat.popups.count
  const shots = combat.shots
  const effects = combat.effects
  const shotCount = shots.shots.length
  expect(shotCount).toBe(1)
  hero.room = 1
  combat.leave()
  expect(combat.popups.count).toBe(popupCount)
  expect(combat.shots).toBe(shots)
  expect(combat.shots.shots).toHaveLength(shotCount)
  expect(combat.effects).toBe(effects)
  combat.enter([], group as never)
  expect(combat.popups.count).toBe(popupCount)
  expect(combat.shots.shots).toHaveLength(shotCount)
  expect(combat.effects).toBe(effects)
})

test('particles share one 300-slot pool with ordered clearFirst and normal explosion eviction', () => {
  const capture = () => {
    const images: {
      x: number
      y: number
      key: string
      frame: number
      visible: boolean
      destroyed: boolean
      setOrigin(): unknown
      setVisible(value: boolean): unknown
      setFrame(value: number): unknown
      destroy(): void
    }[] = []
    const scene = {
      add: {
        image(x: number, y: number, key: string, frame = 0) {
          const image = {
            x,
            y,
            key,
            frame,
            visible: true,
            destroyed: false,
            setOrigin() {
              return image
            },
            setVisible(value: boolean) {
              image.visible = value
              return image
            },
            setFrame(value: number) {
              image.frame = value
              return image
            },
            destroy() {
              image.destroyed = true
            },
          }
          images.push(image)
          return image
        },
      },
    }
    return { images, effects: new Effects(scene as never, { add() {} } as never) }
  }

  const full = capture()
  for (let i = 0; i < 300; i++) full.effects.sparkle(10, 10)
  expect(full.images).toHaveLength(300)
  full.effects.sparkle(10, 10)
  full.effects.trail(400, 200, 0, 0, 0, 'red_particles', 1)
  expect(full.images).toHaveLength(300)
  full.effects.explode(50, 50, 16)
  expect(full.images).toHaveLength(301)
  expect(full.images[0].destroyed).toBe(true)
  expect(full.images[300].key).toBe('explode16')
  const waterGrid = Array.from({ length: 35 }, (_, row) =>
    row === 10 ? '.'.repeat(5) + '~' + '.'.repeat(44) : '.'.repeat(50),
  )
  full.effects.setRoom({ grid: waterGrid, hazards: {} })
  withRandom(0.9999, () => full.effects.tick(4))
  expect(full.images).toHaveLength(301)
  expect(full.effects.bubbles).toEqual([])

  const burst = capture()
  burst.effects.trail(400, 200, 0, 0, 0, 'red_particles', 300)
  expect(burst.images).toHaveLength(300)
  const original = burst.images.slice()
  burst.effects.burst(100, 100)
  expect(burst.images).toHaveLength(470)
  expect(original.slice(0, 170).every((image) => image.destroyed)).toBe(true)
  expect(original.slice(170).every((image) => !image.destroyed)).toBe(true)
  expect(burst.images.slice(300).every((image) => !image.destroyed && image.key === 'particles')).toBe(true)

  const evict = capture()
  for (let i = 0; i < 10; i++) evict.effects.sparkle(20 + i, 20)
  evict.effects.trail(100, 100, 0, 10, 0, 'red_particles', 1)
  expect(evict.images).toHaveLength(11)
  evict.effects.explode(50, 50, 16)
  expect(evict.images[0].destroyed).toBe(true)
  expect(evict.images[10].destroyed).toBe(false)
  expect(evict.images[11].key).toBe('explode16')
})

test('white trails inherit quarter projectile velocity and use the move effect spread', () => {
  const images: {
    x: number
    y: number
    key: string
    visible: boolean
    destroyed: boolean
    setOrigin(): unknown
    setVisible(value: boolean): unknown
    setFrame(value: number): unknown
    destroy(): void
  }[] = []
  const scene = {
    add: {
      image(x: number, y: number, key: string) {
        const image = {
          x,
          y,
          key,
          visible: true,
          destroyed: false,
          setOrigin() {
            return image
          },
          setVisible(value: boolean) {
            image.visible = value
            return image
          },
          setFrame() {
            return image
          },
          destroy() {
            image.destroyed = true
          },
        }
        images.push(image)
        return image
      },
    },
  }
  const effects = new Effects(scene as never, { add() {} } as never)
  withRandom(0, () => {
    effects.trail(100, 200, 0, 8, 0, 'white_particles', 1, '', 32)
  })
  expect(images[0]).toMatchObject({ key: 'explode16', x: 68, y: 184, visible: false })
  effects.tick()
  expect(images[0].x).toBe(70)
  expect(images[0].y).toBe(184)
  expect(images[0].destroyed).toBe(false)

  const source: World = {
    ...world,
    arsenal: {
      ...world.arsenal,
      bt_hammer: {
        ...world.arsenal.bt_hammer,
        levels: world.arsenal.bt_hammer.levels.map((level) => ({
          ...level,
          effect: { ...level.effect, params: [1, 40] as [number, number] },
        })),
      },
    },
  }
  const grabbed: number[] = []
  const engine = makeEngine(() => false, source)
  engine.shots.effects = {
    burst() {},
    explode() {},
    trail: (...args: unknown[]) => {
      grabbed.push(args[8] as number)
    },
  }
  withRandom(0, () => engine.shots.fire(playerOwner(), { ready: 0 }, 'bt_hammer'))
  engine.shots.now = 16
  engine.shots.tick()
  expect(grabbed).toContain(40)
})

test('browser room change preserves live projectiles, effects and popups', async ({ page }: { page: Page }) => {
  await page.addInitScript(() => {
    let phaser: typeof Phaser | undefined
    Object.defineProperty(window, 'Phaser', {
      configurable: true,
      get: () => phaser,
      set: (value) => {
        phaser = value
        const Original = value?.Game
        if (!Original || (Original as { __bd2Captured?: boolean }).__bd2Captured) return
        function CapturedGame(this: unknown, ...args: ConstructorParameters<typeof Original>) {
          const game = new Original(...args)
          ;(window as unknown as { __bd2game?: unknown }).__bd2game = game
          return game
        }
        CapturedGame.prototype = Original.prototype
        Object.setPrototypeOf(CapturedGame, Original)
        ;(CapturedGame as { __bd2Captured?: boolean }).__bd2Captured = true
        value.Game = CapturedGame as typeof Original
      },
    })
  })
  await page.route('**/game/episode0.json', async (route) => {
    const response = await route.fetch()
    const episode: Episode = await response.json()
    const floor = Array.from({ length: 35 }, (_, row) => (row < 25 ? '.' : '#').repeat(50))
    for (const id of [965, 966]) {
      const room = episode.rooms[id]
      room.grid = floor
      room.enemies = []
      room.hazards = {}
      room.messages = []
      room.items = []
      room.layers = []
      room.clear = 0
    }
    episode.portals = []
    episode.start = 965
    episode.player = [790, 399]
    await route.fulfill({ response, json: episode })
  })
  await page.goto(url + '?episode=1&hero=1')
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-room', '965')
  const before = await page.evaluate(() => {
    const state = window.__bd2game!.scene.scenes[0]
    state.combat.popups.add(400, 300, 7)
    state.combat.effects.sparkle(200, 200)
    const owner = {
      body: { x: 200, y: 300, width: 96, height: 80 },
      dir: 1,
      type: 'Dwarf1',
      hostile: false,
    }
    state.combat.shots.fire(owner, { ready: 0 }, 'bt_charge')
    const record = {
      shots: state.combat.shots,
      effects: state.combat.effects,
      popups: state.combat.popups,
      shotCount: state.combat.shots.shots.length,
      popupCount: state.combat.popups.count,
      effectImage: state.combat.effects.slots.find((slot: { type: number }) => slot.type === 100).sprite,
    }
    ;(window as unknown as { __bd2record?: unknown }).__bd2record = record
    return { shotCount: record.shotCount, popupCount: record.popupCount, sprite: !!record.effectImage }
  })
  expect(before).toEqual({ shotCount: 1, popupCount: 1, sprite: true })
  await page.keyboard.down('ArrowRight')
  await expect(canvas).toHaveAttribute('data-room', '966', { timeout: 12000 })
  await page.keyboard.up('ArrowRight')
  const after = await page.evaluate(() => {
    const state = window.__bd2game!.scene.scenes[0]
    const record = (window as unknown as {
      __bd2record: {
        shots: unknown
        effects: unknown
        popups: unknown
        shotCount: number
        popupCount: number
        effectImage: { destroyed: boolean }
      }
    }).__bd2record
    return {
      sameShots: state.combat.shots === record.shots,
      sameEffects: state.combat.effects === record.effects,
      samePopups: state.combat.popups === record.popups,
      shotCount: state.combat.shots.shots.length,
      popupCount: state.combat.popups.count,
      effectAlive: !record.effectImage.destroyed,
    }
  })
  expect(after).toEqual({
    sameShots: true,
    sameEffects: true,
    samePopups: true,
    shotCount: 1,
    popupCount: 1,
    effectAlive: true,
  })
})

test('storm clears only its group and Gribarus seeds live in phase groups', () => {
  const { shots } = makeEngine()
  const player = playerOwner()
  const boss = {
    body: { x: 100, y: 100, width: 128, height: 128 },
    dir: 1,
    type: '-bb-_Gribarus',
    hostile: true,
  }
  const other = { ...boss }
  expect(shots.fire(player, { ready: 0 }, 'bt_charge')).toBe(true)
  expect(shots.fire(boss, { ready: 0 }, 'bt_gribarus')).toBe(true)
  expect(shots.fire(other, { ready: 0 }, 'bt_gribarus')).toBe(true)
  const seeds = shots.shots.filter((shot) => shot.name === 'bt_gribarus')
  expect(seeds).toHaveLength(2)
  expect(seeds.every((seed) => seed.group === 100 && seed.phase === 100)).toBe(true)
  expect(shots.fire(player, { ready: 0 }, 'bt_storm')).toBe(true)
  expect(shots.shots.some((shot) => shot.name === 'bt_charge')).toBe(false)
  expect(seeds.every((seed) => shots.shots.includes(seed))).toBe(true)
  withRandom(0.6, () => {
    expect(shots.releaseSpores(1)).toBe(true)
  })
  expect(seeds.every((seed) => seed.group === 103 && seed.phase === 103 && seed.move === 'seek')).toBe(
    true,
  )
  expect(shots.fire(player, { ready: 0 }, 'bt_storm')).toBe(true)
  expect(seeds.every((seed) => shots.shots.includes(seed))).toBe(true)
  expect(shots.shots.filter((shot) => shot.group === 2)).toHaveLength(31)

  const collision = makeEngine()
  collision.shots.fire(boss, { ready: 0 }, 'bt_gribarus')
  collision.shots.stormGroup = 100
  expect(collision.shots.fire(player, { ready: 0 }, 'bt_storm')).toBe(true)
  expect(collision.shots.shots.some((shot) => shot.name === 'bt_gribarus')).toBe(false)
})

test('destroyed projectiles finish immediately at truncated coordinates with team children', () => {
  const engine = makeEngine((x, y) => x === 10 && y === 20)
  expect(engine.shots.fire(playerOwner(), { ready: 0 }, 'bt_barrel')).toBe(true)
  const barrel = engine.shots.shots.find((shot) => shot.name === 'bt_barrel')!
  barrel.move = ''
  barrel.x = 10.9
  barrel.y = 20.2
  barrel.age = 2
  engine.shots.now = 16
  engine.shots.tick()
  expect(engine.shots.shots).not.toContain(barrel)
  expect(engine.burstPoints).toEqual([{ x: 10, y: 20 }])
  const boom = engine.shots.shots.find((shot) => shot.name === 'bt_explode')!
  expect(boom).toMatchObject({
    x: 10,
    y: 20,
    owner: null,
    level: 0,
    hostile: false,
  })

  const mrv = makeEngine()
  expect(mrv.shots.fire(playerOwner(), { ready: 0 }, 'bt_mrv_b_main')).toBe(true)
  const main = mrv.shots.shots[0]
  main.x = 30.9
  main.y = 40.8
  ;(mrv.shots as unknown as { finish(b: unknown): void }).finish(main)
  const children = mrv.shots.shots.filter((shot) => shot.name === 'bt_mrv_b_child')
  expect(children).toHaveLength(10)
  expect(
    children.every(
      (child) =>
        child.x === 30 &&
        child.y === 40 &&
        child.owner === null &&
        child.level === 0 &&
        child.hostile === false &&
        Number.isInteger(child.angle) &&
        child.angle >= 0 &&
        child.angle < 360,
    ),
  ).toBe(true)

  const enemy = makeEngine()
  const enemyOwner = {
    body: { x: 100, y: 100, width: 128, height: 128 },
    dir: 1,
    type: '-bb-_Gribarus',
    hostile: true,
  }
  withRandom(0.5, () => {
    expect(enemy.shots.fire(enemyOwner, { ready: 0 }, 'bt_mrv_b_main')).toBe(true)
  })
  const enemyMain = enemy.shots.shots[0]
  ;(enemy.shots as unknown as { finish(b: unknown): void }).finish(enemyMain)
  const enemyChildren = enemy.shots.shots.filter((shot) => shot.name === 'bt_mrv_b_child')
  expect(enemyChildren).toHaveLength(10)
  expect(enemyChildren.every((child) => child.hostile && child.owner === null && child.level === 0)).toBe(
    true,
  )
})

test('a destroyed projectile frees its slot for immediate spawning at the pool cap', () => {
  const engine = makeEngine((x, y) => x === 10 && y === 20)
  const owner = playerOwner()
  const slot = { ready: 0 }
  expect(engine.shots.fire(owner, slot, 'bt_mrv_b_main')).toBe(true)
  const main = engine.shots.shots[0]
  for (let i = 0; i < 99; i++) {
    slot.ready = 0
    expect(engine.shots.fire(owner, slot, 'bt_charge')).toBe(true)
  }
  expect(engine.shots.shots).toHaveLength(100)
  for (const shot of engine.shots.shots) {
    if (shot === main) continue
    shot.move = ''
    shot.x = 500
    shot.y = 300
  }
  main.move = ''
  main.x = 10.9
  main.y = 20.2
  main.age = 2
  engine.shots.now = 16
  engine.shots.tick()
  expect(engine.shots.shots).toHaveLength(100)
  expect(engine.shots.shots.filter((shot) => shot.name === 'bt_mrv_b_child')).toHaveLength(1)
})

test('block hits end projectile updates and screen bounds are strict', () => {
  const ignore = makeEngine(() => true)
  let ignoreTrails = 0
  ignore.shots.blockHit = () => true
  ignore.shots.effects = {
    burst() {},
    explode() {},
    trail() {
      ignoreTrails++
    },
  }
  expect(ignore.shots.fire(playerOwner(), { ready: 0 }, 'bt_hammer')).toBe(true)
  const hammer = ignore.shots.shots[0]
  hammer.move = ''
  hammer.x = -1000
  hammer.y = 300
  hammer.age = 0
  ignore.shots.now = 16
  ignore.shots.tick()
  expect(ignore.shots.shots).toContain(hammer)
  expect(hammer.age).toBe(0)
  expect(ignoreTrails).toBe(0)

  const hit = makeEngine(() => false)
  let hitTrails = 0
  hit.shots.blockHit = () => true
  hit.shots.effects = {
    burst() {},
    explode() {},
    trail() {
      hitTrails++
    },
  }
  expect(hit.shots.fire(playerOwner(), { ready: 0 }, 'bt_charge')).toBe(true)
  const charge = hit.shots.shots[0]
  charge.move = ''
  charge.x = 400
  charge.y = 300
  charge.age = 2
  hit.shots.now = 16
  hit.shots.tick()
  expect(hit.shots.shots).not.toContain(charge)
  expect(hitTrails).toBe(0)

  const aliveAt = (name: string, x: number, y: number) => {
    const engine = makeEngine(() => false)
    engine.shots.fire(playerOwner(), { ready: 0 }, name)
    const shot = engine.shots.shots[0]
    shot.move = ''
    shot.x = x
    shot.y = y
    shot.age = 0
    engine.shots.now = 16
    engine.shots.tick()
    return engine.shots.shots.includes(shot)
  }
  expect(aliveAt('bt_charge', 0, 300)).toBe(false)
  expect(aliveAt('bt_charge', 799.9, 300)).toBe(true)
  expect(aliveAt('bt_charge', 800, 300)).toBe(false)
  expect(aliveAt('bt_charge', 400, 0)).toBe(false)
  expect(aliveAt('bt_charge', 400, 600)).toBe(false)
  expect(aliveAt('bt_charge', 400, -0.1)).toBe(false)
  expect(aliveAt('bt_hammer', -800, 300)).toBe(false)
  expect(aliveAt('bt_hammer', -799.9, 300)).toBe(true)
  expect(aliveAt('bt_hammer', 1600, 300)).toBe(false)
  expect(aliveAt('bt_hammer', 1599.9, 300)).toBe(true)
  expect(aliveAt('bt_hammer', 400, -600)).toBe(false)
  expect(aliveAt('bt_hammer', 400, -599.9)).toBe(true)
  expect(aliveAt('bt_hammer', 400, 1200)).toBe(false)
  expect(aliveAt('bt_hammer', 400, 1199.9)).toBe(true)
})

test('projectile overlap uses truncated coordinates and strict right and bottom edges', () => {
  const cases: [Body, Body, boolean, boolean][] = [
    [{ x: 219, y: 194, width: 32, height: 32 }, { x: 184, y: 214, width: 48, height: 48 }, false, true],
    [{ x: 103, y: 101, width: 2, height: 2 }, { x: 101, y: 102, width: 4, height: 4 }, false, true],
    [{ x: 101, y: 101, width: 2, height: 2 }, { x: 101, y: 102, width: 4, height: 4 }, true, true],
    [{ x: 101, y: 102, width: 2, height: 2 }, { x: 101, y: 102, width: 4, height: 4 }, false, true],
    [{ x: 128, y: 128, width: 32, height: 32 }, { x: 128, y: 146, width: 32, height: 32 }, false, true],
    [{ x: 300, y: 200, width: 64, height: 32 }, { x: 300, y: 300, width: 114, height: 110 }, true, true],
    [{ x: 300, y: 200, width: 64, height: 32 }, { x: 300, y: 315, width: 114, height: 110 }, true, true],
    [{ x: 300, y: 200, width: 64, height: 32 }, { x: 300, y: 316, width: 114, height: 110 }, false, false],
  ]
  for (const [projectile, creature, hero, overlap] of cases) {
    expect(touches(projectile, creature, true)).toBe(hero)
    expect(touches(projectile, creature, false)).toBe(overlap)
  }
})

test('seeking and drainGold projectiles ignore the player on the death tick', () => {
  const dead = makeCombat()
  dead.inv.hp = 0
  dead.inv.lives = 0
  dead.inv.score = 1000
  dead.combat.tick(false)
  expect(dead.combat.shots.targets.some((target) => target.player)).toBe(false)

  const { combat, inv, hero } = makeCombat()
  inv.hp = 1
  inv.lives = 0
  inv.score = 1000
  const enemy = {
    body: { x: 60, y: 260, width: 64, height: 64 },
    dir: 1,
    type: 'Orc',
    hostile: true,
  }
  expect(combat.shots.fire(enemy, { ready: 0 }, 'bt_charge')).toBe(true)
  const killer = combat.shots.shots.at(-1)!
  killer.x = hero.x
  killer.y = hero.y - 40
  killer.age = 2
  expect(combat.shots.fire(enemy, { ready: 0 }, 'bt_ghost')).toBe(true)
  const orb = combat.shots.shots.at(-1)!
  orb.x = hero.x
  orb.y = hero.y - 40
  orb.age = 2
  expect(combat.shots.fire(enemy, { ready: 0 }, 'bt_fireball')).toBe(true)
  const seeker = combat.shots.shots.at(-1)!
  seeker.x = 400
  seeker.y = hero.y - 40
  seeker.angle = 0
  seeker.age = 2
  combat.shots.now = 16
  combat.tick(false)
  expect(inv.hp).toBeLessThanOrEqual(0)
  expect(combat.consumeDeathCause()).toBe('Orc')
  expect(combat.consumeDeathCause()).toBe('Unknown')
  expect(inv.score).toBe(1000)
  expect(combat.popups.count).toBe(0)
  expect(seeker.angle).toBe(0)
  expect(combat.shots.targets.find((target) => target.player)?.hittable).toBe(false)
})

test('off-screen sparks and explosions stay alive until their animation ends', () => {
  const spark = captureEffects()
  spark.effects.trail(-1000, -1000, 0, 0, 0, 'red_particles', 1)
  expect(spark.images).toHaveLength(1)
  spark.effects.tick()
  expect(spark.images[0].destroyed).toBe(false)
  for (let i = 1; i < 34; i++) spark.effects.tick()
  expect(spark.images[0].destroyed).toBe(false)
  spark.effects.tick()
  expect(spark.images[0].destroyed).toBe(true)

  const explosion = captureEffects()
  explosion.effects.explode(900, 700, 16)
  expect(explosion.images[0]).toMatchObject({ x: 900, y: 700 })
  for (let i = 1; i < 24; i++) explosion.effects.tick()
  expect(explosion.images[0].destroyed).toBe(false)
  explosion.effects.tick()
  expect(explosion.images[0].destroyed).toBe(true)
})

test('burst sparks and trail offsets use the integer random stream', () => {
  const original = Math.random
  const values = [0.1, 0.5]
  let index = 0
  try {
    Math.random = () => values[index++ % values.length]
    const burst = captureEffects()
    burst.effects.burst(10.9, 20.2)
    expect(burst.images).toHaveLength(170)
    expect(burst.images[0]).toMatchObject({ x: 10, y: 20 })
    const radians = (Math.floor(0.1 * 32768) % 360) * 0.017453292
    const force = ((Math.floor(0.5 * 32768) % 700) + 100) * 0.005
    burst.effects.tick()
    expect(burst.images[0].x).toBeCloseTo(10 + Math.cos(radians) * force, 10)
    expect(burst.images[0].y).toBeCloseTo(20 + Math.sin(radians) * force, 10)

    const trailValues = [0.25, 0.75]
    let trailIndex = 0
    Math.random = () => trailValues[trailIndex++ % trailValues.length]
    const trail = captureEffects()
    trail.effects.trail(100.9, 200.2, 0, 8, 0, 'red_particles', 1)
    const rx = Math.floor(0.25 * 32768)
    const ry = Math.floor(0.75 * 32768)
    expect(trail.images[0]).toMatchObject({
      x: Math.trunc((rx & 15) - 8 + 100.9),
      y: Math.trunc((ry & 15) - 8 + 200.2),
    })

    const whiteValues = [0.3, 0.8]
    let whiteIndex = 0
    Math.random = () => whiteValues[whiteIndex++ % whiteValues.length]
    const white = captureEffects()
    white.effects.trail(100, 200, 0, 8, 0, 'white_particles', 1, '', 32)
    const wx = Math.floor(0.3 * 32768)
    const wy = Math.floor(0.8 * 32768)
    expect(white.images[0]).toMatchObject({
      x: Math.trunc((wx % 64) - 32 + 100),
      y: Math.trunc((wy % 32) - 16 + 200),
    })
  } finally {
    Math.random = original
  }
})

test('broken blocks emit four large explosions inside the block and hits truncate', async ({
  page,
}: {
  page: Page
}) => {
  await page.addInitScript(() => {
    let phaser: typeof Phaser | undefined
    Object.defineProperty(window, 'Phaser', {
      configurable: true,
      get: () => phaser,
      set: (value) => {
        phaser = value
        const Original = value?.Game
        if (!Original || (Original as { __bd2Captured?: boolean }).__bd2Captured) return
        function CapturedGame(this: unknown, ...args: ConstructorParameters<typeof Original>) {
          const game = new Original(...args)
          ;(window as unknown as { __bd2game?: unknown }).__bd2game = game
          return game
        }
        CapturedGame.prototype = Original.prototype
        Object.setPrototypeOf(CapturedGame, Original)
        ;(CapturedGame as { __bd2Captured?: boolean }).__bd2Captured = true
        value.Game = CapturedGame as typeof Original
      },
    })
  })
  await page.route('**/game/episode0.json', async (route) => {
    const response = await route.fetch()
    const episode: Episode = await response.json()
    const room = episode.rooms[965]
    room.mode = 0
    room.layers = [
      ['tile29', 200, 128, false, 'break', 32, 32, 1],
      ['tile29', 128, 128, false, 'break', 32, 32, 2],
    ]
    room.enemies = []
    room.hazards = {}
    room.messages = []
    room.items = []
    episode.portals = []
    episode.start = 965
    episode.player = [395, 397]
    await route.fulfill({ response, json: episode })
  })
  await page.goto(url + '?episode=1&hero=1')
  await expect(page.locator('canvas')).toHaveAttribute('data-room', '965')
  const result = await page.evaluate(() => {
    const state = window.__bd2game!.scene.scenes[0]
    const calls: { x: number; y: number; size?: number }[] = []
    state.combat.effects.explode = (x: number, y: number, size?: number) => {
      calls.push({ x, y, size })
      return undefined
    }
    const random = Math.random
    const values = [0.1, 0.4, 0.7, 0.95]
    let index = 0
    Math.random = () => values[index++ % values.length]
    let broken = false
    let medium = false
    try {
      broken = state.combat.shots.blockHit({ x: 210.7, y: 140.9, width: 8, height: 8 })
      medium = state.combat.shots.blockHit({ x: 140.9, y: 140.2, width: 8, height: 8 })
    } finally {
      Math.random = random
    }
    return { calls, broken, medium, score: state.inv.score }
  })
  expect(result.broken).toBe(true)
  expect(result.medium).toBe(true)
  expect(result.score).toBe(50)
  expect(result.calls).toHaveLength(5)
  const values = [0.1, 0.4, 0.7, 0.95]
  let seq = 0
  const expectedLarge = Array.from({ length: 4 }, () => ({
    x: 200 + (Math.floor(values[seq++ % values.length] * 32768) % 32),
    y: 128 + (Math.floor(values[seq++ % values.length] * 32768) % 32),
    size: undefined as number | undefined,
  }))
  expect(result.calls.slice(0, 4)).toEqual(expectedLarge)
  expect(result.calls[4]).toEqual({ x: 140, y: 140, size: 32 })
})
