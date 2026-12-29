import { expect, openMenu, test, type Page } from './fixtures'
import { cursorFrame } from '../web/cursor'

const url = process.env.GAME_URL || 'http://127.0.0.1:8082/'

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

test('cursor frames wait for their idle threshold and loop through the sheet', () => {
  expect(cursorFrame(0, 31, 18)).toBe(0)
  expect(cursorFrame(31 * 16 - 1, 31, 18)).toBe(0)
  expect(cursorFrame(31 * 16, 31, 18)).toBe(0)
  expect(cursorFrame(31 * 16 + 69, 31, 18)).toBe(0)
  expect(cursorFrame(31 * 16 + 70, 31, 18)).toBe(1)
  expect(cursorFrame(31 * 16 + 70 * 17, 31, 18)).toBe(17)
  expect(cursorFrame(31 * 16 + 70 * 18, 31, 18)).toBe(0)
  expect(cursorFrame(21 * 16 + 2999, 21, 16, 3000)).toBe(0)
  expect(cursorFrame(21 * 16 + 3000, 21, 16, 3000)).toBe(1)
  expect(cursorFrame(21 * 16 + 3000 + 70 * 14, 21, 16, 3000)).toBe(15)
  expect(cursorFrame(21 * 16 + 3000 + 70 * 15, 21, 16, 3000)).toBe(0)
})

test('menu and exit cursors animate only after their original idle delays', async ({ page }) => {
  await page.addInitScript(() => {
    let phaser
    Object.defineProperty(window, 'Phaser', {
      configurable: true,
      get: () => phaser,
      set: (value) => {
        phaser = value
        if (value?.Game && !value.Game.__bd2Captured) {
          const Original = value.Game
          function CapturedGame(...args) {
            const game = new Original(...args)
            window.__bd2game = game
            return game
          }
          CapturedGame.prototype = Original.prototype
          Object.setPrototypeOf(CapturedGame, Original)
          CapturedGame.__bd2Captured = true
          value.Game = CapturedGame
        }
      },
    })
  })
  await page.goto(url)
  await openMenu(page)
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-screen', 'menu')
  const frame = await page.evaluate(() => {
    const state = window.__bd2game.scene.scenes[0]
    state.cursorIdleAt = state.time.now
    state.redrawOverlay()
    return state.activeCursorFrame()
  })
  expect(frame).toBe(0)

  const hashes = new Set<number>()
  for (let i = 0; i < 8; i++) {
    hashes.add(await regionHash(page, 215, 250, 90, 80))
    await page.waitForTimeout(100)
  }
  expect(hashes.size).toBeGreaterThan(1)

  const frames = await page.evaluate(() => {
    const state = window.__bd2game.scene.scenes[0]
    const now = state.time.now
    const frameAt = (screen: string, idle: number, step: number, hero = false) => {
      state.screen = screen
      state.episodeHeroStep = hero
      const first = hero ? 3000 : 70
      state.cursorIdleAt = now - (idle * 16 + first + 70 * (step - 1))
      return state.activeCursorFrame()
    }
    return {
      menu: frameAt('menu', 31, 2),
      hero: frameAt('episodes', 21, 3, true),
      hold: (() => {
        state.screen = 'episodes'
        state.episodeHeroStep = true
        state.cursorIdleAt = now - (21 * 16 + 2999)
        return state.activeCursorFrame()
      })(),
      list: frameAt('episodes', 31, 4),
      options: frameAt('options', 31, 5),
      exit: frameAt('exit', 121, 6),
    }
  })
  expect(frames).toEqual({ menu: 2, hero: 3, hold: 0, list: 4, options: 5, exit: 6 })
})
