import { expect, openMenu, test, type Page } from './fixtures'
import { FALLBACK_MUSIC_LOOPS, musicFadeGain, musicLoopStart } from '../web/music'
import type { Episode, World } from '../web/world'

const url = process.env.GAME_URL || 'http://127.0.0.1:8082/'

async function fakeAudio(page: Page) {
  await page.addInitScript(() => {
    const starts: { src: string; at: number }[] = []
    const audios: unknown[] = []
    ;(window as unknown as { __musicStarts: typeof starts }).__musicStarts = starts
    ;(window as unknown as { __musicAudios: typeof audios }).__musicAudios = audios
    const Native = window.Audio
    class FakeAudio extends Native {
      loop = false
      volume = 1
      currentTime = 0
      __paused = true
      srcValue: string
      constructor(src?: string) {
        super()
        this.srcValue = src ?? ''
        const self = this
        Object.defineProperty(this, 'src', {
          configurable: true,
          get: () => self.srcValue,
          set: (value: string) => {
            self.srcValue = String(value)
          },
        })
        audios.push(this)
      }
      play() {
        this.__paused = false
        starts.push({ src: this.src, at: performance.now() })
        document.body.dataset.track = this.src
        this.dispatchEvent(new Event('playing'))
        return Promise.resolve()
      }
      pause() {
        this.__paused = true
      }
    }
    Object.defineProperty(window, 'Audio', {
      configurable: true,
      writable: true,
      value: FakeAudio,
    })
  })
}

async function captureGame(page: Page) {
  await page.addInitScript(() => {
    let phaser: typeof Phaser | undefined
    Object.defineProperty(window, 'Phaser', {
      configurable: true,
      get: () => phaser,
      set: (value) => {
        phaser = value
        const Original = value?.Game
        if (!Original || (Original as { __bd2Captured?: boolean }).__bd2Captured) return
        function CapturedGame(this: unknown, ...args: ConstructorParameters<typeof Original>) {
          const game = new Original(...args)
          ;(window as unknown as { __bd2game?: unknown }).__bd2game = game
          return game
        }
        CapturedGame.prototype = Original.prototype
        Object.setPrototypeOf(CapturedGame, Original)
        ;(CapturedGame as { __bd2Captured?: boolean }).__bd2Captured = true
        value.Game = CapturedGame as typeof Original
      },
    })
  })
}

async function routeEpisodePlaylist(page: Page, playlist: [string, number][]) {
  await page.route('**/game/episode0.json', async (route) => {
    const response = await route.fetch()
    const episode: Episode = await response.json()
    episode.playlist = playlist
    await route.fulfill({ response, json: episode })
  })
}

test('music loop metadata exposes the reference loop starts', () => {
  expect(FALLBACK_MUSIC_LOOPS).toEqual({
    bonus2: 20.48,
    bonus3: 14,
    dark1: 28.16,
    winter1: 5.12,
  })
  expect(musicLoopStart('heaven')).toBe(0)
  expect(musicLoopStart('Bonus2')).toBe(20.48)
  expect(musicLoopStart('dark1', { dark1: { loopStart: 5 } })).toBe(5)
  expect(musicLoopStart('bonus3', { dark1: { loopStart: 5 } })).toBe(14)
})

test('tracks with an intro loop back to loopStart instead of zero', async ({ page }) => {
  await fakeAudio(page)
  await routeEpisodePlaylist(page, [['bonus2', 180]])
  await page.goto(url + '?episode=1&hero=1')
  await expect(page.locator('canvas')).toHaveAttribute('data-room', '965')
  await page.keyboard.press('Shift')
  await expect(page.locator('body')).toHaveAttribute('data-track', /bonus2\.ogg/)
  const state = await page.evaluate(() => {
    const audios = (
      window as unknown as {
        __musicAudios: { loop: boolean; currentTime: number; dispatchEvent(event: Event): boolean }[]
      }
    ).__musicAudios
    const audio = audios.at(-1)!
    const starts = (window as unknown as { __musicStarts: unknown[] }).__musicStarts
    const before = starts.length
    audio.dispatchEvent(new Event('ended'))
    return {
      loop: audio.loop,
      currentTime: audio.currentTime,
      starts: starts.length - before,
    }
  })
  expect(state).toEqual({ loop: false, currentTime: 20.48, starts: 1 })
})

test('music fades run on fixed ticks on overlay screens at high refresh rates', async ({
  page,
}) => {
  await fakeAudio(page)
  await page.addInitScript(() => {
    window.requestAnimationFrame = (callback) =>
      window.setTimeout(() => callback(performance.now()), 4)
    window.cancelAnimationFrame = (id) => window.clearTimeout(id)
  })
  await page.route('**/game/world.json', async (route) => {
    const response = await route.fetch()
    const world: World = await response.json()
    world.menuPlaylist = [
      ['heaven', 0.1],
      ['forest2', 0.1],
    ]
    await route.fulfill({ response, json: world })
  })
  await page.goto(url)
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-screen', 'title')
  await page.keyboard.press('Enter')
  await expect(canvas).toHaveAttribute('data-screen', 'menu')
  await expect(page.locator('body')).toHaveAttribute('data-track', /heaven\.ogg/)
  await page.waitForTimeout(180)
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(canvas).toHaveAttribute('data-screen', 'options')
  await expect
    .poll(
      () =>
        page.evaluate(
          () => (window as unknown as { __musicStarts: unknown[] }).__musicStarts.length,
        ),
      { timeout: 4000 },
    )
    .toBeGreaterThanOrEqual(2)
  const elapsed = await page.evaluate(() => {
    const starts = (
      window as unknown as { __musicStarts: { src: string; at: number }[] }
    ).__musicStarts
    return {
      delta: starts[1].at - starts[0].at,
      track: starts[1].src,
      screen: document.querySelector('canvas')?.getAttribute('data-screen'),
    }
  })
  expect(elapsed.track).toMatch(/forest2\.ogg/)
  expect(elapsed.delta).toBeGreaterThanOrEqual(1400)
  expect(elapsed.delta).toBeLessThan(3000)
  expect(elapsed.screen).toBe('options')
})

test('loading a save from the menu switches to the episode playlist from track zero', async ({
  page,
}) => {
  await fakeAudio(page)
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
        score: 0,
        lives: 1,
        hp: 100,
        keys: 0,
        belt: [{ name: 'bt_charge', level: 1, ammo: 500, item: false }],
        visited: ['5_12'],
        keysLeft: [],
        taken: [],
      }),
    )
  })
  await page.goto(url)
  await openMenu(page)
  const canvas = page.locator('canvas')
  await expect(page.locator('body')).toHaveAttribute('data-track', /mines2\.ogg/)

  const loadFromMenu = async () => {
    await page.waitForTimeout(180)
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    await page.keyboard.press('Enter')
    await expect(canvas).not.toHaveAttribute('data-menu', 'new')
    await expect(canvas).toHaveAttribute('data-room', '965')
    await expect(page.locator('body')).toHaveAttribute('data-track', /heaven\.ogg/)
  }

  await loadFromMenu()
  await page.keyboard.press('Escape')
  await expect(canvas).toHaveAttribute('data-screen', 'exit')
  await page.waitForTimeout(180)
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(canvas).toHaveAttribute('data-screen', 'scores')
  await expect(page.locator('body')).toHaveAttribute('data-track', /mines2\.ogg/, {
    timeout: 5000,
  })
  await page.waitForTimeout(150)
  await page.keyboard.press('Enter')
  await expect(canvas).toHaveAttribute('data-screen', 'menu')
  await loadFromMenu()

  const heavenCount = await page.evaluate(
    () =>
      (
        window as unknown as { __musicAudios: { src: string }[] }
      ).__musicAudios.filter((audio) => /heaven\.ogg/.test(audio.src)).length,
  )
  expect(heavenCount).toBeGreaterThanOrEqual(2)
})

test('help loops the shop theme and fades back to a fresh menu playlist', async ({ page }) => {
  await fakeAudio(page)
  await page.goto(url)
  await openMenu(page)
  const canvas = page.locator('canvas')
  await expect(page.locator('body')).toHaveAttribute('data-track', /mines2\.ogg/)
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(canvas).toHaveAttribute('data-screen', 'help', { timeout: 12000 })
  await expect(page.locator('body')).toHaveAttribute('data-track', /shop\.ogg/)
  await page.waitForTimeout(250)
  await page.evaluate(() => {
    const audios = (
      window as unknown as { __musicAudios: { src: string; currentTime: number }[] }
    ).__musicAudios
    const shop = [...audios].reverse().find((audio) => /shop\.ogg/.test(audio.src))!
    shop.currentTime = 42
  })
  await page.keyboard.press('Escape')
  await expect(canvas).toHaveAttribute('data-screen', 'menu')
  await page.waitForTimeout(150)
  await expect(page.locator('body')).toHaveAttribute('data-track', /shop\.ogg/)
  await expect(page.locator('body')).toHaveAttribute('data-track', /mines2\.ogg/, {
    timeout: 4000,
  })
  const menu = await page.evaluate(() => {
    const audios = (
      window as unknown as {
        __musicAudios: { src: string; currentTime: number; __paused: boolean }[]
      }
    ).__musicAudios
    const mines = audios.filter((audio) => /mines2\.ogg/.test(audio.src))
    return {
      count: mines.length,
      currentTime: mines.at(-1)!.currentTime,
      oldPaused: mines[0].__paused,
    }
  })
  expect(menu).toEqual({ count: 2, currentTime: 0, oldPaused: true })

  await page.keyboard.press('Enter')
  await expect(canvas).toHaveAttribute('data-screen', 'help', { timeout: 12000 })
  await expect(page.locator('body')).toHaveAttribute('data-track', /shop\.ogg/)
  const shops = await page.evaluate(() => {
    const audios = (
      window as unknown as {
        __musicAudios: { src: string; currentTime: number; __paused: boolean }[]
      }
    ).__musicAudios
    const shop = audios.filter((audio) => /shop\.ogg/.test(audio.src))
    return {
      count: shop.length,
      currentTime: shop.at(-1)!.currentTime,
      firstPaused: shop[0].__paused,
    }
  })
  expect(shops).toEqual({ count: 2, currentTime: 0, firstPaused: true })
})

test('help ambient wave counter persists across help visits', async ({ page }) => {
  await fakeAudio(page)
  await captureGame(page)
  await page.goto(url)
  await openMenu(page)
  await page.evaluate(() => {
    Math.random = () => 0
  })
  const canvas = page.locator('canvas')
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(canvas).toHaveAttribute('data-screen', 'help', { timeout: 12000 })
  await page.waitForTimeout(250)
  const first = await page.evaluate(
    () =>
      (
        window as unknown as { __bd2game: { scene: { scenes: { helpAmbientCount: number }[] } } }
      ).__bd2game.scene.scenes[0].helpAmbientCount,
  )
  expect(first).toBe(1)
  await page.keyboard.press('Escape')
  await expect(canvas).toHaveAttribute('data-screen', 'menu')
  await page.waitForTimeout(180)
  await page.keyboard.press('Enter')
  await expect(canvas).toHaveAttribute('data-screen', 'help', { timeout: 12000 })
  await page.waitForTimeout(250)
  const second = await page.evaluate(
    () =>
      (
        window as unknown as { __bd2game: { scene: { scenes: { helpAmbientCount: number }[] } } }
      ).__bd2game.scene.scenes[0].helpAmbientCount,
  )
  expect(second).toBeGreaterThanOrEqual(2)
})

test('changing sound volume leaves the sound manager master volume alone', async ({ page }) => {
  await captureGame(page)
  await page.addInitScript(() => {
    localStorage.setItem('bd2.settings', JSON.stringify({ soundVolume: 40 }))
  })
  await page.goto(url + '?episode=1&hero=1')
  await expect(page.locator('canvas')).toHaveAttribute('data-room', '965')
  const levels = await page.evaluate(() => {
    const state = (
      window as unknown as {
        __bd2game: {
          scene: {
            scenes: {
              settings: { data: { soundVolume: number } }
              applySettings(): void
              sound: { volume: number }
            }[]
          }
        }
      }
    ).__bd2game.scene.scenes[0]
    state.settings.data.soundVolume = 55
    state.applySettings()
    const changed = state.sound.volume
    state.settings.data.soundVolume = 100
    state.applySettings()
    return { changed, full: state.sound.volume }
  })
  expect(levels).toEqual({ changed: 1, full: 1 })
})


test('music fade gain truncates to whole percentage points', () => {
  expect(musicFadeGain(20, 100)).toBe(0.2)
  expect(musicFadeGain(20, 99)).toBe(0.19)
  expect(musicFadeGain(5, 99)).toBe(0.04)
  expect(musicFadeGain(100, 99)).toBe(0.99)
  expect(musicFadeGain(100, 1)).toBe(0.01)
  expect(musicFadeGain(20, 0)).toBe(0)
})
