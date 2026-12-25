import type Phaser from 'phaser'
import type { World, Enemy } from './world'
import { random, Projectiles, type Body, type Shooter } from './weapons'

type Wall = (x: number, y: number) => boolean
export interface MonsterBody {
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
const shooters = new Set(['Lepr', 'Archer', 'Zealot', 'WoodArcher', 'Helicopter'])
const sign = (n: number) => (n < 0 ? -1 : 1)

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
  private use = false
  private flight?: { x: number; y: number; fromX: number; fromY: number; speed: number }
  private jump = 0
  private falling = false
  private guard = 0
  private state = ''
  private phase = 0
  private sporeLimit = 3 + random(5)
  private wasHit = false
  private destination = 2
  private pad = 2
  private attack = ''
  private clock = 0
  private frame = 0
  private motion = ''
  private alarmSpeed = 4 + random(2)
  private fishSpeed = 2 + random(2)
  private variants = 1 + random(2)
  private event = ''
  private speed = 0
  private aim = false
  private goal: Body | null = null
  private distance = 0
  private now = 0
  private originX = 0
  private nextReverse = 0
  private climbing = 0
  private hopping = true
  private perched = false
  private vulnerable = true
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
    this.vulnerable = !['Ghost', 'Fly', 'Archer'].includes(this.type)
  }
  setBody(body: MonsterBody) {
    this.body = body
  }
  get targetable() {
    return this.vulnerable && this.data.hp > 0
  }
  damage(power: number) {
    if (!this.targetable) return
    this.wasHit = true
    if (this.type === '-bb-_Knight') {
      if (this.guard > this.now) power /= 10
      if (!this.jump && !this.falling && !this.attack) this.guard = this.now + 1000
    }
    this.data.hp -= power
  }
  private play(name: string) {
    const timeline = this.world.clips[this.type].timeline
    const side = this.dir > 0 ? 'right' : 'left'
    const key = [name + side, name + 'left', 'stay1' + side, 'stay1left', 'stay0left'].find(
      (k) => timeline[k],
    )!
    const sequence = timeline[key]
    this.event = ''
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
        this.event = sequence[this.frame][2]
        if (!this.frame && this.attack) this.attack = ''
      }
    }
    this.body.setFrame(sequence[this.frame][0])
  }
  private fire(i = this.current) {
    const s = this.slots[i]
    if (!this.goal || !s || this.now < s.ready) return false
    const a = this.aim
      ? (Math.atan2(this.goal.y - this.body.y, this.goal.x - this.body.x) * 180) / Math.PI
      : undefined
    return this.shots.fire(this, s, s.weapon, s.level, a)
  }
  private clearLine(x: number, y: number, dx: number, dy: number) {
    const len = Math.trunc(Math.hypot(dx, dy))
    for (let i = 0; i < len; i += 4) {
      const row = y + Math.trunc((i * dy) / len)
      if (row < 0 || this.wall(x + Math.trunc((i * dx) / len), row)) return false
    }
    return true
  }
  private visible() {
    const t = this.goal
    if (!t) return false
    const { x, y, height } = this.body
    const dx = t.x - x,
      dy = t.y - t.height / 2 - (y - height / 2)
    if (!this.aim && (dx * this.dir < -t.width / 2 || Math.abs(dy) > (height + t.height) / 2)) return false
    return this.clearLine(x, y - height / 2, dx, dy)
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
            this.wall(i * 16, j * 16) ||
            '~=-wL'.includes(this.cell(i * 16, j * 16))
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
    for (let i = 0; i < 100; i++) {
      const x = target ? target.x + random(10) - 5 : 50 + random(700)
      const y = target ? target.y + random(10) - 5 : 50 + random(444)
      if (this.wall(x, y) || x === s.x || y === s.y) continue
      this.flight = { x, y, fromX: s.x, fromY: s.y, speed }
      this.dir = sign(x - s.x)
      return
    }
  }
  private fly() {
    const f = this.flight,
      s = this.body
    if (!f) return
    const dx = f.x - f.fromX,
      dy = f.y - f.fromY
    if (Math.abs(dx) > Math.abs(dy)) {
      s.x += sign(dx) * f.speed
      s.y = Math.trunc(f.fromY + ((s.x - f.fromX) * dy) / dx)
    } else {
      s.y += sign(dy) * f.speed
      s.x = Math.trunc(f.fromX + ((s.y - f.fromY) * dx) / dy)
    }
    if ((s.x - f.x) * dx >= 0 || (s.y - f.y) * dy >= 0 || s.x === f.fromX || s.y === f.fromY) {
      this.flight = undefined
      this.use = false
    }
  }
  private reverse() {
    if (this.now < this.nextReverse) return
    this.dir *= -1
    this.nextReverse = this.now + 500
  }
  private walk(speed: number) {
    const s = this.body,
      x = s.x + this.dir * 16
    const agile = this.type === 'Orc' || this.type === 'Skeleton'
    if (!speed) return
    this.speed = speed
    if (agile) {
      const ladder = (dy: number) => 'HL%'.includes(this.cell(x, s.y + dy))
      if (!this.climbing && this.use && !(this.aim && this.visible())) {
        if (ladder(-16)) this.climbing = -1
        else if (ladder(16)) this.climbing = 1
      }
      if (this.climbing) {
        s.x += this.dir * speed
        s.y += this.climbing * speed
        if (!ladder(16 * this.climbing) && !'HL%'.includes(this.cell(s.x, s.y + 1))) this.climbing = 0
        return
      }
    }
    if (this.jump || this.falling) {
      if (!this.wall(x, s.y - 16)) s.x += this.dir * speed
      this.vertical(160)
      return
    }
    const blocked = x < 0 || x >= 800 || this.wall(x, s.y - 16)
    const gap = !this.wall(x, s.y + 17) && !this.wall(x, s.y + 1)
    if (blocked || gap) {
      if (
        agile &&
        this.use &&
        x > 16 &&
        x < 784 &&
        !this.wall(x, s.y - 64) &&
        (blocked || this.type === 'Orc')
      )
        this.jump = 160
      else if (
        agile &&
        this.use &&
        gap &&
        Array.from({ length: 34 }, (_, i) => this.wall(x, s.y + 16 * i)).some(Boolean)
      )
        this.falling = true
      else this.reverse()
      return
    }
    s.x += this.dir * speed
    if (!this.wall(s.x, s.y + 1)) this.falling = true
  }
  private vertical(budget: number) {
    const s = this.body
    if (this.jump > 0) {
      s.y -= Math.ceil((8 * this.jump) / budget)
      this.jump = Math.max(0, this.jump - 8)
      if (!this.jump) this.falling = true
    } else if (this.falling) {
      for (let i = 0; i < 5; i++) {
        if (this.wall(s.x, s.y + 1) && !this.wall(s.x, s.y - 15)) {
          this.falling = false
          break
        }
        s.y++
      }
      if (s.y >= 544) {
        s.y = this.data.y
        this.falling = false
      }
    }
  }
  private knight() {
    const s = this.body
    if (this.guard > this.now) {
      if (this.goal) this.dir = sign(this.goal.x - s.x)
      this.fire(1)
      this.play('block')
      return true
    }
    if (!this.falling && !this.jump && this.goal && this.use && !this.attack && this.distance > 55) {
      this.dir = sign(this.goal.x - s.x)
      this.jump = knightJump(this.distance)
      this.use = false
    }
    if (!this.jump && !this.falling) return false
    if (!this.wall(s.x + this.dir * 16, s.y - 16)) s.x = Math.max(0, Math.min(799, s.x + 6 * this.dir))
    this.play(this.falling ? 'jump2' : this.jump >= 150 ? 'jump0' : 'jump1')
    this.fire(1)
    this.vertical(160)
    if (!this.jump && !this.falling) {
      this.guard = this.now + 1000
      this.fire(0)
    }
    return true
  }
  private triton() {
    const s = this.body
    if (this.pad !== this.destination) {
      this.fire(0)
      const len = 240 * Math.abs(this.pad - this.destination)
      s.x += this.dir * 3
      const p = Math.min(1, Math.abs(s.x - this.originX) / len)
      s.y = Math.trunc(this.data.y - (this.data.y - 40 - s.height) * Math.sqrt(2 * Math.min(p, 1 - p)))
      this.play(p <= 0.5 ? 'jump_start' : 'jump')
      if (p === 1) this.pad = this.destination
      return true
    }
    if (this.goal) this.dir = sign(this.goal.x - s.x)
    if (this.goal && this.wasHit && !this.attack && this.slots[1].ready <= this.now && this.distance > s.width / 4) {
      this.fire(1)
      const d = this.distance
      this.destination = (this.pad + 1 + random(2)) % 3
      if (Math.abs(d - 480) < 32) this.destination = this.pad ? 0 : 2
      else if (Math.abs(d - 240) < 32) this.destination = this.pad === 1 ? 1 + this.dir : 1
      this.dir = sign(this.destination - this.pad)
      this.originX = s.x
    }
    this.wasHit = false
    return false
  }
  private ghost(pin: boolean) {
    if (!this.state) this.state = 'empty'
    if (this.state === 'empty' && this.use) this.state = 'eye_rise'
    if (this.event === 'end_eye_rise') this.state = 'eye_look'
    if (this.event === 'seek' && !pin && this.visible()) this.state = 'rise'
    if (this.event === 'end_eye_look' && this.state === 'eye_look' && ++this.phase >= 2)
      this.state = 'eye_down'
    if (this.event === 'end_rise') {
      this.playSound('ghost')
      this.state = 'go1'
      this.startFlight(3, this.goal ?? undefined)
    }
    if (this.state === 'go1') {
      this.fly()
      this.fire()
      if (!this.flight) this.state = 'down'
    }
    if (this.event === 'end_down' || this.event === 'end_eye_down') {
      this.state = 'empty'
      this.phase = 0
      this.use = false
      this.body.setPosition(50 + random(700), 50 + random(444))
    }
    this.play(this.state)
  }
  tick(target: Body | null, alarm: boolean, pin: boolean) {
    const s = this.body,
      t = this.type
    this.goal = target
    this.now = this.shots.now
    this.speed = 0
    this.distance = target ? Math.hypot(target.x - s.x, target.y - s.y) : 0
    if (this.now >= this.nextAction) {
      this.nextAction = this.now + (t === 'Ghost' ? random(10000) : (3 + random(5)) * 1000)
      this.use = !this.use
      if (!this.attack) this.current = (this.current + 1) % this.slots.length
    }
    if (!target && this.attack) this.attack = ''
    this.aim = aimed.has(t)
    let canAttack = !!target,
      always = false
    switch (t) {
      case 'Fly':
      case 'Bee':
      case 'Bat':
      case 'Helicopter':
      case '-bb-_Bee': {
        const angry = (t === 'Bee' || t === 'Bat') && !!target && (this.distance < 200 || (alarm && !pin))
        if (t === 'Bat' && target && this.expires !== Infinity && !this.phase) {
          this.phase = 1
          this.flight = {
            x: target.x + (target.x === s.x ? 1 : 0),
            y: target.y + (target.y === s.y ? 1 : 0),
            fromX: s.x,
            fromY: s.y,
            speed: this.alarmSpeed,
          }
          this.playSound('bat')
        }
        if (t === 'Bat' && !angry && !this.flight && (s.y <= s.height || this.wall(s.x, s.y - s.height - 1)))
          this.perched = true
        if (angry && this.perched) {
          this.perched = false
          this.playSound('bat')
        }
        if (angry && (!this.flight || this.flight.speed <= 2))
          this.startFlight(t === 'Bat' ? this.alarmSpeed : 5, pin ? undefined : target)
        else if (t === 'Bat' && !this.flight && !this.perched) this.startFlight(2)
        else if (!this.flight && !this.perched && this.use && !this.attack)
          this.startFlight(t === 'Helicopter' ? 3 : 2)
        this.fly()
        if (!this.flight && target) this.dir = sign(target.x - s.x)
        canAttack = !!target && (t === 'Helicopter' || (t === '-bb-_Bee' && !this.flight))
        if (t === '-bb-_Bee' && !this.attack) {
          this.current = this.distance > s.width / 4 ? 1 : 0
          this.aim = this.current === 1
        }
        break
      }
      case 'Ghost':
        this.ghost(pin)
        return
      case 'Archer':
        if (!this.state) this.state = 'wait'
        if (this.state === 'wait' && this.use && target) {
          this.state = 'rise'
          this.dir = sign(target.x - s.x)
          this.playSound('skel_archer')
        }
        if (this.event === 'riseend') this.state = 'stay1'
        if (this.state === 'stay1' && !this.use && !this.attack) {
          this.state = 'down'
          this.playSound('skel_down')
        }
        if (this.event === 'downend') this.state = 'wait'
        this.vulnerable = this.state !== 'wait'
        if (this.state !== 'stay1') {
          this.play(this.state)
          return
        }
        break
      case 'Spider':
        if (
          !this.phase &&
          !!target &&
          target.y >= s.y &&
          Math.abs(target.x - s.x) <= s.width + target.width / 2 &&
          this.clearLine(s.x, s.y, target.x - s.x, target.y - target.height / 2 - s.y)
        ) {
          this.phase = 1
          this.playSound('spider')
        }
        if (this.phase > 0 && (this.wall(s.x, s.y + 1) || s.y >= 544)) this.phase = -1
        s.y += 4 * this.phase
        if (s.y < this.data.y) {
          s.y = this.data.y
          this.phase = 0
        }
        this.speed = this.phase
        break
      case 'Fish':
      case 'Zealot':
        if (!this.attack) {
          const x = s.x + this.dir * (t === 'Fish' ? this.fishSpeed : 2)
          if (x < 8 || x >= 792 || this.wall(x + this.dir * 16, s.y - 8)) this.reverse()
          else s.x = x
          this.speed = this.fishSpeed
        }
        break
      case 'Lepr':
        if (!this.attack) {
          if (target) this.dir = sign(target.x - s.x)
          // CTLepr starts halfway between the two turn points, moving down.
          this.phase = (this.phase + 1) % 160
          const offset = (this.phase + 40) % 160
          s.y = this.data.y - 20 + Math.floor(Math.min(offset, 160 - offset) / 2)
        }
        break
      case 'Frog':
        if (this.use) this.hopping = true
        else if (this.hopping && this.event === 'gobegin') {
          this.hopping = false
          if (target) this.playSound('frog')
        }
        if (this.hopping) this.walk(2)
        break
      case 'Snake':
        if (this.use && !this.attack) this.walk(2)
        break
      case 'WoodArcher':
        if (!this.attack && target) this.dir = sign(target.x - s.x)
        break
      case 'Dendroid':
      case 'Orc':
      case 'Pikeman':
      case 'Skeleton':
        if (!this.attack) this.walk(t === 'Skeleton' ? 3 : 2)
        break
      case '-bb-_Golem':
      case '-bb-_Golem2':
        always = true
        break
      case '-bb-_Knight':
        this.current = 0
        if (this.knight()) return
        break
      case '-bb-_Triton':
        this.current = 0
        if (this.triton()) return
        break
      case '-bb-_Gribarus':
        if (this.event === 'end') this.phase = random(3)
        if (this.goal && this.phase === 2 && this.shots.releaseSpores(this.sporeLimit))
          this.sporeLimit = 3 + random(5)
        if (this.event === 'strikehit') this.fire()
        this.play(['stay1', 'stay2', 'explode'][this.phase])
        return
    }
    if (direct.has(t)) {
      this.fire()
      canAttack = false
    }
    const slot = this.slots[this.current]
    const range = this.world.arsenal[slot.weapon].levels[0].range
    const reach = shooters.has(t) || this.aim ? range * 0.8 : s.width / 4
    if (t === 'Helicopter') {
      const view = this.dir === 1 ? 30 : 150
      canAttack =
        !!target &&
        (this.distance < 50 ||
        [target.y, target.y - 60].some((y) => {
          const a = (Math.atan2(y - s.y + s.height / 2, target.x - s.x) * 180) / Math.PI
          return a >= view - 15 && a < view + 15
        }))
    }
    if (this.goal && this.attack) {
      if (this.event === 'strikehit') {
        this.fire()
        if (t === '-bb-_Golem2' && this.current === 1) this.current = 0
      }
      if (this.event === 'strikeend') this.attack = ''
    } else if (
      this.goal &&
      canAttack &&
      !this.jump &&
      !this.falling &&
      slot.ready <= this.now &&
      (always || (this.distance < reach && this.visible()))
    ) {
      if (!always && target) this.dir = sign(target.x - s.x)
      this.attack = 'strike' + (this.current + 1)
    }
    const variant = t === 'Fly' ? this.variants : this.current + 1
    const action = this.jump
      ? 'jump'
      : this.falling
        ? 'fall'
        : (this.speed || this.flight ? 'go' : 'stay') + variant
    this.play(this.attack || action)
  }
}
