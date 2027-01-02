import { captureGame, test, expect, type Page } from './fixtures'
import type { Episode } from '../web/world'

const url = process.env.GAME_URL || 'http://127.0.0.1:8082/'
test.use({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 3 })

async function useClassicLayout(page: Page) {
  await page.addInitScript(() => localStorage.setItem('bd2.touch.layout', 'classic'))
}

test('portrait loading covers the viewport even when a download fails', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.route('**/game/Dwarf1.png*', (route) => route.abort())
  await page.goto(url + '?episode=1')
  await expect(page.locator('#retry')).toBeVisible()
  expect(await page.locator('#loading').boundingBox()).toEqual({ x: 0, y: 0, ...page.viewportSize() })
})

test('phone controls stay outside the playfield in either orientation', async ({ page }) => {
  await useClassicLayout(page)
  await page.goto(url + '?episode=1')
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-room', '965')
  await expect(page.locator('.guide')).toBeHidden()
  expect(await canvas.boundingBox()).toMatchObject({ width: 448, height: 336 })
  for (const [width, height] of [
    [844, 390],
    [844, 320],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height })
    const game = (await canvas.boundingBox())!
    expect(game.width / game.height).toBeCloseTo(4 / 3, 2)
    for (const control of await page.locator('#pad button:visible,#fullscreen:visible').all()) {
      const box = (await control.boundingBox())!
      expect(box.x >= 0 && box.y >= 0 && box.x + box.width <= width && box.y + box.height <= height).toBe(
        true,
      )
      expect(
        box.x + box.width <= game.x - 6 ||
          box.x >= game.x + game.width + 6 ||
          box.y + box.height <= game.y - 6 ||
          box.y >= game.y + game.height + 6,
      ).toBe(true)
    }
  }
})

test('phone viewport stays at 1x and resists pinch, double-tap and pan', async ({ page }) => {
  await useClassicLayout(page)
  await page.goto(url + '?episode=1')
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-room', '965')
  const viewport = page.locator('meta[name="viewport"]')
  await expect(viewport).toHaveAttribute('content', /maximum-scale=1/)
  await expect(viewport).toHaveAttribute('content', /user-scalable=no/)
  expect(
    await page.evaluate(() => ({
      html: getComputedStyle(document.documentElement).touchAction,
      body: getComputedStyle(document.body).touchAction,
      canvas: getComputedStyle(document.querySelector('canvas')!).touchAction,
      pad: getComputedStyle(document.getElementById('pad')!).touchAction,
    })),
  ).toEqual({ html: 'none', body: 'none', canvas: 'none', pad: 'none' })
  const blocked = await page.evaluate(() =>
    ['gesturestart', 'gesturechange', 'gestureend', 'dblclick'].map((type) =>
      document.dispatchEvent(new Event(type, { cancelable: true })),
    ),
  )
  expect(blocked).toEqual([false, false, false, false])
  expect(
    await page.evaluate(() => {
      const touches = [1, 2].map(
        (identifier) => new Touch({ identifier, target: document.body, clientX: 100 * identifier, clientY: 100 }),
      )
      const event = new TouchEvent('touchmove', {
        touches,
        changedTouches: touches,
        cancelable: true,
        bubbles: true,
      })
      document.body.dispatchEvent(event)
      return event.defaultPrevented
    }),
  ).toBe(true)
  const client = await page.context().newCDPSession(page)
  await client.send('Input.synthesizePinchGesture', {
    x: 422,
    y: 195,
    scaleFactor: 2,
    relativeSpeed: 800,
    gestureSourceType: 'touch',
  })
  const attack = (await page.locator('#attack').boundingBox())!
  for (let i = 0; i < 2; i++) {
    await page.touchscreen.tap(attack.x + attack.width / 2, attack.y + attack.height / 2)
    await page.waitForTimeout(60)
  }
  expect(
    await page.evaluate(() => ({
      scale: visualViewport!.scale,
      left: visualViewport!.offsetLeft,
      top: visualViewport!.offsetTop,
      scrollX,
      scrollY,
    })),
  ).toEqual({ scale: 1, left: 0, top: 0, scrollX: 0, scrollY: 0 })
})

test('gesture guards keep ordinary button taps working', async ({ page }) => {
  await useClassicLayout(page)
  await page.goto(url + '?episode=1')
  await expect(page.locator('canvas')).toHaveAttribute('data-room', '965')
  const button = page.locator('#fullscreen')
  await button.tap()
  await expect(button).toHaveAttribute('aria-label', 'Exit full screen')
  await button.tap()
  await expect(button).toHaveAttribute('aria-label', 'Full screen')
})

test('two fingers, independent release, room transition, cancel and menu', async ({ page }) => {
  await useClassicLayout(page)
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(url + '?episode=1')
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-room', '965')
  const client = await page.context().newCDPSession(page)
  const point = async (selector: string, id: number) => {
    const b = (await page.locator(selector).boundingBox())!
    return { id, x: b.x + b.width / 2, y: b.y + b.height / 2 }
  }
  const right = await point('[data-code="ArrowRight"]', 1)
  const jump = await point('#jump', 2)
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [right] })
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [right, jump] })
  await expect(page.locator('#pad .pressed')).toHaveCount(2)
  await page.waitForTimeout(140)
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [jump] })
  await expect(page.locator('#pad .pressed')).toHaveCount(1)
  await expect(canvas).toHaveAttribute('data-room', '966', { timeout: 6000 })
  await client.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] })
  await expect(page.locator('#pad .pressed')).toHaveCount(0)
  await page.locator('#pause').tap()
  await expect(page.locator('#attack')).toHaveText('OK')
  const support = page.locator('#pad .support')
  await expect(support).toBeVisible()
  await expect(support).toHaveAttribute('href', 'https://bravedwarves.com/support/')
  await page.locator('#jump').tap()
  await expect(support).toBeHidden()
  await expect(page.locator('#attack')).toHaveText('Attack')
  await expect(page.locator('#pad')).not.toHaveClass(/selecting/)

  // Pause returns to the game, then Exit opens top scores and returns to the menu.
  await page.locator('#pause').tap()
  await expect(page.locator('#pad')).toHaveClass(/selecting/)
  await page.locator('#attack').tap()
  await expect(page.locator('#pad')).not.toHaveClass(/selecting/)
  await page.locator('#pause').tap()
  await expect(page.locator('#pad')).toHaveClass(/selecting/)
  for (let i = 0; i < 4; i++) await page.locator('#dpad [data-code="ArrowDown"]').tap()
  await page.locator('#attack').tap()
  await expect(canvas).toHaveAttribute('data-screen', 'scores')
  await page.waitForTimeout(300)
  await page.locator('#attack').tap()
  await expect(canvas).toHaveAttribute('data-menu', 'new')
  await expect(canvas).toHaveAttribute('data-screen', 'menu')
  expect(new URL(page.url()).searchParams.get('touch')).toBe('1')

  await page.locator('#attack').tap()
  await page.locator('#dpad [data-code="ArrowRight"]').tap()
  await page.locator('#attack').tap()
  await page.locator('#attack').tap()
  await expect(canvas).toHaveAttribute('data-episode', 'Forest2', { timeout: 12000 })
  expect(page.url()).toContain('episode=1')
  expect(page.url()).toContain('hero=2')
  expect(page.url()).toContain('touch=1')
  expect(errors).toEqual([])
})

test('lost touch release events stop a held direction', async ({ page }) => {
  await useClassicLayout(page)
  await page.addInitScript(() => {
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'])
      window.addEventListener(type, (event) => event.stopImmediatePropagation(), { capture: true })
  })
  await page.goto(url + '?touch=1')
  await expect(page.locator('#pad')).toBeVisible()
  await expect(page.locator('#loading')).toBeHidden()
  const client = await page.context().newCDPSession(page)
  const point = async (selector: string, id: number) => {
    const box = (await page.locator(selector).boundingBox())!
    return { id, x: box.x + box.width / 2, y: box.y + box.height / 2 }
  }
  const left = await point('#dpad [data-code="ArrowLeft"]', 1)
  const jump = await point('#jump', 2)
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [left] })
  await expect(page.locator('#pad .pressed')).toHaveCount(1)
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await expect(page.locator('#pad .pressed')).toHaveCount(0)

  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [left] })
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [left, jump] })
  await expect(page.locator('#pad .pressed')).toHaveCount(2)
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [left] })
  await expect(page.locator('#pad .pressed')).toHaveCount(1)
  await expect(page.locator('#jump')).toHaveClass(/pressed/)
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await expect(page.locator('#pad .pressed')).toHaveCount(0)
})

test('a later touch clears a direction whose release events were all lost', async ({ page }) => {
  await useClassicLayout(page)
  await page.addInitScript(() => {
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture', 'touchend', 'touchcancel'])
      window.addEventListener(type, (event) => event.stopImmediatePropagation(), { capture: true })
  })
  await page.goto(url + '?touch=1')
  await expect(page.locator('#pad')).toBeVisible()
  await expect(page.locator('#loading')).toBeHidden()
  const client = await page.context().newCDPSession(page)
  const point = async (selector: string, id: number) => {
    const box = (await page.locator(selector).boundingBox())!
    return { id, x: box.x + box.width / 2, y: box.y + box.height / 2 }
  }
  const left = await point('#dpad [data-code="ArrowLeft"]', 1)
  const right = await point('#dpad [data-code="ArrowRight"]', 2)
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [left] })
  await expect(page.locator('#pad .pressed')).toHaveCount(1)
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await expect(page.locator('#pad .pressed')).toHaveCount(1)
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [right] })
  await expect(page.locator('#pad .pressed')).toHaveCount(1)
  await expect(page.locator('#dpad [data-code="ArrowRight"]')).toHaveClass(/pressed/)
})

test('an unrelated touch clears a stale direction even at the same touch count', async ({ page }) => {
  await useClassicLayout(page)
  await page.addInitScript(() => {
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture', 'touchend', 'touchcancel'])
      window.addEventListener(type, (event) => event.stopImmediatePropagation(), { capture: true })
  })
  await page.goto(url + '?touch=1')
  await expect(page.locator('#pad')).toBeVisible()
  await expect(page.locator('#loading')).toBeHidden()
  const client = await page.context().newCDPSession(page)
  const left = (await page.locator('#dpad [data-code="ArrowLeft"]').boundingBox())!
  const canvas = (await page.locator('canvas').boundingBox())!
  await client.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ id: 1, x: left.x + left.width / 2, y: left.y + left.height / 2 }],
  })
  await expect(page.locator('#pad .pressed')).toHaveCount(1)
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await expect(page.locator('#pad .pressed')).toHaveCount(1)
  await client.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ id: 2, x: canvas.x + canvas.width / 2, y: canvas.y + canvas.height / 2 }],
  })
  await expect(page.locator('#pad .pressed')).toHaveCount(0)
})

test('sliding a held button keeps it matched when another finger touches', async ({ page }) => {
  await useClassicLayout(page)
  await page.goto(url + '?touch=1')
  await expect(page.locator('#pad')).toBeVisible()
  await expect(page.locator('#loading')).toBeHidden()
  const client = await page.context().newCDPSession(page)
  const attack = (await page.locator('#attack').boundingBox())!
  const jump = (await page.locator('#jump').boundingBox())!
  const start = { id: 1, x: attack.x + attack.width / 2, y: attack.y + attack.height / 2 }
  const moved = { id: 1, x: start.x - 70, y: start.y }
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [start] })
  await expect(page.locator('#attack')).toHaveClass(/pressed/)
  await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [moved] })
  await client.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [moved, { id: 2, x: jump.x + jump.width / 2, y: jump.y + jump.height / 2 }],
  })
  await expect(page.locator('#pad .pressed')).toHaveCount(2)
  await expect(page.locator('#attack')).toHaveClass(/pressed/)
  await expect(page.locator('#jump')).toHaveClass(/pressed/)
})

test('canceling Load Game in Classic returns to the title menu', async ({ page }) => {
  await useClassicLayout(page)
  await page.goto(url)
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-screen', 'title')
  await page.locator('#attack').tap()
  await expect(canvas).toHaveAttribute('data-screen', 'menu')
  await expect(canvas).toHaveAttribute('data-menu', 'new')
  const box = (await canvas.boundingBox())!
  await page.touchscreen.tap(box.x + box.width * 413 / 800, box.y + box.height * 335 / 600)
  await expect(canvas).toHaveAttribute('data-menu-load', 'true')
  await page.locator('#jump').tap()
  await expect(canvas).not.toHaveAttribute('data-menu-load')
  await expect(canvas).toHaveAttribute('data-menu', 'new')
  await expect(page.locator('#attack')).toHaveText('OK')
  await page.locator('#attack').tap()
  await page.locator('#attack').tap()
  await page.locator('#attack').tap()
  await expect(page).toHaveURL(/[?]episode=1&hero=1/)
})

test('first phone visit opens the New Game menu and starts the chosen episode', async ({ page }) => {
  await page.goto(url + '?touch=1')
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-screen', 'title')
  await expect(page.locator('#pad')).toBeHidden()
  await expect(page.locator('#start-title')).toHaveAccessibleName('Tap to start')
  await page.touchscreen.tap(35, 75)
  await expect(canvas).toHaveAttribute('data-screen', 'menu')
  await expect(canvas).toHaveAttribute('data-menu', 'new')
  await page.getByRole('button', { name: 'New game' }).tap()
  await page.getByRole('button', { name: 'Warrior' }).tap()
  await page.getByRole('button', { name: 'Moon walk' }).tap()
  await expect(page).toHaveURL(/[?]episode=1&hero=2&touch=1/)
  await expect(canvas).toHaveAttribute('data-episode', 'Forest2')
  await expect(canvas).not.toHaveAttribute('data-menu', 'new')
  await expect(page.locator('#controls-overlay')).toBeVisible()
  await expect(page.locator('#pad')).toBeHidden()
})

test.describe('desktop touch preview', () => {
  test.use({ hasTouch: false, isMobile: false, deviceScaleFactor: 1 })

  test('Layout and Full screen align in a tall Classic preview', async ({ page }) => {
    await useClassicLayout(page)
    await page.setViewportSize({ width: 1000, height: 1400 })
    await page.goto(url + '?touch=1')
    const layout = page.locator('#layout-button')
    await expect(layout).toBeVisible()
    const fullscreen = (await page.locator('#fullscreen').boundingBox())!
    expect((await layout.boundingBox())!.y).toBe(fullscreen.y)
  })

  test('the title prompt and menu fit inside the simulated phone', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(url + '?touch=1')
    const prompt = page.locator('#start-title span')
    await expect(prompt).toBeVisible()
    const phone = (await page.locator('#phone-start').boundingBox())!
    const label = (await prompt.boundingBox())!
    expect(label.y + label.height).toBeLessThanOrEqual(phone.y + phone.height)
    await prompt.click()
    await expect(page.getByRole('button', { name: 'New game' })).toBeVisible()
    expect(await page.locator('#start-list').evaluate((el) => el.scrollHeight - el.clientHeight)).toBe(0)
  })
})

test('touch fullscreen button stays visible when the auto-hide timer fires', async ({ page }) => {
  await useClassicLayout(page)
  await page.goto(url + '?episode=1')
  await expect(page.locator('canvas')).toHaveAttribute('data-room', '965')
  const button = page.locator('#fullscreen')
  await expect(button).toBeVisible()
  await expect(button).toHaveAttribute('aria-label', 'Full screen')
  await page.evaluate(() => document.getElementById('fullscreen')!.classList.add('quiet'))
  expect(await button.evaluate((element) => getComputedStyle(element).opacity)).toBe('1')
})

test('touch full screen without Fullscreen API shows Home Screen help', async ({ page }) => {
  await useClassicLayout(page)
  await page.addInitScript(() => {
    Object.defineProperties(document, {
      fullscreenEnabled: { configurable: true, get: () => false },
      webkitFullscreenEnabled: { configurable: true, get: () => false },
      fullscreenElement: { configurable: true, get: () => null },
      webkitFullscreenElement: { configurable: true, get: () => null },
    })
    Object.defineProperties(Element.prototype, {
      requestFullscreen: { configurable: true, value: undefined },
      webkitRequestFullscreen: { configurable: true, value: undefined },
    })
  })
  await page.goto(url + '?episode=1')
  await expect(page.locator('canvas')).toHaveAttribute('data-room', '965')
  await expect(page.locator('meta[name="apple-mobile-web-app-capable"]')).toHaveAttribute('content', 'yes')
  const button = page.locator('#fullscreen')
  await expect(button).toBeVisible()
  await expect(button).toHaveAttribute('aria-label', 'Play full screen')
  await button.tap()
  const help = page.locator('#fullscreen-help')
  await expect(help).toBeVisible()
  await expect(help).toContainText('Add to Home Screen')
  await page.locator('#fullscreen-help-close').tap()
  await expect(help).toBeHidden()
  await expect(button).toBeFocused()
  await page.locator('#pause').tap()
  await page.locator('#layout-button').tap()
  const expand = page.locator('#expand')
  await expand.tap()
  await expect(help).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(help).toBeHidden()
  await expect(expand).toBeFocused()
})

test('touch map button stays outside the playfield, hides in menus and toggles the map', async ({
  page,
}) => {
  await useClassicLayout(page)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(url + '?touch=1')
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-screen', 'title')
  await page.locator('#attack').tap()
  await expect(canvas).toHaveAttribute('data-screen', 'menu')
  const map = page.locator('#map')
  await expect(map).toBeHidden()
  await page.locator('#attack').tap()
  await expect(canvas).toHaveAttribute('data-screen', 'episodes')
  await expect(map).toBeHidden()
  await page.locator('#dpad [data-code="ArrowRight"]').tap()
  await page.locator('#attack').tap()
  await page.locator('#attack').tap()
  await expect(page).toHaveURL(/episode=1&hero=2&touch=1/)
  await expect(canvas).toHaveAttribute('data-room', '965', { timeout: 12000 })
  await expect(map).toBeVisible()
  await expect(map).toHaveAttribute('aria-label', 'Show map')
  const game = (await canvas.boundingBox())!
  const box = (await map.boundingBox())!
  expect(
    box.x + box.width <= game.x - 6 ||
      box.x >= game.x + game.width + 6 ||
      box.y + box.height <= game.y - 6 ||
      box.y >= game.y + game.height + 6,
  ).toBe(true)
  await map.tap()
  await expect(canvas).toHaveAttribute('data-screen', 'map')
  await expect(map).toBeVisible()
  await map.tap()
  await expect(canvas).not.toHaveAttribute('data-screen')
  await page.locator('#pause').tap()
  await expect(canvas).toHaveAttribute('data-screen', 'exit')
  await expect(map).toBeHidden()
  await page.locator('#attack').tap()
  await expect(canvas).not.toHaveAttribute('data-screen')
  await expect(map).toBeVisible()
  expect(errors).toEqual([])
})


async function holdTouch(page: import('@playwright/test').Page, selector: string, ms: number) {
  const box = (await page.locator(selector).boundingBox())!
  const client = await page.context().newCDPSession(page)
  const point = { x: box.x + box.width / 2, y: box.y + box.height / 2, id: 1 }
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] })
  await page.waitForTimeout(ms)
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await client.detach()
}
test('holding a Classic touch direction repeats in the main menu', async ({ page }) => {
  await useClassicLayout(page)
  await captureGame(page)
  await page.goto(url + '?touch=1')
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-screen', 'title')
  await page.locator('#attack').tap()
  await expect(canvas).toHaveAttribute('data-screen', 'menu')
  await page.waitForTimeout(200)
  await holdTouch(page, '#dpad [data-code="ArrowDown"]', 650)
  const selection = await page.evaluate(
    () => (window as any).__bd2game.scene.scenes[0].menuSelection,
  )
  expect(selection).toBeGreaterThan(1)
})

test('holding a Classic touch direction repeats in the shop', async ({ page }) => {
  test.setTimeout(45000)
  await useClassicLayout(page)
  await captureGame(page)
  await page.route('**/game/episode0.json', async (route) => {
    const response = await route.fetch()
    const episode: Episode = await response.json()
    const room = episode.rooms[episode.start]
    room.enemies = []
    room.items = []
    room.messages = []
    room.hazards = {}
    room.clear = 0
    episode.portals = [
      { room: episode.start, id: 1, x: 362, y: 340, disabled: false, kind: 2, dest: 0 },
    ]
    await route.fulfill({ response, json: episode })
  })
  await page.goto(url + '?episode=1&hero=1')
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-room', '965')
  await page.waitForTimeout(250)
  await holdTouch(page, '#dpad [data-code="ArrowDown"]', 350)
  await expect
    .poll(() =>
      page.evaluate(() => {
        const scene = (window as any).__bd2game.scene.scenes[0]
        return scene.shop?.active && scene.shop.phase === 'buy'
      }),
    )
    .toBe(true)
  await page.waitForTimeout(200)
  await holdTouch(page, '#dpad [data-code="ArrowRight"]', 650)
  const cursor = await page.evaluate(
    () => (window as any).__bd2game.scene.scenes[0].shop.cursor,
  )
  expect(cursor).toBeGreaterThan(1)
})
