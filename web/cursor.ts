export const CURSOR_FRAME_DELAY = 70
export const TICK_MS = 16

export class CursorAnimator {
  frame = 0
  private lastTick = -1
  private started = false

  constructor(
    readonly frames: number,
    readonly firstDelay = CURSOR_FRAME_DELAY,
  ) {}

  update(tick: number) {
    if (!this.started) {
      this.started = true
      this.frame = 0
      this.lastTick = tick
      return
    }
    const delay = this.frame === 0 ? this.firstDelay : CURSOR_FRAME_DELAY
    if ((tick - this.lastTick) * TICK_MS < delay) return
    this.lastTick = tick
    this.frame = (this.frame + 1) % this.frames
  }
}
