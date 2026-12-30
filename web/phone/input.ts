import { byId, roles, type Buttons, type PhoneHost, type Role } from './host'
import { Touches } from './touches'

const keys: Record<string, Role> = {
  ArrowLeft: 'left',
  ArrowRight: 'right',
  Space: 'jump',
  ControlLeft: 'attack',
  ArrowUp: 'climb',
}

// Secondary touches don't consistently synthesize a click. Complete the tap on
// pointerup and reserve the click handler for keyboard and assistive activation.
export function bindTool(button: HTMLButtonElement, activate: () => void, signal: AbortSignal) {
  let start: { id: number; x: number; y: number } | undefined
  const cancel = () => {
    start = undefined
  }
  button.addEventListener(
    'pointerdown',
    (event) => {
      if (event.button !== 0 || start) return
      event.preventDefault()
      start = { id: event.pointerId, x: event.clientX, y: event.clientY }
      button.setPointerCapture(event.pointerId)
    },
    { signal },
  )
  button.addEventListener(
    'pointermove',
    (event) => {
      if (start?.id === event.pointerId && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 14)
        cancel()
    },
    { signal },
  )
  button.addEventListener(
    'pointerup',
    (event) => {
      if (!start || start.id !== event.pointerId) return
      const distance = Math.hypot(event.clientX - start.x, event.clientY - start.y)
      cancel()
      if (distance <= 14 && button.contains(document.elementFromPoint(event.clientX, event.clientY)))
        activate()
    },
    { signal },
  )
  for (const type of ['pointercancel', 'lostpointercapture'] as const) {
    button.addEventListener(
      type,
      (event) => {
        if (start?.id === event.pointerId) cancel()
      },
      { signal },
    )
  }
  button.addEventListener(
    'click',
    (event) => {
      if (event.detail === 0) activate()
    },
    { signal },
  )
  return cancel
}

type Direction = 'left' | 'right' | 'climb' | 'descend'

function padDirection(pad: HTMLElement, event: PointerEvent): Direction | undefined {
  const bounds = pad.getBoundingClientRect()
  const x = event.clientX - bounds.left - bounds.width / 2
  const y = event.clientY - bounds.top - bounds.height / 2
  // Rest in the middle, then slide to resume without lifting the thumb.
  if (Math.hypot(x, y) < bounds.width * 0.11) return
  if (Math.abs(x) > Math.abs(y)) return x < 0 ? 'left' : 'right'
  return y < 0 ? 'climb' : 'descend'
}

function walkDirection(x: number, previous?: 'left' | 'right') {
  const bounds = byId('walk').getBoundingClientRect()
  const offset = x - (bounds.left + bounds.right) / 2
  if (previous && Math.abs(offset) < Math.min(9, bounds.width * 0.05)) return previous
  return offset < 0 ? 'left' : 'right'
}

export function bindInput(
  host: PhoneHost,
  buttons: Buttons,
  signal: AbortSignal,
  openPause: () => void,
  cancelWeapons: () => void,
) {
  const overlay = byId('controls-overlay')
  const walk = byId('walk')
  const padPointers = new Set<number>()
  let useDpad = false
  const touches = new Touches<Role>()
  const cancelPause = bindTool(buttons.pause, openPause, signal)
  function paint() {
    const pressed = new Set(touches.active.values())
    for (const role of roles) buttons[role].classList.toggle('pushed', pressed.has(role))
  }
  function clear() {
    cancelPause()
    cancelWeapons()
    padPointers.clear()
    touches.clear()
    paint()
  }
  function setDpad(enabled: boolean) {
    clear()
    useDpad = enabled
    overlay.classList.toggle('use-dpad', enabled)
    buttons.descend.setAttribute('aria-label', enabled ? 'Climb down or enter' : 'Climb down')
  }
  function press(id: number, role: Role) {
    if (touches.active.get(id) === role) return
    touches.press(id, role, role !== 'left' && role !== 'right')
    paint()
  }
  function steer(event: PointerEvent) {
    const direction = padDirection(walk, event)
    if (touches.active.get(event.pointerId) === direction) return
    // A slide replaces the last direction, including vertical taps still queued for this tick.
    touches.release(event.pointerId, true)
    if (direction) press(event.pointerId, direction)
    else paint()
  }
  overlay.addEventListener('contextmenu', (event) => event.preventDefault(), { signal })
  overlay.addEventListener(
    'pointerdown',
    (event) => {
      if (event.button !== 0 || host.loading() || overlay.inert) return
      const target = event.target as HTMLElement
      if (useDpad && walk.contains(target)) {
        event.preventDefault()
        overlay.setPointerCapture(event.pointerId)
        padPointers.add(event.pointerId)
        steer(event)
        return
      }
      const button = target.closest('button')
      const role =
        target === byId('walk-area')
          ? walkDirection(event.clientX)
          : (button?.dataset.icon as Role | undefined)
      if (!role || role === 'weapon' || role === 'pause' || button?.disabled || button?.hidden) return
      event.preventDefault()
      overlay.setPointerCapture(event.pointerId)
      press(event.pointerId, role)
    },
    { signal },
  )
  overlay.addEventListener(
    'pointermove',
    (event) => {
      if (padPointers.has(event.pointerId)) return steer(event)
      const role = touches.active.get(event.pointerId)
      if (role === 'left' || role === 'right') press(event.pointerId, walkDirection(event.clientX, role))
      if (role === 'jump') {
        const rect = buttons.attack.getBoundingClientRect()
        if (
          event.clientX >= rect.left + 1 &&
          event.clientX <= rect.right - 1 &&
          event.clientY >= rect.top - 5 &&
          event.clientY <= rect.bottom + 5
        )
          press(event.pointerId, 'attack')
      }
    },
    { signal },
  )
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
    overlay.addEventListener(
      type,
      (event) => {
        padPointers.delete(event.pointerId)
        if (touches.release(event.pointerId, event.type !== 'pointerup')) paint()
      },
      { signal },
    )
  }
  for (const type of ['blur', 'pagehide', 'orientationchange', 'resize'])
    window.addEventListener(type, clear, { signal })
  document.addEventListener('visibilitychange', clear, { signal })

  function updateContextButtons() {
    buttons.climb.hidden = !useDpad && !host.hero.canClimb(-1)
    buttons.descend.hidden = !useDpad && !host.hero.canClimb(1)
    buttons.enter.hidden = !host.canEnter()
    buttons.jump.disabled = host.hero.ladder
    for (const [id, role] of touches.active) {
      if (buttons[role].hidden || buttons[role].disabled) {
        touches.release(id, true)
        paint()
      }
    }
  }
  function held(code: string) {
    const role = keys[code]
    if (!role) return false
    // On diagonal stairs the engine normally prioritizes the horizontal axis.
    // Only the Full Screen arrows yield to an explicit climb or descent.
    if ((role === 'left' || role === 'right') && (touches.held('climb') || touches.held('descend')))
      return false
    return touches.held(role)
  }
  return {
    clear,
    setDpad,
    held,
    updateContextButtons,
    descending: () => touches.held('descend'),
    enterPressed: () => touches.held('enter') || (useDpad && touches.held('descend') && host.canEnter()),
    finishTick() {
      touches.finishTick()
      // Multiple simulation steps may run before the next paint.
      if (touches.active.size) updateContextButtons()
    },
  }
}
