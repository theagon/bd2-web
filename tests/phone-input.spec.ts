import { addGamepad, captureGame, editMoonWalk, expect, test, waitForInput, type Page } from './fixtures'
import { baseSave } from './save-fixture'

const url = process.env.GAME_URL || 'http://127.0.0.1:8082/'
test.use({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true })

async function play(page: Page) {
  await page.goto(url + '?episode=1&hero=1')
  await expect(page.locator('[data-icon=pause]')).toBeVisible()
}

const warrior = baseSave({ hero: 2, score: 2300, belt: [{ name: 'bt_axe', level: 1, ammo: 500, item: false }] })

for (const menu of ['pause', 'title']) {
  test(menu + ' load cannot retry a stale save when an empty row is selected', { tag: '@webkit' }, async ({ page }) => {
    if (menu === 'title') {
      await page.goto(url)
      await page.locator('#start-title').tap()
    } else {
      await play(page)
      await page.locator('[data-icon=pause]').tap()
    }
    await page.evaluate((save) => {
      localStorage.setItem('bd2.save.1', JSON.stringify(save))
      const set = Storage.prototype.setItem
      Storage.prototype.setItem = function (key, value) {
        if (key === 'bd2.pending-load') {
          Storage.prototype.setItem = set
          throw new Error('Storage blocked')
        }
        set.call(this, key, value)
      }
    }, warrior)
    await page.getByRole('button', { name: 'Load game' }).tap()
    const list = page.locator(menu === 'pause' ? '#save-slots' : '#start-list')
    const first = list.locator('button').first()
    const empty = list.locator('button').nth(1)
    await first.tap()
    await expect(page.locator('canvas')).toHaveAttribute('data-storage-error', /Load failed/)
    // WebKit does not always focus a button after a tap.
    await first.focus()
    await expect(first).toBeFocused()
    await waitForInput(page)
    await page.keyboard.press('ArrowDown')
    await expect(empty).toBeDisabled()
    await expect(empty).toHaveAttribute('aria-current', 'true')
    await expect(first).not.toBeFocused()
    await page.keyboard.press('Enter')
    await page.keyboard.press('ArrowUp')
    await expect(first).toBeFocused()
    await expect(first).toHaveAttribute('aria-current', 'true')
    await page.keyboard.press('Enter')
    await expect(page.locator('canvas')).toHaveAttribute('data-hero', 'Dwarf2')
    await expect(page.locator('#controls-overlay')).toBeVisible()
  })
}

const padButtons = { confirm: 0, back: 1, up: 12, down: 13, right: 15 }

async function pressPad(page: Page, button: keyof typeof padButtons) {
  await page.evaluate(async (index) => {
    const key = (window as unknown as { __pad: Gamepad }).__pad.buttons[index]
    for (const pressed of [true, false]) {
      Object.assign(key, { pressed, value: Number(pressed) })
      await new Promise(requestAnimationFrame)
      await new Promise(requestAnimationFrame)
    }
  }, padButtons[button])
}

test('controller navigation follows the visible pause menu and stays inside Layout', { tag: '@webkit' }, async ({ page }) => {
  await addGamepad(page)
  await play(page)
  await waitForInput(page)
  await pressPad(page, 'back')
  const selected = page.locator('#pause-actions .selected')
  await expect(selected).toHaveText('Resume')
  await waitForInput(page)
  for (const name of ['Map', 'Save game', 'Load game', 'Options', 'Layout', 'Exit to main menu', 'Resume']) {
    await pressPad(page, 'down')
    await expect(selected).toHaveText(name)
  }
  await pressPad(page, 'up')
  await pressPad(page, 'up')
  await pressPad(page, 'confirm')
  await expect(page.locator('#pause-book')).toBeVisible()
  await pressPad(page, 'down')
  await pressPad(page, 'back')
  await expect(page.locator('#phone-menu')).toBeHidden()
  await expect(selected).toHaveText('Layout')
})

test('the controller can cancel and replace an occupied save without leaking input', { tag: '@webkit' }, async ({ page }) => {
  await addGamepad(page)
  await play(page)
  await page.evaluate((save) => localStorage.setItem('bd2.save.1', JSON.stringify(save)), warrior)
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('bd2.save.1')!))
  await waitForInput(page)
  await pressPad(page, 'back')
  await expect(page.locator('#pause-actions')).toBeVisible()
  await waitForInput(page)
  await pressPad(page, 'down')
  await pressPad(page, 'down')
  await pressPad(page, 'confirm')
  const slot = page.locator('#save-slots button').first()
  await expect(slot).toContainText('Warrior')
  await waitForInput(page)
  await pressPad(page, 'confirm')
  await expect(page.locator('#cancel-overwrite')).toBeFocused()
  await pressPad(page, 'back')
  await expect(page.locator('#overwrite-dialog')).toBeHidden()
  await expect(slot).toHaveAttribute('aria-current', 'true')
  expect(await saved()).toMatchObject({ hero: 2, score: 2300 })
  await pressPad(page, 'confirm')
  await pressPad(page, 'right')
  await expect(page.locator('#confirm-overwrite')).toBeFocused()
  await pressPad(page, 'confirm')
  await expect(page.locator('#controls-overlay')).toBeVisible()
  expect(await saved()).toMatchObject({ hero: 1 })
})

test('Escape closes the map when its Back button has focus', { tag: '@webkit' }, async ({ page }) => {
  await play(page)
  await page.locator('[data-icon=pause]').tap()
  await page.locator('#phone-map').tap()
  const back = page.locator('#close-map')
  await expect(back).toBeVisible()
  await back.focus()
  await expect(back).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.locator('#controls-overlay')).toBeVisible()
})

test('a long Classic Pause tap cannot click through to Layout', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('bd2.touch.layout', 'classic'))
  await page.goto(url + '?episode=1')
  const pause = page.locator('#pause')
  await pause.tap({ trial: true })
  const box = (await pause.boundingBox())!
  const client = await page.context().newCDPSession(page)
  const touchPoints = [{ x: box.x + box.width / 2, y: box.y + box.height / 2, id: 1 }]
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints })
  await expect(page.locator('#layout-button')).toBeVisible()
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await expect(page.locator('#phone-menu')).toBeHidden()
  await page.locator('#layout-button').tap()
  await expect(page.locator('#pause-book')).toBeVisible()
})

test('native Jump and Attack activation reaches the hero', { tag: '@webkit' }, async ({ page }) => {
  await captureGame(page)
  await play(page)
  const state = () => page.evaluate(() => {
    type Scene = { hero: { y: number; ascent: number }; combat: { strike: boolean } }
    const game = (window as unknown as { __bd2game: Phaser.Game }).__bd2game
    const { hero, combat } = game.scene.scenes[0] as Phaser.Scene & Scene
    return { y: hero.y, ascent: hero.ascent, attacking: combat.strike }
  })
  // Moon walk spawns two pixels above the ground. A one-tick jump requires landing first.
  await expect.poll(async () => (await state()).y).toBe(399)
  const jump = page.locator('[data-icon=jump]')
  await jump.focus()
  await expect(jump).toBeFocused()
  await page.keyboard.press('Enter')
  await expect.poll(async () => (await state()).ascent, { intervals: [16] }).toBeGreaterThan(0)
  await page.locator('[data-icon=attack]').evaluate((button: HTMLButtonElement) => button.click())
  await expect.poll(async () => (await state()).attacking, { intervals: [16] }).toBe(true)
})

test('the boss frame stays centered and clear of the pinned belt near the room edge', async ({ page }) => {
  await captureGame(page)
  await page.addInitScript(() => localStorage.setItem('bd2.touch.pin-belt', 'yes'))
  await editMoonWalk(page, (level) => {
    level.start = 973
    level.player = [719, 367]
  })
  await play(page)
  await page.evaluate(() => {
    const game = (window as unknown as { __bd2game: Phaser.Game }).__bd2game
    const scene = game.scene.scenes[0] as Phaser.Scene & { inv: { belt: { slots: object[] } } }
    const names = ['bt_charge', 'bt_crescent', 'bt_fireball', 'bt_roller2', 'bt_storm', 'bt_astralrain']
    names.forEach((name, i) => { scene.inv.belt.slots[i] = { name, level: 1, remaining: 25, item: false } })
  })
  const belt = page.locator('#quick-belt')
  await expect(belt).toBeVisible()
  for (const [width, height] of [[844, 390], [600, 600], [650, 600], [1024, 768]]) {
    await page.setViewportSize({ width, height })
    await expect.poll(() => page.evaluate(() => {
      type Boss = { bossFrame: Phaser.GameObjects.Image; bossBar: Phaser.GameObjects.Image }
      const game = (window as unknown as { __bd2game: Phaser.Game }).__bd2game
      const scene = game.scene.scenes[0] as Phaser.Scene & { combat: Boss }
      const { bossFrame: frame, bossBar: fill } = scene.combat
      const canvas = game.canvas.getBoundingClientRect()
      const zoom = canvas.width / 800
      const left = canvas.left + frame.x * zoom
      const center = left + frame.displayWidth * zoom / 2
      const top = canvas.top + frame.y * zoom
      return {
        visible: frame.visible && left >= 0 && left + frame.displayWidth * zoom <= innerWidth,
        centered: Math.abs(center - innerWidth / 2) < 1,
        offset: fill.x - frame.x,
        clear: top > document.getElementById('quick-belt')!.getBoundingClientRect().bottom,
      }
    })).toEqual({ visible: true, centered: true, offset: 20, clear: true })
  }
})
