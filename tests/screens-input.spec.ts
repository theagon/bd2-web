import { expect, openMenu, test, waitForInput, type Page } from './fixtures'
import type { Episode } from '../web/world'

const url = process.env.GAME_URL || 'http://127.0.0.1:8082/'
const SETTINGS_KEY = 'bd2.settings'
const SCORES_KEY = 'bd2.scores'

function baseSave(overrides: Record<string, unknown> = {}) {
  return {
    episode: 0,
    episodePath: 'Forest2',
    hero: 1,
    levelX: 5,
    levelY: 12,
    heroX: 395,
    heroY: 399,
    score: 0,
    lives: 1,
    hp: 100,
    defhp: 100,
    keys: 0,
    compass: false,
    pendant: false,
    map: false,
    moneyBet: 0,
    moneyWon: 0,
    items: 0,
    secretItems: 0,
    belt: [
      { name: 'bt_charge', level: 1, ammo: 500, item: false },
      ...Array.from({ length: 5 }, () => ({ name: '', level: 0, ammo: 0, item: false })),
    ],
    visited: ['5_12'],
    keysLeft: [],
    taken: [],
    ...overrides,
  }
}

async function captureGame(page: Page) {
  await page.addInitScript(() => {
    let phaser: any
    Object.defineProperty(window, 'Phaser', {
      configurable: true,
      get: () => phaser,
      set: (value) => {
        phaser = value
        if (value?.Game && !value.Game.__bd2Captured) {
          const Original = value.Game
          function CapturedGame(...args: unknown[]) {
            const game = new Original(...args)
            ;(window as any).__bd2game = game
            return game
          }
          CapturedGame.prototype = Original.prototype
          Object.setPrototypeOf(CapturedGame, Original)
          CapturedGame.__bd2Captured = true
          value.Game = CapturedGame
        }
      },
    })
  })
}

async function addGamepad(page: Page) {
  await page.addInitScript((key) => {
    localStorage.setItem(
      key,
      JSON.stringify({
        musicVolume: 20,
        soundVolume: 40,
        detail: 2,
        parentMode: false,
        gamepad: true,
        keys: {
          left: 'ArrowLeft',
          right: 'ArrowRight',
          up: 'ArrowUp',
          down: 'ArrowDown',
          jump: 'Space',
          fire: 'ControlLeft',
          next: 'KeyZ',
          map: 'Tab',
        },
      }),
    )
    const pad = {
      index: 0,
      id: 'Playwright Pad',
      connected: true,
      mapping: 'standard',
      buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0, touched: false })),
      axes: [0, 0, 0, 0],
    }
    ;(window as any).__pad = pad
    Object.defineProperty(navigator, 'getGamepads', {
      configurable: true,
      value: () => [pad],
    })
  }, SETTINGS_KEY)
}

async function padTap(page: Page, button: number, ms = 70) {
  await page.evaluate((index) => {
    const pad = (window as any).__pad
    pad.buttons[index].pressed = true
    pad.buttons[index].value = 1
  }, button)
  await page.waitForTimeout(ms)
  await page.evaluate((index) => {
    const pad = (window as any).__pad
    pad.buttons[index].pressed = false
    pad.buttons[index].value = 0
  }, button)
  await waitForInput(page)
}

function state(page: Page) {
  return page.evaluate(() => {
    const scene = (window as any).__bd2game.scene.scenes[0]
    return {
      screen: scene.screen,
      screenTicks: scene.screenTicks,
      optionsSelection: scene.optionsSelection,
      optionsWaiting: scene.optionsWaiting,
      keys: scene.settings.data.keys,
      musicVolume: scene.settings.data.musicVolume,
    }
  })
}

test('gamepad fire does not confirm enter-only screens or start key capture', async ({ page }) => {
  test.setTimeout(60000)
  await captureGame(page)
  await addGamepad(page)
  await page.goto(url + '?episode=1&hero=1')
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-room', '965')
  await page.waitForTimeout(250)

  await page.keyboard.press('Escape')
  await expect(canvas).toHaveAttribute('data-screen', 'exit')
  await waitForInput(page)
  await padTap(page, 13)
  await padTap(page, 0)
  await expect(canvas).toHaveAttribute('data-screen', 'options')
  await waitForInput(page)

  await padTap(page, 2)
  expect((await state(page)).musicVolume).toBe(20)
  for (let i = 0; i < 5; i++) await padTap(page, 13)
  expect((await state(page)).optionsSelection).toBe(5)
  await padTap(page, 0)
  await padTap(page, 2)
  const afterRows = await state(page)
  expect(afterRows.optionsWaiting).toBe(-1)
  expect(afterRows.keys.left).toBe('ArrowLeft')

  await page.goto(url + '?episode=1&hero=1')
  await expect(canvas).toHaveAttribute('data-room', '965')
  await page.waitForTimeout(250)
  await page.keyboard.press('s')
  await waitForInput(page)
  await padTap(page, 2)
  expect(await page.evaluate(() => localStorage.getItem('bd2.save.1'))).toBeNull()
  await padTap(page, 0)
  expect(await page.evaluate(() => localStorage.getItem('bd2.save.1'))).not.toBeNull()
})

test('gamepad fire does not commit a high-score name', async ({ page }) => {
  test.setTimeout(45000)
  await addGamepad(page)
  await page.addInitScript(
    ({ key, value }) => {
      localStorage.setItem(key, JSON.stringify(value))
      sessionStorage.setItem('bd2.pending-load', '1')
    },
    { key: 'bd2.save.1', value: baseSave({ score: 5000 }) },
  )
  await page.goto(url + '?episode=1&hero=1')
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-room', '965')
  await page.waitForTimeout(250)
  await page.keyboard.press('Escape')
  await expect(canvas).toHaveAttribute('data-screen', 'exit')
  await waitForInput(page)
  for (let i = 0; i < 4; i++) await padTap(page, 13)
  await padTap(page, 0)
  await expect(canvas).toHaveAttribute('data-screen', 'scores')
  await page.waitForTimeout(650)
  await padTap(page, 2)
  expect(await page.evaluate((key) => localStorage.getItem(key), SCORES_KEY)).toBeNull()
  await padTap(page, 0)
  expect(await page.evaluate((key) => localStorage.getItem(key), SCORES_KEY)).not.toBeNull()
})

test('menu Load submenu confirms with Space and fire', async ({ page }) => {
  await page.addInitScript(
    ({ key, value }) => localStorage.setItem(key, JSON.stringify(value)),
    { key: 'bd2.save.1', value: baseSave() },
  )
  await page.goto(url)
  const canvas = page.locator('canvas')
  await openMenu(page)
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Space')
  await expect(canvas).toHaveAttribute('data-menu-load', 'true')
  await page.keyboard.press('ControlLeft')
  await expect(canvas).not.toHaveAttribute('data-menu', 'new')
  await expect(canvas).toHaveAttribute('data-room', '965')
  await expect(page.locator('#loading')).toBeHidden()
})

test('episode and hero confirms debounce rapid repeated presses', async ({ page }) => {
  await page.goto(url)
  const canvas = page.locator('canvas')
  await openMenu(page)
  await page.keyboard.press('Enter')
  await expect(canvas).toHaveAttribute('data-screen', 'episodes')
  await waitForInput(page)
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  await expect(canvas).toHaveAttribute('data-episode-status', 'open')
  expect(new URL(page.url()).searchParams.get('episode')).toBeNull()
  await expect(canvas).toHaveAttribute('data-screen', 'episodes')
  await waitForInput(page)
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/[?]episode=1&hero=1/)
  await expect(canvas).toHaveAttribute('data-room', '965')
})

test('completed screen leaves on the eleventh frame', async ({ page }) => {
  await captureGame(page)
  await page.goto(url + '?episode=1&hero=1')
  await expect(page.locator('canvas')).toHaveAttribute('data-room', '965')
  const result = await page.evaluate(() => {
    const scene = (window as any).__bd2game.scene.scenes[0]
    scene.completionStats = {
      episodePath: 'Forest2',
      episodeTitle: 'Forest2',
      seconds: 0,
      itemsCollected: 0,
      itemsTotal: 0,
      secretsCollected: 0,
      secretsTotal: 0,
      score: 0,
      moneyBet: 0,
      moneyWon: 0,
    }
    scene.showScreen('completed')
    scene.screenTicks = 10
    scene.completedKey('Enter')
    const ten = scene.screen
    scene.screenTicks = 11
    scene.completedKey('Enter')
    return { ten, eleven: scene.screen }
  })
  expect(result).toEqual({ ten: 'completed', eleven: 'scores' })
})

test('keyboard guide lists the original controls', async ({ page }) => {
  await page.goto(url)
  const rows = await page.evaluate(() => {
    const result: Record<string, string> = {}
    for (const dl of document.querySelectorAll('#controls dl')) {
      for (const dt of dl.querySelectorAll('dt')) {
        const dd = dt.nextElementSibling
        result[dt.textContent!.trim()] = dd?.textContent?.trim() ?? ''
      }
    }
    return result
  })
  expect(rows['Next weapon']).toBe('ZX')
  expect(rows['Previous weapon']).toBeUndefined()
  expect(rows['Select episode']).toBe('↑↓')
  expect(rows['Select dwarf']).toBe('←→')
})

test('shop and slot machine gate input for ten ticks and repeat held confirm', async ({ page }) => {
  test.setTimeout(60000)
  await captureGame(page)
  await page.route('**/game/episode0.json', async (route) => {
    const response = await route.fetch()
    const episode: Episode = await response.json()
    const room = episode.rooms[episode.start]
    room.enemies = []
    room.hazards = {}
    room.messages = []
    room.clear = 0
    room.items = [{ name: 'GoldCoin', x: 395, y: 380, score: 1000 }]
    episode.portals = [
      { room: episode.start, id: 1, x: 362, y: 340, disabled: false, kind: 2, dest: 0 },
    ]
    await route.fulfill({ response, json: episode })
  })
  await page.goto(url + '?episode=1&hero=1')
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-room', '965')
  await page.keyboard.down('ArrowDown')
  await expect(page.locator('#pad')).toHaveClass(/selecting/)
  await page.keyboard.up('ArrowDown')
  await expect
    .poll(() =>
      page.evaluate(() => {
        const scene = (window as any).__bd2game.scene.scenes[0]
        return scene.shop?.active && scene.shop.phase === 'buy'
      }),
      { intervals: [16, 32, 64] },
    )
    .toBe(true)
  await page.evaluate(() => {
    const scene = (window as any).__bd2game.scene.scenes[0]
    scene.shop.counter = 0
  })
  await page.keyboard.press('Enter')
  await page.waitForTimeout(60)
  expect(
    await page.evaluate(() => {
      const scene = (window as any).__bd2game.scene.scenes[0]
      return !!scene.machine?.active
    }),
  ).toBe(false)
  await waitForInput(page)
  await page.keyboard.press('Enter')
  await expect
    .poll(() =>
      page.evaluate(() => {
        const scene = (window as any).__bd2game.scene.scenes[0]
        return !!scene.machine?.active
      }),
    )
    .toBe(true)
  await page.evaluate(() => {
    const scene = (window as any).__bd2game.scene.scenes[0]
    scene.machine.counter = 0
    scene.machine.selection = 0
    scene.machine.bet = 0
  })
  await page.keyboard.press('ArrowDown')
  await page.waitForTimeout(60)
  expect(
    await page.evaluate(() => {
      const scene = (window as any).__bd2game.scene.scenes[0]
      return scene.machine.selection
    }),
  ).toBe(0)
  await waitForInput(page)
  await page.keyboard.press('ArrowDown')
  expect(
    await page.evaluate(() => {
      const scene = (window as any).__bd2game.scene.scenes[0]
      return scene.machine.selection
    }),
  ).toBe(1)
  await page.evaluate(() => {
    const scene = (window as any).__bd2game.scene.scenes[0]
    scene.machine.counter = 10
    scene.machine.selection = 0
    scene.machine.bet = 0
  })
  await page.keyboard.down('ArrowDown')
  await page.waitForTimeout(520)
  await page.keyboard.up('ArrowDown')
  expect(
    await page.evaluate(() => {
      const scene = (window as any).__bd2game.scene.scenes[0]
      return scene.machine.selection
    }),
  ).toBeGreaterThan(1)
  await page.evaluate(() => {
    const scene = (window as any).__bd2game.scene.scenes[0]
    scene.machine.selection = 0
    scene.machine.counter = 10
    scene.machine.bet = 0
  })
  await waitForInput(page)
  await page.keyboard.down('ControlLeft')
  await page.waitForTimeout(520)
  await page.keyboard.up('ControlLeft')
  const bet = await page.evaluate(() => {
    const scene = (window as any).__bd2game.scene.scenes[0]
    return scene.machine.bet
  })
  expect(bet).toBeGreaterThanOrEqual(300)
  expect(bet % 100).toBe(0)
  await page.evaluate(() => {
    const scene = (window as any).__bd2game.scene.scenes[0]
    scene.machine.selection = 0
    scene.machine.counter = 10
    scene.machine.bet = 0
  })
  await waitForInput(page)
  await page.keyboard.down('Space')
  await page.waitForTimeout(520)
  await page.keyboard.up('Space')
  const jumpBet = await page.evaluate(() => {
    const scene = (window as any).__bd2game.scene.scenes[0]
    return scene.machine.bet
  })
  expect(jumpBet).toBeGreaterThanOrEqual(300)
  await page.keyboard.press('Escape')
  await expect
    .poll(() =>
      page.evaluate(() => {
        const scene = (window as any).__bd2game.scene.scenes[0]
        return !scene.machine?.active && scene.shop?.phase === 'buy'
      }),
    )
    .toBe(true)
  await page.evaluate(() => {
    const scene = (window as any).__bd2game.scene.scenes[0]
    scene.shop.counter = 10
    scene.shop.cursor = 0
  })
  await page.keyboard.down('ArrowRight')
  await page.waitForTimeout(520)
  await page.keyboard.up('ArrowRight')
  expect(
    await page.evaluate(() => {
      const scene = (window as any).__bd2game.scene.scenes[0]
      return scene.shop.cursor
    }),
  ).toBeGreaterThan(1)
})

test('gamepad fire confirms and repeats in the shop and slot machine', async ({ page }) => {
  test.setTimeout(60000)
  await captureGame(page)
  await addGamepad(page)
  await page.route('**/game/episode0.json', async (route) => {
    const response = await route.fetch()
    const episode: Episode = await response.json()
    const room = episode.rooms[episode.start]
    room.enemies = []
    room.hazards = {}
    room.messages = []
    room.clear = 0
    room.items = [{ name: 'GoldCoin', x: 395, y: 380, score: 1000 }]
    episode.portals = [
      { room: episode.start, id: 1, x: 362, y: 340, disabled: false, kind: 2, dest: 0 },
    ]
    await route.fulfill({ response, json: episode })
  })
  await page.goto(url + '?episode=1&hero=1')
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-room', '965')
  await page.waitForTimeout(250)
  await page.keyboard.down('ArrowDown')
  await expect(page.locator('#pad')).toHaveClass(/selecting/)
  await page.keyboard.up('ArrowDown')
  await expect
    .poll(() =>
      page.evaluate(() => {
        const scene = (window as any).__bd2game.scene.scenes[0]
        return scene.shop?.active && scene.shop.phase === 'buy'
      }),
      { intervals: [16, 32, 64] },
    )
    .toBe(true)
  await waitForInput(page)
  await padTap(page, 15)
  expect(await page.evaluate(() => (window as any).__bd2game.scene.scenes[0].shop.cursor)).toBe(1)
  await padTap(page, 14)
  expect(await page.evaluate(() => (window as any).__bd2game.scene.scenes[0].shop.cursor)).toBe(0)
  await padTap(page, 2)
  await expect
    .poll(() =>
      page.evaluate(() => !!((window as any).__bd2game.scene.scenes[0].machine?.active)),
    )
    .toBe(true)
  await page.evaluate(() => {
    const scene = (window as any).__bd2game.scene.scenes[0]
    scene.machine.selection = 0
    scene.machine.counter = 10
    scene.machine.bet = 0
  })
  await waitForInput(page)
  await page.evaluate(() => {
    const pad = (window as any).__pad
    pad.buttons[2].pressed = true
    pad.buttons[2].value = 1
  })
  await page.waitForTimeout(520)
  await page.evaluate(() => {
    const pad = (window as any).__pad
    pad.buttons[2].pressed = false
    pad.buttons[2].value = 0
  })
  const bet = await page.evaluate(() => (window as any).__bd2game.scene.scenes[0].machine.bet)
  expect(bet).toBeGreaterThanOrEqual(300)
  expect(bet % 100).toBe(0)
  await padTap(page, 1)
  await expect
    .poll(() =>
      page.evaluate(() => {
        const scene = (window as any).__bd2game.scene.scenes[0]
        return !scene.machine?.active && scene.shop?.phase === 'buy'
      }),
    )
    .toBe(true)
})

test('help advances pages while fire stays held', async ({ page }) => {
  await captureGame(page)
  await page.goto(url)
  await openMenu(page)
  const canvas = page.locator('canvas')
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(canvas).toHaveAttribute('data-screen', 'help')
  await waitForInput(page)
  await page.keyboard.down('ControlLeft')
  await expect
    .poll(() => page.evaluate(() => (window as any).__bd2game.scene.scenes[0].helpPage), {
      timeout: 2000,
    })
    .toBe(8)
  await page.keyboard.up('ControlLeft')
})

test('Pause opens the exit menu', async ({ page }) => {
  await captureGame(page)
  await page.goto(url + '?episode=1&hero=1')
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-room', '965')
  await page.keyboard.press('Pause')
  await expect(canvas).toHaveAttribute('data-screen', 'exit')
})

test('weapon select switches during the strike animation', async ({ page }) => {
  await captureGame(page)
  await page.goto(url + '?episode=1&hero=1')
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-room', '965')
  await page.evaluate(() => {
    const scene = (window as any).__bd2game.scene.scenes[0]
    scene.inv.belt.slots[0] = {
      name: 'bt_charge',
      remaining: 500,
      item: false,
      ready: 0,
      level: 1,
    }
    scene.inv.belt.slots[1] = {
      name: 'bt_axe',
      remaining: 500,
      item: false,
      ready: 0,
      level: 1,
    }
    scene.inv.belt.current = 0
  })
  await page.keyboard.down('ControlLeft')
  await expect
    .poll(() =>
      page.evaluate(() => (window as any).__bd2game.scene.scenes[0].combat.strike),
    )
    .toBe(true)
  await page.keyboard.press('KeyZ')
  const result = await page.evaluate(() => {
    const scene = (window as any).__bd2game.scene.scenes[0]
    return { current: scene.inv.belt.current, motion: scene.combat.motion }
  })
  await page.keyboard.up('ControlLeft')
  expect(result).toEqual({ current: 1, motion: 'strike2' })
})

test('held fire bypasses the score and completed screen tick gates', async ({ page }) => {
  await captureGame(page)
  await page.goto(url + '?episode=1&hero=1')
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-room', '965')
  await page.evaluate(() => {
    const scene = (window as any).__bd2game.scene.scenes[0]
    scene.completionStats = {
      episodePath: 'Forest2',
      episodeTitle: 'Forest2',
      seconds: 0,
      itemsCollected: 0,
      itemsTotal: 0,
      secretsCollected: 0,
      secretsTotal: 0,
      score: 0,
      moneyBet: 0,
      moneyWon: 0,
    }
    scene.showScreen('completed')
  })
  await page.keyboard.down('ControlLeft')
  await waitForInput(page, 40)
  const result = await page.evaluate(() => {
    const scene = (window as any).__bd2game.scene.scenes[0]
    scene.screenTicks = 0
    scene.completedKey('Enter')
    const completed = scene.screen
    scene.showScreen('scores')
    scene.scoreState = 'showing'
    scene.screenTicks = 0
    scene.scoresKey('Enter')
    return { completed, scores: scene.screen }
  })
  await page.keyboard.up('ControlLeft')
  expect(result).toEqual({ completed: 'scores', scores: 'menu' })
})

test('message overlay ignores raw ControlLeft after fire is rebound', async ({ page }) => {
  await captureGame(page)
  await page.addInitScript((key) => {
    localStorage.setItem(key, JSON.stringify({ keys: { fire: 'KeyF' } }))
  }, SETTINGS_KEY)
  await page.goto(url + '?episode=1&hero=1')
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-room', '965')
  await page.evaluate(() => {
    const scene = (window as any).__bd2game.scene.scenes[0]
    scene.openMessageOverlay({ x: 0, y: 0, text: 'Read me', active: true })
  })
  await expect(canvas).toHaveAttribute('data-message', 'open')
  await page.keyboard.press('ControlLeft')
  await waitForInput(page, 60)
  await expect(canvas).toHaveAttribute('data-message', 'open')
  await page.keyboard.press('KeyF')
  await expect(canvas).not.toHaveAttribute('data-message')
})

test('invalid episode query values stay on the title screen', async ({ page }) => {
  test.setTimeout(60000)
  for (const query of ['episode=', 'episode=abc', 'episode=0', 'episode=1.5', 'episode=27']) {
    await page.goto(url + '?' + query)
    await expect(page.locator('canvas')).toHaveAttribute('data-screen', 'title')
  }
})

test('options rejects keys without an original scancode while capturing', async ({ page }) => {
  await captureGame(page)
  await page.goto(url)
  await openMenu(page)
  const canvas = page.locator('canvas')
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(canvas).toHaveAttribute('data-screen', 'options')
  await waitForInput(page)
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  expect((await state(page)).optionsWaiting).toBe(5)
  await page.evaluate(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Pause', key: 'Pause' }))
  })
  await waitForInput(page, 40)
  expect((await state(page)).optionsWaiting).toBe(5)
  expect((await state(page)).keys.left).toBe('')
  await page.evaluate(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyF', key: 'f' }))
  })
  await expect.poll(async () => (await state(page)).optionsWaiting).toBe(-1)
  expect((await state(page)).keys.left).toBe('KeyF')
})

test('menu load reports a failed pending save write', async ({ page }) => {
  await page.addInitScript(
    ({ key, save }) => {
      localStorage.setItem(key, JSON.stringify(save))
      const original = Storage.prototype.setItem
      Storage.prototype.setItem = function (name: string, value: string) {
        if (name === 'bd2.pending-load') throw new Error('storage blocked')
        return original.call(this, name, value)
      }
    },
    { key: 'bd2.save.1', save: baseSave({ episode: 1 }) },
  )
  await page.goto(url)
  await openMenu(page)
  const canvas = page.locator('canvas')
  await page.keyboard.press('l')
  await page.keyboard.press('Enter')
  await expect(canvas).toHaveAttribute('data-storage-error', /Load failed/)
  await expect(canvas).toHaveAttribute('data-menu-load', 'true')
  await expect(canvas).toHaveAttribute('data-screen', 'menu')
  await page.keyboard.press('Escape')
  await expect(canvas).not.toHaveAttribute('data-storage-error')
  await expect(canvas).not.toHaveAttribute('data-menu-load')
})

test('fullscreen shortcut ignores name typing and key capture', async ({ page }) => {
  await captureGame(page)
  await page.addInitScript(() => {
    let calls = 0
    Object.defineProperty(window, '__fsCalls', { get: () => calls })
    Element.prototype.requestFullscreen = function () {
      calls++
      return Promise.resolve()
    }
  })
  await page.goto(url)
  await openMenu(page)
  const canvas = page.locator('canvas')
  await page.keyboard.press('f')
  await expect.poll(() => page.evaluate(() => (window as any).__fsCalls)).toBe(1)
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(canvas).toHaveAttribute('data-screen', 'options')
  await waitForInput(page)
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect.poll(async () => (await state(page)).optionsWaiting).toBe(5)
  await page.evaluate(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyF', key: 'f' }))
  })
  await expect.poll(async () => (await state(page)).optionsWaiting).toBe(-1)
  expect((await state(page)).keys.left).toBe('KeyF')
  expect(await page.evaluate(() => (window as any).__fsCalls)).toBe(1)
  await page.evaluate(() => {
    const scene = (window as any).__bd2game.scene.scenes[0]
    scene.openScores(5000)
  })
  await expect(canvas).toHaveAttribute('data-screen', 'scores')
  await page.keyboard.press('f')
  const typed = await page.evaluate(() => (window as any).__bd2game.scene.scenes[0].scoreTyped)
  expect(typed).toBe('f')
  expect(await page.evaluate(() => (window as any).__fsCalls)).toBe(1)
})

test('menu and episode pointer hitboxes stay within drawn labels', async ({ page }) => {
  await captureGame(page)
  await page.goto(url)
  await openMenu(page)
  const canvas = page.locator('canvas')
  const box = (await canvas.boundingBox())!
  await page.mouse.click(box.x + 300, box.y + 525)
  await expect(canvas).toHaveAttribute('data-screen', 'menu')
  await page.mouse.click(box.x + 650, box.y + 300)
  await expect(canvas).toHaveAttribute('data-screen', 'menu')
  await page.keyboard.press('Enter')
  await expect(canvas).toHaveAttribute('data-screen', 'episodes')
  await waitForInput(page)
  await page.keyboard.press('Enter')
  await expect
    .poll(() => page.evaluate(() => (window as any).__bd2game.scene.scenes[0].episodeHeroStep))
    .toBe(false)
  await page.mouse.click(box.x + 500, box.y + 572)
  await expect(canvas).toHaveAttribute('data-screen', 'menu')
})

test('gamepad next switches weapons even when keyboard next is unbound', async ({ page }) => {
  await captureGame(page)
  await page.addInitScript((key) => {
    localStorage.setItem(
      key,
      JSON.stringify({
        gamepad: true,
        keys: {
          left: 'ArrowLeft',
          right: 'ArrowRight',
          up: 'ArrowUp',
          down: 'ArrowDown',
          jump: 'Space',
          fire: 'ControlLeft',
          next: '',
          map: 'Tab',
        },
      }),
    )
    const pad = {
      index: 0,
      id: 'Playwright Pad',
      connected: true,
      mapping: 'standard',
      buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0, touched: false })),
      axes: [0, 0, 0, 0],
    }
    ;(window as any).__pad = pad
    Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => [pad] })
  }, SETTINGS_KEY)
  await page.goto(url + '?episode=1&hero=1')
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-room', '965')
  await page.waitForTimeout(250)
  await page.evaluate(() => {
    const scene = (window as any).__bd2game.scene.scenes[0]
    scene.inv.belt.slots[0] = {
      name: 'bt_charge',
      remaining: 500,
      item: false,
      ready: 0,
      level: 1,
    }
    scene.inv.belt.slots[1] = {
      name: 'bt_axe',
      remaining: 500,
      item: false,
      ready: 0,
      level: 1,
    }
    scene.inv.belt.current = 0
  })
  await padTap(page, 3)
  expect(
    await page.evaluate(() => (window as any).__bd2game.scene.scenes[0].inv.belt.current),
  ).toBe(1)
})
