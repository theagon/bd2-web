// Read DOM events directly. Phaser can replay earlier keydowns from the same frame after a blur.
export interface ControlOptions {
  // Allow a non-arrow keypad key to be held when the user bound that code.
  isBound?: (code: string) => boolean
  // Ignore an event aimed at a focused form control or link.
  ignore?: (event: KeyboardEvent) => boolean
  // Called for every non-ignored keydown; fresh is false for repeats or unfocused input.
  onKeyDown?: (event: KeyboardEvent, fresh: boolean) => void
  staleMs?: number
}

export function bindControls(
  touchHeld: (code: string) => boolean = () => false,
  highlight?: (pressed: ReadonlySet<string>) => void,
  options: ControlOptions = {},
) {
  const pressed = new Set<string>()
  const timers = new Map<string, number>()
  const deferred = new Set<string>()
  const staleMs = options.staleMs ?? 1500
  const held = (code: string) => pressed.has(code) || touchHeld(code)
  // Browsers repeat only the most recent key, so held modifiers and earlier held keys stop repeating while another key is down.
  const isModifier = (code: string) =>
    /^(Control|Shift|Alt|Meta)(Left|Right)$/.test(code) || code === 'AltGraph'

  function disarm(code: string) {
    const timer = timers.get(code)
    if (timer === undefined) return
    window.clearTimeout(timer)
    timers.delete(code)
  }

  function arm(code: string) {
    disarm(code)
    timers.set(
      code,
      window.setTimeout(() => {
        timers.delete(code)
        if (!pressed.delete(code)) return
        highlight?.(pressed)
      }, staleMs),
    )
  }

  function refreshHeld(except?: string) {
    for (const code of [...timers.keys()]) if (code !== except) arm(code)
  }

  function heldModifier() {
    for (const code of pressed) if (isModifier(code)) return true
    return false
  }

  function deferHeld() {
    for (const code of [...timers.keys()]) {
      disarm(code)
      deferred.add(code)
    }
  }

  function releaseDeferred() {
    if (heldModifier()) return
    for (const code of deferred) if (pressed.has(code)) arm(code)
    deferred.clear()
  }

  function clear() {
    for (const timer of timers.values()) window.clearTimeout(timer)
    timers.clear()
    deferred.clear()
    pressed.clear()
    highlight?.(pressed)
  }

  function modifierHeld(code: string, event: KeyboardEvent | PointerEvent) {
    switch (code) {
      case 'ControlLeft':
      case 'ControlRight':
        return event.ctrlKey
      case 'ShiftLeft':
      case 'ShiftRight':
        return event.shiftKey
      case 'AltLeft':
      case 'AltRight':
        return event.altKey
      case 'MetaLeft':
      case 'MetaRight':
        return event.metaKey
      case 'AltGraph':
        return event.getModifierState('AltGraph')
      default:
        return true
    }
  }

  // A shortcut can swallow a modifier's keyup. Touch events may omit the keyboard modifiers.
  function releaseStaleModifiers(event: KeyboardEvent | PointerEvent) {
    if (!event.isTrusted) return
    if (event instanceof PointerEvent && event.pointerType !== 'mouse') return
    let changed = false
    for (const code of [...pressed]) {
      if (!isModifier(code) || modifierHeld(code, event)) continue
      disarm(code)
      pressed.delete(code)
      changed = true
    }
    if (!changed) return
    releaseDeferred()
    highlight?.(pressed)
  }

  function onKey(event: KeyboardEvent) {
    releaseStaleModifiers(event)
    if (event.type === 'keyup') {
      disarm(event.code)
      deferred.delete(event.code)
      if (!pressed.delete(event.code)) return
      if (isModifier(event.code)) releaseDeferred()
      highlight?.(pressed)
      return
    }
    if (options.ignore?.(event)) return
    const fresh = !event.repeat && !document.hidden && document.hasFocus()
    if (fresh) {
      // Keep keypad arrows separate so releasing one doesn't cancel the other.
      const keypad = event.code.startsWith('Numpad') && !event.key.startsWith('Arrow')
      if (!keypad || options.isBound?.(event.code)) {
        pressed.add(event.code)
        if (isModifier(event.code)) {
          deferHeld()
        } else {
          deferred.delete(event.code)
          arm(event.code)
          refreshHeld(event.code)
        }
        highlight?.(pressed)
      }
    } else if (event.repeat && pressed.has(event.code) && !isModifier(event.code)) {
      refreshHeld()
    }
    options.onKeyDown?.(event, fresh)
  }

  const listeners = new AbortController()
  const { signal } = listeners
  window.addEventListener('keydown', onKey, { signal })
  // See releases even when a focused control stops propagation.
  window.addEventListener('keyup', onKey, { signal, capture: true })
  window.addEventListener('pointerdown', releaseStaleModifiers, { signal })
  window.addEventListener('pointermove', releaseStaleModifiers, { signal })
  window.addEventListener('blur', clear, { signal })
  window.addEventListener('pagehide', clear, { signal })
  document.addEventListener('visibilitychange', clear, { signal })

  return {
    get left() { return held('ArrowLeft') || pressed.has('Numpad4') },
    get right() { return held('ArrowRight') || pressed.has('Numpad6') },
    get up() { return held('ArrowUp') || pressed.has('Numpad8') },
    get down() { return held('ArrowDown') || pressed.has('Numpad2') },
    get jump() { return held('Space') },
    get attack() { return held('ControlLeft') || pressed.has('ControlRight') },
    get active() { return this.left || this.right || this.up || this.down || this.jump || this.attack },
    isPressed(code: string) { return pressed.has(code) },
    isHeld(code: string) { return held(code) },
    clear,
    destroy() {
      listeners.abort()
      clear()
    },
  }
}
