import { captureGame, editMoonWalk, expect, test, startOnStairs, holdKey, releaseKey, type Page } from './fixtures'
import { baseSave, seedSave } from './save-fixture'
import { Touches } from '../web/phone/touches'
import { productDescription } from '../web/shopDescriptions'

const url = process.env.GAME_URL || 'http://127.0.0.1:8082/'
const landscape = { width: 844, height: 390 }
test.use({ viewport: landscape, hasTouch: true, isMobile: true })

async function play(page: Page) {
  await page.goto(url + '?episode=1')
  await expect(page.locator('canvas')).toHaveAttribute('data-room', '965')
  await expect(page.locator('#controls-overlay')).toBeVisible()
}

type GameWindow = Window & { __bd2game: Phaser.Game }

function heroHeight(page: Page) {
  return page.evaluate(() => {
    const game = (window as GameWindow).__bd2game
    const scene = game.scene.scenes[0] as Phaser.Scene & { hero: { y: number } }
    return scene.hero.y
  })
}

function animationsPaused(page: Page) {
  return page.evaluate(() => (window as GameWindow).__bd2game.anims.paused)
}

async function withWeapons(page: Page) {
  const belt = ['bt_charge', 'bt_crescent', 'bt_fireball', 'bt_roller2', 'bt_storm', 'bt_astralrain']
    .map((name) => ({ name, level: 1, ammo: 25, item: false }))
  await seedSave(page, baseSave({ belt }))
  await play(page)
}

test('the original game credit stays on the loading screen and main menu, outside gameplay', async ({ page }) => {
  await page.goto(url)
  const credit = page.locator('#attribution')
  await expect(page.locator('#copyright')).toHaveAttribute('href', 'https://bravedwarves.com/')
  await page.locator('#start-title').tap()
  await expect(credit).toHaveAccessibleName(/GameOver-Games, Ltd/)
  await expect(credit).toHaveAttribute('href', 'https://bravedwarves.com/')
  for (const [width, height] of [[390, 844], [568, 320], [740, 296], [844, 390]]) {
    await page.setViewportSize({ width, height })
    await expect(page.getByRole('button', { name: 'Quit game' })).toBeInViewport({ ratio: 1 })
    await expect(credit).toBeInViewport({ ratio: 1 })
    await credit.tap({ trial: true })
  }
  await page.getByRole('button', { name: 'New game' }).tap()
  await expect(credit).toBeHidden()
  await page.getByRole('button', { name: 'Wizard' }).tap()
  await page.getByRole('button', { name: 'Moon walk' }).tap()
  await expect(page.locator('#controls-overlay')).toBeVisible()
  await expect(credit).toBeHidden()
})

test('the title, menu and episode list fill the screen without the Classic controls', async ({ page }) => {
  await page.goto(url)
  const front = page.locator('#phone-start')
  const list = page.locator('#start-list')
  await expect(page.locator('#start-title')).toBeVisible()
  expect(await front.boundingBox()).toMatchObject(landscape)
  await page.touchscreen.tap(422, 318)
  await page.getByRole('button', { name: 'Load game' }).tap()
  await expect(page.locator('canvas')).toHaveAttribute('data-menu-load', 'true')
  await page.locator('#start-back').tap()
  await page.getByRole('button', { name: 'New game' }).tap()
  await page.getByRole('button', { name: 'Wizard' }).tap()
  const rows = list.getByRole('button')
  await expect(rows).toHaveCount(26)
  for (const [width, height] of [[568, 320], [844, 390], [390, 844]]) {
    await page.setViewportSize({ width, height })
    await expect(page.locator('#pad')).toBeHidden()
    expect(await front.boundingBox()).toMatchObject({ width, height })
    expect(await rows.evaluateAll((buttons) => buttons.every((b) => b.clientHeight >= 44))).toBe(true)
    await expect(page.locator('#start-back')).toBeInViewport({ ratio: 1 })
  }
  await rows.nth(1).tap()
  await expect(page.locator('canvas')).toHaveAttribute('data-episode-status', 'locked')
  await expect(page.locator('#start-hint')).toContainText('Complete Moon walk')
  await page.keyboard.press('ArrowUp')
  await expect(rows.first()).toHaveAttribute('aria-current', 'true')
  await expect(page.locator('#start-hint')).toBeHidden()
  await rows.last().tap()
  await expect(page.locator('#start-hint')).toContainText('Complete Stone Tableland')
  await page.locator('#start-back').tap()
  await expect(page.getByRole('button', { name: 'New game' })).toBeVisible()
})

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
  await expect(page.locator('#phone-paper')).toBeVisible()
  await expect(page.locator('[data-pause=save]')).toBeVisible()
  await page.locator('#phone-map').tap()
  await expect(canvas).toHaveAttribute('data-screen', 'map')
  await expect(pause).toBeHidden()
  await expect(page.locator('#pad')).toBeHidden()
  await expect(page.locator('#phone-tools')).toBeHidden()
  await expect(page.locator('#map-room')).toContainText('Room 965')
  await expect(page.locator('#map-rooms .current')).toHaveCount(1)
  const map = (await page.locator('#room-map').boundingBox())!
  expect(map).toMatchObject(landscape)
  await page.locator('#close-map').tap()
  await pause.tap()
  await expect(canvas).toHaveAttribute('data-screen', 'exit')
  await page.locator('[data-pause=resume]').tap()
  await expect(pause).toBeVisible()
})

test('all pause choices fit on short landscape screens', async ({ page }) => {
  await play(page)
  await page.locator('[data-icon=pause]').tap()
  const actions = page.locator('#pause-actions')
  for (const [width, height] of [[568, 320], [740, 296], [844, 390]]) {
    await page.setViewportSize({ width, height })
    await expect(actions).toBeVisible()
    expect(await actions.evaluate((el) => el.scrollHeight - el.clientHeight)).toBe(0)
    await expect(page.locator('[data-pause=exit]')).toBeInViewport({ ratio: 1 })
  }
})

test('Classic persists until the player switches back through Layout', { tag: '@webkit' }, async ({ page }) => {
  await play(page)
  await page.locator('[data-icon=pause]').tap()
  await page.locator('#phone-settings').tap()
  await page.locator('[data-mode=classic]').tap()
  await page.locator('#continue').tap()
  await page.locator('#jump').tap()
  await expect(page.locator('#pause')).toBeVisible()
  await page.reload()
  await expect(page.locator('canvas')).toHaveAttribute('data-room', '965')
  await expect(page.locator('#controls-overlay')).toBeHidden()
  const layout = page.locator('#layout-button')
  await page.locator('#pause').tap()
  await expect(layout).toBeVisible()
  await expect(page.locator('#phone-menu')).toBeHidden()
  await layout.focus()
  await expect(layout).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.locator('#pause')).toBeVisible()
  await page.locator('#pause').tap()
  await expect(layout).toBeVisible()
  await expect(page.locator('#phone-menu')).toBeHidden()
  await layout.tap()
  await expect(page.locator('[data-mode=classic]')).toHaveAttribute('aria-pressed', 'true')
  await page.locator('[data-mode=full]').tap()
  await page.locator('#continue').tap()
  await page.locator('[data-pause=resume]').tap()
  await expect(page.locator('#controls-overlay')).toBeVisible()
})

test('portrait offers Classic and turning sideways restores Full Screen', { tag: '@webkit' }, async ({ page }) => {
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

test('a quick slide from Attack to Jump waits for the strike to finish', async ({ page }) => {
  await captureGame(page)
  await play(page)
  const client = await page.context().newCDPSession(page)
  const jump = await point(page, 'jump', 1)
  const attack = await point(page, 'attack', 1)
  const floor = await heroHeight(page)
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [attack] })
  await expect(page.locator('[data-icon=attack]')).toHaveClass(/pushed/)
  await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [jump] })
  await expect(page.locator('[data-icon=jump]')).toHaveClass(/pushed/)
  await expect(page.locator('[data-icon=attack]')).not.toHaveClass(/pushed/)
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await expect.poll(() => heroHeight(page), { intervals: [50] }).toBeLessThan(floor - 50)
  await expect(page.locator('#controls-overlay .pushed')).toHaveCount(0)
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

test('lost touch release events stop a held Full Screen direction', async ({ page }) => {
  await page.addInitScript(() => {
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'])
      window.addEventListener(type, (event) => event.stopImmediatePropagation(), { capture: true })
  })
  await play(page)
  const client = await page.context().newCDPSession(page)
  const left = await point(page, 'left', 1)
  const jump = await point(page, 'jump', 2)
  const active = page.locator('#controls-overlay .pushed')
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [left] })
  await expect(active).toHaveCount(1)
  await expect(active).toHaveAttribute('data-icon', 'left')
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await expect(active).toHaveCount(0)

  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [left] })
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [left, jump] })
  await expect(active).toHaveCount(2)
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [left] })
  await expect(active).toHaveCount(1)
  await expect(active).toHaveAttribute('data-icon', 'jump')
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await expect(active).toHaveCount(0)
})

test('a later touch clears a Full Screen direction whose release events were all lost', async ({ page }) => {
  await page.addInitScript(() => {
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture', 'touchend', 'touchcancel'])
      window.addEventListener(type, (event) => event.stopImmediatePropagation(), { capture: true })
  })
  await play(page)
  const client = await page.context().newCDPSession(page)
  const left = await point(page, 'left', 1)
  const right = await point(page, 'right', 2)
  const active = page.locator('#controls-overlay .pushed')
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [left] })
  await expect(active).toHaveAttribute('data-icon', 'left')
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await expect(active).toHaveCount(1)
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [right] })
  await expect(active).toHaveCount(1)
  await expect(active).toHaveAttribute('data-icon', 'right')
})

test('an unrelated Full Screen touch clears a stale direction at the same touch count', async ({ page }) => {
  await page.addInitScript(() => {
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture', 'touchend', 'touchcancel'])
      window.addEventListener(type, (event) => event.stopImmediatePropagation(), { capture: true })
  })
  await play(page)
  const client = await page.context().newCDPSession(page)
  const left = await point(page, 'left', 1)
  const canvas = (await page.locator('canvas').boundingBox())!
  const active = page.locator('#controls-overlay .pushed')
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [left] })
  await expect(active).toHaveAttribute('data-icon', 'left')
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await expect(active).toHaveCount(1)
  await client.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ id: 2, x: canvas.x + canvas.width / 2, y: canvas.y + canvas.height / 3 }],
  })
  await expect(active).toHaveCount(0)
})

test('the picker and rotate prompt pause sprite animations until play resumes', async ({ page }) => {
  await captureGame(page)
  await withWeapons(page)
  const paused = () => animationsPaused(page)
  await expect.poll(paused).toBe(false)
  await page.locator('[data-icon=weapon]').tap()
  await expect.poll(paused).toBe(true)
  await page.locator('#close-weapons').tap()
  await expect.poll(paused).toBe(false)
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(page.locator('#rotatePhone')).toBeVisible()
  await expect.poll(paused).toBe(true)
  await page.setViewportSize(landscape)
  await expect.poll(paused).toBe(false)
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

test('the full screen camera follows a jump', async ({ page }) => {
  await captureGame(page)
  await play(page)
  await expect.poll(() => heroHeight(page)).toBe(399)
  const canvas = page.locator('canvas')
  const initialY = (await canvas.boundingBox())!.y
  await page.locator('[data-icon=jump]').tap()
  await expect.poll(async () => (await canvas.boundingBox())!.y, { intervals: [50] })
    .toBeGreaterThan(initialY + 40)
})

test('jump, movement, map and storage work after dismissing the focused weapon picker', async ({ page }) => {
  await captureGame(page)
  await withWeapons(page)
  const switcher = page.locator('[data-icon=weapon]')
  const canvas = page.locator('canvas')
  await switcher.focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('#weapon-picker')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(switcher).toBeFocused()
  const floor = await heroHeight(page)
  await page.keyboard.down('Space')
  await expect.poll(() => heroHeight(page), { intervals: [50] }).toBeLessThan(floor - 40)
  await page.keyboard.up('Space')
  await expect(page.locator('#weapon-picker')).toBeHidden()
  await holdKey(page, 'ArrowRight')
  await expect(canvas).toHaveAttribute('data-room', '966', { timeout: 6000 })
  await releaseKey(page, 'ArrowRight')
  await switcher.focus()
  await page.keyboard.press('Tab')
  await expect(page.locator('#room-map')).toBeVisible()
  await page.locator('#close-map').tap()
  await expect(switcher).toBeVisible()
  for (const key of ['s', 'l']) {
    await switcher.focus()
    await page.keyboard.press(key)
    await expect(page.locator('html')).toHaveAttribute('data-phone-view', 'storage')
    await page.locator(back).tap()
    await expect(switcher).toBeVisible()
  }
})

for (const [name, text, expected] of [
  ['door', '\nCollect all golden keys\n\nto open this door.', 'Collect all golden keys\n\nto open this door.'],
  ['shop', 'This is a shop.\n\nWhen it opens use DOWN\n\nbutton to go in.', 'This is a shop.\n\nWhen it opens tap Enter to go in.'],
  ['portal', 'Use DOWN button to activate it.', 'Tap Enter to activate it.'],
]) {
  test('the ' + name + ' note keeps its paragraphs and describes the phone controls', async ({ page }) => {
    await editMoonWalk(page, (level) => {
      const [x, y] = level.player
      level.rooms[level.start].messages = [{ x, y, text }]
    })
    await page.goto(url + '?episode=1')
    const note = page.locator('#note-text')
    await expect(note).toBeVisible()
    expect(await note.innerText()).toBe(expected)
    await page.getByRole('button', { name: 'Continue' }).tap()
    await expect(page.locator('#controls-overlay')).toBeVisible()
  })
}

test('overlapping scrolls show the next note even without a frame between them', async ({ page }) => {
  await captureGame(page)
  await editMoonWalk(page, (level) => {
    const [x, y] = level.player
    level.rooms[level.start].messages = ['First', 'Second'].map((text) => ({ x, y, text }))
  })
  await page.goto(url + '?episode=1')
  const note = page.locator('#note-text')
  await expect(note).toHaveText('First')
  await page.evaluate(() => {
    // Pick up the second scroll before Phaser's next postupdate refreshes the phone.
    document.getElementById('close-note')!.click()
    const scene = (window as GameWindow).__bd2game.scene.scenes[0]
    scene.update(0, 32)
  })
  await expect(note).toHaveText('Second')
  await page.locator('#close-note').tap()
  await expect(page.locator('#controls-overlay')).toBeVisible()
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

async function startAtShop(page: Page, offset: number) {
  await editMoonWalk(page, (level) => {
    const shop = level.portals.find((portal) => portal.kind === 2)!
    // Keep the animated gate open so each test starts with the same doorway.
    const room = level.rooms[shop.room]
    room.items = room.items.filter((item) => item.name !== 'Teleport')
    room.enemies = []
    room.items.push({ name: 'GoldCoin', x: shop.x + offset, y: shop.y + 48, score: 50000 })
    level.start = shop.room
    level.player = [shop.x + offset, shop.y + 62]
  })
  await page.goto(url + '?episode=1')
  await expect(page.locator('canvas')).toHaveAttribute('data-room', '805')
}

const back = '#storage-back'

for (const [offset, direction] of [[0, 'left'], [63, 'right']] as const) {
  test('Enter beats movement at the ' + direction + ' edge of the shop', async ({ page }) => {
    await startAtShop(page, offset)
    await expect(page.locator('[data-icon=enter]')).toBeVisible()
    const client = await page.context().newCDPSession(page)
    const touchPoints = [await point(page, 'enter', 1), await point(page, direction, 2)]
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints })
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await expect(page.locator('html')).toHaveAttribute('data-phone-view', 'shop')
    await expect(page.locator('#controls-overlay')).toBeHidden()
    await expect(page.locator('#pad')).toBeHidden()
    expect((await page.locator('canvas').boundingBox())!.height).toBe(landscape.height)
    await page.locator('#leave-shop').tap()
    await expect(page.locator('#controls-overlay')).toBeVisible()
    await expect(page.locator('[data-icon=enter]')).toBeHidden()
  })
}

test('entering the shop still advances movement effects', async ({ page }) => {
  await captureGame(page)
  await startAtShop(page, 32)
  await expect(page.locator('[data-icon=enter]')).toBeVisible()
  const remaining = await page.evaluate(() => {
    const game = (window as GameWindow).__bd2game
    const scene = game.scene.scenes[0] as Phaser.Scene & { hero: { slow: number } }
    scene.hero.slow = 10
    document.querySelector<HTMLButtonElement>('[data-icon=enter]')!.click()
    scene.update(0, 16)
    return scene.hero.slow
  })
  expect(remaining).toBe(9)
  await expect(page.locator('#shop-controls')).toBeVisible()
})

test('Enter stays hidden one pixel outside the shop', async ({ page }) => {
  await startAtShop(page, -1)
  await expect(page.locator('[data-icon=left]')).toBeVisible()
  await expect(page.locator('[data-icon=enter]')).toBeHidden()
})

test('the shop confirms a purchase, swaps dwarves and blocks purchases behind the machine', async ({ page }) => {
  await captureGame(page)
  await startAtShop(page, 32)
  await page.locator('[data-icon=enter]').tap()
  await expect(page.locator('#phone-tools')).toBeHidden()
  await expect(page.locator('#swap-dwarf')).toBeEnabled()
  const stock = page.locator('#shop-stock button')
  const item = stock.first()
  const price = Number(await item.locator('span').innerText())
  const score = page.locator('#shop-score')
  await expect(score).toHaveText('Score 50000')
  await item.tap()
  const productName = await page.evaluate(() => {
    const game = (window as GameWindow).__bd2game
    const scene = game.scene.scenes[0] as Phaser.Scene & {
      shop: { inv: { stock: ({ name: string } | undefined)[] } }
    }
    return scene.shop.inv.stock.find(Boolean)!.name
  })
  await expect(page.locator('#buy-description')).toHaveText(productDescription(productName))
  await expect.poll(() => animationsPaused(page)).toBe(true)
  await page.locator('#cancel-buy').tap()
  await expect.poll(() => animationsPaused(page)).toBe(false)
  await expect(score).toHaveText('Score 50000')
  await item.tap()
  await page.keyboard.press('Escape')
  await expect(page.locator('#buy-dialog')).toBeHidden()
  await expect(score).toHaveText('Score 50000')
  await item.tap()
  await page.locator('#confirm-buy').tap()
  await expect(score).toHaveText('Score ' + (50000 - price))
  await expect(item).toBeDisabled()
  await page.locator('#shop-dwarf').tap()
  await expect(page.locator('canvas')).toHaveAttribute('data-hero', 'Dwarf2')
  await page.locator('#swap-dwarf').tap()
  await expect(page.locator('canvas')).toHaveAttribute('data-hero', 'Dwarf1')
  await expect(item).toBeDisabled()
  await page.locator('#play-slots').tap()
  await expect(page.locator('#shop-controls')).toBeHidden()
  for (let i = 0; i < 3; i++) await page.keyboard.press('Shift+Tab')
  await expect(page.locator('#shop-controls :focus')).toHaveCount(0)
  const bet = page.locator('#slot-bet')
  const amounts = page.locator('#bet-amounts button')
  await amounts.first().tap()
  await amounts.first().tap()
  await expect(bet).toHaveText('200')
  await page.locator('#clear-bet').tap()
  await expect(bet).toHaveText('0')
  await expect(page.locator('#spin')).toBeDisabled()
  await expect(page.locator('#slot-score')).toHaveText(String(50000 - price))
  await page.locator('#leave-slots').tap()
  await expect(score).toHaveText('Score ' + (50000 - price))
  await expect(item).toBeDisabled()
  await page.locator('#leave-shop').tap()
  await expect(page.locator('[data-icon=pause]')).toBeVisible()
})

test('the shop header and the original HUD agree after a winning spin', async ({ page }) => {
  await captureGame(page)
  await startAtShop(page, 32)
  await page.locator('[data-icon=enter]').tap()
  await page.locator('#play-slots').tap()
  await page.locator('#bet-amounts button').first().tap()

  // The original A+S+D shortcut guarantees a 20x payout on a 100-point bet.
  for (const key of ['a', 's', 'd']) await page.keyboard.down(key)
  await page.locator('#spin').tap()
  await expect(page.locator('#slot-score')).toHaveText('51900', { timeout: 10000 })
  for (const key of ['a', 's', 'd']) await page.keyboard.up(key)
  await page.locator('#leave-slots').tap()
  await expect(page.locator('#shop-score')).toHaveText('Score 51900')

  const hudScore = await page.evaluate(() => {
    const game = (window as GameWindow).__bd2game
    const scene = game.scene.scenes[0] as Phaser.Scene & { hud: Phaser.GameObjects.Container }
    const images = scene.hud.list as Phaser.GameObjects.Image[]
    return images.filter((image) => image.texture.key === 'digits' && image.y === 556)
      .map((image) => image.frame.name).join('')
  })
  expect(hudScore).toBe('51900')
})

test('touch options persist from the title and preserve keyboard bindings', async ({ page }) => {
  await page.goto(url)
  await page.locator('#start-title').tap()
  await page.getByRole('button', { name: 'Options' }).tap()
  await expect(page.locator('#phone-tools')).toBeHidden()
  const options = page.locator('#game-options')
  for (const [width, height] of [[568, 320], [740, 296], [390, 844], [844, 390]]) {
    await page.setViewportSize({ width, height })
    await expect(page.locator('#options-done')).toBeInViewport({ ratio: 1 })
    await expect(page.locator('#gamepad-mode')).toBeInViewport({ ratio: 1 })
    expect(await options.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1)
  }
  await page.locator('#show-controls').tap()
  await expect(page.locator('#touch-guide')).toContainText('Tap Enter')
  await page.locator('#show-controls').tap()
  await page.locator('#music-volume').tap()
  await page.getByRole('button', { name: 'Medium' }).tap()
  await page.locator('#child-mode').tap()
  await page.locator('#gamepad-mode').tap()
  await page.locator('#options-done').tap()
  await expect(page.locator('#start-list')).toBeVisible()
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('bd2.settings')!))
  expect(saved).toMatchObject({
    musicVolume: 50, detail: 1, parentMode: true, gamepad: true, keys: { jump: 'Space', fire: 'ControlLeft' },
  })
  await page.reload()
  await page.locator('#start-title').tap()
  await page.getByRole('button', { name: 'Options' }).tap()
  await expect(page.locator('#child-mode')).toHaveAttribute('aria-checked', 'true')
  await expect(page.locator('#music-volume')).toHaveValue('50')
  await page.locator('#music-volume').focus()
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('#music-volume')).toHaveValue('55')
  await page.keyboard.press('Escape')
  await expect(page.locator('#start-list')).toBeVisible()
})

test('storage and options return to the same pause menu with a single tap', async ({ page }) => {
  await play(page)
  await page.locator('[data-icon=pause]').tap()
  for (const action of ['save', 'load', 'options']) {
    await page.locator('[data-pause=' + action + ']').tap()
    await expect(page.locator('#phone-paper')).toBeHidden()
    await expect(page.locator('#pad')).toBeHidden()
    await page.locator(action === 'options' ? '#options-done' : back).tap()
    await expect(page.locator('[data-pause=resume]')).toBeVisible()
  }
})

test('full-screen slots survive rotation, confirm replacement and restore the saved room', { tag: '@webkit' }, async ({ page }) => {
  await play(page)
  const pause = page.locator('[data-icon=pause]')
  const slots = page.locator('#save-slots button')
  const saved = () => page.evaluate(() => localStorage.getItem('bd2.save.3'))
  await pause.tap()
  await page.locator('[data-pause=load]').tap()
  await expect(page.locator('#storage-hint')).toHaveText('No saved games')
  await expect(page.locator('#save-slots button:disabled')).toHaveCount(5)
  await page.locator(back).tap()
  await page.locator('[data-pause=save]').tap()
  await expect(page.locator('#phone-tools')).toBeHidden()
  for (const [width, height] of [[568, 320], [740, 296], [844, 390]]) {
    await page.setViewportSize({ width, height })
    // WebKit rounds the intersection rectangle to whole pixels. Compare the
    // actual row and scroll bounds so a fractional-width row can still fit.
    await expect.poll(() => slots.evaluateAll((rows) => {
      if (rows.length !== 5) return false
      const list = rows[0].parentElement!.getBoundingClientRect()
      return rows.every((row) => {
        const rect = row.getBoundingClientRect()
        return rect.height >= 44 &&
          rect.top >= Math.max(0, list.top) && rect.bottom <= Math.min(innerHeight, list.bottom) &&
          rect.left >= Math.max(0, list.left) && rect.right <= Math.min(innerWidth, list.right)
      })
    })).toBe(true)
  }
  await slots.nth(2).tap()
  await expect(pause).toBeVisible()
  const original = await saved()
  expect(JSON.parse(original!)).toMatchObject({ levelX: 5, levelY: 12 })
  await holdKey(page, 'ArrowRight')
  await expect(page.locator('canvas')).toHaveAttribute('data-room', '966', { timeout: 6000 })
  await releaseKey(page, 'ArrowRight')
  await pause.tap()
  await page.locator('[data-pause=save]').tap()
  await slots.nth(2).tap()
  await expect(page.locator('#overwrite-dialog')).toBeVisible()
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(page.locator('#rotatePhone')).toBeVisible()
  await page.setViewportSize(landscape)
  await expect(page.locator('#overwrite-dialog')).toBeHidden()
  await slots.nth(2).tap()
  await page.locator('#cancel-overwrite').tap()
  expect(await saved()).toBe(original)
  await page.locator(back).tap()
  await page.locator('[data-pause=load]').tap()
  await expect(slots.nth(2)).toContainText('Room 965')
  await slots.nth(2).tap()
  await expect(page.locator('canvas')).toHaveAttribute('data-room', '965')
  await expect(pause).toBeVisible()
  await pause.tap()
  await page.locator('[data-pause=save]').tap()
  await slots.nth(2).tap()
  const writes = await page.evaluateHandle(() => {
    const writes: string[] = []
    const setItem = Storage.prototype.setItem
    Storage.prototype.setItem = function (key, value) {
      setItem.call(this, key, value)
      if (key === 'bd2.save.3') writes.push(value)
    }
    return writes
  })
  await page.locator('#confirm-overwrite').tap()
  await expect(page.locator('#overwrite-dialog')).toBeHidden()
  await expect(pause).toBeVisible()
  expect(await writes.jsonValue()).toEqual([await saved()])
})

test('main menu shows the saved dwarf and room, reports a blocked load and can retry', async ({ page }) => {
  await page.goto(url)
  await page.locator('#start-title').tap()
  await page.evaluate((save) => {
    localStorage.setItem('bd2.save.2', JSON.stringify(save))
    const set = Storage.prototype.setItem
    Storage.prototype.setItem = function (key, value) {
      if (key === 'bd2.pending-load') {
        Storage.prototype.setItem = set
        throw new Error('Storage blocked')
      }
      set.call(this, key, value)
    }
  }, baseSave({ hero: 2, score: 2300, belt: [{ name: 'bt_axe', level: 1, ammo: 500, item: false }] }))
  await page.getByRole('button', { name: 'Load game' }).tap()
  const slot = page.locator('#start-list button').nth(1)
  await slot.tap()
  await expect(page.locator('canvas')).toHaveAttribute('data-storage-error', /Load failed/)
  await expect(page.locator('#start-hint')).toContainText('Load failed')
  await expect(slot).toContainText('Warrior · Room 965 · Score 2300')
  await slot.tap()
  await expect(page.locator('canvas')).toHaveAttribute('data-hero', 'Dwarf2')
  await expect(page.locator('[data-icon=pause]')).toBeVisible()
})

test('storage failures on a phone leave the slots and back button usable', async ({ page }) => {
  await play(page)
  await page.evaluate(() => {
    Storage.prototype.setItem = () => { throw new DOMException('Full', 'QuotaExceededError') }
  })
  await page.locator('[data-icon=pause]').tap()
  await page.locator('[data-pause=save]').tap()
  await page.locator('#save-slots button').first().tap()
  await expect(page.locator('#storage-hint')).toContainText('Save failed')
  await page.locator(back).tap()
  await expect(page.locator('[data-pause=resume]')).toBeVisible()
})

test('the map follows exploration and preserves item visibility', async ({ page }) => {
  await seedSave(page, baseSave({ map: true, pendant: true }))
  await play(page)
  await page.locator('[data-icon=pause]').tap()
  await page.locator('#phone-map').tap()
  await expect(page.locator('#map-rooms .visited')).toHaveCount(1)
  await expect(page.locator('#map-rooms .unvisited').first()).toBeVisible()
  await expect(page.locator('#map-rooms .portal').first()).toBeVisible()
  await expect(page.locator('#map-rooms .key')).toHaveCount(0)
  await page.setViewportSize({ width: 568, height: 320 })
  await page.locator('#close-map').tap()
  await expect(page.locator('[data-icon=pause]')).toBeVisible()
})

test('walking arrows reverse and cancel while the other thumb jumps', async ({ page }) => {
  await play(page)
  const pad = page.locator('#walk')
  await expect(pad.locator('button:visible')).toHaveCount(2)
  await expect(page.locator('[data-icon=jump]')).toHaveAccessibleName('Jump')
  const client = await page.context().newCDPSession(page)
  const right = await point(page, 'right', 1)
  const left = await point(page, 'left', 1)
  const jump = await point(page, 'jump', 2)
  const pressed = pad.locator('.pushed')
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [right] })
  await expect(pressed).toHaveAttribute('data-icon', 'right')
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [right, jump] })
  await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [left, jump] })
  await expect(pressed).toHaveAttribute('data-icon', 'left')
  await expect(page.locator('[data-icon=jump]')).toHaveClass(/pushed/)
  await client.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] })
  await expect(page.locator('#controls-overlay .pushed')).toHaveCount(0)
})

for (const activation of ['tap', 'click'] as const) {
  test(activation + ' on Enter uses a portal and respects its return cooldown', async ({ page }) => {
    await editMoonWalk(page, (level) => {
      level.portals = [
        { id: 1, room: 965, x: 363, y: 337, kind: 0, dest: 2, disabled: false },
        { id: 2, room: 966, x: 363, y: 337, kind: 0, dest: 1, disabled: false },
      ]
    })
    await play(page)
    const enter = page.locator('[data-icon=enter]')
    await expect(enter).toHaveText('Enter')
    if (activation === 'tap') await enter.tap()
    else await enter.evaluate((button: HTMLButtonElement) => button.click())
    await expect(page.locator('canvas')).toHaveAttribute('data-room', '966')
    await expect(enter).toBeHidden()
  })
}

test('stair controls appear above and below the fixed walking arrows', async ({ page }) => {
  await startOnStairs(page)
  await play(page)
  const jump = page.locator('[data-icon=jump]')
  const client = await page.context().newCDPSession(page)
  const descend = page.locator('[data-icon=descend]')
  await expect(page.locator('[data-icon=climb]')).toBeVisible()
  await expect(descend).toBeHidden()
  const left = await point(page, 'left', 1)
  const right = await point(page, 'right', 1)
  const up = await point(page, 'climb', 1)
  expect(up.x).toBeCloseTo((left.x + right.x) / 2, 1)
  expect(up.y).toBeLessThan(left.y)

  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [up] })
  await expect(jump).toBeDisabled()
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await expect(descend).toBeVisible()
  const down = await point(page, 'descend', 2)
  expect(down.x).toBeCloseTo(up.x, 1)
  expect(down.y).toBeGreaterThan(left.y)
  expect(await point(page, 'left', 1)).toEqual(left)
  expect(await point(page, 'right', 1)).toEqual(right)
  expect(await point(page, 'climb', 1)).toEqual(up)

  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [down] })
  await expect(jump).toBeEnabled()
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await expect(page.locator('#walk .pushed')).toHaveCount(0)
  await expect(descend).toBeHidden()
  expect(await point(page, 'left', 1)).toEqual(left)
  expect(await point(page, 'right', 1)).toEqual(right)
})

test('a qualifying score focuses a real name field and returns to the menu by touch', { tag: '@webkit' }, async ({ page }) => {
  await seedSave(page, baseSave({ score: 5000 }))
  await play(page)
  await page.locator('[data-icon=pause]').tap()
  await page.locator('[data-pause=exit]').tap()
  const name = page.getByRole('textbox', { name: 'Leaderboard name' })
  await expect(name).toBeFocused()
  await expect(name).toHaveAttribute('maxlength', '31')
  const fullscreen = page.locator('#fullscreen')
  const label = await fullscreen.getAttribute('aria-label')
  await name.pressSequentially('Fia Stone')
  await expect(name).toHaveValue('Fia Stone')
  await expect(fullscreen).toHaveAttribute('aria-label', label!)
  await expect(page.locator('#fullscreen-help')).toBeHidden()
  await page.getByRole('button', { name: 'Save score' }).tap()
  await expect(name).toBeHidden()
  const scores = await page.evaluate(() => JSON.parse(localStorage.getItem('bd2.scores')!))
  expect(scores).toContainEqual({ name: 'Fia Stone', score: 5000 })
  await expect(page.locator('#pad')).toBeHidden()
  await page.locator('#phone-tools [data-command=Enter]').tap()
  await expect(page.locator('canvas')).toHaveAttribute('data-screen', 'menu')
})
