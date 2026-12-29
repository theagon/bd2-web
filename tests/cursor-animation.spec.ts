import { expect, openMenu, test, type Page } from './fixtures'
import { CursorAnimator } from '../web/cursor'
import { TimelinePlayer } from '../web/timeline'

const url = process.env.GAME_URL || 'http://127.0.0.1:8082/'

async function captureGame(page: Page) {
  await page.addInitScript(() => {
    let phaser: any
    Object.defineProperty(window, 'Phaser', {
      configurable: true,
      get: () => phaser,
      set: (value) => {
        phaser = value
        if (value?.Game && !value.Game.__bd2Captured) {
          const Original = value.Game
          function CapturedGame(...args: unknown[]) {
            const game = new Original(...args)
            ;(window as any).__bd2game = game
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
}

test('cursor animators free-run on ticks and quantize frame holds', () => {
  const right = new CursorAnimator(18)
  right.update(10)
  for (let delta = 1; delta <= 4; delta++) {
    right.update(10 + delta)
    expect(right.frame).toBe(0)
  }
  right.update(15)
  expect(right.frame).toBe(1)
  expect(right.frame).toBe(1)
  const cycle = new CursorAnimator(18)
  cycle.update(0)
  let tick = 0
  for (let step = 0; step < 90; step++) {
    tick++
    cycle.update(tick)
    if (step < 89) expect(cycle.frame).toBe(Math.floor((step + 1) / 5) % 18)
    else expect(cycle.frame).toBe(0)
  }

  const up = new CursorAnimator(16, 3000)
  up.update(100)
  for (let delta = 1; delta <= 187; delta++) {
    up.update(100 + delta)
    expect(up.frame).toBe(0)
  }
  up.update(288)
  expect(up.frame).toBe(1)

  const left = new CursorAnimator(18, 1500)
  left.update(500)
  for (let delta = 1; delta <= 93; delta++) {
    left.update(500 + delta)
    expect(left.frame).toBe(0)
  }
  left.update(594)
  expect(left.frame).toBe(1)
})

test('timeline holds quantize to 16 ms ticks and advance at most one frame per tick', () => {
  const slow = new TimelinePlayer()
  slow.play([
    [0, 100, ''],
    [1, 100, ''],
  ])
  for (let tick = 0; tick < 6; tick++) {
    slow.advance()
    expect(slow.frame).toBe(0)
  }
  slow.advance()
  expect(slow.frame).toBe(1)

  const ask = new TimelinePlayer()
  ask.play(
    [
      [2, 60, ''],
      [3, 60, ''],
    ],
    [
      [8, 100, ''],
      [9, 100, ''],
    ],
  )
  for (let tick = 0; tick < 3; tick++) {
    ask.advance()
    expect(ask.frame).toBe(2)
  }
  ask.advance()
  expect(ask.frame).toBe(3)
  for (let tick = 0; tick < 3; tick++) {
    ask.advance()
    expect(ask.frame).toBe(3)
  }
  ask.advance()
  expect(ask.frame).toBe(8)

  const key = new TimelinePlayer()
  key.play([
    [0, 40, ''],
    [1, 40, ''],
  ])
  key.advance()
  key.advance()
  expect(key.frame).toBe(0)
  key.advance()
  expect(key.frame).toBe(1)

  const instant = new TimelinePlayer()
  instant.play([
    [0, 0, ''],
    [1, 0, ''],
    [2, 0, ''],
  ])
  instant.advance()
  expect(instant.frame).toBe(1)
})

test('menu and episode cursors keep their phase while idle and delay ArrowUp from entry', async ({
  page,
}) => {
  await captureGame(page)
  await page.goto(url)
  await openMenu(page)
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-screen', 'menu')
  const result = await page.evaluate(() => {
    const scene = (window as any).__bd2game.scene.scenes[0]
    const reset = (cursor: any) => {
      cursor.started = false
      cursor.frame = 0
      cursor.lastTick = -1
    }
    reset(scene.menuCursor)
    scene.showScreen('menu')
    for (let i = 0; i < 31; i++) scene.tickScreenStep()
    const idle31 = { shown: scene.activeCursorFrame(), internal: scene.menuCursor.frame }
    scene.tickScreenStep()
    const idle32 = { shown: scene.activeCursorFrame(), internal: scene.menuCursor.frame }
    scene.resetCursorIdle()
    const resetFrame = scene.activeCursorFrame()
    for (let i = 0; i < 32; i++) scene.tickScreenStep()
    const resumed = { shown: scene.activeCursorFrame(), internal: scene.menuCursor.frame }

    reset(scene.episodeUpCursor)
    scene.episodeHeroStep = true
    scene.showScreen('episodes')
    for (let i = 0; i < 188; i++) scene.tickScreenStep()
    const hero188 = { shown: scene.activeCursorFrame(), internal: scene.episodeUpCursor.frame }
    scene.tickScreenStep()
    const hero189 = { shown: scene.activeCursorFrame(), internal: scene.episodeUpCursor.frame }
    return { idle31, idle32, resetFrame, resumed, hero188, hero189 }
  })
  expect(result.idle31).toEqual({ shown: 0, internal: 6 })
  expect(result.idle32).toEqual({ shown: 6, internal: 6 })
  expect(result.resetFrame).toBe(0)
  expect(result.resumed.internal).toBeGreaterThan(1)
  expect(result.resumed.shown).toBe(result.resumed.internal)
  expect(result.hero188).toEqual({ shown: 0, internal: 0 })
  expect(result.hero189).toEqual({ shown: 1, internal: 1 })
})
