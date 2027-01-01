// A gesture may cross multiple actions before the next simulation tick.
// Only a completed tap can outlive its pointer. Cancellation drops that finger's entire gesture.
export class Touches<Action extends string> {
  readonly active = new Map<number, Action>()
  private pending = new Map<number, Set<Action>>()
  private completed = new Set<Action>()

  press(id: number, action: Action, buffer = true) {
    this.active.set(id, action)
    if (!buffer) return
    const taps = this.pending.get(id) ?? new Set<Action>()
    taps.add(action)
    this.pending.set(id, taps)
  }

  tap(action: Action) {
    this.completed.add(action)
  }

  release(id: number, cancelled: boolean) {
    if (!cancelled) {
      for (const action of this.pending.get(id) ?? []) this.completed.add(action)
    }
    this.pending.delete(id)
    return this.active.delete(id)
  }

  held(action: Action) {
    if (this.completed.has(action)) return true
    for (const value of this.active.values()) if (value === action) return true
    for (const taps of this.pending.values()) if (taps.has(action)) return true
    return false
  }

  finishTick() {
    this.pending.clear()
    this.completed.clear()
  }

  clear() {
    this.active.clear()
    this.finishTick()
  }
}
