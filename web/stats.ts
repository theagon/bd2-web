import { fetchGlobalStats, type GlobalStats } from './globalStats'
import {
  DWARVES,
  formatDuration,
  formatNumber,
  readStats,
  type PlayerStatsData,
} from './playerStats'
import { episodeTitle, episodeTitleAt } from './titles'

function byId<T extends HTMLElement>(id: string) {
  const element = document.getElementById(id)
  if (!element) throw new Error(`Missing #${id}`)
  return element as T
}

const empty = byId<HTMLParagraphElement>('empty')
const dwarves = byId<HTMLDivElement>('dwarves')
const episodesEmpty = byId<HTMLParagraphElement>('episodes-empty')
const episodesWrap = byId<HTMLDivElement>('episodes-wrap')
const episodesBody = byId<HTMLTableSectionElement>('episodes-body')
const globalLoading = byId<HTMLParagraphElement>('global-loading')
const globalUnavailable = byId<HTMLParagraphElement>('global-unavailable')
const globalContent = byId<HTMLDivElement>('global-content')
const globalEpisodesEmpty = byId<HTMLParagraphElement>('global-episodes-empty')
const globalEpisodesWrap = byId<HTMLDivElement>('global-episodes-wrap')
const globalEpisodesBody = byId<HTMLTableSectionElement>('global-episodes-body')

function setText(id: string, text: string) {
  byId(id).textContent = text
}

function dwarfCard(id: 1 | 2, name: string, icon: string, timeMs: number, kills: number) {
  const card = document.createElement('article')
  card.className = 'dwarf'
  card.dataset.dwarf = String(id)
  const image = document.createElement('img')
  image.src = icon
  image.alt = ''
  image.width = 64
  image.height = 64
  const body = document.createElement('div')
  const heading = document.createElement('h3')
  heading.textContent = name
  const list = document.createElement('dl')
  const rows: [string, string, string][] = [
    ['Time played', 'time', formatDuration(timeMs)],
    ['Enemies defeated', 'kills', formatNumber(kills)],
  ]
  for (const [label, field, value] of rows) {
    const row = document.createElement('div')
    const term = document.createElement('dt')
    term.textContent = label
    const detail = document.createElement('dd')
    detail.dataset.field = field
    detail.textContent = value
    row.append(term, detail)
    list.append(row)
  }
  body.append(heading, list)
  card.append(image, body)
  return card
}

function episodeRows(counts: Record<string, number>) {
  const entries = Object.entries(counts).filter(([, count]) => count > 0)
  entries.sort((a, b) => b[1] - a[1] || episodeTitle({ name: a[0] }).localeCompare(episodeTitle({ name: b[0] })))
  return entries
}

function render(data: PlayerStatsData) {
  const active =
    data.playMs > 0 ||
    data.kills > 0 ||
    data.episodesCompleted > 0 ||
    data.deaths > 0 ||
    data.roomsVisited > 0 ||
    data.itemsCollected > 0 ||
    data.secretGems > 0 ||
    data.shopPurchases > 0 ||
    data.bestScore > 0
  empty.hidden = active

  setText('stat-play', formatDuration(data.playMs))
  setText('stat-kills', formatNumber(data.kills))
  setText('stat-boss-kills', formatNumber(data.bossKills))
  setText('stat-episodes', formatNumber(data.episodesCompleted))
  setText('stat-deaths', formatNumber(data.deaths))
  setText('stat-game-overs', formatNumber(data.gameOvers))
  setText('stat-rooms', formatNumber(data.roomsVisited))
  setText('stat-items', formatNumber(data.itemsCollected))
  setText('stat-secret-gems', formatNumber(data.secretGems))
  setText('stat-purchases', formatNumber(data.shopPurchases))
  setText('stat-gold-spent', formatNumber(data.goldSpent))
  setText('stat-best-score', formatNumber(data.bestScore))

  dwarves.replaceChildren(
    ...DWARVES.map((dwarf) =>
      dwarfCard(
        dwarf.id,
        dwarf.name,
        dwarf.icon,
        data.dwarfMs[dwarf.id - 1],
        data.dwarfKills[dwarf.id - 1],
      ),
    ),
  )

  const rows = episodeRows(data.completedEpisodes)
  episodesEmpty.hidden = rows.length > 0
  episodesWrap.hidden = rows.length === 0
  episodesBody.replaceChildren(
    ...rows.map(([name, count]) => {
      const row = document.createElement('tr')
      row.dataset.episode = name
      const title = document.createElement('td')
      title.textContent = episodeTitle({ name })
      const countCell = document.createElement('td')
      countCell.className = 'count'
      countCell.textContent = formatNumber(count)
      row.append(title, countCell)
      return row
    }),
  )
}

function globalEpisodeRow(entry: GlobalStats['episodes'][number]) {
  const row = document.createElement('tr')
  row.dataset.episode = String(entry.episode)
  const title = document.createElement('td')
  title.textContent = episodeTitleAt(entry.episode)
  const submissions = document.createElement('td')
  submissions.className = 'count'
  submissions.textContent = formatNumber(entry.submissions)
  const average = document.createElement('td')
  average.className = 'count'
  average.textContent = formatNumber(entry.averageScore)
  const best = document.createElement('td')
  best.className = 'count'
  best.textContent = formatNumber(entry.bestScore)
  row.append(title, submissions, average, best)
  return row
}

function renderGlobal(data: GlobalStats) {
  setText('global-players', formatNumber(data.players))
  setText('global-submissions', formatNumber(data.submissions))
  setText('global-total-score', formatNumber(data.totalScore))
  setText('global-average-score', formatNumber(data.averageScore))
  setText('global-best-score', formatNumber(data.bestScore))

  globalEpisodesEmpty.hidden = data.episodes.length > 0
  globalEpisodesWrap.hidden = data.episodes.length === 0
  globalEpisodesBody.replaceChildren(...data.episodes.map(globalEpisodeRow))

  const dates = []
  if (data.firstSubmission) dates.push(`first posted ${data.firstSubmission.slice(0, 10)}`)
  if (data.lastSubmission) dates.push(`latest ${data.lastSubmission.slice(0, 10)}`)
  setText(
    'global-updated',
    `${dates.length ? `${dates.join(' · ')}. ` : ''}Live submissions only; the 2008 archive on the Hall of Fame is not included.`,
  )
  globalLoading.hidden = true
  globalUnavailable.hidden = true
  globalContent.hidden = false
}

function showGlobalUnavailable() {
  globalLoading.hidden = true
  globalUnavailable.hidden = false
}

render(readStats())
fetchGlobalStats().then(renderGlobal).catch(showGlobalUnavailable)
