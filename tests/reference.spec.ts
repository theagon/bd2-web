import { test, expect } from './fixtures'
import { Monster } from '../web/monsters'
import { Combat } from '../web/combat'
import { Inventory } from '../web/shop'
import { Projectiles } from '../web/weapons'
import type { Episode, World } from '../web/world'

let world: World
test.beforeAll(async ({ request }) => {
  world = await (
    await request.get((process.env.GAME_URL || 'http://127.0.0.1:8082/') + 'game/world.json')
  ).json()
})
function makeMonster(type: string, wall = (x: number, y: number) => false) {
  const data = { type_name: type, x: 180, y: 100, dir: 1, hp: 500, boss: false }
  const sprite = {
    x: 180,
    y: 100,
    width: world.clips[type].width,
    height: world.clips[type].height,
    setFrame() {},
  }
  const shots = { now: 0, fire: () => true }
  const sounds: string[] = []
  const unit = new Monster(
    data,
    sprite as never,
    world,
    shots as never,
    wall,
    true,
    Infinity,
    () => '.',
    (s) => sounds.push(s),
  )
  const tick = (x = 180) => {
    shots.now += 16
    unit.tick({ x, y: 350, width: 64, height: 64 }, false, false)
  }
  return { unit, tick, sprite, sounds }
}
test('spider waits behind cover, dives at four pixels per tick and returns', () => {
  let blocked = true
  const { tick, sprite, sounds } = makeMonster('Spider', (_, y) => y >= 121 || (blocked && y >= 108))
  tick()
  expect(sprite.y).toBe(100)
  blocked = false
  tick()
  expect(sprite.y).toBe(100)
  const open = makeMonster('Spider', (_, y) => y >= 351)
  open.tick(790)
  expect(open.sprite.y).toBe(100)
  open.tick()
  expect(open.sprite.y).toBe(104)
  expect(open.sounds).toEqual(['spider'])
  for (let i = 0; i < 127; i++) open.tick(790)
  expect(open.sprite.y).toBe(100)
  expect(sounds).toEqual([])
})
test('Lepr crosses its spawn point twice in a 160-tick cycle', () => {
  const { tick, sprite } = makeMonster('Lepr', () => true)
  const sample = []
  for (let i = 1; i <= 160; i++) {
    tick(780)
    if (i % 20 === 0) sample.push(sprite.y)
  }
  expect(sample).toEqual([110, 120, 110, 100, 90, 80, 90, 100])
})
test('knight guard does not reduce damage, fly is immune', () => {
  const knight = makeMonster('-bb-_Knight').unit
  knight.damage(100)
  knight.damage(100)
  expect(knight.data.hp).toBe(300)
  const fly = makeMonster('Fly').unit
  fly.damage(100)
  expect(fly.data.hp).toBe(500)
})

type Stub = {
  x: number
  y: number
  width: number
  height: number
  key: string
  frame: number
  destroyed: boolean
  setDepth(depth: number): Stub
  setOrigin(): Stub
  setVisible(): Stub
  setPosition(x: number, y: number): Stub
  setFrame(frame: number): Stub
  setCrop(): Stub
  setAlpha(): Stub
  play(): Stub
  stop(): Stub
  destroy(): Stub
}

function makeStub(x = 0, y = 0, key = '', width = 32, height = 32, frame = 0): Stub {
  const stub: Stub = {
    x,
    y,
    width,
    height,
    key,
    frame,
    destroyed: false,
    setDepth: () => stub,
    setOrigin: () => stub,
    setVisible: () => stub,
    setPosition: (nx, ny) => {
      stub.x = nx
      stub.y = ny
      return stub
    },
    setFrame: (next) => {
      stub.frame = next
      return stub
    },
    setCrop: () => stub,
    setAlpha: () => stub,
    play: () => stub,
    stop: () => stub,
    destroy: () => {
      stub.destroyed = true
      return stub
    },
  }
  return stub
}

function fakeScene(world: World, sounds: string[] = []) {
  const group = { add() {} }
  const scene = {
    add: {
      image: (x: number, y: number, key: string, frame = 0) => {
        const clip = world.clips[key]
        return makeStub(x, y, key, clip?.width ?? 100, clip?.height ?? 20, frame)
      },
      sprite: (x: number, y: number, key: string) => {
        const clip = world.clips[key]
        return makeStub(x, y, key, clip?.width ?? 32, clip?.height ?? 32)
      },
      container: () => ({ add() {}, setVisible: () => ({}) }),
    },
    sound: { play: (name: string) => sounds.push(name) },
    textures: { exists: () => false },
    time: { now: 0 },
  }
  return { scene, group: group as never }
}

function makeCombat(world: World, score = 0, sounds: string[] = []) {
  const { scene, group } = fakeScene(world, sounds)
  const inv = new Inventory(1, world.goods)
  inv.score = score
  const episode = {
    hp: { Bat: 10, Bee: 100, '-bb-_Gribarus': 5000 },
    rooms: {
      0: {
        grid: Array(35).fill('.'.repeat(50)),
        hazards: {},
        enemies: [],
        items: [],
        messages: [],
      },
    },
  } as unknown as Episode
  const hero = {
    room: 0,
    x: 200,
    y: 300,
    direction: 'right',
    action: 'go1',
    slow: 0,
  }
  const combat = new Combat(scene as never, hero as never, inv, world, episode)
  combat.enter([], group)
  return { combat, inv, hero, group, scene }
}

function makeProjectiles(world: World) {
  const { scene, group } = fakeScene(world)
  const spawned: string[] = []
  let bursts = 0
  const shots = new Projectiles(
    scene as never,
    world,
    () => false,
    (name) => spawned.push(name),
    () => {},
  )
  shots.group = group
  shots.effects = {
    burst: () => {
      bursts++
    },
    trail() {},
  }
  return { shots, spawned, bursts: () => bursts }
}

function withRandom(value: number, run: () => void) {
  const previous = Math.random
  Math.random = () => value
  try {
    run()
  } finally {
    Math.random = previous
  }
}

test('firing at the projectile limit still plays sound and consumes ammo', () => {
  const sounds: string[] = []
  const { combat } = makeCombat(world, 0, sounds)
  combat.shots.shots = Array.from({ length: 100 }, () => ({}) as never)
  const slot = { name: 'bt_crescent', level: 1, remaining: 4, item: false, ready: 0 }
  const owner = {
    body: { x: 200, y: 300, width: 64, height: 64 },
    dir: 1,
    type: 'Dwarf1',
    hostile: false,
  }
  const fired = (
    combat as unknown as {
      fireWeapon(owner: unknown, slot: unknown): boolean
    }
  ).fireWeapon(owner, slot)
  expect(fired).toBe(true)
  expect(slot.remaining).toBe(3)
  expect(combat.shots.shots).toHaveLength(100)
  expect(sounds).toEqual(['weapon.crescent'])
})

test('MRV ballistic increments age before its first movement to skip the random kick', () => {
  const { shots } = makeProjectiles(world)
  const owner = { body: { x: 100, y: 200, width: 32, height: 32 }, hostile: false, dir: 1, type: 'Dwarf1' }
  withRandom(0.99, () => {
    expect(shots.fire(owner as never, { ready: 0 }, 'bt_mrv_b_main')).toBe(true)
    const shot = shots.shots[0] as never as { angle: number; age: number; turn: number }
    const initial = shot.angle
    shots.tick()
    expect(shot.age).toBeGreaterThanOrEqual(2)
    expect(shot.angle).toBe((initial + shot.turn * 2) % 360)
  })
})

test('Ring5 fires the equipped weapon automatically without an orbit shot', () => {
  const { combat, inv } = makeCombat(world)
  inv.belt.slots[0] = { name: 'bt_fireball', item: false, remaining: 10, ready: 0 }
  inv.belt.slots[5] = { name: 'Ring5', item: true, remaining: 60, ready: 0 }
  combat.tick(false)
  expect(combat.shots.shots.map((shot) => shot.name)).toEqual(['bt_fireball'])
  expect(inv.weapon.remaining).toBe(9)
  combat.tick(false)
  expect(combat.shots.shots.map((shot) => shot.name)).toEqual(['bt_fireball'])
  expect(inv.weapon.remaining).toBe(9)
  inv.weapon.ready = 0
  combat.tick(false)
  expect(combat.shots.shots.filter((shot) => shot.name === 'bt_fireball')).toHaveLength(2)
  expect(inv.weapon.remaining).toBe(8)
})

test('ghost drainGold steals 1 to 4 within 50 px of the player centre and shows a popup', () => {
  const { combat: close, inv: closeInv } = makeCombat(world, 1000)
  close.shots.fire(
    { body: { x: 180, y: 340, width: 64, height: 64 }, dir: 1, type: 'Ghost', hostile: true },
    { ready: 0 },
    'bt_ghost',
  )
  close.tick(false)
  expect(closeInv.score).toBeGreaterThanOrEqual(996)
  expect(closeInv.score).toBeLessThanOrEqual(999)
  expect(close.popups.count).toBe(1)

  const { combat: far, inv: farInv } = makeCombat(world, 1000)
  far.shots.fire(
    { body: { x: 240, y: 340, width: 64, height: 64 }, dir: 1, type: 'Ghost', hostile: true },
    { ready: 0 },
    'bt_ghost',
  )
  far.tick(false)
  expect(farInv.score).toBe(1000)
  expect(far.popups.count).toBe(0)
})

test('storm casts replace only the previous group of the same kind', () => {
  const { shots } = makeProjectiles(world)
  const owner = {
    body: { x: 100, y: 100, width: 96, height: 80 },
    dir: 1,
    type: 'Dwarf1',
    hostile: false,
  }
  const slot = { ready: 0 }
  const live = () => shots.shots.filter((shot) => !shot.gone)
  const count = (name: string) => live().filter((shot) => shot.name === name).length
  const cast = (name: string, now: number) => {
    slot.ready = 0
    shots.now = now
    expect(shots.fire(owner, slot, name)).toBe(true)
  }

  cast('bt_storm', 0)
  expect(live()).toHaveLength(31)
  expect(count('bt_storm99')).toBe(0)

  // A first storm99 cast clears ungrouped projectiles, not the separate storm group.
  cast('bt_storm99', 1000)
  expect(live()).toHaveLength(62)
  expect(count('bt_storm99')).toBe(31)
  expect(live().filter((shot) => shot.name !== 'bt_storm99')).toHaveLength(31)

  cast('bt_storm', 2000)
  expect(live()).toHaveLength(62)
  expect(count('bt_storm99')).toBe(31)
  expect(live().filter((shot) => shot.name !== 'bt_storm99')).toHaveLength(31)
  const stormGroup = live().find((shot) => shot.name === 'bt_storm')!.group
  const storm99Group = live().find((shot) => shot.name === 'bt_storm99')!.group
  expect(stormGroup).not.toBe(storm99Group)

  cast('bt_storm99', 3000)
  expect(live()).toHaveLength(62)
  expect(count('bt_storm99')).toBe(31)
  expect(live().find((shot) => shot.name === 'bt_storm99')!.group).not.toBe(storm99Group)
  expect(live().filter((shot) => shot.name !== 'bt_storm99')[0].group).toBe(stormGroup)
})

test('Gribarus seed transformations match the original modes', () => {
  const owner = {
    body: { x: 100, y: 100, width: 128, height: 128 },
    dir: 1,
    type: '-bb-_Gribarus',
    hostile: true,
  }
  const spawnSeed = () => {
    const made = makeProjectiles(world)
    made.shots.fire(owner, { ready: 0 }, 'bt_gribarus')
    return { ...made, seed: made.shots.shots.find((shot) => shot.name === 'bt_gribarus')! }
  }

  const ball = spawnSeed()
  withRandom(0, () => expect(ball.shots.releaseSpores(1)).toBe(true))
  expect(ball.seed.phase).toBe(101)
  expect(ball.seed.move).toBe('ball')
  expect(ball.seed.speed).toBe(1)
  expect(ball.seed.turn).toBe(3)
  expect(ball.spawned).toEqual([])

  const seek = spawnSeed()
  withRandom(0.6, () => expect(seek.shots.releaseSpores(1)).toBe(true))
  expect(seek.seed.phase).toBe(103)
  expect(seek.seed.move).toBe('seek')

  for (const [value, kind] of [
    [0.3, 'Bee'],
    [0.8, 'Bat'],
  ] as const) {
    const transformed = spawnSeed()
    withRandom(value, () => expect(transformed.shots.releaseSpores(1)).toBe(true))
    expect(transformed.seed.gone).toBe(true)
    expect(transformed.spawned).toEqual([kind])
    expect(transformed.bursts()).toBe(1)
  }
})

test('Gribarus death removes every untransformed seed', () => {
  const { scene, group } = fakeScene(world)
  const inv = new Inventory(1, world.goods)
  const episode = {
    hp: { '-bb-_Gribarus': 5000 },
    rooms: {
      0: {
        grid: Array(35).fill('.'.repeat(50)),
        hazards: {},
        enemies: [],
        items: [],
        messages: [],
      },
    },
  } as unknown as Episode
  const hero = { room: 0, x: 200, y: 300, direction: 'right', action: 'go1', slow: 0 }
  const combat = new Combat(scene as never, hero as never, inv, world, episode)
  combat.enter(
    [{ type_name: '-bb-_Gribarus', x: 400, y: 300, dir: 1, hp: 5000, boss: false }],
    group,
  )
  combat.shots.fire(combat.units[0], { ready: 0 }, 'bt_gribarus')
  expect(combat.shots.shots.filter((shot) => shot.phase === 100)).toHaveLength(1)
  combat.units[0].damage(6000)
  combat.tick(false)
  expect(combat.shots.shots.filter((shot) => shot.name === 'bt_gribarus')).toHaveLength(0)
})
