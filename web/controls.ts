// Read DOM events directly. Phaser can replay earlier keydowns from the same frame after a blur.
export interface ControlOptions {
  // Allow a non-arrow keypad key to be held when the user bound that code.
  isBound?: (code: string) => boolean
  // Ignore an event aimed at a focused form control or link.
  ignore?: (event: KeyboardEvent) => boolean
  // Called for every non-ignored keydown; fresh is false for repeats or unfocused input.
  onKeyDown?: (event: KeyboardEvent, fresh: boolean) => void
}

export function bindControls(
  touchHeld: (code: string) => boolean = () => false,
  highlight?: (pressed: ReadonlySet<string>) => void,
  options: ControlOptions = {},
) {
  const pressed = new Set<string>()
  const held = (code: string) => pressed.has(code) || touchHeld(code)

  function clear() {
    pressed.clear()
    highlight?.(pressed)
  }

  // A shortcut can swallow Ctrl's keyup. Touch events may omit the keyboard modifiers.
  function releaseStaleCtrl(event: KeyboardEvent | PointerEvent) {
    if (event.ctrlKey || !event.isTrusted) return
    if (event instanceof PointerEvent && event.pointerType !== 'mouse') return
    if (!pressed.has('ControlLeft') && !pressed.has('ControlRight')) return
    pressed.delete('ControlLeft')
    pressed.delete('ControlRight')
    highlight?.(pressed)
  }

  function onKey(event: KeyboardEvent) {
    releaseStaleCtrl(event)
    if (event.type === 'keyup') {
      if (!pressed.delete(event.code)) return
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
        highlight?.(pressed)
      }
    }
    options.onKeyDown?.(event, fresh)
  }

  const listeners = new AbortController()
  const { signal } = listeners
  window.addEventListener('keydown', onKey, { signal })
  // See releases even when a focused control stops propagation.
  window.addEventListener('keyup', onKey, { signal, capture: true })
  window.addEventListener('pointerdown', releaseStaleCtrl, { signal })
  window.addEventListener('pointermove', releaseStaleCtrl, { signal })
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
