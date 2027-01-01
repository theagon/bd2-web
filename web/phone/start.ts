import { SAVE_SLOTS } from '../saves'
import { focusRow, renderSlot } from './storage'
import { episodeTitle } from '../titles'
import { previewUrl, UI } from '../ui'
import { byId, type PhoneHost, type PhoneView, type StartView } from './host'

const headings: Record<StartView, string> = {
  title: '',
  menu: 'Main menu',
  saves: 'Load game',
  heroes: 'Choose your dwarf',
  episodes: 'Choose an episode',
}

export function isStartView(view: PhoneView): view is StartView {
  return Object.hasOwn(headings, view)
}

// The game owns selection, unlocks and navigation for touch, keyboard and gamepad.
// Rebuild only on a screen change so scrolling never loses its place between frames.
export function bindStart(host: PhoneHost, signal: AbortSignal, openLayout: () => void) {
  const start = byId('phone-start')
  const list = byId('start-list')
  const back = byId('start-back')
  const hint = byId('start-hint')
  const episodes = host.plan.world.episodes
  let current: StartView | undefined
  let selected = -1

  function choice(label: string, image?: string) {
    const button = document.createElement('button')
    if (image) {
      const art = new Image()
      art.alt = ''
      art.draggable = false
      art.src = image
      button.append(art)
    }
    button.append(label)
    list.append(button)
    return button
  }

  function show(view: PhoneView) {
    current = isStartView(view) ? view : undefined
    start.hidden = !current
    if (!current) return
    start.querySelector('[aria-current]')?.removeAttribute('aria-current')
    selected = -1
    list.replaceChildren()
    list.scrollTop = 0
    hint.hidden = true
    hint.textContent = ''
    byId('start-title').hidden = view !== 'title'
    byId('start-content').hidden = view === 'title'
    byId('start-heading').textContent = headings[current]
    byId('start-footer').hidden = view !== 'menu'
    back.hidden = view === 'title' || view === 'menu'
    if (view === 'menu') {
      const entries = ['New game', 'Load game', 'Top scores', 'Options', 'How to play', 'Credits', 'Change player', 'Quit game']
      for (const entry of entries) choice(entry)
    } else if (view === 'heroes') {
      choice('Wizard', UI.portrait1)
      choice('Warrior', UI.portrait2)
    } else if (view === 'saves') {
      for (let slot = 1; slot <= SAVE_SLOTS; slot++) renderSlot(choice(''), slot, host)
      if (!list.querySelector('button:enabled')) {
        hint.hidden = false
        hint.textContent = 'No saved games'
      }
    } else if (view === 'episodes') {
      episodes.forEach((episode, index) => {
        const button = choice(episodeTitle(episode), previewUrl(episode.name))
        const status = host.episodeStatus(index)
        button.dataset.status = status
        if (status !== 'open') {
          const note = document.createElement('small')
          note.textContent = status === 'locked' ? 'Locked' : 'Completed'
          button.append(note)
        }
      })
    }
  }

  function updateSelection() {
    if (!current || current === 'title') return
    if (current === 'saves') {
      const error = host.storageError()
      if (error && hint.textContent !== error) {
        hint.hidden = false
        hint.textContent = error
      }
    }
    const index = host.startSelection()
    if (selected === index) return
    selected = index
    const active = list.querySelectorAll('button')[index] ?? back
    start.querySelector('[aria-current]')?.removeAttribute('aria-current')
    active.setAttribute('aria-current', 'true')
    if (current === 'episodes') {
      hint.hidden = active === back || host.episodeStatus(index) !== 'locked'
      if (!hint.hidden) hint.textContent = 'Complete ' + episodeTitle(episodes[index - 1]) + ' first.'
    }
    if (active !== back) active.scrollIntoView({ block: 'nearest' })
    if (list.contains(document.activeElement) || document.activeElement === back)
      focusRow(list, active)
  }

  list.addEventListener('focusin', (event) => {
    if (current !== 'saves' || !(event.target instanceof HTMLButtonElement)) return
    host.selectSlot(Array.from(list.children).indexOf(event.target))
  }, { signal })
  list.addEventListener('click', (event) => {
    const button = (event.target as Element).closest('button')
    if (!button || host.view() !== current || host.loading()) return
    host.chooseStart(Array.from(list.children).indexOf(button))
  }, { signal })
  byId('start-layout').addEventListener('click', openLayout, { signal })
  return { show, updateSelection }
}
