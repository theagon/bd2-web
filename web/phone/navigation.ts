import type { GamepadInput } from '../gamepad'
import { dismissFullscreenHelp } from '../screen'
import type { PhoneView } from './host'

// Return true for keys the browser should handle on the focused button.
export function ignoresKey(target: HTMLButtonElement, code: string, view: PhoneView) {
  const direction = code.startsWith('Arrow')
  if (target.closest('#phone-start, #phone-storage') && (code === 'Escape' || direction)) return false
  if (target.closest('#pause-actions') && (direction || code === 'Enter')) return false
  if (code === 'Enter' && (view === 'storage' || view === 'saves') && target.closest('#save-slots, #start-list'))
    return false
  if (target.closest('#room-map, #phone-tools, #phone-paper, #layout-button, #shop-controls, #slot-controls'))
    return code !== 'Escape'
  // Keep gameplay shortcuts after focus returns from the weapon picker.
  if (target.closest('#controls-overlay')) return code === 'Enter'
  return true
}

// Only the topmost overlay receives a press. Confirm activates the focused
// control, including the safe initial Cancel choice on destructive dialogs.
export function handleModalPad(modal: HTMLElement, pad: GamepadInput, dismiss: () => void) {
  if (pad.wasPressed('back')) {
    if (modal.id === 'score-entry') modal.querySelector('input')?.blur()
    else if (modal instanceof HTMLDialogElement) modal.close()
    else if (modal.id === 'fullscreen-help') dismissFullscreenHelp()
    else if (modal.id === 'phone-menu') dismiss()
    return
  }

  const buttons = Array.from(modal.querySelectorAll<HTMLButtonElement>('button:enabled'))
    .filter((button) => button.getClientRects().length > 0)
  if (!buttons.length) return
  const index = buttons.findIndex((button) => button === document.activeElement)
  const previous = pad.wasPressed('up') || pad.wasPressed('left')
  const next = pad.wasPressed('down') || pad.wasPressed('right')
  if (previous || next) {
    const step = previous ? -1 : 1
    const start = previous ? buttons.length - 1 : 0
    buttons[index < 0 ? start : (index + step + buttons.length) % buttons.length].focus()
  } else if (pad.wasPressed('confirm')) {
    if (index >= 0) buttons[index].click()
    else if (modal.id === 'score-entry') buttons[0].click()
    else buttons[0].focus()
  }
}
