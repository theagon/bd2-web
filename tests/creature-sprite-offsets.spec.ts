import { expect, test } from './fixtures'
import { creatureDisplayOrigin, type Clip } from '../web/world'

const baseClip: Clip = {
  width: 240,
  height: 200,
  timeline: { stay1left: [[0, 50, '']] },
}

test('creature origins include the original two pixel lift and Triton facing offset', () => {
  expect(creatureDisplayOrigin({ width: 96, height: 80, timeline: {} }, 'Dwarf1', 1)).toEqual({
    x: 48,
    y: 78,
  })
  expect(creatureDisplayOrigin(baseClip, '-bb-_Triton', 1)).toEqual({ x: 90, y: 198 })
  expect(creatureDisplayOrigin(baseClip, '-bb-_Triton', -1)).toEqual({ x: 150, y: 198 })
  expect(creatureDisplayOrigin({ ...baseClip, offsetX: 12 }, 'Triton', 1)).toEqual({
    x: 108,
    y: 198,
  })
  expect(creatureDisplayOrigin(undefined, 'Dwarf1', 1)).toBeNull()
})

test('browser hero sprite uses the original creature origin', async ({ page }) => {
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
  const sprite = await page.evaluate(() => {
    const state = window.__bd2game.scene.scenes[0]
    const clip = state.cache.json.get('world').clips.Dwarf1
    return {
      width: state.player.width,
      height: state.player.height,
      originX: state.player.displayOriginX,
      originY: state.player.displayOriginY,
      expectedX: clip.width / 2,
      expectedY: clip.height - 2,
    }
  })
  expect(sprite.originX).toBe(sprite.expectedX)
  expect(sprite.originY).toBe(sprite.expectedY)
})
