import { expect, test } from './fixtures'
import { Hero } from '../web/movement'
import { Lift } from '../web/world'

function sprite(height: number) {
  const image = {
    height,
    x: 0,
    y: 0,
    setPosition(x: number, y: number) {
      image.x = x
      image.y = y
      return image
    },
  }
  return image as unknown as ConstructorParameters<typeof Lift>[1] & { x: number; y: number }
}

test('lifts snap only when both axes are within two pixels of the waypoint', () => {
  const image = sprite(32)
  const lift = new Lift(
    [
      [0, 0],
      [100, 0],
    ],
    image,
  )
  lift.x = 98
  lift.y = 0
  lift.move(0)
  lift.move(0)
  expect([lift.x, lift.y]).toEqual([100, 0])
  expect(lift.target).toBe(0)
})

test('64 px lift art is drawn 32 px above its logical platform top', () => {
  const image = sprite(64)
  const lift = new Lift([[128, 256]], image)
  lift.project(0)
  expect([image.x, image.y]).toEqual([128, 256 - 32])
  expect([lift.platform.x, lift.platform.y]).toEqual([128, 256])
  expect(lift.platform.height).toBe(64)
})

test('lifts keep at most 32 waypoints', () => {
  const image = sprite(32)
  const route = Array.from({ length: 40 }, (_, i) => [i * 10, 0] as [number, number])
  const lift = new Lift(route, image)
  expect(lift.route).toHaveLength(32)
  expect(lift.route[31]).toEqual([310, 0])
})

test('hero boards lifts through width overlap and snaps inside the lift top', () => {
  const grid = Array.from({ length: 35 }, () => '.'.repeat(50))
  const platform = { x: 64, y: 200, width: 128, height: 64 }
  const make = (x: number) => {
    const hero = new Hero({ rooms: { 0: { grid } }, start: 0, player: [x, 190], head: false })
    hero.platforms = [platform]
    for (let i = 0; i < 10; i++) hero.tick(0, false)
    return hero
  }
  const inside = make(138)
  expect(inside.riding).toBe(platform)
  expect(inside.y).toBe(201)
  const outside = make(139)
  expect(outside.riding).toBeUndefined()
  expect(outside.y).toBeGreaterThan(201)
  inside.tick(0, true)
  expect(inside.riding).toBeUndefined()
  expect(inside.ascent).toBeGreaterThan(0)
})
