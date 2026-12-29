import { expect, test, waitForInput, type Page } from './fixtures'
import { slotWin } from '../web/machine'
import type { Episode } from '../web/world'

const url = process.env.GAME_URL || 'http://127.0.0.1:8082/'

async function routeShop(page: Page) {
  await page.route('**/game/episode0.json', async (route) => {
    const response = await route.fetch()
    const episode: Episode = await response.json()
    const room = episode.rooms[episode.start]
    room.enemies = []
    room.hazards = {}
    room.messages = []
    room.clear = 0
    room.items = [{ name: 'GoldCoin', x: 395, y: 380, score: 1000 }]
    episode.portals = [{ room: episode.start, id: 1, x: 362, y: 340, disabled: false, kind: 2, dest: 0 }]
    await route.fulfill({ response, json: episode })
  })
}

test('slot payouts follow first-zero and triple-symbol Deluxe rules', () => {
  expect(slotWin([2, 1, 1], 100)).toBe(0)
  expect(slotWin([2, 1, 0], 100)).toBe(100)
  expect(slotWin([0, 1, 2], 100)).toBe(100)
  expect(slotWin([0, 0, 2], 100)).toBe(200)
  expect(slotWin([0, 0, 0], 100)).toBe(400)
  expect(slotWin([1, 1, 1], 100)).toBe(500)
  expect(slotWin([2, 2, 2], 100)).toBe(800)
  expect(slotWin([3, 3, 3], 100)).toBe(1000)
  expect(slotWin([4, 4, 4], 100)).toBe(1200)
  expect(slotWin([5, 5, 5], 100)).toBe(2000)
  expect(slotWin([5, 5, 5], 100, true)).toBe(2000)
})

test('shop swaps heroes with C or by clicking the dwarf without changing the layout', async ({
  page,
}, info) => {
  test.setTimeout(45000)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await routeShop(page)
  await page.goto(url + '?episode=1&hero=1')
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-hero', 'Dwarf1')
  await page.keyboard.down('ArrowDown')
  await expect(page.locator('#pad')).toHaveClass(/selecting/)
  await page.keyboard.up('ArrowDown')
  await page.waitForTimeout(2300)

  await page.keyboard.press('c')
  await expect(canvas).toHaveAttribute('data-hero', 'Dwarf2')
  await page.waitForTimeout(250)
  await page.screenshot({ path: info.outputPath('shop-hero-switch.png') })

  await canvas.click({ position: { x: 509, y: 457 } })
  await expect(canvas).toHaveAttribute('data-hero', 'Dwarf1')
  await waitForInput(page)

  // Spot 0 still opens the slot machine. Hero shortcuts must be inactive while it is open.
  await page.keyboard.press('Enter')
  await page.waitForTimeout(250)
  await page.keyboard.press('c')
  await canvas.click({ position: { x: 509, y: 457 } })
  await expect(canvas).toHaveAttribute('data-hero', 'Dwarf1')
  await page.keyboard.press('Escape')
  await page.waitForTimeout(100)

  await canvas.click({ position: { x: 509, y: 457 } })
  await expect(canvas).toHaveAttribute('data-hero', 'Dwarf2')
  await waitForInput(page)
  await page.keyboard.press('c')
  await expect(canvas).toHaveAttribute('data-hero', 'Dwarf1')
  expect(errors).toEqual([])
})

test('swapping heroes in one shop visit does not reroll the shelves', async ({ page }) => {
  test.setTimeout(30000)
  await routeShop(page)
  await page.goto(url + '?episode=1&hero=1')
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-room', '965')
  await page.keyboard.down('ArrowDown')
  await expect(page.locator('#pad')).toHaveClass(/selecting/)
  await page.keyboard.up('ArrowDown')
  await page.waitForTimeout(2300)
  const shelves = () =>
    canvas.evaluate((element) => {
      const ctx = (element as HTMLCanvasElement).getContext('2d')!
      const data = ctx.getImageData(60, 90, 640, 145).data
      let hash = 0
      for (let i = 0; i < data.length; i += 4)
        hash = (Math.imul(hash, 31) + data[i] + data[i + 1] * 3 + data[i + 2] * 7) >>> 0
      return hash
    })
  const first = await shelves()
  await page.keyboard.press('c')
  await expect(canvas).toHaveAttribute('data-hero', 'Dwarf2')
  await waitForInput(page)
  const second = await shelves()
  await page.keyboard.press('c')
  await expect(canvas).toHaveAttribute('data-hero', 'Dwarf1')
  await waitForInput(page)
  expect(await shelves()).toBe(first)
  await page.keyboard.press('c')
  await expect(canvas).toHaveAttribute('data-hero', 'Dwarf2')
  await page.waitForTimeout(100)
  expect(await shelves()).toBe(second)
})

test('shop slot machine enters from spot 0, spins Forest music and saves its counters', async ({
  page,
}, info) => {
  test.setTimeout(60000)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.addInitScript(() => {
    const played: { src: string; currentTime: number }[] = []
    ;(window as unknown as { __played: typeof played }).__played = played
    document.addEventListener(
      'playing',
      (event) => {
        const a = event.target as HTMLAudioElement
        document.body.dataset.track = a.currentSrc
      },
      true,
    )
    const native = window.Audio
    window.Audio = class extends native {
      constructor(url?: string) {
        super(url)
        this.addEventListener('playing', () => {
          document.body.dataset.track = this.currentSrc
          played.push({ src: this.currentSrc, currentTime: this.currentTime })
        })
      }
    }
  })
  await routeShop(page)
  await page.goto(url + '?episode=1')
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-room', '965')
  await page.keyboard.down('ArrowDown')
  await expect(page.locator('#pad')).toHaveClass(/selecting/)
  await page.keyboard.up('ArrowDown')
  await page.waitForTimeout(2300)
  await page.screenshot({ path: info.outputPath('shop.png') })

  // Spot 0 is the slot machine, not the old Change hero swap.
  await page.keyboard.press('Enter')
  await expect(page.locator('body')).toHaveAttribute('data-track', /forest\.ogg/i, { timeout: 5000 })
  await page.waitForTimeout(250)
  await page.screenshot({ path: info.outputPath('machine.png') })

  // Add 100 to the bet, move to Spin and hold A+S+D for the triple-five cheat.
  await page.keyboard.press('Enter')
  for (let i = 0; i < 6; i++) {
    await waitForInput(page)
    await page.keyboard.press('ArrowDown')
  }
  await waitForInput(page)
  await page.keyboard.down('a')
  await page.keyboard.down('s')
  await page.keyboard.down('d')
  await page.keyboard.press('Enter')
  await page.waitForTimeout(500)
  await page.screenshot({ path: info.outputPath('machine-spin.png') })
  await page.waitForTimeout(2600)
  await page.keyboard.up('a')
  await page.keyboard.up('s')
  await page.keyboard.up('d')
  await page.screenshot({ path: info.outputPath('machine-win.png') })

  // Back to the shop restarts its theme from the beginning, then leaving fades to the episode playlist.
  await page.keyboard.press('Escape')
  await expect(page.locator('body')).toHaveAttribute('data-track', /shop\.ogg/i, { timeout: 5000 })
  const shop = await page.evaluate(
    () =>
      (window as unknown as { __played: { src: string; currentTime: number }[] }).__played.filter(
        (entry) => /shop\.ogg/i.test(entry.src),
      ),
  )
  expect(shop.length).toBeGreaterThanOrEqual(2)
  expect(shop.at(-1)!.currentTime).toBeLessThan(0.5)
  await page.keyboard.press('Escape')
  await page.waitForTimeout(150)
  await expect(page.locator('body')).toHaveAttribute('data-track', /shop\.ogg/i)
  await expect(page.locator('body')).toHaveAttribute('data-track', /heaven\.ogg/i, { timeout: 10000 })

  await page.keyboard.press('Escape')
  await expect(page.locator('#pad')).toHaveClass(/selecting/)
  await page.keyboard.press('s')
  await waitForInput(page)
  await page.keyboard.press('Enter')
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('bd2.save.1')!))
  expect(saved).toMatchObject({ score: 2900, moneyBet: 100, moneyWon: 2000 })
  expect(errors).toEqual([])
})
