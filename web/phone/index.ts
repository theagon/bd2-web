import { createArtwork } from './artwork'
import { createCamera } from './camera'
import {
  byId, preference, remember, roles,
  type Buttons, type PhoneHost, type PhoneView,
} from './host'
import { bindInput } from './input'
import { ignoresKey, handleModalPad } from './navigation'
import type { GamepadInput } from '../gamepad'
import { bindStorage } from './storage'
import { bindStore } from './store'
import { bindStart, isStartView } from './start'
import { bindMenu } from './menu'
import { bindOptions } from './options'
import { bindQuickBelt } from './quick-belt'
import { bindScoreEntry } from './score-entry'

// These views fill the screen with the room and hide the classic panel.
const wideViews: readonly PhoneView[] = ['play', 'pause', 'note', 'map', 'storage']

export function mountPhone(host: PhoneHost) {
  const listeners = new AbortController()
  const overlay = byId('controls-overlay')
  const rotate = byId('rotatePhone')
  const fullscreenHelp = byId('fullscreen-help')
  const pauseMenu = byId('phone-menu')
  const buttons = Object.fromEntries(
    roles.map((role) => [role, overlay.querySelector('[data-icon="' + role + '"]')]),
  ) as Buttons
  const artwork = createArtwork(host, buttons)
  const camera = createCamera(host, buttons)
  const menu = bindMenu(host, artwork, listeners.signal, clear)
  const store = bindStore(host, listeners.signal)
  const storage = bindStorage(host, listeners.signal)
  const options = bindOptions(host, listeners.signal, () => classic, setClassic)
  const start = bindStart(host, listeners.signal)
  const belt = bindQuickBelt(host, artwork, buttons.weapon, menu, listeners.signal)
  const input = bindInput(host, buttons, listeners.signal, () => host.action('Escape'), belt.cancel)
  const scoreEntry = bindScoreEntry(listeners.signal, clear)
  // The old 'layout' value was also saved by playing upright once, so it is not read.
  let classic = preference('view') === 'classic'
  // Playing upright borrows the Classic view until the phone turns sideways.
  let upright = false
  const root = document.documentElement
  let currentView: PhoneView = 'classic'
  let currentNote: string | null = null
  function clear() {
    input.clear()
    host.clearInput()
  }
  function setClassic(value: boolean) {
    classic = value
    upright = false
    remember('view', value ? 'classic' : 'full')
    clear()
    refresh()
  }
  function showView(view: PhoneView) {
    overlay.hidden = view !== 'play'
    root.classList.toggle('phone-wide', wideViews.includes(view))
    if (view === 'classic') delete root.dataset.phoneView
    else root.dataset.phoneView = view
    start.show(view)
    options.show(view === 'options')
    menu.showView(view)
    storage.show(view === 'storage')
    store.show(view)
  }
  function refresh() {
    const screen = host.view()
    const portrait = document.body.clientHeight > document.body.clientWidth
    if (!portrait) upright = false
    const needsTurn = !classic && portrait && !isStartView(screen) && screen !== 'options'
    const showRotate = needsTurn && !upright
    // The prompt covers the screen, so the weapon picker closes first.
    if (showRotate && !pauseMenu.hidden) menu.dismiss()
    // Options looks the same in both views so Classic can be switched off again.
    const view = screen === 'options' || (!classic && !needsTurn) ? screen : 'classic'
    const wide = wideViews.includes(view)
    // A second scroll can open on the same tick that the first one closes.
    const note = view === 'note' ? host.message() : null
    if (view !== currentView || note !== currentNote || rotate.hidden === showRotate) {
      currentView = view
      currentNote = note
      clear()
      rotate.hidden = !showRotate
      showView(view)
      host.showPanel(!wide)
      if (!wide) camera.reset()
    }
    if (view === 'options') {
      byId('phone-options').classList.toggle('upright', portrait)
      options.showGuideFor(classic || upright)
    }
    if (isStartView(view)) {
      byId('phone-start').classList.toggle('upright', portrait)
      start.updateSelection()
    }
    if (view === 'pause') menu.updateSelection()
    if (view === 'storage') storage.refresh()
    if (view === 'shop' || view === 'slots') store.refresh(view)
    if (view === 'play') {
      input.updateContextButtons()
      artwork.refresh()
      belt.refresh()
    }
    if (wide) camera.follow()
  }
  for (const button of document.querySelectorAll<HTMLButtonElement>('button[data-command]')) {
    const command = button.dataset.command!
    button.addEventListener('click', () => host.action(command), { signal: listeners.signal })
  }
  byId('vertical').addEventListener('click', () => {
    upright = true
    refresh()
  }, { signal: listeners.signal })

  function activeModal() {
    if (storage.dialog.open) return storage.dialog
    if (store.dialog.open) return store.dialog
    if (scoreEntry.dialog.open) return scoreEntry.dialog
    if (!fullscreenHelp.hidden) return fullscreenHelp
    if (!rotate.hidden) return rotate
    if (!pauseMenu.hidden) return pauseMenu
    return null
  }
  return {
    enterScore: scoreEntry.open,
    askOverwrite: storage.askOverwrite,
    optionsKey: options.key,
    coversCanvas: () => isStartView(currentView) || currentView === 'options' || currentView === 'pause' || currentView === 'storage',
    refresh,
    usesFullLayout: () => !classic && rotate.hidden && !upright,
    frozen: () => activeModal() !== null,
    handleModalPad(pad: GamepadInput) {
      const modal = activeModal()
      if (modal) handleModalPad(modal, pad, menu.dismiss)
    },
    ignoresKey: (target: HTMLButtonElement, code: string) => ignoresKey(target, code, currentView),
    held: input.held,
    finishTick: input.finishTick,
    destroy() {
      listeners.abort()
      menu.dismiss()
      rotate.hidden = true
      showView('classic')
      overlay.querySelectorAll('button > img, button > .native-art').forEach((element) => element.remove())
    },
  }
}
