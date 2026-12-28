import {
  fetchGlobalScores,
  type GlobalBoardEntry,
  type GlobalRecentEntry,
  type GlobalScores,
} from './globalScores'

type View = 'top' | 'new'

const byId = <T extends HTMLElement>(id: string): T => {
  const element = document.getElementById(id)
  if (!element) throw new Error(`Missing #${id}`)
  return element as T
}

const topBody = byId<HTMLTableSectionElement>('live-top-body')
const recentBody = byId<HTMLTableSectionElement>('live-recent-body')
const recentWrap = byId<HTMLDivElement>('live-recent-wrap')
const recentEmpty = byId<HTMLParagraphElement>('live-recent-empty')
const liveStatus = byId<HTMLParagraphElement>('live-status')
const liveMeta = byId<HTMLParagraphElement>('live-meta')
const newCount = byId<HTMLSpanElement>('new-count')
const tabsWrap = byId<HTMLDivElement>('live-tabs')
const panels: Record<View, HTMLElement> = {
  top: byId<HTMLDivElement>('panel-top'),
  new: byId<HTMLDivElement>('panel-new'),
}
const tabs = [...document.querySelectorAll<HTMLButtonElement>('[data-live-view]')]

const day = (value: string) => value.slice(0, 10)

function textCell(className: string, text: string) {
  const cell = document.createElement('td')
  cell.className = className
  cell.textContent = text
  return cell
}

function playerCell(name: string) {
  const cell = document.createElement('td')
  cell.className = 'who'
  const player = document.createElement('span')
  player.className = 'player'
  player.textContent = name
  cell.append(player)
  return cell
}

function topRow(entry: GlobalBoardEntry) {
  const row = document.createElement('tr')
  row.dataset.source = entry.source
  const origin = document.createElement('td')
  origin.className = 'date'
  const badge = document.createElement('span')
  badge.className = `badge badge-${entry.source === 'live' ? 'new' : '2008'}`
  badge.textContent = entry.source === 'live' ? `New · ${day(entry.date)}` : '2008'
  origin.append(badge)
  row.append(
    textCell('rank', String(entry.rank)),
    playerCell(entry.name),
    textCell('score', String(entry.score)),
    origin,
  )
  return row
}

function recentRow(entry: GlobalRecentEntry, index: number) {
  const row = document.createElement('tr')
  row.append(
    textCell('rank', String(index + 1)),
    playerCell(entry.name),
    textCell('score', String(entry.score)),
    textCell('date', day(entry.date)),
    textCell('date', entry.rank === null ? '-' : `#${entry.rank}`),
  )
  return row
}

function selectView(view: View) {
  for (const tab of tabs) {
    const selected = tab.dataset.liveView === view
    tab.setAttribute('aria-selected', String(selected))
    tab.tabIndex = selected ? 0 : -1
  }
  panels.top.hidden = view !== 'top'
  panels.new.hidden = view !== 'new'
}

function render(data: GlobalScores) {
  topBody.replaceChildren(...data.board.map(topRow))
  recentBody.replaceChildren(...data.recent.map(recentRow))
  newCount.textContent = String(data.stats.live)
  recentEmpty.hidden = data.recent.length > 0
  recentWrap.hidden = data.recent.length === 0
  const submissions = `${data.stats.live} new score${data.stats.live === 1 ? '' : 's'} submitted`
  liveStatus.textContent = data.stats.updated
    ? `Live · ${submissions} · latest ${day(data.stats.updated)}`
    : 'Live · no new scores yet'
  liveStatus.classList.add('connected')
  liveMeta.textContent = `Top ${data.stats.boardSize} · seeded with the final GameOver-Games online ranking from 19 September 2008 and updated with new scores from the browser game.`
  tabsWrap.hidden = false
  selectView('top')
}

function unavailable() {
  liveStatus.textContent =
    'Live scores are unavailable right now. The final September 2008 ranking is preserved in the archive below.'
  liveStatus.classList.add('error')
  liveMeta.textContent = ''
  tabsWrap.hidden = true
  panels.top.hidden = true
  panels.new.hidden = true
}

tabsWrap.hidden = true
for (const tab of tabs) {
  tab.addEventListener('click', () => selectView(tab.dataset.liveView as View))
  tab.addEventListener('keydown', (event) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
    const current = tabs.indexOf(tab)
    let next = current
    if (event.key === 'ArrowLeft') next = (current + tabs.length - 1) % tabs.length
    if (event.key === 'ArrowRight') next = (current + 1) % tabs.length
    if (event.key === 'Home') next = 0
    if (event.key === 'End') next = tabs.length - 1
    event.preventDefault()
    tabs[next].focus()
    selectView(tabs[next].dataset.liveView as View)
  })
}

fetchGlobalScores().then(render).catch(unavailable)
