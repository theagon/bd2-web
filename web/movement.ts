export type Rooms = Record<number, {grid: string[]}>
export type Level = {rooms: Rooms, start: number, player: [number,number], head: boolean}

export function solid(cell: string | undefined) {
  return !!cell && '#B%$'.includes(cell)
}

export class Hero {
  room: number
  x: number
  y: number
  direction = 'right'
  ascent = 0
  action = 'fall'
  ladder = false
  riding?: {x:number,y:number,width:number}
  platforms: {x:number,y:number,width:number}[] = []

  constructor(public level: Level) {
    this.room = level.start
    this.x = level.player[0]
    this.y = level.player[1]
  }

  private cell(x: number,y: number) {
    return this.level.rooms[this.room].grid[Math.floor(y/16)]?.[Math.floor(x/16)]
  }

  private floor(y: number) {
    for (let c=Math.floor((this.x-10)/16); c<=Math.floor((this.x+10)/16); c++) {
      if (solid(this.cell(c*16,y+1)) && !solid(this.cell(c*16,y-15))) return true
    }
    return false
  }

  private blocked(x: number) {
    if (!this.level.head) return false
    for(let cy=this.y-60;cy<this.y-15;cy+=15) {
      if (solid(this.cell(x,cy))) return true
    }
    return false
  }

  private edges() {
    const {rooms} = this.level
    const dx = this.x < 0 ? -1 : this.x >= 800 ? 1 : 0
    if (dx && rooms[this.room+dx] && Math.floor(this.room/80)===Math.floor((this.room+dx)/80)) {
      this.room += dx
      this.x -= dx*800
    }
    this.x = Math.max(0, Math.min(799,this.x))
    const dy = this.y < 0 ? -1 : this.y >= 544 ? 1 : 0
    if (dy && rooms[this.room+dy*80]) {
      this.room += dy*80
      this.y -= dy*544
    } else if (dy < 0) {
      this.ascent = 0
      this.y = 0
    } else if (dy > 0) {
      Object.assign(this,new Hero(this.level))
    }
  }

  tick(axis: number, jump: boolean, vertical=0) {
    const isLadder = (x:number,y:number) => 'HL%'.includes(this.cell(x,y) || '.')
    if (jump && (this.riding || this.ladder || this.floor(this.y)) && !this.ascent) {
      this.ascent = 288
      this.ladder = false
    }
    this.riding=undefined
    if (!this.ascent && vertical && isLadder(this.x,this.y+(vertical>0?1:0))) this.ladder = true
    if (this.ladder) {
      const row = Math.floor((this.y+(vertical>0?1:0))/16)
      const cx = Math.floor(this.x/16)*16+8
      const next = (row+vertical)*16
      const dx = isLadder(cx+16,next) ? 1 : isLadder(cx-16,next) ? -1 : 0
      this.y += vertical*2
      this.x += vertical ? dx*2 : axis*2
      this.action = vertical || axis ? 'go1' : 'stay1'
      this.edges()
      this.ladder = [-12,0,12].some(d=>isLadder(this.x+d,this.y+1))
      return
    }

    if (axis) this.direction = axis > 0 ? 'right' : 'left'
    if (axis && !this.blocked(this.x+axis*13)) this.x += axis*3
    this.edges()
    if (this.ascent) {
      const next = this.y - Math.ceil(8*this.ascent/288)
      this.ascent -= 8
      if ((this.level.head || (next>=60 && next<76)) &&
          [-10,0,10].some(d=>solid(this.cell(this.x+d,next-60)))) {
        this.ascent = 0
      } else {
        this.y = next
      }
      this.action = 'jump'
    } else {
      this.action = 'fall'
      for (const p of this.platforms) {
        if (Math.abs(this.x-p.x)<=p.width/2+8 && this.y>=p.y-6 && this.y<=p.y+1) {
          this.y=p.y-1
          this.riding=p
          this.action=axis?'go1':'stay1'
          return
        }
      }
      for (let dy=-15;dy<=5;dy++) {
        const y=this.y+dy
        if ((y+1)%16===0 && this.floor(y)) {
          this.y=y
          this.action=axis?'go1':'stay1'
          return
        }
      }
      this.y+=5
    }
    this.edges()
  }
}
