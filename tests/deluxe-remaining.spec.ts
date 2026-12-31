import { expect, test, waitForInput, type Page } from './fixtures'
import { Combat, chooseTarget } from '../web/combat'
import { Effects } from '../web/effects'
import {
  countCollectibleItems,
  countsTowardCollected,
  countsTowardItemTotal,
} from '../web/items'
import { Monster, type MonsterBody } from '../web/monsters'
import { Hero } from '../web/movement'
import { Inventory } from '../web/shop'
import { collisionSize, type Enemy, type Episode, type Item, type Room, type World } from '../web/world'

const url = process.env.GAME_URL || 'http://127.0.0.1:8082/'
let world: World
let base: Episode

test.beforeAll(async ({ request }) => {
  world = await (await request.get(url + 'game/world.json')).json()
  base = await (await request.get(url + 'game/episode0.json')).json()
})

type InternalMonster = {
  state: string
  use: boolean
  nextAction: number
  ghostInit: boolean
  ghostLooked: boolean
  nextReverse: number
  flight?: { x: number; y: number; fromX: number; fromY: number; speed: number }
  attack: string
  current: number
  attackRange: number
  perched: boolean
  alerted: boolean
  dir: number
  tritonPreparing: boolean
  pad: number
  destination: number
  slots: { ready: number; weapon: string; level: number }[]
}

const internals = (unit: Monster) => unit as unknown as InternalMonster

function makeMonster(
  type: string,
  options: {
    x?: number
    y?: number
    dir?: number
    hp?: number
    hostile?: boolean
    expires?: number
    width?: number
    height?: number
    wall?: (x: number, y: number) => boolean
    cell?: (x: number, y: number) => string
  } = {},
) {
  const clip = world.clips[type]
  const data: Enemy = {
    type_name: type,
    x: options.x ?? 180,
    y: options.y ?? 399,
    dir: options.dir ?? 1,
    hp: options.hp ?? 500,
    boss: false,
  }
  const size = collisionSize(clip)
  const body: MonsterBody = {
    x: data.x,
    y: data.y,
    width: options.width ?? size.width,
    height: options.height ?? size.height,
    setFrame() {},
    setPosition(x, y) {
      this.x = x
      this.y = y
      return this
    },
  }
  const calls: string[] = []
  const sounds: string[] = []
  const shots = {
    now: 0,
    fire(
      _owner: unknown,
      slot: { ready: number; level?: number },
      weapon: string,
    ) {
      calls.push(weapon)
      const arsenal = world.arsenal[weapon]
      const level = arsenal?.levels[Math.max(0, (slot.level ?? 1) - 1)] ?? arsenal?.levels[0]
      slot.ready = shots.now + (level?.reloadMs ?? 0)
      return true
    },
  }
  const unit = new Monster(
    data,
    body,
    world,
    shots as never,
    options.wall ?? (() => false),
    options.hostile ?? true,
    options.expires ?? Infinity,
    options.cell ?? (() => '.'),
    (name) => sounds.push(name),
  )
  const tick = (
    target: { x: number; y: number; width: number; height: number } | null = {
      x: 400,
      y: 399,
      width: 64,
      height: 64,
    },
    alarm = false,
    pin = false,
  ) => {
    shots.now += 16
    unit.tick(target, alarm, pin)
  }
  return { unit, data, body, shots, calls, sounds, tick }
}

function fakeScene() {
  const sounds: string[] = []
  const sprite = (x: number, y: number, key: string) => {
    const item = {
      x,
      y,
      key,
      width: world.clips[key]?.width ?? 32,
      height: world.clips[key]?.height ?? 32,
      frame: 0,
      visible: true,
      destroyed: false,
      setDepth() {
        return item
      },
      setOrigin() {
        return item
      },
      setPosition(nx: number, ny: number) {
        item.x = nx
        item.y = ny
        return item
      },
      setFrame(frame: number) {
        item.frame = frame
        return item
      },
      setVisible(visible: boolean) {
        item.visible = visible
        return item
      },
      setCrop() {
        return item
      },
      play() {
        return item
      },
      stop() {
        return item
      },
      destroy() {
        item.destroyed = true
      },
    }
    return item
  }
  const group = { add() {}, removeAll() {} }
  return {
    sounds,
    group,
    scene: {
      add: { sprite, image: sprite },
      sound: { play: (name: string) => sounds.push(name) },
    },
  }
}

function makeEpisode(enemies: Enemy[], player: [number, number] = [395, 399]) {
  const episode: Episode = structuredClone(base)
  episode.start = 965
  episode.player = player
  episode.portals = []
  episode.keys = 0
  const floor = Array.from({ length: 35 }, (_, row) =>
    (row < 25 ? '.' : '#').repeat(50),
  )
  const makeRoom = (list: Enemy[]) => ({
    ...episode.rooms[965],
    grid: floor,
    items: [],
    hiddenItems: [],
    enemies: list,
    hazards: {},
    messages: [],
    layers: [],
    clear: 0,
  })
  episode.rooms = {
    964: makeRoom([]),
    965: makeRoom(enemies),
    966: makeRoom([]),
    885: makeRoom([]),
  }
  return episode
}

function enemy(type_name: string, x: number, y: number, hp: number): Enemy {
  return { type_name, x, y, dir: 1, hp, boss: false }
}

async function saveSlot(page: Page, slot = 1) {
  await page.keyboard.press('Escape')
  await expect(page.locator('#pad')).toHaveClass(/selecting/)
  await page.keyboard.press('s')
  await waitForInput(page)
  for (let i = 1; i < slot; i++) await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect
    .poll(() => page.evaluate((key) => localStorage.getItem(key), `bd2.save.${slot}`))
    .not.toBeNull()
}

test('key items stay active for pickup but are omitted from completion totals', () => {
  expect(countsTowardCollected('KeyMain')).toBe(true)
  expect(countsTowardCollected('Teleport')).toBe(false)
  expect(countsTowardCollected('ArrowJump')).toBe(false)
  expect(countsTowardItemTotal('KeyMain')).toBe(false)
  expect(countsTowardItemTotal('Teleport')).toBe(false)
  expect(countsTowardItemTotal('ArrowJump')).toBe(false)
  expect(countsTowardItemTotal('Bag')).toBe(true)
  const room = {
    items: [
      { name: 'KeyMain', x: 0, y: 0, score: 0 },
      { name: 'Teleport', x: 0, y: 0, score: 0 },
      { name: 'ArrowDig', x: 0, y: 0, score: 0 },
      { name: 'GoldCoin', x: 0, y: 0, score: 10 },
      { name: 'GemRed', x: 0, y: 0, score: 10 },
    ],
  } as unknown as Room
  expect(countCollectibleItems({ 0: room })).toBe(2)
})

test('attack range starts at a quarter width and clearing counts untargetable hostiles', () => {
  for (const type of ['Ghost', 'Fly', 'Archer', '-bb-_Triton']) {
    const { unit } = makeMonster(type)
    expect(internals(unit).attackRange, type).toBe(
      Math.trunc(collisionSize(world.clips[type]).width / 4),
    )
  }
  const combat = Object.create(Combat.prototype) as Combat
  const ghost = makeMonster('Ghost', { hp: 100 }).unit
  const fly = makeMonster('Fly', { hp: 30 }).unit
  const archer = makeMonster('Archer', { hp: 100 }).unit
  expect([ghost.targetable, fly.targetable, archer.targetable]).toEqual([false, false, false])
  combat.units = [ghost, fly, archer]
  expect(combat.cleared).toBe(false)
  ghost.data.hp = 0
  fly.data.hp = 0
  expect(combat.cleared).toBe(false)
  archer.data.hp = 0
  expect(combat.cleared).toBe(true)

  const friendly = makeMonster('Frog', { hostile: false, hp: 60 }).unit
  combat.units = [friendly]
  expect(combat.cleared).toBe(true)
  const hostile = makeMonster('Frog', { hostile: true, hp: 60 }).unit
  combat.units = [friendly, hostile]
  expect(combat.cleared).toBe(false)
})

test('target selection keeps the player as a candidate and prefers visible targets', () => {
  const player = { x: 220, y: 100, width: 64, height: 64 }
  const hostile = makeMonster('Frog', { x: 180, y: 100, hostile: true }).unit
  const friend = makeMonster('Frog', { x: 300, y: 100, hostile: false }).unit
  expect(chooseTarget(hostile, [hostile, friend], player)).toBe(player)
  expect(chooseTarget(friend, [friend, hostile], player)).toBe(hostile.body)
  const ghost = makeMonster('Ghost', { x: 300, y: 100, hostile: true, hp: 100 }).unit
  expect(chooseTarget(friend, [friend, ghost], player)).toBeNull()

  const hiddenPlayer = { x: 250, y: 100, width: 64, height: 64 }
  const visibleFriend = makeMonster('Frog', { x: 400, y: 150, hostile: false }).unit
  const looking = makeMonster('Frog', {
    x: 180,
    y: 100,
    hostile: true,
    wall: (x, y) => x >= 200 && x < 216 && y >= 65 && y < 71,
  }).unit
  expect(chooseTarget(looking, [looking, visibleFriend], hiddenPlayer)).toBe(visibleFriend.body)

  const chopper = makeMonster('Helicopter', {
    x: 180,
    y: 100,
    wall: (x, y) => x >= 190 && x < 200 && y >= 60 && y < 120,
  }).unit
  expect(chopper.sees({ x: 210, y: 130, width: 64, height: 64 })).toBe(true)
})

test('Ghost scans with its eye ray, turns after looking and ignores seeking when silenced', () => {
  const target = { x: 400, y: 350, width: 64, height: 64 }

  const clear = makeMonster('Ghost', { x: 180, y: 100, hp: 100 })
  clear.tick(target)
  expect(internals(clear.unit).use).toBe(false)
  internals(clear.unit).nextAction = Number.MAX_SAFE_INTEGER
  internals(clear.unit).use = true
  clear.tick(target)
  expect(internals(clear.unit).state).toBe('eye_rise')
  let sawLook = false
  let sawRise = false
  for (let step = 0; step < 600; step++) {
    clear.tick(target)
    if (internals(clear.unit).state === 'eye_look') sawLook = true
    if (internals(clear.unit).state === 'rise') {
      sawRise = true
      break
    }
  }
  expect(sawLook).toBe(true)
  expect(sawRise).toBe(true)

  const blocked = makeMonster('Ghost', {
    x: 180,
    y: 100,
    hp: 100,
    wall: (x) => x >= 300 && x < 316,
  })
  blocked.tick(target)
  internals(blocked.unit).nextAction = Number.MAX_SAFE_INTEGER
  internals(blocked.unit).use = true
  blocked.tick(target)
  let lookDir = 0
  let sawTurn = false
  let sawDown = false
  let leftEmpty = false
  for (let step = 0; step < 1200; step++) {
    blocked.tick(target)
    const state = internals(blocked.unit)
    if (state.state === 'eye_look' && !lookDir) lookDir = state.dir
    if (state.state === 'eye_turn' && !sawTurn) {
      sawTurn = true
      expect(state.dir).toBe(-lookDir)
      expect(state.nextReverse).toBe(blocked.shots.now + 500)
    }
    if (state.state === 'eye_down') sawDown = true
    if (state.state === 'empty' && sawLook) {
      leftEmpty = true
      break
    }
    if (state.state === 'eye_look') sawLook = true
    if (state.state === 'rise') break
  }
  expect(sawTurn).toBe(true)
  expect(sawDown).toBe(true)
  expect(leftEmpty).toBe(true)
  expect(internals(blocked.unit).use).toBe(false)

  const silenced = makeMonster('Ghost', { x: 180, y: 100, hp: 100 })
  silenced.tick(target)
  internals(silenced.unit).nextAction = Number.MAX_SAFE_INTEGER
  internals(silenced.unit).use = true
  silenced.tick(target)
  let silencedLeftEmpty = false
  for (let step = 0; step < 1200; step++) {
    silenced.tick(target, false, true)
    if (internals(silenced.unit).state === 'rise') break
    if (internals(silenced.unit).state === 'empty' && step > 10) {
      silencedLeftEmpty = true
      break
    }
  }
  expect(silencedLeftEmpty).toBe(true)
})

test('Triton raises its storm after damage, then jumps arc-height 80 on the club reload', () => {
  const triton = makeMonster('-bb-_Triton', {
    x: 640,
    y: 399,
    hp: 1000,
    wall: (_x, y) => Math.floor(y / 16) >= 25,
  })
  internals(triton.unit).nextAction = Number.MAX_SAFE_INTEGER
  internals(triton.unit).current = 0
  internals(triton.unit).attackRange = 60
  const target = { x: 160, y: 350, width: 64, height: 64 }
  for (let i = 0; i < 10; i++) triton.tick(target)
  expect(triton.calls).toEqual([])
  expect(internals(triton.unit).current).toBe(0)

  triton.unit.damage(10)
  let storm = false
  for (let i = 0; i < 200; i++) {
    triton.tick(target)
    if (triton.calls.includes('bt_storm99')) {
      storm = true
      break
    }
  }
  expect(storm).toBe(true)
  expect(triton.calls.filter((name) => name === 'bt_storm99')).toHaveLength(1)

  triton.tick(target)
  expect(internals(triton.unit).current).toBe(0)
  expect(internals(triton.unit).attackRange).toBe(80)
  expect(internals(triton.unit).tritonPreparing).toBe(true)

  triton.tick(target)
  expect(internals(triton.unit).tritonPreparing).toBe(false)
  expect(internals(triton.unit).destination).toBe(0)
  expect(internals(triton.unit).dir).toBe(-1)

  let minY = triton.body.y
  let finished = false
  for (let i = 0; i < 300; i++) {
    triton.tick(target)
    minY = Math.min(minY, triton.body.y)
    if (triton.body.x <= 160) {
      finished = true
      break
    }
  }
  expect(finished).toBe(true)
  expect(minY).toBe(120)
  expect([triton.body.x, triton.body.y]).toEqual([160, 399])
  expect(triton.calls).toContain('bt_club')
})

test('friendly helicopters target around enemies and summons survive until expiry', () => {
  const target = { x: 400, y: 300, width: 64, height: 64 }
  const friendly = makeMonster('Helicopter', { x: 180, y: 300, hostile: false, expires: 5000 })
  internals(friendly.unit).nextAction = Number.MAX_SAFE_INTEGER
  internals(friendly.unit).use = false
  friendly.tick(target)
  const friendlyFlight = internals(friendly.unit).flight!
  expect(friendlyFlight.x).toBeGreaterThanOrEqual(375)
  expect(friendlyFlight.x).toBeLessThanOrEqual(424)
  expect(friendlyFlight.y).toBeGreaterThanOrEqual(25)
  expect(friendlyFlight.y).toBeLessThanOrEqual(518)
  expect(friendlyFlight.speed).toBe(3)

  const hostile = makeMonster('Helicopter', {
    x: 180,
    y: 300,
    cell: (x, y) => (x === 98 && y === 50 ? '.' : '~'),
  })
  internals(hostile.unit).nextAction = Number.MAX_SAFE_INTEGER
  internals(hostile.unit).use = true
  hostile.tick(target)
  expect(internals(hostile.unit).flight).toMatchObject({ x: 98, y: 50 })

  const { scene, group } = fakeScene()
  const episode = makeEpisode([])
  const combat = new Combat(scene as never, new Hero(episode), new Inventory(1, world.goods), world, episode)
  combat.enter(episode.rooms[965].enemies, group as never)
  combat.tick(false)
  const owner = { body: { x: 180, y: 399, width: 96, height: 64 }, type: 'Dwarf1', dir: 1, hostile: false }
  expect(combat.shots.fire(owner, { ready: 0 }, 'bt_summon_chopper')).toBe(true)
  expect(combat.units).toHaveLength(1)
  const summon = combat.units[0]
  expect([summon.type, summon.hostile]).toEqual(['Helicopter', false])
  expect(summon.expires).toBeLessThan(Infinity)
  for (let i = 0; i < 20; i++) combat.tick(false)
  expect(combat.units.includes(summon)).toBe(true)
  expect(summon.data.hp).toBeGreaterThan(0)
  let ticks = 0
  while (combat.units.includes(summon) && ticks++ < 3000) combat.tick(false)
  expect(combat.units.includes(summon)).toBe(false)

  const frog = enemy('Frog', 500, 399, 60)
  const episode2 = makeEpisode([frog], [180, 399])
  const scene2 = fakeScene()
  const combat2 = new Combat(
    scene2.scene as never,
    new Hero(episode2),
    new Inventory(1, world.goods),
    world,
    episode2,
  )
  combat2.enter(episode2.rooms[965].enemies, scene2.group as never)
  combat2.tick(false)
  expect(combat2.shots.fire(owner, { ready: 0 }, 'bt_summon_chopper')).toBe(true)
  const chopper = combat2.units.find((unit) => unit.type === 'Helicopter')!
  const frogBody = combat2.units.find((unit) => unit.type === 'Frog')!.body
  combat2.tick(false)
  const flight = internals(chopper).flight!
  expect(flight.x).toBeGreaterThanOrEqual(frogBody.x - 25)
  expect(flight.x).toBeLessThanOrEqual(frogBody.x + 24)
  expect(flight.y).toBeGreaterThanOrEqual(25)
  expect(flight.y).toBeLessThanOrEqual(518)
})

test('non-lethal Bat and Bee hits alert same-team same-type siblings unless silenced', () => {
  const scenario = (type: 'Bat' | 'Bee', pin: boolean) => {
    const hp = type === 'Bat' ? 30 : 45
    const enemies = [
      enemy(type, 100, 40, hp),
      enemy(type, 180, 40, hp),
      enemy(type, 260, 40, hp),
      enemy('Frog', 500, 399, 60),
    ]
    const episode = makeEpisode(enemies, [780, 399])
    const { scene, group } = fakeScene()
    const inv = new Inventory(1, world.goods)
    if (pin) inv.belt.slots[1] = { name: 'ItemPin', remaining: 10000, item: true, ready: 0 }
    const hero = new Hero(episode)
    const combat = new Combat(scene as never, hero, inv, world, episode)
    combat.enter(episode.rooms[965].enemies, group as never)
    combat.tick(false)
    const family = combat.units.filter((unit) => unit.type === type)
    const frog = combat.units.find((unit) => unit.type === 'Frog')!
    for (const unit of [...family, frog]) {
      const state = internals(unit)
      state.flight = undefined
      state.use = false
      state.nextAction = Number.MAX_SAFE_INTEGER
      state.perched = false
    }
    for (const sibling of family.slice(1))
      (internals(sibling) as unknown as { mode: number }).mode = 0
    family[0].damage(1)
    combat.tick(false)
    return { family, frog, hero }
  }

  for (const type of ['Bat', 'Bee'] as const) {
    const awake = scenario(type, false)
    const alarmSpeed = type === 'Bat' ? 4 : 5
    expect(internals(awake.family[0]).alerted, `${type} source`).toBe(false)
    for (const sibling of awake.family.slice(1)) {
      const state = internals(sibling) as unknown as {
        alerted: boolean
        mode: number
        flight?: { speed: number; x: number; y: number }
      }
      expect(state.alerted, `${type} sibling`).toBe(false)
      expect(state.mode, `${type} sibling mode`).toBe(1)
      const flight = state.flight
      expect(flight, `${type} sibling`).toBeDefined()
      expect(flight!.speed, `${type} alarm speed`).toBeGreaterThanOrEqual(alarmSpeed)
      expect(flight!.x, `${type} patrol x`).toBeGreaterThanOrEqual(64)
      expect(flight!.x, `${type} patrol x`).toBeLessThanOrEqual(751)
    }
    expect(internals(awake.frog).flight).toBeUndefined()

    const silenced = scenario(type, true)
    for (const unit of silenced.family) {
      const state = internals(unit)
      expect(state.alerted, `${type} pin`).toBe(false)
      expect(state.flight?.speed ?? 0, `${type} pin speed`).toBeLessThanOrEqual(2)
    }
  }
})

test('explosion sprites stay hidden on frame zero and follow the 24-tick frame curve', () => {
  const images: {
    x: number
    y: number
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
      image(x: number, y: number) {
        const image = {
          x,
          y,
          frame: 0,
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
  const effects = new Effects(scene as never, { add() {} } as never)
  effects.explode(100, 100, 64)
  const sprite = images[0]
  expect(sprite.visible).toBe(false)
  for (let tick = 1; tick <= 5; tick++) {
    effects.tick()
    expect(sprite.visible).toBe(false)
    expect(sprite.frame).toBe(0)
  }
  effects.tick()
  expect(sprite.visible).toBe(true)
  expect(sprite.frame).toBe(1)
  for (let tick = 7; tick <= 23; tick++) effects.tick()
  expect(sprite.visible).toBe(true)
  expect(sprite.frame).toBe(5)
  effects.tick()
  expect(sprite.destroyed).toBe(true)
})

test('item sparkle sprites advance through the six star frames and expire', () => {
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
    textures: { exists: () => false },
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
  const effects = new Effects(scene as never, { add() {} } as never)
  effects.sparkle(150, 210)
  const sparkle = images[0]
  expect(sparkle).toMatchObject({ x: 150, y: 210, key: 'stars', visible: false })
  effects.tick()
  expect(sparkle.visible).toBe(false)
  effects.tick()
  expect(sparkle.visible).toBe(true)
  expect(sparkle.frame).toBe(0)
  for (let tick = 3; tick <= 35; tick++) effects.tick()
  expect(sparkle.visible).toBe(true)
  expect(sparkle.frame).toBe(5)
  effects.tick()
  expect(sparkle.destroyed).toBe(true)
})

test('item sparkle fallback reuses an existing sparkle texture and never draws a missing texture', () => {
  const frames = Object.fromEntries([0, 1, 2, 3, 4, 5].map((i) => [String(i), {}]))
  let created = 0
  const images: { key: string }[] = []
  const scene = {
    textures: {
      exists: (key: string) => key === 'sparkle',
      get: (key: string) => (key === 'sparkle' ? { frames } : undefined),
      createCanvas: () => {
        created++
        return null
      },
    },
    add: {
      image(_x: number, _y: number, key: string) {
        const image = {
          key,
          setOrigin() {
            return image
          },
          setVisible() {
            return image
          },
          setFrame() {
            return image
          },
          destroy() {},
        }
        images.push(image)
        return image
      },
    },
  }
  const effects = new Effects(scene as never, { add() {} } as never)
  expect(effects).toMatchObject({ starKey: 'sparkle', sparkles: [] })
  effects.sparkle(150, 210)
  expect(images).toHaveLength(1)
  expect(images[0].key).toBe('sparkle')
  expect(created).toBe(0)
})

test('item sparkle fallback replaces a single-frame stars image', () => {
  const frames = Object.fromEntries([0, 1, 2, 3, 4, 5].map((i) => [String(i), {}]))
  let createdKey = ''
  const textures: Record<string, { frames: Record<string, unknown> }> = {
    stars: { frames: { __BASE: {} } },
  }
  const images: { key: string }[] = []
  const scene = {
    textures: {
      exists: (key: string) => key in textures,
      get: (key: string) => textures[key],
      createCanvas: (key: string) => {
        createdKey = key
        textures[key] = {
          frames,
          context: { fillStyle: '', fillRect() {} },
          add() {},
          refresh() {},
        }
        return textures[key]
      },
    },
    add: {
      image(_x: number, _y: number, key: string) {
        const image = {
          key,
          setOrigin() {
            return image
          },
          setVisible() {
            return image
          },
          setFrame() {
            return image
          },
          destroy() {},
        }
        images.push(image)
        return image
      },
    },
  }
  const effects = new Effects(scene as never, { add() {} } as never)
  expect(createdKey).toBe('sparkle')
  expect(effects).toMatchObject({ starKey: 'sparkle' })
  effects.sparkle(150, 210)
  expect(images).toHaveLength(1)
  expect(images[0].key).toBe('sparkle')
})

test('item sparkles skip rendering when no star texture is available', () => {
  const images: unknown[] = []
  const scene = {
    textures: {
      exists: () => false,
      get: () => undefined,
      createCanvas: () => null,
    },
    add: {
      image() {
        images.push({})
        return {}
      },
    },
  }
  const effects = new Effects(scene as never, { add() {} } as never)
  expect(effects).toMatchObject({ starKey: '' })
  effects.sparkle(150, 210)
  expect(images).toHaveLength(0)
  expect(() => effects.tick()).not.toThrow()
})

test('pickups and broken blocks show score popups and shine items emit sparkles', async ({ page }) => {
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
            window.__bd2game = game
            return game
          }
          CapturedGame.prototype = Original.prototype
          Object.setPrototypeOf(CapturedGame, Original)
          CapturedGame.__bd2Captured = true
          value.Game = CapturedGame
        }
      },
    })
  })
  await page.route('**/game/episode0.json', async (route) => {
    const response = await route.fetch()
    const episode: Episode = await response.json()
    const room = episode.rooms[965]
    room.mode = 1
    room.ambient = [255, 255, 255]
    room.lights = []
    room.layers = [['tile29', 128, 128, false, 'break', 32, 32, 1]]
    room.enemies = []
    room.hazards = {}
    room.messages = []
    room.items = [
      { name: 'SilverCoin', x: 395, y: 100, score: 10 },
      { name: 'SilverCoin', x: 400, y: 200, score: 10 },
    ]
    episode.start = 965
    episode.player = [395, 397]
    await route.fulfill({ response, json: episode })
  })
  await page.goto(url + '?episode=1&hero=1')
  await expect(page.locator('canvas')).toHaveAttribute('data-room', '965')
  const scene = () => page.evaluate(() => window.__bd2game.scene.scenes[0])
  await expect
    .poll(() =>
      page.evaluate(() => {
        const game = window.__bd2game
        const state = game.scene.scenes[0]
        state.frameCounter = 127
        return state.combat.effects.sparkles.length
      }),
    )
    .toBeGreaterThan(0)
  const sparkleStar = await page.evaluate(() => {
    const state = window.__bd2game.scene.scenes[0]
    const effects = state.combat.effects
    const world = state.cache.json.get('world')
    return {
      key: effects.starKey,
      expected: world.assets['stars.png'] ? 'stars' : 'sparkle',
      textures: state.textures.exists(effects.starKey),
    }
  })
  expect(sparkleStar.key).toBe(sparkleStar.expected)
  expect(sparkleStar.textures).toBe(true)

  await expect
    .poll(() =>
      page.evaluate(() => {
        const state = window.__bd2game.scene.scenes[0]
        return state.combat.effects.sparkles.some((sparkle) => sparkle.sprite.visible)
      }),
    )
    .toBe(true)

  await page.evaluate(() => {
    const state = window.__bd2game.scene.scenes[0]
    const item = state.episode.rooms[965].items[0]
    item.x = 395
    item.y = 390
    state.inv.belt.slots[1] = { name: 'Ring2', item: true, remaining: 9999, ready: 0 }
    state.inv.score = 0
    state.combat.popups.clear()
  })
  await expect
    .poll(() =>
      page.evaluate(() => {
        const state = window.__bd2game.scene.scenes[0]
        return state.inv.score + ':' + state.combat.popups.count
      }),
    )
    .toBe('12:2')
  const popups = await page.evaluate(() =>
    window.__bd2game.scene.scenes[0].combat.popups.slots
      .filter(Boolean)
      .map((popup) => popup.value),
  )
  expect(popups).toEqual([10, 2])

  const block = await page.evaluate(() => {
    const state = window.__bd2game.scene.scenes[0]
    state.inv.score = 0
    state.combat.popups.clear()
    const hit = state.combat.shots.blockHit({ x: 140, y: 140, width: 8, height: 8 })
    return {
      hit,
      score: state.inv.score,
      popups: state.combat.popups.slots.filter(Boolean).map((popup) => [popup.value, popup.x, popup.y]),
    }
  })
  expect(block).toEqual({ hit: true, score: 50, popups: [[50, 128, 128]] })
})

test('all KeyMain items stay active and the gate opens once the required count is collected', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.route('**/game/episode0.json', async (route) => {
    const response = await route.fetch()
    const episode: Episode = await response.json()
    for (const room of Object.values(episode.rooms)) {
      room.items = room.items.filter((item) => item.name !== 'KeyMain')
    }
    const room = episode.rooms[965]
    room.grid = Array.from({ length: 35 }, (_, row) =>
      (row >= 25 ? '#' : '.').repeat(50),
    )
    room.enemies = []
    room.hazards = {}
    room.messages = []
    room.layers = []
    room.items = [
      { name: 'KeyMain', x: 330, y: 390, score: 0 },
      { name: 'KeyMain', x: 650, y: 390, score: 0 },
    ]
    episode.keys = 1
    episode.start = 965
    episode.player = [395, 397]
    const gate = episode.portals.find((portal) => portal.room === 965 && portal.kind === 3)!
    gate.x = 360
    gate.y = 340
    gate.dest = 470
    episode.portals = [gate, episode.portals.find((portal) => portal.id === 470)!]
    await route.fulfill({ response, json: episode })
  })
  await page.goto(url + '?episode=1&hero=1')
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-room', '965')
  await page.keyboard.down('ArrowDown')
  await page.waitForTimeout(250)
  await page.keyboard.up('ArrowDown')
  await expect(canvas).toHaveAttribute('data-room', '965')
  await page.keyboard.down('ArrowLeft')
  await page.waitForTimeout(350)
  await page.keyboard.up('ArrowLeft')
  await saveSlot(page, 1)
  const saved = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('bd2.save.1')!),
  )
  expect(saved).toMatchObject({ keys: 1, items: 1 })
  expect(saved.keysLeft).toEqual(['5_12_650_390'])
  // Enter as we cross the gate instead of guessing the travel time under load.
  await page.keyboard.down('ArrowDown')
  await page.keyboard.down('ArrowRight')
  await expect(canvas).toHaveAttribute('data-room', '971', { timeout: 12000 })
  await page.keyboard.up('ArrowRight')
  await page.keyboard.up('ArrowDown')
  expect(errors).toEqual([])
})

test('the map ignores Escape and Enter and closes with the configured map binding', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'bd2.settings',
      JSON.stringify({
        keys: {
          left: 'ArrowLeft',
          right: 'ArrowRight',
          up: 'ArrowUp',
          down: 'ArrowDown',
          jump: 'Space',
          fire: 'ControlLeft',
          next: 'KeyZ',
          map: 'Tab',
        },
      }),
    )
  })
  await page.goto(url + '?episode=1&hero=1')
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-room', '965')
  await page.keyboard.press('Tab')
  await expect(canvas).toHaveAttribute('data-screen', 'map')
  await page.keyboard.press('Escape')
  await expect(canvas).toHaveAttribute('data-screen', 'map')
  await page.keyboard.press('Enter')
  await expect(canvas).toHaveAttribute('data-screen', 'map')
  await page.keyboard.press('Tab')
  await expect(canvas).not.toHaveAttribute('data-screen')

  await page.addInitScript(() => {
    localStorage.setItem(
      'bd2.settings',
      JSON.stringify({
        keys: {
          left: 'ArrowLeft',
          right: 'ArrowRight',
          up: 'ArrowUp',
          down: 'ArrowDown',
          jump: 'Space',
          fire: 'ControlLeft',
          next: 'KeyZ',
          map: 'KeyM',
        },
      }),
    )
  })
  await page.goto(url + '?episode=1&hero=1')
  await expect(canvas).toHaveAttribute('data-room', '965')
  await page.keyboard.press('m')
  await expect(canvas).toHaveAttribute('data-screen', 'map')
  await page.keyboard.press('Tab')
  await expect(canvas).toHaveAttribute('data-screen', 'map')
  await page.keyboard.press('m')
  await expect(canvas).not.toHaveAttribute('data-screen')
})

test('portal cooldown advances on gameplay ticks while paused', async ({ page }) => {
  test.setTimeout(30000)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.route('**/game/episode0.json', async (route) => {
    const response = await route.fetch()
    const episode: Episode = await response.json()
    const grid = Array.from({ length: 35 }, (_, row) =>
      (row >= 25 ? '#' : '.').repeat(50),
    )
    for (const id of [965, 966]) {
      const room = episode.rooms[id]
      room.grid = grid
      room.enemies = []
      room.items = []
      room.hiddenItems = []
      room.hazards = {}
      room.messages = []
      room.layers = []
      room.clear = 0
    }
    episode.start = 965
    episode.player = [312, 399]
    episode.keys = 0
    episode.portals = [
      { id: 1, room: 965, x: 280, y: 340, disabled: false, dest: 2, kind: 1 },
      { id: 2, room: 966, x: 280, y: 340, disabled: false, dest: 1, kind: 1 },
    ]
    await route.fulfill({ response, json: episode })
  })
  await page.goto(url + '?episode=1&hero=1')
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-room', '966', { timeout: 12000 })
  await page.keyboard.press('Escape')
  await expect(canvas).toHaveAttribute('data-screen', 'exit')
  await page.waitForTimeout(6000)
  await page.keyboard.press('Escape')
  await expect(canvas).not.toHaveAttribute('data-screen')
  await page.waitForTimeout(400)
  await expect(canvas).toHaveAttribute('data-room', '966')
  await expect(canvas).toHaveAttribute('data-room', '965', { timeout: 10000 })
  expect(errors).toEqual([])
})

test('revealing a faith block removes every nearby ArrowJump hint', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.route('**/game/episode0.json', async (route) => {
    const response = await route.fetch()
    const episode: Episode = await response.json()
    const room = episode.rooms[965]
    room.grid = Array.from({ length: 35 }, (_, row) =>
      (row >= 25 ? '#' : '.').repeat(50),
    )
    room.enemies = []
    room.hazards = {}
    room.messages = []
    room.items = [
      { name: 'ArrowJump', x: 392, y: 496, score: 10 },
      { name: 'ArrowJump', x: 488, y: 500, score: 10 },
      { name: 'ArrowJump', x: 600, y: 500, score: 10 },
    ]
    room.layers = [['tile0', 360, 396, false, 'faith', 64, 64, 0, '', false]]
    episode.portals = []
    episode.start = 965
    episode.player = [395, 397]
    await route.fulfill({ response, json: episode })
  })
  await page.goto(url + '?episode=1&hero=1')
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-room', '965')
  await page.waitForTimeout(150)
  await saveSlot(page, 1)
  const saved = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('bd2.save.1')!),
  )
  expect(saved.taken).not.toContain('5_12_392_496')
  expect(saved.taken).not.toContain('5_12_488_500')
  expect(saved.taken).not.toContain('5_12_600_500')
  expect(saved.items).toBe(0)
  expect(errors).toEqual([])
})
