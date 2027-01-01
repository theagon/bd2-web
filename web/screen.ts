/// <reference types="vite/client" />
import { touchEnabled } from './touch'
import loadingArt from './ui/loading.jpg'

// Pin the link to the code in this build, even if main has advanced.
const revision = import.meta.env.VITE_REVISION
if (revision && /^[a-f0-9]{40}$/.test(revision)) {
  const link = document.createElement('a')
  link.className = 'revision'
  link.href = 'https://github.com/theagon/bd2-web/commit/' + revision
  link.target = '_blank'
  link.rel = 'noopener noreferrer'
  link.title = 'View this build on GitHub'
  link.textContent = 'Build ' + revision.slice(0, 7)
  document.querySelector('.credit')!.after(link)
  document.querySelector('#pad .support')!.after(link.cloneNode(true))
}

const overlay = document.getElementById('loading')!
const status = document.getElementById('status')!
const fill = document.getElementById('fill')!
const retry = document.getElementById('retry') as HTMLButtonElement
const button = document.getElementById('fullscreen') as HTMLButtonElement
const help = document.getElementById('fullscreen-help')
const closeHelp = document.getElementById('fullscreen-help-close') as HTMLButtonElement | null
const root = document.documentElement
const webkitDocument = document as Document & {
  webkitFullscreenEnabled?: boolean
  webkitFullscreenElement?: Element | null
  webkitExitFullscreen?: () => Promise<void> | void
}
const webkitRoot = root as HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void> | void
}
const standalone =
  matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true
export const fullscreenElement = () =>
  document.fullscreenElement || webkitDocument.webkitFullscreenElement || null
export const canFullscreen =
  !!(document.fullscreenEnabled || webkitDocument.webkitFullscreenEnabled) &&
  !!(root.requestFullscreen || webkitRoot.webkitRequestFullscreen)
overlay.style.backgroundImage = `url("${loadingArt}")`
let label = ''
export const loading = {
  show(text: string) {
    label = text
    overlay.hidden = false
    status.textContent = text
    fill.style.width = '0%'
    retry.hidden = true
  },
  progress(done: number, total: number) {
    const percent = Math.floor((100 * done) / total) + '%'
    fill.style.width = percent
    status.textContent = label + ' · ' + percent
  },
  hide() {
    overlay.hidden = true
  },
  error(again: () => void) {
    overlay.hidden = false
    status.textContent = 'Download interrupted'
    retry.hidden = false
    retry.onclick = again
  },
}

let timeout: number
function showControl() {
  clearTimeout(timeout)
  button.classList.remove('quiet')
  if (fullscreenElement() || window.innerWidth < 918)
    timeout = window.setTimeout(() => button.classList.add('quiet'), 2200)
}
let helpTrigger: HTMLElement = button
export function dismissFullscreenHelp() {
  if (!help || help.hidden) return false
  help.hidden = true
  helpTrigger.focus({ preventScroll: true })
  return true
}

export async function toggleFullscreen(trigger: HTMLElement = button) {
  if (!canFullscreen) {
    if (!help) return
    helpTrigger = trigger
    help.hidden = false
    closeHelp?.focus()
    return
  }
  try {
    if (fullscreenElement()) {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await webkitDocument.webkitExitFullscreen?.()
    } else {
      if (root.requestFullscreen) await root.requestFullscreen()
      else await webkitRoot.webkitRequestFullscreen?.()
    }
    button.blur()
  } catch {
    button.title = 'Full screen unavailable. Try F11.'
  }
}
function syncControl() {
  const full = !!fullscreenElement()
  const name = full ? 'Exit full screen' : 'Full screen'
  button.setAttribute('aria-label', name)
  button.title = name + ' (F)'
  button
    .querySelector('path')!
    .setAttribute(
      'd',
      full ? 'M9 3V9H3 M15 3V9H21 M21 15H15V21 M3 15H9V21' : 'M3 9V3H9 M15 3H21V9 M21 15V21H15 M9 21H3V15',
    )
  showControl()
}
export const showFullscreenHelp = touchEnabled && !canFullscreen && !standalone
if (canFullscreen || showFullscreenHelp) {
  button.hidden = false
  button.onclick = () => void toggleFullscreen()
  if (showFullscreenHelp) {
    button.setAttribute('aria-label', 'Play full screen')
    button.title = 'Play full screen'
    if (help && closeHelp) {
      closeHelp.onclick = dismissFullscreenHelp
      help.addEventListener('click', (event) => {
        if (event.target === help) dismissFullscreenHelp()
      })
    }
  } else {
    document.addEventListener('fullscreenchange', syncControl)
    document.addEventListener('webkitfullscreenchange', syncControl)
    window.addEventListener('keydown', (event) => {
      if (document.documentElement.dataset.textEntry === 'true') return
      const target = event.target
      if (
        target instanceof HTMLElement &&
        target.closest('input, textarea, select, [contenteditable="true"]')
      )
        return
      const toggleKey =
        event.code === 'F11' ||
        (event.code === 'Enter' && event.altKey) ||
        (event.code === 'KeyF' && !event.repeat && !event.ctrlKey && !event.metaKey && !event.altKey)
      if (toggleKey) void toggleFullscreen()
    })
    for (const name of ['pointermove', 'pointerdown', 'resize']) window.addEventListener(name, showControl)
    showControl()
  }
}

const labels: Record<string, string> = {
  ArrowLeft: '←',
  ArrowRight: '→',
  ArrowUp: '↑',
  ArrowDown: '↓',
  Space: 'Space',
  ControlLeft: 'Ctrl',
  ControlRight: 'Ctrl',
  Escape: 'Esc',
  Enter: 'Enter',
  KeyZ: 'Z',
  KeyX: 'X',
}
const keys = document.querySelectorAll<HTMLElement>('.keys kbd')
for (const key of keys) {
  if ('←→↑↓'.includes(key.innerText)) key.dataset.arrow = ''
}
export function highlightKeys(pressed: ReadonlySet<string>) {
  const active = new Set(Array.from(pressed, (code) => labels[code]))
  for (const key of keys) key.classList.toggle('pressed', active.has(key.textContent ?? ''))
}
