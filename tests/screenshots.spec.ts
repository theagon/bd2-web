import { expect, test } from '@playwright/test'

const url = process.env.GAME_URL || 'http://127.0.0.1:8082/'

test('screenshots gallery loads archived images from all three collections', async ({ page }) => {
  const failed: string[] = []
  page.on('response', (response) => {
    if (response.status() >= 400) failed.push(response.url())
  })
  await page.goto(url)
  const link = page.locator('.guide .page-link[href="./screenshots.html"]')
  await expect(link).toBeVisible()
  await expect(link).toHaveAttribute('href', './screenshots.html')
  await link.click()
  await expect(page).toHaveURL(/\/screenshots\.html$/)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Brave Dwarves 2 screenshots')
  await expect(page.getByRole('heading', { name: 'Brave Dwarves 2', exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Brave Dwarves 2 Gold' })).toBeVisible()
  await expect(
    page.getByRole('heading', { name: 'Brave Dwarves 2: Winter adventures' }),
  ).toBeVisible()
  const images = page.locator('figure img')
  await expect(images).toHaveCount(8)
  await expect(images.first()).toHaveAttribute('width', '640')
  await expect(images.first()).toHaveAttribute('height', '480')
  for (let i = 0; i < 8; i++) await images.nth(i).scrollIntoViewIfNeeded()
  await expect
    .poll(() =>
      images.evaluateAll((elements) =>
        elements.every(
          (image) => (image as HTMLImageElement).complete && (image as HTMLImageElement).naturalWidth > 0,
        ),
      ),
    )
    .toBe(true)
  expect(failed).toEqual([])
  await expect(page.getByRole('link', { name: '← Play Brave Dwarves 2' })).toHaveAttribute('href', './')
})
