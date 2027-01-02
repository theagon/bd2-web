import { expect, test } from './fixtures'
import { readFileSync } from 'node:fs'
import { formatBoard } from '../server/leaderboard.mjs'

const url = process.env.GAME_URL || 'http://127.0.0.1:8082/'
const seed = JSON.parse(readFileSync(new URL('../server/seed-2008.json', import.meta.url), 'utf8'))

function liveBoard() {
  return formatBoard(seed, [
    { name: 'Ada', score: 500000, date: '2026-12-28T10:00:00.000Z' },
    { name: 'Zed', score: 5000, date: '2026-12-28T11:00:00.000Z' },
    {
      name: '<img src=x onerror=window.hacked=1>',
      score: 141389,
      date: '2026-12-28T12:00:00.000Z',
    },
  ])
}

test('Hall of Fame shows the merged live top scores, new scores view and archived boards', async ({
  page,
}) => {
  await page.route('**/api/scores', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(liveBoard()) }),
  )
  await page.goto(url)
  const link = page.locator('.guide .page-link[href="./high-scores.html"]')
  await expect(link).toBeVisible()
  await expect(link).toHaveAttribute('href', './high-scores.html')
  await expect(link).toHaveText('Hall of Fame')
  await link.click()
  await expect(page).toHaveURL(/\/high-scores\.html$/)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Hall of Fame')
  await expect(page.locator('.board')).toHaveCount(10)
  await expect(page.locator('.board.current')).toHaveCount(1)
  await expect(page.locator('.board.current')).toHaveAttribute('data-board', 'global-top')

  const live = page.locator('.board.current')
  await expect(live.getByRole('heading', { level: 2 })).toHaveText('Global top scores')
  await expect(page.locator('#live-status')).toContainText('Live · 3 new scores submitted')
  await expect(live.locator('#live-top-body tr')).toHaveCount(100)
  await expect(live.locator('#live-top-body tr').first()).toContainText('stasio kwiatkowski')
  await expect(live.locator('#live-top-body tr').first()).toContainText('2125512962')
  await expect(live.locator('#live-top-body tr').first()).toContainText('2008')
  const ada = live.locator('#live-top-body tr[data-source="live"]')
  await expect(ada).toHaveCount(1)
  await expect(ada).toHaveAttribute('data-source', 'live')
  await expect(ada).toContainText('Ada')
  await expect(ada).toContainText('500000')
  await expect(ada).toContainText('New · 2026-12-28')
  await expect(live.locator('#live-top-body tr').last()).toContainText('141802')
  await expect(live.locator('#live-top-body')).not.toContainText('Zed')
  await expect(live.locator('#new-count')).toHaveText('3')

  await page.locator('#tab-new').click()
  await expect(page.locator('#tab-new')).toHaveAttribute('aria-selected', 'true')
  await expect(page.locator('#panel-new')).toBeVisible()
  await expect(page.locator('#panel-top')).toBeHidden()
  const recent = page.locator('#live-recent-body tr')
  await expect(recent).toHaveCount(3)
  await expect(recent.nth(0)).toContainText('<img src=x onerror=window.hacked=1>')
  await expect(recent.nth(0)).toContainText('141389')
  await expect(recent.nth(0).locator('td.rank')).toHaveText('102')
  await expect(recent.nth(1)).toContainText('Zed')
  await expect(recent.nth(1)).toContainText('5000')
  await expect(recent.nth(1).locator('td.rank')).toHaveText('103')
  await expect(recent.nth(2)).toContainText('Ada')
  await expect(recent.nth(2).locator('td.rank')).toHaveText('38')
  await expect(page.locator('#live-recent-body img')).toHaveCount(0)
  expect(await page.evaluate(() => (window as { hacked?: number }).hacked)).toBeUndefined()

  await page.locator('#tab-top').click()
  await expect(page.locator('#panel-top')).toBeVisible()
  await expect(page.locator('#panel-new')).toBeHidden()

  const archived = page.locator('.board:not(.current)')
  await expect(archived).toHaveCount(9)
  await expect(archived.locator('table')).toHaveCount(9)
  await expect(archived.first()).toHaveAttribute('data-board', 'global-2008-09')
  await expect(archived.first().locator('tbody tr')).toHaveCount(100)
  await expect(archived.first().locator('tbody tr').last()).toContainText('wl')
  await expect(archived.first().locator('tbody tr').last()).toContainText('141389')
  await expect(page.locator('.board[data-board="global-2008-09"] .source')).toHaveAttribute(
    'href',
    'https://web.archive.org/web/20080919102722/http://www.gameover-games.com/games/bravedwarves2/hiscore.php',
  )

  await expect(page.locator('.board[data-board="main-2003-02"] tbody tr')).toHaveCount(100)
  for (const board of await archived.all()) {
    await expect(board.locator('tbody tr')).toHaveCount(100)
  }
  await expect(archived.locator('tbody tr')).toHaveCount(900)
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
  const scores = await archived.locator('td.score').evaluateAll((cells) =>
    cells.map((cell) => cell.textContent || ''),
  )
  expect(scores).toHaveLength(900)
  expect(scores.every((score) => /^\d+$/.test(score))).toBe(true)
  await expect(page.locator('a[href^="mailto:"]')).toHaveCount(0)
  const text = await page.locator('body').innerText()
  expect(text).not.toContain('keno123123@mail.ru')
  expect(text).toContain('[email removed]')
  await expect(page.getByText(/live Top 100/)).toBeVisible()
  await expect(page.getByText(/Every new submission also appears under/)).toBeVisible()
  await expect(page.getByRole('link', { name: '← Play Brave Dwarves 2' })).toHaveAttribute(
    'href',
    './',
  )
})

test('Hall of Fame keeps the archived 2008 ranking when live scores are unavailable', async ({
  page,
}) => {
  await page.route('**/api/scores', (route) => route.fulfill({ status: 503, body: 'down' }))
  await page.goto(new URL('high-scores.html', url).href)
  await expect(page.locator('#live-status')).toContainText(
    'Live scores are unavailable right now',
  )
  await expect(page.locator('#live-tabs')).toBeHidden()
  await expect(page.locator('#panel-top')).toBeHidden()
  await expect(page.locator('#panel-new')).toBeHidden()
  const archived = page.locator('.board:not(.current)')
  await expect(archived).toHaveCount(9)
  await expect(archived.first().locator('tbody tr')).toHaveCount(100)
  await expect(archived.first().locator('tbody tr').first()).toContainText('stasio kwiatkowski')
  await expect(archived.first().locator('tbody tr').last()).toContainText('141389')
})
