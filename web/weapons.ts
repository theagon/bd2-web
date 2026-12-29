import type Phaser from 'phaser'
import type { DynamicLights } from './lighting'
import { rgbColor } from './lightgrid'
import type { World, Weapon } from './world'
import { playSound } from './sound'
import { positionalPan } from './pans'

export type Body = { x: number; y: number; width: number; height: number }
export type Shooter = { body: Body; hostile: boolean; type: string; dir: number }
export type Aim = Body & { hostile: boolean; player?: boolean; damage: (power: number, hit: string) => void }
export type Point = { x: number; y: number }
type Cooldown = { ready: number }
export interface ProjectileEffects {
  burst(x: number, y: number): void
  trail(x: number, y: number, angle: number, speed: number, age: number, name: string, count: number, moveStart?: string): void
}
export const random = (n: number) => Math.floor(Math.random() * n)
const rad = Math.PI / 180
const wrap = (angle: number) => ((angle % 360) + 360) % 360

// The original checks corners. Perpendicular, crossing rectangles may miss.
export function touches(p: Body, c: Body, hero = false) {
  const x = Math.abs(p.x - c.x),
    y = Math.abs(p.y - c.y + c.height / 2)
  const w = p.width / 2,
    h = p.height / 2,
    a = Math.trunc(c.width * 0.4),
    b = Math.trunc(c.height * 0.4)
  return (
    (Math.abs(x - w) <= a && Math.abs(y - h) <= b) || (!hero && Math.abs(x - a) <= w && Math.abs(y - b) <= h)
  )
}

class Bullet implements Body {
  age = 0
  last = -1
  gone = false
  phase = 0
  group = 0
  origin: number
  rawY: number
  ttl: number
  speed: number
  move: string
  turn: number
  hit: string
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
    public owner: Shooter,
    public x: number,
    public y: number,
    public angle: number,
    public rule: Weapon,
    size: [number, number],
    public slot: Cooldown,
  ) {
    this.width = size[0]
    this.height = size[1]
    this.ttl = Math.trunc(rule.range / rule.speed)
    this.speed = rule.speed / 2
    this.turn = rule.movement.params[0]
    this.move = rule.movement.name
    this.power = rule.strength
    this.hit = rule.hit.name
    this.ignore = rule.ignoreObstacles
    this.invisible = rule.invisible
    this.solid = rule.solid
    this.showHidden = rule.showHiddenItems
    this.origin = this.rawY = y
  }
  advance() {
    this.x += Math.cos(this.angle * rad) * this.speed
    this.y += Math.sin(this.angle * rad) * this.speed
  }
  seek(target: Point, step = 10) {
    const goal = Math.atan2(target.y - this.y, target.x - this.x) / rad
    const diff = wrap(goal - this.angle + 180) - 180
    this.angle = wrap(this.angle + Math.sign(diff) * Math.min(step, Math.abs(diff)))
  }
  spiral() {
    this.angle = wrap(this.angle + this.turn)
    this.y = this.rawY
    this.advance()
    this.rawY = this.y
    this.y = (this.origin + this.y) / 2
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
  private nextGroup = 0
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

  private add(name: string, owner: Shooter, x: number, y: number, angle: number, slot: Cooldown, level = 1) {
    const def = this.world.arsenal[name]
    const b = new Bullet(name, owner, x, y, wrap(angle), def.levels[Math.max(0, level - 1)], def.size, slot)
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
    const storm = def.start.name === 'storm' || def.start.name === 'storm99'
    if (this.shots.length >= 100 && !storm) return false
    const [dx, dy] = this.world.defaults[owner.type.toLowerCase()].offset
    const x = owner.body.x + dx * owner.dir,
      y = owner.body.y + dy
    const [n, d] = def.start.params
    const launch = (a: number, sx = x, sy = y) => this.add(name, owner, sx, sy, a, slot, level)
    const left = wrap(angle) >= 90 && wrap(angle) < 270
    slot.ready = this.now + def.reloadMs
    switch (def.start.name) {
      case 'multi':
        for (let i = 0; i < n; i++) launch(angle - Math.trunc(((n - 1) * d) / 2) + i * d)
        break
      case 'rain':
        for (let i = 0; i < n; i++) launch(angle === 0 ? 90 - d : 90 + d, random(1200) - 200, -10)
        break
      case 'ballistic':
        launch(left ? 180 + (n || random(10)) : 360 - (n || random(10)))
        break
      case 'helicopter': {
        let a = n + (d > 0 ? random(2 * d) : 0) - d
        if (a === 0) a = random(10)
        launch(left ? 180 - a : a)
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
        for (let i = 0; i < 64 && this.wall(b.x, b.y + b.height / 2); i++) b.y--
        break
      }
      case 'gribarus': {
        const b = launch(n)
        b.phase = 100
        b.group = 100
        break
      }
      case 'stone_rain':
        for (let i = 1; i <= n; i++) {
          const b = launch(angle === 0 ? 90 - d : 90 + d, (800 * i) / n, -random(100))
          b.phase = -1
          b.invisible = b.ignore = true
        }
        break
      case 'ice':
        for (let i = 0; i < 19; i++) {
          const cx = i * 40 + 20
          if (
            random(100) >= Math.trunc((n * i) / 10) ||
            this.shots.some((s) => s.name === name && s.x === cx)
          )
            continue
          const b = launch(90, cx, -50)
          b.phase = 1
          b.power = 0
          b.ignore = b.solid = true
          b.ttl = 1000000
        }
        break
      case 'storm':
      case 'storm99': {
        const is99 = def.start.name === 'storm99'
        const previous = is99 ? this.storm99Group : this.stormGroup
        const cleared = this.shots.filter((old) => old.group === previous)
        if (cleared.length) {
          this.shots = this.shots.filter((old) => old.group !== previous)
          for (const old of cleared) this.finish(old)
        }
        const group = ++this.nextGroup
        if (is99) this.storm99Group = group
        else this.stormGroup = group
        const core = launch(0)
        core.group = group
        core.invisible = core.solid = core.ignore = true
        for (let i = 0; i < 30; i++) {
          const child = is99
            ? this.add('bt_storm99', owner, x, y - 5 * i, 0, slot)
            : this.add('bt_storm' + (random(3) + 1), owner, x, y - 5 * i, 0, slot)
          child.core = core
          child.group = group
          child.turn = 14 - (6 * i) / 30
          child.speed = 6 + (5 * i) / 30
          for (let j = random(300); j > 0; j--) child.spiral()
        }
        break
      }
      default:
        launch(angle)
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
        this.effects?.burst(b.x, b.y)
        this.spawn(mode === 1 ? 'Bee' : 'Bat', b.x, b.y, true, 5000 + random(10000), true)
        b.gone = true
        b.hit = ''
      }
    }
    return true
  }

  destroySeeds() {
    const removed = this.shots.filter(
      (b) => b.name === 'bt_gribarus' && b.group === 100 && !b.gone,
    )
    if (!removed.length) return
    this.shots = this.shots.filter((b) => !removed.includes(b))
    for (const b of removed) this.finish(b)
  }

  private aim(b: Bullet) {
    let best = Infinity,
      point: Point | undefined
    for (const t of this.targets) {
      if (t.hostile === b.owner.hostile) continue
      const y = t.y - t.height / 2,
        d = (t.x - b.x) ** 2 + (y - b.y) ** 2
      if (d < best) {
        point = { x: t.x, y }
        best = d
      }
    }
    return point
  }

  private move(b: Bullet) {
    const bottom = b.y + b.height / 2
    const floor = this.wall(b.x, bottom + 1)
    const side = this.wall(b.x + (Math.sign(Math.cos(b.angle * rad)) * b.width) / 2, b.y)
    const owner = b.owner.body
    switch (b.move) {
      case 'seek': {
        const target = this.aim(b)
        if (target) b.seek(target, b.turn || 10)
        break
      }
      case 'ball':
      case 'ballistic':
      case 'mrv_ballistic': {
        if (b.move === 'ball' && floor && !side && b.angle < 180)
          b.angle = b.angle < 90 ? 360 - (b.angle * 2) / 3 : 180 + ((180 - b.angle) * 2) / 3
        if (b.move === 'mrv_ballistic') b.age++
        const left = b.angle >= 90 && b.angle < 270
        if (!b.age) b.angle = wrap(b.angle + (left ? 1 : -1) * (5 + random(5)))
        if (left) b.angle = Math.max(95, b.angle - b.turn)
        else {
          b.angle = wrap(b.angle + b.turn)
          if (b.angle > 85 && b.angle < 180) b.angle = 85
        }
        break
      }
      case 'around': {
        const r = Math.min(150, 50 + 5 * b.age)
        b.angle = wrap(b.angle + b.turn)
        b.x = owner.x + r * Math.cos(b.angle * rad)
        b.y = owner.y - 20 - r * Math.sin(b.angle * rad)
        return
      }
      case 'hammer':
        b.slot.ready = this.now + 100
        if (!b.phase && (b.x <= 0 || b.x >= 800 || side)) b.phase = 1
        else if (b.phase) {
          b.seek({ x: owner.x, y: owner.y - owner.height / 2 })
          if (Math.abs(b.x - owner.x) < owner.width / 2 && b.y >= owner.y - owner.height && b.y < owner.y)
            b.gone = true
        }
        break
      case 'roller':
        if (side && b.name === 'bt_golem') b.angle = wrap(180 - b.angle)
        if (!floor) {
          b.y += b.turn || Math.trunc(b.speed)
          return
        }
        for (let i = 0; i < 32 && this.wall(b.x, b.y + b.height / 2); i++) b.y--
        break
      case 'gribarus':
        b.spiral()
        return
      case 'storm':
      case 'storm99': {
        if (b.core) {
          b.spiral()
          return
        }
        const target = this.aim(b)
        if (!target) return
        const x = b.x,
          y = b.y
        b.seek(target, b.turn)
        b.advance()
        for (const s of this.shots)
          if (s.core === b) {
            s.x += b.x - x
            s.rawY += b.y - y
            s.origin += b.y - y
          }
        return
      }
      case 'stone_rain':
        if (b.phase === -1) {
          b.advance()
          if (!floor && !side && b.y > 0) {
            b.phase = 0
            b.invisible = b.ignore = false
          }
        } else if (!b.phase && (floor || side)) {
          b.phase = 1 + random(4)
          if (b.phase === 2) b.hit = 'explode'
          if (b.phase === 3) {
            b.move = 'roller'
            b.angle = b.angle < 90 ? 0 : 180
          }
          if (b.phase === 4) {
            b.move = 'ball'
            b.turn = 1
          }
        }
        break
      case 'ice':
        if (b.phase) {
          b.y += 0.25
          if (b.y > 10) {
            b.phase = 0
            b.ignore = b.solid = false
            b.power = 30
            b.ttl = b.age + Math.trunc(b.rule.range / b.rule.speed)
          }
          return
        }
    }
    b.advance()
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
      this.effects?.burst(b.x, b.y)
      this.add('bt_explode', b.owner, b.x, b.y, 0, b.slot)
      playSound(this.scene, this.world, 'weapon.explosion', { pan: positionalPan(b.x) })
    } else if (b.hit === 'draingold') this.drain(b, b.rule.hit.params[0])
    else if (b.hit === 'mrv_ballistic')
      for (let i = 0; i < 10; i++) this.add('bt_mrv_b_child', b.owner, b.x, b.y, random(360), b.slot)
  }

  tick() {
    for (let pass = 0; pass < 2; pass++) {
      for (const b of this.shots) {
        if (b.gone || b.last === this.now || (!b.invisible && b.age < 2)) continue
        for (const t of this.targets) {
          if (t.hostile === b.owner.hostile || !touches(b, t, t.player)) continue
          t.damage(b.power, b.hit)
          b.last = this.now
          if (!b.solid) b.gone = true
          break
        }
      }
      for (const b of this.shots) {
        if (b.gone) continue
        if (b.rule.range !== b.rule.speed) this.move(b)
        if (b.showHidden)
          this.revealHidden?.(Math.trunc(b.x), Math.trunc(b.y), Math.max(b.width, b.height))
        if (!b.owner.hostile && this.blockHit?.(b) && !b.ignore) b.gone = true
        if (!b.ignore && this.wall(b.x, b.y)) b.gone = true
        const margin = b.ignore ? 1 : 0
        if (
          pass &&
          (b.x < -800 * margin ||
            b.x >= 800 * (1 + margin) ||
            b.y < -600 * margin ||
            b.y >= 600 * (1 + margin))
        )
          b.gone = true
        if (!pass && b.age++ >= Math.max(1, b.ttl)) b.gone = true
        if (!pass && !b.gone) {
          this.effects?.trail(
            b.x,
            b.y,
            b.angle * rad,
            b.speed,
            b.age,
            b.rule.effect.name,
            b.rule.effect.params[0],
            b.rule.start.name,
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
        }
        if (b.sprite && !b.gone) {
          const seq = this.world.clips[b.name].timeline
          const keys = Object.keys(seq)
          const key = keys[Math.round((b.angle / 360) * keys.length) % keys.length] || keys[0]
          b.sprite
            .setPosition(b.x, b.y)
            .setVisible(!b.invisible)
            .play(b.name + key, true)
        }
      }
      const removed = this.shots.filter((s) => s.gone)
      this.shots = this.shots.filter((s) => !s.gone)
      for (const b of removed) this.finish(b)
    }
  }
}
