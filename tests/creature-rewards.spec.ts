import { expect, test } from './fixtures'
import { Combat } from '../web/combat'
import { Hero } from '../web/movement'
import { Inventory } from '../web/shop'
import type { Enemy, Episode, World } from '../web/world'

const url = process.env.GAME_URL || 'http://127.0.0.1:8082/'
let world: World
let base: Episode

test.beforeAll(async ({ request }) => {
  world = await (await request.get(url + 'game/world.json')).json()
  base = await (await request.get(url + 'game/episode0.json')).json()
})

function fakeScene() {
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
      play() { return item },
      stop() { return item },
      destroy() { item.destroyed = true },
    }
    return item
  }
  return {
    scene: {
      add: { sprite: image, image },
      sound: { play() {} },
    },
    group: { add() {}, removeAll() {} },
  }
}

function makeEpisode(enemies: Enemy[]) {
  const episode = structuredClone(base)
  episode.start = 965
  episode.player = [780, 399]
  episode.portals = []
  episode.keys = 0
  const floor = Array.from({ length: 35 }, (_, row) => (row < 25 ? '.' : '#').repeat(50))
  const room = () => ({
    ...episode.rooms[965],
    grid: floor,
    items: [],
    hiddenItems: [],
    hazards: {},
    messages: [],
    layers: [],
    clear: 0,
  })
  episode.rooms = {
    964: { ...room(), enemies: [] },
    965: { ...room(), enemies },
    966: { ...room(), enemies: [] },
    885: { ...room(), enemies: [] },
  }
  return episode
}

test('creature deaths show the original score popup and summons give no reward', () => {
  const episode = makeEpisode([{ type_name: 'Frog', x: 180, y: 399, dir: 1, hp: 60, boss: false }])
  const { scene, group } = fakeScene()
  const inv = new Inventory(1, world.goods)
  const combat = new Combat(scene as never, new Hero(episode), inv, world, episode)
  combat.enter(episode.rooms[965].enemies, group as never)
  combat.tick(false)
  const frog = combat.units.find((unit) => unit.type === 'Frog')!
  frog.damage(1000)
  combat.tick(false)
  expect(inv.score).toBe(30)
  expect(combat.popups.count).toBe(1)
  combat.popups.clear()

  const random = Math.random
  Math.random = () => 0
  try {
    combat.surprise(200, 300)
  } finally {
    Math.random = random
  }
  const bat = combat.units.find((unit) => unit.type === 'Bat')!
  bat.damage(1000)
  combat.tick(false)
  expect(inv.score).toBe(30)
  expect(combat.popups.count).toBe(0)

  Math.random = () => 0
  try {
    combat.surprise(200, 300)
  } finally {
    Math.random = random
  }
  const expiring = combat.units.find((unit) => unit.type === 'Bat')!
  expiring.expires = 0
  combat.tick(false)
  expect(inv.score).toBe(30)
  expect(combat.popups.count).toBe(0)
})

test('hostile creature kills report their type to the lifetime tracker', () => {
  const episode = makeEpisode([
    { type_name: 'Frog', x: 180, y: 399, dir: 1, hp: 60, boss: false },
    { type_name: '-bb-_Golem', x: 300, y: 399, dir: 1, hp: 10000, boss: true },
  ])
  const { scene, group } = fakeScene()
  const inv = new Inventory(1, world.goods)
  const kills: [number, boolean, string][] = []
  const combat = new Combat(
    scene as never,
    new Hero(episode),
    inv,
    world,
    episode,
    undefined,
    (dwarf, boss, enemy) => kills.push([dwarf, boss, enemy]),
  )
  combat.enter(episode.rooms[965].enemies, group as never)
  combat.tick(false)
  combat.units.find((unit) => unit.type === 'Frog')!.damage(1000)
  combat.units.find((unit) => unit.type === '-bb-_Golem')!.damage(20000)
  combat.tick(false)
  expect(kills).toEqual([
    [1, true, '-bb-_Golem'],
    [1, false, 'Frog'],
  ])
})
