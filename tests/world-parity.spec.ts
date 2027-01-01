import { expect, test } from './fixtures'
import { Hero } from '../web/movement'
import { Lift } from '../web/world'
import { Effects } from '../web/effects'
import { playerLightColor } from '../web/lightgrid'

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
    for (let i = 0; i < 5; i++) hero.tick(0, false)
    return hero
  }
  const inside = make(138)
  expect(inside.riding).toBe(platform)
  expect(inside.y).toBe(200)
  const outside = make(139)
  expect(outside.riding).toBeUndefined()
  expect(outside.y).toBeGreaterThan(200)
  inside.tick(0, true)
  expect(inside.riding).toBeUndefined()
  expect(inside.ascent).toBeGreaterThan(0)
})

test('hero follows a moving diagonal lift without detaching or drifting', () => {
  const grid = Array.from({ length: 35 }, () => '.'.repeat(50))
  const lift = new Lift(
    [
      [200, 100],
      [0, 300],
    ],
    sprite(32),
  )
  lift.project(0)
  const hero = new Hero({ rooms: { 0: { grid } }, start: 0, player: [200, 92], head: false })
  const advance = () => {
    const { x, y } = lift.platform
    lift.move(hero.room)
    if (hero.riding === lift.platform) {
      hero.x += lift.platform.x - x
      hero.y += lift.platform.y - y
    }
    hero.platforms = [lift.platform]
    hero.tick(0, false)
  }
  for (let i = 0; i < 20 && !hero.riding; i++) advance()
  expect(hero.riding).toBe(lift.platform)
  expect(hero.y).toBe(lift.platform.y)
  const offsetX = hero.x - lift.platform.x
  for (let i = 0; i < 80; i++) {
    advance()
    expect(hero.riding).toBe(lift.platform)
    expect(hero.y).toBe(lift.platform.y)
    expect(hero.x - lift.platform.x).toBe(offsetX)
    expect(hero.falling).toBe(false)
    expect(['stay1', 'bonus1', 'bonus2']).toContain(hero.action)
  }
})

test('exported water map restores water under special overlay cells', () => {
  const grid = Array.from({ length: 35 }, () => '.'.repeat(50))
  grid[18] = '~~~LL~~' + '.'.repeat(43)
  const room = { grid, hazards: { [18 * 50 + 3]: 5, [18 * 50 + 4]: 5 } }
  const waterMap = {
    [18 * 50 + 0]: 1,
    [18 * 50 + 1]: 1,
    [18 * 50 + 2]: 1,
    [18 * 50 + 3]: 1,
    [18 * 50 + 4]: 1,
    [18 * 50 + 5]: 1,
    [18 * 50 + 6]: 1,
  }
  const hero = new Hero({ rooms: { 0: { grid, water: waterMap } }, start: 0, player: [56, 296], head: false })
  expect(hero.waterAt()).toBe(true)
  expect(hero.waterAt(32, 296)).toBe(true)
  grid[34] = '.'.repeat(49) + 'L'
  const map = { ...waterMap, [34 * 50 + 49]: 1 }
  expect(playerLightColor({ grid, water: map })).toBe(0x0000c8)
  const effects = new Effects(
    {
      add: { image: () => ({ setOrigin() { return this }, setVisible() { return this }, setFrame() { return this }, destroy() {} }) },
      textures: { exists: () => false },
    } as never,
    { add() {} } as never,
  )
  effects.setRoom({ grid, hazards: room.hazards, water: map })
  expect(effects.waterCells).toContainEqual({ index: 18 * 50 + 3, water: 1 })
  expect(effects.waterCells).toContainEqual({ index: 18 * 50 + 4, water: 1 })
})
