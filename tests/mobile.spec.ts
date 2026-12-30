import { expect, test, type Page } from './fixtures'
import { baseSave, seedSave } from './save-fixture'
import { Touches } from '../web/phone/touches'
import type { Episode } from '../web/world'

const url = process.env.GAME_URL || 'http://127.0.0.1:8082/'
const landscape = { width: 844, height: 390 }
test.use({ viewport: landscape, hasTouch: true, isMobile: true })

async function play(page: Page) {
  await page.goto(url + '?episode=1')
  await expect(page.locator('canvas')).toHaveAttribute('data-room', '965')
  await expect(page.locator('#controls-overlay')).toBeVisible()
}

async function withWeapons(page: Page) {
  const belt = ['bt_charge', 'bt_crescent', 'bt_fireball', 'bt_roller2', 'bt_storm', 'bt_astralrain']
    .map((name) => ({ name, level: 1, ammo: 25, item: false }))
  await seedSave(page, baseSave({ belt }))
  await play(page)
}

test('Full Screen fills the phone and returns from the map and game menu', async ({ page }) => {
  await play(page)
  const canvas = page.locator('canvas')
  const pause = page.locator('[data-icon=pause]')
  const box = (await canvas.boundingBox())!
  expect(box.width).toBe(landscape.width)
  expect(box.y).toBeLessThanOrEqual(0)
  expect(box.y + box.height).toBeGreaterThanOrEqual(landscape.height)
  await expect(page.locator('#game-life')).toHaveAttribute('aria-label', /Health .* lives 1/)
  for (const selector of ['.mount', '.heart-fill', '.remaining i']) {
    const path = await page.locator('#game-life ' + selector).evaluate((node) => {
      const image = getComputedStyle(node).backgroundImage
      return new URL(image.slice(5, -2)).pathname
    })
    expect(path).toMatch(/^\/game\//)
  }
  await expect(page.locator('[data-icon=weapon]')).toBeHidden()
  await pause.tap()
  await page.locator('#phone-map').tap()
  await expect(canvas).toHaveAttribute('data-screen', 'map')
  await expect(pause).toBeHidden()
  await page.locator('#map').tap()
  await pause.tap()
  await page.locator('#game-menu-button').tap()
  await expect(canvas).toHaveAttribute('data-screen', 'exit')
  await page.locator('#jump').tap()
  await expect(pause).toBeVisible()
})

test('Classic persists until the player switches back through Layout', async ({ page }) => {
  await play(page)
  await page.locator('[data-icon=pause]').tap()
  await page.locator('[data-mode=classic]').tap()
  await page.locator('#continue').tap()
  await expect(page.locator('#pause')).toBeVisible()
  await page.reload()
  await expect(page.locator('canvas')).toHaveAttribute('data-room', '965')
  await expect(page.locator('#controls-overlay')).toBeHidden()
  await page.locator('#pause').tap()
  await page.locator('#layout-button').tap()
  await expect(page.locator('[data-mode=classic]')).toHaveAttribute('aria-pressed', 'true')
  await page.locator('[data-mode=full]').tap()
  await page.locator('#continue').tap()
  await page.locator('#jump').tap()
  await expect(page.locator('#controls-overlay')).toBeVisible()
})

test('portrait offers Classic and turning sideways restores Full Screen', async ({ page }) => {
  await play(page)
  const portrait = { width: 390, height: 844 }
  await page.setViewportSize(portrait)
  await expect(page.locator('#rotatePhone')).toBeVisible()
  await page.setViewportSize(landscape)
  await expect(page.locator('#controls-overlay')).toBeVisible()
  await page.setViewportSize(portrait)
  await page.locator('#vertical').tap()
  await expect(page.locator('#rotatePhone')).toBeHidden()
  await expect(page.locator('#attack')).toBeVisible()
})

async function point(page: Page, icon: string, id: number) {
  const box = (await page.locator('[data-icon=' + icon + ']').boundingBox())!
  return { id, x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

test('a running jump can roll into an attack without releasing the movement thumb', async ({ page }) => {
  await withWeapons(page)
  await page.locator('[data-icon=weapon]').tap()
  await page.locator('#armory button').nth(1).tap()
  const ammo = page.locator('[data-icon=attack] .ammo')
  await expect(ammo).toHaveText('25')
  const client = await page.context().newCDPSession(page)
  const right = await point(page, 'right', 1)
  const jump = await point(page, 'jump', 2)
  const attack = await point(page, 'attack', 2)
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [right] })
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [right, jump] })
  await expect(page.locator('[data-icon=jump]')).toHaveClass(/pushed/)
  await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [right, attack] })
  await expect(ammo).toHaveText('24')
  await expect(page.locator('[data-icon=right]')).toHaveClass(/pushed/)
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
})

test('jump and walk release independently across rooms', async ({ page }) => {
  await play(page)
  const client = await page.context().newCDPSession(page)
  const right = await point(page, 'right', 1)
  const jump = await point(page, 'jump', 2)
  const active = page.locator('#controls-overlay .pushed')
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [right] })
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [right, jump] })
  await expect(active).toHaveCount(2)
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [jump] })
  await expect(active).toHaveAttribute('data-icon', 'right')
  await expect(page.locator('canvas')).toHaveAttribute('data-room', '966', { timeout: 6000 })
  await client.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] })
  await expect(active).toHaveCount(0)
})

test('pinning the belt lets a tap change the equipped weapon and ammo', async ({ page }) => {
  await withWeapons(page)
  const switcher = page.locator('[data-icon=weapon]')
  await switcher.tap()
  await expect(page.locator('#armory button')).toHaveCount(6)
  await page.locator('#pin-belt').tap()
  await page.locator('#quick-belt button').nth(1).tap()
  await expect(page.locator('[data-icon=attack] .weapon-glyph')).toHaveAttribute('data-weapon', 'bt_crescent')
  await expect(page.locator('[data-icon=attack] .ammo')).toHaveText('25')
  await page.reload()
  await expect(page.locator('#quick-belt')).toBeVisible()
  await switcher.tap()
  await expect(page.locator('#quick-belt')).toBeHidden()
})

test('closing the picker restores focus without swallowing weapon and menu shortcuts', async ({ page }) => {
  await withWeapons(page)
  const switcher = page.locator('[data-icon=weapon]')
  await switcher.focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('#weapon-picker')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(switcher).toBeFocused()
  const weapon = page.locator('[data-icon=attack] .weapon-glyph')
  await page.keyboard.press('x')
  await expect(weapon).toHaveAttribute('data-weapon', 'bt_crescent')
  await page.keyboard.press('z')
  await expect(weapon).toHaveAttribute('data-weapon', 'bt_fireball')
  await page.keyboard.press('Escape')
  await expect(page.locator('canvas')).toHaveAttribute('data-screen', 'exit')
})

test('cancel drops a slide without losing a completed tap from another finger', () => {
  const touches = new Touches<string>()
  touches.press(1, 'jump')
  touches.press(1, 'attack')
  touches.press(2, 'enter')
  touches.release(2, false)
  touches.release(1, true)
  expect(touches.held('jump')).toBe(false)
  expect(touches.held('attack')).toBe(false)
  expect(touches.held('enter')).toBe(true)
  touches.finishTick()
  expect(touches.held('enter')).toBe(false)
})

test('Enter opens the shop and Back returns to Full Screen', async ({ page }) => {
  await page.route('**/game/episode0.json', async (route) => {
    const response = await route.fetch()
    const level: Episode = await response.json()
    const shop = level.portals.find((portal) => portal.kind === 2)!
    // Omit the animated gate that otherwise closes this shop for its first 20 seconds.
    const room = level.rooms[shop.room]
    room.items = room.items.filter((item) => item.name !== 'Teleport')
    level.start = shop.room
    level.player = [shop.x + 32, shop.y + 62]
    await route.fulfill({ response, json: level })
  })
  await page.goto(url + '?episode=1')
  await page.locator('[data-icon=enter]').tap()
  await expect(page.locator('#pad')).toHaveClass(/selecting/)
  await expect(page.locator('#controls-overlay')).toBeHidden()
  // The merchant ignores Escape for the first ten ticks of the entrance walk.
  await page.waitForTimeout(350)
  await page.locator('#jump').tap()
  await expect(page.locator('#controls-overlay')).toBeVisible()
  await expect(page.locator('[data-icon=enter]')).toBeHidden()
})
