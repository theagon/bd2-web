import { expect, test } from '@playwright/test'
import { activeProfile, addProfile, deleteProfile, profileKey, profileNames, setActiveProfile } from '../web/profiles'

function memoryStorage(): Storage {
  const data = new Map<string, string>()
  return {
    get length() {
      return data.size
    },
    clear: () => data.clear(),
    getItem: (key) => (data.has(key) ? data.get(key)! : null),
    key: (index) => [...data.keys()][index] ?? null,
    removeItem: (key) => data.delete(key),
    setItem: (key, value) => data.set(key, String(value)),
  }
}

test('Deleting a profile keeps similarly named profiles and Noname storage intact', () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const store = memoryStorage()
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: store })
  try {
    store.setItem('bd2.save.1', '{"name":"noname-save"}')
    store.setItem('bd2.settings', '{"name":"noname-settings"}')
    expect(addProfile('Alex')).toBe(true)
    expect(addProfile('Alex.Jr')).toBe(true)
    expect(setActiveProfile('Alex.Jr')).toBe(true)
    for (const name of ['Alex', 'Alex.Jr']) {
      for (const suffix of ['bd2.save.1', 'bd2.settings', 'bd2.completed', 'bd2.carryover'])
        store.setItem(profileKey(suffix, name), JSON.stringify({ name: suffix }))
    }
    expect(activeProfile()).toBe('Alex.Jr')

    expect(deleteProfile('Alex')).toBe(true)

    expect(profileNames()).toEqual(['Noname', 'Alex.Jr'])
    expect(activeProfile()).toBe('Alex.Jr')
    const keys = [...Array(store.length).keys()].map((index) => store.key(index) ?? '')
    expect(keys.filter((key) => key.startsWith('bd2.p.Alex.bd2.'))).toEqual([])
    for (const suffix of ['bd2.save.1', 'bd2.settings', 'bd2.completed', 'bd2.carryover']) {
      expect(store.getItem(profileKey(suffix, 'Alex.Jr'))).toBe(JSON.stringify({ name: suffix }))
    }
    expect(store.getItem('bd2.save.1')).toBe('{"name":"noname-save"}')
    expect(store.getItem('bd2.settings')).toBe('{"name":"noname-settings"}')
  } finally {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous)
    else delete (globalThis as { localStorage?: Storage }).localStorage
  }
})


test('Deleting the active profile switches to the fallback player', () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const store = memoryStorage()
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: store })
  try {
    store.setItem('bd2.profiles', JSON.stringify(['Noname', 'Alex.Jr']))
    store.setItem('bd2.profile', 'Alex.Jr')
    store.setItem('bd2.settings', JSON.stringify({ musicVolume: 15 }))
    store.setItem(profileKey('bd2.settings', 'Alex.Jr'), JSON.stringify({ musicVolume: 17 }))

    expect(deleteProfile('Alex.Jr')).toBe(true)

    expect(activeProfile()).toBe('Noname')
    expect(store.getItem('bd2.profile')).toBe('Noname')
    expect(store.getItem('bd2.settings')).toBe(JSON.stringify({ musicVolume: 15 }))
    expect(store.getItem(profileKey('bd2.settings', 'Alex.Jr'))).toBeNull()
  } finally {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous)
    else delete (globalThis as { localStorage?: Storage }).localStorage
  }
})
