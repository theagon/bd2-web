export type PadAction =
  | 'left'
  | 'right'
  | 'up'
  | 'down'
  | 'jump'
  | 'fire'
  | 'next'
  | 'map'
  | 'confirm'
  | 'back'

const BUTTONS: Partial<Record<PadAction, number[]>> = {
  up: [12],
  down: [13],
  left: [14],
  right: [15],
  jump: [0],
  confirm: [0],
  back: [1, 9],
  fire: [2, 7],
  next: [3, 4, 5],
  map: [8],
}

export class GamepadInput {
  private down = new Set<PadAction>()
  private pressed = new Set<PadAction>()
  private device = ''
  private waitingForNeutral = true
  private enabled = false

  setEnabled(enabled: boolean) {
    if (enabled !== this.enabled) {
      this.enabled = enabled
      this.reset()
    }
  }

  poll(pads: readonly (Gamepad | null)[], focused = true) {
    if (!this.enabled || !focused) {
      this.reset()
      return
    }

    const available = pads.filter(
      (pad): pad is Gamepad => pad !== null && pad.connected && pad.mapping === 'standard',
    )
    const pad =
      available.find((pad) => this.device === `${pad.index}:${pad.id}`) ?? available[0]

    if (!pad) {
      this.reset()
      return
    }

    const device = `${pad.index}:${pad.id}`
    if (device !== this.device) {
      this.reset()
      this.device = device
    }

    const next = new Set<PadAction>()
    for (const [action, indices] of Object.entries(BUTTONS) as [
      PadAction,
      number[],
    ][]) {
      if (indices.some((index) => pad.buttons[index]?.pressed || pad.buttons[index]?.value >= 0.5))
        next.add(action)
    }

    const axis = (index: number, negative: PadAction, positive: PadAction) => {
      const value = pad.axes[index] ?? 0
      if (value <= -(this.down.has(negative) ? 0.25 : 0.35)) next.add(negative)
      if (value >= (this.down.has(positive) ? 0.25 : 0.35)) next.add(positive)
    }
    axis(0, 'left', 'right')
    axis(1, 'up', 'down')

    this.pressed.clear()
    if (this.waitingForNeutral) {
      this.waitingForNeutral = next.size !== 0
      return
    }
    for (const action of next) if (!this.down.has(action)) this.pressed.add(action)
    this.down = next
  }

  isDown(action: PadAction) {
    return this.down.has(action)
  }

  wasPressed(action: PadAction) {
    return this.pressed.has(action)
  }

  get anyPressed() {
    return this.pressed.size !== 0
  }

  reset() {
    this.down.clear()
    this.pressed.clear()
    this.device = ''
    this.waitingForNeutral = true
  }
}
