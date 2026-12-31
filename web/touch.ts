const pad = document.getElementById('pad')!
const dpad = document.getElementById('dpad')!
const pointers = new Map<number, string>()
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
  for (const key of pointers.values()) if (key === code) return true
  return false
}
function refresh() {
  for (const button of pad.querySelectorAll<HTMLElement>('[data-code]'))
    button.classList.toggle('pressed', [...pointers.values()].includes(button.dataset.code!))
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
function press(id: number, code: string) {
  if (pointers.get(id) === code) return
  pointers.set(id, code)
  refresh()
  if (!code) return
  if (!select && (code === 'Space' || code === 'ControlLeft' || code === 'ArrowDown')) taps.add(code)
  dispatch(select && code === 'Space' ? 'Escape' : select && code === 'ControlLeft' ? 'Enter' : code)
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
  const keepsClick = (target: EventTarget | null) =>
    target instanceof Element &&
    !!target.closest(
      'a, #fullscreen, #loading, #fullscreen-help, #phone-menu, #phone-start, #phone-options, #shop-controls, #slot-controls, #buy-dialog, #phone-paper, #phone-tools, #room-map, #rotatePhone, #layout-button, #score-entry',
    )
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
  pad.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return
    const target = e.target as HTMLElement
    const control = dpad.contains(target) ? dpad : target.closest<HTMLElement>('[data-code]')
    if (!control) return
    e.preventDefault()
    control.setPointerCapture(e.pointerId)
    press(e.pointerId, control === dpad ? direction(e) : control.dataset.code!)
  })
  dpad.addEventListener('pointermove', (e) => {
    if (pointers.has(e.pointerId)) press(e.pointerId, direction(e))
  })
  const release = (e: PointerEvent) => {
    if (e.type === 'pointercancel') taps.delete(pointers.get(e.pointerId) ?? '')
    if (pointers.delete(e.pointerId)) refresh()
  }
  pad.addEventListener('pointerup', release)
  pad.addEventListener('pointercancel', release)
  pad.addEventListener('lostpointercapture', release)
  window.addEventListener('blur', clearTouch)
  document.addEventListener('visibilitychange', clearTouch)
  window.addEventListener('orientationchange', () => {
    clearTouch()
    window.scrollTo(0, 0)
  })
}
