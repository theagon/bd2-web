import { MAX_REASON_LENGTH } from './leaderboard.mjs'

const usage = `Usage:
  node server/admin.mjs list [--hidden] [--flagged] [--json]
  node server/admin.mjs hide <id> [reason]
  node server/admin.mjs restore <id> [reason]

Live score ids are shown by the list command. Hidden scores stay stored and can be restored.`

const base = (
  process.env.SCORES_ADMIN_URL || `http://127.0.0.1:${process.env.PORT || 8081}`
).replace(/\/+$/, '')
const token = process.env.SCORES_ADMIN_TOKEN || ''

function parseId(value) {
  if (typeof value !== 'string' || !/^#?[1-9]\d*$/.test(value)) return null
  const id = Number(value.replace(/^#/, ''))
  return Number.isSafeInteger(id) ? id : null
}

function textWidth(value) {
  let width = 0
  for (const char of value) {
    if (/\p{Mark}/u.test(char)) continue
    const code = char.codePointAt(0) ?? 0
    const wide =
      code >= 0x1100 &&
      (code <= 0x115f ||
        code === 0x2329 ||
        code === 0x232a ||
        (code >= 0x2e80 && code <= 0xa4cf && code !== 0x303f) ||
        (code >= 0xac00 && code <= 0xd7a3) ||
        (code >= 0xf900 && code <= 0xfaff) ||
        (code >= 0xfe10 && code <= 0xfe19) ||
        (code >= 0xfe30 && code <= 0xfe6f) ||
        (code >= 0xff00 && code <= 0xff60) ||
        (code >= 0xffe0 && code <= 0xffe6) ||
        (code >= 0x1f300 && code <= 0x1faff) ||
        (code >= 0x20000 && code <= 0x3fffd))
    width += wide ? 2 : 1
  }
  return width
}

function padCell(value, width) {
  return value + ' '.repeat(Math.max(0, width - textWidth(value)))
}

function formatDuration(ms) {
  if (ms === undefined) return '-'
  if (ms < 1000) return `${ms}ms`
  const seconds = Math.floor(ms / 1000)
  if (seconds < 60) return `${seconds}s`
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes}m`
  const hours = Math.floor(minutes / 60)
  return `${hours}h ${minutes % 60}m`
}

function formatList(submissions) {
  if (!submissions.length) return 'No live scores.'
  const header = ['ID', 'State', 'Episode', 'Score', 'Start', 'Took', 'Flags', 'Date', 'Reason', 'Name']
  const rows = submissions.map((entry) => [
    String(entry.id),
    entry.hidden ? 'hidden' : 'visible',
    entry.episode === undefined ? '-' : String(entry.episode),
    String(entry.score),
    entry.startScore === undefined ? '-' : String(entry.startScore),
    formatDuration(entry.elapsedMs),
    entry.flags?.length ? entry.flags.join(',') : '-',
    entry.date,
    entry.hiddenReason ?? '-',
    entry.name,
  ])
  const widths = header.map((_, column) =>
    Math.max(...[header, ...rows].map((row) => textWidth(row[column]))),
  )
  return [header, ...rows]
    .map((row) =>
      row
        .map((cell, column) => (column === row.length - 1 ? cell : padCell(cell, widths[column])))
        .join('  '),
    )
    .join('\n')
}

async function request(path, method = 'GET', body) {
  if (!token) {
    throw new Error(
      'SCORES_ADMIN_TOKEN is required. Set it on the scores service and run this command inside the scores container.',
    )
  }
  const headers = { Authorization: `Bearer ${token}`, Accept: 'application/json' }
  const init = { method, headers }
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json'
    init.body = JSON.stringify(body)
  }
  let response
  try {
    response = await fetch(`${base}${path}`, init)
  } catch (error) {
    const reason = error?.cause?.code || error?.message || String(error)
    throw new Error(`Could not reach the scores service at ${base}: ${reason}`)
  }
  let data = null
  try {
    data = await response.json()
  } catch {}
  if (!response.ok) {
    const message =
      data && typeof data.error === 'string'
        ? data.error
        : `Scores service returned status ${response.status}.`
    throw new Error(message)
  }
  return data
}

async function main() {
  const [command, ...args] = process.argv.slice(2)
  if (!command || command === '--help' || command === '-h') {
    console.log(usage)
    if (!command) process.exitCode = 1
    return
  }
  if (command === 'list') {
    const options = { hidden: false, flagged: false, json: false }
    for (const arg of args) {
      if (arg === '--hidden') options.hidden = true
      else if (arg === '--flagged') options.flagged = true
      else if (arg === '--json') options.json = true
      else throw new Error(usage)
    }
    const data = await request('/admin/scores')
    let submissions = data.submissions
    if (options.hidden) submissions = submissions.filter((entry) => entry.hidden)
    if (options.flagged) submissions = submissions.filter((entry) => entry.flags?.length)
    console.log(
      options.json ? JSON.stringify(submissions, null, 2) : formatList(submissions),
    )
    return
  }
  if (command === 'hide' || command === 'restore') {
    if (!args.length) throw new Error(usage)
    const [idArg, ...reasonParts] = args
    const id = parseId(idArg)
    if (id === null) throw new Error('Score id must be a positive whole number.')
    const reason = reasonParts.join(' ').trim()
    if (reason.length > MAX_REASON_LENGTH) {
      throw new Error(`Reason cannot exceed ${MAX_REASON_LENGTH} characters.`)
    }
    const data = await request(
      `/admin/scores/${id}/${command}`,
      'POST',
      reason ? { reason } : undefined,
    )
    const entry = data.entry
    const label = `#${entry.id} ${entry.name} (${entry.score})`
    if (command === 'hide') {
      console.log(
        data.changed
          ? `Hidden live score ${label}.`
          : `Live score ${label} is already hidden.`,
      )
    } else {
      console.log(
        data.changed
          ? `Restored live score ${label}.`
          : `Live score ${label} is already visible.`,
      )
    }
    return
  }
  throw new Error(usage)
}

try {
  await main()
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
