const pad = document.getElementById('pad')!
const dpad = document.getElementById('dpad')!
type HeldPointer = { code: string; touch: boolean; x: number; y: number }
const pointers = new Map<number, HeldPointer>()
// A tap can begin and end between two simulation ticks.
const taps = new Set<string>()
export function finishInputTick() {
  taps.clear()
}
let select = false
let dispatch: (code: string) => void = () => {}
export const touchEnabled =
  matchMedia('(pointer:coarse)').matches || new URLSearchParams(location.search).get('touch') === '1'
if (touchEnabled) document.documentElement.classList.add('touch')

export function held(code: string) {
  if (taps.has(code)) return true
  for (const pointer of pointers.values()) if (pointer.code === code) return true
  return false
}
function refresh() {
  const codes = new Set([...pointers.values()].map((pointer) => pointer.code))
  for (const button of pad.querySelectorAll<HTMLElement>('[data-code]'))
    button.classList.toggle('pressed', codes.has(button.dataset.code!))
}
export function clearTouch() {
  taps.clear()
  pointers.clear()
  refresh()
}
export function touchMode(menu: boolean) {
  if (menu === select) return
  select = menu
  clearTouch()
  pad.classList.toggle('selecting', menu)
  document.querySelector('#jump span')!.textContent = menu ? 'Back' : 'Jump'
  document.querySelector('#attack span')!.textContent = menu ? 'OK' : 'Attack'
}
function direction(e: PointerEvent) {
  const r = dpad.getBoundingClientRect()
  const x = e.clientX - r.left - r.width / 2,
    y = e.clientY - r.top - r.height / 2
  if (Math.hypot(x, y) < r.width * 0.13) return ''
  return Math.abs(x) > Math.abs(y) ? (x > 0 ? 'ArrowRight' : 'ArrowLeft') : y > 0 ? 'ArrowDown' : 'ArrowUp'
}
function press(id: number, code: string, point?: Omit<HeldPointer, 'code'>) {
  const current = pointers.get(id)
  const x = point?.x ?? current?.x ?? 0
  const y = point?.y ?? current?.y ?? 0
  if (current?.code === code) {
    current.x = x
    current.y = y
    return
  }
  pointers.set(id, { code, touch: point?.touch ?? current?.touch ?? false, x, y })
  refresh()
  if (!code) return
  if (!select && (code === 'Space' || code === 'ControlLeft' || code === 'ArrowDown')) taps.add(code)
  dispatch(select && code === 'Space' ? 'Escape' : select && code === 'ControlLeft' ? 'Enter' : code)
}
function release(id: number, cancelled = false) {
  const pointer = pointers.get(id)
  if (!pointer) return
  if (cancelled) taps.delete(pointer.code)
  pointers.delete(id)
  refresh()
}
function releaseLostTouches(event: TouchEvent) {
  const touched = [...pointers].filter(([, pointer]) => pointer.touch)
  if (touched.length <= event.touches.length) return
  const keep = new Set<number>()
  for (const touch of [...event.touches]) {
    let match: number | undefined
    let nearest = Infinity
    for (const [id, pointer] of touched) {
      if (keep.has(id)) continue
      const distance = Math.hypot(pointer.x - touch.clientX, pointer.y - touch.clientY)
      if (distance < nearest) {
        nearest = distance
        match = id
      }
    }
    if (match !== undefined) keep.add(match)
  }
  let changed = false
  for (const [id, pointer] of touched) {
    if (keep.has(id)) continue
    if (event.type === 'touchcancel') taps.delete(pointer.code)
    pointers.delete(id)
    changed = true
  }
  if (changed) refresh()
}
export function bindTouch(action: (code: string) => void) {
  dispatch = action
  clearTouch()
}
if (touchEnabled) {
  pad.addEventListener('contextmenu', (e) => e.preventDefault())
  const stopGesture = (event: Event) => event.preventDefault()
  for (const type of ['gesturestart', 'gesturechange', 'gestureend'])
    document.addEventListener(type, stopGesture, { passive: false })
  document.addEventListener('dblclick', stopGesture, { passive: false })
  document.addEventListener(
    'touchmove',
    (event) => {
      if (event.touches.length > 1) event.preventDefault()
    },
    { passive: false },
  )
  // Prevent double-tap zoom on the playfield without swallowing the second
  // click when a player opens a dialog and immediately chooses a button.
  const keepsClick = (target: EventTarget | null) =>
    target instanceof Element && !!target.closest('a, button, input, select, textarea, dialog, #loading, #fullscreen-help')
  let multiTouch = false
  let lastTouchEnd = -1
  document.addEventListener(
    'touchstart',
    (event) => {
      if (event.touches.length > 1) multiTouch = true
    },
    { passive: true },
  )
  document.addEventListener(
    'touchend',
    (event) => {
      if (event.touches.length) return
      const single = !multiTouch && event.changedTouches.length === 1 && !keepsClick(event.target)
      multiTouch = false
      const now = event.timeStamp
      if (single && lastTouchEnd >= 0 && now - lastTouchEnd <= 300) event.preventDefault()
      lastTouchEnd = single ? now : -1
    },
    { passive: false },
  )
  document.addEventListener(
    'touchcancel',
    () => {
      multiTouch = false
      lastTouchEnd = -1
    },
    { passive: true },
  )
  for (const type of ['touchstart', 'touchend', 'touchcancel'] as const)
    document.addEventListener(type, releaseLostTouches, { passive: true })
  pad.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return
    const target = e.target as HTMLElement
    const control = dpad.contains(target) ? dpad : target.closest<HTMLElement>('[data-code]')
    if (!control) return
    e.preventDefault()
    control.setPointerCapture(e.pointerId)
    press(e.pointerId, control === dpad ? direction(e) : control.dataset.code!, {
      x: e.clientX,
      y: e.clientY,
      touch: e.pointerType === 'touch',
    })
  })
  dpad.addEventListener('pointermove', (e) => {
    if (!pointers.has(e.pointerId)) return
    press(e.pointerId, direction(e), {
      x: e.clientX,
      y: e.clientY,
      touch: e.pointerType === 'touch',
    })
  })
  const releasePointer = (e: PointerEvent) => release(e.pointerId, e.type === 'pointercancel')
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
    window.addEventListener(type, releasePointer, { capture: true })
  window.addEventListener('blur', clearTouch)
  window.addEventListener('pagehide', clearTouch)
  document.addEventListener('visibilitychange', clearTouch)
  window.addEventListener('orientationchange', () => {
    clearTouch()
    window.scrollTo(0, 0)
  })
}
