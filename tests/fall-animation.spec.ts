import { expect, test } from './fixtures'
import { Hero } from '../web/movement'
import { Monster, type MonsterBody } from '../web/monsters'
import type { World } from '../web/world'

const url = process.env.GAME_URL || 'http://127.0.0.1:8082/'
let world: World

test.beforeAll(async ({ request }) => {
  world = await (await request.get(url + 'game/world.json')).json()
})

test('hero keeps the standing pose for 33 fall timer units before falling', () => {
  const grid = Array.from({ length: 35 }, (_, row) =>
    row < 25 || row > 25 ? '.'.repeat(50) : '###' + '.'.repeat(47),
  )
  const hero = new Hero({
    rooms: { 0: { grid } },
    start: 0,
    player: [40, 399],
    head: false,
  })
  let steps = 0
  while (hero.y <= 399 && steps++ < 20) hero.tick(1, false, 0, false)
  expect(hero.y).toBeGreaterThan(399)
  expect(hero.action).toBe('stay1')
  for (let tick = 0; tick < 4; tick++) {
    hero.tick(1, false, 0, false)
    expect(hero.action).toBe('stay1')
  }
  hero.tick(1, false, 0, false)
  expect(hero.action).toBe('fall')
})

test('walking off a ledge switches to falling before the first fall step', () => {
  const grid = Array.from({ length: 35 }, (_, row) =>
    row < 25 || row > 25 ? '.'.repeat(50) : '###' + '.'.repeat(47),
  )
  const hero = new Hero({
    rooms: { 0: { grid } },
    start: 0,
    player: [40, 399],
    head: false,
  })
  while (!hero.falling && hero.x < 90) hero.tick(1, false, 0, false)
  expect(hero.y).toBe(399)
  expect(hero.falling).toBe(true)
  hero.tick(1, false, 0, false)
  expect(hero.y).toBe(404)
})

test('monsters also keep their staying animation during the first fall ticks', () => {
  const testWorld = structuredClone(world)
  testWorld.clips.Frog.timeline.fallright = [[0, 50, '']]
  const body: MonsterBody = {
    x: 180,
    y: 100,
    width: 64,
    height: 64,
    setFrame() {},
    setPosition(x, y) {
      this.x = x
      this.y = y
      return this
    },
  }
  const shots = { now: 0, fire: () => false }
  const unit = new Monster(
    { type_name: 'Frog', x: 180, y: 100, dir: 1, hp: 60, boss: false },
    body,
    testWorld,
    shots as never,
    (_x, y) => y >= 400,
    true,
    Infinity,
    () => '.',
    () => {},
  )
  ;(unit as unknown as { falling: boolean }).falling = true
  const motion = () => (unit as unknown as { motion: string }).motion
  for (let tick = 0; tick < 6; tick++) {
    unit.tick(null, false, false)
    expect(motion()).toBe('stay1right')
  }
  unit.tick(null, false, false)
  expect(motion()).toBe('fallright')
})
