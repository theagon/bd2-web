import { createArtwork } from './artwork'
import { createCamera } from './camera'
import {
  byId, canChooseLayout, preference, remember, roles, setHidden,
  type Buttons, type PhoneHost, type PhoneView,
} from './host'
import { bindInput } from './input'
import { bindStorage } from './storage'
import { bindStore } from './store'
import { bindStart, isStartView } from './start'
import { bindMenu, type Layout } from './menu'
import { bindOptions } from './options'
import { bindQuickBelt } from './quick-belt'
import { bindScoreEntry } from './score-entry'

// These views fill the screen with the room and hide the classic panel.
const wideViews: readonly PhoneView[] = ['play', 'pause', 'note', 'map', 'storage']

export function mountPhone(host: PhoneHost) {
  const listeners = new AbortController()
  const overlay = byId('controls-overlay')
  const rotate = byId('rotatePhone')
  const layoutButton = byId('layout-button')
  const pauseMenu = byId('phone-menu')
  const buttons = Object.fromEntries(
    roles.map((role) => [role, overlay.querySelector('[data-icon="' + role + '"]')]),
  ) as Buttons
  const artwork = createArtwork(host, buttons)
  const camera = createCamera(host, buttons)
  const menu = bindMenu(host, artwork, listeners.signal, setLayout, clear)
  const store = bindStore(host, listeners.signal)
  const storage = bindStorage(host, listeners.signal)
  const options = bindOptions(host, listeners.signal)
  const start = bindStart(host, listeners.signal, () => menu.open())
  const belt = bindQuickBelt(host, artwork, buttons.weapon, menu, listeners.signal)
  const input = bindInput(host, buttons, listeners.signal, () => host.action('Escape'), belt.cancel)
  const scoreEntry = bindScoreEntry(listeners.signal, clear)
  let layout: Layout = preference('layout') === 'classic' ? 'classic' : 'full'
  const root = document.documentElement
  let currentView: PhoneView = 'classic'
  let currentNote: string | null = null
  function clear() {
    input.clear()
    host.clearInput()
  }
  function setLayout(value: Layout) {
    layout = value
    remember('layout', value)
    clear()
    updateLayoutButtons()
    refresh()
  }
  function updateLayoutButtons() {
    for (const button of byId('modes').querySelectorAll('button')) {
      button.setAttribute('aria-pressed', String(button.dataset.mode === layout))
    }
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
    setHidden(layoutButton, !canChooseLayout(screen))
    const portrait = document.body.clientHeight > document.body.clientWidth
    const showRotate = layout === 'full' && portrait && !isStartView(screen) && screen !== 'options'
    const view = layout === 'full' && !showRotate ? screen : 'classic'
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
    if (view === 'options') byId('phone-options').classList.toggle('upright', portrait)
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
  layoutButton.addEventListener('click', () => menu.open(), { signal: listeners.signal })
  updateLayoutButtons()
  return {
    enterScore: scoreEntry.open,
    askOverwrite: storage.askOverwrite,
    optionsKey: options.key,
    coversCanvas: () => isStartView(currentView) || currentView === 'options' || currentView === 'pause' || currentView === 'storage',
    refresh,
    frozen: () => !pauseMenu.hidden || !rotate.hidden || scoreEntry.dialog.open || store.confirming() || storage.confirming(),
    ignoresKey(target: HTMLButtonElement, code: string) {
      if (target.closest('#phone-start, #phone-storage') && (code === 'Escape' || code.startsWith('Arrow'))) return false
      if (target.closest('#phone-tools, #phone-paper, #layout-button, #shop-controls, #slot-controls')) return code !== 'Escape'
      // Enter activates the focused button. Space and the other gameplay keys
      // still belong to the game when focus returns from the weapon picker.
      if (target.closest('#controls-overlay')) return code === 'Enter'
      return true
    },
    held: input.held,
    finishTick: input.finishTick,
    destroy() {
      listeners.abort()
      menu.dismiss()
      layoutButton.hidden = rotate.hidden = true
      showView('classic')
      overlay.querySelectorAll('button > img, button > .native-art').forEach((element) => element.remove())
    },
  }
}
