import { test, expect } from '@playwright/test'
import { Inventory } from '../web/shop'
import { touches, Projectiles } from '../web/weapons'
import { knightJump } from '../web/monsters'
import type { World, Episode } from '../web/world'

const url = process.env.GAME_URL || 'http://127.0.0.1:8082/'
let world: World
test.beforeAll(async ({ request }) => {
  world = await (await request.get(url + 'game/world.json')).json()
})

test('Deluxe shop and independent belts', () => {
  const inv = new Inventory(1, world.goods)
  expect(world.goods).toHaveLength(21)
  const find = (name: string) => world.goods.find((g) => g.name === name)!
  inv.score = 20000
  inv.stock = [find('WeaponCrescent'), find('WeaponCrescent'), find('Ring4'), find('ItemMap')]
  for (let i = 0; i < 4; i++) expect(inv.buy(i)).toBe(true)
  expect(inv.score).toBe(11200)
  expect(inv.buy(0)).toBe(false)
  inv.change(1)
  expect(inv.weapon).toMatchObject({ name: 'bt_crescent', remaining: 100 })
  expect(inv.maxHp).toBe(200)
  inv.change(1)
  expect(inv.weapon.name).toBe('bt_charge')
  inv.dwarf = 2
  expect(inv.weapon.name).toBe('bt_axe')
  expect(inv.maxHp).toBe(100)
  inv.stockShelves()
  expect(new Set(inv.stock).size).toBe(6)
  expect(inv.stock.every((p) => p?.hero !== 1 && p?.name !== 'ItemMap')).toBe(true)
  inv.dwarf = 1
  expect(inv.maxHp).toBe(200)
  expect(inv.belt.slots[2]?.remaining).toBe(36000)
})

test('corner collisions and knight jump thresholds', () => {
  expect(touches({ x: 0, y: 0, width: 96, height: 4 }, { x: 0, y: 45, width: 8, height: 90 })).toBe(false)
  expect([55, 120, 210, 310, 450].map(knightJump)).toEqual([53, 102, 152, 201, 251])
})

test('axe hits once per tick for two ticks, crescent creates eight shots', () => {
  const scene = {
    sound: { play() {} },
    add: {
      sprite() {
        return {
          setVisible() {
            return this
          },
        }
      },
    },
  }
  const engine = new Projectiles(
    scene as never,
    world,
    () => false,
    () => {},
    () => {},
  )
  engine.group = { add() {} } as never
  const owner = { body: { x: 120, y: 300, width: 96, height: 96 }, type: 'Dwarf2', dir: 1, hostile: false }
  let total = 0
  engine.targets = [
    { x: 140, y: 300, width: 64, height: 64, hostile: true, damage: (amount) => (total += amount) },
  ]
  engine.fire(owner, { ready: 0 }, 'bt_axe')
  for (let i = 1; i <= 3; i++) {
    engine.now = i * 16
    engine.tick()
    expect(total).toBe(Math.min(i, 2) * 50)
  }
  engine.fire(owner, { ready: 0 }, 'bt_crescent')
  expect(engine.shots).toHaveLength(8)
})

test('shop portal pauses the episode music, changes hero and resumes playback', async ({ page }, info) => {
  test.setTimeout(45000)
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(() => {
    document.addEventListener(
      'playing',
      (event) => {
        const a = event.target as HTMLAudioElement
        document.body.dataset.track = a.currentSrc
      },
      true,
    )
    const native = window.Audio
    window.Audio = class extends native {
      constructor(url?: string) {
        super(url)
        this.addEventListener('playing', () => (document.body.dataset.track = this.currentSrc))
      }
    }
  })
  await page.route('**/game/episode0.json', async (route) => {
    const response = await route.fetch()
    const ep: Episode = await response.json()
    const portal = ep.portals.find((p) => p.kind === 2)!
    ep.start = portal.room
    ep.player = [portal.x + 32, portal.y + 62]
    await route.fulfill({ response, json: ep })
  })
  await page.goto(url)
  await expect(page.locator('canvas')).toHaveAttribute('data-room', '805')
  await page.keyboard.press('ArrowLeft')
  await expect(page.locator('body')).toHaveAttribute('data-track', /heaven.ogg/)
  await page.keyboard.down('ArrowDown')
  await expect(page.locator('body')).toHaveAttribute('data-track', /shop.ogg/, { timeout: 26000 })
  await page.keyboard.up('ArrowDown')
  await page.waitForTimeout(2100)
  await page.keyboard.press('Enter')
  await page.waitForTimeout(1500)
  await page.screenshot({ path: info.outputPath('shop.png') })
  await page.keyboard.press('Escape')
  await expect(page.locator('body')).toHaveAttribute('data-track', /heaven.ogg/)
  expect(errors).toEqual([])
})

test('all final rooms contain bosses with positive HP and valid loadouts', async ({ request }) => {
  const roster = new Set<string>()
  for (let i = 0; i < 26; i++) {
    const ep: Episode = await (await request.get(url + 'game/episode' + i + '.json')).json()
    const rooms = Object.values(ep.rooms).filter((r) => r.clear === 1)
    expect(rooms.length).toBe(1)
    const bosses = rooms[0].enemies.filter((d) => d.boss)
    expect(bosses.length).toBeGreaterThan(0)
    if (i === 0) expect(bosses.map((b) => b.hp)).toEqual([1000, 1000, 1000, 1000])
    for (const boss of bosses) {
      expect(boss.hp).toBeGreaterThan(0)
      if (boss.type_name.startsWith('-bb-')) roster.add(boss.type_name)
      for (const slot of world.defaults[boss.type_name.toLowerCase()].slots)
        expect(world.arsenal[slot.weapon]).toBeDefined()
    }
  }
  expect(roster.size).toBe(6)
})

test('each special boss runs in its original final room', async ({ page }, info) => {
  test.setTimeout(90000)
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.route('**/game/episode*.json', async (route) => {
    const response = await route.fetch()
    const ep: Episode = await response.json()
    const [id, room] = Object.entries(ep.rooms).find(([, r]) => r.clear === 1)!
    const boss = room.enemies.find((u) => u.type_name.startsWith('-bb-'))!
    ep.start = Number(id)
    ep.player = [Math.max(40, boss.x - 164), boss.y - 1]
    await route.fulfill({ response, json: ep })
  })
  for (const episode of [2, 4, 6, 10, 23, 24]) {
    await page.goto(url + '?episode=' + episode)
    await page.waitForSelector('canvas[data-room]')
    await page.keyboard.down('Control')
    await page.waitForTimeout(2100)
    await page.keyboard.up('Control')
    await page.screenshot({ path: info.outputPath('boss' + episode + '.png') })
    expect(errors).toEqual([])
  }
})

test('all weapon definitions execute their movement and expiry', () => {
  const sprite = () => ({
    setVisible() {
      return this
    },
    setPosition() {
      return this
    },
    play() {
      return this
    },
    destroy() {},
  })
  const scene = { sound: { play() {} }, add: { sprite } }
  const engine = new Projectiles(
    scene as never,
    world,
    (_x, y) => y >= 400,
    () => {},
    () => {},
  )
  engine.group = { add() {} } as never
  const owner = { body: { x: 120, y: 390, width: 96, height: 96 }, type: 'Dwarf2', dir: 1, hostile: false }
  expect(Object.keys(world.arsenal)).toHaveLength(39)
  for (const name of Object.keys(world.arsenal)) {
    engine.shots = []
    engine.targets = [{ x: 500, y: 390, width: 64, height: 64, hostile: true, damage: () => {} }]
    expect(engine.fire(owner, { ready: 0 }, name)).toBe(true)
    for (let i = 0; i < 350; i++) {
      engine.now += 16
      engine.tick()
      if (engine.shots.length > 100 || engine.shots.some((s) => !Number.isFinite(s.x + s.y)))
        throw Error(name)
    }
  }
})

test('faith blocks materialize and five hits remove a breakable block', async () => {
  const { hitBlock, reveal } = await import('../web/blocks')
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
  for (let i = 0; i < 4; i++) expect(hitBlock(room, impact)).toBe('hit')
  expect(hitBlock(room, impact)).toBe('broken')
  expect(room.grid[4][4]).toBe('.')
  expect(hitBlock(room, impact)).toBeUndefined()
})

test('all twenty tracker renders decode in Chromium with stereo signal', async ({ page }) => {
  test.setTimeout(120000)
  await page.goto(url)
  const names = [
    'bonus',
    'bonus2',
    'bonus3',
    'castle',
    'castle2',
    'cosmic',
    'dark1',
    'dark2',
    'dark3',
    'forest',
    'forest2',
    'heaven',
    'invsbl',
    'magic_way',
    'mines',
    'mines2',
    'shop',
    'stars',
    'winter1',
    'winter2',
  ]
  for (const name of names) {
    const signal = await page.evaluate(async (track) => {
      const response = await fetch('game/music/' + track + '.ogg')
      const audio = new OfflineAudioContext(2, 1, 44100)
      const pcm = await audio.decodeAudioData(await response.arrayBuffer())
      return [
        pcm.numberOfChannels,
        pcm.duration > 1,
        pcm.getChannelData(0).some((sample) => Math.abs(sample) > 0.001),
      ]
    }, name)
    expect(signal, name).toEqual([2, true, true])
  }
})
