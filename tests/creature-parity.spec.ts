import { expect, test } from './fixtures'
import { Monster, type MonsterBody } from '../web/monsters'
import { Combat } from '../web/combat'
import { Hero } from '../web/movement'
import { Inventory } from '../web/shop'
import { Projectiles } from '../web/weapons'
import type { Enemy, Episode, World } from '../web/world'

const url = process.env.GAME_URL || 'http://127.0.0.1:8082/'
let world: World
let base: Episode

test.beforeAll(async ({ request }) => {
  world = await (await request.get(url + 'game/world.json')).json()
  base = await (await request.get(url + 'game/episode0.json')).json()
})

type Target = { x: number; y: number; width: number; height: number }

function grid(solid: (column: number, row: number) => boolean) {
  const rows = Array.from({ length: 35 }, (_, row) =>
    Array.from({ length: 50 }, (_, column) => (solid(column, row) ? '#' : '.')).join(''),
  )
  const put = (column: number, row: number, value: string) => {
    rows[row] = rows[row].slice(0, column) + value + rows[row].slice(column + 1)
  }
  return {
    rows,
    put,
    wall: (x: number, y: number) => rows[Math.floor(y / 16)]?.[Math.floor(x / 16)] === '#',
    cell: (x: number, y: number) => rows[Math.floor(y / 16)]?.[Math.floor(x / 16)] ?? '.',
  }
}

function makeMonster(
  type: string,
  options: {
    x?: number
    y?: number
    dir?: number
    hp?: number
    hostile?: boolean
    expires?: number
    wall?: (x: number, y: number) => boolean
    cell?: (x: number, y: number) => string
  } = {},
) {
  const clip = world.clips[type]
  const data: Enemy = {
    type_name: type,
    x: options.x ?? 180,
    y: options.y ?? 399,
    dir: options.dir ?? 1,
    hp: options.hp ?? 500,
    boss: false,
  }
  const frames: number[] = []
  const body: MonsterBody = {
    x: data.x,
    y: data.y,
    width: clip.width,
    height: clip.height,
    setFrame(frame: number) {
      frames.push(frame)
    },
    setPosition(x, y) {
      this.x = x
      this.y = y
      return this
    },
  }
  const calls: { weapon: string; angle?: number; dir: number }[] = []
  const sounds: string[] = []
  const shots = {
    now: 0,
    fire(
      owner: { dir: number },
      slot: { ready: number; level?: number },
      weapon: string,
      _level?: number,
      angle?: number,
    ) {
      calls.push({ weapon, angle, dir: owner.dir })
      const arsenal = world.arsenal[weapon]
      const rule = arsenal?.levels[Math.max(0, (slot.level ?? 1) - 1)] ?? arsenal?.levels[0]
      slot.ready = shots.now + (rule?.reloadMs ?? 0)
      return true
    },
  }
  const unit = new Monster(
    data,
    body,
    world,
    shots as never,
    options.wall ?? (() => false),
    options.hostile ?? true,
    options.expires ?? Infinity,
    options.cell ?? (() => '.'),
    (name) => sounds.push(name),
  )
  const tick = (
    target: Target | null = { x: 400, y: 399, width: 64, height: 64 },
    alarm = false,
    pin = false,
    currentRoom = true,
  ) => {
    shots.now += 16
    unit.tick(target, alarm, pin, currentRoom)
  }
  return { unit, data, body, shots, calls, sounds, frames, tick }
}

type Internals = Record<string, any>

function fakeScene() {
  const sounds: string[] = []
  const image = (x: number, y: number, key: string) => {
    const item = {
      x,
      y,
      key,
      frame: 0,
      visible: true,
      destroyed: false,
      setDepth() { return item },
      setOrigin() { return item },
      setPosition(nx: number, ny: number) { item.x = nx; item.y = ny; return item },
      setFrame(frame: number) { item.frame = frame; return item },
      setVisible(visible: boolean) { item.visible = visible; return item },
      setCrop() { return item },
      setAlpha() { return item },
      play() { return item },
      stop() { return item },
      destroy() { item.destroyed = true },
    }
    return item
  }
  return {
    sounds,
    group: { add() {}, removeAll() {} },
    scene: {
      add: { sprite: image, image, container: () => ({ add() {}, setVisible() {} }) },
      sound: { play: (name: string) => sounds.push(name) },
      textures: { exists: () => false },
      time: { now: 0 },
    },
  }
}

function makeEpisode(enemies: Enemy[], player: [number, number] = [780, 399]) {
  const episode = structuredClone(base)
  episode.start = 965
  episode.player = player
  episode.portals = []
  episode.keys = 0
  const floor = Array.from({ length: 35 }, (_, row) => (row < 25 ? '.' : '#').repeat(50))
  const room = (list: Enemy[]) => ({
    ...episode.rooms[965],
    grid: floor,
    items: [],
    hiddenItems: [],
    enemies: list,
    hazards: {},
    messages: [],
    layers: [],
    clear: 0,
  })
  episode.rooms = {
    964: room([]),
    965: room(enemies),
    966: room([]),
    885: room([]),
  }
  return episode
}

function enemy(type_name: string, x: number, y: number, hp: number, boss = false): Enemy {
  return { type_name, x, y, dir: 1, hp, boss }
}

function makeCombat(enemies: Enemy[], player: [number, number] = [780, 399], pin = false) {
  const episode = makeEpisode(enemies, player)
  const { scene, group, sounds } = fakeScene()
  const inv = new Inventory(1, world.goods)
  if (pin) inv.belt.slots[1] = { name: 'ItemPin', remaining: 10000, item: true, ready: 0 }
  const combat = new Combat(scene as never, new Hero(episode), inv, world, episode)
  combat.enter(episode.rooms[965].enemies, group as never)
  return { combat, inv, hero: new Hero(episode), episode, sounds }
}

test('calm Orc enters stairs, follows the 45 degree line and does not attack while climbing', () => {
  const scene = grid(
    (column, row) => row === 25 || (row >= 18 && row <= 24 && column === 10 + (24 - row)),
  )
  scene.put(10, 24, 'H')
  scene.put(10, 25, '#')
  for (let i = 1; i <= 6; i++) scene.put(10 + i, 24 - i, 'H')
  const orc = makeMonster('Orc', { x: 162, y: 399, wall: scene.wall, cell: scene.cell })
  const state = orc.unit as unknown as Internals
  state.nextAction = Number.MAX_SAFE_INTEGER
  state.use = false
  for (let i = 0; i < 8 && !state.climbing; i++) orc.tick(null)
  expect(state.climbing).toBe(1)
  const x = orc.body.x
  const y = orc.body.y
  expect(y).toBeLessThan(399)
  const target = { x: x + 4, y: y - 20, width: 64, height: 64 }
  orc.tick(target)
  expect(orc.body.x).toBeGreaterThan(x)
  expect(orc.body.y).toBeLessThan(y)
  expect(state.attack).toBe('')
  expect(orc.calls).toEqual([])

  const top = grid((_column, row) => row === 25)
  top.put(10, 24, 'h')
  const blocked = makeMonster('Orc', { x: 162, y: 399, wall: top.wall, cell: top.cell })
  const blockedState = blocked.unit as unknown as Internals
  blockedState.nextAction = Number.MAX_SAFE_INTEGER
  blockedState.use = false
  for (let i = 0; i < 10; i++) blocked.tick(null)
  expect(blockedState.stairsMode).toBe(4)
  expect(blockedState.climbing).toBe(0)
})

test('mounting stairs exits to grounded when no stair remains below', () => {
  const scene = grid(
    (column, row) => row === 25 || (row >= 22 && row <= 24 && column === 10 + (24 - row)),
  )
  scene.put(10, 24, 'H')
  scene.put(11, 23, 'H')
  scene.put(12, 22, 'H')
  const orc = makeMonster('Orc', { x: 162, y: 399, wall: scene.wall, cell: scene.cell })
  const state = orc.unit as unknown as Internals
  state.nextAction = Number.MAX_SAFE_INTEGER
  state.use = true
  for (let i = 0; i < 20 && !state.climbing; i++) orc.tick(null)
  expect(state.climbing).toBe(1)
  for (let i = 0; i < 40 && state.climbing; i++) orc.tick(null)
  expect(state.climbing).toBe(0)
})

test('Zealot moves at a steady two pixels while Fish keeps its two or three pixel roll', () => {
  const original = Math.random
  try {
    Math.random = () => 0.99
    const zealot = makeMonster('Zealot', { x: 200, y: 300 })
    const zs = zealot.unit as unknown as Internals
    zs.nextAction = Number.MAX_SAFE_INTEGER
    for (let i = 0; i < 6; i++) zealot.tick({ x: 700, y: 300, width: 64, height: 64 })
    expect(zealot.body.x).toBe(212)

    const fastFish = makeMonster('Fish', { x: 200, y: 300 })
    ;(fastFish.unit as unknown as Internals).nextAction = Number.MAX_SAFE_INTEGER
    for (let i = 0; i < 6; i++) fastFish.tick({ x: 700, y: 300, width: 64, height: 64 })
    expect(fastFish.body.x).toBe(218)

    Math.random = () => 0.01
    const slowFish = makeMonster('Fish', { x: 200, y: 300 })
    ;(slowFish.unit as unknown as Internals).nextAction = Number.MAX_SAFE_INTEGER
    for (let i = 0; i < 6; i++) slowFish.tick({ x: 700, y: 300, width: 64, height: 64 })
    expect(slowFish.body.x).toBe(212)

    const edge = makeMonster('Zealot', { x: 792, y: 300, dir: 1 })
    ;(edge.unit as unknown as Internals).nextAction = Number.MAX_SAFE_INTEGER
    edge.tick({ x: 700, y: 300, width: 64, height: 64 })
    expect(edge.body.x).toBe(794)
    expect((edge.unit as unknown as Internals).dir).toBe(-1)
  } finally {
    Math.random = original
  }
})

test('direct-fire monsters shoot without a target only in the current room and Frog sounds at gobegin', () => {
  for (const type of ['Bat', 'Bee', 'Spider', 'Dendroid', 'Frog']) {
    const unit = makeMonster(type, { x: 180, y: 300 })
    const state = unit.unit as unknown as Internals
    state.nextAction = Number.MAX_SAFE_INTEGER
    unit.tick(null)
    expect(unit.calls.length, type).toBeGreaterThan(0)
    const before = unit.calls.length
    unit.tick(null, false, false, false)
    expect(unit.calls.length, `${type} background`).toBe(before)
  }

  const floor = grid((_column, row) => row === 25)
  const frog = makeMonster('Frog', {
    x: 180,
    y: 399,
    wall: floor.wall,
    cell: floor.cell,
  })
  const frogState = frog.unit as unknown as Internals
  frogState.nextAction = Number.MAX_SAFE_INTEGER
  frogState.use = false
  for (let i = 0; i < 80 && !frog.sounds.includes('frog'); i++) frog.tick(null)
  expect(frog.sounds).toContain('frog')
})

test('attack visibility uses clamped aiming rays and both non-aiming rays', () => {
  const high = makeMonster('Orc', {
    x: 180,
    y: 10,
    wall: () => false,
  })
  const highTarget = { x: 260, y: 40, width: 64, height: 64 }
  expect(high.unit.sees(highTarget)).toBe(true)

  const lowCover = (column: number, row: number) => grid((_c, _r) => false)
  const covered = makeMonster('Pikeman', {
    x: 180,
    y: 399,
    wall: (_x, y) => y > 372,
  })
  const sameHeight = { x: 260, y: 399, width: 64, height: 64 }
  expect(covered.unit.sees(sameHeight)).toBe(false)
  const open = makeMonster('Pikeman', { x: 180, y: 399 })
  expect(open.unit.sees(sameHeight)).toBe(true)
  void lowCover
})

test('head collision stops jump ascent and monsters falling offscreen keep falling', () => {
  const scene = grid((column, row) => row === 24 || (row === 16 && column >= 8 && column <= 12))
  const orc = makeMonster('Orc', { x: 176, y: 383, wall: scene.wall, cell: scene.cell })
  const state = orc.unit as unknown as Internals
  state.nextAction = Number.MAX_SAFE_INTEGER
  state.jump = 160
  let blocked = false
  for (let i = 0; i < 20; i++) {
    orc.tick(null)
    if (state.falling && state.jump === 0) {
      blocked = true
      break
    }
  }
  expect(blocked).toBe(true)
  expect(orc.body.y).toBeGreaterThan(340)

  const pit = makeMonster('Orc', { x: 180, y: 520, wall: () => false })
  const pitState = pit.unit as unknown as Internals
  pitState.nextAction = Number.MAX_SAFE_INTEGER
  pitState.falling = true
  for (let i = 0; i < 10; i++) pit.tick(null)
  expect(pit.body.y).toBeGreaterThan(544)
  expect(pit.body.y).toBeLessThan(600)
})

test('Knight shows Jump3 during fast falling and only fires slot 1 below 150 falling velocity', () => {
  const knight = makeMonster('-bb-_Knight', { x: 180, y: 300 })
  const state = knight.unit as unknown as Internals
  state.nextAction = Number.MAX_SAFE_INTEGER
  state.falling = true
  state.jump = 0
  state.fallVelocity = 200
  state.motion = 'jump2'
  knight.tick(null)
  expect(state.motion.startsWith('jump3')).toBe(true)
  expect(knight.calls).toEqual([])

  const slow = makeMonster('-bb-_Knight', { x: 180, y: 300 })
  const slowState = slow.unit as unknown as Internals
  slowState.nextAction = Number.MAX_SAFE_INTEGER
  slowState.falling = true
  slowState.jump = 0
  slowState.fallVelocity = 40
  slow.tick(null)
  expect(slowState.motion.startsWith('jump2')).toBe(true)
  expect(slow.calls.some((call) => call.weapon)).toBe(true)

  const rising = makeMonster('-bb-_Knight', { x: 180, y: 300 })
  const risingState = rising.unit as unknown as Internals
  risingState.nextAction = Number.MAX_SAFE_INTEGER
  risingState.falling = true
  risingState.jump = 0
  risingState.fallVelocity = -3
  risingState.motion = 'jump1left'
  rising.tick(null)
  expect(risingState.motion).toBe('jump1left')
  expect(rising.calls).toEqual([])
})

test('Bee Queen second weapon aims and uses the aimed ray; initial facing is left', () => {
  const queen = makeMonster('-bb-_Bee', { x: 200, y: 300, dir: 1 })
  const state = queen.unit as unknown as Internals
  expect(state.dir).toBe(-1)
  state.nextAction = Number.MAX_SAFE_INTEGER
  state.current = 1
  state.queenFlying = false
  const target = { x: 500, y: 250, width: 64, height: 64 }
  queen.tick(target)
  expect(state.aim).toBe(true)
  state.current = 0
  queen.tick(target)
  expect(state.aim).toBe(false)
})

test('Helicopter first weapon freezes its flight during an attack while the second weapon moves', () => {
  const chopper = makeMonster('Helicopter', { x: 180, y: 300 })
  const state = chopper.unit as unknown as Internals
  state.nextAction = Number.MAX_SAFE_INTEGER
  state.use = false
  state.flight = { x: 400, y: 300, fromX: 180, fromY: 300, speed: 3 }
  state.attack = 'strike1'
  state.current = 0
  chopper.tick({ x: 700, y: 100, width: 64, height: 64 })
  expect(chopper.body.x).toBe(180)
  state.current = 1
  chopper.tick({ x: 700, y: 100, width: 64, height: 64 })
  expect(chopper.body.x).toBe(183)
})

test('Spider faces down while hanging and dropping and up while climbing, firing rightward', () => {
  const spider = makeMonster('Spider', { x: 180, y: 100, dir: -1, wall: (_x, y) => y >= 300 })
  const state = spider.unit as unknown as Internals
  expect(state.dir).toBe(3)
  spider.tick(null)
  expect(spider.calls.length).toBeGreaterThan(0)
  expect(spider.calls[spider.calls.length - 1].angle).toBeUndefined()
  expect(state.dir).toBe(3)
  const target = { x: 180, y: 200, width: 64, height: 64 }
  spider.tick(target)
  expect(state.phase).toBe(1)
  expect(state.dir).toBe(3)
  for (let i = 0; i < 100 && state.phase > 0; i++) spider.tick(target)
  expect(state.phase).toBe(-1)
  expect(state.dir).toBe(2)
  for (let i = 0; i < 100 && state.phase < 0; i++) spider.tick(null)
  expect(state.phase).toBe(0)
  expect(state.dir).toBe(3)
})

test('WoodArcher throttles facing changes to 500 ms and faces left on equal x', () => {
  const archer = makeMonster('WoodArcher', { x: 300, y: 399, dir: 1 })
  const state = archer.unit as unknown as Internals
  state.nextAction = Number.MAX_SAFE_INTEGER
  state.attackRange = 0
  const target = { x: 200, y: 399, width: 64, height: 64 }
  archer.tick(target)
  expect(state.dir).toBe(1)
  for (let i = 0; i < 32; i++) archer.tick(target)
  expect(state.dir).toBe(-1)
  archer.tick({ ...target, x: 400 })
  expect(state.dir).toBe(-1)
  for (let i = 0; i < 32; i++) archer.tick({ ...target, x: 400 })
  expect(state.dir).toBe(1)

  const equal = makeMonster('WoodArcher', { x: 300, y: 399, dir: 1 })
  const equalState = equal.unit as unknown as Internals
  equalState.nextAction = Number.MAX_SAFE_INTEGER
  equalState.attackRange = 0
  for (let i = 0; i < 33; i++) equal.tick({ x: 300, y: 399, width: 64, height: 64 })
  expect(equalState.dir).toBe(-1)
})

test('marked bosses respawn off-screen and keep the empty boss frame visible after death', () => {
  const { combat } = makeCombat([enemy('Frog', 180, 399, 60, true)])
  const internal = combat as unknown as {
    bossFrame: { visible: boolean }
    bossBar: { visible: boolean; frame: unknown }
  }
  expect(internal.bossFrame.visible).toBe(true)
  expect(internal.bossBar.visible).toBe(true)
  combat.tick(false)
  const boss = combat.units[0]
  boss.damage(1000)
  combat.tick(false)
  expect(internal.bossFrame.visible).toBe(true)
  expect(internal.bossBar.visible).toBe(false)

  combat.leave()
  expect(internal.bossFrame.visible).toBe(false)
  const cast = combat as unknown as {
    updateBackgroundRoom(roomId: number): void
    originals: Map<Enemy, { max: number; revive: number }>
  }
  const data = (combat as unknown as { episode: Episode }).episode.rooms[965].enemies[0]
  cast.originals.get(data)!.revive = 0
  cast.updateBackgroundRoom(965)
  const state = (combat as unknown as { rooms: Map<number, { units: Monster[] }> }).rooms.get(965)!
  expect(state.units.some((unit) => unit.data === data)).toBe(true)
  expect(data.hp).toBe(60)
})


test('Bat summons screech immediately while from-seed Bats start calm and silent', () => {
  const friendly = makeCombat([])
  const owner = { body: { x: 180, y: 399, width: 96, height: 80 }, type: 'Dwarf1', dir: 1, hostile: false }
  expect(friendly.combat.shots.fire(owner, { ready: 0 }, 'bt_summon_bat')).toBe(true)
  expect(friendly.sounds.filter((name) => name === 'creatures.bat')).toHaveLength(1)
  const summoned = friendly.combat.units[0]
  expect((summoned as unknown as Internals).mode).toBe(-1)
  friendly.combat.tick(false)
  expect(friendly.sounds.filter((name) => name === 'creatures.bat')).toHaveLength(1)

  const closeSeed = makeCombat([], [260, 399])
  const seedData = enemy('Bat', 200, 300, closeSeed.episode.hp.Bat)
  ;(closeSeed.combat as unknown as { add(...args: unknown[]): void }).add(
    seedData,
    true,
    closeSeed.combat.shots.now + 10000,
    true,
  )
  expect(closeSeed.sounds).toEqual([])
  const seedBat = closeSeed.combat.units[0]
  expect((seedBat as unknown as Internals).mode).toBe(1)
  ;(seedBat as unknown as Internals).nextAction = Number.MAX_SAFE_INTEGER
  ;(seedBat as unknown as Internals).shots.now = 16
  closeSeed.combat.tick(false)
  expect(closeSeed.sounds).toEqual([])
  expect((seedBat as unknown as Internals).mode).toBe(2)

  const farSeed = makeCombat([], [780, 399])
  const farData = enemy('Bat', 200, 300, farSeed.episode.hp.Bat)
  ;(farSeed.combat as unknown as { add(...args: unknown[]): void }).add(
    farData,
    true,
    farSeed.combat.shots.now + 10000,
    true,
  )
  const farBat = farSeed.combat.units[0]
  ;(farBat as unknown as Internals).nextAction = Number.MAX_SAFE_INTEGER
  ;(farBat as unknown as Internals).shots.now = 16
  farSeed.combat.tick(false)
  expect(farSeed.sounds).toEqual([])
  expect((farBat as unknown as Internals).mode).toBe(1)
  expect((farBat as unknown as Internals).flight?.speed).toBe(2)
})

test('Bat arrival avoids perching while a sibling is chasing', () => {
  const scene = grid((_column, row) => row === 4)
  const bat = makeMonster('Bat', { x: 200, y: 300, wall: scene.wall, cell: scene.cell })
  const sibling = makeMonster('Bat', { x: 300, y: 300, wall: scene.wall, cell: scene.cell }).unit
  const state = bat.unit as unknown as Internals
  state.nextAction = Number.MAX_SAFE_INTEGER
  state.use = false
  state.mode = 1
  state.perched = false
  state.flight = undefined
  ;(sibling as unknown as Internals).mode = 2
  bat.unit.siblings = [bat.unit, sibling]
  const target = { x: 500, y: 352, width: 64, height: 64 }
  bat.tick(target)
  expect(state.mode).toBe(1)
  expect(state.perched).toBe(false)
  expect(state.flight).toBeDefined()
  expect(Math.abs(state.flight.x - target.x)).toBeLessThanOrEqual(101)
  expect(Math.abs(state.flight.y - target.y + target.height / 2)).toBeLessThanOrEqual(101)
})


test('background SkeletonArcher sink sound plays while the player is elsewhere', () => {
  const { combat, episode, sounds } = makeCombat([])
  const cast = combat as unknown as {
    makeMonster(roomId: number, data: Enemy, hostile: boolean, expires: number): Monster
    roomState(roomId: number): { units: Monster[] }
    updateBackgroundRoom(roomId: number): void
  }
  const data = enemy('Archer', 180, 399, 100)
  episode.rooms[964].enemies = [data]
  const unit = cast.makeMonster(964, data, true, Infinity)
  const state = unit as unknown as Internals
  state.state = 'stay1'
  state.use = false
  state.attack = false
  state.nextAction = Number.MAX_SAFE_INTEGER
  cast.roomState(964).units.push(unit)
  cast.updateBackgroundRoom(964)
  expect(sounds).toContain('creatures.skel_down')
})
