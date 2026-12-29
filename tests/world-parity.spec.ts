import { expect, test } from './fixtures'
import { Lift } from '../web/world'

function sprite(height: number) {
  const image = {
    height,
    x: 0,
    y: 0,
    setPosition(x: number, y: number) {
      image.x = x
      image.y = y
      return image
    },
  }
  return image as unknown as ConstructorParameters<typeof Lift>[1] & { x: number; y: number }
}

test('lifts snap only when both axes are within two pixels of the waypoint', () => {
  const image = sprite(32)
  const lift = new Lift(
    [
      [0, 0],
      [100, 0],
    ],
    image,
  )
  lift.x = 98
  lift.y = 0
  lift.move(0)
  lift.move(0)
  expect([lift.x, lift.y]).toEqual([100, 0])
  expect(lift.target).toBe(0)
})

test('64 px lift art is drawn 32 px above its logical platform top', () => {
  const image = sprite(64)
  const lift = new Lift([[128, 256]], image)
  lift.project(0)
  expect([image.x, image.y]).toEqual([128, 256 - 32])
  expect([lift.platform.x, lift.platform.y]).toEqual([128, 256])
  expect(lift.platform.height).toBe(64)
})
