import { expect, test } from '@playwright/test'

const url = process.env.GAME_URL || 'http://127.0.0.1:8082/'

test('Hall of Fame shows latest global top scores and eight archived boards separately', async ({
  page,
}) => {
  await page.goto(url)
  const link = page.locator('.guide .page-link[href="./high-scores.html"]')
  await expect(link).toBeVisible()
  await expect(link).toHaveAttribute('href', './high-scores.html')
  await expect(link).toHaveText('Hall of Fame')
  await link.click()
  await expect(page).toHaveURL(/\/high-scores\.html$/)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Hall of Fame')
  await expect(page.locator('.board')).toHaveCount(9)
  await expect(page.locator('.board table')).toHaveCount(9)
  await expect(page.locator('.board').first()).toHaveAttribute('data-board', 'global-2008-09')
  await expect(page.locator('.board.current')).toHaveCount(1)

  const latest = page.locator('.board[data-board="global-2008-09"]')
  await expect(latest.locator('tbody tr')).toHaveCount(100)
  await expect(latest.locator('tbody tr').first()).toContainText('stasio kwiatkowski')
  await expect(latest.locator('tbody tr').first()).toContainText('2125512962')
  await expect(latest.locator('tbody tr').last()).toContainText('wl')
  await expect(latest.locator('tbody tr').last()).toContainText('141389')
  await expect(latest.locator('.source')).toHaveAttribute(
    'href',
    'https://web.archive.org/web/20080919102722/http://www.gameover-games.com/games/bravedwarves2/hiscore.php',
  )

  await expect(page.locator('.board[data-board="main-2003-02"] tbody tr')).toHaveCount(100)
  for (const board of await page.locator('.board').all()) {
    await expect(board.locator('tbody tr')).toHaveCount(100)
  }
  await expect(page.locator('.board tbody tr')).toHaveCount(900)
  await expect(page.locator('.board[data-board="main-2003-02"] tbody tr').first()).toContainText(
    'JoaDan, M.C. 393 (univers)',
  )
  await expect(page.locator('.board[data-board="main-2003-02"] tbody tr').first()).toContainText(
    '2053512775',
  )
  for (const id of ['dark-2003-04', 'winter-2003-04', 'gold-2003-04']) {
    const first = page.locator(`.board[data-board="${id}"] tbody tr`).first()
    await expect(first).toContainText('Chiller')
    await expect(first).toContainText('367241721')
    await expect(first).toContainText('20.2.2003')
  }
  await expect(page.locator('.board[data-board="main-2008-01"] .source')).toHaveAttribute(
    'href',
    'https://web.archive.org/web/20080115225651/http://www.gameover-games.com/games/bravedwarves2/hiscore.php',
  )
  await expect(page.locator('.board[data-board="dark-2003-04"] .source')).toHaveAttribute(
    'href',
    'https://web.archive.org/web/20030409172951/http://www.gameover-games.com/games/bravedwarves2dark/hiscore.php',
  )
  await expect(page.locator('.board[data-board="gold-2003-04"] .source')).toHaveAttribute(
    'href',
    'https://web.archive.org/web/20030423164929/http://www.gameover-games.com/games/bd2gold/hiscore.php',
  )
  const scores = await page.locator('.board td.score').evaluateAll((cells) =>
    cells.map((cell) => cell.textContent || ''),
  )
  expect(scores).toHaveLength(900)
  expect(scores.every((score) => /^\d+$/.test(score))).toBe(true)
  await expect(page.locator('a[href^="mailto:"]')).toHaveCount(0)
  const text = await page.locator('body').innerText()
  expect(text).not.toContain('keno123123@mail.ru')
  expect(text).toContain('[email removed]')
  await expect(
    page.getByText(/does not load or merge global or historical entries/),
  ).toBeVisible()
  await expect(page.getByRole('link', { name: '← Play Brave Dwarves 2' })).toHaveAttribute(
    'href',
    './',
  )
})
