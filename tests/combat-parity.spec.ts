import { expect, test, type Page } from './fixtures'
import { Combat } from '../web/combat'
import { Effects } from '../web/effects'
import { Hero } from '../web/movement'
import { Monster } from '../web/monsters'
import { Inventory } from '../web/shop'
import { Projectiles } from '../web/weapons'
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
  let bursts = 0
  const shots = new Projectiles(
    scene as never,
    source,
    wall,
    (name, x, y) => spawned.push({ name, x, y }),
    (p, limit) => drained.push({ x: p.x, y: p.y, limit }),
  )
  shots.group = group as never
  shots.effects = {
    burst: () => {
      bursts++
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
    bursts: () => bursts,
  }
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
  const { shots, exploded, spawned, bursts } = makeEngine()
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
  expect(bursts()).toBe(0)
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
