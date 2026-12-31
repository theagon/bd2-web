import { expect, test, type Page } from './fixtures'
import { centered, drawText, measureText } from '../web/draw'
import { ResourcePlan } from '../web/plan'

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

test('text measurement rounds sums and alignment uses integer widths', () => {
  const xs: number[] = []
  const make = (width: number) =>
    ({
      font: '',
      textBaseline: '',
      fillStyle: '',
      save() {},
      restore() {},
      measureText() {
        return { width }
      },
      fillText(_text: string, x: number) {
        xs.push(x)
      },
    }) as unknown as CanvasRenderingContext2D

  expect(measureText(make(100.4), 'label', 12)).toBe(100)
  expect(measureText(make(100.6), 'label', 12)).toBe(101)
  expect(centered(100.4)).toBe(350)
  expect(centered(100.6)).toBe(349)

  drawText(make(100.6), 'label', 400, 20, { size: 12, align: 'center', shadow: 0 })
  drawText(make(100.6), 'label', 700, 20, { size: 12, align: 'right', shadow: 0 })
  drawText(make(100.4), 'label', 400, 20, { size: 12, align: 'center', shadow: 0 })
  expect(xs).toEqual([349, 599, 350])
})

test('screen logic uses fixed 16 ms ticks and completed leaves on the eleventh tick', async ({
  page,
}) => {
  await captureGame(page)
  await page.goto(url + '?episode=1&hero=1')
  await expect(page.locator('canvas')).toHaveAttribute('data-room', '965')
  const result = await page.evaluate(() => {
    const scene = (window as any).__bd2game.scene.scenes[0]
    scene.completionStats = {
      episodePath: 'Forest2',
      episodeTitle: 'Forest2',
      seconds: 0,
      itemsCollected: 0,
      itemsTotal: 0,
      secretsCollected: 0,
      secretsTotal: 0,
      score: 0,
      moneyBet: 0,
      moneyWon: 0,
    }
    scene.showScreen('completed')
    for (let i = 0; i < 10; i++) scene.update(0, 16)
    const at160 = scene.screenTicks
    scene.showScreen('completed')
    for (let i = 0; i < 160; i++) scene.update(0, 1)
    const at160HighRefresh = scene.screenTicks
    scene.showScreen('completed')
    for (let i = 0; i < 175; i++) scene.update(0, 1)
    scene.completedKey('Enter')
    const before = { ticks: scene.screenTicks, screen: scene.screen }
    scene.update(0, 1)
    const afterTicks = scene.screenTicks
    scene.completedKey('Enter')
    return { at160, at160HighRefresh, before, afterTicks, after: scene.screen }
  })
  expect(result.at160).toBe(10)
  expect(result.at160HighRefresh).toBe(10)
  expect(result.before).toEqual({ ticks: 10, screen: 'completed' })
  expect(result.afterTicks).toBe(11)
  expect(result.after).toBe('scores')
})

test('completed uses TraderLeft when exported and falls back to Trader', async ({ page }) => {
  await captureGame(page)
  await page.goto(url + '?episode=1&hero=1')
  await expect(page.locator('canvas')).toHaveAttribute('data-room', '965')
  const result = await page.evaluate(() => {
    const scene = (window as any).__bd2game.scene.scenes[0]
    const world = scene.cache.json.get('world')
    const original = world.clips.TraderLeft
    const fallback = scene.completedTraderKey()
    world.clips.TraderLeft = {
      ...world.clips.Trader,
      timeline: {
        stayleft: [[7, 100, '']],
        ask1left: [[7, 60, '']],
        ask2left: [[7, 60, '']],
        ask3left: [[7, 60, '']],
      },
    }
    scene.showScreen('completed')
    const selected = {
      key: scene.completedTraderKey(),
      frame: scene.completedTrader.frame,
    }
    if (original) world.clips.TraderLeft = original
    else delete world.clips.TraderLeft
    scene.showScreen('completed')
    const restored = {
      key: scene.completedTraderKey(),
      frame: scene.completedTrader.frame,
    }
    return { hadLeft: !!original, fallback, selected, restored }
  })
  expect(result.selected).toEqual({ key: 'TraderLeft', frame: 7 })
  if (result.hadLeft) {
    expect(result.fallback).toBe('TraderLeft')
    expect(result.restored.key).toBe('TraderLeft')
  } else {
    expect(result.fallback).toBe('Trader')
    expect(result.restored.key).toBe('Trader')
    expect(result.restored.frame).not.toBe(7)
  }
})

test('map labels are drawn before map cells', async ({ page }) => {
  await captureGame(page)
  await page.goto(url + '?episode=1&hero=1')
  await expect(page.locator('canvas')).toHaveAttribute('data-room', '965')
  await page.waitForTimeout(200)
  const events = await page.evaluate(() => {
    const scene = (window as any).__bd2game.scene.scenes[0]
    const order: string[] = []
    const ctx = {
      save() {},
      restore() {},
      measureText() {
        return { width: 40 }
      },
      fillText() {
        order.push('text')
      },
      drawImage() {
        order.push('image')
      },
    }
    ctx.font = ''
    ctx.fillStyle = ''
    ctx.textBaseline = ''
    scene.drawMap(ctx)
    return order
  })
  const firstText = events.indexOf('text')
  expect(firstText).toBeGreaterThanOrEqual(0)
  expect(events.slice(firstText, firstText + 4)).toEqual(['text', 'text', 'text', 'text'])
  expect(events.slice(firstText + 4)).toContain('image')
  expect(events.indexOf('image')).toBeLessThan(firstText)
})

test('title prompt uses the reference centered minus two offset', async ({ page }) => {
  await captureGame(page)
  await page.goto(url + '?episode=1&hero=1')
  await expect(page.locator('canvas')).toHaveAttribute('data-room', '965')
  const placement = await page.evaluate(() => {
    const scene = (window as any).__bd2game.scene.scenes[0]
    const calls: { text: string; x: number }[] = []
    const ctx = {
      font: '',
      fillStyle: '',
      textBaseline: '',
      save() {},
      restore() {},
      drawImage() {},
      fillRect() {},
      measureText() {
        return { width: 100.6 }
      },
      fillText(text: string, x: number) {
        calls.push({ text, x })
      },
    }
    scene.drawTitle(ctx)
    const prompt = scene.strings().AnyKey
    return { xs: calls.filter((call) => call.text === prompt).map((call) => call.x), prompt }
  })
  expect(placement.xs).toEqual([centered(101), centered(101) - 2])
})

test('results assets include the flipped trader when the pack exports it', () => {
  const withLeft = new ResourcePlan(
    { clips: { TraderLeft: { timeline: { stayleft: [[0, 100, '']] } } } } as never,
    {} as never,
  )
  expect([...withLeft.results()].sort()).toEqual(['Trader', 'TraderLeft'])
  const legacy = new ResourcePlan({ clips: {} } as never, {} as never)
  expect([...legacy.results()]).toEqual(['Trader'])
})
