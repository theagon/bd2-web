import { expect, test } from '@playwright/test'
import { itemBob, itemDefinition, itemSparklePoint, triangleWave } from '../web/items'

test('items bob with the original triangle wave and fall back for v1 packs', () => {
  expect(triangleWave(0, 50)).toBe(50)
  expect(triangleWave(10, 50)).toBe(40)
  expect(triangleWave(50, 50)).toBe(0)
  expect(triangleWave(60, 50)).toBe(10)
  expect(triangleWave(10, 0)).toBe(0)
  expect(itemBob(0, 0, 5)).toBe(10)
  expect(itemBob(10, 0, 5)).toBe(8)
  expect(itemBob(0, 3, 2)).toBe(11)
  expect(itemBob(10, 0, 0)).toBe(0)
  expect(itemDefinition(undefined, 'DiamondRed')).toEqual({ fly: 5, shine: 0 })
  expect(itemDefinition(undefined, 'GemWhite')).toEqual({ fly: 2, shine: 0 })
  expect(itemDefinition(undefined, 'KeyMain')).toEqual({ fly: 5, shine: 32 })
  expect(itemDefinition(undefined, 'SilverCoin')).toEqual({ fly: 0, shine: 128 })
  expect(itemDefinition(undefined, 'Unknown')).toEqual({ fly: 0, shine: 0 })
  expect(
    itemDefinition({ items: { diamondred: { fly: 9, shine: 7 } } }, 'DiamondRed'),
  ).toEqual({ fly: 9, shine: 7 })
})

test('item sparkles follow the original slot phase and frame bounds', () => {
  const world = { items: { silvercoin: { fly: 0, shine: 32 } }, clips: { SilverCoin: { width: 32, height: 48 } } }
  const item = { name: 'SilverCoin', x: 100, y: 200, slot: 3 }
  expect(itemSparklePoint(world, { ...item, name: 'GoldCoin' }, 3, () => 0)).toBeNull()
  expect(itemSparklePoint(world, item, 3, () => 0)).toBeNull()
  expect(itemSparklePoint(world, item, 28, () => 0)).toBeNull()
  expect(itemSparklePoint(world, item, 29, () => 0)).toEqual({ x: 92, y: 188 })
  expect(itemSparklePoint(world, item, 29, () => 0.99)).toEqual({ x: 100, y: 204 })
})
