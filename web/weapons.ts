import type Phaser from 'phaser'
import type { DynamicLights } from './lighting'
import { rgbColor } from './lightgrid'
import type { World, Weapon } from './world'
import { playSound } from './sound'
import { positionalPan } from './pans'

export type Body = { x: number; y: number; width: number; height: number }
export type Shooter = { body: Body; hostile: boolean; type: string; dir: number }
export type Aim = Body & {
  hostile: boolean
  player?: boolean
  hittable?: boolean
  damage: (power: number, hit: string, source?: string) => void
}
export type Point = { x: number; y: number }
type Cooldown = { ready: number }
export interface ProjectileEffects {
  burst(x: number, y: number): void
  explode(x: number, y: number, size?: number, rise?: number): unknown
  trail(x: number, y: number, angle: number, speed: number, age: number, name: string, count: number, moveStart?: string, spread?: number): void
}
export const random = (n: number) => Math.floor(Math.random() * n)
const randomInt = () => Math.floor(Math.random() * 32768)
const rad = Math.PI / 180
const truncAngle = (angle: number) => ((Math.trunc(angle) % 360) + 360) % 360

function hitBox(c: Body) {
  const halfWidth = c.width >> 1
  const halfHeight = c.height >> 1
  const shrunkWidth = Math.trunc((halfWidth * 80) / 100)
  const shrunkHeight = Math.trunc((halfHeight * 80) / 100)
  const centerY = c.y - halfHeight
  return {
    left: c.x - shrunkWidth,
    right: c.x + shrunkWidth,
    top: centerY - shrunkHeight,
    bottom: centerY + shrunkHeight,
  }
}

function projectileCorners(p: Body) {
  const x = Math.trunc(p.x)
  const y = Math.trunc(p.y)
  const halfWidth = p.width >> 1
  const halfHeight = p.height >> 1
  return {
    left: x - halfWidth,
    right: x + halfWidth,
    top: y - halfHeight,
    bottom: y + halfHeight,
  }
}

function cornersInside(p: Body, c: Body) {
  const box = hitBox(c)
  const pbox = projectileCorners(p)
  return [
    [pbox.left, pbox.top],
    [pbox.right, pbox.top],
    [pbox.left, pbox.bottom],
    [pbox.right, pbox.bottom],
  ].some(([x, y]) => box.left <= x && x < box.right && box.top <= y && y < box.bottom)
}

function overlaps(p: Body, c: Body) {
  if (cornersInside(p, c)) return true
  const box = hitBox(c)
  const corners = projectileCorners(p)
  const verticalHit = (y: number) => corners.top <= y && y < corners.bottom
  return (
    (corners.left <= box.left &&
      box.left < corners.right &&
      (verticalHit(box.top) || verticalHit(box.bottom))) ||
    (corners.left <= box.right &&
      box.right < corners.right &&
      (verticalHit(box.top) || verticalHit(box.bottom)))
  )
}

// The original checks corners. Perpendicular, crossing rectangles may miss.
export function touches(p: Body, c: Body, hero = false) {
  return hero ? cornersInside(p, c) : overlaps(p, c)
}

class Bullet implements Body {
  age = 0
  last = -1
  gone = false
  hostile: boolean
  level = 1
  phase = 0
  group = 0
  facing = 0
  roll = 0
  origin: number
  rawY: number
  ttl: number
  speed: number
  move: string
  turn: number
  hit: string
  source: string
  power: number
  ignore: boolean
  invisible: boolean
  solid: boolean
  showHidden: boolean
  width: number
  height: number
  sprite?: Phaser.GameObjects.Sprite
  core?: Bullet
  constructor(
    public name: string,
    public owner: Shooter | null,
    public x: number,
    public y: number,
    public angle: number,
    public rule: Weapon,
    size: [number, number],
    public slot: Cooldown,
  ) {
    this.hostile = owner?.hostile ?? false
    this.angle = truncAngle(angle)
    this.width = size[0]
    this.height = size[1]
    this.ttl = Math.trunc(rule.range / rule.speed)
    this.speed = rule.speed / 2
    this.turn = rule.movement.params[0]
    this.move = rule.movement.name
    this.power = rule.strength
    this.hit = rule.hit.name
    this.source = owner?.type ?? ''
    this.ignore = rule.ignoreObstacles
    this.invisible = rule.invisible
    this.solid = rule.solid
    this.showHidden = rule.showHiddenItems
    this.origin = this.rawY = y
  }
  get halfWidth() {
    return this.width >> 1
  }
  get halfHeight() {
    return this.height >> 1
  }
  faceAlong(angle: number) {
    this.facing = angle < 90 || angle > 270 ? 1 : 0
  }
  advance() {
    const radians = this.angle * rad
    this.x = Math.fround(Math.cos(radians) * this.speed + this.x)
    this.y = Math.fround(Math.sin(radians) * this.speed + this.y)
  }
  seek(target: Point, step = 10) {
    const radians = this.angle * rad
    const side = Math.cos(radians) * (target.y - this.y) + Math.sin(radians) * -(target.x - this.x)
    let angle = side <= 0 ? this.angle - step : this.angle + step
    if (angle < 0) angle += 360
    this.angle = Math.trunc(angle) % 360
  }
  spiral() {
    this.angle += this.turn
    if (this.angle < 0) this.angle += 360
    if (this.angle >= 360) this.angle -= 360
    const radians = this.angle * rad
    this.x = Math.fround(Math.cos(radians) * this.speed + this.x)
    this.rawY = Math.fround(Math.sin(radians) * this.speed + this.rawY)
    this.y = Math.fround(this.origin - (this.origin - this.rawY) * 0.5)
  }
}

export class Projectiles {
  effects?: ProjectileEffects
  blockHit?: (body: Body) => boolean
  revealHidden?: (x: number, y: number, radius: number) => void
  lights?: DynamicLights
  shots: Bullet[] = []
  targets: Aim[] = []
  group!: Phaser.GameObjects.Container
  stormGroup = 0
  storm99Group = 0
  now = 0
  constructor(
    private scene: Phaser.Scene,
    private world: World,
    private wall: (x: number, y: number) => boolean,
    private spawn: (
      kind: string,
      x: number,
      y: number,
      hostile: boolean,
      life: number,
      fromSeed?: boolean,
    ) => void,
    private drain: (p: Point, limit: number) => void,
  ) {}

  private add(
    name: string,
    owner: Shooter | null,
    x: number,
    y: number,
    angle: number,
    slot: Cooldown,
    level = 1,
    hostile = owner?.hostile ?? false,
  ) {
    const def = this.world.arsenal[name]
    const b = new Bullet(name, owner, x, y, angle, def.levels[Math.max(0, level - 1)], def.size, slot)
    b.hostile = hostile
    b.level = level
    if (this.shots.length >= 100) {
      b.gone = true
      return b
    }
    this.shots.push(b)
    if (this.world.clips[name]) {
      b.sprite = this.scene.add.sprite(x, y, name).setVisible(!b.invisible)
      this.group.add(b.sprite)
    }
    return b
  }

  fire(owner: Shooter, slot: Cooldown, name: string, level = 1, angle = owner.dir < 0 ? 180 : 0) {
    if (slot.ready > this.now || !this.world.arsenal[name]) return false
    const def = this.world.arsenal[name].levels[Math.max(0, level - 1)]
    const [dx, dy] = this.world.defaults[owner.type.toLowerCase()].offset
    const x = owner.body.x + dx * owner.dir,
      y = owner.body.y + dy
    const [n, d] = def.start.params
    const launch = (a: number, sx = x, sy = y) => this.add(name, owner, sx, sy, a, slot, level)
    slot.ready = this.now + def.reloadMs
    switch (def.start.name) {
      case 'multi':
        for (let i = 0; i < n; i++) launch(angle - Math.trunc(((n - 1) * d) / 2) + i * d)
        break
      case 'rain': {
        const direction = (angle === 0 ? -d : d) + 90
        for (let i = 0; i < n; i++) {
          const drop = launch(direction, random(1200) - 200, -10)
          if (!drop.gone) drop.faceAlong(direction)
        }
        break
      }
      case 'ballistic': {
        const lift = n !== 0 ? n : random(10)
        const right = angle < 90 || angle > 269
        const b = launch(right ? 360 - lift : lift + 180)
        if (!b.gone) {
          b.roll = 2
          b.facing = angle > 89 && angle < 271 ? 0 : 1
        }
        break
      }
      case 'helicopter': {
        let direction = n + (d > 0 ? random(2 * d) : 0) - d
        if (direction === 0) direction = random(10)
        if (angle > 89 && angle < 270) direction = 180 - direction
        launch(direction)
        break
      }
      case 'summon':
        this.spawn(
          n === 6 ? 'Bat' : n === 16 ? 'Bee' : 'Helicopter',
          x,
          y,
          owner.hostile,
          (n === 6 ? 5000 : 25000) + random(10000),
        )
        break
      case 'golem':
      case 'roller': {
        const b = launch(angle)
        if (!b.gone) {
          b.faceAlong(angle)
          b.roll = def.start.name === 'golem' ? 3 : 0
          b.group = def.start.name === 'golem' ? 1 : 0
          this.snapToGround(b)
        }
        break
      }
      case 'hammer': {
        const b = launch(angle)
        if (!b.gone) b.faceAlong(angle)
        break
      }
      case 'gribarus': {
        const b = launch(n)
        if (!b.gone) {
          b.phase = 100
          b.group = 100
        }
        break
      }
      case 'stone_rain': {
        const direction = (angle === 0 ? -d : d) + 90
        for (let i = 1; i <= n; i++) {
          const b = launch(direction, Math.trunc((800 * i) / n), -random(100))
          if (b.gone) continue
          b.faceAlong(direction)
          b.phase = -1
          b.invisible = b.ignore = true
        }
        break
      }
      case 'ice': {
        const occupied = new Set<number>()
        for (const shot of this.shots) {
          if (shot.name === name) occupied.add(Math.trunc(shot.x * 0.025))
        }
        for (let column = 0; column < 19; column++) {
          if (occupied.has(column)) continue
          const chance = n * column
          if (random(100) >= Math.trunc((chance * 2) / 20)) continue
          const b = launch(90, column * 40 + 20, -50)
          if (b.gone) continue
          b.phase = b.ttl
          b.group = 1
          b.ignore = b.solid = true
          b.ttl = 1000000
        }
        break
      }
      case 'storm':
      case 'storm99': {
        const is99 = def.start.name === 'storm99'
        const previous = is99 ? this.storm99Group : this.stormGroup
        const cleared = this.shots.filter((old) => old.group === previous)
        for (const old of cleared) this.destroy(old)
        const group = previous + 1
        if (is99) this.storm99Group = group
        else this.stormGroup = group
        const core = launch(0)
        if (!core.gone) {
          core.group = group
          core.invisible = core.solid = core.ignore = true
        }
        for (let i = 0; i < 30; i++) {
          const child = is99
            ? this.add('bt_storm99', owner, x, y - 5 * i, 0, slot, level)
            : this.add('bt_storm' + (random(3) + 1), owner, x, y - 5 * i, 0, slot, level)
          if (child.gone) continue
          child.core = core
          child.group = group
          child.turn = 14 - (6 * i) / 30
          child.speed = 6 + (5 * i) / 30
          for (let j = random(300); j > 0; j--) child.spiral()
        }
        break
      }
      default: {
        const b = launch(angle)
        if (!b.gone) b.faceAlong(angle)
      }
    }
    if (this.world.samples[def.sound.toLowerCase()])
      playSound(this.scene, this.world, def.sound.toLowerCase(), { pan: positionalPan(x) })
    return true
  }

  releaseSpores(limit: number) {
    const spores = this.shots.filter(
      (b) => b.name === 'bt_gribarus' && b.group === 100 && !b.gone,
    )
    if (spores.length < limit) return false
    const mode = random(4)
    for (const b of spores) {
      b.phase = 101 + mode
      b.group = 101 + mode
      if (mode === 0) {
        b.move = 'ball'
        b.speed = 1 + random(3)
      } else if (mode === 2) b.move = 'seek'
      else {
        const x = Math.trunc(b.x),
          y = Math.trunc(b.y)
        b.hit = ''
        this.destroy(b, false)
        this.effects?.explode(x, y, 16)
        this.spawn(mode === 1 ? 'Bee' : 'Bat', x, y, true, 5000 + random(10000), true)
      }
    }
    return true
  }

  destroySeeds() {
    const removed = this.shots.filter(
      (b) => b.name === 'bt_gribarus' && b.group === 100 && !b.gone,
    )
    for (const b of removed) this.destroy(b)
  }

  private nearestTarget(b: Bullet) {
    let best: Aim | undefined
    let bestDistance = 1e6
    for (const target of this.targets) {
      if (target.hittable === false || target.hostile === b.hostile) continue
      const distance = Math.hypot(target.x - b.x, target.y - b.y)
      if (distance < bestDistance) {
        best = target
        bestDistance = distance
      }
    }
    return best
  }

  private aim(b: Bullet): Point | undefined {
    const target = this.nearestTarget(b)
    if (!target) return undefined
    return { x: target.x, y: target.y - Math.trunc(target.height / 2) }
  }

  private isGrounded(b: Bullet) {
    const halfWidth = b.halfWidth
    const first = Math.max(0, Math.trunc((b.x - halfWidth) * 0.0625))
    const last = Math.min(49, Math.trunc((b.x + halfWidth) * 0.0625))
    const row = Math.max(0, Math.min(34, Math.trunc((b.halfHeight + b.y + 1) * 0.0625)))
    for (let column = first; column <= last; column++) {
      if (this.wall(column * 16, row * 16)) return true
    }
    return false
  }

  private isWallAhead(b: Bullet) {
    const halfWidth = b.halfWidth
    const halfHeight = b.halfHeight
    let column: number
    if (b.facing === 0) column = Math.trunc((b.x - halfWidth) * 0.0625 - 1)
    else if (b.facing === 1) column = Math.trunc((halfWidth + b.x) * 0.0625 + 1)
    else return false
    column = Math.max(0, Math.min(49, column))
    const first = Math.max(0, Math.trunc((b.y - halfHeight) * 0.0625))
    const last = Math.min(34, Math.trunc((b.y + halfHeight) * 0.0625 - 1))
    for (let row = first; row <= last; row++) {
      if (this.wall(column * 16, row * 16)) return true
    }
    return false
  }

  private snapToGround(b: Bullet) {
    const halfWidth = b.halfWidth
    const halfHeight = b.halfHeight
    const first = Math.max(0, Math.trunc((b.x - halfWidth) * 0.0625))
    const last = Math.min(49, Math.trunc((b.x + halfWidth) * 0.0625))
    let bottom = Math.trunc(halfHeight + b.y)
    while (bottom >= 0) {
      const row = Math.trunc(bottom / 16)
      let blocked = false
      for (let column = first; column <= last; column++) {
        if (this.wall(column * 16, row * 16)) {
          blocked = true
          break
        }
      }
      if (!blocked) {
        b.y = bottom - halfHeight
        return
      }
      bottom--
    }
    b.y = -1
  }

  private ballistic(b: Bullet) {
    const left = b.angle >= 90 && b.angle < 270
    if (b.age === 0) {
      const kick = 5 + random(5)
      if (left) {
        b.angle += kick
        if (b.angle >= 360) b.angle -= 360
      } else {
        b.angle -= kick
        if (b.angle < 0) b.angle += 360
      }
    }
    if (left) {
      b.angle -= b.turn
      if (b.angle < 95) b.angle = 95
    } else {
      b.angle += b.turn
      if (b.angle >= 360) b.angle -= 360
      if (b.angle > 85 && b.angle < 180) b.angle = 85
    }
    b.advance()
  }

  private ball(b: Bullet) {
    if (this.isGrounded(b) && !this.isWallAhead(b)) {
      const angle = b.angle
      if (angle >= 0 && angle < 90) b.angle = Math.fround(360 - angle * 0.6666667)
      if (b.angle >= 90 && b.angle < 180)
        b.angle = Math.fround((180 - b.angle) * 0.6666667 + 180)
    }
    this.ballistic(b)
  }

  private turnAround(b: Bullet) {
    b.angle = Math.trunc(b.angle) !== 180 ? 180 : 0
    b.facing = b.facing === 0 ? 1 : 0
  }

  private roller(b: Bullet) {
    if (b.roll === 1) {
      const fall = b.turn !== 0 ? b.turn : b.speed
      b.y += Math.trunc(fall)
      if (this.isGrounded(b)) {
        b.roll = b.group !== 0 ? 3 : 0
        this.snapToGround(b)
      }
      return
    }
    if (b.roll === 2) {
      this.ballistic(b)
      if (this.isGrounded(b)) {
        b.roll = 0
        b.angle = 0
      }
      return
    }
    if (b.roll === 3) {
      if (this.isWallAhead(b)) this.turnAround(b)
    } else if (b.roll !== 0) return
    if (!this.isGrounded(b)) {
      b.roll = 1
      return
    }
    if (b.facing === 0) b.x -= b.speed
    else if (b.facing === 1) b.x += b.speed
    if (!this.isWallAhead(b)) this.snapToGround(b)
  }

  private hammer(b: Bullet) {
    b.slot.ready = this.now + 100
    const owner = b.owner?.body
    if (b.group === 0) {
      b.advance()
      if (b.x < 0 || b.x >= 800 || this.isWallAhead(b)) b.group = 1
      return
    }
    if (owner) b.seek({ x: owner.x, y: owner.y - Math.trunc(owner.height / 2) }, 10)
    b.advance()
    if (!owner) return
    const halfWidth = Math.trunc(owner.width / 2)
    if (
      owner.x - halfWidth < b.x &&
      b.x < owner.x + halfWidth &&
      b.y >= owner.y - owner.height &&
      b.y < owner.y
    )
      this.destroy(b)
  }

  private stoneRain(b: Bullet) {
    if (b.phase === -1) {
      b.advance()
      b.advance()
      if (!this.isGrounded(b) && !this.isWallAhead(b)) {
        b.phase = 0
        b.invisible = false
        b.ignore = false
      }
      return
    }
    if (b.phase === 0) {
      b.advance()
      if (!this.isGrounded(b) && !this.isWallAhead(b)) return
      const choice = random(4)
      b.phase = choice + 1
      if (choice === 1) b.hit = 'explode'
      else if (choice === 2) {
        b.roll = 0
        b.group = 0
        this.snapToGround(b)
      } else if (choice === 3) b.turn = 1
      return
    }
    if (b.phase === 1 || b.phase === 2) {
      b.advance()
      return
    }
    if (b.phase === 3) this.roller(b)
    else if (b.phase === 4) this.ball(b)
  }

  private ice(b: Bullet) {
    if (b.group !== 1) {
      b.advance()
      return
    }
    b.y = Math.fround(b.y + 0.25)
    if (b.y > 10) {
      b.ignore = b.solid = false
      b.group = 0
      b.ttl = b.phase + b.age
    }
  }

  private move(b: Bullet) {
    switch (b.move) {
      case 'seek': {
        const target = this.aim(b)
        if (target) b.seek(target, b.turn || 10)
        b.advance()
        break
      }
      case 'ballistic':
        this.ballistic(b)
        break
      case 'mrv_ballistic':
        b.age++
        this.ballistic(b)
        break
      case 'ball':
        this.ball(b)
        break
      case 'around': {
        const owner = b.owner?.body
        if (!owner) break
        b.angle += b.turn
        const radians = b.angle * rad
        const radius = Math.min(150, (b.age + 10) * 5)
        b.x = Math.fround(Math.cos(radians) * radius + owner.x)
        b.y = Math.fround(owner.y - 20 - Math.sin(radians) * radius)
        break
      }
      case 'roller':
        this.roller(b)
        break
      case 'hammer':
        this.hammer(b)
        break
      case 'stone_rain':
        this.stoneRain(b)
        break
      case 'ice':
        this.ice(b)
        break
      case 'gribarus':
        if (b.group === 100) b.spiral()
        else if (b.group === 101) this.ball(b)
        else if (b.group === 103) {
          const target = this.aim(b)
          if (target) b.seek(target, b.turn || 10)
          b.advance()
        }
        break
      case 'storm':
      case 'storm99': {
        if (b.core) {
          b.spiral()
          break
        }
        const target = this.aim(b)
        if (!target) break
        const x = b.x,
          y = b.y
        b.seek(target, b.turn || 10)
        b.advance()
        for (const s of this.shots)
          if (s.core === b) {
            s.x += b.x - x
            s.rawY += b.y - y
            s.origin += b.y - y
          }
        break
      }
      case 'straight':
        b.advance()
        break
    }
  }

  private destroy(b: Bullet, withEffect = true) {
    if (b.gone && !this.shots.includes(b)) return
    const index = this.shots.indexOf(b)
    if (index !== -1) this.shots.splice(index, 1)
    b.gone = true
    if (withEffect) this.finish(b)
    else b.sprite?.destroy()
  }

  private finish(b: Bullet) {
    b.sprite?.destroy()
    if (b.hit === 'flash') {
      const { light } = b.rule
      this.lights?.addDynamicLight(
        Math.trunc(b.x),
        Math.trunc(b.y),
        light.radius * 2,
        rgbColor(light.color),
        25,
      )
    } else if (b.hit === 'explode') {
      const x = Math.trunc(b.x)
      const y = Math.trunc(b.y)
      const hostile = b.hostile ?? b.owner?.hostile ?? false
      const explosion = this.add('bt_explode', null, x, y, 0, b.slot, 0, hostile)
      explosion.source = b.source
      this.effects?.burst(x, y)
      playSound(this.scene, this.world, 'weapon.explosion', { pan: positionalPan(x) })
    } else if (b.hit === 'draingold') {
      const target = this.nearestTarget(b)
      if (!target || !target.player) return
      const dx = target.x - b.x
      const dy = target.y - Math.trunc(target.height / 2) - b.y
      if (Math.sqrt(dx * dx + dy * dy) >= 50) return
      this.drain({ x: Math.trunc(b.x), y: Math.trunc(b.y) }, b.rule.hit.params[0])
    } else if (b.hit === 'mrv_ballistic') {
      const x = Math.trunc(b.x)
      const y = Math.trunc(b.y)
      const hostile = b.hostile ?? b.owner?.hostile ?? false
      for (let i = 0; i < 10; i++) {
        const child = this.add('bt_mrv_b_child', null, x, y, 0, b.slot, 0, hostile)
        if (!child.gone) child.angle = randomInt() % 360
      }
    }
  }

  private hitsWall(b: Bullet) {
    const x = Math.trunc(b.x)
    const y = Math.trunc(b.y)
    if (x < 0 || x >= 800 || y < 0 || y >= 544) return false
    return this.wall(x, y)
  }

  private insideBounds(b: Bullet) {
    const wide = b.ignore
    const left = wide ? -800 : 0
    const top = wide ? -600 : 0
    const right = wide ? 1600 : 800
    const bottom = wide ? 1200 : 600
    return left < b.x && b.x < right && top < b.y && b.y < bottom
  }

  private syncSprite(b: Bullet) {
    if (!b.sprite) return
    const seq = this.world.clips[b.name].timeline
    const keys = Object.keys(seq)
    const key = keys[Math.round((b.angle / 360) * keys.length) % keys.length] || keys[0]
    b.sprite
      .setPosition(b.x, b.y)
      .setVisible(!b.invisible)
      .play(b.name + key, true)
  }

  private checkHits() {
    for (const b of this.shots.slice()) {
      if (!this.shots.includes(b) || b.gone) continue
      if (!b.invisible && b.age < 2) continue
      for (const t of this.targets) {
        if (t.hittable === false || t.hostile === b.hostile) continue
        if (!touches(b, t, t.player)) continue
        if (b.last === this.now) continue
        b.last = this.now
        t.damage(b.power, b.hit, b.source)
        if (!b.solid) {
          this.destroy(b)
          break
        }
      }
    }
  }

  private update(b: Bullet, pass: number) {
    if (b.gone || !this.shots.includes(b)) return
    if (b.rule.range !== b.rule.speed) this.move(b)
    if (b.gone || !this.shots.includes(b)) return
    if (b.showHidden)
      this.revealHidden?.(Math.trunc(b.x), Math.trunc(b.y), Math.max(b.width, b.height))
    if (!b.hostile && this.blockHit?.(b)) {
      if (!b.ignore) this.destroy(b)
      return
    }
    if (!b.ignore && this.hitsWall(b)) {
      this.destroy(b)
      return
    }
    if (pass === 1) {
      if (!this.insideBounds(b)) {
        this.destroy(b)
        return
      }
      this.syncSprite(b)
      return
    }
    if (b.age++ >= Math.max(1, b.ttl)) {
      this.destroy(b)
      return
    }
    this.effects?.trail(
      b.x,
      b.y,
      b.angle * rad,
      b.speed,
      b.age,
      b.rule.effect.name,
      b.rule.effect.params[0],
      b.rule.start.name,
      b.rule.effect.params[1],
    )
    const { light } = b.rule
    if (light.radius !== 0)
      this.lights?.addDynamicLight(
        Math.trunc(b.x),
        Math.trunc(b.y),
        light.radius,
        rgbColor(light.color),
        light.delay,
      )
    this.syncSprite(b)
  }

  tick() {
    for (let pass = 0; pass < 2; pass++) {
      this.checkHits()
      for (const b of this.shots.slice()) this.update(b, pass)
    }
  }
}
