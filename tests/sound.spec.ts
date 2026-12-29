import { expect, test, type Page } from './fixtures'
import { maxSources, playSound, sampleId } from '../web/sound'
import type { Episode, World } from '../web/world'

const url = process.env.GAME_URL || 'http://127.0.0.1:8082/'

function fakeWorld(maxSources?: Record<string, number>): World {
  return {
    assets: {},
    episodes: [],
    clips: {},
    goods: [],
    samples: {
      'level.teleport': 'level.teleport.ogg',
      'items.bottle': 'items.bottle.ogg',
      'shop.chain': 'shop.chain.ogg',
    },
    sampleMaxSources: maxSources,
    arsenal: {},
    defaults: {},
  }
}

function fakeSoundScene() {
  const created: {
    key: string
    isPlaying: boolean
    isPaused: boolean
    stopped: boolean
    destroyed: boolean
    config?: unknown
  }[] = []
  const played: { key: string; config?: unknown }[] = []
  const listeners = new Map<object, (() => void)[]>()
  return {
    created,
    played,
    scene: {
      sound: {
        add(key: string) {
          const voice = {
            key,
            isPlaying: false,
            isPaused: false,
            stopped: false,
            destroyed: false,
            config: undefined as unknown,
            play(config?: unknown) {
              voice.config = config
              voice.isPlaying = true
              return true
            },
            stop() {
              voice.stopped = true
              voice.isPlaying = false
              return true
            },
            once(event: string, listener: () => void) {
              if (event === 'complete') {
                const list = listeners.get(voice) ?? []
                list.push(listener)
                listeners.set(voice, list)
              }
              return voice
            },
            destroy() {
              voice.destroyed = true
              voice.isPlaying = false
              return true
            },
          }
          created.push(voice)
          return voice
        },
        play(key: string, config?: unknown) {
          played.push({ key, config })
          return true
        },
      },
    },
  }
}

test('sample metadata resolves MAX_SOURCES values and item keys', () => {
  const world = fakeWorld({
    'level.teleport': 2,
    'items.bottle': 4,
    'shop.chain': 1,
  })
  expect(sampleId(world, 'Bottle')).toBe('items.bottle')
  expect(sampleId(world, 'level.teleport')).toBe('level.teleport')
  expect(maxSources(world, 'level.teleport')).toBe(2)
  expect(maxSources(world, 'Bottle')).toBe(4)
  expect(maxSources(world, 'shop.chain')).toBe(1)
  expect(maxSources(world, 'unknown.sample')).toBe(1)
  expect(maxSources(fakeWorld(), 'level.teleport')).toBe(Infinity)
})

test('sound playback stops and destroys the oldest voice beyond MAX_SOURCES', () => {
  const { scene, created, played } = fakeSoundScene()
  const world = fakeWorld({ 'level.teleport': 2 })
  playSound(scene as never, world, 'level.teleport', { volume: 0.5, pan: 0.5 })
  playSound(scene as never, world, 'level.teleport', { volume: 0.25, pan: 0 })
  playSound(scene as never, world, 'level.teleport', { volume: 0.75, pan: -0.5 })
  expect(created).toHaveLength(3)
  expect(created[0]).toMatchObject({ stopped: true, destroyed: true, config: { volume: 0.5, pan: 0.5 } })
  expect(created[1]).toMatchObject({ stopped: false, destroyed: false, isPlaying: true })
  expect(created[2]).toMatchObject({ stopped: false, destroyed: false, isPlaying: true })
  expect(played).toEqual([])
})

test('completed or failed voices do not count and legacy packs use play without limits', () => {
  const { scene, created, played } = fakeSoundScene()
  const limited = fakeWorld({ 'shop.chain': 1 })
  playSound(scene as never, limited, 'shop.chain')
  created[0].isPlaying = false
  playSound(scene as never, limited, 'shop.chain')
  expect(created).toHaveLength(2)
  expect(created[0].destroyed).toBe(false)
  expect(created[1].isPlaying).toBe(true)

  playSound(scene as never, fakeWorld(), 'shop.chain', { volume: 0.5 })
  expect(played).toEqual([{ key: 'shop.chain', config: { volume: 0.5 } }])
})

function failedScene() {
  let destroyed = 0
  const scene = {
    sound: {
      add() {
        return {
          isPlaying: false,
          isPaused: false,
          once() {},
          play() {
            return false
          },
          stop() {},
          destroy() {
            destroyed++
          },
        }
      },
      play() {
        return false
      },
    },
  }
  return { scene, destroyed: () => destroyed }
}

test('a sound that fails to start is destroyed instead of tracked', () => {
  const { scene, destroyed } = failedScene()
  const result = playSound(
    scene as never,
    fakeWorld({ 'level.teleport': 1 }),
    'level.teleport',
  )
  expect(result).toBe(false)
  expect(destroyed()).toBe(1)
})

test('playSound filters TERRIFIC samples and fixes each voice gain at trigger time', () => {
  const { scene, created, played } = fakeSoundScene()
  const settings = { data: { parentMode: true, soundVolume: 40 } }
  ;(scene as unknown as { settings: typeof settings }).settings = settings
  const world = fakeWorld({ 'shop.chain': 2 })
  expect(
    playSound(scene as never, { ...world, terrificSamples: ['Shop.Chain'] }, 'Shop.Chain'),
  ).toBe(false)
  expect(created).toEqual([])
  expect(played).toEqual([])

  settings.data.parentMode = false
  playSound(scene as never, world, 'shop.chain')
  expect(created[0].config).toEqual({ volume: 0.4 })
  settings.data.soundVolume = 100
  playSound(scene as never, world, 'shop.chain')
  expect(created[0].config).toEqual({ volume: 0.4 })
  expect(created[1].config).toEqual({ volume: 1 })
})

test('Level one-shot sounds use music volume, pan 50 and original MAX_SOURCES', async ({ page }: { page: Page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.addInitScript(() => {
    localStorage.setItem('bd2.settings', JSON.stringify({ musicVolume: 25, soundVolume: 50 }))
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
    room.grid = Array.from({ length: 35 }, (_, row) =>
      (row >= 25 ? '#' : '.').repeat(50),
    )
    room.enemies = []
    room.hazards = {}
    room.messages = []
    room.items = []
    room.layers = [
      ['tile29', 128, 128, false, 'break', 32, 32, 2],
      ['tile29', 192, 128, false, 'break', 32, 32, 1],
    ]
    episode.portals = []
    episode.start = 965
    episode.player = [395, 397]
    await route.fulfill({ response, json: episode })
  })
  await page.goto(url + '?episode=1&hero=1')
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-room', '965')
  await page.evaluate(() => {
    const state = (window as unknown as {
      __bd2game: {
        scene: {
          scenes: {
            sound: { add(key: string): { play(config?: Record<string, unknown>): boolean } }
            combat: { shots: { blockHit?: (body: unknown) => boolean } }
            episode: { rooms: Record<number, { layers: unknown[]; grid: string[] }>; portals: unknown[] }
            hero: { x: number; y: number; room: number }
            settings: { data: { musicVolume: number; soundVolume: number } }
            found: number
            portalTime: number
            over: boolean
            tick(): void
            teleport(): void
          }[]
        }
      }
    }).__bd2game.scene.scenes[0]
    const calls: { key: string; config?: Record<string, unknown> }[] = []
    ;(window as unknown as { __soundCalls: typeof calls }).__soundCalls = calls
    // Packs with MAX_SOURCES play individual voices created by the sound manager.
    const add = state.sound.add.bind(state.sound)
    state.sound.add = (key: string) => {
      const voice = add(key)
      const play = voice.play.bind(voice)
      voice.play = (config) => {
        calls.push({ key, config: config && { ...config } })
        return play(config)
      }
      return voice
    }
    const room = state.episode.rooms[965]
    state.combat.shots.blockHit!({ x: 140, y: 140, width: 8, height: 8 })
    state.combat.shots.blockHit!({ x: 204, y: 140, width: 8, height: 8 })
    room.layers = [['tile0', 360, 380, false, 'faith', 64, 40, 0, '', false]]
    state.hero.x = 395
    state.hero.y = 399
    state.found = 0
    state.tick()
    state.episode.portals = [
      { id: 11, room: 965, x: 390, y: 390, disabled: false, dest: 12, kind: 1 },
      { id: 12, room: 965, x: 395, y: 399, disabled: false, dest: 11, kind: 1 },
    ]
    state.hero.x = 395
    state.hero.y = 395
    state.portalTime = 0
    state.teleport()
  })
  const calls = await page.evaluate(
    () =>
      (window as unknown as {
        __soundCalls: { key: string; config?: Record<string, unknown> }[]
      }).__soundCalls,
  )
  for (const key of [
    'level.emptyblockhit',
    'level.emptyblockblow',
    'level.blockshow',
    'level.teleport',
  ]) {
    expect(calls.find((call) => call.key === key)?.config).toEqual({
      volume: 0.25,
      pan: 0.5,
    })
  }
  expect(calls.some((call) => call.key === 'TeleportSound')).toBe(false)

  await page.evaluate(() => {
    const state = (window as unknown as {
      __bd2game: {
        scene: {
          scenes: {
            settings: { data: { musicVolume: number } }
            combat: { shots: { blockHit?: (body: unknown) => boolean } }
            episode: { rooms: Record<number, { layers: unknown[] }> }
          }[]
        }
      }
    }).__bd2game.scene.scenes[0]
    state.settings.data.musicVolume = 80
    state.episode.rooms[965].layers = [['tile29', 128, 128, false, 'break', 32, 32, 1]]
    state.combat.shots.blockHit!({ x: 140, y: 140, width: 8, height: 8 })
  })
  const capped = await page.evaluate(
    () =>
      (window as unknown as {
        __soundCalls: { key: string; config?: Record<string, unknown> }[]
      }).__soundCalls.filter((call) => call.key === 'level.emptyblockblow').at(-1)?.config,
  )
  expect(capped).toEqual({ volume: 0.5, pan: 0.5 })
  expect(errors).toEqual([])
})

test('browser playback applies exported MAX_SOURCES through the real sound manager', async ({ page }: { page: Page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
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
  await page.route('**/game/world.json', async (route) => {
    const response = await route.fetch()
    const world: World = await response.json()
    world.sampleMaxSources = { ...world.sampleMaxSources, 'level.teleport': 2 }
    await route.fulfill({ response, json: world })
  })
  await page.goto(url + '?episode=1&hero=1')
  await expect(page.locator('canvas')).toHaveAttribute('data-room', '965')
  await page.keyboard.press('Shift')
  const counts = await page.evaluate(() => {
    const state = (window as unknown as {
      __bd2game: {
        scene: {
          scenes: {
            sound: { sounds: { key: string }[] }
            playSample(name: string, volume?: number, pan?: number): void
          }[]
        }
      }
    }).__bd2game.scene.scenes[0]
    for (let i = 0; i < 3; i++) state.playSample('level.teleport', 100, 50)
    return {
      total: state.sound.sounds.filter((sound) => sound.key === 'level.teleport').length,
      playing: state.sound.sounds.filter(
        (sound) => sound.key === 'level.teleport' && (sound as { isPlaying?: boolean }).isPlaying,
      ).length,
    }
  })
  expect(counts).toEqual({ total: 2, playing: 2 })
  expect(errors).toEqual([])
})
