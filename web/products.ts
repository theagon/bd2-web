const titles: Record<string, string> = {
  WeaponBarrel: 'Blast Barrel',
  WeaponCircular: 'Steel Cutter',
  WeaponGolem: 'Brazen friend',
  WeaponChopper: 'Flying machine',
  WeaponHammer: 'Spiritual Axe',
  WeaponCrescent: 'Moon crescent',
  WeaponFireball: 'Fireball',
  WeaponBoulder: 'Boulder',
  WeaponStorm: 'Magic whirlpool',
  WeaponRain: 'Astral rain',
  Ring1: 'Brave Ring',
  Ring2: 'Ring of Greed',
  Ring3: 'Water Ring',
  Ring4: 'Ring of fitness',
  Ring5: 'Fire Ring',
  ItemLife: 'Life',
  ItemCompass: 'Compass',
  ItemMap: 'Journey map',
  ItemBowl: 'Mythril bowl',
  ItemPendant: 'Hammer of Path',
  ItemPin: 'Pin of silence',
}

export function productTitle(name: string) {
  return titles[name] ?? name
}
