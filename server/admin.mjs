const usage = `Usage:
  node server/admin.mjs list
  node server/admin.mjs hide <id>
  node server/admin.mjs restore <id>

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

function formatList(submissions) {
  if (!submissions.length) return 'No live scores.'
  const header = ['ID', 'State', 'Episode', 'Score', 'Date', 'Name']
  const rows = submissions.map((entry) => [
    String(entry.id),
    entry.hidden ? 'hidden' : 'visible',
    entry.episode === undefined ? '-' : String(entry.episode),
    String(entry.score),
    entry.date,
    entry.name,
  ])
  const widths = header.map((_, column) =>
    Math.max(...[header, ...rows].map((row) => row[column].length)),
  )
  return [header, ...rows]
    .map((row) =>
      row
        .map((cell, column) => (column === row.length - 1 ? cell : cell.padEnd(widths[column])))
        .join('  '),
    )
    .join('\n')
}

async function request(path, method = 'GET') {
  if (!token) {
    throw new Error(
      'SCORES_ADMIN_TOKEN is required. Set it on the scores service and run this command inside the scores container.',
    )
  }
  let response
  try {
    response = await fetch(`${base}${path}`, {
      method,
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
    })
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
    if (args.length) throw new Error(usage)
    const data = await request('/admin/scores')
    console.log(formatList(data.submissions))
    return
  }
  if (command === 'hide' || command === 'restore') {
    if (args.length !== 1) throw new Error(usage)
    const id = parseId(args[0])
    if (id === null) throw new Error('Score id must be a positive whole number.')
    const data = await request(`/admin/scores/${id}/${command}`, 'POST')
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
