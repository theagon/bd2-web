import { expect, test, type Page } from './fixtures'
import { Effects } from '../web/effects'
import type { Episode, Room } from '../web/world'

const url = process.env.GAME_URL || 'http://127.0.0.1:8082/'

function blankGrid() {
  return Array.from({ length: 35 }, () => '.'.repeat(50))
}

function setup() {
  const images: {
    x: number
    y: number
    key: string
    frame: number
    visible: boolean
    destroyed: boolean
    setOrigin(): unknown
    setVisible(value: boolean): unknown
    setFrame(value: number): unknown
    destroy(): void
  }[] = []
  const scene = {
    add: {
      image(x: number, y: number, key: string, frame: number) {
        const image = {
          x,
          y,
          key,
          frame,
          visible: true,
          destroyed: false,
          setOrigin() {
            return image
          },
          setVisible(value: boolean) {
            image.visible = value
            return image
          },
          setFrame(value: number) {
            image.frame = value
            return image
          },
          destroy() {
            image.destroyed = true
          },
        }
        images.push(image)
        return image
      },
    },
  }
  return { effects: new Effects(scene as never, { add() {} } as never), images }
}

function withRandom<T>(value: number, run: () => T) {
  const original = Math.random
  Math.random = () => value
  try {
    return run()
  } finally {
    Math.random = original
  }
}

test('water bubbles spawn every fourth frame and follow the original rise and frame timing', () => {
  const grid = blankGrid()
  for (let row = 6; row <= 10; row++) {
    grid[row] = grid[row].slice(0, 5) + '~' + grid[row].slice(6)
  }
  const { effects, images } = setup()
  effects.setRoom({ grid, hazards: {} })
  withRandom(0.9999, () => {
    effects.tick(1)
    effects.tick(2)
    effects.tick(3)
    expect(images).toHaveLength(0)
    effects.tick(4)
    expect(images).toHaveLength(1)
    const bubble = images[0]
    expect(bubble).toMatchObject({ x: 80, y: 159, key: 'particles', frame: 0, visible: true })
    effects.tick(5)
    expect(bubble).toMatchObject({ x: 80, y: 156, frame: 0 })
    effects.tick(6)
    expect(bubble).toMatchObject({ x: 80, y: 156, frame: 1 })
    for (let tick = 7; tick <= 43; tick++) effects.tick()
    expect(bubble).toMatchObject({ x: 80, y: 99, frame: 19, visible: true, destroyed: false })
    effects.tick(44)
    expect(bubble.destroyed).toBe(true)
  })
})

test('water bubbles use the original water type rows and vanish outside water', () => {
  const grid = blankGrid()
  grid[9] = grid[9].slice(0, 2) + '~' + grid[9].slice(3)
  grid[10] = grid[10].slice(0, 2) + '~' + grid[10].slice(3)
  const { effects, images } = setup()
  effects.setRoom({ grid, hazards: { [10 * 50 + 2]: 8 } })
  withRandom(0.999, () => {
    effects.tick(0)
  })
  expect(images[0]).toMatchObject({ x: 32, y: 159, key: 'particles', frame: 40, visible: true })

  const isolatedGrid = blankGrid()
  isolatedGrid[10] = isolatedGrid[10].slice(0, 2) + '~' + isolatedGrid[10].slice(3)
  const isolated = setup()
  isolated.effects.setRoom({ grid: isolatedGrid, hazards: {} })
  withRandom(0.9999, () => {
    isolated.effects.tick(0)
  })
  expect(isolated.images[0].destroyed).toBe(true)
  expect(isolated.effects).toMatchObject({ bubbles: [] })
})

test('browser water rooms emit rising bubble sprites from the exported grid', async ({ page }: { page: Page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.addInitScript(() => {
    let phaser: typeof Phaser | undefined
    Object.defineProperty(window, 'Phaser', {
      configurable: true,
      get: () => phaser,
      set: (value) => {
        phaser = value
        const Original = value?.Game
        if (!Original || (Original as { __bd2Captured?: boolean }).__bd2Captured) return
        function CapturedGame(this: unknown, ...args: ConstructorParameters<typeof Original>) {
          const game = new Original(...args)
          ;(window as unknown as { __bd2game?: unknown }).__bd2game = game
          return game
        }
        CapturedGame.prototype = Original.prototype
        Object.setPrototypeOf(CapturedGame, Original)
        ;(CapturedGame as { __bd2Captured?: boolean }).__bd2Captured = true
        value.Game = CapturedGame as typeof Original
      },
    })
  })
  await page.route('**/game/episode0.json', async (route) => {
    const response = await route.fetch()
    const episode: Episode = await response.json()
    const room: Room = episode.rooms[409]
    room.enemies = []
    room.messages = []
    room.items = []
    episode.start = 409
    episode.player = [100, 207]
    await route.fulfill({ response, json: episode })
  })
  await page.goto(url + '?episode=1&hero=1')
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-room', '409')
  await expect
    .poll(() =>
      page.evaluate(() => {
        const state = (
          window as unknown as {
            __bd2game: { scene: { scenes: { combat: { effects: { waterCells: unknown[]; bubbles: unknown[] } } }[] } }
          }
        ).__bd2game.scene.scenes[0]
        return {
          cells: state.combat.effects.waterCells.length,
          bubbles: state.combat.effects.bubbles.length,
        }
      }),
    )
    .toMatchObject({ cells: 546 })
  await expect
    .poll(() =>
      page.evaluate(() => {
        const state = (
          window as unknown as {
            __bd2game: {
              scene: {
                scenes: {
                  combat: {
                    effects: {
                      bubbles: {
                        x: number
                        y: number
                        type: number
                        frame: number
                        sprite: { key: string; visible: boolean; frame: number; destroyed: boolean }
                      }[]
                    }
                  }
                }[]
              }
            }
          }
        ).__bd2game.scene.scenes[0]
        return state.combat.effects.bubbles.filter(
          (bubble) =>
            bubble.sprite.visible &&
            !bubble.sprite.destroyed &&
            bubble.type === 1 &&
            bubble.frame >= 1 &&
            bubble.frame <= 20 &&
            bubble.x % 16 === 0,
        ).length
      }),
    )
    .toBeGreaterThan(0)
  expect(errors).toEqual([])
})
