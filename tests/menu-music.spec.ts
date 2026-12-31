import { expect, openMenu, test, waitForInput, type Page } from './fixtures'

const url = process.env.GAME_URL || 'http://127.0.0.1:8082/'

async function recordTracks(page: Page) {
  await page.addInitScript(() => {
    const plays: string[] = []
    ;(window as unknown as { __plays: string[] }).__plays = plays
    const native = window.Audio
    window.Audio = class extends native {
      constructor(source?: string) {
        super(source)
        this.addEventListener('playing', () => {
          const track = this.currentSrc || this.src
          plays.push(track)
          document.body.dataset.track = track
          document.body.dataset.plays = String(plays.length)
        })
      }
    }
  })
}

test('main menu uses the root playlist and keeps it across submenus', async ({ page }) => {
  await recordTracks(page)
  await page.goto(url)
  await openMenu(page)
  const canvas = page.locator('canvas')
  await page.keyboard.press('Shift')
  await expect(page.locator('body')).toHaveAttribute('data-track', /mines2\.ogg/)
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(canvas).toHaveAttribute('data-screen', 'scores')
  await page.waitForTimeout(300)
  await page.keyboard.press('Enter')
  await expect(canvas).toHaveAttribute('data-screen', 'menu')
  await expect(page.locator('body')).toHaveAttribute('data-plays', '1')
})

test('pause Exit switches to the menu playlist on the score screen', async ({ page }) => {
  await recordTracks(page)
  await page.goto(url + '?episode=1&hero=1')
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-room', '965')
  await page.keyboard.press('Shift')
  await expect(page.locator('body')).toHaveAttribute('data-track', /heaven\.ogg/)
  await page.keyboard.press('Escape')
  await expect(canvas).toHaveAttribute('data-screen', 'exit')
  await waitForInput(page)
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(canvas).toHaveAttribute('data-screen', 'scores')
  await expect(page.locator('body')).toHaveAttribute('data-track', /mines2\.ogg/)
})

test('episode URLs keep the selected episode playlist', async ({ page }) => {
  await recordTracks(page)
  await page.goto(url + '?episode=1&hero=1')
  await expect(page.locator('canvas')).toHaveAttribute('data-room', '965')
  await page.keyboard.press('Shift')
  await expect(page.locator('body')).toHaveAttribute('data-track', /heaven\.ogg/)
})
