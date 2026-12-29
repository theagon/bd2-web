import { expect, test } from './fixtures'
import { playerVisible } from '../web/combat'

test('invulnerable hero blinks out on frames without bit 4', () => {
  expect(playerVisible(0, 0)).toBe(true)
  expect(playerVisible(1, 0)).toBe(false)
  expect(playerVisible(1, 3)).toBe(false)
  expect(playerVisible(1, 4)).toBe(true)
  expect(playerVisible(1, 5)).toBe(true)
  expect(playerVisible(1, 8)).toBe(false)
})

test('browser damage blink hides the hero instead of fading it', async ({ page }) => {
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
  await page.goto((process.env.GAME_URL || 'http://127.0.0.1:8082/') + '?episode=1&hero=1')
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-room', '965')
  const states = await page.evaluate(
    () =>
      new Promise<string[]>((resolve) => {
        const seen = new Set<string>()
        let frames = 0
        const step = () => {
          const state = window.__bd2game.scene.scenes[0]
          if (frames === 0) {
            state.combat.immune = 1000
            state.frameCounter = 0
          }
          seen.add(`${state.player.visible}:${state.player.alpha}`)
          frames++
          if (frames >= 80) resolve([...seen])
          else requestAnimationFrame(step)
        }
        requestAnimationFrame(step)
      }),
  )
  expect(states).toContain('false:1')
  expect(states).toContain('true:1')
  expect(states.some((state) => state.includes('0.45'))).toBe(false)
})
