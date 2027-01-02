import {
  addGamepad, captureGame, editMoonWalk, expect, holdKey, openMenu, releaseKey, startOnStairs, test, waitForInput, type Page,
} from './fixtures'

const url = process.env.GAME_URL || 'http://127.0.0.1:8082/'

async function recordTracks(page: Page) {
  await page.addInitScript(() => {
    document.addEventListener(
      'playing',
      (event) => {
        document.body.dataset.track = (event.target as HTMLAudioElement).currentSrc
      },
      true,
    )
    const native = window.Audio
    window.Audio = class extends native {
      constructor(source?: string) {
        super(source)
        this.addEventListener('playing', () => (document.body.dataset.track = this.currentSrc))
      }
    }
  })
}

for (const device of ['keyboard', 'gamepad']) {
  test(device + ' Up climbs stairs and releasing it keeps the dwarf on the same step', async ({ page }) => {
    await captureGame(page)
    if (device === 'gamepad') await addGamepad(page)
    await startOnStairs(page)
    await page.goto(url + '?episode=1')
    await expect(page.locator('canvas')).toHaveAttribute('data-room', '965')
    await expect(page.locator('html')).not.toHaveClass(/touch/)

    const position = () => page.evaluate(() => {
      type Scene = { hero: { ladder: boolean; x: number; y: number }; frameCounter: number }
      const game = (window as unknown as { __bd2game: { scene: { scenes: Scene[] } } }).__bd2game
      const { hero, frameCounter } = game.scene.scenes[0]
      return { x: hero.x, y: hero.y, climbing: hero.ladder, frame: frameCounter }
    })
    const holdUp = (pressed: boolean) => {
      if (device === 'keyboard') return pressed ? page.keyboard.down('ArrowUp') : page.keyboard.up('ArrowUp')
      return page.evaluate((down) => {
        const up = (window as unknown as { __pad: Gamepad }).__pad.buttons[12]
        Object.assign(up, { pressed: down, value: Number(down) })
      }, pressed)
    }
    // The gamepad must be polled once at rest before it accepts a direction.
    await expect.poll(async () => (await position()).frame).toBeGreaterThan(0)
    const start = await position()
    await holdUp(true)
    await expect.poll(async () => (await position()).y, { intervals: [16] }).toBeLessThan(start.y)
    await holdUp(false)
    const step = await position()
    expect(step.climbing).toBe(true)
    expect(Number.isFinite(step.x)).toBe(true)
    await expect.poll(async () => (await position()).frame).toBeGreaterThan(step.frame + 1)
    expect(await position()).toMatchObject({ x: step.x, y: step.y, climbing: true })
  })
}

test('rebound direction keys navigate menus and options', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'bd2.settings',
      JSON.stringify({
        keys: {
          left: 'KeyA',
          right: 'KeyD',
          up: 'KeyW',
          down: 'KeyS',
          jump: 'Space',
          fire: 'ControlLeft',
          next: 'KeyZ',
          map: 'Tab',
        },
      }),
    )
  })
  await page.goto(url)
  await openMenu(page)
  const canvas = page.locator('canvas')
  await page.keyboard.press('s')
  await page.keyboard.press('s')
  await page.keyboard.press('Enter')
  await expect(canvas).toHaveAttribute('data-screen', 'scores')
})

test('holding a direction repeats navigation after the repeat delay', async ({ page }) => {
  await captureGame(page)
  await page.goto(url)
  await openMenu(page)
  const canvas = page.locator('canvas')
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(canvas).toHaveAttribute('data-screen', 'options')
  await waitForInput(page)
  await page.keyboard.down('ArrowRight')
  await page.waitForTimeout(550)
  await page.keyboard.up('ArrowRight')
  await page.keyboard.down('ArrowDown')
  await page.waitForTimeout(550)
  await page.keyboard.up('ArrowDown')
  const optionsSelection = await page.evaluate(
    () =>
      (window as unknown as { __bd2game: { scene: { scenes: { optionsSelection: number }[] } } })
        .__bd2game.scene.scenes[0].optionsSelection,
  )
  await page.keyboard.press('Escape')
  await expect(canvas).toHaveAttribute('data-screen', 'menu')
  const settings = JSON.parse(
    (await page.evaluate(() => localStorage.getItem('bd2.settings')))!,
  ) as { musicVolume: number }
  expect(settings.musicVolume).toBe(25)
  expect(optionsSelection).toBeGreaterThan(1)
})

test('menu navigation repeats at a fixed rate at high refresh rates', async ({ page }) => {
  await captureGame(page)
  await page.addInitScript(() => {
    window.requestAnimationFrame = (callback) =>
      window.setTimeout(() => callback(performance.now()), 4)
    window.cancelAnimationFrame = (id) => window.clearTimeout(id)
  })
  await page.goto(url)
  await openMenu(page)
  const canvas = page.locator('canvas')
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(canvas).toHaveAttribute('data-screen', 'options')
  await waitForInput(page)

  const volume = async () => {
    await expect(canvas).toHaveAttribute('data-screen', 'menu')
    return JSON.parse((await page.evaluate(() => localStorage.getItem('bd2.settings')))!).musicVolume
  }

  // Quick taps move one row each even when the loop runs far above 60 Hz.
  for (let i = 0; i < 3; i++) {
    await page.keyboard.down('ArrowRight')
    await page.waitForTimeout(90)
    await page.keyboard.up('ArrowRight')
    await page.waitForTimeout(40)
  }
  await page.keyboard.press('Escape')
  expect(await volume()).toBe(35)
  await waitForInput(page)

  // Left and right step once per press while up and down repeat at ten 16 ms ticks.
  await page.keyboard.press('Enter')
  await expect(canvas).toHaveAttribute('data-screen', 'options')
  await waitForInput(page)
  await page.keyboard.down('ArrowRight')
  await page.waitForTimeout(600)
  await page.keyboard.up('ArrowRight')
  await page.keyboard.down('ArrowDown')
  await page.waitForTimeout(600)
  await page.keyboard.up('ArrowDown')
  const optionsSelection = await page.evaluate(
    () =>
      (window as unknown as { __bd2game: { scene: { scenes: { optionsSelection: number }[] } } })
        .__bd2game.scene.scenes[0].optionsSelection,
  )
  await page.keyboard.press('Escape')
  expect(await volume()).toBe(40)
  expect(optionsSelection).toBeGreaterThanOrEqual(3)
  expect(optionsSelection).toBeLessThanOrEqual(6)
})

test('options and the pause menu ignore Space as confirmation', async ({ page }) => {
  await page.goto(url)
  await openMenu(page)
  const canvas = page.locator('canvas')
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(canvas).toHaveAttribute('data-screen', 'options')
  await waitForInput(page)
  await page.keyboard.press('Space')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Space')
  await page.keyboard.press('Escape')
  await expect(canvas).toHaveAttribute('data-screen', 'menu')
  const settings = JSON.parse(
    (await page.evaluate(() => localStorage.getItem('bd2.settings')))!,
  ) as { musicVolume: number; detail: number }
  expect(settings.musicVolume).toBe(20)
  expect(settings.detail).toBe(2)

  await page.goto(url + '?episode=1&hero=1')
  await expect(canvas).toHaveAttribute('data-room', '965')
  await page.keyboard.press('Escape')
  await expect(canvas).toHaveAttribute('data-screen', 'exit')
  await page.keyboard.press('Space')
  await expect(canvas).toHaveAttribute('data-screen', 'exit')
  await waitForInput(page)
  await page.keyboard.press('Enter')
  await expect(canvas).not.toHaveAttribute('data-screen')
})

test('Escape leaves the shop during the entrance walk', async ({ page }) => {
  test.setTimeout(45000)
  await recordTracks(page)
  await editMoonWalk(page, (ep) => {
    const portal = ep.portals.find((p) => p.kind === 2)!
    ep.start = portal.room
    ep.player = [portal.x + 32, portal.y + 62]
  })
  await page.goto(url + '?episode=1&hero=1')
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-room', '805')
  await page.keyboard.press('ArrowLeft')
  await expect(page.locator('body')).toHaveAttribute('data-track', /heaven\.ogg/)
  await holdKey(page, 'ArrowDown')
  await expect(page.locator('body')).toHaveAttribute('data-track', /shop\.ogg/, { timeout: 40000 })
  await releaseKey(page, 'ArrowDown')
  await page.waitForTimeout(350)
  const hero = await canvas.getAttribute('data-hero')
  await page.keyboard.press('Escape')
  await expect(page.locator('body')).toHaveAttribute('data-track', /heaven\.ogg/, { timeout: 5000 })
  await page.keyboard.press('c')
  await expect(canvas).toHaveAttribute('data-hero', hero!)
})
