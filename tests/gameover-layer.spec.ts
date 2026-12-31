import { expect, test } from './fixtures'
import type { Episode } from '../web/world'

const url = process.env.GAME_URL || 'http://127.0.0.1:8082/'

test('game over text is drawn below lighting and the game world', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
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
  await page.route('**/game/episode0.json', async (route) => {
    const response = await route.fetch()
    const episode: Episode = await response.json()
    for (const room of Object.values(episode.rooms)) {
      room.enemies = []
      room.items = []
      room.messages = []
      room.hazards = {}
      room.lights = []
      room.clear = 0
      delete room.hiddenItems
    }
    episode.portals = []
    episode.start = 965
    episode.player = [40, 399]
    const room = episode.rooms[965]
    room.mode = 1
    room.ambient = [80, 80, 80]
    room.hazards = { [22 * 50 + 2]: 2000 }
    await route.fulfill({ response, json: episode })
  })
  await page.goto(url + '?episode=1&hero=1')
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-screen', 'gameover', { timeout: 10000 })
  await page.waitForTimeout(100)
  const state = await page.evaluate(() => {
    const scene = window.__bd2game.scene.scenes[0]
    const data = (document.querySelector('canvas') as HTMLCanvasElement)
      .getContext('2d')!
      .getImageData(300, 240, 200, 130).data
    let max = 0
    for (let i = 0; i < data.length; i += 4)
      max = Math.max(max, data[i], data[i + 1], data[i + 2])
    const overlay = scene.gameOverTexture.context.getImageData(0, 0, 800, 544).data
    let drawn = 0
    for (let i = 3; i < overlay.length; i += 4) if (overlay[i] > 0) drawn++
    return {
      depths: {
        gameOver: scene.gameOverImage.depth,
        effects: scene.lighting.effectImage.depth,
        grid: scene.lighting.image.depth,
        items: scene.objects.depth,
        lifts: scene.lifts[0]?.sprite.depth ?? null,
        boss: scene.combat.bossFrame.depth,
        monsters: scene.units.depth,
        player: scene.player.depth,
      },
      gameOverVisible: scene.gameOverImage.visible,
      uiVisible: scene.uiImage.visible,
      max,
      drawn,
    }
  })
  const { depths } = state
  expect(depths.gameOver).toBeLessThan(depths.effects)
  expect(depths.effects).toBeLessThan(depths.grid)
  expect(depths.grid).toBeLessThan(depths.items)
  expect(depths.items).toBeLessThan(depths.lifts!)
  expect(depths.lifts!).toBeLessThan(depths.boss)
  expect(depths.boss).toBeLessThan(depths.monsters)
  expect(depths.monsters).toBeLessThan(depths.player)
  expect(state.gameOverVisible).toBe(true)
  expect(state.uiVisible).toBe(false)
  expect(state.drawn).toBeGreaterThan(1000)
  expect(state.max).toBeLessThan(150)
  expect(errors).toEqual([])
})
