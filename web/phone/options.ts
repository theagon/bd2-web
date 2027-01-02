import type { DetailLevel } from '../settings'
import { byId, setHidden, type PhoneHost } from './host'
import { canFullscreen, fullscreenElement, showFullscreenHelp, toggleFullscreen } from '../screen'

export function bindOptions(
  host: PhoneHost,
  signal: AbortSignal,
  isClassic: () => boolean,
  setClassic: (value: boolean) => void,
) {
  const page = byId('phone-options')
  const settings = byId('game-options')
  const guide = byId('touch-guide')
  const toggle = byId('show-controls')
  const detail = byId('detail-level').querySelectorAll('button')
  const child = byId('child-mode')
  const gamepad = byId('gamepad-mode')
  const views = byId('view-mode').querySelectorAll('button')
  const bars = byId('browser-bars')
  const data = host.settings

  function volume(id: string, name: 'musicVolume' | 'soundVolume') {
    const slider = byId(id) as HTMLInputElement
    const output = slider.nextElementSibling as HTMLOutputElement
    function render() {
      slider.value = String(data[name])
      slider.style.setProperty('--level', slider.value + '%')
      output.value = slider.value + '%'
    }
    slider.addEventListener('input', () => {
      host.changeSettings({ [name]: slider.valueAsNumber })
      render()
    }, { signal })
    return render
  }
  const music = volume('music-volume', 'musicVolume')
  const sound = volume('sound-volume', 'soundVolume')

  function updateChoices() {
    detail.forEach((button, index) => button.setAttribute('aria-pressed', String(data.detail === index)))
    child.setAttribute('aria-checked', String(data.parentMode))
    gamepad.setAttribute('aria-checked', String(data.gamepad))
    for (const button of views)
      button.setAttribute('aria-pressed', String((button.dataset.view === 'classic') === isClassic()))
  }
  for (const button of views) {
    button.addEventListener('click', () => {
      setClassic(button.dataset.view === 'classic')
      updateChoices()
    }, { signal })
  }

  // iPhones cannot hide the browser bars from a page, but a Home Screen app has none.
  function updateBars() {
    bars.hidden = !canFullscreen && !showFullscreenHelp
    bars.textContent = showFullscreenHelp
      ? 'Add to Home Screen'
      : fullscreenElement() ? 'Show browser bars' : 'Hide browser bars'
  }
  updateBars()
  bars.addEventListener('click', () => void toggleFullscreen(bars), { signal })
  for (const type of ['fullscreenchange', 'webkitfullscreenchange'])
    document.addEventListener(type, updateBars, { signal })

  detail.forEach((button, index) => {
    button.addEventListener('click', () => {
      host.changeSettings({ detail: index as DetailLevel })
      updateChoices()
    }, { signal })
  })
  for (const [button, name] of [[child, 'parentMode'], [gamepad, 'gamepad']] as const) {
    button.addEventListener('click', () => {
      host.changeSettings({ [name]: !data[name] })
      updateChoices()
    }, { signal })
  }

  function showGuide(open: boolean) {
    guide.hidden = !open
    settings.hidden = open
    byId('options-title').textContent = open ? 'Touch controls' : 'Options'
    toggle.textContent = open ? 'Back to options' : 'Touch controls'
    guide.scrollTop = settings.scrollTop = 0
  }
  toggle.addEventListener('click', () => showGuide(guide.hidden), { signal })
  function showGuideFor(classicControls: boolean) {
    setHidden(byId('full-guide'), classicControls)
    setHidden(byId('classic-guide'), !classicControls)
  }

  // The Classic pad opens this page on touch down. Ignore the click from that same tap.
  let pressedBeforeOpening = false
  window.addEventListener('pointerdown', () => {
    pressedBeforeOpening = page.hidden
  }, { capture: true, signal })
  window.addEventListener('click', (event) => {
    if (pressedBeforeOpening && event.detail > 0 && page.contains(event.target as Node)) {
      event.preventDefault()
      event.stopPropagation()
    }
    pressedBeforeOpening = false
  }, { capture: true, signal })
  byId('options-done').addEventListener('click', host.closeOptions, { signal })

  // Leave native arrow, Tab and Space behavior intact, including on sliders.
  page.addEventListener('keydown', (event) => {
    event.stopPropagation()
    if (event.code === 'Escape') key(event.code)
  }, { signal })

  // Gamepad navigation uses the same controls and updates as a direct tap.
  function key(code: string) {
    if (page.hidden) return false
    if (code === 'Escape') {
      if (!guide.hidden) showGuide(false)
      else host.closeOptions()
      return true
    }
    const controls = [...page.querySelectorAll<HTMLElement>('button, input')].filter((el) => !el.closest('[hidden]'))
    const index = controls.findIndex((el) => el === document.activeElement)
    const active = controls[index]
    const step = code === 'ArrowUp' || code === 'ArrowLeft' ? -1 : 1
    if (active instanceof HTMLInputElement && (code === 'ArrowLeft' || code === 'ArrowRight')) {
      active.stepUp(step)
      active.dispatchEvent(new Event('input'))
    } else if (code.startsWith('Arrow')) {
      controls[index < 0 ? 0 : (index + step + controls.length) % controls.length].focus()
    } else if (code === 'Enter') active?.click()
    return true
  }
  function show(visible: boolean) {
    page.hidden = !visible
    if (!visible) return
    music()
    sound()
    updateChoices()
    showGuide(false)
  }
  return { show, key, showGuideFor }
}
