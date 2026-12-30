import { TICK_MS } from './cursor'

export type ClipFrame = [number, number, string]

export class TimelinePlayer {
  private sequence: ClipFrame[] = []
  private followUp: ClipFrame[] = []
  private index = 0
  private elapsed = 0

  play(sequence: ClipFrame[] | undefined, followUp?: ClipFrame[]) {
    this.sequence = sequence ?? []
    this.followUp = followUp ?? []
    this.index = 0
    this.elapsed = 0
  }

  advance() {
    if (!this.sequence.length) return
    const delay = Math.max(0, this.sequence[this.index]?.[1] ?? 0)
    this.elapsed += TICK_MS
    if (this.elapsed < delay) return
    this.elapsed = 0
    this.index++
    if (this.index >= this.sequence.length) {
      if (this.followUp.length) {
        this.sequence = this.followUp
        this.followUp = []
        this.index = 0
        return
      }
      this.index = 0
    }
  }

  get frame() {
    return this.sequence[this.index]?.[0] ?? 0
  }
}
