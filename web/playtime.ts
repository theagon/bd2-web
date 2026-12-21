// Count active time within one loaded episode, across pauses and room changes.
export class Playtime {
  private started = false
  private minute = 0
  private idle = 0
  private activeMs = 0

  get seconds() {
    return Math.floor(this.activeMs / 1000)
  }

  constructor(private emit: (name: string) => void) {}

  tick(delta: number, input: boolean) {
    if (input) {
      this.idle = 0
      if (!this.started) {
        this.started = true
        this.emit('play-start')
      }
    }
    if (!this.started || this.idle >= 30000) return
    const elapsed = Math.min(delta, 30000 - this.idle)
    this.idle += elapsed
    this.activeMs += elapsed
    this.minute += elapsed
    if (this.minute >= 60000) {
      this.minute -= 60000
      this.emit('play-minute')
    }
  }
}
