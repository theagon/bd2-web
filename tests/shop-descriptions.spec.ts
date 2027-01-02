import { captureGame, expect, test } from './fixtures'
import { productDescription } from '../web/shopDescriptions'
import type { Episode } from '../web/world'

const url = process.env.GAME_URL || 'http://127.0.0.1:8082/'

type GameWindow = Window & {
  __bd2game: Phaser.Game & {
    scene: { scenes: (Phaser.Scene & { shop: ShopHandle })[] }
  }
}

type ShopHandle = {
  ready: boolean
  description: string
  selection: number
  inv: { stock: ({ name: string } | undefined)[] }
}

test('desktop shop shows product descriptions on hover with a hand cursor', async ({ page }) => {
  test.setTimeout(45000)
  await captureGame(page)
  await page.route('**/game/episode0.json', async (route) => {
    const response = await route.fetch()
    const episode: Episode = await response.json()
    const room = episode.rooms[episode.start]
    room.enemies = []
    room.hazards = {}
    room.messages = []
    room.clear = 0
    room.items = []
    episode.portals = [
      { room: episode.start, id: 1, x: 362, y: 340, disabled: false, kind: 2, dest: 0 },
    ]
    await route.fulfill({ response, json: episode })
  })
  await page.goto(url + '?episode=1&hero=1')
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-room', '965')
  await page.keyboard.down('ArrowDown')
  await page.waitForFunction(
    () => {
      const game = (window as unknown as GameWindow).__bd2game
      return !!game.scene.scenes[0].shop?.ready
    },
    null,
    { timeout: 40000 },
  )
  await page.keyboard.up('ArrowDown')
  const product = await page.evaluate(() => {
    const game = (window as unknown as GameWindow).__bd2game
    const shop = game.scene.scenes[0].shop
    const index = shop.inv.stock.findIndex(Boolean)
    return { index: index + 1, name: shop.inv.stock[index]!.name }
  })
  const box = (await canvas.boundingBox())!
  const x = box.x + 70 + 110 * (product.index - 1) + 50
  const y = box.y + 150
  await page.mouse.move(x, y)
  await expect
    .poll(() =>
      page.evaluate(() => {
        const game = (window as unknown as GameWindow).__bd2game
        return game.scene.scenes[0].shop.description
      }),
    )
    .toBe(productDescription(product.name))
  expect(
    await page.evaluate(() => {
      const game = (window as unknown as GameWindow).__bd2game
      return game.scene.scenes[0].shop.selection
    }),
  ).toBe(product.index)
  expect(await canvas.evaluate((el) => getComputedStyle(el).cursor)).toMatch(/^url\(.+\) 8 0, pointer$/)
  const drawn = await page.evaluate(() => {
    const game = (window as unknown as GameWindow).__bd2game
    const gameScene = game.scene.scenes[0] as Phaser.Scene & { textures: Phaser.Textures.TextureManager }
    const source = gameScene.textures.get('shop-text').getSourceImage() as HTMLCanvasElement
    const data = source.getContext('2d')!.getImageData(0, 305, 800, 135).data
    let white = 0
    let dark = 0
    for (let index = 0; index < data.length; index += 4) {
      const [red, green, blue, alpha] = data.slice(index, index + 4)
      if (alpha > 200 && red > 230 && green > 230 && blue > 230) white++
      if (alpha > 180 && red < 45 && green < 30 && blue < 20) dark++
    }
    return { white, dark }
  })
  expect(drawn.white).toBeGreaterThan(100)
  expect(drawn.dark).toBeLessThan(2000)
  await page.mouse.move(x, y + 85)
  await expect
    .poll(() =>
      page.evaluate(() => {
        const game = (window as unknown as GameWindow).__bd2game
        return game.scene.scenes[0].shop.description
      }),
    )
    .toBe(productDescription(product.name))
  await page.mouse.move(box.x + 10, box.y + 10)
  await expect
    .poll(() =>
      page.evaluate(() => {
        const game = (window as unknown as GameWindow).__bd2game
        return game.scene.scenes[0].shop.description
      }),
    )
    .toBe('')
})
