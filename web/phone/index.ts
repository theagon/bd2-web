import { createArtwork } from './artwork'
import { createCamera } from './camera'
import { byId, preference, remember, roles, type Buttons, type PhoneHost, type PhoneView } from './host'
import { bindInput } from './input'
import { bindStorage } from './storage'
import { bindStore } from './store'
import { bindStart, isStartView } from './start'
import { bindMenu, type Layout } from './menu'
import { bindOptions } from './options'
import { bindQuickBelt } from './quick-belt'
import { bindScoreEntry } from './score-entry'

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
  function refresh() {
    const allowLayout = host.canChooseLayout()
    if (layoutButton.hidden === allowLayout) layoutButton.hidden = !allowLayout
    const screen = host.view()
    const portrait = document.body.clientHeight > document.body.clientWidth
    const showRotate = layout === 'full' && portrait && !isStartView(screen) && screen !== 'options'
    const view = layout === 'full' && !showRotate ? screen : 'classic'
    const wide = view === 'play' || view === 'pause' || view === 'note' || view === 'map' || view === 'storage'
    if (view !== currentView || rotate.hidden === showRotate) {
      currentView = view
      clear()
      rotate.hidden = !showRotate
      overlay.hidden = view !== 'play'
      root.classList.toggle('phone-wide', wide)
      if (view === 'classic') delete root.dataset.phoneView
      else root.dataset.phoneView = view
      start.show(view)
      options.show(view === 'options')
      menu.showView(view)
      storage.show(view === 'storage')
      store.show(view)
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
  layoutButton.addEventListener('click', () => menu.open(), { signal: listeners.signal })
  updateLayoutButtons()
  return {
    enterScore: scoreEntry.open,
    askOverwrite: storage.askOverwrite,
    optionsKey: options.key,
    coversCanvas: () => isStartView(currentView) || currentView === 'options' || currentView === 'pause' || currentView === 'storage',
    refresh,
    frozen: () => !pauseMenu.hidden || !rotate.hidden || scoreEntry.dialog.open || store.confirming() || storage.confirming(),
    held: input.held,
    descending: input.descending,
    enterPressed: input.enterPressed,
    finishTick: input.finishTick,
    destroy() {
      listeners.abort()
      menu.dismiss()
      layoutButton.hidden = rotate.hidden = overlay.hidden = true
      menu.showView('classic')
      start.show('classic')
      options.show(false)
      storage.show(false)
      store.show('classic')
      root.classList.remove('phone-wide')
      delete root.dataset.phoneView
      overlay.querySelectorAll('button > img, button > .native-art').forEach((element) => element.remove())
    },
  }
}
