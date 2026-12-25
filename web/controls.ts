// Read DOM events directly. Phaser can replay earlier keydowns from the same frame after a blur.
export function bindControls(
  touchHeld: (code: string) => boolean = () => false,
  highlight?: (pressed: ReadonlySet<string>) => void,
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
    } else {
      if (event.repeat || document.hidden || !document.hasFocus()) return
      // Keep keypad arrows separate so releasing one doesn't cancel the other.
      if (event.code.startsWith('Numpad') && !event.key.startsWith('Arrow')) return
      pressed.add(event.code)
    }
    highlight?.(pressed)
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
    clear,
    destroy() {
      listeners.abort()
      clear()
    },
  }
}
