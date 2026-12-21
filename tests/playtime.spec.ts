import { test, expect } from '@playwright/test'
import { Playtime } from '../web/playtime'

test('playtime excludes spectators and idle time and retains partial minutes', () => {
  const events: string[] = []
  const clock = new Playtime(name => events.push(name))
  clock.tick(90000, false)
  expect(events).toEqual([])
  clock.tick(100, true)
  clock.tick(90000, false)
  clock.tick(60000, false)
  expect(events).toEqual(['play-start'])
  clock.tick(29999, true)
  expect(events).toEqual(['play-start'])
  clock.tick(1, true)
  clock.tick(60000, true)
  clock.tick(30000, true)
  expect(events).toEqual(['play-start', 'play-minute', 'play-minute'])
})
