import { captureGame, expect, openMenu, test, waitForInput } from './fixtures'
import { DELUXE40_STRINGS } from '../web/deluxe40'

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
