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

async function bootToTitle(page: Page) {
  await page.goto('/')
  await expect(page.locator('canvas')).toHaveAttribute('data-screen', 'title')
  await page.keyboard.press('Enter')
  await expect(page.locator('canvas')).toHaveAttribute('data-screen', 'menu')
}

async function startLevel(page: Page, hero: number, level: number) {
  await bootToTitle(page)
  await page.evaluate(([h, l]) => {
    window.__bd1.scene.getScene('main').startNewRun(h, l)
  }, [hero, level] as const)
  await expect(page.locator('canvas')).toHaveAttribute('data-screen', 'playing')
  await page.waitForTimeout(300)
}

test('title, menu, hero select and level 1 start', async ({ page }) => {
  await bootToTitle(page)
  await page.keyboard.press('Enter')
  await expect(page.locator('canvas')).toHaveAttribute('data-screen', 'select')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Enter')
  await expect(page.locator('canvas')).toHaveAttribute('data-screen', 'playing')
  const state = await page.evaluate(() => {
    const s = window.__bd1.scene.getScene('main')
    return { hero: s.run.hero, level: s.level.id, texture: s.playerSprite.texture.key, keys: s.run.keys }
  })
  expect(state.hero).toBe(2)
  expect(state.level).toBe(1)
  expect(state.texture).toContain('gnome2_')
  expect(state.keys).toEqual({ red: false, white: false, green: false })
})

test('player walks, climbs ladders and casts spells', async ({ page }) => {
  await startLevel(page, 1, 1)
  await page.keyboard.down('ArrowRight')
  await page.waitForTimeout(400)
  await page.keyboard.up('ArrowRight')
  const walked = await page.evaluate(() => {
    const s = window.__bd1.scene.getScene('main')
    return Math.round(s.px)
  })
  expect(walked).toBeGreaterThan(100)

  await page.evaluate(() => {
    const s = window.__bd1.scene.getScene('main')
    s.px = 288
    s.py = 448
    s.pvy = 0
  })
  await page.keyboard.down('ArrowUp')
  await page.waitForTimeout(2300)
  await page.keyboard.up('ArrowUp')
  const climbed = await page.evaluate(() => {
    const s = window.__bd1.scene.getScene('main')
    return { py: Math.round(s.py), onLadder: s.onLadder }
  })
  expect(climbed.py).toBeGreaterThanOrEqual(191)
  expect(climbed.py).toBeLessThanOrEqual(193)
  expect(climbed.onLadder).toBe(true)

  await page.keyboard.down('ArrowLeft')
  await page.waitForTimeout(600)
  await page.keyboard.up('ArrowLeft')
  await expect.poll(() => page.evaluate(() => window.__bd1.scene.getScene('main').onGround)).toBe(true)

  await page.evaluate(() => {
    const s = window.__bd1.scene.getScene('main')
    s.px = 1100
    s.py = 576
    s.facing = 1
    s.invuln = 200
  })
  await page.waitForTimeout(250)
  const before = await page.evaluate(() => {
    const s = window.__bd1.scene.getScene('main')
    return { energy: s.run.orbs.fire.energy, hp: s.enemies.reduce((n, e) => n + e.hp, 0), shots: s.shots.length }
  })
  await page.keyboard.down('ControlLeft')
  await page.waitForTimeout(120)
  await page.keyboard.up('ControlLeft')
  await page.waitForTimeout(120)
  const after = await page.evaluate(() => {
    const s = window.__bd1.scene.getScene('main')
    return { energy: s.run.orbs.fire.energy, hp: s.enemies.reduce((n, e) => n + e.hp, 0), shots: s.shots.length }
  })
  expect(after.energy).toBeLessThan(before.energy)
  expect(after.shots + (before.hp - after.hp)).toBeGreaterThan(0)
})

test('three keys open the door and lead to the next level', async ({ page }) => {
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
  const keys = await page.evaluate(() => window.__bd1.scene.getScene('main').run.keys)
  expect(keys).toEqual({ red: false, white: false, green: false })
})

test('boss level opens the exit after the boss falls', async ({ page }) => {
  await startLevel(page, 1, 10)
  const start = await page.evaluate(() => {
    const s = window.__bd1.scene.getScene('main')
    return { bossLevel: s.bossLevel, bosses: s.enemies.filter((e: any) => e.def.boss).length, doorOpen: s.doorOpen }
  })
  expect(start).toEqual({ bossLevel: true, bosses: 1, doorOpen: false })
  await page.evaluate(() => {
    const s = window.__bd1.scene.getScene('main')
    s.invuln = 600
    s.enemies.forEach((e: any) => s.damageEnemy(e, 999, 1))
  })
  await expect.poll(() => page.evaluate(() => window.__bd1.scene.getScene('main').doorOpen), { timeout: 3000 }).toBe(true)
  await page.evaluate(() => {
    const s = window.__bd1.scene.getScene('main')
    s.px = (s.exitX + 1) * 64
    s.py = (s.exitY + 2) * 64 - 8
  })
  await expect(page.locator('canvas')).toHaveAttribute('data-screen', 'complete')
})

test('menu screens are navigable', async ({ page }) => {
  await bootToTitle(page)
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(page.locator('canvas')).toHaveAttribute('data-screen', 'help')
  await page.keyboard.press('Escape')
  await expect(page.locator('canvas')).toHaveAttribute('data-screen', 'menu')
  for (let i = 0; i < 2; i++) await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(page.locator('canvas')).toHaveAttribute('data-screen', 'options')
  await page.keyboard.press('Escape')
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(page.locator('canvas')).toHaveAttribute('data-screen', 'scores')
  await page.keyboard.press('Escape')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(page.locator('canvas')).toHaveAttribute('data-screen', 'levels')
})
