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

test('Classic persists until the player switches back through Layout', async ({ page }) => {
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
  await page.locator('#pause').tap()
  await page.locator('#layout-button').tap()
  await expect(page.locator('[data-mode=classic]')).toHaveAttribute('aria-pressed', 'true')
  await page.locator('[data-mode=full]').tap()
  await page.locator('#continue').tap()
  await page.locator('[data-pause=resume]').tap()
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

test('a quick slide from Attack to Jump waits for the strike to finish', async ({ page }) => {
  await play(page)
  const client = await page.context().newCDPSession(page)
  const jump = await point(page, 'jump', 1)
  const attack = await point(page, 'attack', 1)
  const canvas = page.locator('canvas')
  const floor = (await canvas.boundingBox())!.y
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [attack] })
  await expect(page.locator('[data-icon=attack]')).toHaveClass(/pushed/)
  await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [jump] })
  await expect(page.locator('[data-icon=jump]')).toHaveClass(/pushed/)
  await expect(page.locator('[data-icon=attack]')).not.toHaveClass(/pushed/)
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  // The camera follows the jump upward after the finger is off the screen.
  await expect.poll(async () => (await canvas.boundingBox())!.y, { intervals: [50] }).toBeGreaterThan(floor + 50)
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

async function startAtShop(page: Page, offset: number) {
  await page.route('**/game/episode0.json', async (route) => {
    const response = await route.fetch()
    const level: Episode = await response.json()
    const shop = level.portals.find((portal) => portal.kind === 2)!
    // Keep the animated gate open so each test starts with the same doorway.
    const room = level.rooms[shop.room]
    room.items = room.items.filter((item) => item.name !== 'Teleport')
    room.enemies = []
    level.start = shop.room
    level.player = [shop.x + offset, shop.y + 62]
    await route.fulfill({ response, json: level })
  })
  await page.goto(url + '?episode=1')
  await expect(page.locator('canvas')).toHaveAttribute('data-room', '805')
}

const back = '#phone-tools [data-command=Escape]'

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
    // The merchant ignores Escape for the first ten ticks of the entrance walk.
    await page.waitForTimeout(350)
    await page.locator(back).tap()
    await expect(page.locator('#controls-overlay')).toBeVisible()
    await expect(page.locator('[data-icon=enter]')).toBeHidden()
  })
}

test('Enter stays hidden one pixel outside the shop', async ({ page }) => {
  await startAtShop(page, -1)
  await expect(page.locator('[data-icon=left]')).toBeVisible()
  await expect(page.locator('[data-icon=enter]')).toBeHidden()
})

test('shop and slot machine expose only their own controls', async ({ page }) => {
  await startAtShop(page, 32)
  await page.locator('[data-icon=enter]').tap()
  const left = page.locator('#phone-tools [data-command=ArrowLeft]')
  const up = page.locator('#phone-tools [data-command=ArrowUp]')
  await expect(left).toBeVisible()
  await expect(up).toBeHidden()
  // A direct tap on the dwarf also checks the canvas hit areas after resizing.
  const canvas = page.locator('canvas')
  const bounds = (await canvas.boundingBox())!
  await expect(async () => {
    await canvas.tap({ position: { x: bounds.width * 509 / 800, y: bounds.height * 457 / 600 } })
    await expect(canvas).toHaveAttribute('data-hero', 'Dwarf2', { timeout: 400 })
  }).toPass({ timeout: 6000 })
  await page.locator('#phone-tools [data-command=Enter]').tap()
  await expect(up).toBeVisible()
  await expect(left).toBeHidden()
  await page.waitForTimeout(350)
  await page.locator(back).tap()
  await expect(left).toBeVisible()
  await page.locator(back).tap()
  await expect(page.locator('[data-icon=pause]')).toBeVisible()
})

test('storage and options return to the same pause menu with a single tap', async ({ page }) => {
  await play(page)
  await page.locator('[data-icon=pause]').tap()
  for (const action of ['save', 'load', 'options']) {
    await page.locator('[data-pause=' + action + ']').tap()
    await expect(page.locator('#phone-paper')).toBeHidden()
    await expect(page.locator('#pad')).toBeHidden()
    await page.locator(back).tap()
    await expect(page.locator('[data-pause=resume]')).toBeVisible()
  }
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

test('Enter uses a portal and respects its return cooldown', async ({ page }) => {
  await page.route('**/game/episode0.json', async (route) => {
    const response = await route.fetch()
    const level: Episode = await response.json()
    level.portals = [
      { id: 1, room: 965, x: 363, y: 337, kind: 0, dest: 2, disabled: false },
      { id: 2, room: 966, x: 363, y: 337, kind: 0, dest: 1, disabled: false },
    ]
    await route.fulfill({ response, json: level })
  })
  await play(page)
  const enter = page.locator('[data-icon=enter]')
  await expect(enter).toHaveText('Enter')
  await enter.tap()
  await expect(page.locator('canvas')).toHaveAttribute('data-room', '966')
  await expect(enter).toBeHidden()
})

test('stair controls appear above and below the fixed walking arrows', async ({ page }) => {
  await page.route('**/game/episode0.json', async (route) => {
    const response = await route.fetch()
    const level: Episode = await response.json()
    const room = level.rooms[level.start]
    room.enemies = []
    room.items = []
    room.messages = []
    level.portals = []
    level.player = [168, 399]
    room.grid = Array.from({ length: 35 }, (_, y) => {
      if (y >= 25) return '#'.repeat(50)
      if (y < 18) return '.'.repeat(50)
      const x = 10 + 24 - y
      return '.'.repeat(x) + 'H' + '.'.repeat(49 - x)
    })
    await route.fulfill({ response, json: level })
  })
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

test('a qualifying score focuses a real name field and returns to the menu by touch', async ({ page }) => {
  await seedSave(page, baseSave({ score: 5000 }))
  await play(page)
  await page.locator('[data-icon=pause]').tap()
  await page.locator('[data-pause=exit]').tap()
  const name = page.getByRole('textbox', { name: 'Leaderboard name' })
  await expect(name).toBeFocused()
  await expect(name).toHaveAttribute('maxlength', '31')
  await name.pressSequentially('Fia Stone')
  await expect(name).toHaveValue('Fia Stone')
  await expect(page.locator('#fullscreen')).toHaveAttribute('aria-label', 'Full screen')
  await page.getByRole('button', { name: 'Save score' }).tap()
  await expect(name).toBeHidden()
  const scores = await page.evaluate(() => JSON.parse(localStorage.getItem('bd2.scores')!))
  expect(scores).toContainEqual({ name: 'Fia Stone', score: 5000 })
  await expect(page.locator('#pad')).toBeHidden()
  await page.locator('#phone-tools [data-command=Enter]').tap()
  await expect(page.locator('canvas')).toHaveAttribute('data-screen', 'menu')
})
