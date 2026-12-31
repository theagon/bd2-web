import { readSave, SAVE_SLOTS } from '../saves'
import { episodeTitle } from '../titles'
import { byId, type PhoneHost } from './host'

export function renderSlot(button: HTMLButtonElement, slot: number, host: PhoneHost, saving = false) {
  const save = readSave(slot)
  const label = document.createElement('span')
  const name = save ? episodeTitle(host.plan.world.episodes[save.episode]) : 'Empty'
  label.textContent = slot + '.  ' + name
  if (save) {
    const detail = document.createElement('small')
    const hero = save.hero === 1 ? 'Wizard' : 'Warrior'
    detail.textContent = hero + ' · Room ' + (save.levelY * 80 + save.levelX) + ' · Score ' + save.score
    label.append(detail)
  }
  button.disabled = !saving && !save
  button.replaceChildren(label)
}

export function bindStorage(host: PhoneHost, signal: AbortSignal) {
  const sheet = byId('phone-storage')
  const list = byId('save-slots')
  const hint = byId('storage-hint')
  const dialog = byId('overwrite-dialog') as HTMLDialogElement
  const episodes = host.plan.world.episodes
  let selected = -1
  let guidance = ''
  let replace: (() => void) | undefined

  const rows = Array.from({ length: SAVE_SLOTS }, (_, index) => {
    const button = document.createElement('button')
    button.addEventListener('click', () => host.chooseSlot(index), { signal })
    return button
  })
  list.replaceChildren(...rows)
  byId('storage-back').addEventListener('click', () => host.action('Escape'), { signal })
  byId('cancel-overwrite').addEventListener('click', () => dialog.close(), { signal })
  byId('confirm-overwrite').addEventListener('click', () => {
    dialog.close()
    replace?.()
  }, { signal })
  dialog.addEventListener('keydown', (event) => event.stopPropagation(), { signal })

  function show(visible: boolean) {
    sheet.hidden = !visible
    if (dialog.open) dialog.close()
    replace = undefined
    if (!visible) return
    selected = -1
    const saving = host.storageMode() === 'save'
    byId('storage-title').textContent = saving ? 'Save game' : 'Load game'
    rows.forEach((button, index) => renderSlot(button, index + 1, host, saving))
    guidance = saving ? 'Choose a slot' : rows.every(row => row.disabled) ? 'No saved games' : 'Choose a save'
    list.scrollTop = 0
  }

  function refresh() {
    const message = host.storageError() || guidance
    if (hint.textContent !== message) hint.textContent = message
    const index = host.storageSelection()
    if (index === selected) return
    selected = index
    for (const row of rows) row.removeAttribute('aria-current')
    const row = rows[index]
    row.setAttribute('aria-current', 'true')
    row.scrollIntoView({ block: 'nearest' })
    if (list.contains(document.activeElement)) row.focus({ preventScroll: true })
  }

  function askOverwrite(slot: number, save: () => void) {
    if (sheet.hidden) return false
    const previous = readSave(slot)
    if (!previous) return false
    byId('overwrite-slot').textContent = slot + '. ' + episodeTitle(episodes[previous.episode]) + ' · Score ' + previous.score
    replace = save
    dialog.showModal()
    return true
  }

  return { show, refresh, askOverwrite, confirming: () => dialog.open }
}
