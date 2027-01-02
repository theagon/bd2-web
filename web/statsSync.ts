import { hasRecordedStats, type PlayerStatsData } from './playerStats'

export const STATS_CLIENT_KEY = 'bd2.statsClient'
export const STATS_SYNC_ENDPOINT = './api/stats'
export const STATS_SYNC_INTERVAL_MS = 60000

const CLIENT_PATTERN = /^[a-f0-9]{32}$/

type Store = Pick<Storage, 'getItem' | 'setItem'>

function defaultStore(): Store | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

let fallbackClientId = ''

function createClientId() {
  const bytes = new Uint8Array(16)
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes)
  } else {
    for (let index = 0; index < bytes.length; index++) {
      bytes[index] = Math.floor(Math.random() * 256)
    }
  }
  return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

export function getStatsClientId(store: Store | null = defaultStore()) {
  try {
    const saved = store?.getItem(STATS_CLIENT_KEY)
    if (saved && CLIENT_PATTERN.test(saved)) return saved
    const created = createClientId()
    store?.setItem(STATS_CLIENT_KEY, created)
    return created
  } catch {
    if (!fallbackClientId) fallbackClientId = createClientId()
    return fallbackClientId
  }
}

export function statsPayload(data: PlayerStatsData, store: Store | null = defaultStore()) {
  return { client: getStatsClientId(store), stats: data }
}

export async function syncGlobalStats(
  data: PlayerStatsData,
  options: { store?: Store | null; fetchImpl?: typeof fetch } = {},
) {
  if (!hasRecordedStats(data)) return false
  const fetchImpl = options.fetchImpl ?? fetch
  const store = options.store === undefined ? defaultStore() : options.store
  try {
    const response = await fetchImpl(STATS_SYNC_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(statsPayload(data, store)),
      keepalive: true,
    })
    return response.ok
  } catch {
    return false
  }
}

export class StatsSync {
  private lastSent = ''
  private timer: ReturnType<typeof setInterval> | undefined

  constructor(private read: () => PlayerStatsData) {}

  start() {
    if (typeof window === 'undefined' || this.timer !== undefined) return
    this.timer = setInterval(() => void this.flush(), STATS_SYNC_INTERVAL_MS)
    window.addEventListener('pagehide', () => this.beacon())
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.beacon()
    })
  }

  async flush() {
    const data = this.read()
    if (!hasRecordedStats(data)) return false
    const key = JSON.stringify(data)
    if (key === this.lastSent) return true
    this.lastSent = key
    const ok = await syncGlobalStats(data)
    if (!ok && this.lastSent === key) this.lastSent = ''
    return ok
  }

  beacon() {
    const data = this.read()
    if (!hasRecordedStats(data)) return
    const key = JSON.stringify(data)
    if (key === this.lastSent) return
    const body = JSON.stringify(statsPayload(data))
    if (
      typeof navigator !== 'undefined' &&
      typeof navigator.sendBeacon === 'function' &&
      navigator.sendBeacon(
        STATS_SYNC_ENDPOINT,
        new Blob([body], { type: 'application/json' }),
      )
    ) {
      this.lastSent = key
      return
    }
    this.lastSent = key
    void fetch(STATS_SYNC_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      keepalive: true,
    }).catch(() => {
      if (this.lastSent === key) this.lastSent = ''
    })
  }
}
