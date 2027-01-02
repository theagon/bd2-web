import { expect, openMenu, test, waitForInput, type Page } from './fixtures'
import { baseSave } from './save-fixture'
import {
  canBind,
  KEY_NAMES,
  DEFAULT_KEYS,
  DEFAULT_SETTINGS,
  normalizeSettings,
  readSettings,
  Settings,
  SETTINGS_KEY,
} from '../web/settings'
import { DEFAULT_NAME, HighScores, SCORE_SLOTS, SCORES_KEY } from '../web/scores'
import { EpisodeMap, WorldCell, episodeBorder } from '../web/maps'
import { countCollectibleItems, countHiddenGems, countsTowardItemTotal } from '../web/items'
import type { Episode, Room } from '../web/world'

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

function withMemoryStorage(run: (storage: MemoryStorage) => void) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const storage = new MemoryStorage()
  Object.defineProperty(globalThis, 'localStorage', {
    value: storage,
    configurable: true,
    writable: true,
  })
  try {
    run(storage)
  } finally {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous)
    else delete (globalThis as { localStorage?: Storage }).localStorage
  }
}

async function canvasHash(page: Page) {
  return page.locator('canvas').evaluate((canvas) => {
    const data = (canvas as HTMLCanvasElement)
      .getContext('2d')!
      .getImageData(0, 0, 800, 600).data
    let hash = 2166136261
    for (let i = 0; i < data.length; i += 4) {
      hash = Math.imul(hash ^ data[i], 16777619)
      hash = Math.imul(hash ^ data[i + 1], 16777619)
      hash = Math.imul(hash ^ data[i + 2], 16777619)
    }
    return hash >>> 0
  })
}

async function regionHash(page: Page, x: number, y: number, width: number, height: number) {
  return page.locator('canvas').evaluate(
    (canvas, region) => {
      const data = (canvas as HTMLCanvasElement)
        .getContext('2d')!
        .getImageData(region.x, region.y, region.width, region.height).data
      let hash = 2166136261
      for (let i = 0; i < data.length; i += 4) {
        hash = Math.imul(hash ^ data[i], 16777619)
        hash = Math.imul(hash ^ data[i + 1], 16777619)
        hash = Math.imul(hash ^ data[i + 2], 16777619)
      }
      return hash >>> 0
    },
    { x, y, width, height },
  )
}

async function sampleRegionHashes(
  page: Page,
  region: { x: number; y: number; width: number; height: number },
  samples = 12,
  interval = 100,
) {
  const hashes = new Set<number>()
  for (let i = 0; i < samples; i++) {
    hashes.add(await regionHash(page, region.x, region.y, region.width, region.height))
    if (i < samples - 1) await page.waitForTimeout(interval)
  }
  return hashes
}

test('settings normalize bad input and persist defaults', () => {
  expect(DEFAULT_SETTINGS).toEqual({
    musicVolume: 20,
    soundVolume: 40,
    detail: 2,
    parentMode: false,
    gamepad: false,
    keys: {
      left: 'ArrowLeft',
      right: 'ArrowRight',
      up: 'ArrowUp',
      down: 'ArrowDown',
      jump: 'Space',
      fire: 'ControlLeft',
      next: 'KeyZ',
      map: 'Tab',
    },
  })
  expect(normalizeSettings(null)).toEqual(DEFAULT_SETTINGS)
  expect(
    normalizeSettings({
      musicVolume: 150,
      soundVolume: -5,
      detail: 9,
      parentMode: 1,
      gamepad: 'yes',
      keys: { map: 'KeyM', fire: '', left: 123, next: 'KeyM' },
    }),
  ).toEqual({
    musicVolume: 100,
    soundVolume: 0,
    detail: 2,
    parentMode: true,
    gamepad: true,
    keys: {
      ...DEFAULT_KEYS,
      left: 'ArrowLeft',
      fire: '',
      next: 'KeyM',
      map: '',
    },
  })
  expect(normalizeSettings({ keys: { left: '' } }).keys).toMatchObject({
    left: '',
    right: 'ArrowRight',
  })
  expect(normalizeSettings({ keys: { left: 'KeyM', map: 'KeyM' } }).keys).toMatchObject({
    left: 'KeyM',
    map: '',
  })

  withMemoryStorage((storage) => {
    const settings = new Settings()
    expect(settings.data).toEqual(DEFAULT_SETTINGS)
    settings.data.musicVolume = 55
    settings.data.keys.map = 'KeyM'
    expect(settings.save()).toBe(true)
    expect(JSON.parse(storage.getItem(SETTINGS_KEY)!)).toMatchObject({
      musicVolume: 55,
      keys: { ...DEFAULT_KEYS, map: 'KeyM' },
    })
    expect(readSettings()).toMatchObject({
      musicVolume: 55,
      keys: { ...DEFAULT_KEYS, map: 'KeyM' },
    })

    storage.setItem(SETTINGS_KEY, '{broken')
    expect(readSettings()).toEqual(DEFAULT_SETTINGS)
    storage.setItem(
      SETTINGS_KEY,
      JSON.stringify({ musicVolume: 42, keys: { fire: 'KeyF' } }),
    )
    expect(readSettings()).toMatchObject({
      musicVolume: 42,
      soundVolume: 40,
      detail: 2,
      parentMode: false,
      gamepad: false,
      keys: { ...DEFAULT_KEYS, fire: 'KeyF' },
    })
  })
})

test('top scores default table, stable ties and persistence', () => {
  withMemoryStorage((storage) => {
    const scores = new HighScores()
    expect(scores.entries).toHaveLength(SCORE_SLOTS)
    expect(scores.entries.map((entry) => entry.score)).toEqual([
      20000, 18000, 16000, 14000, 12000, 10000, 8000, 6000, 4000, 2000,
    ])
    expect(scores.entries.every((entry) => entry.name === DEFAULT_NAME)).toBe(true)
    expect(scores.qualifies(2000)).toBe(false)
    expect(scores.qualifies(2001)).toBe(true)

    const index = scores.insert(5000)
    expect(index).toBe(8)
    expect(scores.entries).toHaveLength(SCORE_SLOTS)
    expect(scores.entries[8]).toEqual({ name: '', score: 5000 })
    expect(scores.entries[9].score).toBe(4000)
    scores.entries[index].name = 'Ada'
    expect(scores.save()).toBe(true)
    expect(JSON.parse(storage.getItem(SCORES_KEY)!)[8]).toEqual({
      name: 'Ada',
      score: 5000,
    })

    const tied = scores.insert(5000)
    expect(tied).toBe(9)
    expect(scores.entries[8]).toEqual({ name: 'Ada', score: 5000 })
    expect(scores.entries[9]).toEqual({ name: '', score: 5000 })

    const loaded = new HighScores()
    expect(loaded.entries[8]).toEqual({ name: 'Ada', score: 5000 })
    expect(loaded.entries[9].score).toBe(4000)

    for (const invalid of [
      '{broken',
      JSON.stringify([]),
      JSON.stringify(Array.from({ length: SCORE_SLOTS }, () => ({ name: 1, score: 'x' }))),
    ]) {
      storage.setItem(SCORES_KEY, invalid)
      expect(new HighScores().entries[0]).toEqual({ name: DEFAULT_NAME, score: 20000 })
    }
  })
})

test('episode maps derive borders and walls from exported episode data', async ({ request }) => {
  const episode: Episode = await (await request.get(url + 'game/episode0.json')).json()
  expect(episodeBorder(episode)).toEqual([0, 0, 15, 15])
  expect(episodeBorder({ ...episode, name: 'Unknown' })).toEqual([1, 1, 14, 13])
  const map = new EpisodeMap(episode)
  const expected = Object.keys(episode.rooms)
    .map(Number)
    .filter((id) => id % 80 < 15 && Math.floor(id / 80) < 15)
  expect(expected.length).toBeGreaterThan(0)
  for (const id of expected) {
    expect(map.at(id % 80, Math.floor(id / 80)) & WorldCell.Exists).not.toBe(0)
  }
  expect(map.at(15, 0)).toBe(0)
  expect(map.at(5, 12) & WorldCell.Exists).not.toBe(0)
})

test('completion totals count touchable items and hidden gems separately', () => {
  const make = (names: string[], hidden: number) => ({
    items: names.map((name, index) => ({ name, x: index, y: index, score: 1 })),
    hiddenItems: Array.from({ length: hidden }, (_, index) => ({
      name: 'GemWhite',
      x: index,
      y: index,
      score: 0,
    })),
  }) as unknown as Room
  const rooms: Record<number, Room> = {
    0: make(
      [
        'GoldCoin',
        'BagSurprise',
        'Bag',
        'Bottle1',
        'GemWhite',
        'KeyMain',
        'Teleport',
        'ArrowJump',
        'ArrowDig',
      ],
      3,
    ),
  }
  expect(countCollectibleItems(rooms)).toBe(5)
  expect(countHiddenGems(rooms)).toBe(3)
  expect(countsTowardItemTotal('KeyMain')).toBe(false)
  expect(countsTowardItemTotal('Teleport')).toBe(false)
  expect(countsTowardItemTotal('ArrowJump')).toBe(false)
  expect(countsTowardItemTotal('Bag')).toBe(true)
  expect(countsTowardItemTotal('BagSurprise')).toBe(true)
  expect(countsTowardItemTotal('Chest01')).toBe(true)
})

test('menu screens render help pages, credits, episode previews and loading art', async ({
  page,
}) => {
  const errors: string[] = []
  const images: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('response', (response) => {
    if (response.status() >= 400) errors.push(response.url())
    if (/\.(jpg|png)/i.test(response.url()) && /(assets|ui\/|game\/)/i.test(response.url())) images.push(response.url())
  })
  await page.goto(url)
  await openMenu(page)
  const canvas = page.locator('canvas')
  const loadingBackground = await page
    .locator('#loading')
    .evaluate((element) => getComputedStyle(element).backgroundImage)
  expect(loadingBackground).toMatch(/data:image|\.jpg/)

  // Episode select: hero portraits, episode previews and the selection frame.
  await page.keyboard.press('Enter')
  await expect(canvas).toHaveAttribute('data-screen', 'episodes')
  await expect.poll(() => images.some((file) => /portrait1/i.test(file))).toBe(true)
  await waitForInput(page)
  await page.keyboard.press('Enter')
  await expect.poll(() => images.some((file) => /Forest2/i.test(file))).toBe(true)
  await expect.poll(() => images.some((file) => /episodeframe/i.test(file))).toBe(true)
  const firstEpisode = await canvasHash(page)
  await page.keyboard.press('ArrowDown')
  await expect
    .poll(() => images.some((file) => /\/Forest(?:-[A-Za-z0-9_-]+)?\.jpg(?:\?|$)/i.test(file)))
    .toBe(true)
  await expect.poll(() => canvasHash(page)).not.toBe(firstEpisode)
  await page.keyboard.press('Escape')
  await expect(canvas).toHaveAttribute('data-screen', 'menu')
  await waitForInput(page)

  // Help pages load the original artwork and text and can be paged.
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(canvas).toHaveAttribute('data-screen', 'help', { timeout: 12000 })
  await expect.poll(() => images.some((file) => /help1/i.test(file))).toBe(true)
  await page.waitForTimeout(250)
  const firstHelp = await canvasHash(page)
  await page.keyboard.press('ArrowDown')
  await expect.poll(() => canvasHash(page)).not.toBe(firstHelp)
  await page.keyboard.press('Escape')
  await expect(canvas).toHaveAttribute('data-screen', 'menu')
  await waitForInput(page)

  // Credits render and return to the menu.
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(canvas).toHaveAttribute('data-screen', 'credits')
  await expect.poll(() => images.some((file) => /credits/i.test(file))).toBe(true)
  const creditsHash = await canvasHash(page)
  expect(creditsHash).not.toBe(firstHelp)
  await page.waitForTimeout(220)
  await page.keyboard.press('Enter')
  await expect(canvas).toHaveAttribute('data-screen', 'menu')
  expect(errors).toEqual([])
})

test('main menu draws the original copyright line over the artwork without a black band', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const texts: string[] = []
    ;(window as unknown as { __menuTexts: string[] }).__menuTexts = texts
    for (const name of ['fillText', 'strokeText'] as const) {
      const original = CanvasRenderingContext2D.prototype[name]
      CanvasRenderingContext2D.prototype[name] = function (text: string, ...args: unknown[]) {
        texts.push(String(text))
        return (original as (...values: unknown[]) => void).call(this, text, ...args)
      } as typeof original
    }
  })
  await page.goto(url)
  await openMenu(page)
  const credit = 'Copyrights (c) 2002-2004, GameOver-Games, Ltd. www.gameover-games.com'
  expect(
    await page.evaluate(() => (window as unknown as { __menuTexts: string[] }).__menuTexts),
  ).toContain(credit)
  const result = await page.locator('canvas').evaluate(async (canvas) => {
    const source = performance
      .getEntriesByType('resource')
      .map((entry) => entry.name)
      .filter((name) => !name.includes('?import'))
      .find((name) => /\/menu1(?:[.-][^/?]+)?\.jpg(?:\?|$)/.test(name))
    if (!source) return null
    const image = await createImageBitmap(await (await fetch(source)).blob())
    const reference = new OffscreenCanvas(800, 600).getContext('2d')!
    reference.drawImage(image, 0, 0, 800, 600)
    const actual = (canvas as HTMLCanvasElement).getContext('2d')!
    const region = { x: 140, y: 575, width: 520, height: 25 }
    const expected = reference.getImageData(region.x, region.y, region.width, region.height).data
    const drawn = actual.getImageData(region.x, region.y, region.width, region.height).data
    let changed = 0
    let dark = 0
    let white = 0
    let left = region.width
    let right = -1
    let top = region.height
    let bottom = -1
    for (let y = 0; y < region.height; y++) {
      for (let x = 0; x < region.width; x++) {
        const i = (y * region.width + x) * 4
        if (
          expected[i] !== drawn[i] ||
          expected[i + 1] !== drawn[i + 1] ||
          expected[i + 2] !== drawn[i + 2]
        ) {
          changed++
          left = Math.min(left, x)
          right = Math.max(right, x)
          top = Math.min(top, y)
          bottom = Math.max(bottom, y)
        }
        if (drawn[i] < 12 && drawn[i + 1] < 12 && drawn[i + 2] < 12) dark++
        if (drawn[i] > 220 && drawn[i + 1] > 220 && drawn[i + 2] > 220) white++
      }
    }
    return {
      changed,
      dark,
      white,
      total: region.width * region.height,
      box: { left: region.x + left, right: region.x + right, top: region.y + top, bottom: region.y + bottom },
    }
  })
  expect(result).not.toBeNull()
  expect(result!.changed).toBeGreaterThan(3000)
  expect(result!.changed).toBeLessThan(result!.total / 2)
  expect(result!.white).toBeGreaterThan(800)
  expect(result!.dark).toBeLessThan(2500)
  expect(result!.box.left).toBeLessThan(180)
  expect(result!.box.right).toBeGreaterThan(620)
  expect(result!.box.top).toBeGreaterThanOrEqual(575)
  expect(result!.box.bottom).toBeLessThanOrEqual(600)
  expect(Math.abs((result!.box.left + result!.box.right) / 2 - 400)).toBeLessThan(10)
})

test('help pages animate characters, teleport, keys and ambient sounds', async ({ page }) => {
  test.setTimeout(45000)
  const errors: string[] = []
  const requested: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('response', (response) => {
    if (response.status() >= 400) errors.push(response.url())
    if (/shop\.(wave|gulls)\.ogg/i.test(response.url())) requested.push(response.url())
  })
  await page.addInitScript(() => {
    const state = { sources: 0 }
    ;(window as unknown as { __audioSources: typeof state }).__audioSources = state
    const original = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (...args) {
      state.sources++
      return original.apply(this, args)
    }
  })
  await page.goto(url)
  await openMenu(page)
  const canvas = page.locator('canvas')
  // Zero randomness makes the ambient delay exactly 1.5s and ask delay 2s.
  await page.evaluate(() => {
    Math.random = () => 0
  })
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(canvas).toHaveAttribute('data-screen', 'help', { timeout: 12000 })
  await page.waitForTimeout(250)

  // Page 8: Teleport plays GO_HELP, opening after the initial hold.
  for (let i = 0; i < 7; i++) await page.keyboard.press('ArrowDown')
  await page.waitForTimeout(80)
  const teleport = { x: 50, y: 400, width: 192, height: 128 }
  const teleportStart = await regionHash(page, teleport.x, teleport.y, teleport.width, teleport.height)
  await expect
    .poll(
      () => regionHash(page, teleport.x, teleport.y, teleport.width, teleport.height),
      { timeout: 6000, intervals: [80, 100, 120] },
    )
    .not.toBe(teleportStart)

  // Page 9: all KeyMain keys advance their GO animation.
  await page.keyboard.press('ArrowDown')
  await page.waitForTimeout(80)
  const key = { x: 50, y: 100, width: 32, height: 48 }
  const keyStart = await regionHash(page, key.x, key.y, key.width, key.height)
  await expect
    .poll(() => regionHash(page, key.x, key.y, key.width, key.height), {
      timeout: 1500,
      intervals: [60, 80],
    })
    .not.toBe(keyStart)

  // Pages 2 and 3: each dwarf alternates Strike1 and GO1 without input.
  for (let i = 0; i < 7; i++) await page.keyboard.press('ArrowUp')
  await page.waitForTimeout(80)
  const dwarf1 = await sampleRegionHashes(page, { x: 100, y: 120, width: 96, height: 80 })
  expect(dwarf1.size).toBeGreaterThan(1)
  await page.keyboard.press('ArrowDown')
  await page.waitForTimeout(80)
  const dwarf2 = await sampleRegionHashes(page, { x: 100, y: 104, width: 96, height: 96 })
  expect(dwarf2.size).toBeGreaterThan(1)

  // Help also loads and plays wave ambience, with gulls on every third wave.
  await expect.poll(() => requested.some((file) => /shop\.wave\.ogg/i.test(file))).toBe(true)
  await expect.poll(() => requested.some((file) => /shop\.gulls\.ogg/i.test(file))).toBe(true)
  await expect
    .poll(() =>
      page.evaluate(
        () => (window as unknown as { __audioSources: { sources: number } }).__audioSources.sources,
      ),
    )
    .toBeGreaterThanOrEqual(4)

  await page.keyboard.press('Escape')
  await expect(canvas).toHaveAttribute('data-screen', 'menu')
  expect(errors).toEqual([])
})

test('options save settings, revert detail on Escape and persist across reloads', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(url)
  await openMenu(page)
  const canvas = page.locator('canvas')
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(canvas).toHaveAttribute('data-screen', 'options')
  await waitForInput(page)

  await page.keyboard.press('ArrowRight') // music 20 -> 25
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowLeft') // sound 40 -> 35, previews the beep
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowRight') // detail 2 -> 0
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter') // parent on
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter') // gamepad on
  await page.keyboard.press('Escape') // reverts previewed detail only
  await expect(canvas).toHaveAttribute('data-screen', 'menu')
  await waitForInput(page)

  let stored = JSON.parse((await page.evaluate((key) => localStorage.getItem(key), SETTINGS_KEY))!)
  expect(stored).toMatchObject({
    musicVolume: 25,
    soundVolume: 35,
    detail: 2,
    parentMode: true,
    gamepad: true,
    keys: DEFAULT_KEYS,
  })

  // Reopen from the preserved menu row, change detail and leave through Back.
  await page.keyboard.press('Enter')
  await expect(canvas).toHaveAttribute('data-screen', 'options')
  await waitForInput(page)
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowRight') // detail 2 -> 0
  for (let i = 0; i < 11; i++) await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter') // Back
  await expect(canvas).toHaveAttribute('data-screen', 'menu')
  stored = JSON.parse((await page.evaluate((key) => localStorage.getItem(key), SETTINGS_KEY))!)
  expect(stored).toMatchObject({ detail: 0, parentMode: true, gamepad: true })

  await page.reload()
  await openMenu(page)
  stored = JSON.parse((await page.evaluate((key) => localStorage.getItem(key), SETTINGS_KEY))!)
  expect(stored).toMatchObject({
    musicVolume: 25,
    soundVolume: 35,
    detail: 0,
    parentMode: true,
    gamepad: true,
  })
  expect(errors).toEqual([])
})

test('rebinding the map key in options controls the in-game map toggle', async ({ page }) => {
  await page.goto(url)
  await openMenu(page)
  const canvas = page.locator('canvas')
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(canvas).toHaveAttribute('data-screen', 'options')
  await waitForInput(page)
  for (let i = 0; i < 12; i++) await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await page.keyboard.press('m')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(canvas).toHaveAttribute('data-screen', 'menu')
  await waitForInput(page)

  const stored = JSON.parse((await page.evaluate((key) => localStorage.getItem(key), SETTINGS_KEY))!)
  expect(stored.keys).toMatchObject({ ...DEFAULT_KEYS, map: 'KeyM' })

  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowUp')
  await page.keyboard.press('Enter')
  await expect(canvas).toHaveAttribute('data-screen', 'episodes')
  await waitForInput(page)
  await page.keyboard.press('Enter')
  await waitForInput(page)
  await page.keyboard.press('Enter')
  await expect(canvas).toHaveAttribute('data-room', '965', { timeout: 12000 })
  await expect(page.locator('#loading')).toBeHidden()

  await page.keyboard.press('Tab')
  await page.waitForTimeout(150)
  await expect(canvas).not.toHaveAttribute('data-screen', 'map')
  await page.keyboard.press('m')
  await expect(canvas).toHaveAttribute('data-screen', 'map')
  await page.keyboard.press('m')
  await expect(canvas).not.toHaveAttribute('data-screen')
})

test('map overlay exposes visited rooms and map, compass and pendant markers', async ({
  browser,
}) => {
  test.setTimeout(30000)

  const run = async (flags: { map: boolean; compass: boolean; pendant: boolean }) => {
    const context = await browser.newContext({ viewport: { width: 800, height: 600 } })
    await context.route('**/game/episode0.json', async (route) => {
      const response = await route.fetch()
      const episode: Episode = await response.json()
      episode.keys = 0
      episode.portals = [
        { id: 1, room: 647, x: 32, y: 32, disabled: false, dest: 0, kind: 1 },
      ]
      for (const [id, room] of Object.entries(episode.rooms)) {
        room.enemies = []
        room.hazards = {}
        room.messages = []
        room.clear = 0
        room.items = room.items.filter((item) => item.name !== 'KeyMain')
        delete room.hiddenItems
        if (Number(id) === 567) room.items.push({ name: 'KeyMain', x: 32, y: 32, score: 0 })
      }
      await route.fulfill({ response, json: episode })
    })
    await context.addInitScript(
      ({ save }) => localStorage.setItem('bd2.save.1', JSON.stringify(save)),
      { save: baseSave({ ...flags, keysLeft: ['7_7_32_32'] }) },
    )
    const current = await context.newPage()
    const errors: string[] = []
    current.on('pageerror', (error) => errors.push(error.message))
    await current.goto(url)
    await openMenu(current)
    const canvas = current.locator('canvas')
    await current.keyboard.press('l')
    await current.keyboard.press('Enter')
    await expect(current.locator('#loading')).toBeHidden({ timeout: 12000 })
    await expect(canvas).toHaveAttribute('data-room', '965')
    await expect(canvas).not.toHaveAttribute('data-screen')
    await current.keyboard.press('Tab')
    await expect(canvas).toHaveAttribute('data-screen', 'map')
    const hash = await current.locator('canvas').evaluate((element) => {
      const data = (element as HTMLCanvasElement)
        .getContext('2d')!
        .getImageData(300, 100, 250, 270).data
      let value = 2166136261
      for (let i = 0; i < data.length; i += 4) {
        value = Math.imul(value ^ data[i], 16777619)
        value = Math.imul(value ^ data[i + 1], 16777619)
        value = Math.imul(value ^ data[i + 2], 16777619)
      }
      return value >>> 0
    })
    await current.keyboard.press('Tab')
    await expect(canvas).not.toHaveAttribute('data-screen')
    expect(errors).toEqual([])
    await context.close()
    return hash
  }

  const visited = await run({ map: false, compass: false, pendant: false })
  const map = await run({ map: true, compass: false, pendant: false })
  const compass = await run({ map: true, compass: true, pendant: false })
  const pendant = await run({ map: true, compass: true, pendant: true })
  expect(new Set([visited, map, compass, pendant]).size).toBe(4)
})

const PARENT_LAYERS = [
  ['tile172', 64, 64, false, ''],
  ['tile97', 264, 64, false, ''],
  ['tile173', 464, 64, false, ''],
  ['tile0', 664, 64, false, '', null, null, null, 'CageTest'],
  ['tile1', 64, 264, false, '', null, null, null, null, true],
  ['tile1', 264, 264, false, '', null, null, null, 'Tree'],
]

const PARENT_SAMPLES = [
  { name: 'legacy172', x: 96, y: 119 },
  { name: 'legacy97', x: 304, y: 110 },
  { name: 'legacy173', x: 501, y: 121 },
  { name: 'name', x: 709, y: 97 },
  { name: 'terrific', x: 107, y: 280 },
  { name: 'tree', x: 307, y: 280 },
]

async function sampleRoom(
  browser: import('@playwright/test').Browser,
  settings: Record<string, unknown>,
  layers: unknown[] | null,
) {
  const context = await browser.newContext({ viewport: { width: 800, height: 600 } })
  await context.addInitScript(
    ({ settings }) => localStorage.setItem('bd2.settings', JSON.stringify(settings)),
    { settings: { ...DEFAULT_SETTINGS, ...settings } },
  )
  await context.route('**/game/episode0.json', async (route) => {
    const response = await route.fetch()
    const episode: Episode = await response.json()
    const room = episode.rooms[episode.start]
    room.mode = 1
    room.ambient = [255, 255, 255]
    room.lights = []
    room.enemies = []
    room.hazards = {}
    room.messages = []
    room.items = []
    delete room.hiddenItems
    room.clear = 0
    if (layers) {
      // Feed the legacy renderer real cage pixels even when testing with v6 textures.
      if (room.water !== undefined) {
        const images = { tile172: 'tile170', tile97: 'tile172', tile173: 'tile171' }
        for (const [legacy, current] of Object.entries(images)) {
          await context.route('**/game/' + legacy + '.png*', async (route) => {
            const response = await context.request.get(url + 'game/' + current + '.png')
            await route.fulfill({ response })
          })
        }
        delete room.water
      }
      room.layers = layers as Room['layers']
    }
    await route.fulfill({ response, json: episode })
  })
  const page = await context.newPage()
  await page.goto(url + '?episode=1&hero=1')
  await expect(page.locator('canvas')).toHaveAttribute('data-room', '965')
  await expect(page.locator('#loading')).toBeHidden()
  await page.waitForTimeout(100)
  const samples = await page.locator('canvas').evaluate((element, points) => {
    const ctx = (element as HTMLCanvasElement).getContext('2d')!
    const result: Record<string, number[]> = {}
    for (const point of points) {
      result[point.name] = Array.from(ctx.getImageData(point.x - 6, point.y - 6, 12, 12).data)
    }
    return result
  }, PARENT_SAMPLES)
  await context.close()
  return samples
}

test('parent mode hides legacy cages and future terrific metadata without hiding normal scenery', async ({
  browser,
}) => {
  const settings = { detail: 2, parentMode: false }
  const baseline = await sampleRoom(browser, settings, [])
  const normal = await sampleRoom(browser, settings, PARENT_LAYERS)
  const parent = await sampleRoom(browser, { ...settings, parentMode: true }, PARENT_LAYERS)
  for (const name of ['legacy172', 'legacy97', 'legacy173', 'name', 'terrific']) {
    expect(normal[name]).not.toEqual(baseline[name])
    expect(parent[name]).toEqual(baseline[name])
  }
  expect(normal.tree).not.toEqual(baseline.tree)
  expect(parent.tree).toEqual(normal.tree)
})

test('detail levels change room lighting granularity and parent mode brightens ambient light', async ({
  browser,
}) => {
  const sampleLighting = async (detail: 0 | 1 | 2, parentMode = false) => {
    const context = await browser.newContext({ viewport: { width: 800, height: 600 } })
    await context.addInitScript(
      ({ settings }) => {
        localStorage.setItem(
          'bd2.settings',
          JSON.stringify({ ...settings, keys: undefined }),
        )
        const value = JSON.parse(localStorage.getItem('bd2.settings')!)
        delete value.keys
        localStorage.setItem('bd2.settings', JSON.stringify(value))
      },
      { settings: { ...DEFAULT_SETTINGS, detail, parentMode } },
    )
    await context.route('**/game/episode0.json', async (route) => {
      const response = await route.fetch()
      const episode: Episode = await response.json()
      for (const room of Object.values(episode.rooms)) {
        room.layers = []
        room.enemies = []
        room.hazards = {}
        room.messages = []
        room.items = []
        delete room.hiddenItems
        room.clear = 0
      }
      await route.fulfill({ response, json: episode })
    })
    const page = await context.newPage()
    await page.goto(url + '?episode=1&hero=1')
    await expect(page.locator('canvas')).toHaveAttribute('data-room', '965')
    await expect(page.locator('#loading')).toBeHidden()
    await page.waitForTimeout(100)
    const pixels = await page.locator('canvas').evaluate((element) => {
      const data = (element as HTMLCanvasElement)
        .getContext('2d')!
        .getImageData(0, 0, 800, 480).data
      const values: number[] = []
      for (let y = 40; y < 470; y += 30) {
        for (let x = 40; x < 780; x += 30) {
          const i = (y * 800 + x) * 4
          values.push(data[i], data[i + 1], data[i + 2])
        }
      }
      return values
    })
    await context.close()
    return pixels
  }
  const low = await sampleLighting(0)
  const medium = await sampleLighting(1)
  const high = await sampleLighting(2)
  expect(low).not.toEqual(medium)
  expect(medium).not.toEqual(high)
  expect(low).not.toEqual(high)
  const brighter = await sampleLighting(2, true)
  expect(brighter).not.toEqual(high)
  const average = (values: number[]) =>
    values.reduce((sum, value) => sum + value, 0) / values.length
  expect(average(brighter)).toBeGreaterThan(average(high))
})

test('game over opens top scores, saves a typed name and returns to the menu', async ({
  page,
}) => {
  test.setTimeout(30000)
  const errors: string[] = []
  const started: { episode: number; startScore: number }[] = []
  const submitted: { name: string; score: number; token: string }[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.route('**/api/scores/start', async (route) => {
    started.push(route.request().postDataJSON() as { episode: number; startScore: number })
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ token: 'test-token' }),
    })
  })
  await page.route('**/api/scores', async (route) => {
    const entry = route.request().postDataJSON() as {
      name: string
      score: number
      token: string
    }
    submitted.push(entry)
    await route.fulfill({
      status: 201,
      contentType: 'application/json',
      body: JSON.stringify({
        ok: true,
        entry: { name: entry.name, score: entry.score, date: new Date().toISOString(), rank: 38 },
      }),
    })
  })
  await page.addInitScript(
    ({ key, save }) => localStorage.setItem(key, JSON.stringify(save)),
    { key: 'bd2.save.1', save: baseSave({ score: 5000 }) },
  )
  await page.route('**/game/episode0.json', async (route) => {
    const response = await route.fetch()
    const episode: Episode = await response.json()
    episode.portals = []
    episode.keys = 0
    for (const room of Object.values(episode.rooms)) {
      room.enemies = []
      room.items = []
      room.messages = []
      room.hazards = {}
      room.clear = 0
      delete room.hiddenItems
    }
    const start = episode.rooms[episode.start]
    start.hazards = { [22 * 50 + 24]: 2000 }
    await route.fulfill({ response, json: episode })
  })
  await page.goto(url)
  await openMenu(page)
  const canvas = page.locator('canvas')
  await page.keyboard.press('l')
  await page.keyboard.press('Enter')
  await expect(canvas).toHaveAttribute('data-screen', 'gameover', { timeout: 12000 })
  expect(started.at(-1)).toEqual({ episode: 0, startScore: 5000 })
  await waitForInput(page)
  await page.keyboard.press('Escape')
  await expect(canvas).toHaveAttribute('data-screen', 'gameover')
  await page.keyboard.press('Enter')
  await expect(canvas).toHaveAttribute('data-screen', 'scores')
  await page.keyboard.type('Dax')
  await page.waitForTimeout(650)
  await page.keyboard.press('Enter')
  await expect
    .poll(() => page.evaluate((key) => localStorage.getItem(key), SCORES_KEY))
    .not.toBeNull()
  const scores = JSON.parse(
    (await page.evaluate((key) => localStorage.getItem(key), SCORES_KEY))!,
  ) as { name: string; score: number }[]
  expect(scores).toHaveLength(SCORE_SLOTS)
  expect(scores.map((entry) => entry.score)).toEqual([
    20000, 18000, 16000, 14000, 12000, 10000, 8000, 6000, 5000, 4000,
  ])
  expect(scores[8]).toEqual({ name: 'Dax', score: 5000 })
  await expect.poll(() => submitted).toEqual([
    { name: 'Dax', score: 5000, token: 'test-token' },
  ])
  await page.waitForTimeout(150)
  await page.keyboard.press('Enter')
  await expect(canvas).toHaveAttribute('data-screen', 'menu')
  await expect(canvas).toHaveAttribute('data-menu', 'new')
  expect(errors).toEqual([])
})

test('pause menu returns, opens options, saves and loads from the parchment dialogs', async ({
  page,
}) => {
  test.setTimeout(30000)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(url + '?episode=1&hero=1')
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-room', '965')

  await page.keyboard.press('Escape')
  await expect(canvas).toHaveAttribute('data-screen', 'exit')
  await waitForInput(page)
  await page.keyboard.press('Enter')
  await expect(canvas).not.toHaveAttribute('data-screen')

  await page.keyboard.press('Escape')
  await expect(canvas).toHaveAttribute('data-screen', 'exit')
  await waitForInput(page)
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(canvas).toHaveAttribute('data-screen', 'options')
  await waitForInput(page)
  await page.keyboard.press('Escape')
  await expect(canvas).toHaveAttribute('data-screen', 'exit')
  await waitForInput(page)
  await page.keyboard.press('Escape')
  await expect(canvas).not.toHaveAttribute('data-screen')

  await page.keyboard.press('Escape')
  await expect(canvas).toHaveAttribute('data-screen', 'exit')
  await waitForInput(page)
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(canvas).toHaveAttribute('data-screen', 'exit')
  await waitForInput(page)
  await page.keyboard.press('Enter')
  await expect(canvas).not.toHaveAttribute('data-screen')
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('bd2.save.1')))
    .not.toBeNull()
  const saved = JSON.parse((await page.evaluate(() => localStorage.getItem('bd2.save.1')))!)

  await page.keyboard.down('ArrowRight')
  await page.waitForTimeout(350)
  await page.keyboard.up('ArrowRight')
  await page.waitForTimeout(80)
  await page.keyboard.press('Escape')
  await expect(canvas).toHaveAttribute('data-screen', 'exit')
  await waitForInput(page)
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await waitForInput(page)
  await page.keyboard.press('Enter')
  await expect(page.locator('#loading')).toBeHidden({ timeout: 12000 })
  await expect(canvas).toHaveAttribute('data-room', '965')
  await page.waitForTimeout(100)

  await page.keyboard.press('Escape')
  await waitForInput(page)
  await page.keyboard.press('s')
  await waitForInput(page)
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(canvas).not.toHaveAttribute('data-screen')
  const reloaded = JSON.parse((await page.evaluate(() => localStorage.getItem('bd2.save.2')))!)
  expect(reloaded.heroX).toBe(saved.heroX)
  expect(reloaded.score).toBe(saved.score)
  expect(errors).toEqual([])
})

test('gamepad navigates menus, toggles the map, moves and pauses', async ({ page }) => {
  test.setTimeout(30000)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.addInitScript(() => {
    if (!localStorage.getItem('bd2.settings')) {
      localStorage.setItem(
        'bd2.settings',
        JSON.stringify({
          musicVolume: 20,
          soundVolume: 40,
          detail: 2,
          parentMode: false,
          gamepad: true,
          keys: {
            left: 'ArrowLeft',
            right: 'ArrowRight',
            up: 'ArrowUp',
            down: 'ArrowDown',
            jump: 'Space',
            fire: 'ControlLeft',
            next: 'KeyZ',
            map: 'Tab',
          },
        }),
      )
    }
    const pad = {
      index: 0,
      id: 'Playwright Pad',
      connected: true,
      mapping: 'standard',
      buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0, touched: false })),
      axes: [0, 0, 0, 0],
    }
    ;(window as unknown as { __pad: typeof pad }).__pad = pad
    Object.defineProperty(navigator, 'getGamepads', {
      configurable: true,
      value: () => [pad],
    })
  })
  const tap = async (button: number, ms = 75) => {
    await page.evaluate((index) => {
      const pad = (window as unknown as { __pad: { buttons: { pressed: boolean; value: number }[] } }).__pad
      pad.buttons[index].pressed = true
      pad.buttons[index].value = 1
    }, button)
    await page.waitForTimeout(ms)
    await page.evaluate((index) => {
      const pad = (window as unknown as { __pad: { buttons: { pressed: boolean; value: number }[] } }).__pad
      pad.buttons[index].pressed = false
      pad.buttons[index].value = 0
    }, button)
    await page.waitForTimeout(180)
  }
  const hold = async (button: number, ms: number) => {
    await page.evaluate((index) => {
      const pad = (window as unknown as { __pad: { buttons: { pressed: boolean; value: number }[] } }).__pad
      pad.buttons[index].pressed = true
      pad.buttons[index].value = 1
    }, button)
    await page.waitForTimeout(ms)
    await page.evaluate((index) => {
      const pad = (window as unknown as { __pad: { buttons: { pressed: boolean; value: number }[] } }).__pad
      pad.buttons[index].pressed = false
      pad.buttons[index].value = 0
    }, button)
    await page.waitForTimeout(180)
  }

  await page.goto(url)
  await openMenu(page)
  const canvas = page.locator('canvas')
  await expect.poll(() => page.evaluate(() => document.hasFocus())).toBe(true)
  await page.waitForTimeout(180)

  await tap(13) // d-pad down -> Load game
  await tap(0) // A -> Load sub-menu
  await expect(canvas).toHaveAttribute('data-menu-load', 'true')
  await tap(1) // B -> cancel load sub-menu
  await expect(canvas).not.toHaveAttribute('data-menu-load')
  await tap(0) // A -> Begin play
  await expect(canvas).toHaveAttribute('data-screen', 'episodes')
  await tap(15) // right -> second hero
  await tap(0) // confirm hero
  await tap(0) // start first episode
  await expect(page).toHaveURL(/episode=1&hero=2/)
  await expect(canvas).toHaveAttribute('data-episode', 'Forest2', { timeout: 12000 })
  await expect(canvas).toHaveAttribute('data-room', '965')
  await expect(page.locator('#loading')).toBeHidden()
  await page.waitForTimeout(200)

  await hold(15, 350) // d-pad right
  await tap(8) // View -> map
  await expect(canvas).toHaveAttribute('data-screen', 'map')
  await tap(8) // View -> close map
  await expect(canvas).not.toHaveAttribute('data-screen')
  await tap(1) // B -> pause/exit menu
  await expect(canvas).toHaveAttribute('data-screen', 'exit')
  await tap(1) // B -> resume
  await expect(canvas).not.toHaveAttribute('data-screen')

  await tap(1)
  await expect(canvas).toHaveAttribute('data-screen', 'exit')
  await page.keyboard.press('s')
  await waitForInput(page)
  await page.keyboard.press('Enter')
  await expect(canvas).not.toHaveAttribute('data-screen')
  const saved = JSON.parse((await page.evaluate(() => localStorage.getItem('bd2.save.1')))!)
  expect(saved.heroX).toBeGreaterThan(395)
  expect(saved.hero).toBe(2)
  expect(errors).toEqual([])
})

test('last episode shows the ending, then opens scores and returns to the main menu', async ({
  page,
}) => {
  test.setTimeout(40000)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.route('**/game/episode25.json', async (route) => {
    const response = await route.fetch()
    const episode: Episode = await response.json()
    episode.keys = 0
    episode.portals = []
    for (const room of Object.values(episode.rooms)) {
      room.enemies = []
      room.items = []
      room.messages = []
      room.hazards = {}
      room.clear = 0
      delete room.hiddenItems
    }
    const start = episode.rooms[episode.start]
    start.clear = 1
    await route.fulfill({ response, json: episode })
  })
  await page.goto(url + '?episode=26&hero=1')
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-room')
  await page.evaluate(() =>
    localStorage.setItem(
      'bd2.carryover',
      JSON.stringify({ from: 24, to: 25, hero: 1, belt: [], owned: [] }),
    ),
  )
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('bd2.completed')), { timeout: 25000 })
    .toBe('["29-05-2004new6"]')
  await expect(canvas).toHaveAttribute('data-screen', 'completed')
  const completedTrader = await sampleRegionHashes(
    page,
    { x: 380, y: 376, width: 66, height: 84 },
    12,
    100,
  )
  expect(completedTrader.size).toBeGreaterThan(1)
  await expect(canvas).toHaveAttribute('data-screen', 'completed')
  expect(await page.evaluate(() => localStorage.getItem('bd2.carryover'))).toBeNull()

  await page.keyboard.press('Enter')
  await expect(canvas).toHaveAttribute('data-screen', 'ending')
  const endingCharacters = await sampleRegionHashes(
    page,
    { x: 250, y: 499, width: 196, height: 84 },
    10,
    100,
  )
  expect(endingCharacters.size).toBeGreaterThan(1)
  await page.waitForTimeout(300)
  await page.keyboard.press('Escape')
  await expect(canvas).toHaveAttribute('data-screen', 'scores')
  await page.waitForTimeout(300)
  await page.keyboard.press('Enter')
  await expect(canvas).toHaveAttribute('data-screen', 'menu')
  await expect(canvas).toHaveAttribute('data-menu', 'new')
  expect(errors).toEqual([])
})

test('option key names and bindable scancodes match the original table', () => {
  expect(KEY_NAMES.Comma).toBe(', L')
  expect(KEY_NAMES.NumpadDivide).toBe('/')
  expect(KEY_NAMES.Backslash).toBe('SLASH')
  expect(KEY_NAMES.Pause).toBe('PAUSE')
  expect(KEY_NAMES.NumLock).toBe('NUM')
  expect(KEY_NAMES.ScrollLock).toBe('SCROLL')
  expect(KEY_NAMES.IntlBackslash).toBe('OEM102')
  expect(KEY_NAMES.PrintScreen).toBe('SysReq')
  expect(canBind('KeyF')).toBe(true)
  expect(canBind('NumpadDivide')).toBe(true)
  expect(canBind('Pause')).toBe(false)
  expect(canBind('MetaLeft')).toBe(false)
})
