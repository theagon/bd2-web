import { expect, test } from '@playwright/test'

const url = process.env.GAME_URL || 'http://127.0.0.1:8082/'

test('desktop wallpaper page restores the archived download', async ({ page, request }) => {
  await page.goto(url)
  const link = page.locator('.guide .page-link[href="./wallpaper.html"]')
  await expect(link).toBeVisible()
  await expect(link).toHaveAttribute('href', './wallpaper.html')
  await link.click()
  await expect(page).toHaveURL(/\/wallpaper\.html$/)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Brave Dwarves 2 desktop wallpaper',
  )
  const image = page.getByRole('img', { name: /Two brave dwarves/ })
  await expect(image).toBeVisible()
  await expect(image).toHaveAttribute('width', '1365')
  await expect(image).toHaveAttribute('height', '1024')
  const download = page.getByRole('link', { name: 'Download wallpaper' })
  await expect(download).toHaveAttribute('download', 'brave-dwarves-2-wallpaper.jpg')
  const href = await download.getAttribute('href')
  expect(href).toBeTruthy()
  const response = await request.get(new URL(href!, page.url()).toString())
  expect(response.status()).toBe(200)
  expect(response.headers()['content-type']).toContain('image/jpeg')
  const body = await response.body()
  expect(body.length).toBeGreaterThan(300000)
  expect(body.subarray(0, 2).equals(Buffer.from([0xff, 0xd8]))).toBe(true)
})
