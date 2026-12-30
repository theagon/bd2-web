import { createArtwork } from './artwork'
import { createCamera } from './camera'
import { byId, preference, remember, roles, type Buttons, type PhoneHost } from './host'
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
  const input = bindInput(host, buttons, listeners.signal, () => menu.open(), belt.cancel)
  const scoreEntry = bindScoreEntry(listeners.signal, clear)
  const movement = byId('movement-options')
  let layout: Layout = preference('layout') === 'classic' ? 'classic' : 'full'
  let controlsVisible = false
  let rotatePromptVisible = false
  function clear() {
    input.clear()
    host.clearInput()
  }
  function applyMovement(style: 'arrows' | 'dpad') {
    input.setDpad(style === 'dpad')
    for (const button of movement.querySelectorAll('button')) {
      button.setAttribute('aria-pressed', String(button.dataset.movement === style))
    }
  }
  for (const button of movement.querySelectorAll('button')) {
    button.addEventListener(
      'click',
      () => {
        const style = button.dataset.movement === 'dpad' ? 'dpad' : 'arrows'
        remember('movement', style)
        applyMovement(style)
      },
      { signal: listeners.signal },
    )
  }
  function setLayout(value: Layout) {
    layout = value
    remember('layout', value)
    clear()
    updateLayoutButtons()
    refresh()
  }
  function updateLayoutButtons() {
    movement.hidden = layout !== 'full'
    for (const button of byId('modes').querySelectorAll('button')) {
      button.setAttribute('aria-pressed', String(button.dataset.mode === layout))
    }
  }
  function refresh() {
    const allowLayout = host.canChooseLayout()
    if (layoutButton.hidden === allowLayout) layoutButton.hidden = !allowLayout
    const playingFull = layout === 'full' && host.playing()
    const portrait = window.innerHeight > window.innerWidth
    const showControls = playingFull && !portrait
    const showRotate = playingFull && portrait
    if (showControls !== controlsVisible || showRotate !== rotatePromptVisible) {
      controlsVisible = showControls
      rotatePromptVisible = showRotate
      clear()
      rotate.hidden = !rotatePromptVisible
      overlay.hidden = !controlsVisible
      document.documentElement.classList.toggle('phone-wide', controlsVisible)
      host.showPanel(!controlsVisible)
      if (!controlsVisible) camera.reset()
    }
    if (!controlsVisible) return
    artwork.refresh()
    belt.refresh()
    input.updateContextButtons()
    camera.follow()
  }
  layoutButton.addEventListener('click', () => menu.open(), { signal: listeners.signal })
  applyMovement(preference('movement') === 'dpad' ? 'dpad' : 'arrows')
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
      document.documentElement.classList.remove('phone-wide')
      overlay.querySelectorAll('button > img, button > .native-art').forEach((element) => element.remove())
    },
  }
}
