import { expect, test, waitForInput, type Page } from './fixtures'
import type { Episode, World } from '../web/world'

const local = process.env.GAME_URL || 'http://127.0.0.1:8082/'
const origin = 'https://bravedwarves.com'
type Recorded = { name: string; data: Record<string, string | number> }

test.afterEach(async ({ page }) => {
  await page.unrouteAll({ behavior: 'ignoreErrors' })
})

// Serve the Docker build and a fake tracker entirely inside the test context.
async function game(page: Page, mode: 'death' | 'finish' | 'shop') {
  const events: Recorded[] = []
  await page.exposeFunction('recordEvent', (name: string, data: Recorded['data']) => {
    events.push({ name, data })
  })
  await page.route('**/*', async (route) => {
    try {
      const url = new URL(route.request().url())
      if (url.origin !== origin) return await route.abort()
      if (url.pathname === '/script.js') {
        return await route.fulfill({ contentType: 'application/javascript', body: 'window.umami={track:window.recordEvent}' })
      }
      if (url.pathname === '/api/send') throw Error('Unexpected analytics request')
      const response = await page.request.get(local + url.pathname.slice(1))
      if (url.pathname === '/game/world.json' && mode === 'shop') {
        const world: World = await response.json()
        for (const product of world.goods) product.price = 100
        return await route.fulfill({ response, json: world })
      }
      if (url.pathname !== '/game/episode0.json') return await route.fulfill({ response })
      const ep: Episode = await response.json()
      const room = ep.rooms[ep.start]
      room.enemies = []
      room.clear = mode === 'finish' ? 1 : 0
      room.hazards = mode === 'death' ? { [22 * 50 + 24]: 2000 } : {}
      if (mode === 'shop') {
        const coin = room.items.find(i => i.name.endsWith('Coin'))!
        room.items = [{ ...coin, x: 395, y: 380, score: 100 }]
        ep.portals = [{ room: ep.start, id: 1, x: 362, y: 340, disabled: false, kind: 2, dest: 0 }]
      }
      return await route.fulfill({ response, json: ep })
    } catch (error) {
      if (page.isClosed() || String(error).includes('Target page, context or browser has been closed')) return
      throw error
    }
  })
  await page.goto(origin + (mode === 'finish' ? '/?episode=1&hero=2' : '/?episode=1'))
  await expect(page.locator('canvas')).toHaveAttribute('data-room', '965')
  return (name: string) => events.filter(e => e.name === name).map(e => e.data)
}

test('one death for each exhausted life, including the final one', async ({ page }) => {
  const recorded = await game(page, 'death')
  await expect.poll(() => recorded('player-death').map(d => d.result)).toEqual(['revive', 'game-over'])
  expect(recorded('player-death')[0]).toMatchObject({ room: 965, dwarf: 'Fafnir', episode: 'Forest2' })
  expect(recorded('episode-complete')).toHaveLength(0)
})

test('completion and starting dwarf are recorded once, menu previews are ignored', async ({ page }) => {
  const recorded = await game(page, 'finish')
  await page.keyboard.down('Space')
  await expect.poll(() => recorded('episode-complete'), { timeout: 25000 }).toHaveLength(1)
  await page.keyboard.up('Space')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowRight')
  expect(recorded('dwarf-select')).toEqual([{ dwarf: 'Thorvald', episode: 'Forest2', source: 'start' }])
  expect(recorded('episode-complete')).toHaveLength(1)
  expect(recorded('episode-complete')[0]).toMatchObject({ episode: 'Forest2', dwarf: 'Thorvald', deaths: 0 })
  expect(recorded('episode-complete')[0].seconds).toBeGreaterThan(0)
})

test('only paid products count at the shop', async ({ page }) => {
  const recorded = await game(page, 'shop')
  await page.keyboard.down('ArrowDown')
  await expect(page.locator('#pad')).toHaveClass(/selecting/)
  await page.keyboard.up('ArrowDown')
  await page.waitForTimeout(2200)
  await page.keyboard.press('ArrowRight')
  await waitForInput(page)
  await page.keyboard.press('Enter')
  await expect.poll(() => recorded('shop-purchase')).toHaveLength(1)
  await waitForInput(page)
  await page.keyboard.press('Enter') // empty shelf
  await waitForInput(page)
  await page.keyboard.press('ArrowRight')
  await waitForInput(page)
  await page.keyboard.press('Enter') // insufficient points
  await waitForInput(page)
  await page.keyboard.press('ArrowLeft')
  await waitForInput(page)
  await page.keyboard.press('ArrowLeft')
  await waitForInput(page)
  await page.keyboard.press('Enter') // slot machine, not a hero swap
  await page.waitForTimeout(300)
  await page.keyboard.press('Escape')
  await expect(page.locator('#pad')).toHaveClass(/selecting/)
  expect(recorded('dwarf-select').map(e => e.source)).toEqual(['default'])
  expect(recorded('shop-purchase')).toEqual([
    { item: expect.any(String), price: 100, episode: 'Forest2', dwarf: 'Fafnir' },
  ])
})
