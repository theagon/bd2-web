import { test, expect } from '@playwright/test'
import { Monster } from '../web/monsters'
import type { World } from '../web/world'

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
