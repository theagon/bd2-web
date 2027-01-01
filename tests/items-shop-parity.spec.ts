import { expect, test } from './fixtures'
import { inPickupBox } from '../web/items'
import { Inventory, type Product } from '../web/shop'
import { ScorePopups } from '../web/popups'
import type { Episode } from '../web/world'
import { productDescription } from '../web/shopDescriptions'

const url = process.env.GAME_URL || 'http://127.0.0.1:8082/'

function popupScene() {
  const images: {
    x: number
    y: number
    setOrigin: () => unknown
    setPosition: (x: number, y: number) => unknown
    destroy: () => void
  }[] = []
  const scene = {
    textures: { exists: () => false },
    add: {
      image: (x: number, y: number) => {
        const image = {
          x,
          y,
          setOrigin() {
            return image
          },
          setPosition(nextX: number, nextY: number) {
            image.x = nextX
            image.y = nextY
            return image
          },
          destroy() {},
        }
        images.push(image)
        return image
      },
    },
  }
  return { scene: scene as never, images }
}


test('every shop product has a classic description', async ({ request }) => {
  const world = await (await request.get(url + 'game/world.json')).json()
  for (const product of world.goods as Product[]) {
    expect(productDescription(product.name), product.name).not.toBe('')
  }
  expect(productDescription('WeaponHammer')).toBe(
    'Flying axe with straight trajectory; if does not meet any enemy flies back to dwarf.',
  )
  expect(productDescription('ItemPin')).toContain('avoid bees, bats and ghosts')
  expect(productDescription('Ring2')).toBe('Adds 20% bonus to all items and gold you pick up.')
})

test('negative and zero score popups add dy directly from tick one', () => {
  const random = Math.random
  Math.random = () => 0.5
  try {
    const { scene } = popupScene()
    const popups = new ScorePopups(scene)
    popups.add(100, 100, -500)
    popups.add(100, 100, 0)
    const slots = (popups as unknown as { slots: { x: number; y: number; dy: number }[] }).slots
    expect([slots[0].y, slots[1].y]).toEqual([100, 100])
    expect([slots[0].dy, slots[1].dy]).toEqual([6, -2])
    popups.tick()
    expect([slots[0].y, slots[1].y]).toEqual([106, 98])
  } finally {
    Math.random = random
  }
})

test('pickup box excludes the left and top boundary lines', () => {
  const hero = { x: 400, y: 400 }
  expect(inPickupBox({ x: 352, y: 340 }, hero, 80)).toBe(false)
  expect(inPickupBox({ x: 353, y: 340 }, hero, 80)).toBe(true)
  expect(inPickupBox({ x: 400, y: 320 }, hero, 80)).toBe(false)
  expect(inPickupBox({ x: 400, y: 321 }, hero, 80)).toBe(true)
  expect(inPickupBox({ x: 447, y: 399 }, hero, 80)).toBe(true)
  expect(inPickupBox({ x: 448, y: 399 }, hero, 80)).toBe(false)
  expect(inPickupBox({ x: 400, y: 400 }, hero, 80)).toBe(false)
})

test('raw Space and ControlLeft stop acting as modal fire and jump after rebinding', async ({
  page,
}) => {
  test.setTimeout(45000)
  await page.addInitScript(() => {
    localStorage.setItem(
      'bd2.settings',
      JSON.stringify({
        musicVolume: 20,
        soundVolume: 40,
        detail: 2,
        parentMode: false,
        gamepad: false,
        keys: {
          left: 'ArrowLeft',
          right: 'ArrowRight',
          up: 'ArrowUp',
          down: 'ArrowDown',
          jump: 'KeyG',
          fire: 'KeyF',
          next: 'KeyZ',
          map: 'Tab',
        },
      }),
    )
    const native = window.Audio
    window.Audio = class extends native {
      constructor(source?: string) {
        super(source)
        this.addEventListener('playing', () => (document.body.dataset.track = this.currentSrc))
      }
    }
  })
  await page.route('**/game/episode0.json', async (route) => {
    const response = await route.fetch()
    const episode: Episode = await response.json()
    const room = episode.rooms[episode.start]
    room.enemies = []
    room.hazards = {}
    room.messages = []
    room.clear = 0
    room.items = []
    episode.portals = [{ room: episode.start, id: 1, x: 362, y: 340, disabled: false, kind: 2, dest: 0 }]
    await route.fulfill({ response, json: episode })
  })
  await page.goto(url + '?episode=1&hero=1')
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-room', '965')
  await page.keyboard.down('ArrowDown')
  await page.waitForFunction(() => document.body.dataset.track?.includes('shop'), null, {
    timeout: 40000,
  })
  await page.keyboard.up('ArrowDown')
  await page.waitForTimeout(2300)
  await page.keyboard.press('Space')
  await page.waitForTimeout(250)
  expect(await page.evaluate(() => document.body.dataset.track)).toContain('shop')
  await page.keyboard.press('ControlLeft')
  await page.waitForTimeout(250)
  expect(await page.evaluate(() => document.body.dataset.track)).toContain('shop')
  await page.keyboard.press('g')
  await expect
    .poll(() => page.evaluate(() => document.body.dataset.track), { timeout: 5000 })
    .toContain('forest')
})

test('a permanent shop item owned by the other hero cannot be bought twice', () => {
  const map: Product = {
    name: 'ItemMap',
    title: 'Map',
    price: 100,
    hero: 0,
    weapon: '',
    quantity: 0,
    time: 0,
  }
  const inv = new Inventory(1, [map])
  inv.score = 500
  inv.stock = [map]
  inv.owned.add('ItemMap')
  expect(inv.buy(0)).toBe(false)
  expect(inv.score).toBe(500)
  expect(inv.stock[0]).toBe(map)
})

test('weapon purchases skip an empty slot 0 while timed items may use it', async ({
  request,
}) => {
  const world = await (await request.get(url + 'game/world.json')).json()
  const weapon = world.goods.find((p: Product) => p.weapon && p.hero === 1)
  expect(weapon).toBeTruthy()
  const inv = new Inventory(1, world.goods)
  inv.score = 100000
  const fill = () => {
    for (let i = 0; i < 6; i++)
      inv.belt.slots[i] = {
        name: 'ItemBowl',
        item: true,
        remaining: 10,
        ready: 0,
        level: 1,
      }
  }
  fill()
  inv.belt.slots[0] = undefined
  inv.stock = [weapon, undefined, undefined, undefined, undefined, undefined]
  expect(inv.buy(0)).toBe(false)
  expect(inv.score).toBe(100000)
  expect(inv.stock[0]).toBe(weapon)
  inv.belt.slots[2] = undefined
  expect(inv.buy(0)).toBe(true)
  expect(inv.belt.slots[0]).toBeUndefined()
  expect(inv.belt.slots[2]?.name).toBe(weapon.weapon)
  const item = world.goods.find((p: Product) => p.time && !p.weapon && !p.hero)
  expect(item).toBeTruthy()
  fill()
  inv.belt.slots[0] = undefined
  inv.stock = [item, undefined, undefined, undefined, undefined, undefined]
  expect(inv.buy(0)).toBe(true)
  expect(inv.belt.slots[0]?.name).toBe(item.name)
})
