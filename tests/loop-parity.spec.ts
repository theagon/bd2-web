import { expect, test, type Page } from './fixtures'

const url = process.env.GAME_URL || 'http://127.0.0.1:8082/'

async function captureGame(page: Page) {
  await page.addInitScript(() => {
    let phaser
    Object.defineProperty(window, 'Phaser', {
      configurable: true,
      get: () => phaser,
      set: (value) => {
        phaser = value
        if (value?.Game && !value.Game.__bd2Captured) {
          const Original = value.Game
          function CapturedGame(...args) {
            const game = new Original(...args)
            ;(window as unknown as { __bd2game?: unknown }).__bd2game = game
            return game
          }
          CapturedGame.prototype = Original.prototype
          Object.setPrototypeOf(CapturedGame, Original)
          ;(CapturedGame as unknown as { __bd2Captured?: boolean }).__bd2Captured = true
          value.Game = CapturedGame
        }
      },
    })
  })
}

async function quietStart(page: Page) {
  await page.route('**/game/episode0.json', async (route) => {
    const response = await route.fetch()
    const episode = await response.json()
    const room = episode.rooms[episode.start]
    room.items = []
    room.enemies = []
    room.messages = []
    room.hazards = {}
    room.clear = 0
    episode.portals = []
    await route.fulfill({ response, json: episode })
  })
  await captureGame(page)
  await page.goto(url + '?episode=1&hero=1')
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-room', '965')
  await expect.poll(() => page.evaluate(() => {
    const state = (window as unknown as { __bd2game?: { scene: { scenes: { frameCounter: number }[] } } })
      .__bd2game?.scene.scenes[0]
    return state?.frameCounter ?? 0
  })).toBeGreaterThan(5)
}

test('a tick updates monsters before hero movement and messages before ambient and teleport', async ({
  page,
}) => {
  await quietStart(page)
  const order = await page.evaluate(() => {
    const state = (window as unknown as { __bd2game: { scene: { scenes: Record<string, any>[] } } })
      .__bd2game.scene.scenes[0]
    const seen: string[] = []
    const patches: (() => void)[] = []
    const spy = (target: Record<string, any>, key: string, name: string) => {
      const original = target[key]
      target[key] = function (...args: unknown[]) {
        seen.push(name)
        return original.apply(this, args)
      }
      patches.push(() => {
        target[key] = original
      })
    }
    spy(state, 'updateTeleportItems', 'updateTeleportItems')
    spy(state.combat, 'updateCreatures', 'updateCreatures')
    spy(state, 'tickItems', 'tickItems')
    spy(state.hero, 'tick', 'hero')
    spy(state.combat, 'playerTurn', 'playerTurn')
    spy(state, 'collect', 'collect')
    spy(state.combat, 'updateShots', 'updateShots')
    spy(state.combat, 'updateEffects', 'updateEffects')
    spy(state.ambient, 'update', 'ambient')
    spy(state, 'teleport', 'teleport')
    spy(state, 'sparkleItems', 'sparkleItems')
    spy(state, 'lightRoom', 'lightRoom')
    spy(state.combat, 'finish', 'finish')
    try {
      state.tick()
    } finally {
      for (const restore of patches) restore()
    }
    return seen
  })
  const pairs = [
    ['updateTeleportItems', 'updateCreatures'],
    ['updateCreatures', 'tickItems'],
    ['tickItems', 'hero'],
    ['hero', 'playerTurn'],
    ['playerTurn', 'collect'],
    ['collect', 'updateShots'],
    ['updateShots', 'updateEffects'],
    ['updateEffects', 'ambient'],
    ['ambient', 'teleport'],
    ['teleport', 'sparkleItems'],
    ['sparkleItems', 'lightRoom'],
    ['lightRoom', 'finish'],
  ]
  for (const [first, second] of pairs) {
    expect(order.indexOf(first)).toBeGreaterThanOrEqual(0)
    expect(order.indexOf(first)).toBeLessThan(order.indexOf(second))
  }
})

test('touching a message returns before ambient, teleport and belt updates', async ({ page }) => {
  await quietStart(page)
  const result = await page.evaluate(() => {
    const state = (window as unknown as { __bd2game: { scene: { scenes: Record<string, any>[] } } })
      .__bd2game.scene.scenes[0]
    const seen: string[] = []
    const patches: (() => void)[] = []
    const spy = (target: Record<string, any>, key: string, name: string) => {
      const original = target[key]
      target[key] = function (...args: unknown[]) {
        seen.push(name)
        return original.apply(this, args)
      }
      patches.push(() => {
        target[key] = original
      })
    }
    state.episode.rooms[state.hero.room].messages = [
      { x: state.hero.x, y: state.hero.y, text: 'pause', active: true },
    ]
    spy(state, 'updateTeleportItems', 'updateTeleportItems')
    spy(state, 'tickItems', 'tickItems')
    spy(state.combat, 'updateEffects', 'effects')
    spy(state, 'openMessageOverlay', 'message')
    spy(state.ambient, 'update', 'ambient')
    spy(state, 'teleport', 'teleport')
    spy(state.combat, 'finish', 'finish')
    try {
      state.tick()
    } finally {
      for (const restore of patches) restore()
    }
    const outcome = {
      seen,
      open: state.openMessage,
      active: state.episode.rooms[state.hero.room].messages[0].active,
    }
    state.closeMessageOverlay()
    state.episode.rooms[state.hero.room].messages = []
    return outcome
  })
  expect(result.open).toBe('pause')
  expect(result.active).toBe(false)
  expect(result.seen).toContain('updateTeleportItems')
  expect(result.seen).toContain('tickItems')
  expect(result.seen).toContain('effects')
  expect(result.seen).toContain('message')
  expect(result.seen.indexOf('updateTeleportItems')).toBeLessThan(result.seen.indexOf('tickItems'))
  expect(result.seen.indexOf('effects')).toBeLessThan(result.seen.indexOf('message'))
  expect(result.seen).not.toContain('ambient')
  expect(result.seen).not.toContain('teleport')
  expect(result.seen).not.toContain('finish')
})

test('loading a save keeps runtime timers and restores saved max HP and hero fall state', async ({
  page,
}) => {
  await quietStart(page)
  const state = await page.evaluate(() => {
    const game = (window as unknown as { __bd2game: { scene: { scenes: Record<string, any>[] } } })
      .__bd2game.scene.scenes[0]
    const save = game.createSave()
    save.defhp = 175
    save.hp = 150
    save.heroX = 380
    save.heroY = 399
    const room = game.episode.rooms[965]
    room.messages = [{ x: 1, y: 1, text: 'read', active: false }]
    game.gameNow = 24680
    game.portalTime = 99999
    game.combat.immune = 42
    game.openMessage = 'keep'
    game.hero.slow = 50
    game.hero.ascent = 77
    game.hero.ladder = true
    game.hero.riding = { x: 1, y: 2, width: 128, height: 64 }
    game.hero.fallTicks = 55
    const ambientTime = 1234
    game.ambientTime = ambientTime
    const ambientLoads = { count: 0 }
    const loadEpisode = game.ambient.loadEpisode
    game.ambient.loadEpisode = function (...args: unknown[]) {
      ambientLoads.count++
      return loadEpisode.apply(this, args)
    }
    game.applySave(save)
    const result = {
      ambientTime: game.ambientTime,
      ambientLoads: ambientLoads.count,
      gameNow: game.gameNow,
      portalTime: game.portalTime,
      immune: game.combat.immune,
      messageActive: room.messages[0].active,
      openMessage: game.openMessage,
      maxHp: game.inv.maxHp,
      hp: game.inv.hp,
      slow: game.hero.slow,
      ascent: game.hero.ascent,
      ladder: game.hero.ladder,
      riding: game.hero.riding,
      fallTicks: game.hero.fallTicks,
      moveState: game.hero.state,
      x: game.hero.x,
      y: game.hero.y,
    }
    game.openMessage = null
    return result
  })
  expect(state).toMatchObject({
    ambientTime: 1234,
    ambientLoads: 0,
    gameNow: 24680,
    portalTime: 99999,
    immune: 42,
    messageActive: false,
    openMessage: 'keep',
    maxHp: 175,
    hp: 150,
    slow: 0,
    ascent: 0,
    ladder: false,
    fallTicks: 0,
    moveState: 'grounded',
    x: 380,
    y: 399,
  })
  expect(state.riding).toBeUndefined()
})

test('teleporting clears lift riding but keeps jump, ladder and slow state', async ({ page }) => {
  await quietStart(page)
  const state = await page.evaluate(() => {
    const game = (window as unknown as { __bd2game: { scene: { scenes: Record<string, any>[] } } })
      .__bd2game.scene.scenes[0]
    const hero = game.hero
    hero.room = 965
    hero.x = 400
    hero.y = 399
    hero.ascent = 123
    hero.ladder = true
    hero.slow = 7
    hero.riding = { x: 1, y: 2, width: 128, height: 64 }
    game.episode.portals = [
      { id: 1, room: 965, x: 350, y: 340, disabled: false, dest: 2, kind: 1 },
      { id: 2, room: 966, x: 100, y: 100, disabled: false, dest: 0, kind: 0 },
    ]
    game.gameNow = 1000
    game.portalTime = 0
    game.teleport()
    return {
      room: hero.room,
      x: hero.x,
      y: hero.y,
      ascent: hero.ascent,
      ladder: hero.ladder,
      slow: hero.slow,
      riding: hero.riding,
      portalTime: game.portalTime,
    }
  })
  expect(state).toMatchObject({
    room: 966,
    x: 132,
    y: 162,
    ascent: 123,
    ladder: true,
    slow: 7,
    portalTime: 6000,
  })
  expect(state.riding).toBeUndefined()
})


test('lethal damage waits for end-tick death and blocks teleport on the lethal tick', async ({
  page,
}) => {
  await quietStart(page)
  const state = await page.evaluate(() => {
    const game = (window as unknown as { __bd2game: { scene: { scenes: Record<string, any>[] } } })
      .__bd2game.scene.scenes[0]
    const hero = game.hero
    hero.x = 395
    hero.y = 399
    game.inv.hp = 100
    game.inv.lives = 2
    game.inv.maxHp = 100
    game.episode.portals = [
      { id: 1, room: 965, x: 350, y: 340, disabled: false, dest: 2, kind: 1 },
      { id: 2, room: 966, x: 100, y: 100, disabled: false, dest: 0, kind: 0 },
    ]
    game.roomMessages = []
    const room = game.episode.rooms[965]
    room.messages = [{ x: hero.x, y: hero.y, text: 'pause', active: true }]
    game.combat.immune = 0
    game.combat.hurt(500, '')
    game.tick()
    const hit = {
      hp: game.inv.hp,
      lives: game.inv.lives,
      room: hero.room,
      openMessage: game.openMessage,
      messageActive: room.messages[0].active,
    }
    game.closeMessageOverlay()
    room.messages = []
    game.tick()
    const revived = { hp: game.inv.hp, lives: game.inv.lives, room: hero.room }
    game.tick()
    return { hit, revived, after: { room: hero.room, x: hero.x, y: hero.y } }
  })
  expect(state.hit).toMatchObject({
    hp: -400,
    lives: 2,
    room: 965,
    openMessage: 'pause',
    messageActive: false,
  })
  expect(state.revived).toMatchObject({ hp: 100, lives: 1, room: 965 })
  expect(state.after).toMatchObject({ room: 966, x: 132, y: 162 })
})

test('lethal damage with no lives left never opens a shop portal', async ({ page }) => {
  await quietStart(page)
  const state = await page.evaluate(() => {
    const game = (window as unknown as { __bd2game: { scene: { scenes: Record<string, any>[] } } })
      .__bd2game.scene.scenes[0]
    const hero = game.hero
    hero.x = 395
    hero.y = 399
    game.inv.hp = 100
    game.inv.lives = 0
    game.inv.maxHp = 100
    game.episode.portals = [
      { id: 1, room: 965, x: 350, y: 340, disabled: false, dest: 0, kind: 2 },
    ]
    game.combat.immune = 0
    game.combat.hurt(500, '')
    game.tick()
    return { hp: game.inv.hp, lives: game.inv.lives, over: game.over, screen: game.screen, shop: !!game.shop?.active }
  })
  expect(state).toMatchObject({ hp: -400, lives: 0, over: true, screen: 'gameover', shop: false })
})

test('same-room teleports re-run room entry effects without clearing combat', async ({ page }) => {
  await quietStart(page)
  const state = await page.evaluate(() => {
    const game = (window as unknown as { __bd2game: { scene: { scenes: Record<string, any>[] } } })
      .__bd2game.scene.scenes[0]
    const hero = game.hero
    hero.room = 965
    hero.x = 395
    hero.y = 399
    game.episode.portals = [
      { id: 1, room: 965, x: 350, y: 340, disabled: false, dest: 2, kind: 1 },
      { id: 2, room: 965, x: 200, y: 300, disabled: false, dest: 0, kind: 0 },
    ]
    game.gameNow = 1000
    game.portalTime = 0
    const calls: string[] = []
    const spy = (target: Record<string, any>, key: string, name: string) => {
      const original = target[key]
      target[key] = function (...args: unknown[]) {
        calls.push(name)
        return original.apply(this, args)
      }
      return () => {
        target[key] = original
      }
    }
    const restore = [
      spy(game.lighting, 'setRoom', 'lighting'),
      spy(game.ambient, 'enterScreen', 'ambient'),
      spy(game.combat.effects, 'setRoom', 'effects'),
    ]
    const beforeUnits = game.combat.units.length
    try {
      game.tick()
    } finally {
      for (const fn of restore) fn()
    }
    return { calls, room: hero.room, x: hero.x, y: hero.y, beforeUnits, afterUnits: game.combat.units.length }
  })
  expect(state.calls).toEqual(expect.arrayContaining(['lighting', 'ambient', 'effects']))
  expect(state).toMatchObject({ room: 965, x: 232, y: 362, beforeUnits: 0, afterUnits: 0 })
})
