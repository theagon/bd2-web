import { expect, test, type Page } from './fixtures'
import { bindControls } from '../web/controls'

function keyboardControls(page: Page) {
  // Playwright runs this function in a blank page, without its module scope.
  return page.evaluateHandle(bindControls, undefined)
}

test('switching focus mid-frame releases held controls and accepts a fresh press', async ({ page }) => {
  const input = await keyboardControls(page)
  const state = await input.evaluate((controls) => {
    function press(code: string, repeat = false) {
      window.dispatchEvent(new KeyboardEvent('keydown', { code, repeat }))
    }
    press('ControlLeft')
    press('ArrowLeft')
    press('Space')
    const before = { attack: controls.attack, left: controls.left, jump: controls.jump }
    window.dispatchEvent(new Event('blur'))
    window.dispatchEvent(new Event('focus'))
    press('ArrowLeft', true)
    press('ArrowRight')
    const after = { attack: controls.attack, left: controls.left, jump: controls.jump, right: controls.right }
    return { before, after }
  })
  expect(state.before).toEqual({ attack: true, left: true, jump: true })
  expect(state.after).toEqual({ attack: false, left: false, jump: false, right: true })
})

test('a visibility change releases keys even without a blur', async ({ page }) => {
  const input = await keyboardControls(page)
  await page.keyboard.down('ControlRight')
  expect(await input.evaluate((controls) => controls.attack)).toBe(true)
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  expect(await input.evaluate((controls) => controls.active)).toBe(false)
})

test('a mouse move recovers a missed Ctrl release without interrupting movement', async ({ page }) => {
  await page.evaluate(() => {
    window.addEventListener('keyup', (event) => event.stopImmediatePropagation(), { capture: true, once: true })
  })
  const input = await keyboardControls(page)
  await page.keyboard.down('ArrowRight')
  await page.keyboard.down('Control')
  await page.mouse.move(10, 10)
  expect(await input.evaluate((controls) => controls.attack)).toBe(true)
  await page.keyboard.up('Control')
  expect(await input.evaluate((controls) => controls.attack)).toBe(true)
  await page.mouse.move(20, 20)
  expect(await input.evaluate((controls) => [controls.attack, controls.right])).toEqual([false, true])
  await page.keyboard.up('ArrowRight')
  expect(await input.evaluate((controls) => controls.active)).toBe(false)
})

test.describe('touchscreen with a keyboard', () => {
  test.use({ hasTouch: true })

  test('touch without modifier flags does not release a held Ctrl', async ({ page }) => {
    const input = await keyboardControls(page)
    const client = await page.context().newCDPSession(page)
    await page.keyboard.down('Control')
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 30, y: 30 }] })
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    expect(await input.evaluate((controls) => controls.attack)).toBe(true)
    await page.keyboard.up('Control')
    expect(await input.evaluate((controls) => controls.attack)).toBe(false)
  })
})

test('keypad arrows respect Num Lock and release independently of the arrow keys', async ({ page }) => {
  const input = await keyboardControls(page)
  await page.keyboard.down('ArrowRight')
  await input.evaluate(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Numpad6', key: 'ArrowRight' }))
  })
  await page.keyboard.up('ArrowRight')
  expect(await input.evaluate((controls) => controls.right)).toBe(true)
  await input.evaluate(() => {
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'Numpad6', key: '6' }))
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Numpad6', key: '6' }))
  })
  expect(await input.evaluate((controls) => controls.right)).toBe(false)
})

test('a key whose keyup is lost recovers while OS key repeat keeps a held key active', async ({
  page,
}) => {
  const input = await page.evaluateHandle(
    ({ source, options }) => {
      const bind = (0, eval)(`(${source})`)
      return bind(undefined, undefined, options)
    },
    { source: bindControls.toString(), options: { staleMs: 400 } },
  )
  const dispatch = (type: 'keydown' | 'keyup', repeat = false) =>
    input.evaluate(
      (controls, args) => {
        window.dispatchEvent(
          new KeyboardEvent(args.type, { code: 'ArrowRight', repeat: args.repeat }),
        )
        return controls.right
      },
      { type, repeat },
    )
  expect(await dispatch('keydown')).toBe(true)
  for (let i = 0; i < 12; i++) {
    await page.waitForTimeout(40)
    expect(await dispatch('keydown', true)).toBe(true)
  }
  await page.waitForTimeout(250)
  expect(await input.evaluate((controls) => controls.right)).toBe(true)
  await page.waitForTimeout(250)
  expect(await input.evaluate((controls) => controls.right)).toBe(false)
})

test('a held key without key repeats expires after the stale timeout', async ({ page }) => {
  const input = await page.evaluateHandle(
    ({ source, options }) => {
      const bind = (0, eval)(`(${source})`)
      return bind(undefined, undefined, options)
    },
    { source: bindControls.toString(), options: { staleMs: 400 } },
  )
  await page.keyboard.down('ArrowRight')
  expect(await input.evaluate((controls) => controls.right)).toBe(true)
  await page.waitForTimeout(500)
  expect(await input.evaluate((controls) => controls.right)).toBe(false)
  await page.keyboard.up('ArrowRight')
})

test('a held modifier stays active while another key receives OS key repeats', async ({ page }) => {
  const input = await page.evaluateHandle(
    ({ source, options }) => {
      const bind = (0, eval)(`(${source})`)
      return bind(undefined, undefined, options)
    },
    { source: bindControls.toString(), options: { staleMs: 400 } },
  )
  const repeatArrow = () =>
    input.evaluate((controls) => {
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowRight', repeat: true, ctrlKey: true }))
      return [controls.attack, controls.right]
    })
  await page.keyboard.down('Control')
  await page.keyboard.down('ArrowRight')
  for (let i = 0; i < 12; i++) {
    await page.waitForTimeout(40)
    expect(await repeatArrow()).toEqual([true, true])
  }
  await page.waitForTimeout(500)
  expect(await input.evaluate((controls) => [controls.attack, controls.right])).toEqual([true, false])
  await page.keyboard.up('Control')
  expect(await input.evaluate((controls) => controls.active)).toBe(false)
})

test('a held direction stays active while another key receives OS key repeats', async ({ page }) => {
  const input = await page.evaluateHandle(
    ({ source, options }) => {
      const bind = (0, eval)(`(${source})`)
      return bind(undefined, undefined, options)
    },
    { source: bindControls.toString(), options: { staleMs: 400 } },
  )
  await page.keyboard.down('ArrowRight')
  await page.keyboard.down('Space')
  const repeatSpace = () =>
    input.evaluate((controls) => {
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', repeat: true }))
      return [controls.right, controls.jump]
    })
  for (let i = 0; i < 12; i++) {
    await page.waitForTimeout(40)
    expect(await repeatSpace()).toEqual([true, true])
  }
  await page.waitForTimeout(500)
  expect(await input.evaluate((controls) => [controls.right, controls.jump])).toEqual([false, false])
  await page.keyboard.up('Space')
  await page.keyboard.up('ArrowRight')
})

for (const key of ['Control', 'Shift']) {
  test('a held direction stays active while a later ' + key + ' stays held', async ({ page }) => {
    const input = await page.evaluateHandle(
      ({ source, options }) => {
        const bind = (0, eval)(`(${source})`)
        return bind(undefined, undefined, options)
      },
      { source: bindControls.toString(), options: { staleMs: 400 } },
    )
    const modifier = key + 'Left'
    await page.keyboard.down('ArrowRight')
    await page.keyboard.down(key)
    await page.waitForTimeout(500)
    expect(
      await input.evaluate((controls, code) => [controls.isPressed(code), controls.right], modifier),
    ).toEqual([true, true])
    await page.keyboard.up(key)
    expect(await input.evaluate((controls) => controls.right)).toBe(true)
    await page.waitForTimeout(500)
    expect(await input.evaluate((controls) => controls.right)).toBe(false)
    await page.keyboard.up('ArrowRight')
  })
}

test('a later trusted mouse move recovers a missed Shift release', async ({ page }) => {
  await page.evaluate(() => {
    window.addEventListener(
      'keyup',
      (event) => {
        if (event.code === 'ShiftLeft') event.stopImmediatePropagation()
      },
      { capture: true },
    )
  })
  const input = await page.evaluateHandle(
    ({ source, options }) => {
      const bind = (0, eval)(`(${source})`)
      return bind(undefined, undefined, options)
    },
    { source: bindControls.toString(), options: { staleMs: 400 } },
  )
  await page.keyboard.down('ArrowRight')
  await page.keyboard.down('Shift')
  await page.keyboard.up('Shift')
  await page.waitForTimeout(500)
  expect(await input.evaluate((controls) => [controls.isPressed('ShiftLeft'), controls.right])).toEqual([
    true,
    true,
  ])
  await page.mouse.move(10, 10)
  expect(await input.evaluate((controls) => [controls.isPressed('ShiftLeft'), controls.right])).toEqual([
    false,
    true,
  ])
  await page.waitForTimeout(500)
  expect(await input.evaluate((controls) => controls.right)).toBe(false)
  await page.keyboard.up('ArrowRight')
})
