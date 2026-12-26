export const SCORES_KEY = 'bd2.scores'
export const SCORE_SLOTS = 10
export const DEFAULT_NAME = '...'
export const MAX_SCORE_NAME = 31

export interface ScoreEntry {
  name: string
  score: number
}

function defaults(): ScoreEntry[] {
  return Array.from({ length: SCORE_SLOTS }, (_, index) => ({
    name: DEFAULT_NAME,
    score: (SCORE_SLOTS - index) * 2000,
  }))
}

function validEntry(value: unknown): value is ScoreEntry {
  return (
    !!value &&
    typeof value === 'object' &&
    typeof (value as ScoreEntry).name === 'string' &&
    typeof (value as ScoreEntry).score === 'number' &&
    Number.isFinite((value as ScoreEntry).score)
  )
}

function store(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

export class HighScores {
  entries: ScoreEntry[]

  constructor() {
    let stored: unknown = null
    try {
      const raw = store()?.getItem(SCORES_KEY)
      stored = raw ? JSON.parse(raw) : null
    } catch {}
    if (
      Array.isArray(stored) &&
      stored.length === SCORE_SLOTS &&
      stored.every(validEntry)
    ) {
      this.entries = stored.map((entry) => ({
        name: entry.name.slice(0, MAX_SCORE_NAME),
        score: Math.trunc(entry.score),
      }))
    } else {
      this.entries = defaults()
    }
  }

  qualifies(score: number) {
    return score > Math.min(...this.entries.map((entry) => entry.score))
  }

  insert(score: number) {
    const entry: ScoreEntry = { name: '', score }
    this.entries.push(entry)
    // JS sort is stable, so equal scores stay below existing entries.
    this.entries.sort((a, b) => b.score - a.score)
    this.entries.length = SCORE_SLOTS
    return this.entries.indexOf(entry)
  }

  save() {
    try {
      store()?.setItem(SCORES_KEY, JSON.stringify(this.entries))
      return true
    } catch {
      return false
    }
  }
}
