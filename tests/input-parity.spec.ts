import { expect, test, type Page } from '@playwright/test'
import type { Episode } from '../web/world'

const url = process.env.GAME_URL || 'http://127.0.0.1:8082/'

async function recordTracks(page: Page) {
  await page.addInitScript(() => {
    document.addEventListener(
      'playing',
      (event) => {
        document.body.dataset.track = (event.target as HTMLAudioElement).currentSrc
      },
      true,
    )
    const native = window.Audio
    window.Audio = class extends native {
      constructor(source?: string) {
        super(source)
        this.addEventListener('playing', () => (document.body.dataset.track = this.currentSrc))
      }
    }
  })
}

test('rebound direction keys navigate menus and options', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'bd2.settings',
      JSON.stringify({
        keys: {
          left: 'KeyA',
          right: 'KeyD',
          up: 'KeyW',
          down: 'KeyS',
          jump: 'Space',
          fire: 'ControlLeft',
          next: 'KeyZ',
          map: 'Tab',
        },
      }),
    )
  })
  await page.goto(url)
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-screen', 'menu')
  await page.keyboard.press('s')
  await page.keyboard.press('s')
  await page.keyboard.press('Enter')
  await expect(canvas).toHaveAttribute('data-screen', 'scores')
})

test('holding a direction repeats navigation after the repeat delay', async ({ page }) => {
  await page.goto(url)
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-screen', 'menu')
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(canvas).toHaveAttribute('data-screen', 'options')
  await page.keyboard.down('ArrowRight')
  await page.waitForTimeout(550)
  await page.keyboard.up('ArrowRight')
  await page.keyboard.press('Escape')
  await expect(canvas).toHaveAttribute('data-screen', 'menu')
  const settings = JSON.parse(
    (await page.evaluate(() => localStorage.getItem('bd2.settings')))!,
  ) as { musicVolume: number }
  expect(settings.musicVolume).toBeGreaterThan(25)
})

test('options and the pause menu ignore Space as confirmation', async ({ page }) => {
  await page.goto(url)
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-screen', 'menu')
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(canvas).toHaveAttribute('data-screen', 'options')
  await page.keyboard.press('Space')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Space')
  await page.keyboard.press('Escape')
  await expect(canvas).toHaveAttribute('data-screen', 'menu')
  const settings = JSON.parse(
    (await page.evaluate(() => localStorage.getItem('bd2.settings')))!,
  ) as { musicVolume: number; detail: number }
  expect(settings.musicVolume).toBe(20)
  expect(settings.detail).toBe(2)

  await page.goto(url + '?episode=1&hero=1')
  await expect(canvas).toHaveAttribute('data-room', '965')
  await page.keyboard.press('Escape')
  await expect(canvas).toHaveAttribute('data-screen', 'exit')
  await page.keyboard.press('Space')
  await expect(canvas).toHaveAttribute('data-screen', 'exit')
  await page.keyboard.press('Enter')
  await expect(canvas).not.toHaveAttribute('data-screen')
})

test('Escape leaves the shop during the entrance walk', async ({ page }) => {
  test.setTimeout(30000)
  await recordTracks(page)
  await page.route('**/game/episode0.json', async (route) => {
    const response = await route.fetch()
    const ep: Episode = await response.json()
    const portal = ep.portals.find((p) => p.kind === 2)!
    ep.start = portal.room
    ep.player = [portal.x + 32, portal.y + 62]
    await route.fulfill({ response, json: ep })
  })
  await page.goto(url + '?episode=1&hero=1')
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-room', '805')
  await page.keyboard.press('ArrowLeft')
  await expect(page.locator('body')).toHaveAttribute('data-track', /heaven\.ogg/)
  await page.keyboard.down('ArrowDown')
  await expect(page.locator('body')).toHaveAttribute('data-track', /shop\.ogg/, { timeout: 26000 })
  await page.keyboard.up('ArrowDown')
  await page.waitForTimeout(350)
  const hero = await canvas.getAttribute('data-hero')
  await page.keyboard.press('Escape')
  await expect(page.locator('body')).toHaveAttribute('data-track', /heaven\.ogg/, { timeout: 5000 })
  await page.keyboard.press('c')
  await expect(canvas).toHaveAttribute('data-hero', hero!)
})
