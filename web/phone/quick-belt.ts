import type { Slot } from '../shop'
import type { createArtwork } from './artwork'
import { byId, preference, remember, type PhoneHost } from './host'
import { bindTool } from './input'
import type { bindMenu } from './menu'

const holdMs = 420
const dragThreshold = 14

export function bindQuickBelt(
  host: PhoneHost,
  art: ReturnType<typeof createArtwork>,
  trigger: HTMLButtonElement,
  menu: ReturnType<typeof bindMenu>,
  signal: AbortSignal,
) {
  const row = byId('quick-belt')
  const inventory = host.inventory
  let pinned = preference('pin-belt') === 'yes'
  let press: { id: number; x: number; y: number; held: boolean; sliding: boolean } | undefined
  let timer: number | undefined
  let highlighted: HTMLButtonElement | undefined
  let lastWeapon: Slot | undefined
  let lastPinned: boolean | undefined

  // Stable targets let a second finger keep moving, even if a shot uses up a slot.
  const cells = inventory.belt.slots.map((_, index) => {
    const button = document.createElement('button')
    const count = document.createElement('span')
    count.className = 'quick-count'
    let slot: Slot | undefined
    let remaining = -1
    function select() {
      if (slot && inventory.belt.slots[index] === slot && !host.loading()) host.selectWeapon(slot)
    }
    const cancel = bindTool(button, select, signal)
    function update() {
      const entry = inventory.belt.slots[index]
      const weapon = entry?.item ? undefined : entry
      if (weapon !== slot) {
        cancel()
        slot = weapon
        remaining = -1
        if (slot) button.replaceChildren(art.weaponGlyph(slot), count)
        else button.replaceChildren()
      }
      if (button.hidden !== !slot) button.hidden = !slot
      if (!slot) return
      if (remaining !== slot.remaining) {
        remaining = slot.remaining
        const ammo = host.ammo(slot)
        count.textContent = ammo
        button.setAttribute('aria-label', art.label(slot) + (ammo ? ', ' + ammo + ' left' : ''))
      }
      const selected = String(inventory.belt.current === index)
      if (button.getAttribute('aria-pressed') !== selected) button.setAttribute('aria-pressed', selected)
    }
    return { button, update, select, cancel }
  })
  row.replaceChildren(...cells.map((cell) => cell.button))

  function refresh() {
    const weapon = inventory.weapon
    const hasChoice = inventory.belt.slots.some((s) => s && !s.item && s !== weapon)
    if (trigger.hidden === hasChoice) trigger.hidden = !hasChoice
    if (!hasChoice && press) cancelPress()
    const show = hasChoice && (pinned || !!press?.sliding)
    if (row.hidden === show) row.hidden = !show
    if (show) for (const cell of cells) cell.update()
    if (!weapon || (weapon === lastWeapon && pinned === lastPinned)) return
    lastWeapon = weapon
    lastPinned = pinned
    const action = pinned ? 'Collapse weapon belt' : 'Switch weapon'
    trigger.setAttribute('aria-label', action + ' · ' + art.label(weapon) + ' equipped')
    trigger.setAttribute('aria-controls', pinned ? 'quick-belt' : 'weapon-picker')
    trigger.setAttribute('aria-haspopup', pinned ? 'false' : 'dialog')
    trigger.classList.toggle('pinned', pinned)
  }

  function pin(value: boolean) {
    pinned = value
    remember('pin-belt', value ? 'yes' : 'no')
    refresh()
  }
  function tap() {
    if (pinned) pin(false)
    else menu.open(true)
  }
  function cancelPress() {
    window.clearTimeout(timer)
    press = undefined
    highlighted?.classList.remove('aimed')
    highlighted = undefined
    if (!pinned) row.hidden = true
  }
  function targetAt(event: PointerEvent) {
    const target = document.elementFromPoint(event.clientX, event.clientY)?.closest('button')
    return cells.find((cell) => cell.button === target)
  }

  // Tap for the paused picker, drag left for a single selection, or hold to pin.
  trigger.addEventListener(
    'pointerdown',
    (event) => {
      if (event.button !== 0 || press || host.loading()) return
      event.preventDefault()
      trigger.setPointerCapture(event.pointerId)
      press = { id: event.pointerId, x: event.clientX, y: event.clientY, sliding: false, held: false }
      if (!pinned)
        timer = window.setTimeout(() => {
          if (!press || press.sliding || trigger.hidden || host.loading()) return
          press.held = true
          pin(true)
        }, holdMs)
    },
    { signal },
  )
  trigger.addEventListener(
    'pointermove',
    (event) => {
      if (!press || press.id !== event.pointerId) return
      if (!press.sliding) {
        const dx = event.clientX - press.x
        if (Math.hypot(dx, event.clientY - press.y) <= dragThreshold) return
        if (dx >= 0) return cancelPress()
        window.clearTimeout(timer)
        press.sliding = true
        refresh()
      }
      highlighted?.classList.remove('aimed')
      highlighted = targetAt(event)?.button
      highlighted?.classList.add('aimed')
    },
    { signal },
  )
  trigger.addEventListener(
    'pointerup',
    (event) => {
      if (press?.id !== event.pointerId) return
      const { sliding, held } = press
      const target = sliding ? targetAt(event) : undefined
      cancelPress()
      if (target) target.select()
      else if (!held && !sliding && trigger.contains(document.elementFromPoint(event.clientX, event.clientY)))
        tap()
    },
    { signal },
  )
  for (const type of ['pointercancel', 'lostpointercapture'] as const) {
    trigger.addEventListener(
      type,
      (event) => {
        if (press?.id === event.pointerId) cancelPress()
      },
      { signal },
    )
  }
  trigger.addEventListener(
    'click',
    (event) => {
      if (event.detail === 0) tap()
    },
    { signal },
  )
  const cancelPin = bindTool(
    document.querySelector<HTMLButtonElement>('#pin-belt')!,
    () => {
      menu.dismiss()
      pin(true)
    },
    signal,
  )
  function cancel() {
    cancelPress()
    cancelPin()
    for (const cell of cells) cell.cancel()
  }
  signal.addEventListener('abort', cancel, { once: true })
  return { refresh, cancel }
}
