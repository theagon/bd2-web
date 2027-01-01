import type Phaser from 'phaser'
import type { World } from './world'
import { sceneSampleAudio, type SampleAudio } from './sound'
import { CursorAnimator } from './cursor'
import { centered, measureText } from './draw'
import { productDescription, wrapProductDescription } from './shopDescriptions'

export type Product = {
  name: string
  title: string
  price: number
  hero: number
  weapon: string
  quantity: number
  time: number
}
export type Slot = { name: string; remaining: number; item: boolean; ready: number; level: number }

const SPOT_X = [40, 70, 180, 290, 400, 510, 620, 680]
const SPOT_Y = [300, 100, 100, 100, 100, 100, 100, 300]
const DWARF_START_X = 690
const DWARF_STOP_X = 461
const ARROW_IDLE = 21
const LEAVE_TICKS = 10
const REPEAT_TICKS = 10
const CONFIRM_CODES = ['Enter', 'Space', 'ControlLeft', 'PadFire']
const SHOP_TITLE_COLOR = '#ff8f00'
const LABEL_COLOR = '#ff8f00'
const SHOP_PICTURE_CYCLE = 600000
const randomInt = () => Math.floor(Math.random() * 32768)

export function shopBackground(playTime: number) {
  const cycle = cycleTime(playTime, SHOP_PICTURE_CYCLE)
  return Math.trunc(cycle / 300000) === 0 ? 'Shop2' : 'Shop1'
}

function cycleTime(time: number, cycle: number) {
  return ((time % cycle) + cycle) % cycle
}

function belt(name: string) {
  const slots = Array<Slot | undefined>(6).fill(undefined)
  slots[0] = { name, remaining: 500, item: false, ready: 0, level: 1 }
  return { slots, current: 0 }
}

function shadowText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  size: number,
  color: string,
  shadow = 1,
) {
  ctx.font = `${size}px "Zepplin"`
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  if (shadow) {
    ctx.fillStyle = '#000000'
    ctx.fillText(text, x + shadow, y + shadow)
  }
  ctx.fillStyle = color
  ctx.fillText(text, x, y)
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
  private maxHpOverride: number | null = null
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
    return this.maxHpOverride ?? (this.has('Ring4') ? 200 : 100)
  }
  set maxHp(value: number) {
    this.maxHpOverride = value
  }
  has(name: string) {
    return this.belt.slots.some((s) => s?.name === name)
  }
  equip(slot: Slot) {
    // Ignore a stale button after a load or dwarf change.
    const index = this.belt.slots.indexOf(slot)
    if (index >= 0 && !slot.item && slot.remaining > 0) this.belt.current = index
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
  private shopStocks = new Map<number, (Product | undefined)[]>()

  stockShelves() {
    const available = this.goods.filter((g) => (!g.hero || g.hero === this.dwarf) && !this.owned.has(g.name))
    this.stock = []
    while (this.stock.length < 6 && available.length) {
      this.stock.push(available.splice(Math.floor(Math.random() * available.length), 1)[0])
    }
  }
  enterShop() {
    this.shopStocks.clear()
    this.stockShelves()
    this.shopStocks.set(this.dwarf, this.stock)
  }
  swapDwarf() {
    this.shopStocks.set(this.dwarf, this.stock)
    this.dwarf = 3 - this.dwarf
    const stock = this.shopStocks.get(this.dwarf)
    if (stock) this.stock = stock
    else {
      this.stockShelves()
      this.shopStocks.set(this.dwarf, this.stock)
    }
    for (let i = 0; i < this.stock.length; i++) {
      const p = this.stock[i]
      if (p && this.permanent(p.name) && this.owned.has(p.name)) this.stock[i] = undefined
    }
  }
  private permanent(name: string) {
    return name === 'ItemMap' || name === 'ItemCompass' || name === 'ItemPendant'
  }
  buy(index: number) {
    const p = this.stock[index]
    if (!p || this.score < p.price) return false
    if (this.permanent(p.name) && this.owned.has(p.name)) return false
    this.hp = this.maxHp
    if (p.weapon || p.time) {
      const slots = this.belt.slots
      const name = p.weapon || p.name
      const existing = slots.find((s) => s?.name === name)
      if (existing) existing.remaining = p.weapon ? existing.remaining + p.quantity : p.time * 60
      else {
        const free = slots.findIndex((s, i) => !s && (!p.weapon || i !== 0))
        if (free < 0) return false
        slots[free] = {
          name,
          item: !p.weapon,
          remaining: p.weapon ? p.quantity : p.time * 60,
          ready: 0,
          level: 1,
        }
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
    this.maxHpOverride = null
    this.hp = Math.min(this.maxHp, this.hp)
  }
}

export class Shop {
  private layer: Phaser.GameObjects.Container
  private cast: Phaser.GameObjects.Container
  private front: Phaser.GameObjects.Container
  private trader: Phaser.GameObjects.Sprite
  private hero: Phaser.GameObjects.Sprite
  private arrow: Phaser.GameObjects.Sprite
  private hitLayer: Phaser.GameObjects.Container
  private phase: 'enter' | 'buy' | 'machine' | 'exit' = 'enter'
  private arrowCursor = new CursorAnimator(16, 3000)
  private arrowClock = 0
  private nextVoice = 0
  private nextWave = 0
  private question = 0
  private waves = 0
  private time = 0
  private ticks = 0
  private counter = 0
  private cursor = 0
  private descriptionIndex: number | null = null
  private touchMenu = false
  private strings: Record<string, string>
  constructor(
    private scene: Phaser.Scene,
    private inv: Inventory,
    private refresh: () => void,
    private leave: () => void,
    private purchased: (product: Product) => void,
    private playMachine: () => void,
    private playTime: () => number,
    private audio: SampleAudio = sceneSampleAudio(scene),
    private held: (action: string) => boolean = () => false,
  ) {
    const world: World | undefined = scene.cache.json.get('world')
    this.strings = world?.strings ?? {}
    this.layer = scene.add.container().setVisible(false)
    this.cast = scene.add.container().setVisible(false)
    this.front = scene.add.container().setDepth(101).setVisible(false)
    this.trader = scene.add.sprite(400, 497, 'Trader').setOrigin(0, 1).play('Traderstayleft')
    this.hero = scene.add.sprite(DWARF_START_X, 497, this.inv.name + 'Shop').setOrigin(0, 1)
    this.hero
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', () => {
        if (!this.touchMenu) this.swap()
      })
    this.arrow = scene.add.sprite(SPOT_X[0], SPOT_Y[0] + 20, 'ArrowUp', 0).setOrigin(0).setVisible(false)
    this.cast.add(this.trader)
    this.front.add([this.hero, this.arrow])
    this.hitLayer = scene.add.container().setDepth(102).setVisible(false)
    const hit = (index: number, x: number, y: number, width: number, height: number) => {
      const rect = scene.add
        .rectangle(x, y, width, height, 0xffffff, 0.001)
        .setOrigin(0)
        .setInteractive({ useHandCursor: true })
      rect.on('pointerdown', () => this.choose(index))
      rect.on('pointerover', () => this.hover(index))
      rect.on('pointerout', () => this.leaveHover(index))
      this.hitLayer.add(rect)
    }
    for (let i = 0; i < 6; i++) hit(i + 1, 70 + 110 * i, 100, 100, 100)
    hit(0, 32, 278, 200, 40)
    hit(7, 666, 278, 120, 40)
  }
  get active() {
    return this.layer.visible
  }
  get ready() {
    return this.active && this.phase === 'buy'
  }
  get selection() {
    return this.cursor
  }
  get description() {
    const index = this.descriptionIndex
    if (!index) return ''
    const item = this.inv.stock[index - 1]
    return item ? productDescription(item.name) : ''
  }
  setTouchMenu(enabled: boolean) {
    if (enabled === this.touchMenu) return
    this.touchMenu = enabled
    this.descriptionIndex = null
    this.hitLayer.setVisible(!enabled && this.ready)
    if (this.active) {
      this.draw()
      this.updateArrow()
    }
  }
  private hover(index: number) {
    if (!this.ready || !this.inv.stock[index - 1]) return
    if (this.cursor !== index) {
      this.cursor = index
      this.counter = 0
      this.arrow.setFrame(0)
    }
    if (this.descriptionIndex === index) return
    this.descriptionIndex = index
    this.draw()
  }
  private leaveHover(index: number) {
    if (this.descriptionIndex !== index) return
    this.descriptionIndex = null
    this.draw()
  }
  choose(index: number) {
    if (!this.ready) return
    this.cursor = index
    this.counter = 0
    this.arrow.setFrame(0)
    this.descriptionIndex =
      index >= 1 && index <= 6 && this.inv.stock[index - 1] ? index : null
    this.select()
  }
  open() {
    this.inv.enterShop()
    this.cursor = 0
    this.descriptionIndex = null
    this.counter = 0
    this.phase = 'enter'
    this.time = 0
    this.ticks = 0
    this.nextVoice = this.scene.time.now + 2000 + Math.random() * 3000
    this.nextWave = 0
    this.cast.setVisible(true)
    this.front.setVisible(true)
    this.arrow.setVisible(false).setFrame(0)
    this.hero.setTexture(this.inv.name + 'Shop')
    this.hero.x = DWARF_START_X
    this.hero.play(this.inv.name + 'Shopgo1left')
    this.layer.setVisible(true)
    this.hitLayer.setVisible(!this.touchMenu)
    this.draw()
  }
  key(code: string, timed = true) {
    if (this.phase === 'machine') return
    if (code === 'Escape') {
      if (!timed || this.ticks > LEAVE_TICKS) this.finishLeave()
      return
    }
    if (this.phase !== 'buy') return
    if (timed && this.counter < REPEAT_TICKS) return
    if (code === 'KeyC') {
      this.swap()
      return
    }
    if (code === 'ArrowLeft') this.move(-1)
    else if (code === 'ArrowRight') this.move(1)
    else if (CONFIRM_CODES.includes(code)) this.select()
    else this.draw()
  }
  private pollHeld() {
    if (this.counter < REPEAT_TICKS) return
    if (this.held('right')) this.move(1)
    if (this.held('left')) this.move(-1)
    if (this.held('fire') || this.held('jump')) this.select()
  }
  private move(step: number) {
    this.cursor = (this.cursor + 8 + step) % 8
    this.counter = 0
    this.arrow.setFrame(0)
    this.descriptionIndex =
      this.cursor >= 1 && this.cursor <= 6 && this.inv.stock[this.cursor - 1]
        ? this.cursor
        : null
    this.draw()
  }
  private swap() {
    if (this.phase !== 'buy') return
    this.inv.swapDwarf()
    this.counter = 0
    this.descriptionIndex = null
    this.arrow.setFrame(0)
    this.hero.setTexture(this.inv.name + 'Shop').play(this.inv.name + 'Shopstayleft')
    this.refresh()
    this.draw()
    this.audio.play('shop.chain', this.audio.musicVolume(), 50)
  }
  resume() {
    if (this.phase !== 'machine') return
    this.phase = 'buy'
    this.counter = 0
    this.arrow.setVisible(!this.touchMenu).setFrame(0)
    this.placeArrow()
    this.hitLayer.setVisible(!this.touchMenu)
  }
  private close() {
    this.phase = 'exit'
    this.arrow.setVisible(false)
    this.hitLayer.setVisible(false)
    this.hero.play(this.inv.name + 'Shopgo1right')
  }
  private finishLeave() {
    this.cast.setVisible(false)
    this.front.setVisible(false)
    this.layer.setVisible(false)
    this.hitLayer.setVisible(false)
    this.leave()
  }
  private select() {
    if (this.phase !== 'buy') return
    this.counter = 0
    if (this.cursor === 7) {
      this.close()
      return
    }
    if (this.cursor === 0) {
      this.phase = 'machine'
      this.arrow.setVisible(false)
      this.hitLayer.setVisible(false)
      this.playMachine()
      return
    }
    const item = this.inv.stock[this.cursor - 1]
    if (item && this.inv.buy(this.cursor - 1)) {
      this.purchased(item)
      this.audio.play('shop.cash', this.audio.musicVolume(), 50)
    }
    if (this.cursor >= 1 && this.cursor <= 6 && !this.inv.stock[this.cursor - 1])
      this.descriptionIndex = null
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
      const volume = this.audio.soundVolume()
      if (volume !== 0) {
        this.audio.play('shop.wave', randomInt() % volume, randomInt() % 100)
      }
      this.waves++
      this.nextWave = now + 3000 + (randomInt() % 9000)
      if (this.waves % 3 === 0 && volume !== 0) {
        this.audio.play('shop.gulls', randomInt() % volume, randomInt() % 100)
      }
    }
    this.time += Math.min(250, delta)
    while (this.time >= 16) {
      this.time -= 16
      this.ticks++
      this.arrowClock++
      if (this.phase === 'buy') {
        this.updateArrow()
        this.counter++
        this.pollHeld()
        continue
      }
      if (this.phase === 'machine') continue
      if (this.phase === 'exit') {
        this.arrow.setVisible(false)
        this.hero.x += 2
        if (this.hero.x > 800) {
          this.finishLeave()
          return
        }
        continue
      }
      this.hero.x -= 2
      if (this.hero.x > DWARF_STOP_X) continue
      this.hero.x = DWARF_STOP_X
      this.phase = 'buy'
      this.counter = 0
      this.hero.play(this.inv.name + 'Shopstayleft')
      this.arrow.setVisible(!this.touchMenu).setFrame(0)
      this.placeArrow()
      this.hitLayer.setVisible(!this.touchMenu)
    }
  }
  private updateArrow() {
    if (this.touchMenu || this.phase !== 'buy') {
      this.arrow.setVisible(false)
      return
    }
    this.arrow.setVisible(true)
    this.placeArrow()
    this.arrowCursor.update(this.arrowClock)
    this.arrow.setFrame(this.counter < ARROW_IDLE ? 0 : this.arrowCursor.frame)
  }
  private placeArrow() {
    const offset = this.cursor > 0 && this.cursor < 7 ? 150 : 20
    this.arrow.setPosition(SPOT_X[this.cursor], SPOT_Y[this.cursor] + offset)
  }
  private draw() {
    const a = this.scene.add,
      layer = this.layer
    layer.removeAll(true)
    const image = (x: number, y: number, id: string) => layer.add(a.image(x, y, id).setOrigin(0))
    image(0, 0, shopBackground(this.playTime()))
    image(0, 50, 'board')
    this.inv.stock.forEach((p, i) => {
      const x = 70 + 110 * i
      image(x, 100, p ? p.name : 'Shelf')
    })
    // The phone places real buttons over the same painted shelves.
    if (this.touchMenu) return
    const key = 'shop-text'
    if (this.scene.textures.exists(key)) this.scene.textures.remove(key)
    const texture = this.scene.textures.createCanvas(key, 800, 600)!
    const ctx = texture.context
    const title = this.strings.ShopTitle || 'Vivarus-the-merchant'
    const titleX = centered(measureText(ctx, title, 30, 'Zepplin')) - 10
    const baseY = 60
    shadowText(ctx, title, titleX, baseY, 30, SHOP_TITLE_COLOR)
    this.inv.stock.forEach((p, i) => {
      if (!p) return
      const x = SPOT_X[i + 1] + 10
      const y = SPOT_Y[i + 1]
      shadowText(ctx, String(p.price), x, y + 0x5a, 20, '#ffffff')
      p.title
        .replace(' ', '\n')
        .split('\n')
        .forEach((line, index) => shadowText(ctx, line, x, y + 0x7d + index * 20, 18, '#ffffff'))
    })
    shadowText(ctx, this.strings.ShopGame || 'Slot machine', SPOT_X[0], SPOT_Y[0], 20, LABEL_COLOR)
    shadowText(ctx, this.strings.ShopExit || 'Leave shop', SPOT_X[7], SPOT_Y[7], 20, LABEL_COLOR)
    const hint = 'Change hero: C / click or tap dwarf'
    const hintX = centered(measureText(ctx, hint, 20, 'Zepplin'))
    shadowText(ctx, hint, hintX, SPOT_Y[0], 20, LABEL_COLOR)
    const description = this.description
    if (description) {
      const size = 18
      const lines = wrapProductDescription(ctx, description, size, 560)
      const width =
        Math.min(
          580,
          Math.max(...lines.map((line) => measureText(ctx, line, size, 'Zepplin'))) + 44,
        )
      const height = lines.length * 21 + 20
      const x = Math.round((800 - width) / 2)
      const y = 318
      ctx.save()
      ctx.fillStyle = 'rgba(22, 11, 3, 0.86)'
      ctx.fillRect(x, y, width, height)
      ctx.lineWidth = 2
      ctx.strokeStyle = '#c98d42'
      ctx.strokeRect(x + 1, y + 1, width - 2, height - 2)
      ctx.lineWidth = 1
      ctx.strokeStyle = 'rgba(255, 222, 150, 0.35)'
      ctx.strokeRect(x + 4, y + 4, width - 8, height - 8)
      ctx.restore()
      lines.forEach((line, index) => {
        const lineX = centered(measureText(ctx, line, size, 'Zepplin'))
        shadowText(ctx, line, lineX, y + 24 + index * 21, size, '#fff4d2')
      })
    }
    texture.refresh()
    layer.add(a.image(0, 0, key).setOrigin(0))
  }
}
