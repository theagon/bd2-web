import type { Slot } from '../shop'
import { byId, clamp, roles, type Buttons, type PhoneHost, type Role } from './host'
import round from './art/round.svg'
import square from './art/square.svg'
import climb from './art/climb.svg'
import pause from './art/pause.svg'
import weapon from './art/weapon.svg'

const frames: Record<Role, string> = {
  left: round,
  right: round,
  jump: round,
  attack: round,
  climb: square,
  descend: square,
  enter: square,
  pause,
  weapon,
}

// The belt versions retain Boulder's blue glint and the Spirit axe's dark outline.
const preferInventoryTile = new Set(['bt_roller2', 'bt_hammer'])

function symbol(target: HTMLElement, name: string) {
  const node = document.createElement('span')
  node.className = 'native-art ' + name
  node.setAttribute('aria-hidden', 'true')
  target.append(node)
  return node
}

function makeHealthDisplay() {
  const life = byId('game-life')
  const fill = life.querySelector<HTMLElement>('.heart-fill')!
  const count = life.querySelector<HTMLElement>('.remaining')!
  let lastHp = -1,
    lastMax = -1,
    lastLives = -1
  return function showHealth({ hp, maxHp, lives }: PhoneHost['inventory']) {
    if (lastHp === hp && lastMax === maxHp && lastLives === lives) return
    const fraction = clamp(hp / maxHp, 0, 1)
    const healthLabel = 'Health ' + hp + ' of ' + maxHp + ', lives ' + lives
    life.setAttribute('aria-label', healthLabel)
    fill.style.clipPath = 'inset(' + (100 * (41 - Math.round(41 * fraction))) / 41 + '% 0 0 0)'
    if (lastLives !== lives) {
      const digits = Array.from(String(lives), (digit) => {
        const span = document.createElement('i')
        span.style.backgroundPosition = (Number(digit) / 9) * 100 + '% center'
        return span
      })
      count.replaceChildren(...digits)
    }
    lastHp = hp
    lastMax = maxHp
    lastLives = lives
  }
}

export function createArtwork({ inventory, plan, ammo: ammoLabel }: PhoneHost, buttons: Buttons) {
  for (const role of roles) {
    const frame = new Image()
    frame.alt = ''
    frame.draggable = false
    frame.src = frames[role]
    buttons[role].append(frame)
  }
  const showHealth = makeHealthDisplay()
  function url(id: string) {
    const file = plan.file(id)
    // CSS variables are resolved relative to the compiled stylesheet under assets/.
    const path = './game/' + encodeURIComponent(file) + '?v=' + plan.world.assets[file][0]
    return new URL(path, document.baseURI).href
  }
  const background = (id: string) => 'url("' + url(id) + '")'
  byId('phone-paper').style.setProperty('--parchment', background('message'))
  byId('main').style.setProperty('--shop', background('Shop1'))
  byId('phone-paper').style.setProperty('--cursor', background('ArrowRight'))
  byId('phone-start').style.setProperty('--cursor', background('ArrowRight'))
  function productFor(slot: Slot) {
    return plan.world.goods.find((g) => (slot.item ? g.name === slot.name : g.weapon === slot.name))
  }
  function label(slot: Slot) {
    const product = productFor(slot)
    if (product?.title) return product.title
    if (slot.name === 'bt_axe') return 'Axe'
    if (slot.name === 'bt_charge') return 'Magic bolt'
    return slot.name.replace(/^bt_/, '').replaceAll('_', ' ')
  }
  // Keep the first pose still. The game atlas packs ten frames per row.
  function arrow(role: Role, id: string) {
    const el = symbol(buttons[role], 'sign')
    const clip = plan.world.clips[id]
    const spriteFrameIndex = clip.timeline.goleft[0][0]
    el.style.aspectRatio = clip.width + ' / ' + clip.height
    el.style.backgroundImage = background(id)
    const rows = Math.ceil((Math.max(...clip.timeline.goleft.map((pose) => pose[0])) + 1) / 10)
    el.style.backgroundSize = '1000% ' + rows * 100 + '%'
    el.style.backgroundPosition =
      ((spriteFrameIndex % 10) / 9) * 100 +
      '% ' +
      (Math.floor(spriteFrameIndex / 10) / Math.max(1, rows - 1)) * 100 +
      '%'
  }
  arrow('left', 'ArrowLeft')
  arrow('right', 'ArrowRight')
  arrow('jump', 'ArrowJump')
  for (const role of ['climb', 'descend'] as const) {
    symbol(buttons[role], 'rungs').style.backgroundImage = 'url("' + climb + '")'
    const id = role === 'climb' ? 'ArrowUp' : 'ArrowDown'
    // Hidden prompts don't load CSS backgrounds until the player reaches a stair.
    const preload = new Image()
    preload.src = url(id)
    arrow(role, id)
  }
  symbol(buttons.enter, 'lit-door').style.backgroundImage = background('Teleport')
  arrow('enter', 'ArrowRight')
  function inventoryArt(glyph: HTMLElement, slot: Slot) {
    glyph.classList.add('inventory-tile')
    const tile = background(slot.name + 'Icon')
    glyph.style.backgroundImage = tile
    if (preferInventoryTile.has(slot.name)) return
    const product = productFor(slot)
    if (!product) return // The starter weapons have no shop portrait.
    // Leave the inventory tile underneath while the larger portrait loads.
    glyph.classList.add('shop-art')
    glyph.style.backgroundImage = background(product.name) + ', ' + tile
  }
  function weaponGlyph(slot: Slot) {
    const glyph = document.createElement('span')
    glyph.className = 'weapon-glyph'
    glyph.dataset.weapon = slot.name
    glyph.setAttribute('aria-hidden', 'true')
    inventoryArt(glyph, slot)
    return glyph
  }
  const attack = symbol(buttons.attack, 'weapon-art')
  const ammo = symbol(buttons.attack, 'ammo')
  const life = byId('game-life')
  life.style.setProperty('--panel', background('panel'))
  life.style.setProperty('--red-heart', background('heart'))
  life.style.setProperty('--numerals', background('digits'))
  const picker = byId('weapon-picker')
  picker.style.setProperty('--panel', background('panel'))
  picker.style.setProperty('--socket', 'url("' + square + '")')

  let lastWeapon = '',
    lastAmmo = ''
  function refresh() {
    showHealth(inventory)
    const weapon = inventory.weapon
    if (!weapon) return
    if (lastWeapon !== weapon.name) {
      const name = label(weapon)
      attack.replaceChildren(weaponGlyph(weapon))
      buttons.attack.setAttribute('aria-label', 'Attack · ' + name)
      byId('equipped-icon').replaceChildren(weaponGlyph(weapon))
      lastWeapon = weapon.name
    }
    const remaining = ammoLabel(weapon)
    if (lastAmmo !== remaining) {
      ammo.textContent = remaining
      lastAmmo = remaining
    }
  }

  refresh()
  return { refresh, weaponGlyph, label }
}
