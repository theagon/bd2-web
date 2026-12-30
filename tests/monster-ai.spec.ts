import { expect, test } from './fixtures'
import { Monster, type MonsterBody } from '../web/monsters'
import { collisionSize, type Enemy, type World } from '../web/world'

const url = process.env.GAME_URL || 'http://127.0.0.1:8082/'
let world: World

test.beforeAll(async ({ request }) => {
  world = await (await request.get(url + 'game/world.json')).json()
})

type Internals = {
  use: boolean
  nextAction: number
  current: number
  attackRange: number
  mode: number
  alerted: boolean
  perched: boolean
  queenFlying: boolean
  flight?: { x: number; y: number; fromX: number; fromY: number; speed: number }
  jump: number
  falling: boolean
  floating: boolean
  guard: number
  attack: string
  state: string
  dir: number
  originX: number
  originY: number
  targetX: number
  targetY: number
  slots: { weapon: string; level: number; ready: number }[]
  hasLandingAhead(): boolean
  hasRoomToJump(): boolean
}

type Target = { x: number; y: number; width: number; height: number }

function grid(solid: (column: number, row: number) => boolean) {
  const rows = Array.from({ length: 35 }, (_, row) =>
    Array.from({ length: 50 }, (_, column) => (solid(column, row) ? '#' : '.')).join(''),
  )
  return {
    wall: (x: number, y: number) =>
      rows[Math.floor(y / 16)]?.[Math.floor(x / 16)] === '#',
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
  const size = collisionSize(clip)
  const body: MonsterBody = {
    x: data.x,
    y: data.y,
    width: size.width,
    height: size.height,
    setFrame() {},
    setPosition(x, y) {
      this.x = x
      this.y = y
      return this
    },
  }
  const calls: { weapon: string; angle?: number }[] = []
  const sounds: string[] = []
  const shots = {
    now: 0,
    fire(
      _owner: unknown,
      slot: { ready: number; level?: number },
      weapon: string,
      _level?: number,
      angle?: number,
    ) {
      calls.push({ weapon, angle })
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
  ) => {
    shots.now += 16
    unit.tick(target, alarm, pin)
  }
  return {
    unit,
    state: unit as unknown as Internals,
    data,
    body,
    shots,
    calls,
    sounds,
    tick,
  }
}

test('weapon cycles skip empty slots and update reach to 80 percent of weapon range', () => {
  const orc = makeMonster('Orc')
  orc.state.slots[1].weapon = ''
  orc.tick(null, false, false)
  expect(orc.state.current).toBe(0)
  expect(orc.state.attackRange).toBe(80)
  expect(orc.state.slots[0].ready).toBe(0)
})

test('ground walkers step up one tile, drop ledges only when allowed and avoid lethal pits', () => {
  const floor = 20
  const y = floor * 16 - 1
  const step = grid((column, row) => row === floor || (column === 12 && row === 19))
  const climber = makeMonster('Skeleton', {
    x: 130,
    y,
    wall: step.wall,
    cell: step.cell,
  })
  climber.state.nextAction = Number.MAX_SAFE_INTEGER
  climber.state.use = true
  for (let i = 0; i < 30 && climber.body.y !== 303; i++) climber.tick(null, false, false)
  expect(climber.body.x).toBeGreaterThan(130)
  expect(climber.body.y).toBe(303)

  const ledge = grid((column, row) =>
    row === floor ? column < 12 : row === floor + 2 ? column >= 12 : false,
  )
  const orc = makeMonster('Orc', { x: 80, y, wall: ledge.wall, cell: ledge.cell })
  orc.state.nextAction = Number.MAX_SAFE_INTEGER
  orc.state.use = true
  for (let i = 0; i < 100 && !orc.state.falling; i++) orc.tick(null, false, false)
  expect(orc.state.falling).toBe(true)
  expect(orc.body.x).toBeGreaterThan(150)
  for (let i = 0; i < 60 && orc.state.falling; i++) orc.tick(null, false, false)
  expect(orc.state.falling).toBe(false)
  expect(orc.body.y).toBe((floor + 2) * 16 - 1)

  const cautious = makeMonster('Pikeman', { x: 80, y, wall: ledge.wall, cell: ledge.cell })
  cautious.state.nextAction = Number.MAX_SAFE_INTEGER
  cautious.state.use = true
  let turned = false
  for (let i = 0; i < 200 && !turned; i++) {
    const before = cautious.state.dir
    cautious.tick(null, false, false)
    if (cautious.state.dir !== before) turned = true
  }
  expect(turned).toBe(true)
  expect(cautious.body.x).toBeLessThan(260)
  expect(cautious.state.falling).toBe(false)
  for (let i = 0; i < 40; i++) cautious.tick(null, false, false)
  expect(cautious.state.falling).toBe(false)
  expect(cautious.body.y).toBe(y)

  const pit = grid((column, row) => row === floor && column < 12)
  const careful = makeMonster('Orc', { x: 80, y, wall: pit.wall, cell: pit.cell })
  careful.state.nextAction = Number.MAX_SAFE_INTEGER
  careful.state.use = true
  let reversed = false
  for (let i = 0; i < 200 && !reversed; i++) {
    const before = careful.state.dir
    careful.tick(null, false, false)
    if (careful.state.dir !== before) reversed = true
  }
  expect(reversed).toBe(true)
  expect(careful.state.falling).toBe(false)
  expect(careful.body.y).toBe(y)
})

test('visited-spot memory controls calm wall jumps and aggressive monsters always try', () => {
  const floor = 20
  const y = floor * 16 - 1
  const wall = grid(
    (column, row) => row === floor || (column === 11 && (row === 18 || row === 19)),
  )
  const half = Math.trunc(collisionSize(world.clips.Orc).width / 2)
  const start = 160 - half + 3
  const calm = makeMonster('Orc', { x: start, y, wall: wall.wall, cell: wall.cell })
  calm.state.nextAction = Number.MAX_SAFE_INTEGER
  calm.state.use = false
  calm.shots.now = 1000
  calm.tick(null, false, false)
  expect(calm.state.jump).toBe(0)
  expect(calm.state.dir).toBe(-1)
  expect(calm.body.x).toBe(159 - half)
  calm.body.x = start
  calm.state.dir = 1
  calm.tick(null, false, false)
  expect(calm.state.jump).toBeGreaterThan(0)
  expect(calm.body.y).toBeLessThan(y)

  const blocked = grid(
    (column, row) =>
      row === floor ||
      (column === 11 && [12, 18, 19].includes(row)),
  )
  const boxed = makeMonster('Orc', { x: start, y, wall: blocked.wall, cell: blocked.cell })
  boxed.state.nextAction = Number.MAX_SAFE_INTEGER
  boxed.state.use = true
  expect(boxed.state.hasRoomToJump()).toBe(false)
  boxed.shots.now = 1000
  boxed.tick(null, false, false)
  expect(boxed.state.jump).toBe(0)
  expect(boxed.state.dir).toBe(-1)

  const gap = grid(
    (column, row) =>
      row === floor
        ? column < 20 || column > 24
        : row === floor + 2 && column > 20,
  )
  const jumper = makeMonster('Orc', { x: 120, y, wall: gap.wall, cell: gap.cell })
  expect(jumper.state.hasLandingAhead()).toBe(true)
})

test('walkers stay out of the room 658 lift shaft instead of falling and respawning', async ({
  request,
}) => {
  const url = process.env.GAME_URL || 'http://127.0.0.1:8082/'
  const episode = await (await request.get(url + 'game/episode13.json')).json()
  const grid: string[] = episode.rooms['658'].grid
  const cell = (x: number, y: number) => grid[Math.floor(y / 16)]?.[Math.floor(x / 16)] ?? '#'
  const wall = (x: number, y: number) => '#B%$'.includes(cell(x, y))
  const data = episode.rooms['658'].enemies.find(
    (enemy: { type_name: string; x: number }) => enemy.type_name === 'Orc' && enemy.x === 102,
  )
  const orc = makeMonster('Orc', { x: data.x, y: data.y, dir: data.dir, wall, cell })
  orc.state.nextAction = Number.MAX_SAFE_INTEGER
  orc.state.use = true
  let resets = 0
  let previous = orc.body.y
  for (let i = 0; i < 400; i++) {
    orc.tick(null, false, false)
    if (orc.body.y < previous - 100) resets++
    previous = orc.body.y
  }
  expect(resets).toBe(0)
  expect(orc.body.y).toBeLessThan(480)
})

test('walkers stay on platforms in other rooms instead of falling and respawning', async ({
  request,
}) => {
  const url = process.env.GAME_URL || 'http://127.0.0.1:8082/'
  const cases = [
    { episode: 'episode1.json', room: '1622', type: 'Frog', x: 648 },
    { episode: 'episode3.json', room: '1218', type: 'Orc', x: 670 },
  ]
  for (const item of cases) {
    const episode = await (await request.get(url + 'game/' + item.episode)).json()
    const grid: string[] = episode.rooms[item.room].grid
    const cell = (x: number, y: number) => grid[Math.floor(y / 16)]?.[Math.floor(x / 16)] ?? '#'
    const wall = (x: number, y: number) => '#B%$'.includes(cell(x, y))
    const data = episode.rooms[item.room].enemies.find(
      (enemy: { type_name: string; x: number }) =>
        enemy.type_name === item.type && enemy.x === item.x,
    )
    const walker = makeMonster(item.type, {
      x: data.x,
      y: data.y,
      dir: data.dir,
      wall,
      cell,
    })
    walker.state.nextAction = Number.MAX_SAFE_INTEGER
    walker.state.use = true
    let resets = 0
    let previous = walker.body.y
    for (let i = 0; i < 400; i++) {
      walker.tick(null, false, false)
      if (walker.body.y < previous - 100) resets++
      previous = walker.body.y
    }
    expect(resets).toBe(0)
  }
})

test('walkers backing away from walls stay on their ledge', () => {
  const floor = 29
  const y = floor * 16 - 1
  const ledge = grid(
    (column, row) =>
      (row === floor && column >= 18 && column <= 21) ||
      (column === 22 && row >= 22 && row <= 27),
  )
  const orc = makeMonster('Orc', { x: 288, y, dir: 1, wall: ledge.wall, cell: ledge.cell })
  orc.state.nextAction = Number.MAX_SAFE_INTEGER
  orc.state.use = true
  for (let i = 0; i < 300; i++) {
    orc.tick(null, false, false)
    expect(orc.body.y).toBe(y)
    expect(orc.state.falling).toBe(false)
  }
})

test('walkers backing away from walls stay inside the room', () => {
  const walls = grid(() => true)
  const stuck = makeMonster('Skeleton', {
    x: 50,
    y: 303,
    dir: -1,
    wall: walls.wall,
    cell: walls.cell,
  })
  stuck.state.nextAction = Number.MAX_SAFE_INTEGER
  stuck.state.use = true
  let resets = 0
  let previous = stuck.body.y
  for (let i = 0; i < 300; i++) {
    stuck.tick(null, false, false)
    if (stuck.body.y < previous - 100) resets++
    previous = stuck.body.y
    expect(stuck.body.x).toBeGreaterThanOrEqual(0)
    expect(stuck.body.x).toBeLessThanOrEqual(799)
  }
  expect(resets).toBe(0)
})

test('bats perch under ceilings, wake within 200 px once and calm down out of range', () => {
  const scene = grid((_column, row) => row === 4)
  const bat = makeMonster('Bat', {
    x: 200,
    y: 300,
    wall: scene.wall,
    cell: scene.cell,
  })
  bat.state.nextAction = Number.MAX_SAFE_INTEGER
  bat.state.use = false
  for (let i = 0; i < 600 && !bat.state.perched; i++) bat.tick(null, false, false)
  expect(bat.state.perched).toBe(true)
  expect(bat.state.mode).toBe(-1)
  expect(bat.state.flight).toBeUndefined()
  expect(Math.abs(bat.body.y - (5 * 16 + world.clips.Bat.height))).toBeLessThanOrEqual(2)
  expect(bat.sounds).toEqual([])

  const target = { x: bat.body.x + 40, y: bat.body.y + 40, width: 32, height: 32 }
  bat.tick(target, false, false)
  expect(bat.state.perched).toBe(false)
  expect(bat.state.mode).toBe(2)
  expect(bat.state.alerted).toBe(true)
  expect(bat.state.flight).toBeDefined()
  expect(bat.state.flight!.speed).toBeGreaterThanOrEqual(4)
  expect(bat.sounds).toEqual(['bat'])

  bat.tick({ ...target, x: bat.body.x + 600, y: bat.body.y + 300 }, false, false)
  expect(bat.state.mode).toBe(1)
  expect(bat.state.alerted).toBe(false)
})

test('bees rest when calm, hover at base speed and chase at five pixels per tick', () => {
  const bee = makeMonster('Bee', {
    x: 200,
    y: 300,
    wall: () => false,
  })
  bee.state.nextAction = Number.MAX_SAFE_INTEGER
  bee.state.use = false
  const far = { x: 700, y: 300, width: 64, height: 64 }
  bee.tick(far, false, false)
  expect(bee.state.flight).toBeUndefined()
  expect(bee.state.mode).toBe(1)

  bee.state.use = true
  bee.tick(far, false, false)
  expect(bee.state.flight?.speed).toBe(2)

  const near = { x: bee.body.x + 50, y: bee.body.y, width: 64, height: 64 }
  bee.tick(near, false, false)
  expect(bee.state.mode).toBe(2)
  expect(bee.state.alerted).toBe(true)
  expect(bee.state.flight?.speed).toBe(5)

  bee.tick({ ...near, x: bee.body.x + 500 }, false, false)
  expect(bee.state.mode).toBe(1)
  expect(bee.state.alerted).toBe(false)
})

test('butterflies wander at speed 2 and remain untargetable', () => {
  const original = Math.random
  try {
    Math.random = () => 0.99
    const fly = makeMonster('Fly', { x: 200, y: 300 })
    fly.tick(null, false, false)
    expect(fly.state.use).toBe(true)
    fly.tick(null, false, false)
    expect(fly.state.flight?.speed).toBe(2)
    expect(fly.unit.targetable).toBe(false)
  } finally {
    Math.random = original
  }
})

test('BeeQueen lands, keeps its cycled weapon and attacks, then takes off again', () => {
  const floor = 20
  const y = floor * 16 - 1
  const scene = grid((_column, row) => row === floor)
  const queen = makeMonster('-bb-_Bee', {
    x: 200,
    y,
    wall: scene.wall,
    cell: scene.cell,
  })
  const target = { x: 220, y, width: 64, height: 64 }
  queen.tick(target, false, false)
  expect(queen.state.queenFlying).toBe(false)
  expect(queen.state.use).toBe(true)
  expect(queen.state.current).toBe(1)
  expect(queen.state.attack).toBe('strike2')
  expect(queen.state.targetX).toBeGreaterThanOrEqual(64)
  expect(queen.state.targetX).toBeLessThanOrEqual(735)
  expect(queen.state.originX).toBe(200)

  for (let i = 0; i < 300 && !queen.calls.some((call) => call.weapon === 'bt_summon_bee'); i++)
    queen.tick(target, false, false)
  expect(queen.calls.some((call) => call.weapon === 'bt_summon_bee')).toBe(true)
  for (let i = 0; i < 100 && queen.state.attack; i++) queen.tick(target, false, false)

  queen.state.nextAction = queen.shots.now
  queen.tick(target, false, false)
  expect(queen.state.queenFlying).toBe(true)
  expect(queen.state.flight).toBeDefined()
  expect(queen.state.flight?.speed).toBe(2)

  for (let i = 0; i < 600 && queen.state.queenFlying; i++) queen.tick(target, false, false)
  expect(queen.state.queenFlying).toBe(false)
  expect(queen.state.use).toBe(false)
})

test('Knight block ends in melee range while distant blocks wait for the timer', () => {
  const reach = Math.trunc(collisionSize(world.clips['-bb-_Knight']).width / 4)
  const knight = makeMonster('-bb-_Knight', { x: 180, y: 399, hp: 500 })
  knight.state.nextAction = Number.MAX_SAFE_INTEGER
  knight.state.use = false
  knight.unit.damage(10)
  expect(knight.state.guard).toBeGreaterThan(0)
  knight.tick({ x: 180 + reach - 1, y: 399, width: 64, height: 64 }, false, false)
  expect(knight.state.guard).toBe(0)

  const distant = makeMonster('-bb-_Knight', { x: 180, y: 399, hp: 500 })
  distant.state.nextAction = Number.MAX_SAFE_INTEGER
  distant.state.use = false
  distant.unit.damage(10)
  const guard = distant.state.guard
  distant.tick({ x: 500, y: 399, width: 64, height: 64 }, false, false)
  expect(distant.state.guard).toBe(guard)
  expect(guard).toBeGreaterThan(distant.shots.now)
})

test('Golem2 keeps its active weapon slot after firing', () => {
  const golem = makeMonster('-bb-_Golem2', { x: 200, y: 399 })
  golem.state.nextAction = Number.MAX_SAFE_INTEGER
  golem.state.current = 1
  const target = { x: 500, y: 399, width: 64, height: 64 }
  for (let i = 0; i < 120 && !golem.calls.some((call) => call.weapon === 'bt_storm99'); i++)
    golem.tick(target, false, false)
  expect(golem.calls.some((call) => call.weapon === 'bt_storm99')).toBe(true)
  expect(golem.state.current).toBe(1)
})

test('Ghost and Triton stop updating without a target', () => {
  const ghost = makeMonster('Ghost', { x: 180, y: 319, hp: 100 })
  ghost.state.nextAction = Number.MAX_SAFE_INTEGER
  ghost.state.use = true
  ghost.state.state = 'eye_look'
  ghost.tick(null, false, false)
  expect(ghost.state.state).toBe('empty')
  expect(ghost.sounds).toEqual([])

  const triton = makeMonster('-bb-_Triton', { x: 200, y: 319, hp: 1000 })
  triton.tick(null, false, false)
  expect(triton.state.nextAction).toBe(0)
  expect(triton.body.x).toBe(200)
  expect(triton.body.y).toBe(319)
  expect(triton.calls).toEqual([])
})
