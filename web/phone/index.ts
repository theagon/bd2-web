import { createArtwork } from './artwork'
import { createCamera } from './camera'
import { byId, preference, remember, roles, type Buttons, type PhoneHost, type PhoneView } from './host'
import { bindInput } from './input'
import { bindMenu, type Layout } from './menu'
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
  const camera = createCamera(host)
  const menu = bindMenu(host, artwork, listeners.signal, setLayout, clear)
  const belt = bindQuickBelt(host, artwork, buttons.weapon, menu, listeners.signal)
  const input = bindInput(host, buttons, listeners.signal, () => host.action('Escape'), belt.cancel)
  const scoreEntry = bindScoreEntry(listeners.signal, clear)
  let layout: Layout = preference('layout') === 'classic' ? 'classic' : 'full'
  const root = document.documentElement
  let currentView: PhoneView = 'menu'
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
    const portrait = window.innerHeight > window.innerWidth
    const showRotate = layout === 'full' && portrait && screen === 'play'
    const view = layout === 'full' && !portrait ? screen : 'menu'
    const wide = view === 'play' || view === 'pause' || view === 'note' || view === 'map'
    if (view !== currentView || rotate.hidden === showRotate) {
      currentView = view
      clear()
      rotate.hidden = !showRotate
      overlay.hidden = view !== 'play'
      root.classList.toggle('phone-wide', wide)
      if (view === 'menu') delete root.dataset.phoneView
      else root.dataset.phoneView = view
      menu.showView(view)
      host.showPanel(!wide)
      if (!wide) camera.reset()
    }
    if (view === 'pause') menu.updateSelection()
    if (wide) camera.follow()
    if (view !== 'play') return
    artwork.refresh()
    belt.refresh()
    input.updateContextButtons()
  }
  layoutButton.addEventListener('click', () => menu.open(), { signal: listeners.signal })
  updateLayoutButtons()
  return {
    enterScore: scoreEntry.open,
    refresh,
    frozen: () => !pauseMenu.hidden || !rotate.hidden || scoreEntry.dialog.open,
    held: input.held,
    descending: input.descending,
    enterPressed: input.enterPressed,
    finishTick: input.finishTick,
    destroy() {
      listeners.abort()
      menu.dismiss()
      layoutButton.hidden = rotate.hidden = overlay.hidden = true
      menu.showView('menu')
      root.classList.remove('phone-wide')
      delete root.dataset.phoneView
      overlay.querySelectorAll('button > img, button > .native-art').forEach((element) => element.remove())
    },
  }
}
