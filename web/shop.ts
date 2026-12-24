import type Phaser from 'phaser'

export type Product = {
  name: string
  title: string
  price: number
  hero: number
  weapon: string
  quantity: number
  time: number
}
export type Slot = { name: string; remaining: number; item: boolean; ready: number }

function belt(name: string) {
  const slots = Array<Slot | undefined>(6).fill(undefined)
  slots[0] = { name, remaining: 500, item: false, ready: 0 }
  return { slots, current: 0 }
}

export class Inventory {
  private belts = [belt('bt_charge'), belt('bt_axe')]
  owned = new Set<string>()
  score = 0
  lives = 1
  hp = 100
  moneyBet = 0
  moneyWon = 0
  itemsCollected = 0
  secretGemsCollected = 0
  stock: (Product | undefined)[] = []
  constructor(
    public dwarf: number,
    private goods: Product[],
  ) {}
  get name() {
    return 'Dwarf' + this.dwarf
  }
  get belt() {
    return this.belts[this.dwarf - 1]
  }
  get weapon() {
    return this.belt.slots[this.belt.current]!
  }
  get maxHp() {
    return this.has('Ring4') ? 200 : 100
  }
  has(name: string) {
    return this.belt.slots.some((s) => s?.name === name)
  }
  change(step: number) {
    const b = this.belt
    for (let i = 1; i <= 6; i++) {
      const n = (b.current + 6 + step * i) % 6
      if (b.slots[n] && !b.slots[n]!.item) {
        b.current = n
        return
      }
    }
  }
  stockShelves() {
    const available = this.goods.filter((g) => (!g.hero || g.hero === this.dwarf) && !this.owned.has(g.name))
    this.stock = []
    while (this.stock.length < 6 && available.length) {
      this.stock.push(available.splice(Math.floor(Math.random() * available.length), 1)[0])
    }
  }
  buy(index: number) {
    const p = this.stock[index]
    if (!p || this.score < p.price) return false
    this.hp = this.maxHp
    if (p.weapon || p.time) {
      const slots = this.belt.slots
      const name = p.weapon || p.name
      const existing = slots.find((s) => s?.name === name)
      if (existing) existing.remaining = p.weapon ? existing.remaining + p.quantity : p.time * 60
      else {
        const free = slots.findIndex((s) => !s)
        if (free < 0) return false
        slots[free] = { name, item: !p.weapon, remaining: p.weapon ? p.quantity : p.time * 60, ready: 0 }
      }
    } else if (p.name === 'ItemLife') this.lives++
    else this.owned.add(p.name)
    this.stock[index] = undefined
    this.score -= p.price
    return true
  }
  tick(frame: number) {
    for (const [i, s] of this.belt.slots.entries()) {
      if (!s) continue
      if (s.item) {
        s.remaining--
        if (s.name === 'ItemBowl' && frame % 64 === 0 && this.hp < this.maxHp) {
          this.hp++
          s.remaining--
        }
      }
      if (s.remaining <= 0) {
        this.belt.slots[i] = undefined
        if (this.belt.current === i) this.belt.current = 0
      }
    }
    this.hp = Math.min(this.maxHp, this.hp)
  }
}

export class Shop {
  private layer: Phaser.GameObjects.Container
  private cast: Phaser.GameObjects.Container
  private trader: Phaser.GameObjects.Sprite
  private heroes: Phaser.GameObjects.Sprite[]
  private phase: 'enter' | 'buy' | 'swap' | 'exit' = 'enter'
  private nextVoice = 0
  private nextWave = 0
  private question = 0
  private waves = 0
  private time = 0
  private cursor = 0
  constructor(
    private scene: Phaser.Scene,
    private inv: Inventory,
    private refresh: () => void,
    private leave: () => void,
    private purchased: (product: Product) => void,
    private swapped: () => void,
  ) {
    this.layer = scene.add.container().setVisible(false)
    this.cast = scene.add.container().setVisible(false)
    this.trader = scene.add.sprite(400, 497, 'Trader').setOrigin(0, 1).play('Traderstayleft')
    this.heroes = [1, 2].map((n) => scene.add.sprite(300, 497, 'Dwarf' + n + 'Shop').setOrigin(0, 1))
    this.cast.add([this.trader, ...this.heroes])
  }
  get active() {
    return this.layer.visible
  }
  open() {
    this.inv.stockShelves()
    this.cursor = 0
    this.phase = 'enter'
    this.time = 0
    this.nextVoice = this.scene.time.now + 2000 + Math.random() * 3000
    this.cast.setVisible(true)
    this.heroes.forEach((s, i) => {
      const active = this.inv.dwarf === i + 1
      s.x = active ? 690 : 300
      s.play(s.texture.key + (active ? 'go1left' : 'stayright'))
    })
    this.layer.setVisible(true)
    this.draw()
  }
  key(code: string) {
    if (this.phase !== 'buy') return
    if (code === 'Escape') {
      this.close()
      return
    }
    if (code === 'ArrowLeft') this.cursor = (this.cursor + 7) % 8
    if (code === 'ArrowRight') this.cursor = (this.cursor + 1) % 8
    if (['Enter', 'Space', 'ControlLeft'].includes(code)) this.select()
    else this.draw()
  }
  private close() {
    this.phase = 'exit'
    this.heroes[this.inv.dwarf - 1].play(this.inv.name + 'Shopgo1right')
  }
  private select() {
    if (this.phase !== 'buy') return
    if (this.cursor === 7) {
      this.close()
      return
    }
    if (!this.cursor) {
      this.phase = 'swap'
      this.heroes.forEach((s, i) =>
        s.play(s.texture.key + (this.inv.dwarf === i + 1 ? 'go1left' : 'go1right')),
      )
      this.scene.sound.play('shop.chain')
    } else {
      const item = this.inv.stock[this.cursor - 1]
      if (item && this.inv.buy(this.cursor - 1)) {
        this.purchased(item)
        this.scene.sound.play('shop.cash')
      }
    }
    this.refresh()
    this.draw()
  }
  update(delta: number) {
    const now = this.scene.time.now
    if (now > this.nextVoice && this.trader.anims.currentFrame?.index === 1) {
      this.nextVoice = now + 2000 + Math.random() * 3000
      this.trader
        .play({ key: 'Traderask' + ((++this.question % 3) + 1) + 'left', repeat: 0 })
        .chain('Traderstayleft')
    }
    if (now > this.nextWave && this.phase !== 'exit') {
      this.nextWave = now + 3000 + Math.random() * 9000
      this.scene.sound.play('shop.wave', { volume: Math.random(), pan: Math.random() * 2 - 1 })
      if (++this.waves % 3 === 0)
        this.scene.sound.play('shop.gulls', { volume: Math.random(), pan: Math.random() * 2 - 1 })
    }
    this.time += Math.min(100, delta)
    while (this.time >= 16) {
      this.time -= 16
      if (this.phase === 'buy') continue
      const active = this.heroes[this.inv.dwarf - 1]
      const other = this.heroes[2 - this.inv.dwarf]
      if (this.phase === 'exit') {
        active.x += 2
        if (active.x > 690) {
          this.cast.setVisible(false)
          this.layer.setVisible(false)
          this.leave()
          return
        }
        continue
      }
      active.x -= 2
      if (this.phase === 'swap') {
        other.x += 2
        if (active.x > 300) continue
        this.inv.dwarf = 3 - this.inv.dwarf
        this.swapped()
        this.inv.stockShelves()
        this.refresh()
        this.draw()
      } else if (active.x >= 460) continue
      this.phase = 'buy'
      this.heroes.forEach((s, i) =>
        s.play(s.texture.key + (this.inv.dwarf === i + 1 ? 'stayleft' : 'stayright')),
      )
    }
  }
  private draw() {
    const a = this.scene.add,
      layer = this.layer
    layer.removeAll(true)
    const image = (x: number, y: number, id: string) => layer.add(a.image(x, y, id).setOrigin(0))
    const label = (x: number, y: number, str: string, n = 18, color = '#fff0c1') =>
      layer.add(
        a
          .text(x, y, str, {
            fontSize: n + 'px',
            fontFamily: 'Georgia',
            color,
            stroke: '#261205',
            strokeThickness: 4,
          })
          .setOrigin(0.5),
      )
    image(0, 0, this.scene.time.now % 600000 >= 300000 ? 'Shop1' : 'Shop2')
    image(0, 50, 'board')
    const hit = (i: number, x: number, y: number, w: number, h: number) => {
      const rect = a
        .rectangle(x, y, w, h, 0xffffff, 0.001)
        .setOrigin(0)
        .setInteractive({ useHandCursor: true })
      if (this.cursor === i) rect.setStrokeStyle(2, 0xffd25a)
      rect.on('pointerdown', () => {
        this.cursor = i
        this.select()
      })
      layer.add(rect)
    }
    this.inv.stock.forEach((p, i) => {
      const x = 70 + 110 * i
      image(x, 100, 'Shelf')
      if (p) {
        image(x, 100, p.name)
        label(x + 50, 202, String(p.price), 19, p.price > this.inv.score ? '#ff8b67' : '#ffdf82')
      }
      hit(i + 1, x, 100, 100, 110)
    })
    const p = this.inv.stock[this.cursor - 1]
    if (p)
      label(400, 248, p.title + (p.quantity ? ' × ' + p.quantity : p.time ? ' · ' + p.time + ' s' : ''), 23)
    label(122, 315, 'Change hero')
    label(693, 315, 'Exit')
    hit(0, 43, 294, 158, 42)
    hit(7, 635, 294, 110, 42)
  }
}
