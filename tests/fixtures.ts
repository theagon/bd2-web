import { test as base } from '@playwright/test'

export { expect, type Page } from '@playwright/test'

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
