import { expect, openMenu, test, waitForInput, type Page } from './fixtures'
import { Combat } from '../web/combat'
import type { Episode } from '../web/world'
import {
  Progress,
  SAVE_PREFIX,
  episodeUnlocked,
  itemId,
  readSave,
  slotLabel,
  writeSave,
} from '../web/saves'

const url = process.env.GAME_URL || 'http://127.0.0.1:8082/'

class MemoryStorage implements Storage {
  private values = new Map<string, string>()
  get length() {
    return this.values.size
  }
  clear() {
    this.values.clear()
  }
  getItem(key: string) {
    return this.values.get(key) ?? null
  }
  key(index: number) {
    return [...this.values.keys()][index] ?? null
  }
  removeItem(key: string) {
    this.values.delete(key)
  }
  setItem(key: string, value: string) {
    this.values.set(key, String(value))
  }
}

test('saves tolerate bad storage, normalize slots and track completed episodes', () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const storage = new MemoryStorage()
  Object.defineProperty(globalThis, 'localStorage', {
    value: storage,
    configurable: true,
    writable: true,
  })
  try {
    const episodes = [{ name: 'Forest2' }]
    storage.setItem(`${SAVE_PREFIX}1`, '{broken')
    expect(readSave(1)).toBeNull()
    expect(slotLabel(1, episodes)).toBe('')

    const save = {
      episode: 0,
      episodePath: 'Forest2',
      hero: 1 as const,
      levelX: 5,
      levelY: 12,
      heroX: 480.9,
      heroY: 399.2,
      score: 250,
      lives: 2,
      hp: 77.8,
      defhp: 100,
      keys: 1,
      compass: true,
      pendant: false,
      map: true,
      moneyBet: 3,
      moneyWon: 4,
      items: 5,
      secretItems: 6,
      belt: [{ name: 'bt_charge', level: 1, ammo: 321, item: false }],
      visited: ['5_12'],
      keysLeft: ['5_12_10_20'],
      taken: ['5_12_30_40'],
    }
    writeSave(1, save)
    expect(readSave(1)).toEqual({
      ...save,
      heroX: 480,
      heroY: 399,
      hp: 77,
      belt: [
        ...save.belt,
        ...Array.from({ length: 5 }, () => ({ name: '', level: 0, ammo: 0, item: false })),
      ],
    })
    expect(slotLabel(1, episodes)).toBe('Moon walk')
    expect(slotLabel(2, episodes)).toBe('')

    storage.setItem(
      `${SAVE_PREFIX}2`,
      JSON.stringify({ ...save, episode: 26 }),
    )
    expect(readSave(2)).toBeNull()
    storage.setItem(
      `${SAVE_PREFIX}3`,
      JSON.stringify({ ...save, hero: 3 }),
    )
    expect(readSave(3)).toBeNull()
    expect(itemId(965, { x: 480.9, y: 389.2 })).toBe('5_12_480_389')

    storage.setItem('bd2.completed', JSON.stringify(['Forest2']))
    const progress = new Progress()
    expect(progress.hasAny).toBe(true)
    expect(progress.isCompleted('forest2')).toBe(true)
    expect(progress.isCompleted('Forest')).toBe(false)
    progress.complete('Mines2')
    expect(JSON.parse(storage.getItem('bd2.completed')!)).toEqual(['forest2', 'mines2'])

    storage.setItem('bd2.completed', 'not-json')
    const empty = new Progress()
    expect(empty.hasAny).toBe(false)
    expect(episodeUnlocked([{ name: 'Forest2' }], empty, 0)).toBe(true)
  } finally {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous)
    else delete (globalThis as { localStorage?: Storage }).localStorage
  }
})

test('episode progression never soft-locks and always unlocks the next episode', () => {
  const episodes = Array.from({ length: 26 }, (_, index) => ({ name: `Episode${index + 1}` }))
  const completed = new Set<string>()
  const progress = { isCompleted: (name: string) => completed.has(name.toLowerCase()) }

  // A fresh save can start episode 1; every later episode stays locked until its predecessor is done.
  expect(episodeUnlocked(episodes, progress, 0)).toBe(true)
  for (let choice = 1; choice < episodes.length; choice++) {
    expect(episodeUnlocked(episodes, progress, choice)).toBe(false)
  }

  // Completing each episode makes the next one available, through the final episode.
  for (let choice = 0; choice < episodes.length; choice++) {
    expect(episodeUnlocked(episodes, progress, choice)).toBe(true)
    completed.add(episodes[choice].name.toLowerCase())
    if (choice + 1 < episodes.length) {
      expect(episodeUnlocked(episodes, progress, choice + 1)).toBe(true)
    }
  }
  for (let choice = 0; choice < episodes.length; choice++) {
    expect(episodeUnlocked(episodes, progress, choice)).toBe(true)
  }
  expect(episodeUnlocked(episodes, progress, -1)).toBe(false)
  expect(episodeUnlocked(episodes, progress, episodes.length)).toBe(false)
})

async function saveSlot(page: Page, slot: number) {
  await page.keyboard.press('Escape')
  await expect(page.locator('#pad')).toHaveClass(/selecting/)
  await page.keyboard.press('s')
  await waitForInput(page)
  for (let i = 1; i < slot; i++) await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
}

async function loadSlot(page: Page, slot: number) {
  await page.keyboard.press('Escape')
  await expect(page.locator('#pad')).toHaveClass(/selecting/)
  await page.keyboard.press('l')
  await waitForInput(page)
  for (let i = 1; i < slot; i++) await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
}

async function readSlot(page: Page, slot: number) {
  return page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)!),
    `${SAVE_PREFIX}${slot}`,
  )
}

async function routeForest2(page: Page, configure: (episode: Episode) => void) {
  await page.route('**/game/episode0.json', async (route) => {
    const response = await route.fetch()
    const episode: Episode = await response.json()
    configure(episode)
    await route.fulfill({ response, json: episode })
  })
}

test('a failed write keeps the slot dialog open for retry', async ({ page }) => {
  await page.goto(url + '?episode=1')
  const game = page.locator('canvas')
  await expect(game).toHaveAttribute('data-room', '965')
  await page.evaluate(() => {
    const original = Storage.prototype.setItem
    Storage.prototype.setItem = function (key, value) {
      if (key === 'bd2.save.2') {
        Storage.prototype.setItem = original
        throw new DOMException('Full', 'QuotaExceededError')
      }
      original.call(this, key, value)
    }
  })
  await saveSlot(page, 2)
  await expect(game).toHaveAttribute('data-storage-error', /Save failed/)
  expect(await readSlot(page, 2)).toBeNull()
  await page.keyboard.press('Enter')
  await expect(page.locator('#pad')).not.toHaveClass(/selecting/)
  expect((await readSlot(page, 2)).episodePath).toBe('Forest2')
})

test('loading a separate save cannot consume pending equipment', async ({ page }) => {
  await page.goto(url + '?episode=2&hero=1')
  const game = page.locator('canvas')
  await expect(game).toHaveAttribute('data-episode', 'Forest')
  await saveSlot(page, 1)
  const carry = JSON.stringify({ from: 0, to: 1, hero: 1, belt: [], owned: ['ItemCompass'] })
  await page.evaluate(value => localStorage.setItem('bd2.carryover', value), carry)
  await page.goto(url)
  await openMenu(page)
  await page.keyboard.press('l')
  await waitForInput(page)
  await page.keyboard.press('Enter')
  await expect(game).toHaveAttribute('data-episode', 'Forest')
  await expect(page.locator('#loading')).toBeHidden()
  expect(await page.evaluate(() => localStorage.getItem('bd2.carryover'))).toBe(carry)
  await saveSlot(page, 2)
  expect((await readSlot(page, 2)).compass).toBe(false)
})

test('opening menu protects saves and allows pausing after loading the initial hero', async ({page}) => {
  const pad = page.locator('#pad')
  const canvas = page.locator('canvas')
  await page.goto(url + '?episode=1')
  await expect(canvas).toHaveAttribute('data-room', '965')
  await saveSlot(page, 1)
  const saved = await readSlot(page, 1)
  expect(saved.episodePath).toBe('Forest2')
  await page.goto(url)
  await openMenu(page)
  await page.keyboard.press('l')
  await waitForInput(page)
  await page.keyboard.press('Escape')
  await expect(pad).toHaveClass(/selecting/)
  await page.keyboard.press('s')
  await waitForInput(page)
  await page.keyboard.press('l')
  await waitForInput(page)
  await page.keyboard.press('Enter')
  await expect(canvas).not.toHaveAttribute('data-menu', 'new')
  await expect(page.locator('#loading')).toBeHidden()
  await expect(pad).not.toHaveClass(/selecting/)
  await page.keyboard.press('Escape')
  await expect(pad).toHaveClass(/selecting/)
  expect(await readSlot(page, 1)).toEqual(saved)
})

test('game state round-trips through slots and loads across episode and hero', async ({ page }) => {
  test.setTimeout(45000)
  const errors: string[] = []
  const requested: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('request', (request) => requested.push(request.url()))
  await routeForest2(page, (episode) => {
    for (const other of Object.values(episode.rooms)) {
      other.items = other.items.filter((item) => item.name !== 'KeyMain')
    }
    const room = episode.rooms[episode.start]
    room.enemies = []
    room.hazards = {}
    room.messages = []
    room.clear = 0
    room.items = [
      { name: 'GoldCoin', x: 480, y: 390, score: 250 },
      { name: 'KeyMain', x: 480, y: 390, score: 0 },
    ]
    episode.keys = 1
    episode.portals = []
  })
  await page.goto(url + '?episode=1')
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-episode', 'Forest2')
  await expect(canvas).toHaveAttribute('data-room', '965')
  const score = () =>
    canvas.evaluate((element) => {
      const ctx = (element as HTMLCanvasElement).getContext('2d')!
      return Array.from(ctx.getImageData(612, 556, 40, 20).data).reduce((a, b) => a + b, 0)
    })
  const initial = await score()
  await page.keyboard.down('ArrowRight')
  try {
    await expect.poll(score, { timeout: 5000 }).not.toBe(initial)
  } finally {
    await page.keyboard.up('ArrowRight')
  }
  await page.waitForTimeout(120)

  await saveSlot(page, 1)
  await expect(page.locator('#pad')).not.toHaveClass(/selecting/)
  expect(requested.some((file) => file.includes('/game/message.png'))).toBe(true)
  expect(requested.some((file) => file.includes('/game/zepplin.ttf'))).toBe(true)
  expect(await page.evaluate(() => document.fonts.check('20px Zepplin'))).toBe(true)
  const saved = await readSlot(page, 1)
  expect(saved).toMatchObject({
    episode: 0,
    episodePath: 'Forest2',
    hero: 1,
    levelX: 5,
    levelY: 12,
    score: 250,
    lives: 1,
    hp: 100,
    defhp: 100,
    keys: 1,
    compass: false,
    pendant: false,
    map: false,
    moneyBet: 0,
    moneyWon: 0,
    items: 2,
    secretItems: 0,
    visited: ['5_12'],
    taken: ['5_12_480_390'],
  })
  expect(saved.heroX).toBeGreaterThan(420)
  expect(saved.heroY).toBe(399)
  expect(saved.keysLeft).not.toContain('5_12_480_390')
  expect(saved.belt).toEqual([
    { name: 'bt_charge', level: 1, ammo: 500, item: false },
    ...Array.from({ length: 5 }, () => ({ name: '', level: 0, ammo: 0, item: false })),
  ])

  // Moving changes the saved position; loading slot 1 restores it exactly.
  await page.keyboard.down('ArrowLeft')
  await page.waitForTimeout(300)
  await page.keyboard.up('ArrowLeft')
  await page.waitForTimeout(100)
  await saveSlot(page, 3)
  const moved = await readSlot(page, 3)
  expect(moved.heroX).not.toBe(saved.heroX)

  await loadSlot(page, 1)
  await expect(page.locator('#pad')).not.toHaveClass(/selecting/)
  await page.waitForTimeout(100)
  await saveSlot(page, 2)
  const reloaded = await readSlot(page, 2)
  expect(reloaded).toEqual(saved)

  // Loading from another episode and dwarf restarts the saved episode and applies the slot.
  await page.goto(url + '?episode=2&hero=2')
  await expect(canvas).toHaveAttribute('data-episode', 'Forest', { timeout: 12000 })
  await loadSlot(page, 1)
  await expect(canvas).toHaveAttribute('data-episode', 'Forest2', { timeout: 12000 })
  await expect(canvas).toHaveAttribute('data-room', '965')
  expect(page.url()).toContain('episode=1')
  expect(page.url()).toContain('hero=1')
  expect(await page.evaluate(() => sessionStorage.getItem('bd2.pending-load'))).toBeNull()
  await saveSlot(page, 4)
  expect(await readSlot(page, 4)).toEqual(saved)
  expect(errors).toEqual([])
})

test('death game over skips saving while completion records progress and unlocks the next episode', async ({
  page,
}) => {
  test.setTimeout(40000)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))

  await page.addInitScript(() => {
    if (!sessionStorage.getItem('bd2-test-seeded')) {
      sessionStorage.setItem('bd2-test-seeded', '1')
      localStorage.setItem('bd2.save.1', '{"sentinel":true}')
    }
  })
  await routeForest2(page, (episode) => {
    const room = episode.rooms[episode.start]
    room.enemies = []
    room.items = []
    room.messages = []
    room.clear = 0
    room.hazards = { [22 * 50 + 24]: 2000 }
    episode.portals = []
  })
  await page.goto(url + '?episode=1')
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-room', '965')
  await expect(canvas).toHaveAttribute('data-screen', 'gameover', { timeout: 10000 })
  await expect(page.locator('#pad')).toHaveClass(/selecting/)
  await page.waitForTimeout(150)
  await page.keyboard.press('s')
  await waitForInput(page)
  await page.keyboard.press('Enter')
  expect(await page.evaluate(() => localStorage.getItem('bd2.save.1'))).toBe(
    '{"sentinel":true}',
  )
  await expect(canvas).toHaveAttribute('data-screen', 'scores')
  await page.waitForTimeout(300)
  await page.keyboard.press('Enter')
  await expect(canvas).toHaveAttribute('data-screen', 'menu')

  await page.unrouteAll({ behavior: 'ignoreErrors' })
  await routeForest2(page, (episode) => {
    const room = episode.rooms[episode.start]
    room.enemies = []
    room.items = []
    room.messages = []
    room.hazards = {}
    room.clear = 1
    episode.portals = []
  })
  await page.goto(url + '?episode=1&hero=1')
  await expect(canvas).toHaveAttribute('data-room', '965')
  await page.keyboard.down('Space')
  try {
    await expect
      .poll(() => page.evaluate(() => localStorage.getItem('bd2.completed')), { timeout: 30000 })
      .toBe('["forest2"]')
  } finally {
    await page.keyboard.up('Space')
  }
  await expect(canvas).toHaveAttribute('data-screen', 'completed')
  await expect(page.locator('#pad')).toHaveClass(/selecting/)
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('bd2.completed')!))).toEqual([
    'forest2',
  ])

  // Leaving Completed opens Top Scores (zero score does not qualify), then the menu.
  await page.waitForTimeout(250)
  await page.keyboard.press('Enter')
  await expect(canvas).toHaveAttribute('data-screen', 'scores')
  await page.waitForTimeout(300)
  await page.keyboard.press('Enter')
  await expect(canvas).toHaveAttribute('data-menu', 'new')
  await expect(canvas).toHaveAttribute('data-screen', 'menu')
  await waitForInput(page)

  // Episode 3 is locked until episode 2 is completed.
  await page.keyboard.press('Enter')
  await expect(canvas).toHaveAttribute('data-screen', 'episodes')
  await waitForInput(page)
  await page.keyboard.press('Enter')
  await expect(canvas).toHaveAttribute('data-episode-status', 'completed')
  await waitForInput(page)
  await page.keyboard.press('ArrowDown')
  await expect(canvas).toHaveAttribute('data-episode-status', 'open')
  await page.keyboard.press('ArrowDown')
  await expect(canvas).toHaveAttribute('data-episode-status', 'locked')
  const before = page.url()
  await page.keyboard.press('Enter')
  await page.waitForTimeout(150)
  expect(page.url()).toBe(before)
  await expect(canvas).toHaveAttribute('data-screen', 'episodes')

  // Episode 2 is unlocked because episode 1 was completed.
  await page.keyboard.press('ArrowUp')
  await expect(canvas).toHaveAttribute('data-episode-status', 'open')
  await page.keyboard.press('Enter')
  await expect(canvas).toHaveAttribute('data-episode', 'Forest', { timeout: 12000 })
  expect(page.url()).toContain('episode=2')

  // Progress is persisted and still locks episode 3 after a fresh launch.
  await page.goto(url)
  await openMenu(page)
  await page.keyboard.press('Enter')
  await expect(canvas).toHaveAttribute('data-screen', 'episodes')
  await waitForInput(page)
  await page.keyboard.press('Enter')
  await waitForInput(page)
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await expect(canvas).toHaveAttribute('data-episode-status', 'locked')
  const fresh = page.url()
  await page.keyboard.press('Enter')
  await page.waitForTimeout(150)
  expect(page.url()).toBe(fresh)
  expect(await page.evaluate(() => localStorage.getItem('bd2.completed'))).toBe('["forest2"]')

  // Direct episode URLs are not gated by menu progress.
  await page.goto(url + '?episode=3')
  await expect(canvas).toHaveAttribute('data-episode', 'Mines2', { timeout: 12000 })
  await expect(canvas).toHaveAttribute('data-room', /\d+/)
  expect(errors).toEqual([])
})


test('loading restores belt items, permanent items and HP while clearing loaded-room creatures', async ({
  page,
}) => {
  test.setTimeout(30000)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.addInitScript(() => {
    localStorage.setItem(
      'bd2.save.1',
      JSON.stringify({
        episode: 0,
        episodePath: 'Forest2',
        hero: 1,
        levelX: 5,
        levelY: 12,
        heroX: 395,
        heroY: 399,
        score: 1234,
        lives: 3,
        hp: 150,
        defhp: 200,
        keys: 1,
        compass: true,
        pendant: true,
        map: true,
        moneyBet: 5,
        moneyWon: 10,
        items: 7,
        secretItems: 3,
        belt: [
          { name: 'bt_charge', level: 1, ammo: 321, item: false },
          { name: 'bt_crescent', level: 1, ammo: 100, item: false },
          { name: 'Ring4', level: 1, ammo: 36000, item: true },
          { name: 'ItemBowl', level: 1, ammo: 18000, item: true },
          { name: 'Ring5', level: 1, ammo: 7200, item: true },
          { name: '', level: 0, ammo: 0, item: false },
        ],
        visited: ['5_12'],
        keysLeft: [],
        taken: [],
      }),
    )
  })
  await routeForest2(page, (episode) => {
    for (const other of Object.values(episode.rooms)) {
      other.items = other.items.filter((item) => item.name !== 'KeyMain')
    }
    const room = episode.rooms[episode.start]
    room.enemies = [{ type_name: 'Frog', x: 560, y: 399, dir: 0, hp: 100, boss: false }]
    room.items = []
    room.messages = []
    room.hazards = {}
    room.clear = 0
    episode.portals = []
  })
  await page.goto(url + '?episode=1')
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-room', '965')
  await loadSlot(page, 1)
  await expect(page.locator('#loading')).toBeHidden({ timeout: 10000 })
  await page.waitForTimeout(500)
  await saveSlot(page, 2)
  const save = await readSlot(page, 2)
  expect(save.hp).toBeGreaterThanOrEqual(150)
  expect(save.hp).toBeLessThanOrEqual(152)
  expect(save).toMatchObject({
    episode: 0,
    episodePath: 'Forest2',
    hero: 1,
    levelX: 5,
    levelY: 12,
    heroX: 395,
    heroY: 399,
    score: 1234,
    lives: 3,
    defhp: 200,
    keys: 1,
    compass: true,
    pendant: true,
    map: true,
    moneyBet: 5,
    moneyWon: 10,
    items: 7,
    secretItems: 3,
    visited: ['5_12'],
    keysLeft: [],
    taken: [],
  })
  expect(save.belt[0]).toEqual({ name: 'bt_charge', level: 1, ammo: 321, item: false })
  expect(save.belt[1]).toEqual({ name: 'bt_crescent', level: 1, ammo: 100, item: false })
  for (const [index, name, ammo] of [
    [2, 'Ring4', 36000],
    [3, 'ItemBowl', 18000],
    [4, 'Ring5', 7200],
  ] as const) {
    expect(save.belt[index]).toMatchObject({ name, level: 1, item: true })
    expect(save.belt[index].ammo).toBeLessThanOrEqual(ammo)
    expect(save.belt[index].ammo).toBeGreaterThan(ammo - 1000)
  }
  expect(save.belt[5]).toEqual({ name: '', level: 0, ammo: 0, item: false })
  expect(errors).toEqual([])
})

test('silent kill ignores un-hittable creatures, keeps healthy survivors and clears shots', () => {
  const destroyed: string[] = []
  const dead = { data: { hp: 100 }, targetable: true, body: { destroy: () => destroyed.push('dead') } }
  const hurt = { data: { hp: 100 }, targetable: false, body: { destroy: () => destroyed.push('hurt') } }
  const boss = {
    data: { hp: 50000 },
    targetable: true,
    body: { destroy: () => destroyed.push('boss') },
  }
  const combat = Object.create(Combat.prototype) as Combat & {
    units: unknown[]
    originals: Map<unknown, { max: number; revive: number }>
    shots: { shots: unknown[] }
    bosses: unknown[]
    frame: number
    drawBoss: () => void
  }
  const originals = new Map([
    [dead.data, { max: 100, revive: Infinity }],
    [hurt.data, { max: 100, revive: Infinity }],
    [boss.data, { max: 50000, revive: Infinity }],
  ])
  Object.assign(combat, {
    units: [dead, hurt, boss],
    originals,
    shots: { shots: [{}] },
    bosses: [],
    frame: 0,
    drawBoss: () => {},
  })
  combat.silentKill()
  expect(combat.units).toEqual([hurt, boss])
  expect(destroyed).toEqual(['dead'])
  expect(dead.data.hp).toBe(-9900)
  expect(hurt.data.hp).toBe(100)
  expect(boss.data.hp).toBe(40000)
  expect(originals.get(dead.data)!.revive).toBe(180000)
  expect(originals.get(boss.data)!.revive).toBe(Infinity)
  expect(combat.shots.shots).toEqual([])
})
