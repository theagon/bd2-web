import { expect, test } from './fixtures'
import { Combat } from '../web/combat'
import { Effects } from '../web/effects'
import { playerLightColor } from '../web/lightgrid'
import { Hero, water } from '../web/movement'
import { Monster, type MonsterBody } from '../web/monsters'
import { ResourcePlan } from '../web/plan'
import { Inventory } from '../web/shop'
import { collisionSize, type Enemy, type Episode, type World } from '../web/world'

const url = process.env.GAME_URL || 'http://127.0.0.1:8082/'
let world: World
let base: Episode

test.beforeAll(async ({ request }) => {
  world = await (await request.get(url + 'game/world.json')).json()
  base = await (await request.get(url + 'game/episode0.json')).json()
})

function withCollision() {
  return {
    ...world,
    clips: {
      ...world.clips,
      Dwarf1: { ...world.clips.Dwarf1, collisionWidth: 20, collisionHeight: 60 },
      Orc: { ...world.clips.Orc, collisionWidth: 16, collisionHeight: 80 },
      Ghost: { ...world.clips.Ghost, collisionWidth: 16, collisionHeight: 96 },
    },
  }
}

function fakeScene() {
  const sprite = (x: number, y: number, key: string) => ({
    x,
    y,
    key,
    width: 96,
    height: 80,
    frame: 0,
    visible: true,
    destroyed: false,
    setOrigin() {
      return this
    },
    setDepth() {
      return this
    },
    setDisplayOrigin() {
      return this
    },
    setPosition(nx: number, ny: number) {
      this.x = nx
      this.y = ny
      return this
    },
    setFrame() {
      return this
    },
    setVisible() {
      return this
    },
    setCrop() {
      return this
    },
    play() {
      return this
    },
    stop() {
      return this
    },
    destroy() {
      this.destroyed = true
    },
  })
  return {
    scene: { add: { sprite, image: sprite }, sound: { play() {} } },
    group: { add() {}, removeAll() {} },
  }
}

function flatEpisode(enemies: Enemy[]) {
  const episode = structuredClone(base)
  const template = episode.rooms[episode.start]
  episode.start = 0
  episode.player = [200, 399]
  episode.portals = []
  episode.rooms = {
    0: {
      ...template,
      grid: Array.from({ length: 35 }, (_, row) => (row < 25 ? '.' : '#').repeat(50)),
      items: [],
      hiddenItems: [],
      enemies,
      hazards: {},
      messages: [],
      layers: [],
      clear: 0,
    },
  }
  return episode
}

test('collision dimensions prefer exported metadata and fall back to bitmap size', () => {
  expect(collisionSize({ width: 96, height: 80, timeline: {} })).toEqual({ width: 96, height: 80 })
  expect(collisionSize(undefined, 32, 48)).toEqual({ width: 32, height: 48 })
  expect(
    collisionSize({
      width: 96,
      height: 80,
      collisionWidth: 20,
      collisionHeight: 60,
      timeline: {},
    }),
  ).toEqual({ width: 20, height: 60 })
})

test('combat uses collision dimensions for bodies and bitmap sizes for projectile targets', () => {
  const synthetic = withCollision()
  const orc: Enemy = { type_name: 'Orc', x: 180, y: 399, dir: 1, hp: 500, boss: false }
  const episode = flatEpisode([orc])
  const { scene, group } = fakeScene()
  const hero = new Hero(episode)
  const inv = new Inventory(1, synthetic.goods)
  const combat = new Combat(scene as never, hero, inv, synthetic, episode)
  combat.enter(episode.rooms[0].enemies, group as never)
  expect(combat.units).toHaveLength(1)
  expect(combat.units[0].body).toMatchObject({ width: 16, height: 80 })
  const internals = combat.units[0] as unknown as { attackRange: number }
  expect(internals.attackRange).toBe(4)
  combat.tick(false)
  expect(combat.shots.targets[0]).toMatchObject({
    width: synthetic.clips.Dwarf1.width,
    height: synthetic.clips.Dwarf1.height,
  })
  expect(combat.shots.targets[1]).toMatchObject({
    width: synthetic.clips.Orc.width,
    height: synthetic.clips.Orc.height,
  })
})

test('water aliases mark hero, light and preload checks as water', () => {
  for (const cell of ['~', '=', '-', '$']) expect(water(cell), cell).toBe(true)
  for (const cell of ['.', '#', 'B', '%', 'H', 'L', 'h', undefined])
    expect(water(cell), String(cell)).toBe(false)

  const grid = Array.from({ length: 35 }, () => '.'.repeat(50))
  for (const [column, char] of ['=', '-', '$'].entries()) {
    grid[10] = grid[10].slice(0, column + 1) + char + grid[10].slice(column + 2)
  }
  const hero = new Hero({ rooms: { 0: { grid } }, start: 0, player: [24, 168], head: false })
  expect(hero.waterAt()).toBe(true)
  hero.x = 40
  expect(hero.waterAt()).toBe(true)
  hero.x = 56
  expect(hero.waterAt()).toBe(true)
  hero.x = 72
  expect(hero.waterAt()).toBe(false)

  const waterAliasGrid = Array.from({ length: 35 }, () => '.'.repeat(50))
  waterAliasGrid[34] = '.'.repeat(49) + '='
  expect(playerLightColor({ grid: waterAliasGrid })).toBe(0x0000c8)

  const episode = flatEpisode([])
  episode.rooms[0].grid[0] = '-'.repeat(50)
  const samples = { ...world.samples, 'level.watersplash': 'level.watersplash.ogg' }
  const assets = { ...world.assets, 'level.watersplash.ogg': ['0123456789abcdef', 1024] as [string, number] }
  const plan = new ResourcePlan({ ...world, samples, assets }, episode)
  expect(plan.room(0).has('level.watersplash')).toBe(true)
})

test('water bubbles include Water2 and Water3 cells with their water types', () => {
  const grid = Array.from({ length: 35 }, () => '.'.repeat(50))
  grid[10] = '.'.repeat(5) + '=-' + '.'.repeat(43)
  const image = {
    setOrigin() {
      return image
    },
    setVisible() {
      return image
    },
    setFrame() {
      return image
    },
    destroy() {},
  }
  const effects = new Effects(
    {
      add: { image: () => image },
      textures: { exists: () => false },
    } as never,
    { add() {} } as never,
  )
  effects.setRoom({
    grid,
    hazards: {
      [10 * 50 + 5]: 10,
      [10 * 50 + 6]: 8,
    },
  })
  expect(effects.waterCells).toEqual([
    { index: 10 * 50 + 5, water: 2 },
    { index: 10 * 50 + 6, water: 3 },
  ])
})

test('old ghost timelines without end_down on the right still leave the down state', () => {
  const timeline = {
    ...world.clips.Ghost.timeline,
    downright: world.clips.Ghost.timeline.downright.filter(([, , event]) => event !== 'end_down'),
  }
  const baseWorld = withCollision()
  const synthetic = {
    ...baseWorld,
    clips: {
      ...baseWorld.clips,
      Ghost: { ...baseWorld.clips.Ghost, timeline },
    },
  }
  const data: Enemy = { type_name: 'Ghost', x: 180, y: 100, dir: 1, hp: 100, boss: false }
  const size = collisionSize(synthetic.clips.Ghost)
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
  const shots = { now: 0, fire: () => true }
  const unit = new Monster(data, body, synthetic, shots as never, () => false, true, Infinity, () => '.', () => {})
  const state = unit as unknown as {
    state: string
    dir: number
    motion: string
    event: string
    use: boolean
    nextAction: number
  }
  state.state = 'down'
  state.dir = 1
  state.motion = ''
  state.event = ''
  state.use = false
  state.nextAction = Number.MAX_SAFE_INTEGER
  let ticks = 0
  while (state.state !== 'empty' && ticks++ < 120) {
    shots.now += 16
    unit.tick({ x: 400, y: 350, width: 64, height: 64 }, false, false)
  }
  expect(state.state).toBe('empty')
  expect(ticks).toBeLessThan(120)
})
