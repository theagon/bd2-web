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

test('duplicate Tree6 definitions stay out of exported rooms', async ({ request }) => {
  test.skip(!world.clips.TraderLeft, 'release pack predates regenerated exporter metadata')
  const expected: Record<string, Record<string, [number, number][]>> = {
    '06-05-2004New4': { '92': [[256, 0]], '1137': [[432, -64]] },
    '13-04-2004New3': {
      '568': [[-96, -96]],
      '1051': [[32, -128]],
      '652': [[32, -128]],
      '892': [[704, -96]],
      '493': [[32, -128]],
      '893': [[-96, -96]],
      '1137': [[432, -64]],
      '659': [[432, -64]],
      '664': [[432, -64]],
    },
    '24-05-2004New5': {
      '574': [[272, -64]],
      '1216': [[272, -64]],
      '659': [[384, -208]],
    },
    '29-05-2004New6': {
      '568': [[-112, -96]],
      '410': [[32, -128]],
      '1371': [[80, -224]],
      '412': [[432, -64]],
      '652': [[32, -128]],
      '1052': [[48, -48]],
      '493': [[32, -64]],
      '814': [[160, -224]],
      '1217': [[336, -48]],
      '982': [[496, -64]],
      '424': [[48, -48]],
      '664': [[432, -64]],
      '1224': [[256, -64]],
      '1310': [[256, -64]],
    },
  }
  for (const [name, rooms] of Object.entries(expected)) {
    const index = world.episodes.findIndex((episode) => episode.name === name)
    expect(index, name).toBeGreaterThanOrEqual(0)
    const episode: Episode = await (await request.get(url + `game/episode${index}.json`)).json()
    for (const [room, points] of Object.entries(rooms)) {
      for (const [x, y] of points) {
        const found = episode.rooms[Number(room)].layers.some(
          (layer) => layer[1] === x && layer[2] === y,
        )
        expect(found, `${name} ${room} ${x},${y}`).toBe(false)
      }
    }
  }
})

test('Last1 gate names stay literal and do not turn raw forest gates into keyed gates', async ({
  request,
}) => {
  test.skip(!world.clips.TraderLeft, 'release pack predates regenerated exporter metadata')
  const index = world.episodes.findIndex((episode) => episode.name === 'Last1')
  expect(index).toBeGreaterThanOrEqual(0)
  const episode: Episode = await (await request.get(url + `game/episode${index}.json`)).json()
  expect(episode.opened).toBeTruthy()
  for (const room of Object.values(episode.rooms)) {
    expect(room.layers.some((layer) => layer[4] === 'gate')).toBe(false)
  }
  expect(episode.rooms[829].layers.find((layer) => layer[1] === 160 && layer[2] === 224)?.[4]).toBe('')
  expect(episode.rooms[103].layers.find((layer) => layer[1] === 240 && layer[2] === 272)?.[4]).toBe('')
})

test('element alpha masks use the red channel', async ({ page, request }) => {
  test.skip(!world.clips.TraderLeft, 'release pack predates regenerated exporter metadata')
  const index = world.episodes.findIndex((episode) => episode.name === '06-05-2004New4')
  const episode: Episode = await (await request.get(url + `game/episode${index}.json`)).json()
  expect(episode.opened).toBeTruthy()
  await page.goto(url + `game/${episode.opened}.png`)
  const result = await page.evaluate(async () => {
    const bitmap = await createImageBitmap(await (await fetch(location.href)).blob())
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const context = canvas.getContext('2d')!
    context.drawImage(bitmap, 0, 0)
    const alpha = (x: number, y: number) => context.getImageData(x, y, 1, 1).data[3]
    return {
      width: bitmap.width,
      height: bitmap.height,
      pixels: [alpha(16, 239), alpha(17, 239), alpha(18, 239), alpha(19, 239)],
    }
  })
  expect(result).toEqual({ width: 320, height: 240, pixels: [231, 234, 240, 203] })
})

test('TraderLeft exports a horizontally mirrored Vivarus clip for the Completed screen', async ({
  page,
}) => {
  test.skip(!world.clips.TraderLeft, 'release pack predates regenerated exporter metadata')
  const left = world.clips.TraderLeft
  const normal = world.clips.Trader
  expect(left).toBeTruthy()
  expect(left.width).toBe(normal.width)
  expect(left.height).toBe(normal.height)
  expect(left.timeline).toEqual(normal.timeline)
  const actions = ['ask1', 'ask2', 'ask3', 'stay']
  expect(Object.keys(left.timeline).sort()).toEqual(
    actions.flatMap((action) => [action + 'left', action + 'right']),
  )
  for (const action of actions)
    expect(left.timeline[action + 'right']).toEqual(left.timeline[action + 'left'])

  await page.goto(url + 'game/TraderLeft.png')
  const result = await page.evaluate(
    async ({ base, width, height, frames }) => {
      const load = async (name: string) => {
        const bitmap = await createImageBitmap(await (await fetch(base + 'game/' + name)).blob())
        const canvas = document.createElement('canvas')
        canvas.width = bitmap.width
        canvas.height = bitmap.height
        const context = canvas.getContext('2d')!
        context.drawImage(bitmap, 0, 0)
        return context
      }
      const leftContext = await load('TraderLeft.png')
      const rightContext = await load('Trader.png')
      for (const frame of frames) {
        const sx = (frame % 10) * width
        const sy = Math.floor(frame / 10) * height
        const left = leftContext.getImageData(sx, sy, width, height).data
        const right = rightContext.getImageData(sx, sy, width, height).data
        for (let y = 0; y < height; y++) {
          for (let x = 0; x < width; x++) {
            const li = (y * width + x) * 4
            const ri = (y * width + (width - 1 - x)) * 4
            if (
              left[li] !== right[ri] ||
              left[li + 1] !== right[ri + 1] ||
              left[li + 2] !== right[ri + 2] ||
              left[li + 3] !== right[ri + 3]
            ) {
              return { frame, x, y, mirrored: false }
            }
          }
        }
      }
      return { frames: frames.length, mirrored: true }
    },
    {
      base: url,
      width: left.width,
      height: left.height,
      frames: [...new Set(Object.values(left.timeline).flat().map((entry) => entry[0]))],
    },
  )
  expect(result).toEqual({ frames: 32, mirrored: true })
})


test('exported rooms keep water under special overlay glyphs', async ({ request }) => {
  test.skip(!world.clips.TraderLeft, 'release pack predates regenerated exporter metadata')
  const episode: Episode = await (await request.get(url + 'game/episode5.json')).json()
  const room = episode.rooms[1013]
  expect(room.grid[18].slice(7, 9)).toBe('LL')
  expect(room.grid[19].slice(8, 10)).toBe('LL')
  expect(room.water?.[18 * 50 + 7]).toBeTruthy()
  expect(room.water?.[18 * 50 + 8]).toBeTruthy()
  expect(room.water?.[19 * 50 + 8]).toBeTruthy()
  expect(room.water?.[19 * 50 + 9]).toBeTruthy()
  expect(room.water?.[18 * 50 + 2]).toBeTruthy()
})
