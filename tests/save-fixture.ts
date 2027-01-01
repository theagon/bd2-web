import type { Page } from './fixtures'

export function baseSave(overrides: Record<string, unknown> = {}) {
  return {
    episode: 0,
    episodePath: 'Forest2',
    hero: 1,
    levelX: 5,
    levelY: 12,
    heroX: 395,
    heroY: 399,
    score: 0,
    lives: 1,
    hp: 100,
    defhp: 100,
    keys: 0,
    compass: false,
    pendant: false,
    map: false,
    moneyBet: 0,
    moneyWon: 0,
    items: 0,
    secretItems: 0,
    belt: [
      { name: 'bt_charge', level: 1, ammo: 500, item: false },
      ...Array.from({ length: 5 }, () => ({ name: '', level: 0, ammo: 0, item: false })),
    ],
    visited: ['5_12'],
    keysLeft: [],
    taken: [],
    ...overrides,
  }
}

export async function seedSave(page: Page, save: Record<string, unknown>) {
  await page.addInitScript(
    ({ key, pending, value }) => {
      localStorage.setItem(key, JSON.stringify(value))
      sessionStorage.setItem(pending, '1')
    },
    { key: 'bd2.save.1', pending: 'bd2.pending-load', value: save },
  )
}
