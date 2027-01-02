import type { Episode } from '../web/world'
import { expect, test as base, type Page } from '@playwright/test'

export { expect, type Page } from '@playwright/test'

export async function waitForInput(page: Page, ms = 400) {
  await page.waitForTimeout(ms)
}

type KeyRepeatWindow = Window & { __keyRepeats?: Map<string, number> }

export async function holdKey(page: Page, code: string) {
  await page.keyboard.down(code)
  await page.evaluate((code) => {
    const repeatWindow = window as KeyRepeatWindow
    const repeats = (repeatWindow.__keyRepeats ??= new Map())
    window.clearInterval(repeats.get(code))
    repeats.set(
      code,
      window.setInterval(() => {
        window.dispatchEvent(new KeyboardEvent('keydown', { code, repeat: true }))
      }, 50),
    )
  }, code)
}

export async function releaseKey(page: Page, code: string) {
  await page.evaluate((code) => {
    const repeatWindow = window as KeyRepeatWindow
    window.clearInterval(repeatWindow.__keyRepeats?.get(code))
    repeatWindow.__keyRepeats?.delete(code)
  }, code)
  await page.keyboard.up(code)
}

export async function captureGame(page: Page) {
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

export async function addGamepad(page: Page) {
  await page.addInitScript((key) => {
    localStorage.setItem(
      key,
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
    const pad = {
      index: 0,
      id: 'Playwright Pad',
      connected: true,
      mapping: 'standard',
      buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0, touched: false })),
      axes: [0, 0, 0, 0],
    }
    ;(window as any).__pad = pad
    Object.defineProperty(navigator, 'getGamepads', {
      configurable: true,
      value: () => [pad],
    })
  }, 'bd2.settings')
}

export async function editMoonWalk(page: Page, edit: (level: Episode) => void) {
  await page.route('**/game/episode0.json', async (route) => {
    const response = await route.fetch()
    const level: Episode = await response.json()
    edit(level)
    await route.fulfill({ response, json: level })
  })
}

export async function startOnStairs(page: Page) {
  await editMoonWalk(page, (level) => {
    const room = level.rooms[level.start]
    room.enemies = []
    room.items = []
    room.messages = []
    level.portals = []
    level.player = [168, 399]
    room.grid = Array.from({ length: 35 }, (_, y) => {
      if (y >= 25) return '#'.repeat(50)
      if (y < 18) return '.'.repeat(50)
      const x = 10 + 24 - y
      return '.'.repeat(x) + 'H' + '.'.repeat(49 - x)
    })
  })
}

export async function openMenu(page: Page) {
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-screen', /^(title|menu)$/)
  if ((await canvas.getAttribute('data-screen')) === 'title') {
    await page.keyboard.press('Enter')
    await expect(canvas).toHaveAttribute('data-screen', 'menu')
  }
  await expect(canvas).toHaveAttribute('data-menu', 'new')
  await waitForInput(page)
}

export const test = base.extend({
  page: async ({ page }, use) => {
    await page.route('**/api/**', async (route) => {
      const { pathname } = new URL(route.request().url())
      if (pathname.endsWith('/api/scores/start')) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ token: 'test-token', maxScore: 690000 }),
        })
        return
      }
      if (pathname.endsWith('/api/stats')) {
        if (route.request().method() === 'POST') {
          await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({ ok: true }),
          })
          return
        }
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            players: 0,
            submissions: 0,
            totalScore: 0,
            averageScore: 0,
            bestScore: 0,
            firstSubmission: null,
            lastSubmission: null,
            episodes: [],
            lifetime: {
              players: 0,
              playMs: 0,
              dwarfMs: [0, 0],
              kills: 0,
              dwarfKills: [0, 0],
              killsByEnemy: {},
              dwarfEpisodesCompleted: [0, 0],
              bossKills: 0,
              episodesCompleted: 0,
              completedEpisodes: {},
              deaths: 0,
              deathsByCause: {},
              gameOvers: 0,
              roomsVisited: 0,
              itemsCollected: 0,
              keysCollected: 0,
              coinsCollected: 0,
              potionsUsed: 0,
              blocksBroken: 0,
              secretGems: 0,
              shopPurchases: 0,
              purchasedItems: {},
              goldSpent: 0,
              moneyGambled: 0,
              moneyWon: 0,
              bestScore: 0,
            },
          }),
        })
        return
      }
      if (pathname.endsWith('/api/scores')) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            board: [],
            recent: [],
            stats: { boardSize: 100, seeded: 0, live: 0, recent: 0, updated: null },
          }),
        })
        return
      }
      await route.continue()
    })
    await use(page)
  },
})
