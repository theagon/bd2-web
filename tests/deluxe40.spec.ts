import { captureGame, expect, openMenu, test, waitForInput } from './fixtures'
import { DELUXE40_STRINGS } from '../web/deluxe40'
import { baseSave } from './save-fixture'

const url = process.env.GAME_URL || 'http://127.0.0.1:8082/'

test('Deluxe 1.40 profiles isolate saves and settings', async ({ page }) => {
  await captureGame(page)
  await page.goto(url)
  await openMenu(page)
  const canvas = page.locator('canvas')
  for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(canvas).toHaveAttribute('data-screen', 'profiles')
  await waitForInput(page)
  // Select New player and add a second profile.
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await page.keyboard.type('Tester')
  const loaded = page.waitForEvent('load')
  await page.keyboard.press('Enter')
  await loaded
  expect(await page.evaluate(() => localStorage.getItem('bd2.profile'))).toBe('Tester')
  const stored = await page.evaluate(() => localStorage.getItem('bd2.profiles'))
  expect(stored).toContain('Tester')
  await page.goto(url)
  await openMenu(page)
  await page.evaluate(() => localStorage.setItem('bd2.settings', JSON.stringify({ musicVolume: 77 })))
  await page.reload()
  await openMenu(page)
  const greeting = await page.evaluate(() => {
    const scene = (window as any).__bd2game.scene.scenes[0]
    return scene.settings.data.musicVolume
  })
  expect(greeting).toBe(20)
})

test('Deluxe 1.40 previous weapon key changes the belt and the map shows puzzle legend', async ({
  page,
}) => {
  await captureGame(page)
  await page.goto(url + '?episode=1&hero=1')
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-room', '965')
  await page.evaluate(() => {
    const scene = (window as any).__bd2game.scene.scenes[0]
    scene.inv.belt.slots[0] = { name: 'bt_charge', remaining: 500, item: false, ready: 0, level: 1 }
    scene.inv.belt.slots[1] = { name: 'bt_axe', remaining: 500, item: false, ready: 0, level: 1 }
    scene.inv.belt.current = 0
  })
  await page.keyboard.press('KeyX')
  await expect
    .poll(() => page.evaluate(() => (window as any).__bd2game.scene.scenes[0].inv.belt.current))
    .toBe(1)
  await page.keyboard.press('KeyZ')
  await expect
    .poll(() => page.evaluate(() => (window as any).__bd2game.scene.scenes[0].inv.belt.current))
    .toBe(0)
  await page.keyboard.press('Tab')
  await expect(canvas).toHaveAttribute('data-screen', 'map')
  await expect
    .poll(() =>
      page.evaluate(() => {
        const scene = (window as any).__bd2game.scene.scenes[0]
        return scene.visibleMapRooms().some((room: any) => 'artifact' in room)
      }),
    )
    .toBe(true)
})

test('Deluxe 1.40 settings persist mouse and monster health fields', async ({ page }) => {
  await captureGame(page)
  await page.goto(url)
  await page.evaluate(() => {
    localStorage.setItem(
      'bd2.settings',
      JSON.stringify({ mouse: false, mouseMode: 2, showMonsterHP: true }),
    )
  })
  await page.reload()
  const values = await page.evaluate(() => {
    const scene = (window as any).__bd2game.scene.scenes[0]
    return {
      mouse: scene.settings.data.mouse,
      mouseMode: scene.settings.data.mouseMode,
      showMonsterHP: scene.settings.data.showMonsterHP,
    }
  })
  expect(values).toEqual({ mouse: false, mouseMode: 2, showMonsterHP: true })
})

test('Deluxe 1.40 options have English fallbacks for the new controls', () => {
  for (const key of [
    'Control_Prev',
    'Control_Prev_TXT',
    'Control_Mouse',
    'Control_Mouse_TXT',
    'Option_MonsterHP',
    'Option_MonsterHP_TXT',
  ])
    expect(DELUXE40_STRINGS[key]).toBeTruthy()
})


test('Deleting the active profile reloads the fallback settings and progress', async ({ page }) => {
  await captureGame(page)
  await page.addInitScript(() => {
    localStorage.setItem('bd2.profiles', JSON.stringify(['Noname', 'Alex.Jr']))
    localStorage.setItem('bd2.profile', 'Alex.Jr')
    localStorage.setItem('bd2.settings', JSON.stringify({ musicVolume: 15 }))
    localStorage.setItem('bd2.p.Alex.Jr.bd2.settings', JSON.stringify({ musicVolume: 17 }))
    localStorage.setItem('bd2.p.Alex.Jr.bd2.completed', JSON.stringify(['Forest2']))
  })
  await page.goto(url)
  await openMenu(page)
  const canvas = page.locator('canvas')
  for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(canvas).toHaveAttribute('data-screen', 'profiles')
  await waitForInput(page)
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await waitForInput(page)
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await waitForInput(page)

  expect(await page.evaluate(() => localStorage.getItem('bd2.profile'))).toBe('Noname')
  expect(
    await page.evaluate(() => {
      const scene = (window as any).__bd2game.scene.scenes[0]
      return {
        volume: scene.settings.data.musicVolume,
        completed: scene.progress.isCompleted('Forest2'),
      }
    }),
  ).toEqual({ volume: 15, completed: false })
  expect(JSON.parse((await page.evaluate(() => localStorage.getItem('bd2.settings')))!)).toMatchObject({
    musicVolume: 15,
  })

  await page.keyboard.press('Escape')
  await waitForInput(page)
  await page.keyboard.press('Escape')
  await expect(canvas).toHaveAttribute('data-screen', 'menu')
  await waitForInput(page)
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(canvas).toHaveAttribute('data-screen', 'options')
  await waitForInput(page)
  await page.keyboard.press('Escape')
  await expect(canvas).toHaveAttribute('data-screen', 'menu')
  expect(JSON.parse((await page.evaluate(() => localStorage.getItem('bd2.settings')))!)).toMatchObject({
    musicVolume: 15,
  })
})

test('Saving in one tab stays with the player who started the game', async ({ page }) => {
  await page.addInitScript(
    ({ alex, alexJr }) => {
      localStorage.setItem('bd2.profiles', JSON.stringify(['Noname', 'Alex', 'Alex.Jr']))
      localStorage.setItem('bd2.profile', 'Alex.Jr')
      localStorage.setItem('bd2.p.Alex.bd2.save.1', JSON.stringify(alex))
      localStorage.setItem('bd2.p.Alex.Jr.bd2.save.1', JSON.stringify(alexJr))
    },
    { alex: baseSave({ score: 500 }), alexJr: baseSave({ score: 1000 }) },
  )
  await page.goto(url + '?episode=1&hero=1')
  await expect(page.locator('canvas')).toHaveAttribute('data-room', '965')

  const other = await page.context().newPage()
  await other.route('**/api/**', (route) => route.abort())
  await other.goto(url)
  await openMenu(other)
  const otherCanvas = other.locator('canvas')
  for (let i = 0; i < 6; i++) await other.keyboard.press('ArrowDown')
  await other.keyboard.press('Enter')
  await expect(otherCanvas).toHaveAttribute('data-screen', 'profiles')
  await waitForInput(other)
  await other.keyboard.press('ArrowDown')
  await Promise.all([other.waitForEvent('load'), other.keyboard.press('Enter')])
  expect(await other.evaluate(() => localStorage.getItem('bd2.profile'))).toBe('Alex')

  await page.keyboard.press('s')
  await waitForInput(page)
  await page.keyboard.press('Enter')
  await expect
    .poll(() =>
      page.evaluate(
        () => JSON.parse(localStorage.getItem('bd2.p.Alex.Jr.bd2.save.1')!).score as number,
      ),
    )
    .toBe(0)
  expect(
    await page.evaluate(
      () => JSON.parse(localStorage.getItem('bd2.p.Alex.bd2.save.1')!).score as number,
    ),
  ).toBe(500)
  await other.close()
})
