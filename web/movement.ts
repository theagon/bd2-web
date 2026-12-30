export type Rooms = Record<number, { grid: string[] }>
export type Level = { rooms: Rooms; start: number; player: [number, number]; head: boolean }

export function solid(cell: string | undefined) {
  return !!cell && '#B%$'.includes(cell)
}

export function water(cell: string | undefined) {
  return cell === '~'
}

export class Hero {
  room: number
  x: number
  y: number
  direction = 'right'
  ascent = 0
  slow = 0
  action = 'fall'
  ladder = false
  riding?: { x: number; y: number; width: number }
  platforms: { x: number; y: number; width: number }[] = []
  inWater = false
  private fallTicks = 0

  constructor(public level: Level) {
    this.room = level.start
    this.x = level.player[0]
    this.y = level.player[1]
  }

  private cell(x: number, y: number) {
    return this.level.rooms[this.room].grid[Math.floor(y / 16)]?.[Math.floor(x / 16)]
  }

  waterAt(x = this.x, y = this.y) {
    return water(this.cell(x, y))
  }

  private solidColumns(grid: string[], row: number) {
    for (let c = Math.floor((this.x - 10) / 16); c <= Math.floor((this.x + 10) / 16); c++) {
      if (solid(grid[row]?.[c])) return true
    }
    return false
  }

  private floor(y: number) {
    for (let c = Math.floor((this.x - 10) / 16); c <= Math.floor((this.x + 10) / 16); c++) {
      if (solid(this.cell(c * 16, y + 1)) && !solid(this.cell(c * 16, y - 15))) return true
    }
    const below = this.level.rooms[this.room + 80]
    if (y === 543 && below) {
      for (let c = Math.floor((this.x - 10) / 16); c <= Math.floor((this.x + 10) / 16); c++) {
        if (solid(below.grid[0]?.[c]) && !solid(this.cell(c * 16, y - 15))) return true
      }
    }
    return false
  }

  private blocked(dir: number) {
    let col = Math.trunc((this.x + dir * 10) / 16) + dir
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
    const walking = !this.ascent && !this.riding && this.floor(this.y)
    const last = Math.min(34, Math.trunc(this.y / 16) - (walking ? 1 : 0))
    const first = this.level.head
      ? Math.max(0, Math.trunc((this.y - 60) / 16))
      : Math.max(0, last)
    if (first > last) return false
    const grid = this.level.rooms[room].grid
    for (let row = first; row <= last; row++) if (solid(grid[row]?.[col])) return true
    return false
  }

  private snapToGround() {
    const first = Math.max(0, Math.trunc((this.x - 10) / 16))
    const last = Math.min(49, Math.trunc((this.x + 10) / 16))
    let probe = this.y
    while (probe >= 0) {
      const row = Math.trunc(probe / 16)
      let blocked = false
      for (let col = first; col <= last; col++) {
        if (solid(this.cell(col * 16, row * 16))) {
          blocked = true
          break
        }
      }
      if (!blocked) {
        this.y = probe
        return true
      }
      probe--
    }
    return false
  }

  private slope = 0
  private anchorX = 0
  private anchorY = 0
  private rung(x: number, y: number) {
    return 'HL%h'.includes(this.cell(x, y) || '.')
  }

  private ladderEntry(vertical: number) {
    const x = Math.floor(this.x / 16) * 16,
      y = Math.floor(this.y / 16) * 16
    if (this.rung(x, y) ? vertical !== -1 : vertical !== 1 || !this.rung(x, this.y + 1)) return
    let up = 0
    if (this.rung(x + 16, y - 16)) up = 1
    if (this.rung(x - 16, y - 16)) up = -1
    if (this.rung(x - 16, y + 32)) up = 1
    if (this.rung(x + 16, y + 32)) up = -1
    if (!up) return
    const anchorY = y + (vertical > 0 ? 16 : 0)
    const anchorX = x + 8 + (this.rung(x + 16, anchorY) ? 16 : 0) + (up < 0 ? -16 : 0)
    return { slope: up, anchorX, anchorY }
  }

  canClimb(vertical: -1 | 1) {
    if (this.ladder) return true
    return !this.ascent && !!(this.riding || this.floor(this.y)) && !!this.ladderEntry(vertical)
  }

  private enterLadder(vertical: number) {
    const entry = this.ladderEntry(vertical)
    if (!entry) return
    this.slope = entry.slope
    this.anchorX = entry.anchorX
    this.anchorY = entry.anchorY
    this.ladder = true
    this.riding = undefined
  }

  private reanchor() {
    // The original resets stair anchors to the wrapped hero position when the
    // screen changes, so the diagonal keeps following the hero in the new room.
    this.anchorX = this.x
    this.anchorY = this.y
  }

  private edges() {
    const { rooms } = this.level
    const dx = this.x < 0 ? -1 : this.x >= 800 ? 1 : 0
    if (dx && rooms[this.room + dx] && Math.floor(this.room / 80) === Math.floor((this.room + dx) / 80)) {
      this.room += dx
      this.x -= dx * 800
      this.reanchor()
    }
    this.x = Math.max(0, Math.min(799, this.x))
    const dy = this.y < 0 ? -1 : this.y >= 544 ? 1 : 0
    const neighbor = rooms[this.room + dy * 80]
    if (dy && neighbor) {
      const nextY = this.y - dy * 544
      if (dy > 0 && this.solidColumns(neighbor.grid, 0)) {
        this.y = 543
        return
      }
      if (dy < 0 && this.level.head) {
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
      this.room += dy * 80
      this.y = nextY
      this.reanchor()
    } else if (dy < 0) {
      this.ascent = 0
      this.y = 0
    } else if (dy > 0) {
      Object.assign(this, new Hero(this.level))
    }
  }

  tick(axis: number, jump: boolean, vertical = 0, attacking = false) {
    const slowed = this.slow > 0
    if (slowed) this.slow--
    if (attacking && !this.ascent && (this.ladder || this.riding || this.floor(this.y))) {
      axis = vertical = 0
      jump = false
    }
    const grounded = this.riding || this.floor(this.y)
    const climbing = this.ladder
    if (!climbing && grounded && !this.ascent) {
      if (vertical) this.enterLadder(vertical)
      if (jump && !this.ladder) {
        this.ascent = 288
        this.riding = undefined
      }
    }
    if (this.ladder) {
      this.fallTicks = 0
      const dx = climbing ? axis || -vertical * this.slope : 0
      if (dx) this.direction = dx > 0 ? 'right' : 'left'
      this.x += dx * (slowed ? 1 : 2)
      const dy = axis && climbing ? -axis * this.slope : vertical
      const next = this.anchorY - this.slope * (this.x - this.anchorX)
      if ((next - this.y) * dy > 0) this.y = next
      this.action = dx ? 'go1' : 'stay1'
      this.edges()
      this.ladder = [-12, 0, 12].some((d) => this.rung(this.x + d, this.y + 1))
      return
    }

    const riding = this.riding
    if (axis) this.direction = axis > 0 ? 'right' : 'left'
    if (axis && !this.blocked(axis)) this.x += axis * (slowed ? 1 : 3)
    this.riding = undefined
    if (!this.ascent && !riding && grounded) this.snapToGround()
    // Both positions still belong to the outgoing room. Resolve contact before
    // wrapping the rider, including when the lift crosses the upper edge.
    if (!this.ascent) {
      for (const p of this.platforms) {
        if (Math.abs(this.x - p.x) <= p.width / 2 + 8 && this.y >= p.y - 6 && this.y <= p.y + 1) {
          this.y = p.y - 1
          this.riding = p
          this.fallTicks = 0
          this.action = axis ? 'go1' : 'stay1'
          this.edges()
          return
        }
      }
    }
    this.edges()
    if (!this.ascent && !riding && grounded) this.snapToGround()
    if (this.ascent) {
      this.fallTicks = 0
      const step = slowed ? 4 : 8
      this.y = Math.trunc(this.y - (step * this.ascent) / 288)
      this.ascent = Math.max(0, this.ascent - step)
      const row = Math.trunc((this.y - 60) / 16)
      if (
        row >= 0 &&
        (this.level.head || row === 0) &&
        [-10, 0, 10].some((d) => solid(this.cell(this.x + d, row * 16)))
      )
        this.ascent = 0
      this.action = 'jump'
    } else {
      this.fallTicks += 5
      this.action = this.fallTicks < 33 ? 'stay1' : 'fall'
      for (let dy = -10; dy <= (slowed ? 3 : 5); dy++) {
        const y = this.y + dy
        if (y >= 0 && (y + 1) % 16 === 0 && this.floor(y)) {
          this.y = y
          this.fallTicks = 0
          this.action = axis ? 'go1' : 'stay1'
          return
        }
      }
      this.y += slowed ? 3 : 5
    }
    this.edges()
  }
}
