import { holdKey, releaseKey, test, expect } from './fixtures'
import { Inventory } from '../web/shop'
import { Projectiles } from '../web/weapons'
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

test('saved max HP applies until the next inventory tick restores the ring formula', () => {
  const inv = new Inventory(1, world.goods)
  inv.maxHp = 150
  expect(inv.maxHp).toBe(150)
  inv.tick(1)
  expect(inv.maxHp).toBe(100)
  inv.belt.slots[0] = { name: 'Ring4', item: true, remaining: 1000, ready: 0, level: 1 }
  inv.tick(1)
  expect(inv.maxHp).toBe(200)
  inv.maxHp = 250
  expect(inv.maxHp).toBe(250)
  inv.tick(1)
  expect(inv.maxHp).toBe(200)
})

test('switching heroes during one shop visit keeps each shelf fixed', () => {
  const inv = new Inventory(1, world.goods)
  inv.score = 20000
  inv.enterShop()
  const first = inv.stock
  expect(new Set(first).size).toBe(6)
  expect(first.every((p) => p?.hero !== 2)).toBe(true)
  expect(inv.buy(0)).toBe(true)
  expect(first[0]).toBeUndefined()

  inv.swapDwarf()
  expect(inv.dwarf).toBe(2)
  const second = inv.stock
  expect(second).not.toBe(first)
  expect(new Set(second).size).toBe(6)
  expect(second.every((p) => p?.hero !== 1)).toBe(true)

  inv.swapDwarf()
  expect(inv.dwarf).toBe(1)
  expect(inv.stock).toBe(first)
  expect(inv.stock[0]).toBeUndefined()

  inv.swapDwarf()
  expect(inv.dwarf).toBe(2)
  expect(inv.stock).toBe(second)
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

test('shop portal fades out the shop theme and restarts the episode playlist', async ({
  page,
}, info) => {
  test.setTimeout(60000)
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(() => {
    const played: { src: string; currentTime: number }[] = []
    ;(window as unknown as { __played: typeof played }).__played = played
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
        this.addEventListener('playing', () => {
          document.body.dataset.track = this.currentSrc
          played.push({ src: this.currentSrc, currentTime: this.currentTime })
        })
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
  await page.goto(url + '?episode=1')
  await expect(page.locator('canvas')).toHaveAttribute('data-room', '805')
  await page.keyboard.press('ArrowLeft')
  await expect(page.locator('body')).toHaveAttribute('data-track', /heaven.ogg/)
  await holdKey(page, 'ArrowDown')
  await expect(page.locator('body')).toHaveAttribute('data-track', /shop.ogg/, { timeout: 40000 })
  await releaseKey(page, 'ArrowDown')
  await page.waitForTimeout(2100)
  await page.screenshot({ path: info.outputPath('shop.png') })
  await page.keyboard.press('Escape')
  await page.waitForTimeout(150)
  await expect(page.locator('body')).toHaveAttribute('data-track', /shop.ogg/)
  await expect(page.locator('body')).toHaveAttribute('data-track', /heaven.ogg/, { timeout: 10000 })
  const heaven = await page.evaluate(
    () =>
      (window as unknown as { __played: { src: string; currentTime: number }[] }).__played.filter(
        (entry) => /heaven\.ogg/.test(entry.src),
      ),
  )
  expect(heaven.length).toBeGreaterThanOrEqual(2)
  expect(heaven.at(-1)!.currentTime).toBeLessThan(0.5)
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

test('all twenty tracker renders decode in Chromium with stereo signal', async ({ page }) => {
  test.setTimeout(120000)
  await page.goto(url + '?episode=1')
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
