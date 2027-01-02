export const DEFAULT_PROFILE = 'Noname'
export const PROFILES_KEY = 'bd2.profiles'
export const ACTIVE_PROFILE_KEY = 'bd2.profile'

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

function cleanName(value: unknown) {
  if (typeof value !== 'string') return ''
  return value.trim().slice(0, 24)
}

function readList(): string[] {
  try {
    const raw = storage()?.getItem(PROFILES_KEY)
    if (!raw) return [DEFAULT_PROFILE]
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return [DEFAULT_PROFILE]
    const names: string[] = []
    for (const value of parsed) {
      const name = cleanName(value)
      if (name && !names.some((entry) => entry.toLowerCase() === name.toLowerCase()))
        names.push(name)
    }
    return names.length ? names : [DEFAULT_PROFILE]
  } catch {
    return [DEFAULT_PROFILE]
  }
}

function writeList(names: string[]) {
  try {
    storage()?.setItem(PROFILES_KEY, JSON.stringify(names))
    return true
  } catch {
    return false
  }
}

export function profileNames() {
  return readList()
}

export function activeProfile() {
  const names = readList()
  try {
    const selected = cleanName(storage()?.getItem(ACTIVE_PROFILE_KEY))
    if (selected && names.some((name) => name.toLowerCase() === selected.toLowerCase()))
      return names.find((name) => name.toLowerCase() === selected.toLowerCase())!
  } catch {}
  return names[0]
}

export function setActiveProfile(name: string) {
  const match = readList().find((entry) => entry.toLowerCase() === name.toLowerCase())
  if (!match) return false
  try {
    storage()?.setItem(ACTIVE_PROFILE_KEY, match)
  } catch {}
  return true
}

export function addProfile(name: string) {
  const cleaned = cleanName(name)
  if (!cleaned) return false
  const names = readList()
  if (names.some((entry) => entry.toLowerCase() === cleaned.toLowerCase())) return false
  return writeList([...names, cleaned])
}

export function deleteProfile(name: string) {
  const names = readList()
  const active = activeProfile()
  const remaining = names.filter((entry) => entry.toLowerCase() !== name.toLowerCase())
  if (remaining.length === 0 || remaining.length === names.length) return false
  for (const key of profileStorageKeys(name)) {
    try {
      storage()?.removeItem(key)
    } catch {}
  }
  const ok = writeList(remaining)
  if (ok && active.toLowerCase() === name.toLowerCase()) setActiveProfile(remaining[0])
  return ok
}

export function profileKey(key: string, profile = activeProfile()) {
  return profile === DEFAULT_PROFILE ? key : `bd2.p.${encodeURIComponent(profile)}.${key}`
}

const PROFILE_KEY_SUFFIXES = /^bd2(?:\.settings|\.carryover|\.completed|\.save\.\d+)$/

export function profileStorageKeys(name: string) {
  const prefix = `bd2.p.${encodeURIComponent(name)}.`
  const store = storage()
  if (!store) return []
  const keys: string[] = []
  for (let i = 0; i < store.length; i++) {
    const key = store.key(i)
    if (key?.startsWith(prefix) && PROFILE_KEY_SUFFIXES.test(key.slice(prefix.length))) keys.push(key)
  }
  return keys
}
