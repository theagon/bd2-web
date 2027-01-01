import type { HeldAction } from '../actions'
import { byId, roles, setHidden, type Buttons, type PhoneHost, type Role } from './host'
import { Touches } from './touches'

const controls: Partial<Record<HeldAction, Role>> = {
  left: 'left',
  right: 'right',
  jump: 'jump',
  fire: 'attack',
  up: 'climb',
  descend: 'descend',
  enter: 'enter',
}

// A finger may drift this many CSS pixels and still count as a tap.
export const dragThreshold = 14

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
      if (
        start?.id === event.pointerId &&
        Math.hypot(event.clientX - start.x, event.clientY - start.y) > dragThreshold
      )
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
      if (distance <= dragThreshold && button.contains(document.elementFromPoint(event.clientX, event.clientY)))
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
  const touches = new Touches<Role>()
  const points = new Map<number, { touch: boolean; x: number; y: number }>()
  // A strike temporarily locks a grounded dwarf. Keep a slide to Jump until
  // the first free simulation step, even if the thumb already lifted.
  let queuedJump: number | undefined
  const cancelPause = bindTool(buttons.pause, openPause, signal)
  function paint() {
    const pressed = new Set(touches.active.values())
    for (const role of roles) buttons[role].classList.toggle('pushed', pressed.has(role))
  }
  function clear() {
    cancelPause()
    cancelWeapons()
    queuedJump = undefined
    touches.clear()
    points.clear()
    paint()
  }
  function releasePointer(id: number, cancelled: boolean) {
    points.delete(id)
    if (!touches.release(id, cancelled)) return false
    if (cancelled && id === queuedJump) queuedJump = undefined
    return true
  }
  function releaseLostTouches(event: TouchEvent) {
    const touched = [...points].filter(([id, point]) => point.touch && touches.active.has(id))
    if (touched.length <= event.touches.length) return
    const keep = new Set<number>()
    for (const touch of [...event.touches]) {
      let match: number | undefined
      let nearest = Infinity
      for (const [id, point] of touched) {
        if (keep.has(id)) continue
        const distance = Math.hypot(point.x - touch.clientX, point.y - touch.clientY)
        if (distance < nearest) {
          nearest = distance
          match = id
        }
      }
      if (match !== undefined) keep.add(match)
    }
    let changed = false
    for (const [id] of touched) {
      if (keep.has(id)) continue
      if (releasePointer(id, event.type === 'touchcancel')) changed = true
    }
    if (changed) paint()
  }
  function press(id: number, role: Role) {
    if (touches.active.get(id) === role) return
    touches.press(id, role, role !== 'left' && role !== 'right')
    paint()
  }
  // Pointer gestures already buffer their own taps. Native button activation
  // (Enter, assistive technology) has no matching pointerdown or pointerup.
  for (const role of roles) {
    if (role === 'weapon' || role === 'pause') continue
    const button = buttons[role]
    button.addEventListener('click', (event) => {
      if (event.detail !== 0 || overlay.hidden || overlay.inert || host.loading()) return
      if (!button.hidden && !button.disabled) touches.tap(role)
    }, { signal })
  }
  overlay.addEventListener('contextmenu', (event) => event.preventDefault(), { signal })
  overlay.addEventListener(
    'pointerdown',
    (event) => {
      if (event.button !== 0 || host.loading() || overlay.inert) return
      const target = event.target as HTMLElement
      const button = target.closest('button')
      const role =
        target === byId('walk-area')
          ? walkDirection(event.clientX)
          : (button?.dataset.icon as Role | undefined)
      if (!role || role === 'weapon' || role === 'pause' || button?.disabled || button?.hidden) return
      event.preventDefault()
      overlay.setPointerCapture(event.pointerId)
      points.set(event.pointerId, { touch: event.pointerType === 'touch', x: event.clientX, y: event.clientY })
      press(event.pointerId, role)
    },
    { signal },
  )
  overlay.addEventListener(
    'pointermove',
    (event) => {
      const point = points.get(event.pointerId)
      if (point) {
        point.x = event.clientX
        point.y = event.clientY
      }
      const role = touches.active.get(event.pointerId)
      if (role === 'left' || role === 'right') press(event.pointerId, walkDirection(event.clientX, role))
      if (role !== 'jump' && role !== 'attack') return
      const next = role === 'jump' ? 'attack' : 'jump'
      if (buttons[next].disabled) return
      const rect = buttons[next].getBoundingClientRect()
      const distance = Math.hypot(
        event.clientX - rect.x - rect.width / 2,
        event.clientY - rect.y - rect.height / 2,
      )
      if (distance > rect.width / 2) return
      queuedJump = next === 'jump' ? event.pointerId : undefined
      press(event.pointerId, next)
    },
    { signal },
  )
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
    window.addEventListener(
      type,
      (event) => {
        if (releasePointer(event.pointerId, event.type !== 'pointerup')) paint()
      },
      { signal, capture: true },
    )
  }
  for (const type of ['touchstart', 'touchend', 'touchcancel'] as const)
    document.addEventListener(type, releaseLostTouches, { signal, passive: true })
  for (const type of ['blur', 'pagehide', 'orientationchange', 'resize'])
    window.addEventListener(type, clear, { signal })
  document.addEventListener('visibilitychange', clear, { signal })

  function updateContextButtons() {
    setHidden(buttons.climb, !host.hero.canClimb(-1))
    setHidden(buttons.descend, !host.hero.canClimb(1))
    setHidden(buttons.enter, !host.canEnter())
    buttons.jump.disabled = host.hero.ladder
    if (buttons.jump.disabled) queuedJump = undefined
    for (const [id, role] of touches.active) {
      if (buttons[role].hidden || buttons[role].disabled) {
        releasePointer(id, true)
        paint()
      }
    }
  }
  function held(action: HeldAction) {
    const role = controls[action]
    if (!role) return false
    // On diagonal stairs the engine normally prioritizes the horizontal axis.
    // Only the Full Screen arrows yield to an explicit climb or descent.
    if ((role === 'left' || role === 'right') && (touches.held('climb') || touches.held('descend')))
      return false
    return (role === 'jump' && queuedJump !== undefined) || touches.held(role)
  }
  return {
    clear,
    held,
    updateContextButtons,
    finishTick(striking: boolean) {
      if (!striking) queuedJump = undefined
      touches.finishTick()
      // Multiple simulation steps may run before the next paint.
      if (touches.active.size) updateContextButtons()
    },
  }
}
