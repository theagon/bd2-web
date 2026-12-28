import { expect, test } from '@playwright/test'

const url = process.env.GAME_URL || 'http://127.0.0.1:8082/'

test('players page curates archived comments, tips and the guestbook link', async ({ page }) => {
  await page.goto(url)
  const link = page.locator('.guide .page-link[href="./players.html"]')
  await expect(link).toBeVisible()
  await expect(link).toHaveAttribute('href', './players.html')
  await link.click()
  await expect(page).toHaveURL(/\/players\.html$/)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText("Players' memories")
  await expect(page.locator('blockquote')).toHaveCount(6)
  await expect(page.locator('blockquote').first()).toContainText('This game is gorgeous!')
  await expect(page.locator('blockquote').first().locator('footer')).toContainText('Frank')
  await expect(page.locator('.tip')).toHaveCount(4)
  await expect(page.getByRole('heading', { name: 'Finding secret gems' })).toBeVisible()
  await expect(page.locator('.tips')).toContainText('explode bomb next to rocks')
  await expect(page.locator('.tips')).toContainText('Pendant marks portals')
  const archive = page.getByRole('link', { name: "Brave Dwarves 2 users' comments, 2003–2004" })
  await expect(archive).toHaveAttribute('href', /web\.archive\.org\/web\/2004\/http:\/\/www\.gameover-games\.com\/games\/bravedwarves2\/comments\//)
  await expect(page.getByRole('link', { name: '← Play Brave Dwarves 2' })).toHaveAttribute('href', './')
})
