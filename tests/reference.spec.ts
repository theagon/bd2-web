import { test, expect } from '@playwright/test'
import { Hero } from '../web/movement'
import { Monster } from '../web/monsters'
import type { World } from '../web/world'

// Fixed-tick checks against Creature.cpp, ct_hero.cpp and ct_spider.cpp (1.40).
function arena(head = false) {
  const grid = Array.from({ length: 34 }, (_, i) => (i === 25 ? '#' : '.').repeat(50))
  const put = (x: number, y: number, tile = '#') => {
    grid[y] = grid[y].slice(0, x) + tile + grid[y].slice(x + 1)
  }
  const h = new Hero({ player: [168, 399], start: 0, rooms: { 0: { grid } }, head })
  return { h, put }
}

test('jump velocity, midair reversal, fall and repeat on held Space', () => {
  const { h } = arena()
  const steps = []
  for (let i = 0; i < 36; i++) {
    const y = h.y
    h.tick(i < 18 ? 1 : -1, true)
    steps.push(y - h.y)
  }
  expect(steps).toEqual([8, 7, 6, 5, 4, 3, 2, 1].flatMap((v, i) => Array(i % 2 ? 4 : 5).fill(v)))
  expect([h.x, h.y]).toEqual([168, 235])
  for (let i = 0; i < 32; i++) h.tick(0, true)
  expect(h.y).toBe(395)
  h.tick(0, true)
  expect(h.y).toBe(399)
  h.tick(0, true)
  expect(h.y).toBe(391)
})
test('slow effect halves jump timer step and truncates movement', () => {
  const { h } = arena()
  h.slow = 73
  for (let i = 0; i < 72; i++) h.tick(1, i === 0)
  expect([h.x, h.y, h.ascent]).toEqual([240, 219, 0])
  h.tick(0, false)
  expect(h.y).toBe(221)
})
test('wall probe checks the next column, ceiling check runs after movement', () => {
  for (const head of [true, false]) {
    const { h, put } = arena(head)
    put(12, 23)
    h.tick(1, false)
    expect(h.x).toBe(168)
    put(10, 20)
    h.tick(0, true)
    expect([h.y, h.ascent]).toEqual([391, head ? 0 : 280])
  }
})
test('diagonal stairs follow horizontal input and prevent jumping', () => {
  const { h, put } = arena()
  for (let i = 0; i < 7; i++) put(10 + i, 24 - i, 'H')
  h.tick(0, false, -1)
  expect(h.ladder).toBe(true)
  expect(h.y).toBe(384)
  h.tick(1, true, 1)
  expect([h.x, h.y, h.ascent]).toEqual([170, 382, 0])
  h.tick(0, false, 1)
  expect([h.x, h.y]).toEqual([168, 384])
})

let world: World
test.beforeAll(async ({ request }) => {
  world = await (
    await request.get((process.env.GAME_URL || 'http://127.0.0.1:8082/') + 'game/world.json')
  ).json()
})
function makeMonster(type: string, wall = (x: number, y: number) => false) {
  const data = { type_name: type, x: 180, y: 100, dir: 1, hp: 500, boss: false }
  const sprite = {
    x: 180,
    y: 100,
    width: world.clips[type].width,
    height: world.clips[type].height,
    setFrame() {},
  }
  const shots = { now: 0, fire: () => true }
  const sounds: string[] = []
  const unit = new Monster(
    data,
    sprite as never,
    world,
    shots as never,
    wall,
    true,
    Infinity,
    () => '.',
    (s) => sounds.push(s),
  )
  const tick = (x = 180) => {
    shots.now += 16
    unit.tick({ x, y: 350, width: 64, height: 64 }, false, false)
  }
  return { unit, tick, sprite, sounds }
}
test('spider waits behind cover, dives at four pixels per tick and returns', () => {
  let blocked = true
  const { tick, sprite, sounds } = makeMonster('Spider', (_, y) => y >= 121 || (blocked && y >= 108))
  tick()
  expect(sprite.y).toBe(100)
  blocked = false
  tick()
  expect(sprite.y).toBe(100)
  const open = makeMonster('Spider', (_, y) => y >= 351)
  open.tick(790)
  expect(open.sprite.y).toBe(100)
  open.tick()
  expect(open.sprite.y).toBe(104)
  expect(open.sounds).toEqual(['spider'])
  for (let i = 0; i < 127; i++) open.tick(790)
  expect(open.sprite.y).toBe(100)
  expect(sounds).toEqual([])
})
test('Lepr crosses its spawn point twice in a 160-tick cycle', () => {
  const { tick, sprite } = makeMonster('Lepr', () => true)
  const sample = []
  for (let i = 1; i <= 160; i++) {
    tick(780)
    if (i % 20 === 0) sample.push(sprite.y)
  }
  expect(sample).toEqual([110, 120, 110, 100, 90, 80, 90, 100])
})
test('knight guard reduces a second hit tenfold, fly is immune', () => {
  const knight = makeMonster('-bb-_Knight').unit
  knight.damage(100)
  knight.damage(100)
  expect(knight.data.hp).toBe(390)
  const fly = makeMonster('Fly').unit
  fly.damage(100)
  expect(fly.data.hp).toBe(500)
})
