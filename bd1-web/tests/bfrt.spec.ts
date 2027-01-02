import { test, expect, type Page } from '@playwright/test'

declare global {
  interface Window {
    __bd1: {
      scene: {
        getScene(key: string): Record<string, any>
      }
    }
  }
}

async function boot(page: Page) {
  await page.goto('/?game=bfrt')
  await expect(page.locator('canvas')).toHaveAttribute('data-screen', 'title')
  await page.keyboard.press('Enter')
  await expect(page.locator('canvas')).toHaveAttribute('data-screen', 'menu')
}

async function startLevel(page: Page, hero: number, level: number) {
  await boot(page)
  await page.evaluate(([h, l]) => {
    window.__bd1.scene.getScene('main').startNewRun(h, l)
  }, [hero, level] as const)
  await expect(page.locator('canvas')).toHaveAttribute('data-screen', 'playing')
  await page.waitForTimeout(300)
}

test('back for treasures title, hero select and level 1 start', async ({ page }) => {
  await page.goto('/?game=bfrt')
  await expect(page.locator('canvas')).toHaveAttribute('data-screen', 'title')
  await expect(page).toHaveTitle(/Back for Treasures/)
  await page.keyboard.press('Enter')
  await expect(page.locator('canvas')).toHaveAttribute('data-screen', 'menu')
  await page.keyboard.press('Enter')
  await expect(page.locator('canvas')).toHaveAttribute('data-screen', 'select')
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('Enter')
  await expect(page.locator('canvas')).toHaveAttribute('data-screen', 'playing')
  const state = await page.evaluate(() => {
    const s = window.__bd1.scene.getScene('main')
    return { hero: s.run.hero, level: s.level.id, texture: s.playerSprite.texture.key, items: s.items.length, keys: s.run.keys }
  })
  expect(state.hero).toBe(2)
  expect(state.level).toBe(1)
  expect(state.texture).toBe('gnome2')
  expect(state.items).toBeGreaterThan(50)
  expect(state.keys).toEqual({ red: false, white: false, green: false })
})

test('back for treasures player walks and casts fire', async ({ page }) => {
  await startLevel(page, 1, 1)
  const start = await page.evaluate(() => Math.round(window.__bd1.scene.getScene('main').px))
  await page.keyboard.down('ArrowRight')
  await page.waitForTimeout(450)
  await page.keyboard.up('ArrowRight')
  const walked = await page.evaluate(() => Math.round(window.__bd1.scene.getScene('main').px))
  expect(walked).toBeGreaterThan(start)
  const before = await page.evaluate(() => {
    const s = window.__bd1.scene.getScene('main')
    return { energy: s.run.orbs.fire.energy, shots: s.shots.length }
  })
  await page.keyboard.down('ControlLeft')
  await page.waitForTimeout(120)
  await page.keyboard.up('ControlLeft')
  await page.waitForTimeout(120)
  const after = await page.evaluate(() => {
    const s = window.__bd1.scene.getScene('main')
    return { energy: s.run.orbs.fire.energy, shots: s.shots.length }
  })
  expect(after.energy).toBeLessThan(before.energy)
  expect(after.shots).toBeGreaterThan(before.shots)
})

test('back for treasures keys open the door and lead to the next level', async ({ page }) => {
  await startLevel(page, 1, 1)
  await page.evaluate(() => {
    const s = window.__bd1.scene.getScene('main')
    s.run.keys = { red: true, white: true, green: true }
    s.invuln = 600
  })
  await expect.poll(() => page.evaluate(() => window.__bd1.scene.getScene('main').doorOpen), { timeout: 3000 }).toBe(true)
  await page.evaluate(() => {
    const s = window.__bd1.scene.getScene('main')
    s.px = (s.exitX + 1) * 64
    s.py = (s.exitY + 2) * 64 - 8
  })
  await expect(page.locator('canvas')).toHaveAttribute('data-screen', 'complete')
  await page.keyboard.press('Enter')
  await expect(page.locator('canvas')).toHaveAttribute('data-screen', 'playing')
  await expect.poll(() => page.evaluate(() => window.__bd1.scene.getScene('main').level?.id)).toBe(2)
})

test('back for treasures boss level opens the exit after the boss falls', async ({ page }) => {
  await startLevel(page, 1, 20)
  const start = await page.evaluate(() => {
    const s = window.__bd1.scene.getScene('main')
    return { bosses: s.enemies.filter((e: any) => e.def.boss).length, doorOpen: s.doorOpen }
  })
  expect(start.bosses).toBeGreaterThan(0)
  expect(start.doorOpen).toBe(false)
  await page.evaluate(() => {
    const s = window.__bd1.scene.getScene('main')
    s.invuln = 600
    s.enemies.filter((e: any) => e.def.boss).forEach((e: any) => s.damageEnemy(e, 999, 1))
  })
  await expect.poll(() => page.evaluate(() => window.__bd1.scene.getScene('main').doorOpen), { timeout: 3000 }).toBe(true)
})

test('back for treasures help has five pages and level select has two pages', async ({ page }) => {
  await boot(page)
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(page.locator('canvas')).toHaveAttribute('data-screen', 'help')
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowRight')
  const helpPage = await page.evaluate(() => window.__bd1.scene.getScene('main').helpPage)
  expect(helpPage).toBe(4)
  await page.keyboard.press('ArrowRight')
  expect(await page.evaluate(() => window.__bd1.scene.getScene('main').helpPage)).toBe(0)
  await page.keyboard.press('Escape')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(page.locator('canvas')).toHaveAttribute('data-screen', 'levels')
  await page.keyboard.press('ArrowRight')
  const state = await page.evaluate(() => {
    const s = window.__bd1.scene.getScene('main')
    return { page: s.levelSelectPage, pages: s.levelPageCount(), levels: s.world.levels.length }
  })
  expect(state.page).toBe(1)
  expect(state.pages).toBe(2)
  expect(state.levels).toBe(105)
})
