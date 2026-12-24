/// <reference types="vite/client" />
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
  if (document.fullscreenElement || window.innerWidth < 918)
    timeout = window.setTimeout(() => button.classList.add('quiet'), 2200)
}
async function toggle() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
    button.blur()
  } catch {
    button.title = 'Full screen unavailable. Try F11.'
  }
}
if (document.fullscreenEnabled) {
  button.hidden = false
  button.onclick = toggle
  document.addEventListener('fullscreenchange', () => {
    const full = !!document.fullscreenElement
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
  })
  window.addEventListener('keydown', (e) => {
    if (e.code === 'KeyF' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) void toggle()
  })
  for (const name of ['pointermove', 'pointerdown', 'resize']) window.addEventListener(name, showControl)
  showControl()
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
function highlight(event: KeyboardEvent) {
  if (event.repeat) return
  const label = labels[event.code]
  if (!label) return
  for (const key of keys) {
    if (key.textContent === label) key.classList.toggle('pressed', event.type === 'keydown')
  }
}
window.addEventListener('keydown', highlight)
window.addEventListener('keyup', highlight)
window.addEventListener('blur', () => keys.forEach((key) => key.classList.remove('pressed')))
