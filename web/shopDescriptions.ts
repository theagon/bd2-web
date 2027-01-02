const descriptions: Record<string, string> = {
  WeaponBarrel:
    'Explosive barrel with ballistic trajectory; explodes on impact and damages nearby enemies.',
  WeaponCircular: 'Spinning steel saw that seeks enemies and cuts through obstacles.',
  WeaponGolem: 'Bronze friend rolls across the ground, turns at walls and explodes on contact.',
  WeaponChopper: 'Calls a flying machine that follows the dwarf and attacks his enemies.',
  WeaponHammer:
    'Flying axe with straight trajectory; if does not meet any enemy flies back to dwarf.',
  WeaponCrescent:
    'Ring of sharp crescents that reveals hidden gems in mine and snow blocks.',
  WeaponFireball: 'Homing fireball that seeks out enemies and burns them.',
  WeaponBoulder:
    'Huge boulder with ballistic trajectory; rolls along the ground and bounces off walls.',
  WeaponStorm: 'Magic whirlpool that seeks enemies and tears them apart.',
  WeaponRain: 'Calls down a rain of glowing stars that seek out enemies.',
  Ring1: 'Gives you invulnerability.',
  Ring2: 'Adds 20% bonus to all items and gold you pick up.',
  Ring3: 'Enables you to breathe under water.',
  Ring4: 'Increases your health by 100% for five minutes.',
  Ring5: 'Gives you fire defense from your enemies.',
  ItemLife: 'Gives you one extra life.',
  ItemCompass: 'Shows you all golden keys on the map.',
  ItemMap:
    'Reveals the entire map. If you buy it you will be able to see all the screens.',
  ItemBowl: 'This magic cup regenerates your health.',
  ItemPendant: 'This pendant shows you all teleports on the map.',
  ItemPin:
    "This pin enables you to avoid bees, bats and ghosts along your journey. They can't see the hero who carries this beautiful pin.",
}

export function productDescription(name: string) {
  return descriptions[name] ?? ''
}

export function wrapProductDescription(
  ctx: CanvasRenderingContext2D,
  text: string,
  size: number,
  maxWidth: number,
) {
  ctx.save()
  ctx.font = `${size}px "Zepplin"`
  const lines: string[] = []
  let line = ''
  for (const word of text.split(' ')) {
    const next = line ? line + ' ' + word : word
    if (line && ctx.measureText(next).width > maxWidth) {
      lines.push(line)
      line = word
    } else line = next
  }
  if (line) lines.push(line)
  ctx.restore()
  return lines
}
