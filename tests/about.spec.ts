import { expect, test } from '@playwright/test'

const url = process.env.GAME_URL || 'http://127.0.0.1:8082/'

test('main page exposes social metadata and links to the about page', async ({ page }) => {
  await page.goto(url)
  const description = page.locator('head meta[name="description"]')
  await expect(description).toHaveAttribute('content', /26 episodes and 2,738 rooms/)
  await expect(page.locator('head meta[property="og:title"]')).toHaveAttribute(
    'content',
    'Brave Dwarves 2 Deluxe',
  )
  await expect(page.locator('head meta[property="og:image"]')).toHaveAttribute(
    'content',
    'https://bravedwarves.com/game/title1.jpg',
  )
  await expect(page.locator('head meta[name="twitter:card"]')).toHaveAttribute(
    'content',
    'summary_large_image',
  )
  const link = page.locator('.guide .page-link[href="./about.html"]')
  await expect(link).toBeVisible()
  await expect(link).toHaveAttribute('href', './about.html')
  await link.click()
  await expect(page).toHaveURL(/\/about\.html$/)
})

test('about page tells the story, chapter list and archive links', async ({ page }) => {
  await page.goto(url + 'about.html')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('About Brave Dwarves 2')
  await expect(page.getByRole('heading', { name: 'The story' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'The twelve classic chapters' })).toBeVisible()
  await expect(page.locator('.chapters li')).toHaveCount(12)
  await expect(page.locator('.chapters li').first()).toHaveText('Moon walk')
  await expect(page.locator('.chapters li').last()).toHaveText('Ice rivers')
  await expect(page.locator('meta[name="description"]')).toHaveAttribute(
    'content',
    /story, chapters and release history/,
  )
  await expect(page.getByRole('link', { name: 'Brave Dwarves 2 product page' })).toHaveAttribute(
    'href',
    /web\.archive\.org\/web\/20080926010548/,
  )
  const play = page.getByRole('link', { name: 'Play in your browser' })
  await expect(play).toHaveAttribute('href', './')
  await play.click()
  await expect(page.locator('canvas')).toHaveAttribute('data-screen', 'menu')
})
