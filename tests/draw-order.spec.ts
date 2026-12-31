import { expect, test } from './fixtures'
import type { Episode } from '../web/world'

const url = process.env.GAME_URL || 'http://127.0.0.1:8082/'

test('world layers render in the original background, light, item, creature, player, particle, projectile and HUD order', async ({
  page,
}) => {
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
    const room = episode.rooms[episode.start]
    room.enemies = [{ type_name: 'Frog', x: 700, y: 399, dir: 1, hp: 60, boss: false }]
    room.items = []
    room.hazards = {}
    room.messages = [{ x: 600, y: 300, text: 'Layer order' }]
    room.clear = 0
    episode.portals = []
    await route.fulfill({ response, json: episode })
  })
  await page.goto(url + '?episode=1&hero=1')
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-room', '965')
  await expect.poll(() => page.evaluate(() => window.__bd2game.scene.scenes[0].scrollSprites.length)).toBe(1)
  const state = await page.evaluate(() => {
    const scene = window.__bd2game.scene.scenes[0]
    scene.combat.effects.explode(400, 300)
    scene.combat.shots.fire(
      {
        body: { x: 400, y: 350, width: 64, height: 64 },
        dir: 1,
        type: 'Dwarf1',
        hostile: false,
      },
      { ready: 0 },
      'bt_charge',
    )
    scene.combat.popups.add(400, 300, 25)
    const panel = scene.children.list.find((item) => item.texture?.key === 'panel')
    const monster = scene.combat.units[0]
    return {
      depths: {
        room: -6,
        effects: scene.lighting.effectImage.depth,
        scroll: scene.scrollSprites[0].sprite.depth,
        grid: scene.lighting.image.depth,
        items: scene.objects.depth,
        lifts: scene.lifts[0].sprite.depth,
        boss: scene.combat.bossFrame.depth,
        monsters: scene.units.depth,
        player: scene.player.depth,
        particles: scene.effectsLayer.depth,
        projectiles: scene.projectilesLayer.depth,
        popups: scene.popupsLayer.depth,
        panel: panel?.depth,
        hud: scene.hud.depth,
      },
      attached: {
        monster: monster?.body.parentContainer === scene.units,
        particle: scene.effectsLayer.list.some(
          (item) => item.parentContainer === scene.effectsLayer,
        ),
        projectile: scene.projectilesLayer.list.some(
          (item) => item.parentContainer === scene.projectilesLayer,
        ),
        popup: scene.popupsLayer.list.some(
          (item) => item.parentContainer === scene.popupsLayer,
        ),
      },
      monsters: scene.combat.units.length,
    }
  })
  const entries = Object.entries(state.depths) as [string, number][]
  expect(entries.every(([, depth]) => typeof depth === 'number')).toBe(true)
  for (let index = 1; index < entries.length; index++) {
    expect(entries[index][1], `${entries[index][0]} above ${entries[index - 1][0]}`).toBeGreaterThan(
      entries[index - 1][1],
    )
  }
  expect(state.monsters).toBeGreaterThan(0)
  expect(state.attached).toEqual({
    monster: true,
    particle: true,
    projectile: true,
    popup: true,
  })
  expect(errors).toEqual([])
})
