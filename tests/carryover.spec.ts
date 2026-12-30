import { expect, test, waitForInput, type Page } from './fixtures'
import {
  CARRY_KEY,
  PERMANENT_ITEMS,
  SAVE_PREFIX,
  clearCarry,
  readCarry,
  takeCarry,
  writeCarry,
} from '../web/saves'
import type { Episode } from '../web/world'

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

test('carry records normalize storage and transfer once to the expected episode and hero', () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const storage = new MemoryStorage()
  Object.defineProperty(globalThis, 'localStorage', {
    value: storage,
    configurable: true,
    writable: true,
  })
  try {
    writeCarry({
      from: 0,
      to: 1,
      hero: 1,
      belt: [
        { name: 'bt_charge', level: 1, ammo: 321, item: false },
        { name: 'Ring4', level: 1, ammo: 456, item: true },
      ],
      owned: ['ItemMap', 'Unknown', 'ItemCompass', 'ItemMap'],
    })
    expect(readCarry()).toEqual({
      from: 0,
      to: 1,
      hero: 1,
      belt: [
        { name: 'bt_charge', level: 1, ammo: 321, item: false },
        { name: 'Ring4', level: 1, ammo: 456, item: true },
        ...Array.from({ length: 4 }, () => ({ name: '', level: 0, ammo: 0, item: false })),
      ],
      owned: ['ItemCompass', 'ItemMap'],
    })

    storage.setItem(
      CARRY_KEY,
      JSON.stringify({ from: 0, to: 1, hero: 1, belt: [], owned: PERMANENT_ITEMS }),
    )
    expect(takeCarry(1, 2)).toBeNull()
    expect(takeCarry(2, 1)).toBeNull()
    expect(readCarry()).not.toBeNull()
    expect(takeCarry(1, 1)).toEqual({
      from: 0,
      to: 1,
      hero: 1,
      belt: Array.from({ length: 6 }, () => ({ name: '', level: 0, ammo: 0, item: false })),
      owned: [...PERMANENT_ITEMS],
    })
    expect(readCarry()).toBeNull()

    for (const invalid of [
      '{broken',
      JSON.stringify({ from: 25, to: 0, hero: 1, belt: [] }),
      JSON.stringify({ from: 0, to: 2, hero: 1, belt: [] }),
      JSON.stringify({ from: 0, to: 1, hero: 3, belt: [] }),
    ]) {
      storage.setItem(CARRY_KEY, invalid)
      expect(readCarry()).toBeNull()
    }

    writeCarry({ from: 0, to: 1, hero: 1, belt: [], owned: [] })
    clearCarry()
    expect(readCarry()).toBeNull()
  } finally {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous)
    else delete (globalThis as { localStorage?: Storage }).localStorage
  }
})

async function saveSlot(page: Page, slot: number) {
  await page.keyboard.press('Escape')
  await expect(page.locator('#pad')).toHaveClass(/selecting/)
  await page.keyboard.press('s')
  await waitForInput(page)
  for (let i = 1; i < slot; i++) await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(page.locator('#pad')).not.toHaveClass(/selecting/)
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

async function storedCarry(page: Page) {
  return page.evaluate((key) => {
    const raw = localStorage.getItem(key)
    return raw ? JSON.parse(raw) : null
  }, CARRY_KEY)
}

test('completing an episode carries belt and permanent items into the next episode once', async ({
  page,
}) => {
  test.setTimeout(60000)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.addInitScript(
    ({ seeded, save }) => {
      if (sessionStorage.getItem(seeded)) return
      sessionStorage.setItem(seeded, '1')
      localStorage.setItem('bd2.save.1', JSON.stringify(save))
    },
    {
      seeded: 'bd2-carry-seeded',
      save: {
        episode: 0,
        episodePath: 'Forest2',
        hero: 1,
        levelX: 5,
        levelY: 12,
        heroX: 395,
        heroY: 399,
        score: 1234,
        lives: 2,
        hp: 150,
        defhp: 200,
        keys: 0,
        compass: true,
        pendant: true,
        map: true,
        moneyBet: 3,
        moneyWon: 4,
        items: 5,
        secretItems: 6,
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
      },
    },
  )
  await page.route('**/game/episode0.json', async (route) => {
    const response = await route.fetch()
    const episode: Episode = await response.json()
    const room = episode.rooms[episode.start]
    room.enemies = []
    room.items = []
    room.messages = []
    room.hazards = {}
    room.clear = 1
    episode.portals = []
    await route.fulfill({ response, json: episode })
  })

  const canvas = page.locator('canvas')
  await page.goto(url + '?episode=1')
  await expect(canvas).toHaveAttribute('data-room', '965')
  await loadSlot(page, 1)
  await expect(page.locator('#loading')).toBeHidden({ timeout: 10000 })
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('bd2.carryover')), { timeout: 25000 })
    .not.toBeNull()

  const carry = await storedCarry(page)
  expect(carry).toMatchObject({
    from: 0,
    to: 1,
    hero: 1,
    owned: ['ItemCompass', 'ItemPendant', 'ItemMap'],
  })
  expect(carry.belt[0]).toEqual({ name: 'bt_charge', level: 1, ammo: 321, item: false })
  expect(carry.belt[1]).toEqual({ name: 'bt_crescent', level: 1, ammo: 100, item: false })
  for (const [index, name, ammo] of [
    [2, 'Ring4', 36000],
    [3, 'ItemBowl', 18000],
    [4, 'Ring5', 7200],
  ] as const) {
    expect(carry.belt[index]).toMatchObject({ name, level: 1, item: true })
    expect(carry.belt[index].ammo).toBeLessThanOrEqual(ammo)
    expect(carry.belt[index].ammo).toBeGreaterThan(ammo - 2000)
  }
  expect(carry.belt[5]).toEqual({ name: '', level: 0, ammo: 0, item: false })

  // The completion screen opens the score screen, which returns to the main menu.
  await expect(canvas).toHaveAttribute('data-screen', 'completed')
  await page.waitForTimeout(250)
  await page.keyboard.press('Enter')
  await expect(canvas).toHaveAttribute('data-screen', 'scores')
  await page.waitForTimeout(300)
  await page.keyboard.press('Enter')
  await expect(canvas).toHaveAttribute('data-menu', 'new')
  await expect(canvas).toHaveAttribute('data-screen', 'menu')
  await waitForInput(page)
  await page.keyboard.press('Enter')
  await expect(canvas).toHaveAttribute('data-screen', 'episodes')
  await waitForInput(page)
  await page.keyboard.press('Enter')
  await waitForInput(page)
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(canvas).toHaveAttribute('data-episode', 'Forest', { timeout: 12000 })
  expect(page.url()).toContain('episode=2')
  expect(page.url()).toContain('hero=1')
  await expect(page.locator('#loading')).toBeHidden({ timeout: 12000 })
  await expect
    .poll(() => page.evaluate((key) => localStorage.getItem(key), CARRY_KEY))
    .toBeNull()

  await saveSlot(page, 2)
  const next = await readSlot(page, 2)
  expect(next).toMatchObject({
    episode: 1,
    episodePath: 'Forest',
    hero: 1,
    score: 0,
    lives: 1,
    keys: 0,
    compass: true,
    pendant: true,
    map: true,
    moneyBet: 0,
    moneyWon: 0,
    items: 0,
    secretItems: 0,
    defhp: 200,
  })
  expect(next.hp).toBeGreaterThanOrEqual(100)
  expect(next.hp).toBeLessThanOrEqual(200)
  expect(next.belt[0]).toEqual({ name: 'bt_charge', level: 1, ammo: 321, item: false })
  expect(next.belt[1]).toEqual({ name: 'bt_crescent', level: 1, ammo: 100, item: false })
  for (const index of [2, 3, 4]) {
    expect(next.belt[index].name).toBe(carry.belt[index].name)
    expect(next.belt[index].item).toBe(true)
    expect(next.belt[index].ammo).toBeLessThanOrEqual(carry.belt[index].ammo)
    expect(next.belt[index].ammo).toBeGreaterThan(carry.belt[index].ammo - 2000)
  }
  expect(next.belt[5]).toEqual({ name: '', level: 0, ammo: 0, item: false })

  // Reloading the new episode starts it without replaying the one-shot carry record.
  await page.goto(page.url())
  await expect(canvas).toHaveAttribute('data-episode', 'Forest', { timeout: 12000 })
  await expect(page.locator('#loading')).toBeHidden({ timeout: 12000 })
  await saveSlot(page, 4)
  const fresh = await readSlot(page, 4)
  expect(fresh).toMatchObject({
    episode: 1,
    episodePath: 'Forest',
    hero: 1,
    score: 0,
    lives: 1,
    keys: 0,
    compass: false,
    pendant: false,
    map: false,
    defhp: 100,
  })
  expect(fresh.belt).toEqual([
    { name: 'bt_charge', level: 1, ammo: 500, item: false },
    ...Array.from({ length: 5 }, () => ({ name: '', level: 0, ammo: 0, item: false })),
  ])
  expect(errors).toEqual([])
})

test('carry records wait for the matching next episode and hero', async ({ page }) => {
  test.setTimeout(60000)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.addInitScript((key) => {
    if (sessionStorage.getItem('bd2-carry-gate-seeded')) return
    sessionStorage.setItem('bd2-carry-gate-seeded', '1')
    localStorage.setItem(
      key,
      JSON.stringify({
        from: 0,
        to: 1,
        hero: 1,
        belt: [
          { name: 'bt_charge', level: 1, ammo: 123, item: false },
          { name: 'bt_crescent', level: 1, ammo: 45, item: false },
        ],
        owned: ['ItemMap'],
      }),
    )
  }, CARRY_KEY)

  const canvas = page.locator('canvas')
  await page.goto(url + '?episode=2&hero=2')
  await expect(canvas).toHaveAttribute('data-episode', 'Forest', { timeout: 12000 })
  await expect(page.locator('#loading')).toBeHidden({ timeout: 12000 })
  expect(await storedCarry(page)).not.toBeNull()
  await saveSlot(page, 1)
  expect(await readSlot(page, 1)).toMatchObject({
    episode: 1,
    hero: 2,
    map: false,
    compass: false,
    pendant: false,
  })
  expect((await readSlot(page, 1)).belt[0]).toEqual({
    name: 'bt_axe',
    level: 1,
    ammo: 500,
    item: false,
  })
  expect(await storedCarry(page)).not.toBeNull()

  await page.goto(url + '?episode=1&hero=1')
  await expect(canvas).toHaveAttribute('data-episode', 'Forest2', { timeout: 12000 })
  await expect(page.locator('#loading')).toBeHidden({ timeout: 12000 })
  await saveSlot(page, 2)
  expect(await readSlot(page, 2)).toMatchObject({
    episode: 0,
    hero: 1,
    map: false,
    compass: false,
    pendant: false,
  })
  expect((await readSlot(page, 2)).belt[0]).toEqual({
    name: 'bt_charge',
    level: 1,
    ammo: 500,
    item: false,
  })
  expect(await storedCarry(page)).not.toBeNull()

  await page.goto(url + '?episode=2&hero=1')
  await expect(canvas).toHaveAttribute('data-episode', 'Forest', { timeout: 12000 })
  await expect(page.locator('#loading')).toBeHidden({ timeout: 12000 })
  expect(await storedCarry(page)).toBeNull()
  await saveSlot(page, 3)
  const applied = await readSlot(page, 3)
  expect(applied).toMatchObject({
    episode: 1,
    episodePath: 'Forest',
    hero: 1,
    score: 0,
    lives: 1,
    map: true,
    compass: false,
    pendant: false,
  })
  expect(applied.belt[0]).toEqual({ name: 'bt_charge', level: 1, ammo: 123, item: false })
  expect(applied.belt[1]).toEqual({ name: 'bt_crescent', level: 1, ammo: 45, item: false })
  expect(applied.belt[2]).toEqual({ name: '', level: 0, ammo: 0, item: false })
  expect(errors).toEqual([])
})
