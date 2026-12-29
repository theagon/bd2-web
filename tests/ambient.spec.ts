import { test, expect, type Page } from './fixtures'
import { AmbientSounds, ambientPan } from '../web/ambient'
import { ResourcePlan } from '../web/plan'
import { Monster } from '../web/monsters'
import { Hero, water } from '../web/movement'
import { collisionSize, isTerrificSample, type Episode, type World } from '../web/world'

const url = process.env.GAME_URL || 'http://127.0.0.1:8082/'
let world: World
let base: Episode

test.beforeAll(async ({ request }) => {
  world = await (await request.get(url + 'game/world.json')).json()
  base = await (await request.get(url + 'game/episode0.json')).json()
})

function soundRecorder(available: string[]) {
  const names = new Set(available.map((name) => name.toLowerCase()))
  const plays: { name: string; volume?: number; pan?: number }[] = []
  return {
    plays,
    bank: {
      has: (name: string) => names.has(name.toLowerCase()),
      play: (name: string, volume?: number, pan?: number) => {
        plays.push({ name, volume, pan })
      },
    },
  }
}

function sequence(values: number[]) {
  let index = 0
  return () => values[index++] ?? 0
}

function withRandom<T>(value: number, run: () => T) {
  const original = Math.random
  Math.random = () => value
  try {
    return run()
  } finally {
    Math.random = original
  }
}

test('global ambient sounds schedule by period and carry volume, position and pan', () => {
  const { bank, plays } = soundRecorder(['Forest.Owl', 'Mines.Anvil'])
  const random = sequence([2, 3, 0, 1, 0])
  const ambient = new AmbientSounds(bank, random)
  ambient.loadEpisode({
    globalSounds: {
      'Sound 0': {
        Name: 'Forest.Owl',
        PosX: '400',
        PosY: '100',
        Volume: '80',
        Period_min: '1000',
        Period_max: '1003',
      },
      'Sound 1': {
        Name: 'Unknown.Sound',
        PosX: '700',
        PosY: '100',
        Volume: '100',
        Period_min: '0',
        Period_max: '0',
      },
    },
  })

  ambient.update(0)
  expect(plays).toEqual([])

  ambient.update(1)
  expect(plays).toEqual([{ name: 'Forest.Owl', volume: 80, pan: 50 }])
  expect(ambientPan(400)).toBe(50)

  ambient.update(1002)
  expect(plays).toHaveLength(1)

  ambient.update(1003)
  expect(plays).toEqual([
    { name: 'Forest.Owl', volume: 80, pan: 50 },
    { name: 'Forest.Owl', volume: 80, pan: 50 },
  ])

  ambient.update(2005)
  expect(plays).toHaveLength(2)

  ambient.update(2006)
  expect(plays).toHaveLength(3)
})

test('global ambient sounds are muted by room links and still reschedule', () => {
  const { bank, plays } = soundRecorder(['Mines.Anvil'])
  const ambient = new AmbientSounds(bank, () => 0)
  ambient.loadEpisode({
    globalSounds: {
      'Sound 0': {
        Name: 'Mines.Anvil',
        PosX: '720',
        PosY: '200',
        Volume: '60',
        Period_min: '0',
        Period_max: '0',
      },
    },
  })
  const id = ((720 << 16) | 200) >>> 0

  ambient.enterScreen('muted', [], [id])
  ambient.update(1)
  expect(plays).toEqual([])

  ambient.update(2)
  expect(plays).toEqual([])

  ambient.enterScreen('open', [], [])
  ambient.update(3)
  expect(plays).toEqual([{ name: 'Mines.Anvil', volume: 60, pan: 90 }])

  ambient.enterScreen('muted', [], [id])
  ambient.update(4)
  expect(plays).toHaveLength(1)
})

test('room ambient sounds filter unknown names, cap at eight and cache schedules per room', () => {
  const available = ['Forest.Cricket', 'Mines.Anvil']
  for (let i = 0; i < 8; i++) available.push(`Cave.Rocks${i}`)
  const { bank, plays } = soundRecorder(available)
  const ambient = new AmbientSounds(bank, sequence([99, 0, 0, 0, 0, 0, 0, 0]))
  ambient.loadEpisode({})

  const records = [
    ['Unknown.Sound', 100, 0, 100, 10, 20],
    ['Forest.Cricket', 200, 0, 60, 100, 200],
    ...Array.from({ length: 8 }, (_, i) => [
      `Cave.Rocks${i}`,
      400 + i * 50,
      0,
      50,
      500,
      600,
    ]),
  ] as import('../web/world').SoundRecord[]

  ambient.enterScreen('room-a', records, [])
  ambient.update(0)
  expect(plays).toHaveLength(8)
  expect(plays[0]).toEqual({ name: 'Forest.Cricket', volume: 60, pan: 25 })
  expect(plays.some((play) => play.name === 'Unknown.Sound')).toBe(false)
  expect(plays.some((play) => play.name === 'Cave.Rocks7')).toBe(false)
  expect(plays[7]).toEqual({ name: 'Cave.Rocks6', volume: 50, pan: 87 })

  ambient.update(198)
  expect(plays).toHaveLength(8)

  ambient.enterScreen('room-b', [], [])
  ambient.update(199)
  expect(plays).toHaveLength(8)

  ambient.enterScreen('room-a', records, [])
  ambient.update(199)
  expect(plays).toHaveLength(9)
  expect(plays[8]).toEqual({ name: 'Forest.Cricket', volume: 60, pan: 25 })
})

test('ambient sounds tolerate legacy episodes without global or room fields', () => {
  const { bank, plays } = soundRecorder(['Forest.Owl'])
  const ambient = new AmbientSounds(bank)
  expect(() => ambient.loadEpisode({})).not.toThrow()
  expect(() => ambient.enterScreen('legacy', undefined, undefined)).not.toThrow()
  expect(() => ambient.update(16)).not.toThrow()
  expect(() => ambient.reset()).not.toThrow()
  expect(plays).toEqual([])
})

test('resource plans preload local and global ambient files plus new one-shot sounds when available', () => {
  const extended: World = structuredClone(world)
  const files: Record<string, string> = {
    'forest.owl': 'forest.owl.ogg',
    'mines.anvil': 'mines.anvil.ogg',
    'level.watersplash': 'level.watersplash.ogg',
    'creatures.ghost': 'creatures.ghost.ogg',
    'creatures.skel_down': 'creatures.skel_down.ogg',
  }
  for (const [id, file] of Object.entries(files)) {
    extended.samples[id] = file
    extended.assets[file] = ['0123456789abcdef', 1024]
  }

  const episode: Episode = structuredClone(base)
  const room = episode.rooms[episode.start]
  room.sounds = [
    ['Forest.Owl', 320, 120, 80, 2000, 4000],
    ['Unknown.Sound', 400, 120, 80, 2000, 4000],
  ]
  room.links = []
  room.grid[0] = '~' + room.grid[0].slice(1)
  room.enemies.push(
    { type_name: 'Ghost', x: 500, y: 300, dir: 1, hp: 100, boss: false },
    { type_name: 'Archer', x: 600, y: 300, dir: 0, hp: 100, boss: false },
  )
  episode.globalSounds = {
    'Sound 0': {
      Name: 'Mines.Anvil',
      PosX: '400',
      PosY: '100',
      Volume: '60',
      Period_min: '1000',
      Period_max: '2000',
    },
    'Sound 1': {
      Name: 'Unknown.Global',
      PosX: '500',
      PosY: '100',
      Volume: '60',
      Period_min: '1000',
      Period_max: '2000',
    },
  }

  const ids = new ResourcePlan(extended, episode).room(episode.start)
  for (const id of Object.keys(files)) expect(ids.has(id)).toBe(true)
  expect(ids.has('unknown.sound')).toBe(false)
  expect(ids.has('unknown.global')).toBe(false)

  const land = episode.rooms[episode.start + 1]
  land.grid = land.grid.map((row) => row.replaceAll('~', '.'))
  land.sounds = []
  episode.globalSounds = {}
  const landIds = new ResourcePlan(extended, episode).room(episode.start + 1)
  expect(landIds.has('level.watersplash')).toBe(false)
  expect(landIds.has('forest.owl')).toBe(false)
})

test('resource plans skip missing legacy pack sounds without crashing', () => {
  const episode: Episode = structuredClone(base)
  const room = episode.rooms[episode.start]
  room.sounds = [['Forest.Owl', 320, 120, 80, 2000, 4000]]
  room.grid[0] = '~' + room.grid[0].slice(1)
  room.enemies.push({ type_name: 'Ghost', x: 500, y: 300, dir: 1, hp: 100, boss: false })
  episode.globalSounds = {
    'Sound 0': {
      Name: 'Mines.Anvil',
      PosX: '400',
      PosY: '100',
      Volume: '60',
      Period_min: '1000',
      Period_max: '2000',
    },
  }

  const samples = { ...world.samples }
  for (const key of ['forest.owl', 'mines.anvil', 'creatures.ghost', 'level.watersplash'])
    delete samples[key]
  const plan = new ResourcePlan({ ...world, samples }, episode)
  const ids = plan.room(episode.start)
  expect(ids.has('forest.owl')).toBe(false)
  expect(ids.has('mines.anvil')).toBe(false)
  expect(ids.has('creatures.ghost')).toBe(false)
  expect(ids.has('level.watersplash')).toBe(false)
})

test('ghost plays its appearance sound when rising into a flight', () => {
  const plays: string[] = []
  const data = { type_name: 'Ghost', x: 320, y: 260, dir: 1, hp: 500, boss: false }
  const sprite = {
    x: data.x,
    y: data.y,
    width: collisionSize(world.clips.Ghost).width,
    height: collisionSize(world.clips.Ghost).height,
    setFrame() {},
    setPosition(x: number, y: number) {
      this.x = x
      this.y = y
      return this
    },
  }
  const shots = { now: 0, fire: () => true }
  const unit = withRandom(0.5, () =>
    new Monster(
      data,
      sprite as never,
      world,
      shots as never,
      () => false,
      true,
      Infinity,
      () => '.',
      (name) => plays.push(name),
    ),
  )
  const target = { x: 540, y: 230, width: 64, height: 64 }
  withRandom(0.5, () => {
    // At 0.5 the ghost waits five seconds before its first eye scan.
    while (shots.now < 7000 && !plays.includes('ghost')) {
      shots.now += 16
      unit.tick(target, false, false)
    }
  })
  expect(plays).toContain('ghost')
})

test('skeleton archer plays its sinking sound when it returns underground', () => {
  const plays: string[] = []
  const data = { type_name: 'Archer', x: 160, y: 399, dir: 1, hp: 500, boss: false }
  const sprite = {
    x: data.x,
    y: data.y,
    width: collisionSize(world.clips.Archer).width,
    height: collisionSize(world.clips.Archer).height,
    setFrame() {},
    setPosition(x: number, y: number) {
      this.x = x
      this.y = y
      return this
    },
  }
  const shots = { now: 0, fire: () => true }
  const unit = withRandom(0.5, () =>
    new Monster(
      data,
      sprite as never,
      world,
      shots as never,
      () => false,
      true,
      Infinity,
      () => '.',
      (name) => plays.push(name),
    ),
  )
  const target = { x: 790, y: 399, width: 64, height: 64 }
  withRandom(0.5, () => {
    for (let i = 0; i < 360 && !plays.includes('skel_down'); i++) {
      shots.now += 16
      unit.tick(target, false, false)
    }
  })
  expect(plays).toContain('skel_archer')
  expect(plays).toContain('skel_down')
  expect(plays.indexOf('skel_archer')).toBeLessThan(plays.indexOf('skel_down'))
})

test('water cells are detected from the exported collision grid', () => {
  expect(water('~')).toBe(true)
  expect(water('.')).toBe(false)
  expect(water(undefined)).toBe(false)
  const grid = Array.from({ length: 35 }, () => '.'.repeat(50))
  grid[10] = grid[10].slice(0, 5) + '~' + grid[10].slice(6)
  const hero = new Hero({ rooms: { 0: { grid } }, start: 0, player: [88, 168], head: false })
  expect(hero.waterAt()).toBe(true)
  hero.room = 0
  hero.x = 40
  expect(hero.waterAt()).toBe(false)
})

test('browser room enters local and global ambient playback', async ({ page }: { page: Page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.addInitScript(() => {
    const state = window as Window & { soundStarts?: number }
    state.soundStarts = 0
    const start = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (...args: Parameters<typeof start>) {
      state.soundStarts = (state.soundStarts ?? 0) + 1
      return start.apply(this, args)
    }
  })
  await page.route('**/game/episode0.json', async (route) => {
    const response = await route.fetch()
    const episode: Episode = await response.json()
    const room = episode.rooms[episode.start]
    room.sounds = [['Shop.Wave', 400, 100, 60, 100, 200]]
    room.links = []
    episode.globalSounds = {
      'Sound 0': {
        Name: 'Shop.Wave',
        PosX: '400',
        PosY: '100',
        Volume: '60',
        Period_min: '1000',
        Period_max: '2000',
      },
    }
    await route.fulfill({ response, json: episode })
  })
  await page.goto(url + '?episode=1')
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-room', String(base.start))
  await expect
    .poll(() =>
      page.evaluate(() => (window as Window & { soundStarts?: number }).soundStarts ?? 0),
    )
    .toBeGreaterThanOrEqual(2)
  expect(errors).toEqual([])
})


test('Terrific samples use exported metadata with the v4 pack fallback', () => {
  expect(isTerrificSample(undefined, 'Forest.Wolf')).toBe(true)
  expect(isTerrificSample(undefined, 'Mines.Rumble')).toBe(true)
  expect(isTerrificSample(undefined, 'Forest.Owl')).toBe(false)
  expect(isTerrificSample({ terrificSamples: ['Cave.Howl'] }, 'cave.howl')).toBe(true)
  expect(isTerrificSample({ terrificSamples: ['Cave.Howl'] }, 'Forest.Wolf')).toBe(false)
  expect(isTerrificSample({ terrificSamples: [] }, 'Mines.Rumble')).toBe(false)
})

test('parent mode mutes TERRIFIC sounds until it is disabled again', async ({ page }: { page: Page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.addInitScript(() => {
    localStorage.setItem('bd2.settings', JSON.stringify({ parentMode: true }))
    const state = window as Window & { soundStarts?: number; Phaser?: typeof Phaser }
    state.soundStarts = 0
    const start = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (...args: Parameters<typeof start>) {
      state.soundStarts = (state.soundStarts ?? 0) + 1
      return start.apply(this, args)
    }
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
    const room = episode.rooms[episode.start]
    room.sounds = []
    room.links = []
    room.enemies = []
    episode.globalSounds = {
      'Sound 0': {
        Name: 'Forest.Wolf',
        PosX: '400',
        PosY: '100',
        Volume: '80',
        Period_min: '500',
        Period_max: '500',
      },
    }
    await route.fulfill({ response, json: episode })
  })
  await page.goto(url + '?episode=1')
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-room', String(base.start))
  await expect
    .poll(() =>
      page.evaluate(() => {
        const state = (window as unknown as { __bd2game?: { scene: { scenes: { frameCounter: number }[] } } })
          .__bd2game?.scene.scenes[0]
        return state?.frameCounter ?? 0
      }),
    )
    .toBeGreaterThan(120)
  expect(
    await page.evaluate(() => (window as Window & { soundStarts?: number }).soundStarts ?? 0),
  ).toBe(0)

  await page.evaluate(() => {
    const state = (window as unknown as {
      __bd2game: {
        scene: {
          scenes: {
            settings: { data: { parentMode: boolean } }
            ambientTime: number
            ambient: { global: { nextTime: number }[] }
          }[]
        }
      }
    }).__bd2game.scene.scenes[0]
    state.settings.data.parentMode = false
    state.ambient.global[0].nextTime = state.ambientTime + 1
  })
  await expect
    .poll(() =>
      page.evaluate(() => (window as Window & { soundStarts?: number }).soundStarts ?? 0),
    )
    .toBeGreaterThan(0)
  expect(errors).toEqual([])
})
