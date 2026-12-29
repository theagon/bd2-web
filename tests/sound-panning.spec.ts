import { expect, test } from './fixtures'
import { positionalPan } from '../web/pans'
import { Projectiles } from '../web/weapons'
import type { Episode, World } from '../web/world'

const url = process.env.GAME_URL || 'http://127.0.0.1:8082/'
let world: World

test.beforeAll(async ({ request }) => {
  world = await (await request.get(url + 'game/world.json')).json()
})

test('positional pan follows the original 0 to 100 screen positions', () => {
  expect(positionalPan(0)).toBe(0)
  expect(positionalPan(100)).toBe(0.12)
  expect(positionalPan(400)).toBe(0.5)
  expect(positionalPan(600)).toBe(0.75)
  expect(positionalPan(799)).toBe(0.99)
})

test('weapon fire and explosion sounds use the muzzle and hit positions', () => {
  const plays: { key: string; pan?: number }[] = []
  const sprite = {
    setVisible() {
      return sprite
    },
    destroy() {},
  }
  const scene = {
    add: { sprite: () => sprite },
    sound: {
      play(key: string, config?: { pan?: number }) {
        plays.push({ key, pan: config?.pan })
        return true
      },
    },
  }
  const shots = new Projectiles(
    scene as never,
    world,
    () => false,
    () => {},
    () => {},
  )
  shots.group = { add() {} } as never
  const offset = world.defaults.dwarf1.offset[0]
  const owner = { body: { x: 300, y: 300, width: 96, height: 80 }, hostile: false, type: 'Dwarf1', dir: 1 }
  const slot = { ready: 0 }
  expect(shots.fire(owner, slot, 'bt_charge', 1)).toBe(true)
  expect(plays[0]).toEqual({ key: 'weapon.charge', pan: positionalPan(300 + offset) })

  const bullet = {
    hit: 'explode',
    x: 600,
    y: 250,
    owner,
    slot,
    rule: world.arsenal.bt_explode.levels[0],
  }
  ;(shots as unknown as { finish(b: unknown): void }).finish(bullet)
  expect(plays[1]).toEqual({ key: 'weapon.explosion', pan: 0.75 })
})

test('firing at the projectile pool limit still plays the weapon sound', () => {
  const plays: { key: string; pan?: number }[] = []
  const sprite = {
    setVisible() {
      return sprite
    },
    destroy() {},
  }
  const scene = {
    add: { sprite: () => sprite },
    sound: {
      play(key: string, config?: { pan?: number }) {
        plays.push({ key, pan: config?.pan })
        return true
      },
    },
  }
  const shots = new Projectiles(
    scene as never,
    world,
    () => false,
    () => {},
    () => {},
  )
  shots.group = { add() {} } as never
  shots.shots = Array.from({ length: 100 }, () => ({}) as never)
  const offset = world.defaults.dwarf1.offset[0]
  const owner = { body: { x: 300, y: 300, width: 96, height: 80 }, hostile: false, type: 'Dwarf1', dir: 1 }
  const slot = { ready: 0 }
  expect(shots.fire(owner, slot, 'bt_charge', 1)).toBe(true)
  expect(shots.shots).toHaveLength(100)
  expect(slot.ready).toBeGreaterThan(0)
  expect(plays).toEqual([{ key: 'weapon.charge', pan: positionalPan(300 + offset) }])
})

test('browser pickups and revealed gems pan by their item positions', async ({ page }) => {
  await page.addInitScript(() => {
    let phaser
    Object.defineProperty(window, 'Phaser', {
      configurable: true,
      get: () => phaser,
      set: (value) => {
        phaser = value
        if (value?.Game && !value.Game.__bd2Captured) {
          const Original = value.Game
          function CapturedGame(...args) {
            const game = new Original(...args)
            window.__bd2game = game
            return game
          }
          CapturedGame.prototype = Original.prototype
          Object.setPrototypeOf(CapturedGame, Original)
          CapturedGame.__bd2Captured = true
          value.Game = CapturedGame
        }
      },
    })
  })
  await page.route('**/game/episode0.json', async (route) => {
    const response = await route.fetch()
    const episode: Episode = await response.json()
    const room = episode.rooms[965]
    room.grid = Array.from({ length: 35 }, (_, row) =>
      row < 25 || row > 25 ? '.'.repeat(50) : '#'.repeat(50),
    )
    room.enemies = []
    room.hazards = {}
    room.messages = []
    room.layers = []
    room.items = [{ name: 'SilverCoin', x: 600, y: 398, score: 10 }]
    room.hiddenItems = [{ name: 'GemRed', x: 650, y: 398, score: 0 }]
    episode.portals = []
    episode.start = 965
    episode.player = [395, 399]
    await route.fulfill({ response, json: episode })
  })
  await page.goto(url + '?episode=1&hero=1')
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-room', '965')
  const plays = await page.evaluate(() => {
    const state = window.__bd2game.scene.scenes[0]
    const played: { key: string; pan?: number }[] = []
    const add = state.sound.add.bind(state.sound)
    state.sound.add = (key: string) => {
      const voice = add(key)
      const play = voice.play.bind(voice)
      voice.play = (config?: { pan?: number }) => {
        played.push({ key, pan: config?.pan })
        return play(config)
      }
      return voice
    }
    state.hero.x = 600
    state.collect()
    state.revealHidden(650, 398, 32)
    return played
  })
  expect(plays).toEqual([
    { key: 'GoldenCoins', pan: 0.75 },
    { key: 'RedGem', pan: 0.81 },
  ])
})
