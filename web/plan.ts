import type { Episode, World } from './world'
import { water } from './movement'

const common = [
  'panel',
  'heart',
  'select',
  'digits',
  'smallDigits',
  'particles',
  'explode16',
  'explode32',
  'explode64',
  'menu',
  'message',
  'ArrowRight',
  'boss_hp',
  'boss_hpmax',
  'GoldenCoins',
  'BlueGem',
  'GreenGem',
  'PurpleGem',
  'RedGem',
  'WhiteGem',
  'KeyPickup',
  'Bottle',
  'level.teleport',
  'level.blockshow',
  'level.emptyblockhit',
  'level.emptyblockblow',
  'weapon.fireball',
  'ArrowLeft',
  'ArrowUp',
]

export class ResourcePlan {
  constructor(
    public world: World,
    private episode: Episode,
  ) {}

  private hasScroll() {
    return !!(this.world.assets?.['scroll.png'] || this.world.assets?.['scroll.jpg'])
  }

  private addSample(ids: Set<string>, id: string) {
    const key = id.toLowerCase()
    const file = this.world.samples?.[key]
    if (file && this.world.assets?.[file]) ids.add(key)
  }

  private globalSoundNames() {
    const names: string[] = []
    const ini = this.episode.globalSounds
    if (!ini) return names
    for (let index = 0; index < 8 && ini[`Sound ${index}`]; index++) {
      const name = ini[`Sound ${index}`]?.['Name']
      if (name) names.push(name.toLowerCase())
    }
    return names
  }

  private addActor(ids: Set<string>, name: string) {
    if (ids.has(name)) return
    ids.add(name)
    for (const slot of this.world.defaults[name.toLowerCase()].slots) this.addWeapon(ids, slot.weapon)
    const voice: Record<string, string[]> = {
      Bat: ['bat'],
      Frog: ['frog'],
      Spider: ['spider'],
      Archer: ['skel_archer', 'skel_down'],
      Ghost: ['ghost'],
    }
    for (const sample of voice[name] ?? []) this.addSample(ids, 'creatures.' + sample)
  }

  private addWeapon(ids: Set<string>, name: string) {
    if (ids.has(name)) return
    if (this.world.clips[name]) ids.add(name)
    const rule = this.world.arsenal[name].levels[0]
    if (rule.sound) this.addSample(ids, rule.sound.toLowerCase())
    if (rule.hit.name === 'explode' || name === 'bt_stone_rain')
      this.addSample(ids, 'weapon.explosion')
    if (rule.start.name === 'summon')
      this.addActor(
        ids,
        ({ 6: 'Bat', 16: 'Bee', 20: 'Helicopter' } as Record<number, string>)[rule.start.params[0]],
      )
    if (name === 'bt_gribarus') {
      this.addActor(ids, 'Bee')
      this.addActor(ids, 'Bat')
    }
    if (name === 'bt_mrv_b_main') this.addWeapon(ids, 'bt_mrv_b_child')
    if (name === 'bt_storm' || name === 'bt_storm99')
      for (const n of [1, 2, 3]) this.addWeapon(ids, 'bt_storm' + n)
  }

  room(id: number) {
    const room = this.episode.rooms[id]
    const ids = new Set<string>()
    if (room.background) ids.add(room.background)
    for (const [tile] of room.layers) ids.add(tile)
    for (const item of room.items) {
      ids.add(item.name)
      if (item.name === 'BagSurprise') this.addActor(ids, 'Bat')
    }
    for (const item of room.hiddenItems ?? []) ids.add(item.name)
    for (const enemy of room.enemies) this.addActor(ids, enemy.type_name)
    if (room.messages.length && this.hasScroll()) ids.add('scroll')
    for (const [name] of room.sounds ?? []) this.addSample(ids, name)
    for (const name of this.globalSoundNames()) this.addSample(ids, name)
    if (room.grid?.some((row) => [...row].some((cell) => water(cell))))
      this.addSample(ids, 'level.watersplash')
    return ids
  }

  initial(character: string) {
    const ids = this.room(this.episode.start)
    for (const id of common) ids.add(id)
    if (this.world.assets['digitsRed.png']) ids.add('digitsRed')
    if (this.world.assets['stars.png']) ids.add('stars')
    if (this.world.assets['corona.png']) ids.add('corona')
    if (this.hasScroll()) ids.add('scroll')
    ids.add(this.episode.opened)
    ids.add(this.episode.lift)
    this.addActor(ids, character)
    ids.add(character === 'Dwarf1' ? 'bt_chargeIcon' : 'bt_axeIcon')
    return ids
  }

  results() {
    const ids = new Set(['Trader'])
    if (this.world.clips.TraderLeft) ids.add('TraderLeft')
    return ids
  }

  help() {
    return new Set([
      'Dwarf1',
      'Dwarf2',
      'Trader',
      'KeyMain',
      'Teleport',
      'ItemPin',
      'ItemBowl',
      'ItemMap',
      'ItemCompass',
      'WeaponHammer',
      'Ring1',
      'Ring2',
      'Ring3',
      'Ring4',
      'Ring5',
      'shop.wave',
      'shop.gulls',
    ])
  }

  shop() {
    const ids = new Set([
      'Shop1',
      'Shop2',
      'board',
      'Shelf',
      'Trader',
      'Dwarf1Shop',
      'Dwarf2Shop',
      'bt_chargeIcon',
      'bt_axeIcon',
      'ArrowUp',
      'ArrowLeft',
      'slot',
      'chain',
      'digits',
      'pic01',
      'pic02',
      'pic03',
      'pic04',
      'pic05',
      'pic06',
    ])
    for (const actor of ['Dwarf1', 'Dwarf2']) this.addActor(ids, actor)
    for (const p of this.world.goods) {
      ids.add(p.name)
      if (p.weapon) this.addWeapon(ids, p.weapon)
      if (p.weapon || p.time) ids.add((p.weapon || p.name) + 'Icon')
    }
    for (const s in this.world.samples) if (s.startsWith('shop.')) this.addSample(ids, s)
    return ids
  }

  addBelt(slots: { name: string; item?: boolean }[]) {
    const ids = new Set<string>()
    for (const slot of slots) {
      if (!slot.name) continue
      ids.add(slot.name + 'Icon')
      if (!slot.item && this.world.arsenal[slot.name]) this.addWeapon(ids, slot.name)
    }
    return ids
  }

  nearby(id: number) {
    const groups: Set<string>[] = []
    for (const n of [id - 1, id + 1, id - 80, id + 80]) {
      if (this.episode.rooms[n] && Math.abs((n % 80) - (id % 80)) <= 1) groups.push(this.room(n))
    }
    for (const p of this.episode.portals) {
      if (p.room !== id) continue
      if (p.kind === 2) groups.unshift(this.shop())
      else if (p.kind !== 3) {
        const dest = this.episode.portals.find((t) => t.id === p.dest)
        if (dest && this.episode.rooms[dest.room]) groups.push(this.room(dest.room))
      }
    }
    return groups
  }

  file(id: string) {
    if (id === 'menu') return 'menu1.jpg'
    return (
      this.world.samples[id] || [id + '.png', id + '.jpg', id + '.ogg'].find((f) => this.world.assets[f])!
    )
  }
}
