import { MAX_SCORE_NAME } from '../scores'
import { byId } from './host'

export function bindScoreEntry(signal: AbortSignal, clear: () => void) {
  const dialog = byId('score-entry') as HTMLDialogElement
  const form = dialog.querySelector('form')!
  const input = byId('score-name') as HTMLInputElement
  const viewport = window.visualViewport
  let save: ((name: string) => void) | undefined
  input.maxLength = MAX_SCORE_NAME

  // A landscape keyboard can leave only a small strip of the page visible.
  function position() {
    if (!dialog.open || !viewport) return
    dialog.style.top = viewport.offsetTop + viewport.height / 2 + 'px'
    dialog.style.maxHeight = Math.max(0, viewport.height - 12) + 'px'
  }
  viewport?.addEventListener('resize', position, { signal })
  viewport?.addEventListener('scroll', position, { signal })
  // Keep spaces, arrow keys and the F shortcut out of the game's key handlers.
  dialog.addEventListener('keydown', (event) => event.stopPropagation(), { signal })
  // The pad confirms on pointerdown. Some phones allow the keyboard only on
  // the matching touchend. Never take focus away from a tap inside this dialog.
  document.addEventListener(
    'touchend',
    (event) => {
      if (!dialog.open || !(event.target instanceof Element)) return
      if (!event.target.closest('#attack, canvas')) return
      input.blur()
      input.focus({ preventScroll: true })
    },
    { signal },
  )
  dialog.addEventListener(
    'cancel',
    (event) => {
      event.preventDefault()
      input.blur()
    },
    { signal },
  )
  form.addEventListener(
    'submit',
    (event) => {
      event.preventDefault()
      const submit = save
      if (!submit) return
      save = undefined
      dialog.close()
      clear()
      submit(input.value.trim())
    },
    { signal },
  )
  signal.addEventListener('abort', () => dialog.close(), { once: true })

  function open(score: number, onSave: (name: string) => void) {
    clear()
    save = onSave
    byId('score-points').textContent = String(score)
    input.value = ''
    // Focus synchronously in the confirming gesture. The field also remains tappable.
    dialog.showModal()
    position()
    input.focus({ preventScroll: true })
  }
  return { dialog, open }
}
