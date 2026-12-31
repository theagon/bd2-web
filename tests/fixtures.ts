import { expect, test as base, type Page } from '@playwright/test'

export { expect, type Page } from '@playwright/test'

export async function waitForInput(page: Page, ms = 400) {
  await page.waitForTimeout(ms)
}

export async function openMenu(page: Page) {
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-screen', /^(title|menu)$/)
  if ((await canvas.getAttribute('data-screen')) === 'title') {
    await page.keyboard.press('Enter')
    await expect(canvas).toHaveAttribute('data-screen', 'menu')
  }
  await expect(canvas).toHaveAttribute('data-menu', 'new')
  await waitForInput(page)
}

export const test = base.extend({
  page: async ({ page }, use) => {
    await page.route('**/api/**', async (route) => {
      const { pathname } = new URL(route.request().url())
      if (pathname.endsWith('/api/scores/start')) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ token: 'test-token', maxScore: 690000 }),
        })
        return
      }
      if (pathname.endsWith('/api/stats')) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            players: 0,
            submissions: 0,
            totalScore: 0,
            averageScore: 0,
            bestScore: 0,
            firstSubmission: null,
            lastSubmission: null,
            episodes: [],
          }),
        })
        return
      }
      if (pathname.endsWith('/api/scores')) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            board: [],
            recent: [],
            stats: { boardSize: 100, seeded: 0, live: 0, recent: 0, updated: null },
          }),
        })
        return
      }
      await route.continue()
    })
    await use(page)
  },
})
