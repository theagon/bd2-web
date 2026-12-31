import { expect, test } from './fixtures'
import { knightJump, Monster, type MonsterBody } from '../web/monsters'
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
  const calls: { weapon: string; angle?: number; dir: number; x?: number; y?: number }[] = []
  const sounds: string[] = []
  const spores: number[] = []
  const shots = {
    now: 0,
    releaseSpores(limit: number) {
      spores.push(limit)
      return true
    },
    fire(
      owner: { dir: number; body?: { x: number; y: number } },
      slot: { ready: number; level?: number },
      weapon: string,
      _level?: number,
      angle?: number,
    ) {
      calls.push({ weapon, angle, dir: owner.dir, x: owner.body?.x, y: owner.body?.y })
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
    player?: Target | null,
  ) => {
    shots.now += 16
    unit.tick(target, alarm, pin, currentRoom, player)
  }
  return { unit, data, body, shots, calls, sounds, spores, frames, tick }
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


test('butterflies do not attack or hurt the player when overlapping', () => {
  const { combat, inv } = makeCombat([enemy('Fly', 400, 399, 30)], [400, 399])
  inv.hp = 100
  for (let i = 0; i < 60; i++) combat.tick(false)
  expect(inv.hp).toBe(100)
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

const floor = (row = 25) => (x: number, y: number) =>
  Math.floor(y / 16) >= row

test('aggression starts active for pre-step, flips after it, and uses strict timing', () => {
  const original = Math.random
  try {
    Math.random = () => 0
    const snake = makeMonster('Snake', { x: 180, y: 399, dir: 1, wall: floor() })
    const state = snake.unit as unknown as Internals
    snake.tick(null)
    expect(state.use).toBe(false)
    expect(snake.body.x).toBe(182)
    expect(state.nextAction).toBe(3016)
    snake.tick(null)
    expect(snake.body.x).toBe(182)
    state.nextAction = 3024
    while (snake.shots.now < 3008) snake.tick(null)
    snake.tick(null)
    expect(snake.shots.now).toBe(3024)
    expect(state.use).toBe(false)
    expect(snake.body.x).toBe(182)
    snake.tick(null)
    expect(state.use).toBe(true)
    expect(snake.body.x).toBe(182)
    snake.tick(null)
    expect(snake.body.x).toBe(184)

    const archer = makeMonster('Archer', {
      x: 180,
      y: 399,
      wall: floor(),
    })
    const archerState = archer.unit as unknown as Internals
    archer.tick({ x: 700, y: 399, width: 64, height: 64 })
    expect(archerState.state).toBe('rise')
    expect(archer.sounds).toContain('skel_archer')
    expect(archerState.use).toBe(false)
    let sank = false
    for (let i = 0; i < 400 && !sank; i++) {
      archer.tick({ x: 700, y: 399, width: 64, height: 64 })
      if (archerState.state === 'down') sank = true
    }
    expect(sank).toBe(true)
    expect(archer.sounds).toContain('skel_down')

    const knight = makeMonster('-bb-_Knight', { x: 180, y: 399, dir: 1, wall: floor() })
    const knightState = knight.unit as unknown as Internals
    knight.tick({ x: 480, y: 399, width: 64, height: 64 })
    expect(knight.body.x).toBe(180)
    expect(knight.calls).toEqual([])
    expect(knightState.jump).toBeGreaterThan(0)
    expect(knight.body.y).toBeLessThan(399)
    expect(knightState.use).toBe(true)

    const frog = makeMonster('Frog', { x: 180, y: 399, dir: 1, wall: floor() })
    const frogState = frog.unit as unknown as Internals
    frog.tick(null)
    expect(frog.body.x).toBe(182)
    frog.tick(null)
    expect(frog.body.x).toBe(182)
    expect(frogState.hopping).toBe(false)
  } finally {
    Math.random = original
  }
})

test('generic attack starts throttle facing and face left on equal x', () => {
  const original = Math.random
  try {
    Math.random = () => 0.5
    const early = makeMonster('Orc', { x: 180, y: 399, dir: 1, wall: floor() })
    const earlyState = early.unit as unknown as Internals
    earlyState.nextAction = Number.MAX_SAFE_INTEGER
    earlyState.attackRange = 400
    early.tick({ x: 180, y: 399, width: 64, height: 64 })
    expect(earlyState.attack).toBe('strike1')
    expect(earlyState.dir).toBe(1)

    const late = makeMonster('Orc', { x: 180, y: 399, dir: 1, wall: floor() })
    const lateState = late.unit as unknown as Internals
    lateState.nextAction = Number.MAX_SAFE_INTEGER
    lateState.attackRange = 400
    late.shots.now = 1000
    late.tick({ x: 180, y: 399, width: 64, height: 64 })
    expect(lateState.attack).toBe('strike1')
    expect(lateState.dir).toBe(-1)

    const wood = makeMonster('WoodArcher', { x: 180, y: 399, dir: 1, wall: floor() })
    const woodState = wood.unit as unknown as Internals
    woodState.nextAction = Number.MAX_SAFE_INTEGER
    wood.shots.now = 1000
    wood.tick({ x: 180, y: 399, width: 64, height: 64 })
    expect(woodState.dir).toBe(-1)
  } finally {
    Math.random = original
  }
})

test('reverse and eye turning require strictly more than 500 ms since the last turn', () => {
  const unit = makeMonster('Orc', { x: 180, y: 399, dir: 1, wall: floor() }).unit
  const state = unit as unknown as Internals
  state.dir = 1
  state.lastTurn = 0
  for (const [now, expected] of [
    [16, 1],
    [500, 1],
    [501, -1],
  ] as const) {
    state.now = now
    state.reverse()
    expect(state.dir, `now ${now}`).toBe(expected)
  }
  state.now = 1001
  state.reverse()
  expect(state.dir).toBe(-1)
  state.now = 1002
  state.reverse()
  expect(state.dir).toBe(1)
})

test('visited memory fills every inactive slot on one call', () => {
  const monster = makeMonster('Snake', { x: 180, y: 399, wall: floor() })
  const state = monster.unit as unknown as Internals
  state.use = false
  state.now = 16
  expect(state.rememberPosition()).toBe(false)
  expect(state.visited.every((spot: { active: boolean }) => spot.active)).toBe(true)
  expect(state.visited.every((spot: { x: number; y: number }) => spot.x === 180 && spot.y === 399)).toBe(true)
})

test('direct-fire monsters shoot before this tick movement', () => {
  for (const type of ['Dendroid', 'Frog', 'Bat', 'Bee']) {
    const unit = makeMonster(type, { x: 180, y: 399, wall: floor() })
    const state = unit.unit as unknown as Internals
    state.nextAction = Number.MAX_SAFE_INTEGER
    if (type === 'Bat' || type === 'Bee') state.mode = 1
    unit.tick(null)
    expect(unit.calls[0].x, type).toBe(180)
    expect(unit.calls[0].y, type).toBe(399)
  }
  const frog = makeMonster('Frog', { x: 180, y: 399, wall: floor() })
  ;(frog.unit as unknown as Internals).nextAction = Number.MAX_SAFE_INTEGER
  frog.tick(null)
  expect(frog.calls[0].x).toBe(180)
  expect(frog.body.x).toBe(182)

  const spider = makeMonster('Spider', {
    x: 180,
    y: 100,
    wall: (x, y) => y >= 351,
  })
  const spiderState = spider.unit as unknown as Internals
  spiderState.nextAction = Number.MAX_SAFE_INTEGER
  spider.tick({ x: 180, y: 200, width: 64, height: 64 })
  expect(spider.calls[0].y).toBe(100)
  expect(spider.body.y).toBe(104)
})

test('attack range and jump selection refresh truncated distance after movement', () => {
  const crossing = makeMonster('Orc', { x: 180, y: 399, dir: 1, wall: floor() })
  const state = crossing.unit as unknown as Internals
  state.nextAction = Number.MAX_SAFE_INTEGER
  state.attackRange = 80
  crossing.tick({ x: 261, y: 399, width: 64, height: 64 })
  expect(crossing.body.x).toBe(182)
  expect(state.attackRange).toBe(80)
  expect(state.attack).toBe('strike1')

  const edge = makeMonster('WoodArcher', { x: 50, y: 399, dir: 1, wall: floor() })
  const woodState = edge.unit as unknown as Internals
  edge.shots.now = 1000
  woodState.attackRange = 800
  woodState.nextAction = Number.MAX_SAFE_INTEGER
  edge.tick({ x: 850, y: 399, width: 64, height: 64 })
  expect(woodState.attack).toBe('')
  edge.tick({ x: 849.9, y: 399, width: 64, height: 64 })
  expect(woodState.attack).toBe('strike1')
  for (const distance of [56, 119, 120, 209, 210, 309, 310, 449, 450, 500])
    expect(knightJump(distance)).toBe(knightJumpValue(distance))
})

function knightJumpValue(distance: number) {
  if (distance < 120) return Math.trunc(((distance - 50) * 50) / 65) + 50
  if (distance < 210) return Math.trunc(((distance - 115) * 50) / 90) + 100
  if (distance < 310) return Math.trunc(((distance - 205) * 50) / 100) + 150
  if (distance < 450) return Math.trunc(((distance - 305) * 50) / 140) + 200
  return 251
}

test('reload readiness re-arms strictly after reloadEnd and only after the attack check', () => {
  const archer = makeMonster('WoodArcher', { x: 180, y: 399, dir: 1, wall: floor() })
  const state = archer.unit as unknown as Internals
  state.attackRange = 800
  state.nextAction = Number.MAX_SAFE_INTEGER
  archer.tick({ x: 200, y: 399, width: 64, height: 64 })
  expect(state.attack).toBe('strike1')
  state.attack = ''
  state.weaponReady = false
  state.slots[0].ready = 2000
  archer.shots.now = 2000 - 16
  archer.tick({ x: 200, y: 399, width: 64, height: 64 })
  expect(state.weaponReady).toBe(false)
  expect(state.attack).toBe('')
  archer.shots.now = 2000
  archer.tick({ x: 200, y: 399, width: 64, height: 64 })
  expect(state.weaponReady).toBe(true)
  expect(state.attack).toBe('')
  archer.tick({ x: 200, y: 399, width: 64, height: 64 })
  expect(state.attack).toBe('strike1')

  const rising = makeMonster('Archer', { x: 180, y: 399, dir: 1, wall: floor() })
  const rise = rising.unit as unknown as Internals
  rise.state = 'wait'
  rise.use = true
  rise.weaponReady = false
  rise.slots[0].ready = 999999
  rise.attackRange = 800
  rising.tick({ x: 400, y: 399, width: 64, height: 64 })
  expect(rise.state).toBe('rise')
  rising.tick({ x: 400, y: 399, width: 64, height: 64 })
  expect(rise.weaponReady).toBe(true)
  let attackStarted = false
  for (let i = 0; i < 100 && !attackStarted; i++) {
    rising.tick({ x: 400, y: 399, width: 64, height: 64 })
    if (rise.state === 'stay1' && rise.attack === 'strike1') attackStarted = true
  }
  expect(attackStarted).toBe(true)
})

test('screen edges flip facing and toggle stairs mode in jump, fall and flying movement', () => {
  const scene = floor()
  const orc = makeMonster('Orc', { x: 780, y: 399, dir: 1, wall: scene })
  const state = orc.unit as unknown as Internals
  state.nextAction = Number.MAX_SAFE_INTEGER
  state.jump = 160
  orc.tick(null)
  expect(state.dir).toBe(-1)
  expect(state.stairsMode).toBe(2)
  state.dir = -1
  state.stairsMode = 3
  orc.body.x = 10
  orc.tick(null)
  expect(state.dir).toBe(1)
  expect(state.stairsMode).toBe(2)

  const fish = makeMonster('Zealot', { x: 795, y: 300, dir: 1 })
  const fishState = fish.unit as unknown as Internals
  fishState.nextAction = Number.MAX_SAFE_INTEGER
  fish.tick(null)
  expect(fishState.dir).toBe(-1)
  expect(fishState.stairsMode).toBe(2)
})

test('falling lands on body-width support and keeps falling in narrow shafts', () => {
  const ledge = (x: number, y: number) =>
    Math.floor(y / 16) === 25 && Math.floor(x / 16) === 14
  const orc = makeMonster('Orc', { x: 180, y: 300, wall: ledge })
  const state = orc.unit as unknown as Internals
  state.nextAction = Number.MAX_SAFE_INTEGER
  state.falling = true
  for (let i = 0; i < 40 && state.falling; i++) orc.tick(null)
  expect(state.falling).toBe(false)
  expect(orc.body.y).toBe(399)

  const shaft = (x: number, y: number) => {
    const column = Math.floor(x / 16)
    const row = Math.floor(y / 16)
    if (row === 25) return column >= 7 && column <= 14
    if (row >= 18 && row <= 24) return column === 6 || column === 15
    return false
  }
  const trapped = makeMonster('Orc', { x: 180, y: 399, wall: shaft })
  const trappedState = trapped.unit as unknown as Internals
  trappedState.nextAction = Number.MAX_SAFE_INTEGER
  trappedState.falling = true
  for (let i = 0; i < 5; i++) trapped.tick(null)
  expect(trappedState.falling).toBe(true)
})

test('body-span wall probes stop Fish, Zealot, Knight and Spider at off-center contact', () => {
  const headWall = (x: number, y: number) => {
    const column = Math.floor(x / 16)
    const row = Math.floor(y / 16)
    return column === 15 && row === 16
  }
  const fish = makeMonster('Fish', { x: 200, y: 300, dir: 1, wall: headWall })
  const fishState = fish.unit as unknown as Internals
  fishState.nextAction = Number.MAX_SAFE_INTEGER
  fish.tick(null)
  expect(fish.body.x).toBe(200)

  const footWall = (x: number, y: number) => {
    const column = Math.floor(x / 16)
    const row = Math.floor(y / 16)
    return column === 15 && row === 18
  }
  const zealot = makeMonster('Zealot', { x: 200, y: 300, dir: 1, wall: footWall })
  const zealotState = zealot.unit as unknown as Internals
  zealotState.nextAction = Number.MAX_SAFE_INTEGER
  zealot.tick(null)
  expect(zealot.body.x).toBe(200)

  const knightWall = (x: number, y: number) => {
    const column = Math.floor(x / 16)
    const row = Math.floor(y / 16)
    return column === 19 && row === 13
  }
  const knight = makeMonster('-bb-_Knight', { x: 200, y: 399, dir: 1, wall: knightWall })
  const knightState = knight.unit as unknown as Internals
  knightState.nextAction = Number.MAX_SAFE_INTEGER
  knightState.jump = 160
  knight.tick(null)
  expect(knight.body.x).toBe(200)

  const spiderFloor = (x: number, y: number) => {
    const column = Math.floor(x / 16)
    const row = Math.floor(y / 16)
    return column === 14 && row === 6
  }
  const spider = makeMonster('Spider', { x: 180, y: 100, wall: spiderFloor })
  const spiderState = spider.unit as unknown as Internals
  spiderState.nextAction = Number.MAX_SAFE_INTEGER
  spiderState.phase = 1
  spider.tick(null)
  expect(spiderState.phase).toBe(-1)
  expect(spider.body.y).toBe(96)
})

test('flight target selectors share non-solid non-water cells', () => {
  const map = new Map<string, string>()
  const cell = (x: number, y: number) =>
    map.get(`${Math.floor(x / 16)},${Math.floor(y / 16)}`) ?? '.'
  const wall = (x: number, y: number) => 'B#$'.includes(cell(x, y))
  for (const [ch, expected] of [
    ['$', false],
    ['L', true],
    ['w', true],
    ['~', false],
  ] as const) {
    const monster = makeMonster('Bat', { x: 180, y: 300, cell, wall })
    const state = monster.unit as unknown as Internals
    map.clear()
    map.set('20,10', ch)
    expect(state.freeCell(20, 10), ch).toBe(expected)
  }

  const onlyFree = (x: number, y: number) =>
    `${Math.floor(x / 16)},${Math.floor(y / 16)}` === '20,10' ? 'L' : '~'
  const queen = makeMonster('-bb-_Bee', { x: 180, y: 399, cell: onlyFree, wall: () => false })
  const queenState = queen.unit as unknown as Internals
  queenState.pickQueenTarget()
  expect(queenState.targetX).toBeGreaterThanOrEqual(320)
  expect(queenState.targetX).toBeLessThanOrEqual(335)
  expect(queenState.targetY).toBeGreaterThanOrEqual(160)
  expect(queenState.targetY).toBeLessThanOrEqual(175)

  const bat = makeMonster('Bat', { x: 180, y: 300, cell: onlyFree, wall: () => false })
  const batState = bat.unit as unknown as Internals
  batState.mode = 0
  batState.pickFlightTarget(null, false, 2, false)
  expect(batState.targetX).toBeGreaterThanOrEqual(320)
  expect(batState.targetX).toBeLessThanOrEqual(335)
  expect(batState.targetY).toBe(208)
})

test('Knight takeoff is a transition, landing extends the aggression timer, and early breaks act at once', () => {
  const original = Math.random
  try {
    Math.random = () => 0.5
    const knight = makeMonster('-bb-_Knight', { x: 180, y: 399, dir: 1, wall: floor() })
    const state = knight.unit as unknown as Internals
    const target = { x: 400, y: 399, width: 64, height: 64 }
    knight.tick(target)
    expect(knight.body.x).toBe(180)
    expect(knight.body.y).toBe(391)
    expect(knight.calls).toEqual([])
    expect(state.motion.startsWith('jump')).toBe(false)

    const landing = makeMonster('-bb-_Knight', { x: 180, y: 394, wall: floor() })
    const landingState = landing.unit as unknown as Internals
    landingState.nextAction = Number.MAX_SAFE_INTEGER
    landingState.falling = true
    landingState.fallVelocity = 80
    landing.tick(null)
    expect(landingState.falling).toBe(false)
    expect(landing.body.y).toBe(399)
    expect(landingState.guard).toBe(landing.shots.now + 1000)
    expect(landingState.nextAction).toBe(landingState.guard)
    expect(landing.calls.map((call) => call.weapon)).toContain('bt_knight_foot')

    const blocked = makeMonster('-bb-_Knight', { x: 180, y: 399, wall: floor() })
    const blockedState = blocked.unit as unknown as Internals
    blocked.tick(target)
    blockedState.guard = blocked.shots.now + 1000
    blockedState.nextAction = blockedState.guard
    blockedState.attack = ''
    blocked.unit.damage(10)
    expect(blockedState.guard).toBe(blocked.shots.now + 1000)
    expect(blockedState.nextAction).toBe(blockedState.guard)

    const airborne = makeMonster('-bb-_Knight', { x: 180, y: 300, wall: floor() })
    const airborneState = airborne.unit as unknown as Internals
    airborneState.jump = 120
    airborne.unit.damage(10)
    expect(airborneState.guard).toBe(0)

    const breaker = makeMonster('-bb-_Knight', { x: 180, y: 399, wall: floor() })
    const breakerState = breaker.unit as unknown as Internals
    breaker.tick({ x: 500, y: 399, width: 64, height: 64 })
    breakerState.guard = breaker.shots.now + 1000
    breakerState.nextAction = breakerState.guard
    breakerState.attack = ''
    breakerState.use = true
    breakerState.jump = 0
    breaker.body.x = 180
    Math.random = () => 0
    const callsBefore = breaker.calls.length
    breaker.tick({ x: 500, y: 399, width: 64, height: 64 })
    expect(breakerState.guard).toBe(0)
    expect(breakerState.jump).toBeGreaterThan(0)
    expect(breaker.body.x).toBe(180)
    expect(breaker.calls.length - callsBefore).toBe(1)
  } finally {
    Math.random = original
  }
})

test('Helicopter faces the target during slot 0 attacks and uses collision height for its cone', () => {
  const chopper = makeMonster('Helicopter', { x: 300, y: 200, dir: 1 })
  const state = chopper.unit as unknown as Internals
  state.nextAction = Number.MAX_SAFE_INTEGER
  state.current = 0
  state.attack = 'strike1'
  state.flight = { x: 500, y: 200, fromX: 300, fromY: 200, speed: 3 }
  chopper.tick({ x: 100, y: 200, width: 64, height: 64 })
  expect(state.dir).toBe(-1)
  expect(chopper.body.x).toBe(300)

  const cone = makeMonster('Helicopter', { x: 200, y: 300, dir: 1 })
  const coneState = cone.unit as unknown as Internals
  coneState.nextAction = Number.MAX_SAFE_INTEGER
  coneState.attackRange = 1000
  const target = { x: 270, y: 346, width: 64, height: 64 }
  expect(cone.unit.sees(target)).toBe(true)
  const original = Math.random
  try {
    Math.random = () => 0.5
    cone.tick(target)
  } finally {
    Math.random = original
  }
  expect(coneState.attack).toBe('strike1')
})

test('summoned Bats choose the nearest opposing body and fly linearly past it', () => {
  const { combat, episode } = makeCombat([enemy('Frog', 300, 399, 60), enemy('Frog', 700, 399, 60)])
  const room = episode.rooms[965]
  room.grid = Array.from({ length: 35 }, (_, row) => {
    if (row === 25) return '#'.repeat(50)
    if (row >= 14 && row <= 24) return (row === 20 ? '.'.repeat(16) + '#' : '.').padEnd(50, '.')
    return '.'.repeat(50)
  })
  const owner = {
    body: { x: 180, y: 399, width: 96, height: 80 },
    type: 'Dwarf1',
    dir: 1,
    hostile: false,
  }
  expect(combat.shots.fire(owner, { ready: 0 }, 'bt_summon_bat')).toBe(true)
  const bat = combat.units.find((unit) => unit.type === 'Bat')!
  const state = bat as unknown as Internals
  expect(state.mode).toBe(-1)
  expect(state.flight?.x).toBe(300)
  expect(state.flight?.y).toBe(399)

  const standalone = makeMonster('Bat', { x: 100, y: 300 })
  const loneState = standalone.unit as unknown as Internals
  loneState.nextAction = Number.MAX_SAFE_INTEGER
  standalone.unit.prepareSummonedBat({ x: 200, y: 300, width: 32, height: 32 })
  for (let i = 0; i < 40 && standalone.body.x <= 200; i++) standalone.tick(null)
  expect(loneState.mode).toBe(-1)
  expect(loneState.flight).toBeDefined()
  expect(standalone.body.x).toBeGreaterThan(200)
})

test('surviving Bat damage alerts siblings immediately in the same tick', () => {
  const first = makeMonster('Bat', { x: 200, y: 300, hp: 30 })
  const second = makeMonster('Bat', { x: 300, y: 300, hp: 30 })
  const firstState = first.unit as unknown as Internals
  const secondState = second.unit as unknown as Internals
  secondState.mode = 0
  secondState.flight = undefined
  first.unit.siblings = [first.unit, second.unit]
  first.unit.damage(5)
  expect(secondState.mode).toBe(1)
  expect(secondState.flight).toBeDefined()
  expect(secondState.flight!.speed).toBeGreaterThanOrEqual(4)
  expect(firstState.hurtAlarm).toBe(false)
})

test('Ghost shows one EMPTY tick before eye rise and targets the player', () => {
  const original = Math.random
  try {
    Math.random = () => 0
    const ghost = makeMonster('Ghost', { x: 180, y: 100, hp: 100, wall: () => true })
    const state = ghost.unit as unknown as Internals
    const player = { x: 400, y: 350, width: 64, height: 64 }
    ghost.tick(player)
    expect(state.use).toBe(false)
    expect(state.state).toBe('empty')
    const emptyFrame = ghost.frames[ghost.frames.length - 1]
    state.nextAction = 0
    ghost.tick(player)
    expect(state.state).toBe('eye_rise')
    expect(ghost.frames[ghost.frames.length - 1]).toBe(emptyFrame)
    ghost.tick(player)
    expect(ghost.frames[ghost.frames.length - 1]).not.toBe(emptyFrame)

    const allied = makeMonster('Ghost', { x: 180, y: 100, hp: 100, wall: () => true })
    const alliedState = allied.unit as unknown as Internals
    alliedState.nextAction = Number.MAX_SAFE_INTEGER
    alliedState.use = true
    alliedState.state = 'rise'
    alliedState.event = 'end_rise'
    const enemy = { x: 700, y: 100, width: 64, height: 64 }
    const hero = { x: 260, y: 100, width: 64, height: 64 }
    allied.tick(enemy, false, false, true, hero)
    expect(allied.sounds).toContain('ghost')
    expect(alliedState.targetX).toBeGreaterThanOrEqual(255)
    expect(alliedState.targetX).toBeLessThanOrEqual(264)
    expect(alliedState.targetY).toBeGreaterThanOrEqual(95)
    expect(alliedState.targetY).toBeLessThanOrEqual(104)
  } finally {
    Math.random = original
  }
})

test('Gribarus freezes its controller without a live player and keys seeds by group', () => {
  const monster = makeMonster('-bb-_Gribarus', { x: 200, y: 399, wall: floor() })
  const state = monster.unit as unknown as Internals
  const target = { x: 500, y: 399, width: 64, height: 64 }
  state.nextAction = Number.MAX_SAFE_INTEGER
  state.phase = 2
  state.event = 'strikehit'
  monster.tick(target, false, false, true, null)
  expect(state.phase).toBe(2)
  expect(monster.spores).toEqual([])
  expect(monster.calls).toEqual([])
  state.event = 'strikehit'
  monster.tick(target, false, false, true, target)
  expect(monster.spores.length).toBeGreaterThan(0)
  expect(monster.calls.length).toBeGreaterThan(0)
})

test('Bee and Butterfly rest, re-target while resting, and resume one tick after aggression toggles', () => {
  const original = Math.random
  try {
    Math.random = () => 0.5
    const bee = makeMonster('Bee', { x: 180, y: 300 })
    const beeState = bee.unit as unknown as Internals
    beeState.nextAction = Number.MAX_SAFE_INTEGER
    beeState.use = false
    let picks = 0
    const pick = beeState.pickFlightTarget.bind(bee.unit)
    beeState.pickFlightTarget = (...args: unknown[]) => {
      picks++
      return pick(...args)
    }
    bee.tick(null)
    bee.tick(null)
    expect(picks).toBe(2)
    expect(beeState.flight).toBeUndefined()
    expect(bee.body.x).toBe(180)
    beeState.nextAction = 0
    bee.tick(null)
    expect(picks).toBe(3)
    expect(beeState.use).toBe(true)
    expect(beeState.flight).toBeUndefined()
    bee.tick(null)
    expect(beeState.flight).toBeDefined()
    expect(bee.body.x).not.toBe(180)

    const fly = makeMonster('Fly', { x: 180, y: 300 })
    const flyState = fly.unit as unknown as Internals
    flyState.nextAction = Number.MAX_SAFE_INTEGER
    flyState.use = true
    flyState.flySpeed = 2
    fly.tick(null)
    expect(flyState.use).toBe(false)
    expect(flyState.flight).toBeUndefined()
    expect(fly.body.x).toBe(180)
    flyState.nextAction = 0
    fly.tick(null)
    expect(flyState.use).toBe(true)
    expect(flyState.flight).toBeUndefined()
    expect(fly.body.x).toBe(180)
    fly.tick(null)
    expect(flyState.flight).toBeDefined()
    expect(fly.body.x).not.toBe(180)

    const arriving = makeMonster('Fly', { x: 200, y: 300 })
    const arrivingState = arriving.unit as unknown as Internals
    arrivingState.nextAction = Number.MAX_SAFE_INTEGER
    arrivingState.use = true
    arrivingState.flySpeed = 2
    arrivingState.flight = { x: 202, y: 301, fromX: 200, fromY: 300, speed: 2 }
    arriving.tick(null)
    expect(arriving.body.x).toBeGreaterThanOrEqual(202)
    expect(arrivingState.use).toBe(true)
    expect(arrivingState.flight).toBeUndefined()
    arriving.tick(null)
    expect(arrivingState.use).toBe(false)
    expect(arrivingState.flight).toBeUndefined()
  } finally {
    Math.random = original
  }
})

test('stationary and resting grounded creatures still fall and land', () => {
  const ground = floor()
  const snake = makeMonster('Snake', { x: 180, y: 200, wall: ground })
  const snakeState = snake.unit as unknown as Internals
  snakeState.nextAction = Number.MAX_SAFE_INTEGER
  snakeState.use = false
  snake.tick(null)
  expect(snakeState.falling).toBe(true)
  expect(snake.body.y).toBe(200)
  snake.tick(null)
  expect(snake.body.y).toBe(205)
  for (let i = 0; i < 100 && snakeState.falling; i++) snake.tick(null)
  expect(snakeState.falling).toBe(false)
  expect(snake.body.y).toBe(399)

  const archer = makeMonster('WoodArcher', { x: 180, y: 200, wall: ground })
  const archerState = archer.unit as unknown as Internals
  archerState.nextAction = Number.MAX_SAFE_INTEGER
  archer.tick(null)
  expect(archerState.falling).toBe(true)
  expect(archer.body.y).toBe(200)

  const idle = makeMonster('WoodArcher', {
    x: 180,
    y: 399,
    wall: (x, y) => Math.floor(y / 16) === 25 && Math.floor(x / 16) === 0,
  })
  const idleState = idle.unit as unknown as Internals
  idleState.nextAction = Number.MAX_SAFE_INTEGER
  idle.tick(null)
  expect(idleState.falling).toBe(true)
})
