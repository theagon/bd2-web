import { expect, test } from './fixtures'
import { Effects } from '../web/effects'

function captureEffects() {
  const images: { x: number; y: number; key: string; destroyed: boolean }[] = []
  const scene = {
    add: {
      image(x: number, y: number, key: string) {
        const image = {
          x,
          y,
          key,
          destroyed: false,
          setOrigin() {
            return image
          },
          setVisible() {
            return image
          },
          setFrame() {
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
  return { images, effects: new Effects(scene as never, { add() {} } as never) }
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

test('white projectile trails spread by the leaked move-start name like the original', () => {
  for (const [name, moveStart] of [
    ['bt_hammer', 'hammer'],
    ['bt_roller', 'roller'],
    ['bt_roller2', 'ballistic'],
  ]) {
    const { images, effects } = captureEffects()
    withRandom(0, () => {
      effects.trail(100, 200, 0, 10, 0, 'white_particles', 1, moveStart)
    })
    expect(images, name).toHaveLength(1)
    expect(images[0].key, name).toBe('explode16')
    expect(images[0].x, name).toBe(84)
    expect(images[0].y, name).toBeLessThan(-1_000_000)
    effects.tick()
    expect(images[0].destroyed, name).toBe(false)
    for (let tick = 1; tick < 35; tick++) effects.tick()
    expect(images[0].destroyed, name).toBe(true)
  }
})

test('white trails keep their small centered spread when no move-start name is present', () => {
  const { images, effects } = captureEffects()
  withRandom(0, () => {
    effects.trail(100, 200, 0, 10, 0, 'white_particles', 1, '')
  })
  expect(images[0]).toMatchObject({ x: 84, y: 184 })
  effects.tick()
  expect(images[0].destroyed).toBe(false)
})
