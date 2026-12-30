import { Hero, type Level } from '../web/movement'
import { expect, test, type Page } from './fixtures'
import type { Episode } from '../web/world'

const url = process.env.GAME_URL || 'http://127.0.0.1:8082/'

async function board(page: Page) {
  // Only move the spawn onto the actual Forest2 lift. Keep both rooms and the route intact.
  await page.route('**/game/episode0.json', async (route) => {
    const response = await route.fetch()
    const ep: Episode = await response.json()
    ep.start = 964
    ep.player = [384, 141]
    await route.fulfill({ response, json: ep })
  })
  await page.goto(url + '?episode=1&hero=1')
  const game = page.locator('canvas')
  await expect(game).toHaveAttribute('data-room', '964')
  // Sample every animation frame. A selector retry can miss the top of the ride.
  await page.waitForFunction(() => document.querySelector('canvas')?.dataset.room === '884', null, {
    polling: 'raf',
    timeout: 10000,
  })
  return game
}

test('Fafnir rides the Forest2 lift up, down and back up', async ({ page }) => {
  const game = await board(page)
  await expect(page.locator('#room-xy')).toHaveText('X 4 · Y 11')
  await expect(game).toHaveAttribute('data-room', '964')
  await expect(page.locator('#room-xy')).toHaveText('X 4 · Y 12')
  await page.waitForSelector('canvas[data-room="884"]')
})

test('Fafnir can jump off near the top and stay in the upper room', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 })
  const game = await board(page)
  await page.waitForTimeout(475)
  await page.keyboard.down('Space')
  await page.waitForTimeout(100)
  await page.keyboard.up('Space')
  // The lift has gone back down, the hero should be on the central ledge.
  await page.waitForTimeout(1650)
  await expect(game).toHaveAttribute('data-room', '884')
  await expect(page.locator('#room-name')).toHaveText('Moon walk')
  await expect(page.locator('#room-id')).toHaveText('884')
  const panel = (await page.locator('#location').boundingBox())!
  const frame = (await game.boundingBox())!
  expect(panel.y).toBeGreaterThan(frame.y + frame.height + 6)
})

test('diagonal stairs cross solid room edges when head checks are on', async ({ request }) => {
  const episode: Episode = await (await request.get(url + 'game/episode13.json')).json()
  const rooms = Object.fromEntries(
    Object.entries(episode.rooms).map(([id, room]) => [Number(id), { grid: room.grid }]),
  )
  const level: Level = { rooms, start: 659, player: [144, 271], head: episode.head }
  const up = new Hero(level)
  for (let i = 0; i < 170; i++) up.tick(0, false, -1)
  expect([up.room, up.ladder, up.y]).toEqual([579, false, 479])

  const down = new Hero({ ...level, start: 579, player: [456, 479] })
  for (let i = 0; i < 100; i++) down.tick(0, false, 1)
  expect(down.room).toBe(659)
  expect(down.ladder).toBe(true)
  expect(down.y).toBeLessThan(200)
})
