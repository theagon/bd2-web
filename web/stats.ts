import { fetchGlobalStats, type GlobalStats } from './globalStats'
import {
  DWARVES,
  formatDuration,
  formatNumber,
  hasRecordedStats,
  readStats,
  type PlayerStatsData,
} from './playerStats'
import { productTitle } from './products'
import { enemyTitle, episodeTitle, episodeTitleAt } from './titles'

function byId<T extends HTMLElement>(id: string) {
  const element = document.getElementById(id)
  if (!element) throw new Error(`Missing #${id}`)
  return element as T
}

const empty = byId<HTMLParagraphElement>('empty')
const dwarves = byId<HTMLDivElement>('dwarves')
const enemiesEmpty = byId<HTMLParagraphElement>('enemies-empty')
const enemiesWrap = byId<HTMLDivElement>('enemies-wrap')
const enemiesBody = byId<HTMLTableSectionElement>('enemies-body')
const deathCausesEmpty = byId<HTMLParagraphElement>('death-causes-empty')
const deathCausesWrap = byId<HTMLDivElement>('death-causes-wrap')
const deathCausesBody = byId<HTMLTableSectionElement>('death-causes-body')
const episodesEmpty = byId<HTMLParagraphElement>('episodes-empty')
const episodesWrap = byId<HTMLDivElement>('episodes-wrap')
const episodesBody = byId<HTMLTableSectionElement>('episodes-body')
const purchasesEmpty = byId<HTMLParagraphElement>('purchases-empty')
const purchasesWrap = byId<HTMLDivElement>('purchases-wrap')
const purchasesBody = byId<HTMLTableSectionElement>('purchases-body')
const globalLoading = byId<HTMLParagraphElement>('global-loading')
const globalUnavailable = byId<HTMLParagraphElement>('global-unavailable')
const globalContent = byId<HTMLDivElement>('global-content')
const globalDwarves = byId<HTMLDivElement>('global-dwarves')
const globalEnemiesEmpty = byId<HTMLParagraphElement>('global-enemies-empty')
const globalEnemiesWrap = byId<HTMLDivElement>('global-enemies-wrap')
const globalEnemiesBody = byId<HTMLTableSectionElement>('global-enemies-body')
const globalDeathCausesEmpty = byId<HTMLParagraphElement>('global-death-causes-empty')
const globalDeathCausesWrap = byId<HTMLDivElement>('global-death-causes-wrap')
const globalDeathCausesBody = byId<HTMLTableSectionElement>('global-death-causes-body')
const globalCompletedEmpty = byId<HTMLParagraphElement>('global-completed-empty')
const globalCompletedWrap = byId<HTMLDivElement>('global-completed-wrap')
const globalCompletedBody = byId<HTMLTableSectionElement>('global-completed-body')
const globalPurchasesEmpty = byId<HTMLParagraphElement>('global-purchases-empty')
const globalPurchasesWrap = byId<HTMLDivElement>('global-purchases-wrap')
const globalPurchasesBody = byId<HTMLTableSectionElement>('global-purchases-body')
const globalEpisodesEmpty = byId<HTMLParagraphElement>('global-episodes-empty')
const globalEpisodesWrap = byId<HTMLDivElement>('global-episodes-wrap')
const globalEpisodesBody = byId<HTMLTableSectionElement>('global-episodes-body')

function setText(id: string, text: string) {
  byId(id).textContent = text
}

function dwarfCard(
  id: 1 | 2,
  name: string,
  icon: string,
  timeMs: number,
  kills: number,
  episodes: number,
) {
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
    ['Episodes completed', 'episodes', formatNumber(episodes)],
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

function countRows(counts: Record<string, number>, titleFor: (name: string) => string) {
  const entries = Object.entries(counts).filter(([, count]) => count > 0)
  entries.sort((a, b) => b[1] - a[1] || titleFor(a[0]).localeCompare(titleFor(b[0])))
  return entries
}

function topLabel(counts: Record<string, number>, titleFor: (name: string) => string) {
  const rows = countRows(counts, titleFor)
  if (!rows.length) return 'None'
  const [name, count] = rows[0]
  return `${titleFor(name)} (${formatNumber(count)})`
}

function renderDwarves(
  container: HTMLDivElement,
  times: [number, number],
  kills: [number, number],
  episodes: [number, number],
) {
  container.replaceChildren(
    ...DWARVES.map((dwarf) =>
      dwarfCard(
        dwarf.id,
        dwarf.name,
        dwarf.icon,
        times[dwarf.id - 1],
        kills[dwarf.id - 1],
        episodes[dwarf.id - 1],
      ),
    ),
  )
}

function renderCountTable(
  emptyState: HTMLParagraphElement,
  wrap: HTMLDivElement,
  body: HTMLTableSectionElement,
  counts: Record<string, number>,
  titleFor: (name: string) => string,
  datasetKey: string,
) {
  const rows = countRows(counts, titleFor)
  emptyState.hidden = rows.length > 0
  wrap.hidden = rows.length === 0
  body.replaceChildren(
    ...rows.map(([name, count]) => {
      const row = document.createElement('tr')
      row.dataset[datasetKey] = name
      const title = document.createElement('td')
      title.textContent = titleFor(name)
      const countCell = document.createElement('td')
      countCell.className = 'count'
      countCell.textContent = formatNumber(count)
      row.append(title, countCell)
      return row
    }),
  )
}

function render(data: PlayerStatsData) {
  empty.hidden = hasRecordedStats(data)

  setText('stat-play', formatDuration(data.playMs))
  setText('stat-kills', formatNumber(data.kills))
  setText('stat-boss-kills', formatNumber(data.bossKills))
  setText('stat-episodes', formatNumber(data.episodesCompleted))
  setText('stat-deaths', formatNumber(data.deaths))
  setText('stat-top-death', topLabel(data.deathsByCause, enemyTitle))
  setText('stat-game-overs', formatNumber(data.gameOvers))
  setText('stat-rooms', formatNumber(data.roomsVisited))
  setText('stat-items', formatNumber(data.itemsCollected))
  setText('stat-keys', formatNumber(data.keysCollected))
  setText('stat-coins', formatNumber(data.coinsCollected))
  setText('stat-potions', formatNumber(data.potionsUsed))
  setText('stat-blocks', formatNumber(data.blocksBroken))
  setText('stat-secret-gems', formatNumber(data.secretGems))
  setText('stat-purchases', formatNumber(data.shopPurchases))
  setText('stat-gold-spent', formatNumber(data.goldSpent))
  setText('stat-gold-gambled', formatNumber(data.moneyGambled))
  setText('stat-gold-won', formatNumber(data.moneyWon))
  setText('stat-best-score', formatNumber(data.bestScore))

  renderDwarves(dwarves, data.dwarfMs, data.dwarfKills, data.dwarfEpisodesCompleted)
  renderCountTable(enemiesEmpty, enemiesWrap, enemiesBody, data.killsByEnemy, enemyTitle, 'enemy')
  renderCountTable(
    deathCausesEmpty,
    deathCausesWrap,
    deathCausesBody,
    data.deathsByCause,
    enemyTitle,
    'cause',
  )
  renderCountTable(
    episodesEmpty,
    episodesWrap,
    episodesBody,
    data.completedEpisodes,
    (name) => episodeTitle({ name }),
    'episode',
  )
  renderCountTable(purchasesEmpty, purchasesWrap, purchasesBody, data.purchasedItems, productTitle, 'item')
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
  const lifetime = data.lifetime
  setText('global-stat-play', formatDuration(lifetime.playMs))
  setText('global-stat-kills', formatNumber(lifetime.kills))
  setText('global-stat-boss-kills', formatNumber(lifetime.bossKills))
  setText('global-stat-episodes', formatNumber(lifetime.episodesCompleted))
  setText('global-stat-deaths', formatNumber(lifetime.deaths))
  setText('global-stat-top-death', topLabel(lifetime.deathsByCause, enemyTitle))
  setText('global-stat-game-overs', formatNumber(lifetime.gameOvers))
  setText('global-stat-rooms', formatNumber(lifetime.roomsVisited))
  setText('global-stat-items', formatNumber(lifetime.itemsCollected))
  setText('global-stat-keys', formatNumber(lifetime.keysCollected))
  setText('global-stat-coins', formatNumber(lifetime.coinsCollected))
  setText('global-stat-potions', formatNumber(lifetime.potionsUsed))
  setText('global-stat-blocks', formatNumber(lifetime.blocksBroken))
  setText('global-stat-secret-gems', formatNumber(lifetime.secretGems))
  setText('global-stat-purchases', formatNumber(lifetime.shopPurchases))
  setText('global-stat-gold-spent', formatNumber(lifetime.goldSpent))
  setText('global-stat-gold-gambled', formatNumber(lifetime.moneyGambled))
  setText('global-stat-gold-won', formatNumber(lifetime.moneyWon))
  setText('global-stat-best-score', formatNumber(lifetime.bestScore))
  renderDwarves(
    globalDwarves,
    lifetime.dwarfMs,
    lifetime.dwarfKills,
    lifetime.dwarfEpisodesCompleted,
  )
  renderCountTable(
    globalEnemiesEmpty,
    globalEnemiesWrap,
    globalEnemiesBody,
    lifetime.killsByEnemy,
    enemyTitle,
    'enemy',
  )
  renderCountTable(
    globalDeathCausesEmpty,
    globalDeathCausesWrap,
    globalDeathCausesBody,
    lifetime.deathsByCause,
    enemyTitle,
    'cause',
  )
  renderCountTable(
    globalCompletedEmpty,
    globalCompletedWrap,
    globalCompletedBody,
    lifetime.completedEpisodes,
    (name) => episodeTitle({ name }),
    'episode',
  )
  renderCountTable(
    globalPurchasesEmpty,
    globalPurchasesWrap,
    globalPurchasesBody,
    lifetime.purchasedItems,
    productTitle,
    'item',
  )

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
    `${dates.length ? `${dates.join(' · ')}. ` : ''}Live score submissions only; the 2008 archive on the Hall of Fame is not included. Lifetime totals come from anonymously synced browser stats.`,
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
