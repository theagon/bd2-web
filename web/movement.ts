export type Rooms = Record<number, { grid: string[]; water?: Record<number, number> }>
export type Level = { rooms: Rooms; start: number; player: [number, number]; head: boolean }
export type Platform = { x: number; y: number; width: number; height: number }

export function solid(cell: string | undefined) {
  return !!cell && '#B%$'.includes(cell)
}

export function water(cell: string | undefined) {
  return !!cell && '~=-$'.includes(cell)
}

export function cellWater(
  grid: string[],
  map: Record<number, number> | undefined,
  row: number,
  column: number,
) {
  const index = row * 50 + column
  if (map && Object.prototype.hasOwnProperty.call(map, index)) return map[index] !== 0
  return water(grid[row]?.[column])
}

type MoveState = 'idle' | 'grounded' | 'falling' | 'jumping' | 'stairs'
type ActiveState = Exclude<MoveState, 'idle'>

const HERO_HALF = 10

function emptyRoom() {
  return {
    grid: Array.from({ length: 35 }, () => '.'.repeat(50)),
    clear: 0,
    hazards: {},
    items: [],
    hiddenItems: [],
    enemies: [],
    messages: [],
    layers: [],
    background: '',
    ambient: [255, 255, 255],
    mode: 1,
    lights: [],
  }
}

export class Hero {
  room: number
  x: number
  y: number
  direction = 'right'
  ascent = 0
  slow = 0
  action = 'stay1'
  ladder = false
  riding?: Platform
  platforms: Platform[] = []
  inWater = false
  private state: MoveState = 'grounded'
  private stateBeforeIdle: ActiveState = 'grounded'
  private fallTicks = 0
  private idleVariant = 0
  private slope = 0
  private anchorX = 0
  private anchorY = 0
  private previousX: number
  private previousY: number
  private liftOffsetX = 0
  private liftOffsetY = 0
  private previousLiftOffsetX = 0
  private previousLiftOffsetY = 0

  constructor(public level: Level) {
    this.room = level.start
    this.x = level.player[0]
    this.y = level.player[1]
    this.previousX = this.x
    this.previousY = this.y
  }

  private cell(x: number, y: number) {
    return this.level.rooms[this.room].grid[Math.floor(y / 16)]?.[Math.floor(x / 16)]
  }

  waterAt(x = this.x, y = this.y) {
    const room = this.level.rooms[this.room]
    return cellWater(
      room.grid,
      room.water,
      Math.max(0, Math.min(34, Math.floor(y / 16))),
      Math.max(0, Math.min(49, Math.floor(x / 16))),
    )
  }

  get falling() {
    return this.state === 'falling'
  }

  revive() {
    this.state = 'grounded'
    this.stateBeforeIdle = 'grounded'
    this.ascent = 0
    this.ladder = false
  }

  resetAt(room: number, x: number, y: number) {
    this.room = room
    this.x = x
    this.y = y
    this.ascent = 0
    this.slow = 0
    this.ladder = false
    this.riding = undefined
    this.inWater = false
    this.state = 'grounded'
    this.stateBeforeIdle = 'grounded'
    this.fallTicks = 0
    this.action = 'stay1'
    this.previousX = x
    this.previousY = y
    this.liftOffsetX = 0
    this.liftOffsetY = 0
    this.previousLiftOffsetX = 0
    this.previousLiftOffsetY = 0
  }

  private solidColumns(grid: string[], row: number) {
    for (let c = Math.floor((this.x - HERO_HALF) / 16); c <= Math.floor((this.x + HERO_HALF) / 16); c++) {
      if (solid(grid[row]?.[c])) return true
    }
    return false
  }

  private isOnGround() {
    const footRow = Math.trunc((this.y + 1) / 16)
    if (footRow >= 35) return false
    const row = Math.min(34, Math.max(0, footRow))
    const rowAbove = Math.min(34, Math.max(0, footRow - 1))
    const first = Math.max(0, Math.floor((this.x - HERO_HALF) / 16))
    const last = Math.min(49, Math.floor((this.x + HERO_HALF) / 16))
    const grid = this.level.rooms[this.room].grid
    for (let c = first; c <= last; c++) {
      if (solid(grid[row]?.[c]) && !solid(grid[rowAbove]?.[c])) return true
    }
    if (this.y === 543) {
      const below = this.level.rooms[this.room + 80]
      if (below) {
        for (let c = first; c <= last; c++) {
          if (solid(below.grid[0]?.[c]) && !solid(grid[33]?.[c])) return true
        }
      }
    }
    return false
  }

  private snapToGround() {
    const first = Math.max(0, Math.trunc((this.x - HERO_HALF) / 16))
    const last = Math.min(49, Math.trunc((this.x + HERO_HALF) / 16))
    let probe = this.y
    const grid = this.level.rooms[this.room].grid
    while (probe >= 0) {
      const row = Math.trunc(probe / 16)
      let blocked = false
      for (let col = first; col <= last; col++) {
        if (solid(grid[row]?.[col])) {
          blocked = true
          break
        }
      }
      if (!blocked) {
        if (this.state === 'falling' && this.y - probe > 10) return false
        this.y = probe
        return true
      }
      probe--
    }
    return false
  }

  private findLiftUnder() {
    const left = this.x - HERO_HALF
    const right = this.x + HERO_HALF
    const feetY = this.y
    for (const p of this.platforms) {
      const liftLeft = Math.trunc(p.x - p.width / 2)
      const liftRight = Math.trunc(p.x + p.width / 2)
      const top = Math.trunc(p.y)
      const bottom = Math.trunc(p.height + p.y)
      if (
        Math.min(liftRight, right) - Math.max(liftLeft, left) >= 0 &&
        top <= feetY &&
        feetY < bottom
      )
        return p
    }
    return undefined
  }

  private updateLiftOffsets() {
    if (!this.riding) return
    this.liftOffsetX = Math.trunc(this.riding.x - this.x)
    this.liftOffsetY = Math.trunc(this.riding.y - this.y)
  }

  private attachToLift(p: Platform) {
    const top = Math.trunc(p.y)
    const bottom = Math.trunc(p.height + p.y)
    let feet = this.y
    while (top + 1 <= feet && feet < bottom) feet--
    this.y = feet
    this.riding = p
    this.updateLiftOffsets()
  }

  private blocked(dir: number) {
    let col = Math.trunc((this.x + dir * HERO_HALF) / 16) + dir
    let room = this.room
    if (col < 0 || col > 49) {
      const neighbor = this.room + dir
      if (
        this.level.rooms[neighbor] &&
        Math.floor(this.room / 80) === Math.floor(neighbor / 80)
      ) {
        room = neighbor
        col = col < 0 ? col + 50 : col - 50
      }
    }
    col = Math.max(0, Math.min(49, col))
    const walking = this.state === 'grounded' && !this.riding
    const last = Math.min(34, Math.trunc(this.y / 16) - (walking ? 1 : 0))
    const first = this.level.head
      ? Math.max(0, Math.trunc((this.y - 60) / 16))
      : Math.max(0, last)
    if (first > last) return false
    const grid = this.level.rooms[room].grid
    for (let row = first; row <= last; row++) if (solid(grid[row]?.[col])) return true
    return false
  }

  private rung(x: number, y: number) {
    return 'HL%h'.includes(this.cell(x, y) || '.')
  }

  private ladderEntry(vertical: number) {
    const x = Math.floor(this.x / 16) * 16,
      y = Math.floor(this.y / 16) * 16
    if (this.rung(x, y) ? vertical !== -1 : vertical !== 1 || !this.rung(x, this.y + 1)) return false
    let up = 0
    if (this.rung(x + 16, y - 16)) up = 1
    if (this.rung(x - 16, y - 16)) up = -1
    if (this.rung(x - 16, y + 32)) up = 1
    if (this.rung(x + 16, y + 32)) up = -1
    if (!up) return false
    const anchorY = y + (vertical > 0 ? 16 : 0)
    const anchorX = x + 8 + (this.rung(x + 16, anchorY) ? 16 : 0) + (up < 0 ? -16 : 0)
    return { slope: up, anchorX, anchorY }
  }

  canClimb(vertical: -1 | 1) {
    const state = this.state === 'idle' ? this.stateBeforeIdle : this.state
    return state === 'stairs' || (state === 'grounded' && !!this.ladderEntry(vertical))
  }

  private enterLadder(vertical: number) {
    const entry = this.ladderEntry(vertical)
    if (!entry) return false
    this.slope = entry.slope
    this.anchorX = entry.anchorX
    this.anchorY = entry.anchorY
    this.ladder = true
    this.riding = undefined
    return true
  }

  private reanchor() {
    // The original resets stair anchors to the wrapped hero position when the
    // screen changes, so the diagonal keeps following the hero in the new room.
    this.anchorX = this.x
    this.anchorY = this.y
  }

  private ensureRoom(id: number) {
    if (!this.level.rooms[id]) {
      this.level.rooms[id] = emptyRoom() as Rooms[number]
    }
    return this.level.rooms[id]
  }

  private edges() {
    const { rooms } = this.level
    const dx = this.x < 0 ? -1 : this.x >= 800 ? 1 : 0
    if (dx) {
      const neighbor = this.room + dx
      if (!rooms[neighbor] || Math.floor(this.room / 80) !== Math.floor(neighbor / 80)) {
        this.ensureRoom(neighbor)
      }
      this.room = neighbor
      this.x -= dx * 800
      this.reanchor()
      if (this.riding) this.updateLiftOffsets()
    }
    const dy = this.y < 0 ? -1 : this.y >= 544 ? 1 : 0
    const neighborId = this.room + dy * 80
    const neighbor = rooms[neighborId]
    if (dy) {
      if (neighbor) {
        const nextY = this.y - dy * 544
        if (dy > 0 && !this.ladder && this.solidColumns(neighbor.grid, 0)) {
          this.y = 543
          if (this.state === 'falling') this.state = 'grounded'
          return
        }
        if (dy < 0 && !this.ladder && this.level.head) {
          const first = Math.max(0, Math.trunc((nextY - 60) / 16))
          const last = Math.trunc(nextY / 16)
          let blocked = false
          for (let row = first; row <= last; row++) {
            if (this.solidColumns(neighbor.grid, row)) blocked = true
          }
          if (blocked) {
            this.ascent = 0
            this.y = 0
            return
          }
        }
      } else {
        this.ensureRoom(neighborId)
      }
      this.room = neighborId
      this.y -= dy * 544
      this.reanchor()
      if (this.riding) this.updateLiftOffsets()
    }
  }

  private idleVariantForTick() {
    if (this.idleVariant === 0) {
      if (Math.floor(Math.random() * 32768) % 100 < 2) {
        this.idleVariant = (Math.floor(Math.random() * 32768) & 1) + 1
      }
    }
    return this.idleVariant
  }

  private chooseAction() {
    switch (this.state) {
      case 'idle':
        return this.idleVariant ? `bonus${this.idleVariant}` : 'stay1'
      case 'falling':
        return this.fallTicks < 33 ? 'stay1' : 'fall'
      case 'jumping':
        return 'jump'
      default:
        return 'go1'
    }
  }

  tick(axis: number, jump: boolean, vertical = 0, attacking = false) {
    const slowed = this.slow > 0
    if (slowed) this.slow--
    const step = slowed ? 1 : 3
    const stairStep = slowed ? 1 : 2
    const fall = slowed ? 3 : 5
    const decel = slowed ? 4 : 8

    if (this.state === 'idle') this.state = this.stateBeforeIdle
    if (this.state !== 'stairs') this.ladder = false
    const wasClimbing = this.state === 'stairs'

    if (attacking && (this.state === 'grounded' || this.state === 'stairs')) {
      axis = 0
      vertical = 0
      jump = false
    }

    let enteredStairs = false
    if (this.state === 'grounded') {
      if (!attacking) {
        if (jump) {
          this.state = 'jumping'
          this.ascent = 288
          this.riding = undefined
        }
        if (vertical && this.enterLadder(vertical)) {
          this.state = 'stairs'
          enteredStairs = true
        }
      }
      if (this.state === 'grounded' || this.state === 'jumping') {
        if (axis) this.direction = axis > 0 ? 'right' : 'left'
        if (axis && !this.blocked(axis)) {
          this.x += axis * step
          if (this.riding) this.liftOffsetX -= axis * step
        }
      }
    } else if (this.state === 'falling' || this.state === 'jumping') {
      if (axis) this.direction = axis > 0 ? 'right' : 'left'
      if (axis && !this.blocked(axis)) {
        this.x += axis * step
        if (this.riding) this.liftOffsetX -= axis * step
      }
    }

    if (this.state === 'stairs') {
      const dx = wasClimbing ? axis || -vertical * this.slope : 0
      if (dx) this.direction = dx > 0 ? 'right' : 'left'
      this.x += dx * stairStep
      const dy = wasClimbing && axis ? -axis * this.slope : vertical
      const next = this.anchorY - this.slope * (this.x - this.anchorX)
      if ((next - this.y) * dy > 0) this.y = next
      if (!wasClimbing && !enteredStairs) this.ladder = true
    } else if (this.state === 'grounded') {
      const liftHere = this.findLiftUnder()
      if (!this.riding) this.snapToGround()
      const grounded = this.isOnGround()
      if ((!grounded && !this.riding) || (this.riding && !liftHere)) {
        this.state = 'falling'
        this.riding = undefined
      }
    } else if (this.state === 'falling') {
      const liftHere = this.findLiftUnder()
      this.y += fall
      if (this.isOnGround()) {
        if (this.snapToGround()) this.state = 'grounded'
      }
      if (liftHere) {
        this.attachToLift(liftHere)
        this.state = 'grounded'
      }
    } else if (this.state === 'jumping') {
      this.y = Math.trunc(this.y - (decel * this.ascent) / 288)
      this.ascent = Math.max(0, this.ascent - decel)
      const row = Math.trunc((this.y - 60) / 16)
      const headBlocked =
        row >= 0 &&
        (this.level.head || row === 0) &&
        [-10, 0, 10].some((d) => solid(this.cell(this.x + d, row * 16)))
      if (headBlocked) this.ascent = 0
      if (this.ascent <= 0 || headBlocked) this.state = 'falling'
    }

    this.fallTicks = this.state === 'falling' ? this.fallTicks + 5 : 0

    this.edges()

    if (this.state === 'stairs') {
      this.ladder = [-12, 0, 12].some((d) => this.rung(this.x + d, this.y + 1))
      if (!this.ladder) this.state = 'grounded'
    }

    const liftStill =
      !!this.riding &&
      this.liftOffsetX === this.previousLiftOffsetX &&
      this.liftOffsetY === this.previousLiftOffsetY
    const unchanged = this.x === this.previousX && this.y === this.previousY
    if (liftStill || unchanged) {
      this.stateBeforeIdle = this.state as ActiveState
      this.state = 'idle'
      this.idleVariantForTick()
    }

    this.action = this.chooseAction()
    this.previousX = this.x
    this.previousY = this.y
    this.previousLiftOffsetX = this.liftOffsetX
    this.previousLiftOffsetY = this.liftOffsetY
  }
}
