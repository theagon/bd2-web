import { byId, type PhoneHost } from './host'
import type { createArtwork } from './artwork'
import { canFullscreen, fullscreenElement, toggleFullscreen } from '../screen'
import { bindTool } from './input'

type Artwork = ReturnType<typeof createArtwork>
export type Layout = 'classic' | 'full'

// Keep a six-weapon belt on one line. Screen readers retain the full shop names.
const shortNames: Record<string, string> = {
  bt_charge: 'Bolt',
  bt_crescent: 'Crescent',
  bt_storm: 'Whirlpool',
  bt_astralrain: 'Rain',
  bt_barrel: 'Barrel',
  bt_circular: 'Cutter',
  bt_golem: 'Golem',
  bt_summon_chopper: 'Chopper',
  bt_hammer: 'Spirit axe',
}

function renderWeapons(host: PhoneHost, artwork: Artwork, dismiss: () => void, signal: AbortSignal) {
  const armory = byId('armory')
  const belt = host.inventory.belt
  const options: HTMLButtonElement[] = []
  belt.slots.forEach((slot, index) => {
    if (!slot || slot.item) return
    const button = document.createElement('button')
    const socket = document.createElement('span')
    socket.className = 'weapon-socket'
    socket.append(artwork.weaponGlyph(slot))
    const name = document.createElement('span')
    const fullName = artwork.label(slot)
    name.textContent = shortNames[slot.name] ?? fullName
    button.append(socket, name)
    const ammo = host.ammo(slot)
    if (ammo) {
      const count = document.createElement('span')
      count.className = 'rounds'
      count.textContent = ammo
      socket.append(count)
    }
    button.setAttribute('aria-label', fullName + (ammo ? ', ' + ammo + ' left' : ''))
    button.setAttribute('aria-pressed', String(index === belt.current))
    bindTool(
      button,
      () => {
        host.selectWeapon(slot)
        dismiss()
      },
      signal,
    )
    options.push(button)
  })
  armory.replaceChildren(...options)
  bindTool(document.querySelector<HTMLButtonElement>('#close-weapons')!, dismiss, signal)
}

function renderStatus(host: PhoneHost, artwork: Artwork) {
  const timers = byId('timers')
  timers.replaceChildren()
  for (const slot of host.inventory.belt.slots) {
    if (!slot?.item) continue
    const row = document.createElement('span')
    row.textContent = artwork.label(slot) + ' · ' + Math.trunc(slot.remaining / 60) + 's'
    timers.append(row)
  }
  timers.hidden = !timers.childElementCount
}

export function bindMenu(
  host: PhoneHost,
  artwork: Artwork,
  signal: AbortSignal,
  setLayout: (mode: Layout) => void,
  clear: () => void,
) {
  const menu = byId('phone-menu')
  const picker = byId('weapon-picker')
  let pickerListeners: AbortController | undefined
  let keyboardTrigger: HTMLElement | null = null
  const expand = byId('expand')
  function updateFullscreenLabel() {
    expand.hidden = !canFullscreen
    expand.textContent = fullscreenElement() ? 'Show browser bars' : 'Hide browser bars'
  }
  function dismiss() {
    pickerListeners?.abort()
    pickerListeners = undefined
    menu.hidden = true
    picker.hidden = true
    byId('controls-overlay').classList.remove('choosing-weapon')
    byId('pad').inert = false
    byId('controls-overlay').inert = false
    keyboardTrigger?.focus({ preventScroll: true })
    keyboardTrigger = null
    clear()
  }
  function open(weapons = false) {
    if (!menu.hidden || !byId('rotatePhone').hidden || host.loading()) return
    if (!host.playing() && !host.canChooseLayout()) return
    keyboardTrigger = document.querySelector<HTMLElement>(
      '#controls-overlay button:focus-visible, #layout-button:focus-visible',
    )
    clear()
    byId('pad').inert = true
    byId('controls-overlay').inert = true
    byId('controls-overlay').classList.toggle('choosing-weapon', weapons)
    byId('pause-book').hidden = weapons
    picker.hidden = !weapons
    menu.setAttribute('aria-label', weapons ? 'Switch weapon' : 'Game settings')
    if (weapons) {
      pickerListeners = new AbortController()
      renderWeapons(host, artwork, dismiss, pickerListeners.signal)
    } else {
      const playing = host.playing()
      byId('roomTitle').textContent = playing ? byId('room-name').textContent : 'Mobile layout'
      byId('game-actions').hidden = byId('stats').hidden = !playing
      byId('continue').textContent = playing ? 'Resume' : 'Done'
      const [found, total] = host.keys()
      byId('stats').textContent =
        'Room ' + host.hero.room + '  ·  Score ' + host.inventory.score + '  ·  Keys ' + found + ' / ' + total
      if (playing) renderStatus(host, artwork)
      else byId('timers').hidden = true
      updateFullscreenLabel()
    }
    menu.hidden = false
    if (weapons && keyboardTrigger)
      picker.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus({ preventScroll: true })
    if (!weapons) {
      byId('pause-book').scrollTop = 0
      if (keyboardTrigger) byId('continue').focus({ preventScroll: true })
    }
  }
  menu.addEventListener(
    'pointerdown',
    (event) => {
      if (picker.hidden || (event.target as Element).closest('button')) return
      event.preventDefault()
      dismiss()
    },
    { signal },
  )
  for (const button of byId('modes').querySelectorAll('button')) {
    button.addEventListener(
      'click',
      () => {
        const mode = button.dataset.mode === 'full' ? 'full' : 'classic'
        setLayout(mode)
        if (!byId('rotatePhone').hidden) dismiss()
      },
      { signal },
    )
  }
  expand.addEventListener('click', () => void toggleFullscreen(), { signal })
  for (const type of ['fullscreenchange', 'webkitfullscreenchange'])
    document.addEventListener(type, updateFullscreenLabel, { signal })
  byId('phone-map').addEventListener(
    'click',
    () => {
      dismiss()
      host.openMap()
    },
    { signal },
  )
  byId('continue').addEventListener('click', dismiss, { signal })
  byId('game-menu-button').addEventListener(
    'click',
    () => {
      dismiss()
      host.openGameMenu()
    },
    { signal },
  )
  byId('vertical').addEventListener(
    'click',
    () => {
      setLayout('classic')
      dismiss()
    },
    { signal },
  )
  window.addEventListener(
    'keydown',
    (event) => {
      if (menu.hidden && byId('rotatePhone').hidden) return
      if (event.code === 'Escape' && !menu.hidden) dismiss()
      // Keep the browser's default Tab, Space and Enter behavior inside the dialog.
      event.stopImmediatePropagation()
    },
    { capture: true, signal },
  )
  return { open, dismiss }
}
