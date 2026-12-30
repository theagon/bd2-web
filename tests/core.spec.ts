import { test, expect } from './fixtures'
import { Hero, Level, solid } from '../web/movement'
import type { Episode } from '../web/world'
import { knightJump } from '../web/monsters'
import { Inventory } from '../web/shop'
import { touches } from '../web/weapons'
import { episodeTitle } from '../web/titles'
import { keyOutBlack } from '../web/colorkey'
import { CheatInput } from '../web/cheats'

// Fixed-tick checks against Creature.cpp, ct_hero.cpp and ct_spider.cpp (1.40).
function arena(head = false) {
  const grid = Array.from({ length: 34 }, (_, i) => (i === 25 ? '#' : '.').repeat(50))
  const put = (x: number, y: number, tile = '#') => {
    grid[y] = grid[y].slice(0, x) + tile + grid[y].slice(x + 1)
  }
  const h = new Hero({ player: [168, 399], start: 0, rooms: { 0: { grid } }, head })
  return { h, put }
}

test('cheat input matches archived codes and resets on unrelated typing', () => {
  const cases = [
    ['giveallkeys', 'keys'],
    ['givemoney', 'money'],
    ['givemap', 'map'],
    ['givecompas', 'compass'],
    ['theend', 'end'],
    ['GIVEALLKEYS', 'keys'],
  ] as const
  for (const [code, expected] of cases) {
    const input = new CheatInput()
    let result = null
    for (const char of code) result = input.feed(char)
    expect(result).toBe(expected)
    expect(input.pending).toBe(false)
  }
  const input = new CheatInput()
  expect(input.feed('x')).toBeNull()
  expect(input.feed('g')).toBeNull()
  expect(input.pending).toBe(true)
  expect(input.feed('v')).toBeNull()
  expect(input.feed('!')).toBeNull()
  expect(input.pending).toBe(false)
  for (const char of 'theen') expect(input.feed(char)).toBeNull()
  expect(input.pending).toBe(true)
  expect(input.feed('d')).toBe('end')
})

test('episode labels use Deluxe localized titles and keep internal names', () => {
  expect(episodeTitle({ name: 'Forest2', title: undefined })).toBe('Moon walk')
  expect(episodeTitle({ name: 'Forest', title: 'Magic forest' })).toBe('Magic forest')
  expect(episodeTitle({ name: 'Dark1', title: 'Dark ruins' })).toBe('Dark ruins')
  expect(episodeTitle({ name: 'Winter', title: undefined })).toBe('Winter')
  expect(episodeTitle({ name: 'Custom', title: undefined })).toBe('Custom')
})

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
  expect(h.y).toBe(222)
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
test('one-tile terrain steps lift the dwarf instead of blocking or falling through', () => {
  const grid = Array.from({ length: 34 }, (_, row) => {
    if (row >= 25) return '#'.repeat(50)
    if (row === 24) return '#'.repeat(20) + '.'.repeat(30)
    return '.'.repeat(50)
  })
  const level: Level = { rooms: { 0: { grid } }, start: 0, player: [400, 399], head: false }
  const h = new Hero(level)
  for (let i = 0; i < 50; i++) h.tick(-1, false)
  expect([h.room, h.y]).toEqual([0, 383])
  expect(h.x).toBeLessThan(320)
  expect(h.x).toBeGreaterThan(240)
})
test('two-tile terrain walls block walking', () => {
  const grid = Array.from({ length: 34 }, (_, row) => {
    if (row >= 25) return '#'.repeat(50)
    if (row >= 23) return '#'.repeat(20) + '.'.repeat(30)
    return '.'.repeat(50)
  })
  const level: Level = { rooms: { 0: { grid } }, start: 0, player: [400, 399], head: false }
  const h = new Hero(level)
  for (let i = 0; i < 50; i++) h.tick(-1, false)
  expect([h.room, h.y]).toEqual([0, 399])
  expect(h.x).toBeGreaterThan(319)
  expect(h.x).toBeLessThan(400)
})
test('walls at a room edge block crossing into the neighbouring room', () => {
  const ground = () =>
    Array.from({ length: 34 }, (_, row) => (row >= 25 ? '#'.repeat(50) : '.'.repeat(50)))
  const left = ground()
  left[23] = '.'.repeat(49) + '#'
  left[24] = '.'.repeat(49) + '#'
  const level: Level = {
    rooms: { 0: { grid: left }, 1: { grid: ground() } },
    start: 1,
    player: [30, 399],
    head: false,
  }
  const h = new Hero(level)
  for (let i = 0; i < 80; i++) h.tick(-1, false)
  expect([h.room, h.y]).toEqual([1, 399])
  expect(h.x).toBeGreaterThan(0)
  expect(h.x).toBeLessThan(30)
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

test('diagonal stairs stay anchored when crossing a room boundary', () => {
  const grid = () => Array.from({ length: 34 }, () => Array(50).fill('.'))
  const upper = grid()
  const lower = grid()
  // Same diagonal as Mountain gorge: rows 29-33 of the upper room continue
  // through rows 0-16 of the room below because 544 px is 34 tiles.
  for (let row = 29; row <= 33; row++) {
    upper[row][59 - row] = '%'
    upper[row][60 - row] = '%'
  }
  for (let row = 0; row <= 15; row++) {
    lower[row][25 - row] = 'H'
    lower[row][26 - row] = 'H'
  }
  lower[16][9] = 'h'
  lower[16][10] = 'h'
  for (let col = 0; col <= 12; col++) lower[17][col] = '#'
  const level: Level = {
    rooms: {
      0: { grid: upper.map((row) => row.join('')) },
      80: { grid: lower.map((row) => row.join('')) },
    },
    start: 0,
    player: [488, 463],
    head: false,
  }

  const down = new Hero(level)
  for (let i = 0; i < 8; i++) down.tick(0, false)
  for (let i = 0; i < 60; i++) down.tick(0, false, 1)
  expect(down.room).toBe(80)
  expect(down.y).toBeLessThan(200)
  expect(down.ladder).toBe(true)

  const climb = new Hero(level)
  climb.room = 80
  climb.x = 160
  climb.y = 271
  for (let i = 0; i < 8; i++) climb.tick(0, false)
  for (let i = 0; i < 180; i++) climb.tick(0, false, -1)
  expect(climb.room).toBe(0)
  expect(climb.ladder).toBe(false)
  expect(climb.y).toBe(463)
  expect(climb.x).toBeGreaterThanOrEqual(480)
})

test('diagonal stairs cross solid room edges when head checks are on', async ({ request }) => {
  const url = process.env.GAME_URL || 'http://127.0.0.1:8082/'
  const episode: Episode = await (await request.get(url + 'game/episode13.json')).json()
  const rooms = Object.fromEntries(
    Object.entries(episode.rooms).map(([id, room]) => [Number(id), { grid: room.grid }]),
  )
  const level: Level = { rooms, start: 659, player: [144, 271], head: episode.head }
  const up = new Hero(level)
  for (let i = 0; i < 170; i++) up.tick(0, false, -1)
  expect([up.room, up.ladder, up.y]).toEqual([579, false, 479])

  const down = new Hero({ ...level, start: 579, player: [456, 479] })
  for (let i = 0; i < 100; i++) down.tick(0, false, 1)
  expect(down.room).toBe(659)
  expect(down.ladder).toBe(true)
  expect(down.y).toBeLessThan(200)
})

test('black color key clears purple gem backgrounds after RGB565 conversion', () => {
  const pixels = new Uint8ClampedArray([
    0, 0, 0, 255,
    7, 3, 7, 255,
    8, 0, 0, 255,
    0, 4, 0, 255,
    0, 0, 8, 255,
    115, 0, 115, 255,
  ])
  keyOutBlack(pixels)
  expect(Array.from(pixels)).toEqual([
    0, 0, 0, 0,
    7, 3, 7, 0,
    8, 0, 0, 255,
    0, 4, 0, 255,
    0, 0, 8, 255,
    115, 0, 115, 255,
  ])
})

test('corner collisions and knight jump thresholds', () => {
  expect(touches({ x: 0, y: 0, width: 96, height: 4 }, { x: 0, y: 45, width: 8, height: 90 })).toBe(false)
  expect([55, 120, 210, 310, 450].map(knightJump)).toEqual([53, 102, 152, 201, 251])
})

test('idle stay and bonus variants replace blocked walking animation', () => {
  const { h, put } = arena()
  h.tick(0, false)
  expect(h.action).toBe('stay1')
  const random = Math.random
  let calls = 0
  Math.random = () => (calls++ === 0 ? 0 : 0.999)
  try {
    h.tick(0, false)
  } finally {
    Math.random = random
  }
  expect(h.action).toBe('bonus2')
  const blocked = arena()
  blocked.put(12, 23)
  blocked.h.tick(1, false)
  expect(blocked.h.x).toBe(168)
  expect(blocked.h.action).toBe('stay1')
})

test('leaving the map enters an empty room and wraps instead of resetting', () => {
  const floor = Array.from({ length: 35 }, (_, row) => (row >= 25 ? '#'.repeat(50) : '.'.repeat(50)))
  const level: Level = {
    rooms: { 0: { grid: floor } },
    start: 0,
    player: [795, 399],
    head: false,
  }
  const h = new Hero(level)
  for (let i = 0; i < 4; i++) h.tick(1, false)
  expect(h.room).toBe(1)
  expect(h.x).toBeLessThan(50)
  expect(h.x).toBeGreaterThanOrEqual(0)
  expect(level.rooms[1].grid).toHaveLength(35)

  const empty: Level = {
    rooms: { 0: { grid: Array.from({ length: 35 }, () => '.'.repeat(50)) } },
    start: 0,
    player: [400, 500],
    head: false,
  }
  const falling = new Hero(empty)
  for (let i = 0; i < 12; i++) falling.tick(0, false)
  expect(falling.room).toBe(80)
  expect(empty.rooms[80].grid).toHaveLength(35)
  expect(falling.y).toBeLessThan(544)
})

test('faith blocks materialize and five hits remove a breakable block', async () => {
  const { hitBlock, hitBlockResult, reveal } = await import('../web/blocks')
  const room = {
    grid: Array(35).fill('.'.repeat(50)),
    layers: [
      ['tile', 64, 64, false, 'break', 32, 32, 5],
      ['tile', 128, 128, false, 'faith', 32, 32, 5],
    ],
  } as unknown as import('../web/world').Room
  room.grid[4] = '....BB' + '.'.repeat(44)
  const feet = { x: 140, y: 129 }
  expect(reveal(room, feet)).toBeTruthy()
  expect(room.grid[8][8]).toBe('#')
  expect(feet.y).toBe(127)
  const impact = { x: 48, y: 70, width: 8, height: 8 }
  for (let i = 0; i < 4; i++)
    expect(hitBlockResult(room, impact)).toEqual({ result: 'hit', x: 64, y: 64, width: 32, height: 32 })
  expect(hitBlock(room, impact)).toBe('broken')
  expect(hitBlockResult(room, impact)).toBeUndefined()
  expect(room.grid[4][4]).toBe('.')
  expect(hitBlock(room, impact)).toBeUndefined()
})

test('secret blocks lift the hero out of their full width and skip large falling pulls', async () => {
  const { reveal } = await import('../web/blocks')
  const room = {
    grid: Array(35).fill('.'.repeat(50)),
    layers: [['tile', 128, 128, false, 'faith', 32, 32, 5]],
  } as unknown as import('../web/world').Room
  const straddling = { x: 140, y: 129 }
  expect(reveal(room, straddling)).toBeTruthy()
  expect(straddling.y).toBe(127)
  const fallingRoom = {
    grid: Array(35).fill('.'.repeat(50)),
    layers: [['tile', 128, 128, false, 'faith', 32, 32, 5]],
  } as unknown as import('../web/world').Room
  const falling = { x: 140, y: 143 }
  expect(reveal(fallingRoom, falling, { falling: true })).toBeTruthy()
  expect(falling.y).toBe(143)
})

test('breakable block cell updates follow integer cell counts', async () => {
  const { hitBlockResult } = await import('../web/blocks')
  const room = {
    grid: Array(35).fill('B'.repeat(50)),
    layers: [['tile', 70, 64, false, 'break', 31, 32, 1]],
  } as unknown as import('../web/world').Room
  expect(hitBlockResult(room, { x: 70, y: 64, width: 8, height: 8 })?.result).toBe('broken')
  expect(room.grid[4].slice(0, 7)).toBe('BBBB.BB')
  expect(room.grid[5].slice(0, 7)).toBe('BBBB.BB')
  expect(room.grid[6].slice(0, 7)).toBe('BBBBBBB')
})

test('a failed purchase leaves stock and score intact, and weapons stay with their owner', () => {
  const inv = new Inventory(1, [])
  const item = { name: 'Test', title: 'Test', price: 10, hero: 1, weapon: 'shot', quantity: 3, time: 0 }
  inv.stock = [item]
  inv.score = 9
  expect(inv.buy(0)).toBe(false)
  expect(inv.score).toBe(9)
  expect(inv.stock[0]).toBe(item)
  inv.score = 10
  expect(inv.buy(0)).toBe(true)
  expect(inv.score).toBe(0)
  expect(inv.stock[0]).toBeUndefined()
  inv.change(1)
  expect(inv.weapon).toMatchObject({ name: 'shot', remaining: 3 })
  inv.dwarf = 2
  inv.change(1)
  expect(inv.weapon.name).toBe('bt_axe')
  inv.dwarf = 1
  expect(inv.weapon.name).toBe('shot')
})

test('a solid top row in the room below stops a fall at the boundary', () => {
  const upper = Array.from({ length: 35 }, () => '.'.repeat(50))
  const lower = Array.from({ length: 35 }, () => '.'.repeat(50))
  lower[0] = '#'.repeat(50)
  const level: Level = {
    rooms: { 0: { grid: upper }, 80: { grid: lower } },
    start: 0,
    player: [400, 400],
    head: false,
  }
  const h = new Hero(level)
  h.y = 400
  for (let i = 0; i < 80; i++) h.tick(0, false)
  expect([h.room, h.y]).toEqual([0, 543])
  expect(solid(lower[0][25])).toBe(true)
})

test('a solid top row in the room below supports walking at the bottom edge and opens into a gap', () => {
  const upper = Array.from({ length: 35 }, () => '.'.repeat(50))
  const lower = Array.from({ length: 35 }, () => '.'.repeat(50))
  lower[0] = '#'.repeat(25) + '.'.repeat(25)
  lower[20] = '#'.repeat(50)
  const level: Level = {
    rooms: { 0: { grid: upper }, 80: { grid: lower } },
    start: 0,
    player: [200, 543],
    head: false,
  }
  const h = new Hero(level)
  h.y = 543
  for (let i = 0; i < 160; i++) h.tick(1, false)
  expect([h.room, h.y]).toEqual([80, 319])
})

test('jumping into a solid body in the room above stops at the top edge', () => {
  const above = Array.from({ length: 35 }, () => '.'.repeat(50))
  for (let row = 20; row <= 33; row++) above[row] = '#'.repeat(50)
  const below = Array.from({ length: 35 }, () => '.'.repeat(50))
  below[4] = '#'.repeat(50)
  const level: Level = {
    rooms: { 0: { grid: above }, 80: { grid: below } },
    start: 80,
    player: [400, 63],
    head: true,
  }
  const h = new Hero(level)
  for (let i = 0; i < 60; i++) {
    h.tick(0, i === 0, 0)
    expect(h.room).toBe(80)
    expect(solid(level.rooms[h.room].grid[Math.floor(h.y / 16)]?.[Math.floor(h.x / 16)])).toBe(false)
  }
  expect(h.y).toBe(63)
})
