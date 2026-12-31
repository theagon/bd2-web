import type Phaser from 'phaser'
import { creatureDisplayOrigin, type World, type Enemy } from './world'
import { random, Projectiles, type Body, type Shooter } from './weapons'
import { water } from './movement'

type Wall = (x: number, y: number) => boolean
export interface MonsterBody {
  readonly parentContainer?: Phaser.GameObjects.Container | null
  x: number
  y: number
  width: number
  height: number
  setFrame(frame: number): unknown
  setPosition(x: number, y: number): unknown
  destroy?(): unknown
}
const direct = new Set(['Bat', 'Frog', 'Bee', 'Spider', 'Dendroid'])
const aimed = new Set(['Lepr', 'Orc', 'Zealot', 'Helicopter'])
const armed = new Set([
  'Orc',
  'Pikeman',
  'Skeleton',
  'Fish',
  'Archer',
  'Zealot',
  'Snake',
  'Lepr',
  'WoodArcher',
  '-bb-_Gribarus',
  'Helicopter',
  '-bb-_Golem',
  '-bb-_Knight',
  '-bb-_Golem2',
  '-bb-_Triton',
  '-bb-_Bee',
])
const gravityless = new Set([
  'Spider',
  '-bb-_Gribarus',
  '-bb-_Golem',
  '-bb-_Golem2',
  '-bb-_Bee',
])
const groundedGravity = new Set([
  'Orc',
  'Pikeman',
  'Skeleton',
  'Archer',
  'Dendroid',
  'Snake',
  'Frog',
  'WoodArcher',
  '-bb-_Knight',
  '-bb-_Triton',
])
const walkers: Record<
  string,
  { jumpsWalls: boolean; jumpsGaps: boolean; usesStairs: boolean; dropsLedges: boolean }
> = {
  Orc: { jumpsWalls: true, jumpsGaps: true, usesStairs: true, dropsLedges: true },
  Skeleton: { jumpsWalls: true, jumpsGaps: false, usesStairs: true, dropsLedges: true },
  Pikeman: { jumpsWalls: false, jumpsGaps: false, usesStairs: false, dropsLedges: false },
  Dendroid: { jumpsWalls: false, jumpsGaps: false, usesStairs: false, dropsLedges: false },
  Frog: { jumpsWalls: false, jumpsGaps: false, usesStairs: false, dropsLedges: false },
  Snake: { jumpsWalls: false, jumpsGaps: false, usesStairs: false, dropsLedges: false },
}
const sign = (n: number) => (n < 0 ? -1 : 1)
function angleBetween(dx: number, dy: number) {
  const degrees = (Math.atan2(dy, dx) * 180) / Math.PI
  return Math.trunc(degrees < 0 ? degrees + 360 : degrees)
}
const MEMORY_SLOTS = 20
const MEMORY_DURATION = 3000
const STAIRS_UP = 2
const STAIRS_DOWN = 3
const STAIRS_NONE = 4

export function knightJump(distance: number) {
  const d = Math.min(450, distance)
  const [lo, hi, base] =
    d < 120 ? [55, 120, 50] : d < 210 ? [120, 210, 100] : d < 310 ? [210, 310, 150] : [310, 450, 200]
  return base + Math.trunc((50 * (d - lo + 5)) / (hi - lo))
}

// The current frame's event is read by the simulation, not by the renderer.
export class Monster implements Shooter {
  type: string
  dir: number
  private slots
  private current = 0
  private nextAction = 0
  private use = true
  private flight?: { x: number; y: number; fromX: number; fromY: number; speed: number }
  private jump = 0
  private falling = false
  private droppedFromLedge = false
  private guard = 0
  private state = ''
  private phase = 0
  private sporeLimit = 3 + random(5)
  private wasHit = false
  private destination = 2
  private pad = 2
  private attack = ''
  private weaponReady = true
  private clock = 0
  private frame = 0
  private motion = ''
  private alarmSpeed = 5
  private fishSpeed = 2
  private variants = 1 + random(2)
  private event = ''
  private wrapped = false
  private speed = 0
  private aim = false
  private mode = 0
  private floating = false
  private queenFlying = true
  private visited = Array.from({ length: MEMORY_SLOTS }, () => ({
    active: false,
    time: 0,
    x: 0,
    y: 0,
  }))
  private goal: Body | null = null
  private distance = 0
  private now = 0
  private originX = 0
  private originY = 0
  private targetX = 0
  private targetY = 0
  private nextReverse = 0
  private lastTurn = 0
  private climbing = 0
  private stairsMode = STAIRS_NONE
  private stairsDirection = 0
  private stairsAnchorX = 0
  private stairsAnchorY = 0
  private fallVelocity = 0
  private hopping = true
  private perched = false
  private alerted = false
  private summoned = false
  private flySpeed = 2
  private vulnerable = true
  private attackRange = 0
  private tritonPreparing = false
  private ghostLooked = false
  private fallTicks = 0
  private lastPin = false
  private playerTarget: Body | null = null
  private currentRoom = true
  hurtAlarm = false
  siblings: Monster[] = []
  constructor(
    public data: Enemy,
    public body: MonsterBody,
    private world: World,
    private shots: Projectiles,
    private wall: Wall,
    public hostile = true,
    public expires = Infinity,
    private cell: (x: number, y: number) => string,
    private playSound: (name: string) => void,
  ) {
    this.type = data.type_name
    this.dir = data.dir ? 1 : -1
    this.slots = world.defaults[this.type.toLowerCase()].slots.map((slot) => ({ ...slot, ready: 0 }))
    this.attackRange = Math.trunc(this.body.width / 4)
    this.vulnerable = !['Ghost', 'Fly', 'Archer'].includes(this.type)
    if (this.type === 'Bat' || this.type === 'Bee' || this.type === 'Fly') this.mode = 1
    if (this.type === 'Bat') {
      this.alarmSpeed = 4 + random(2)
      this.flySpeed = 2
    }
    if (this.type === 'Bee') this.flySpeed = 0
    if (this.type === 'Fly') this.flySpeed = 2
    if (this.type === 'Fish') this.fishSpeed = 2 + random(2)
    if (this.type === 'Spider') this.dir = 3
    if (this.type === '-bb-_Bee') this.dir = -1
  }
  prepareSummonedBat(target?: Body | null) {
    const s = this.body
    this.mode = -1
    this.perched = false
    this.alerted = false
    this.summoned = true
    this.flySpeed = this.alarmSpeed
    let x: number
    let y: number
    if (target) {
      x = target.x === s.x ? target.x + 1 : target.x
      y = target.y === s.y ? target.y + 1 : target.y
    } else {
      do x = 50 + random(700)
      while (x === s.x)
      do y = 50 + random(444)
      while (y === s.y)
    }
    this.originX = s.x
    this.originY = s.y
    this.targetX = x
    this.targetY = y
    this.flight = { x, y, fromX: s.x, fromY: s.y, speed: this.alarmSpeed }
    this.dir = s.x <= x ? 1 : -1
  }
  setBody(body: MonsterBody) {
    this.body = body
    this.syncDisplayOrigin()
  }
  private syncDisplayOrigin() {
    const clip = this.world.clips[this.type]
    const origin = creatureDisplayOrigin(clip, this.type, this.dir)
    if (!origin) return
    const body = this.body as MonsterBody & {
      setDisplayOrigin?: (x: number, y: number) => unknown
    }
    body.setDisplayOrigin?.(origin.x, origin.y)
  }
  get targetable() {
    return this.vulnerable && this.data.hp > 0
  }
  damage(power: number) {
    if (!this.targetable) return
    this.wasHit = true
    if (this.type === '-bb-_Knight') {
      const blocking = this.guard > 0 && this.guard >= this.now
      const grounded = !this.jump && !this.falling && !this.climbing && !this.attack
      if (!this.attack && (grounded || blocking)) {
        this.guard = this.now + 1000
        this.nextAction = this.guard
      }
    }
    this.data.hp -= power
    if (this.data.hp > 0 && (this.type === 'Bat' || this.type === 'Bee'))
      this.alertSiblings(this.lastPin)
  }
  private play(name: string) {
    const timeline = this.world.clips[this.type].timeline
    const side = this.dir > 0 ? 'right' : 'left'
    const key = [name + side, name + 'left', 'stay1' + side, 'stay1left', 'stay0left'].find(
      (k) => timeline[k],
    )!
    const sequence = timeline[key]
    this.event = ''
    this.wrapped = false
    if (this.motion !== key) {
      this.motion = key
      this.clock = this.frame = 0
      this.event = sequence[0][2]
    } else {
      this.clock += 16
      const delay = Math.max(1, sequence[this.frame][1])
      if (this.clock >= delay) {
        this.clock -= delay
        this.frame = (this.frame + 1) % sequence.length
        this.wrapped = this.frame === 0
        this.event = sequence[this.frame][2]
        if (!this.frame && this.attack) this.attack = ''
      }
    }
    this.body.setFrame(sequence[this.frame][0])
    this.syncDisplayOrigin()
  }
  private fire(i = this.current) {
    if (!this.currentRoom) return false
    const s = this.slots[i]
    if (!s || this.now < s.ready) return false
    if (this.aim && !this.goal) return false
    const a =
      this.aim && this.goal
        ? angleBetween(this.goal.x - this.body.x, this.goal.y - this.body.y)
        : undefined
    return this.shots.fire(this, s, s.weapon, s.level, a)
  }
  private setAttackRange() {
    const slot = this.slots[this.current]
    const weapon = this.world.arsenal[slot?.weapon]
    const rule = weapon?.levels[Math.max(0, (slot?.level ?? 1) - 1)] ?? weapon?.levels[0]
    this.attackRange = Math.trunc((rule?.range ?? 0) * 0.8)
  }
  private cycleWeapon() {
    let index = this.current
    for (let tries = 0; tries < this.slots.length * 2; tries++) {
      index = (index + 1) % this.slots.length
      if (this.slots[index]?.weapon) break
    }
    this.current = index
    this.setAttackRange()
  }
  private clearLine(x: number, y: number, dx: number, dy: number) {
    const len = Math.trunc(Math.hypot(dx, dy))
    for (let i = 0; i < len; i += 4) {
      const row = y + Math.trunc((i * dy) / len)
      if (row < 0 || this.wall(x + Math.trunc((i * dx) / len), row)) return false
    }
    return true
  }
  sees(target: Body | null) {
    if (!target) return false
    const s = this.body
    if (this.type === 'Helicopter') {
      const centerY = s.y - Math.trunc(s.height / 2)
      const angle = (y: number) =>
        (Math.trunc((Math.atan2(y - centerY, target.x - s.x) * 180) / Math.PI) + 360) % 360
      const inCone = [target.y, target.y - s.height].some((y) => {
        const value = angle(y)
        return this.dir > 0 ? value >= 15 && value < 45 : value >= 135 && value < 165
      })
      if (Math.trunc(Math.hypot(target.x - s.x, target.y - s.y)) < 50) return true
      if (!inCone) return false
    }
    if (
      this.aim ||
      aimed.has(this.type) ||
      this.type === 'Bat' ||
      this.type === 'Bee' ||
      (this.type === '-bb-_Bee' && this.current !== 0)
    ) {
      const fromY = Math.max(0, s.y - Math.trunc(s.height / 2))
      const toY = Math.max(0, target.y - Math.trunc(target.height / 2))
      return this.clearLine(s.x, fromY, target.x - s.x, toY - fromY)
    }
    const half = Math.trunc(target.width / 2)
    const targetLeft = target.x - half
    const targetRight = target.x + half
    const targetTop = target.y - target.height
    let viewLeft: number
    let viewRight: number
    let viewTop: number
    let viewBottom: number
    if (this.type === 'Spider') {
      if (this.dir === 2) return false
      viewBottom = s.y + 544
      viewTop = s.y
      viewLeft = s.x - s.width
      viewRight = s.x + s.width
    } else if (this.dir < 0) {
      viewBottom = s.y
      viewTop = s.y - s.height
      viewLeft = s.x - 800
      viewRight = s.x
    } else {
      viewBottom = s.y
      viewTop = s.y - s.height
      viewLeft = s.x
      viewRight = s.x + 800
    }
    if (Math.min(targetRight, viewRight) - Math.max(viewLeft, targetLeft) < 0) return false
    if (Math.min(target.y, viewBottom) - Math.max(viewTop, targetTop) < 0) return false
    if (['Spider', '-bb-_Golem', '-bb-_Golem2', '-bb-_Gribarus', '-bb-_Bee'].includes(this.type))
      return true
    const myCenter = s.y - Math.trunc(s.height / 2)
    const targetCenter = target.y - Math.trunc(target.height / 2)
    return (
      this.clearLine(s.x, myCenter, target.x - s.x, targetCenter - myCenter) &&
      this.clearLine(s.x, s.y, target.x - s.x, targetCenter - s.y)
    )
  }
  private startFlight(speed: number, target?: Body) {
    const s = this.body
    if (this.type !== 'Ghost' && this.type !== 'Helicopter') {
      const cells: number[] = []
      for (let j = 4; j < 30; j++)
        for (let i = 4; i < 46; i++) {
          if (
            i === Math.floor(s.x / 16) ||
            j === Math.floor(s.y / 16) ||
            !this.freeCell(i, j)
          )
            continue
          if (target) {
            if (
              i <= Math.trunc((target.x - 100) / 16) ||
              i >= Math.trunc((target.x + 100) / 16) ||
              j <= Math.trunc((target.y - target.height / 2 - 100) / 16) ||
              j >= Math.trunc((target.y - target.height / 2 + 100) / 16)
            )
              continue
          } else if (this.type === 'Bat' && !this.wall(i * 16, j * 16 - 1)) continue
          cells.push(j * 50 + i)
        }
      const cell = cells.length
        ? cells[random(cells.length)]
        : Math.floor(s.y / 16) * 50 + Math.floor(s.x / 16)
      const x = (cell % 50) * 16 + random(16)
      const y =
        Math.floor(cell / 50) * 16 +
        (!target && cells.length && this.type !== '-bb-_Bee' ? s.height : random(16))
      if (x !== s.x && y !== s.y) {
        this.flight = { x, y, fromX: s.x, fromY: s.y, speed }
        this.dir = sign(x - s.x)
      }
      return
    }
    if (this.type === 'Helicopter') {
      const aim = !this.hostile ? target : undefined
      const left = aim ? aim.x - 25 : 50
      const top = aim ? 25 : 50
      const width = aim ? 50 : 700
      const height = aim ? 494 : 444
      const valid = (x: number, y: number) =>
        x !== s.x && y !== s.y && !this.wall(x, y) && !water(this.cell(x, y))
      const flyTo = (x: number, y: number) => {
        this.flight = { x, y, fromX: s.x, fromY: s.y, speed }
        this.dir = sign(x - s.x)
      }
      for (let i = 0; i < 256; i++) {
        const x = Math.max(12, Math.min(788, left + random(width)))
        const y = Math.max(12, Math.min(532, top + random(height)))
        if (!valid(x, y)) continue
        flyTo(x, y)
        return
      }
      for (let y = Math.max(12, top); y < Math.min(533, top + height); y += 16) {
        for (let x = Math.max(12, left); x < Math.min(789, left + width); x += 16) {
          if (!valid(x, y)) continue
          flyTo(x, y)
          return
        }
      }
      return
    }
    for (let i = 0; i < 100; i++) {
      const x = target
        ? Math.max(1, Math.min(799, target.x + random(10) - 5))
        : 50 + random(700)
      const y = target
        ? Math.max(1, Math.min(543, target.y + random(10) - 5))
        : 50 + random(444)
      if (this.wall(x, y) || water(this.cell(x, y)) || x === s.x || y === s.y) continue
      this.flight = { x, y, fromX: s.x, fromY: s.y, speed }
      this.dir = sign(x - s.x)
      return
    }
  }
  private fly(): boolean {
    const f = this.flight,
      s = this.body
    if (!f) return false
    const dx = f.x - f.fromX,
      dy = f.y - f.fromY
    const arrived =
      Math.abs(dx) > Math.abs(dy)
        ? ((s.x += sign(dx) * f.speed),
          (s.y = Math.trunc(f.fromY + ((s.x - f.fromX) * dy) / dx)),
          (s.x - f.x) * dx >= 0)
        : ((s.y += sign(dy) * f.speed),
          (s.x = Math.trunc(f.fromX + ((s.y - f.fromY) * dx) / dy)),
          (s.y - f.y) * dy >= 0)
    if (arrived) {
      if (!(this.type === 'Bat' && this.mode === -1 && this.summoned)) this.flight = undefined
      return true
    }
    return false
  }
  private turnAround() {
    if (this.lastTurn + 500 < this.now) {
      if (this.dir === 1 || this.dir === -1) this.dir *= -1
      this.lastTurn = this.now
      this.nextReverse = this.now + 500
    }
  }
  private reverse() {
    this.turnAround()
  }
  private distanceTo(target: Body | null) {
    if (!target) return 0
    return Math.trunc(Math.hypot(target.x - this.body.x, target.y - this.body.y))
  }
  private usesGravity() {
    return !gravityless.has(this.type)
  }
  private isGroundedState() {
    if (this.jump || this.falling || this.climbing) return false
    if (this.type === 'Fish' || this.type === 'Zealot' || this.type === 'Lepr') return false
    if (['Bat', 'Bee', 'Fly', 'Ghost', 'Helicopter', '-bb-_Bee'].includes(this.type)) return false
    if (this.type === 'Archer') return this.state === 'stay1'
    if (this.type === 'Spider') return this.phase !== 0
    return true
  }
  private blockedCell(column: number, row: number) {
    return (
      column >= 0 &&
      column < 50 &&
      row >= 0 &&
      row < 35 &&
      this.wall(column * 16, row * 16)
    )
  }
  private waterCell(column: number, row: number) {
    return (
      column >= 0 &&
      column < 50 &&
      row >= 0 &&
      row < 35 &&
      water(this.cell(column * 16, row * 16))
    )
  }
  private freeAt(x: number, y: number) {
    return !this.wall(x, y) && !water(this.cell(x, y))
  }
  private freeCell(column: number, row: number) {
    return this.freeAt(column * 16, row * 16)
  }
  // Walkers probe the centre of the next step. A landing or descending spider
  // can touch a surface anywhere along the collision box.
  private supportHalfWidth() {
    return (this.falling && !this.droppedFromLedge) || this.type === 'Spider' ? Math.trunc(this.body.width / 2) : 0
  }
  private isOnGround(offset: number) {
    const s = this.body
    const half = this.supportHalfWidth()
    const footRow = Math.trunc((s.y + 1 + offset) / 16)
    if (footRow >= 35) return false
    const row = Math.min(34, Math.max(0, footRow))
    const first = Math.max(0, Math.trunc((s.x - half) / 16))
    const last = Math.min(49, Math.trunc((s.x + half) / 16))
    for (let column = first; column <= last; column++)
      if (this.blockedCell(column, row)) return true
    return false
  }
  private snapToGround() {
    const s = this.body
    const half = this.supportHalfWidth()
    const first = Math.max(0, Math.trunc((s.x - half) / 16))
    const last = Math.min(49, Math.trunc((s.x + half) / 16))
    let probe = s.y
    while (probe >= 0) {
      const row = Math.trunc(probe / 16)
      let blocked = false
      for (let column = first; column <= last; column++)
        if (this.blockedCell(column, row)) {
          blocked = true
          break
        }
      if (!blocked) {
        if (this.falling && s.y - probe > 10) return false
        s.y = probe
        return true
      }
      probe--
    }
    return false
  }
  private isWallAhead(grounded = this.isGroundedState()) {
    if (!this.dir) return false
    const s = this.body
    const half = Math.trunc(s.width / 2)
    let column =
      this.dir > 0
        ? Math.trunc((s.x + half) / 16) + 1
        : Math.trunc((s.x - half) / 16) - 1
    column = Math.max(0, Math.min(49, column))
    const footRow = Math.trunc(s.y / 16)
    const lastRow = Math.min(34, footRow - (grounded ? 1 : 0))
    const firstRow = Math.max(0, Math.trunc((s.y - s.height) / 16))
    for (let row = firstRow; row <= lastRow; row++)
      if (this.blockedCell(column, row)) return true
    return false
  }
  private hasRoomToJump() {
    const s = this.body
    const half = Math.trunc(s.width / 2)
    let column =
      this.dir > 0
        ? Math.trunc((s.x + half) / 16) + 1
        : Math.trunc((s.x - half) / 16) - 1
    column = Math.max(0, Math.min(49, column))
    const firstRow = Math.max(0, Math.trunc((s.y - s.height) / 16) - 4)
    const lastRow = Math.min(34, Math.trunc(s.y / 16) - 4)
    for (let row = firstRow; row <= lastRow; row++)
      if (this.blockedCell(column, row)) return false
    return true
  }
  private hasLandingAhead() {
    const s = this.body
    const direction = this.dir > 0 ? 1 : -1
    const footRow = Math.trunc((s.y + 1) / 16)
    let column = Math.trunc(s.x / 16)
    let gap = 0
    if (column < 0) return false
    while (column >= 0) {
      if (column > 49 || this.blockedCell(column, footRow)) break
      column += direction
      gap++
    }
    if (!(column > 0 && column < 49 && gap < 6)) return false
    const start = Math.trunc(s.x / 16)
    const reach = Math.trunc((direction * 0x50) / 16) + start
    const from = Math.max(0, Math.min(49, Math.min(start, reach)))
    const to = Math.max(0, Math.min(49, Math.max(start, reach)))
    const topRow = Math.min(34, Math.max(0, Math.trunc((s.y - s.height - 0x40) / 16)))
    const bottomRow = Math.trunc(s.y / 16)
    for (let next = from; next < to; next++)
      for (let row = topRow; row < bottomRow; row++)
        if (this.blockedCell(next, row)) return false
    return true
  }
  private dropHeight() {
    const s = this.body
    let probe = s.y
    while (probe < 544 && !this.waterCell(Math.trunc(s.x / 16), Math.trunc(probe / 16))) {
      if (this.isOnGround(probe - s.y)) return probe - s.y
      probe += 16
    }
    return 0x7fffffff
  }
  private rememberPosition() {
    if (this.use) return true
    for (const spot of this.visited) {
      if (spot.active && spot.time + MEMORY_DURATION < this.now) spot.active = false
    }
    for (const spot of this.visited) {
      if (
        spot.active &&
        spot.x - 8 <= this.body.x &&
        this.body.x < spot.x + 8 &&
        spot.y - 8 <= this.body.y &&
        this.body.y < spot.y + 8
      )
        return true
    }
    for (const spot of this.visited) {
      if (!spot.active) {
        spot.x = this.body.x
        spot.y = this.body.y
        spot.active = true
        spot.time = this.now
      }
    }
    return false
  }
  private canPerch() {
    const s = this.body
    const head = s.y - s.height
    if (s.y <= s.height) return true
    const column = Math.trunc(s.x / 16)
    const row = Math.trunc(head / 16)
    return !this.blockedCell(column, row) && this.blockedCell(column, row - 1)
  }
  private stairsAt(column: number, row: number) {
    if (column < 0 || column >= 50 || row < 0 || row >= 35) return false
    const value = this.cell(column * 16, row * 16)
    return !!value && 'HL%h'.includes(value)
  }
  private stairsTopAt(column: number, row: number) {
    if (column < 0 || column >= 50 || row < 0 || row >= 35) return false
    return this.cell(column * 16, row * 16) === 'h'
  }
  private canUseStairs() {
    const s = this.body
    const column = Math.trunc(s.x / 16)
    const footRow = Math.trunc(s.y / 16)
    const belowRow = Math.trunc((s.y + 1) / 16)
    if (this.stairsTopAt(column, belowRow) || this.stairsTopAt(column, footRow)) return false
    if (!this.stairsAt(column, belowRow) && !this.stairsAt(column, footRow)) {
      this.stairsMode = STAIRS_NONE
      return false
    }
    if (this.stairsMode === STAIRS_NONE) {
      this.stairsMode = this.stairsAt(column, footRow) ? STAIRS_UP : STAIRS_DOWN
      if (this.stairsAt(column + 1, footRow - 1)) this.stairsDirection = 1
      if (this.stairsAt(column - 1, footRow - 1)) this.stairsDirection = 0
      if (this.stairsAt(column - 1, footRow + 2)) this.stairsDirection = 1
      if (this.stairsAt(column + 1, footRow + 2)) this.stairsDirection = 0
    }
    return true
  }
  private enterStairs() {
    const s = this.body
    const column = Math.trunc(s.x / 16)
    let row = Math.trunc(s.y / 16)
    if (!this.stairsAt(column, row)) row++
    this.stairsAnchorY = row * 16
    if (this.stairsDirection === 1) {
      if (this.stairsAt(column + 1, row)) {
        this.stairsAnchorX = column * 16 + 0x18
        return
      }
    } else if (!this.stairsAt(column + 1, row)) {
      this.stairsAnchorX = column * 16 - 8
      return
    }
    this.stairsAnchorX = column * 16 + 8
  }
  private followStairs() {
    const s = this.body
    const onStairs = this.stairsAt(Math.trunc(s.x / 16), Math.trunc(s.y / 16))
    if (
      !onStairs &&
      this.stairsMode === STAIRS_DOWN &&
      this.stairsDirection === 0 &&
      this.stairsAnchorX >= s.x
    )
      return
    let target = s.y
    if (this.stairsDirection === 0) target = this.stairsAnchorY - this.stairsAnchorX + s.x
    else if (this.stairsDirection === 1) target = this.stairsAnchorY + this.stairsAnchorX - s.x
    const goingUpWrongWay = target > s.y && this.stairsMode === STAIRS_UP
    const goingDownWrongWay = s.y > target && this.stairsMode === STAIRS_DOWN
    if (!goingUpWrongWay && !goingDownWrongWay) s.y = target
  }
  private hasStairsBelow() {
    const s = this.body
    const half = 16
    const row = s.y + 1
    if (row >= 544) return true
    const first = Math.max(0, Math.trunc((s.x - half) / 16))
    const last = Math.min(49, Math.trunc((s.x + half) / 16))
    const cellRow = Math.trunc(row / 16)
    for (let column = first; column <= last; column++)
      if (this.stairsAt(column, cellRow)) return true
    return false
  }
  private anySiblingChasing(pin: boolean) {
    if (pin) return false
    if (this.mode === 2 && this.targetable) return true
    return this.siblings.some(
      (sibling) =>
        sibling.targetable &&
        sibling.hostile === this.hostile &&
        sibling.type === this.type &&
        sibling.mode === 2,
    )
  }
  alertSiblings(pin: boolean) {
    if (pin) return
    const fast = this.type === 'Bee' ? 5 : this.alarmSpeed
    for (const sibling of this.siblings) {
      if (
        sibling === this ||
        !sibling.targetable ||
        sibling.hostile !== this.hostile ||
        sibling.type !== this.type ||
        sibling.mode >= 1
      )
        continue
      sibling.mode = 1
      sibling.alerted = false
      sibling.perched = false
      sibling.flySpeed = fast
      sibling.pickFlightTarget(sibling.goal ?? this.goal, pin, fast, sibling.type === 'Bat')
    }
  }
  private pickFlightTarget(target: Body | null, pin: boolean, speed: number, perches: boolean) {
    const s = this.body
    const column = Math.trunc(s.x / 16)
    const row = Math.trunc(s.y / 16)
    const free = (c: number, r: number) =>
      c > 3 &&
      c < 0x2e &&
      r > 3 &&
      r < 0x1e &&
      c !== column &&
      r !== row &&
      this.freeCell(c, r)
    const chase = !!target && this.mode > 0 && this.mode < 3 && this.anySiblingChasing(pin)
    const candidates: number[] = []
    if (chase && target) {
      const centerY = target.y - Math.trunc(target.height / 2)
      for (let r = 4; r < 30; r++)
        for (let c = 4; c < 46; c++) {
          if (!free(c, r)) continue
          if (
            Math.trunc((target.x - 100) / 16) < c &&
            c < Math.trunc((target.x + 100) / 16) &&
            Math.trunc((centerY - 100) / 16) < r &&
            r < Math.trunc((centerY + 100) / 16)
          )
            candidates.push(r * 50 + c)
        }
    } else {
      for (let r = 4; r < 30; r++)
        for (let c = 4; c < 46; c++) {
          if (!free(c, r)) continue
          if (perches && !this.wall(c * 16, r * 16 - 1)) continue
          candidates.push(r * 50 + c)
        }
    }
    let x = s.x
    let y = s.y
    if (candidates.length) {
      const pick = candidates[random(candidates.length)]
      x = (pick % 50) * 16 + random(16)
      y =
        chase && target
          ? Math.trunc(pick / 50) * 16 + random(16)
          : Math.trunc(pick / 50) * 16 + s.height
    }
    for (let tries = 0; tries < 100; tries++) {
      if (x !== s.x && y !== s.y && Math.max(Math.abs(x - s.x), Math.abs(y - s.y)) > speed)
        break
      if (candidates.length) {
        const pick = candidates[random(candidates.length)]
        x = (pick % 50) * 16 + random(16)
        y =
          chase && target
            ? Math.trunc(pick / 50) * 16 + random(16)
            : Math.trunc(pick / 50) * 16 + s.height
      } else {
        x = column * 16 + random(16)
        y = row * 16 + random(16)
      }
    }
    if (x === s.x && y === s.y) {
      x += 1
      y += 1
    }
    this.originX = s.x
    this.originY = s.y
    this.targetX = x
    this.targetY = y
    this.dir = s.x <= x ? 1 : -1
    if (speed > 0) this.flight = { x, y, fromX: s.x, fromY: s.y, speed }
    else this.flight = undefined
  }
  private stepThroughWall(move: {
    jumpsWalls: boolean
    jumpsGaps: boolean
    usesStairs: boolean
    dropsLedges: boolean
  }) {
    const s = this.body
    if (
      move.jumpsWalls &&
      this.hasRoomToJump() &&
      (this.rememberPosition() || (this.aim && this.sees(this.goal)))
    ) {
      this.jump = 160
      this.floating = false
      return
    }
    const startX = s.x
    let tries = 0
    while (this.isWallAhead() && tries < 800) {
      const next = s.x + (this.dir > 0 ? -1 : 1)
      if (next < 0 || next > 799) break
      s.x = next
      if (!this.isOnGround(0)) {
        s.x = startX
        break
      }
      tries++
    }
    this.reverse()
  }
  private walk(speed: number) {
    const s = this.body
    if (!speed) return
    this.speed = speed
    const move = walkers[this.type] ?? {
      jumpsWalls: false,
      jumpsGaps: false,
      usesStairs: false,
      dropsLedges: false,
    }
    if (this.climbing) {
      this.climbing = 1
      s.x += this.dir * speed
      this.followStairs()
      if (!this.hasStairsBelow()) this.climbing = 0
      return
    }
    if (this.jump || this.falling) {
      if ((this.jump > 0 || this.floating) && !this.isWallAhead()) s.x += this.dir * speed
      return
    }
    if (this.isWallAhead()) {
      this.stepThroughWall(move)
      return
    }
    const startX = s.x
    s.x += this.dir * speed
    if (this.isWallAhead()) {
      if (!this.isOnGround(0)) s.x = startX
      this.stepThroughWall(move)
      return
    }
    const probe = this.dir * 16
    s.x += probe
    const drop = this.dropHeight()
    let shouldTurn = false
    if (drop > 16) {
      if (!move.dropsLedges || drop === 0x7fffffff || !this.rememberPosition())
        shouldTurn = true
      if (
        move.jumpsGaps &&
        this.hasLandingAhead() &&
        (this.rememberPosition() || (this.aim && this.sees(this.goal)))
      ) {
        this.jump = 160
        this.floating = true
        shouldTurn = false
      }
    }
    s.x -= probe
    if (shouldTurn) {
      s.x = startX
      this.reverse()
      return
    }
    if (move.usesStairs && !this.attack) {
      this.canUseStairs()
      const facing = this.dir > 0 ? 1 : 0
      if (
        this.stairsMode !== STAIRS_NONE &&
        ((this.stairsMode === STAIRS_UP && facing === this.stairsDirection) ||
          (this.stairsMode === STAIRS_DOWN && facing !== this.stairsDirection)) &&
        this.rememberPosition() &&
        (!this.aim || !this.sees(this.goal))
      ) {
        this.enterStairs()
        this.followStairs()
        this.climbing = this.hasStairsBelow() ? 1 : 0
      }
    }
  }
  private isHeadBlocked() {
    const s = this.body
    const half = Math.trunc(s.width / 2)
    const row = Math.trunc((s.y - s.height) / 16)
    if (row < 0) return false
    const first = Math.max(0, Math.trunc((s.x - half) / 16))
    const last = Math.min(49, Math.trunc((s.x + half) / 16))
    for (let column = first; column <= last; column++)
      if (this.blockedCell(column, row)) return true
    return false
  }
  private vertical() {
    const s = this.body
    if (this.jump > 0) {
      s.y = Math.trunc(s.y - (this.jump / 160) * 8)
      const next = this.jump - 8
      this.fallVelocity = next
      const blocked = this.isHeadBlocked()
      this.jump = blocked || next <= 0 ? 0 : next
      if (blocked || next <= 0) {
        this.jump = 0
        this.falling = true
      }
    } else if (this.falling) {
      s.y += 5
      this.fallVelocity += 8
      if (this.isOnGround(0)) {
        if (this.snapToGround()) {
          this.falling = false
          this.droppedFromLedge = false
          this.floating = false
          this.fallVelocity = 0
        }
        if (!this.falling) {
          const blockedOneWay = this.isWallAhead(true)
          this.dir = -this.dir
          const blockedOtherWay = this.isWallAhead(true)
          this.dir = -this.dir
          if (blockedOneWay && blockedOtherWay) this.falling = true
        }
      }
    }
  }
  private baseGravity() {
    if (!groundedGravity.has(this.type)) return
    if (this.type === 'Archer' && this.state !== 'stay1') return
    if (this.climbing) return
    if (!this.jump && !this.falling) {
      this.snapToGround()
      if (!this.isOnGround(0)) {
        // Keep the centre probe until landing so the old ledge cannot catch us again.
        this.droppedFromLedge = true
        this.falling = true
      }
      return
    }
    this.vertical()
  }
  private tritonJumpPrepare() {
    const d = this.distanceTo(this.goal)
    this.destination = (this.pad + 1 + random(2)) % 3
    if (Math.abs(d - 480) < 32) this.destination = this.pad ? 0 : 2
    else if (Math.abs(d - 240) < 32)
      this.destination = this.pad === 1 ? (this.dir > 0 ? 2 : 0) : 1
    this.dir = sign(this.destination - this.pad)
    this.originX = this.body.x
  }
  private triton() {
    const s = this.body
    if (this.pad !== this.destination) {
      this.fire(0)
      const len = 240 * Math.abs(this.pad - this.destination)
      s.x += this.dir * 3
      const p = Math.min(1, Math.abs(s.x - this.originX) / len)
      const height = 80
      s.y = Math.trunc(this.data.y - (this.data.y - 40 - height) * Math.sqrt(2 * Math.min(p, 1 - p)))
      this.play(p <= 0.5 ? 'jump_start' : 'jump')
      if (p === 1) {
        s.x = this.originX + this.dir * len
        s.y = this.data.y
        this.pad = this.destination
      }
      return true
    }
    if (this.goal) this.dir = s.x < this.goal.x ? 1 : -1
    if (this.tritonPreparing) {
      this.tritonJumpPrepare()
      this.tritonPreparing = false
      return true
    }
    if (
      this.goal &&
      this.wasHit &&
      !this.attack &&
      this.current === 0 &&
      this.slots[0].ready < this.now &&
      this.distanceTo(this.goal) > this.attackRange
    ) {
      this.current = (this.current + 1) % this.slots.length
      this.setAttackRange()
    }
    if (this.current === 1 && this.now < this.slots[1].ready) {
      this.current = 0
      this.setAttackRange()
      this.attack = ''
      this.tritonPreparing = true
      return true
    }
    if (!this.attack) this.wasHit = false
    return false
  }
  private seesFromEye(target: Body | null) {
    if (!target) return false
    const offsetY = this.world.defaults[this.type.toLowerCase()]?.offset?.[1] ?? 0
    const fromY = offsetY + this.body.y
    const toY = target.y - Math.trunc(target.height / 2)
    return this.clearLine(this.body.x, fromY, target.x - this.body.x, toY - fromY)
  }
  private riseGhost(player: Body) {
    const s = this.body
    this.originX = s.x
    this.originY = s.y
    const targetX = Math.max(1, Math.min(799, player.x - 5 + random(10)))
    const targetY = Math.max(1, Math.min(543, player.y - 5 + random(10)))
    this.targetX = targetX
    this.targetY = targetY
    if (this.originX !== targetX && this.originY !== targetY) {
      this.state = 'go1'
      this.flight = { x: targetX, y: targetY, fromX: s.x, fromY: s.y, speed: 3 }
    }
    this.dir = s.x <= targetX ? 1 : -1
  }
  private ghostTick(pin: boolean) {
    const player = this.playerTarget
    if (!player) {
      this.state = 'empty'
      return
    }
    if (this.nextAction < this.now) {
      this.use = !this.use
      this.nextAction = this.now + random(10000)
      this.cycleWeapon()
    }
    if (!this.state) this.state = 'empty'
    if (this.state === 'empty') {
      this.play('empty')
      if (this.use) this.state = 'eye_rise'
      return
    }
    if (this.event === 'end_eye_rise') {
      this.state = 'eye_look'
      this.ghostLooked = false
      this.dir = random(2) ? 1 : -1
    }
    if (this.state === 'eye_look') {
      if (this.event === 'end_eye_look') this.ghostLooked = true
      if (this.event === 'begin_eye_look' && this.ghostLooked) {
        this.state = 'eye_turn'
        this.turnAround()
      }
      if (this.state === 'eye_look' && this.event === 'seek' && !pin && this.seesFromEye(player))
        this.state = 'rise'
    }
    if (this.state === 'eye_turn' && this.event === 'end_eye_look') this.state = 'eye_down'
    if (this.state === 'rise' && this.event === 'end_rise') {
      this.playSound('ghost')
      this.riseGhost(player)
    }
    if (this.state === 'go1') {
      this.fly()
      this.fire()
      if (!this.flight) this.state = 'down'
      this.applyEdges()
    }
    if (this.state === 'eye_down' && this.event === 'end_eye_down') {
      this.state = 'empty'
      this.phase = 0
      this.use = false
      this.body.setPosition(50 + random(700), 50 + random(444))
    } else if (this.state === 'down' && this.event === 'end_down') {
      this.state = 'empty'
      this.phase = 0
      this.body.setPosition(50 + random(700), 50 + random(444))
    }
    this.play(this.state === 'eye_turn' ? 'eye_look' : this.state)
    if (
      this.state === 'down' &&
      this.wrapped &&
      !this.event &&
      !this.world.clips[this.type].timeline[this.motion]?.some(
        ([, , event]) => event === 'end_down',
      )
    )
      this.event = 'end_down'
  }
  private applyEdges() {
    const s = this.body
    const half = Math.trunc(s.width / 2)
    if (800 < s.x + half) {
      this.dir = -1
      this.stairsMode = this.stairsMode === STAIRS_UP ? STAIRS_DOWN : STAIRS_UP
    }
    if (s.x - half < 0) {
      this.dir = 1
      this.stairsMode = this.stairsMode === STAIRS_UP ? STAIRS_DOWN : STAIRS_UP
    }
  }
  private reachedFlightTarget() {
    const s = this.body
    const left = Math.min(this.originX, this.targetX)
    const right = Math.max(this.originX, this.targetX)
    const top = Math.min(this.originY, this.targetY)
    const bottom = Math.max(this.originY, this.targetY)
    return (
      (this.originX === 0 && this.originY === 0) ||
      s.x <= left ||
      right <= s.x ||
      s.y <= top ||
      bottom <= s.y
    )
  }
  private pickQueenTarget() {
    const s = this.body
    const column = Math.trunc(s.x / 16)
    const row = Math.trunc(s.y / 16)
    const cells: number[] = []
    for (let j = 4; j < 30; j++)
      for (let i = 4; i < 46; i++) {
        if (i === column || j === row || !this.freeCell(i, j)) continue
        cells.push(j * 50 + i)
      }
    let x = s.x
    let y = s.y
    for (let tries = 0; tries < 100 && (x === s.x || y === s.y); tries++) {
      const cell = cells.length
        ? cells[random(cells.length)]
        : row * 50 + column
      x = (cell % 50) * 16 + random(16)
      y = Math.floor(cell / 50) * 16 + random(16)
    }
    this.targetX = x
    this.targetY = y
    this.originX = s.x
    this.originY = s.y
  }
  private tickKnightPre(
    s: MonsterBody,
    target: Body | null,
  ): {
    takeoff: boolean
    block: boolean
    landed: boolean
    skipAttack: boolean
    skipGravity: boolean
    skipPlay: boolean
    forcePlay: string | null
  } {
    let takeoff = false
    let block = false
    let landed = false
    let skipAttack = false
    let skipGravity = false
    let skipPlay = false
    let forcePlay: string | null = null
    this.current = 0
    if (this.guard > 0) {
      block = true
      this.fire(1)
      let broke = false
      if (this.goal) {
        this.dir = s.x < this.goal.x ? 1 : -1
        if (this.distanceTo(this.goal) < this.attackRange && this.sees(this.goal)) {
          this.guard = 0
          broke = true
        } else if (this.use && random(100) < 5) {
          this.guard = 0
          broke = true
          if (!this.attack && this.distanceTo(this.goal) > 55) {
            this.dir = s.x < this.goal.x ? 1 : -1
            this.jump = knightJump(this.distanceTo(this.goal))
            this.fallVelocity = 0
            this.use = false
            takeoff = true
          }
        }
      }
      if (this.guard > 0 && this.guard < this.now) {
        this.guard = 0
        broke = true
      }
      forcePlay = 'block'
      if (!broke || this.guard > 0) skipAttack = true
      if (this.guard > 0) skipGravity = true
      return { takeoff, block, landed, skipAttack, skipGravity, skipPlay, forcePlay }
    }
    if (!this.jump && !this.falling) {
      if (this.use && this.goal && !this.attack) {
        this.dir = s.x < this.goal.x ? 1 : -1
        const distance = this.distanceTo(this.goal)
        if (distance > 55) {
          this.jump = knightJump(distance)
          this.fallVelocity = 0
          this.use = false
          takeoff = true
        }
      }
      return { takeoff, block, landed, skipAttack, skipGravity, skipPlay, forcePlay }
    }
    if (this.falling) {
      if (!this.isWallAhead()) s.x += this.dir * 6
      if (this.isOnGround(5)) {
        s.y += 5
        this.guard = this.now + 1000
        this.nextAction = this.guard
        this.falling = false
        this.floating = false
        this.jump = 0
        this.fallVelocity = 0
        this.fire(0)
        landed = true
        skipGravity = true
        skipAttack = true
        skipPlay = true
      }
    }
    if (!landed) {
      if (this.jump > 0) {
        if (this.jump < 300) this.play(this.jump >= 150 ? 'jump0' : 'jump1')
        this.fire(1)
      } else if (this.fallVelocity >= 0) {
        if (this.fallVelocity < 150) {
          this.play('jump2')
          this.fire(1)
        } else if (this.fallVelocity < 300) this.play('jump3')
      }
      skipPlay = true
    }
    return { takeoff, block, landed, skipAttack, skipGravity, skipPlay, forcePlay }
  }
  tick(target: Body | null, alarm: boolean, pin: boolean, currentRoom = true, playerArg?: Body | null) {
    const s = this.body,
      t = this.type
    this.goal = target
    this.now = this.shots.now
    this.lastPin = pin
    this.currentRoom = currentRoom
    this.playerTarget = playerArg === undefined ? target : playerArg
    this.speed = 0
    this.distance = this.distanceTo(target)
    if ((t === '-bb-_Bee' || t === '-bb-_Triton') && !target) return
    if (!target && this.attack) this.attack = ''
    this.aim = aimed.has(t)
    let canAttack = !!target
    let always = false
    let moveSpeed = 0
    let tritonDone = false
    let archerDone = false
    let knightTakeoff = false
    let knightBlock = false
    let knightLanded = false
    let skipAttack = false
    let skipGravity = false
    let skipPlay = false
    let forcePlay: string | null = null

    if (t === 'Ghost') {
      this.ghostTick(pin)
      return
    }

    switch (t) {
      case '-bb-_Bee': {
        if (!target) return
        this.aim = this.current !== 0
        if (!this.attack) {
          if (!this.queenFlying && this.use) {
            this.queenFlying = true
            this.dir = this.originX < this.targetX ? 1 : -1
            this.flight = {
              x: this.targetX,
              y: this.targetY,
              fromX: s.x,
              fromY: s.y,
              speed: 2,
            }
          } else if (this.queenFlying && (!this.flight || this.reachedFlightTarget())) {
            this.queenFlying = false
            this.use = false
            this.flight = undefined
            this.pickQueenTarget()
            this.dir = s.x <= target.x ? 1 : -1
          }
        }
        if (!this.queenFlying) this.dir = s.x <= target.x ? 1 : -1
        break
      }
      case 'Fly': {
        if (!this.flight) {
          const old = this.flySpeed
          this.pickFlightTarget(null, pin, old, false)
          if (old !== 0) this.use = false
          this.flySpeed = this.use ? 2 : 0
          if (this.flySpeed > 0) {
            this.flight = {
              x: this.targetX,
              y: this.targetY,
              fromX: s.x,
              fromY: s.y,
              speed: this.flySpeed,
            }
          } else this.flight = undefined
        }
        break
      }
      case 'Bee':
      case 'Bat': {
        const bat = t === 'Bat'
        const skip = bat
          ? this.mode !== -1 && (this.mode < 1 || this.mode > 2)
          : this.mode !== 0 && (this.mode < 1 || this.mode > 2)
        const active = this.targetable && !skip
        const fast = bat ? this.alarmSpeed : 5
        if (active) {
          const friendChasing = this.anySiblingChasing(pin)
          if (bat) {
            if (this.mode !== -1 && !this.flight) {
              this.pickFlightTarget(target, pin, this.flySpeed, true)
              if (!friendChasing && this.canPerch()) {
                this.mode = -1
                this.perched = true
                this.flySpeed = 0
                this.flight = undefined
              }
            }
          } else if (this.mode !== 0 && !this.flight) {
            const old = this.flySpeed
            this.pickFlightTarget(target, pin, old, false)
            if (!friendChasing) {
              if (old !== 0) this.use = false
              this.flySpeed = this.use ? 2 : 0
            } else this.flySpeed = fast
            if (this.flySpeed > 0) {
              this.flight = {
                x: this.targetX,
                y: this.targetY,
                fromX: s.x,
                fromY: s.y,
                speed: this.flySpeed,
              }
            } else this.flight = undefined
          }
          const close = !!target && this.distanceTo(target) < 200
          if (close) {
            if (bat && this.mode < 1) this.playSound('bat')
            if (this.mode < 2) {
              this.mode = 2
              this.flySpeed = fast
              this.pickFlightTarget(target, pin, fast, bat)
            } else {
              this.mode = 2
              this.flySpeed = fast
              if (this.flight) this.flight.speed = fast
              else this.pickFlightTarget(target, pin, fast, bat)
            }
            this.alerted = true
            this.perched = false
            this.alertSiblings(pin)
          } else if (this.mode === 2) {
            this.mode = 1
            this.alerted = false
          }
          if (bat && this.mode !== -1) this.perched = false
          if (bat && this.mode === -1 && this.perched) this.flight = undefined
          if (this.flight && this.flySpeed > 0) this.flight.speed = this.flySpeed
          if (!bat && target && this.flySpeed === 0) this.dir = s.x <= target.x ? 1 : -1
        }
        if (currentRoom && this.targetable) this.fire()
        break
      }
      case 'Helicopter': {
        if (!this.flight && !this.attack && (this.use || (!this.hostile && !!target)))
          this.startFlight(3, !this.hostile ? target ?? undefined : undefined)
        break
      }
      case 'Archer': {
        if (!this.state) this.state = 'wait'
        const was = this.state
        if (was === 'wait') {
          this.vulnerable = false
          if (this.use && target) {
            this.state = 'rise'
            this.dir = s.x < target.x ? 1 : -1
            this.playSound('skel_archer')
          }
          this.play('wait')
          archerDone = true
        } else if (was === 'rise') {
          this.vulnerable = true
          this.weaponReady = true
          if (this.event === 'riseend') this.state = 'stay1'
          else {
            this.play('rise')
            archerDone = true
          }
        } else if (was === 'stay1') {
          this.vulnerable = true
          if (!this.use && !this.attack) {
            this.state = 'down'
            this.playSound('skel_down')
            this.play('down')
            archerDone = true
          }
        } else if (was === 'down') {
          this.vulnerable = true
          if (this.event === 'downend') {
            this.state = 'wait'
            this.vulnerable = false
          }
          this.play('down')
          archerDone = true
        }
        break
      }
      case 'Spider': {
        const reset = this.phase < 0 && s.y < this.data.y
        if (reset) {
          s.y = this.data.y
          this.phase = 0
          this.dir = 3
        }
        if (this.phase === 0) {
          this.dir = 3
          if (
            !reset &&
            !!target &&
            target.y >= s.y &&
            Math.abs(target.x - s.x) <= s.width + target.width / 2 &&
            this.clearLine(s.x, s.y, target.x - s.x, target.y - target.height / 2 - s.y)
          ) {
            this.phase = 1
            this.playSound('spider')
          }
        } else if (this.phase > 0) {
          if (this.isOnGround(0) || s.y > 0x21f) this.phase = -1
        }
        if (this.phase > 0) this.dir = 3
        else if (this.phase < 0) this.dir = 2
        if (currentRoom && this.targetable) this.fire()
        break
      }
      case 'Frog': {
        if (currentRoom && this.targetable) this.fire()
        if (this.use) this.hopping = true
        else if (this.hopping && !this.attack && this.event === 'gobegin') {
          this.hopping = false
          if (currentRoom) this.playSound('frog')
        }
        moveSpeed = this.hopping ? 2 : 0
        break
      }
      case 'Snake': {
        moveSpeed = this.use && !this.attack ? 2 : 0
        break
      }
      case 'WoodArcher': {
        if (!this.attack && target) {
          const facing = s.x < target.x ? 1 : -1
          if (facing !== this.dir) this.turnAround()
        }
        break
      }
      case 'Dendroid': {
        if (currentRoom && this.targetable) this.fire()
        moveSpeed = 2
        break
      }
      case 'Orc':
      case 'Pikeman':
      case 'Skeleton': {
        moveSpeed = t === 'Skeleton' ? 3 : 2
        break
      }
      case 'Lepr': {
        if (!this.attack) {
          this.dir = target ? (s.x < target.x ? 1 : -1) : this.use ? -1 : 1
          this.phase = (this.phase + 1) % 160
          const offset = (this.phase + 40) % 160
          s.y = this.data.y - 20 + Math.floor(Math.min(offset, 160 - offset) / 2)
        }
        break
      }
      case '-bb-_Golem':
      case '-bb-_Golem2': {
        always = true
        break
      }
      case '-bb-_Knight': {
        const result = this.tickKnightPre(s, target)
        knightTakeoff = result.takeoff
        knightBlock = result.block
        knightLanded = result.landed
        skipAttack = result.skipAttack
        skipGravity = result.skipGravity
        skipPlay = result.skipPlay
        forcePlay = result.forcePlay
        break
      }
      case '-bb-_Triton': {
        if (this.triton()) tritonDone = true
        break
      }
      case '-bb-_Gribarus': {
        const live = !!this.playerTarget
        if (live) {
          if (this.event === 'end') this.phase = random(3)
          if (this.phase === 2 && this.shots.releaseSpores(this.sporeLimit))
            this.sporeLimit = 3 + random(5)
        }
        break
      }
    }

    if (this.nextAction < this.now) {
      this.use = !this.use
      this.nextAction = this.now + (3 + random(5)) * 1000
      this.cycleWeapon()
    }
    if (tritonDone) {
      this.applyEdges()
      return
    }
    if (t === '-bb-_Gribarus') {
      const live = !!this.playerTarget
      if (live && currentRoom && this.event === 'strikehit') this.fire()
      this.play(['stay1', 'stay2', 'explode'][this.phase])
      return
    }
    if (archerDone) {
      this.applyEdges()
      return
    }

    switch (t) {
      case '-bb-_Bee': {
        if (this.queenFlying && this.flight) {
          this.speed = 2
          this.fly()
        }
        canAttack = !this.queenFlying
        break
      }
      case 'Fly': {
        if (this.flight) {
          this.speed = this.flySpeed
          this.fly()
        }
        canAttack = false
        break
      }
      case 'Bee':
      case 'Bat': {
        const bat = t === 'Bat'
        if (!(bat && this.mode === -1 && this.perched) && this.flight && this.flight.speed > 0) {
          this.speed = this.flight.speed
          this.fly()
          if (!bat && target && !this.flight && this.flySpeed === 0)
            this.dir = s.x <= target.x ? 1 : -1
        }
        break
      }
      case 'Helicopter': {
        if (this.flight && !(this.attack && this.current === 0)) {
          this.speed = this.flight.speed
          const arrived = this.fly()
          if (arrived && !(!this.hostile && target)) this.use = false
        }
        if (target) {
          if (this.attack && this.current === 0)
            this.dir = s.x <= target.x ? 1 : -1
          else if (!this.flight) this.dir = s.x <= target.x ? 1 : -1
        }
        break
      }
      case 'Spider': {
        if (this.phase !== 0) s.y += 4 * this.phase
        this.speed = this.phase
        break
      }
      case 'Fish':
      case 'Zealot': {
        if (!this.attack) {
          const step = t === 'Fish' ? this.fishSpeed : 2
          if (!this.isWallAhead()) s.x += this.dir * step
          if (this.isWallAhead()) this.reverse()
          this.speed = step
        }
        break
      }
      case 'Frog':
      case 'Snake': {
        if (moveSpeed > 0 && !this.attack) this.walk(moveSpeed)
        break
      }
      case 'Dendroid':
      case 'Orc':
      case 'Pikeman':
      case 'Skeleton': {
        if (!this.attack) this.walk(moveSpeed)
        break
      }
      case '-bb-_Knight': {
        if (
          !knightTakeoff &&
          !knightBlock &&
          !knightLanded &&
          !this.falling &&
          this.jump > 0 &&
          !this.isWallAhead()
        )
          s.x += this.dir * 6
        break
      }
    }

    this.applyEdges()

    this.distance = this.distanceTo(this.goal)
    const slot = this.slots[this.current]
    const reach = this.attackRange
    if (t === 'Helicopter') canAttack = !!target && this.sees(target)
    if (direct.has(t)) canAttack = false
    if (this.goal && this.attack) {
      if (this.event === 'strikehit' && this.weaponReady) {
        this.fire()
        this.weaponReady = false
      }
      if (this.event === 'strikeend') {
        this.attack = ''
        if (this.usesGravity() && this.goal) {
          const desired = s.x < this.goal.x ? 1 : -1
          if (desired !== this.dir) this.turnAround()
        }
      }
    } else if (
      !skipAttack &&
      this.goal &&
      canAttack &&
      !this.jump &&
      !this.falling &&
      !this.climbing &&
      this.weaponReady &&
      (always || (this.distance < reach && this.sees(this.goal)))
    ) {
      if (this.usesGravity()) {
        const desired = s.x < this.goal.x ? 1 : -1
        if (desired !== this.dir) this.turnAround()
      }
      this.attack = 'strike' + (this.current + 1)
    }
    if (armed.has(t) && slot && slot.ready < this.now) this.weaponReady = true
    if (!skipGravity) this.baseGravity()
    if (this.falling) this.fallTicks = Math.min(33, this.fallTicks + 5)
    else this.fallTicks = 0
    if (skipPlay) return
    const variant = t === 'Fly' ? this.variants : this.current + 1
    const action = this.jump
      ? 'jump'
      : this.falling
        ? this.fallTicks < 33
          ? 'stay' + variant
          : 'fall'
        : (this.speed || this.flight ? 'go' : 'stay') + variant
    this.play(forcePlay ?? (this.attack || action))
  }
}
