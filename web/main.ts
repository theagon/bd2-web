import { touchEnabled, bindTouch, held, touchMode, finishInputTick } from './touch'
import { loading } from './screen'
import { GameStats } from './analytics'
import { ResourcePlan } from './plan'
import { Resources } from './resources'
import Phaser from 'phaser'
import { Hero } from './movement'
import { Combat } from './combat'
import { Music } from './music'
import { Machine } from './machine'
import { Inventory, Shop } from './shop'
import { hitBlock, reveal } from './blocks'
import { revealHiddenItems, updateRoomItems } from './items'
import { Episode, Item, Lift, World, paint } from './world'
import { episodeTitle } from './titles'
import {
  BeltSlotData,
  CarryData,
  Progress,
  SAVE_SLOTS,
  SaveData,
  clearCarry,
  itemId,
  readCarry,
  readSave,
  slotLabel,
  takeCarry,
  writeCarry,
  writeSave,
} from './saves'

const params = new URLSearchParams(location.search)
const index = Phaser.Math.Clamp(Math.trunc(Number(params.get('episode')) || 1), 1, 26) - 1
const character = params.get('hero') === '2' ? 'Dwarf2' : 'Dwarf1'
const heroNumber: 1 | 2 = character === 'Dwarf2' ? 2 : 1
const PENDING_LOAD = 'bd2.pending-load'

function validBeltSlots(world: World, belt: BeltSlotData[]) {
  const goods = new Set(world.goods.map((product) => product.name))
  return belt.map((slot) =>
    slot.name && (slot.item ? goods.has(slot.name) : !!world.arsenal[slot.name])
      ? slot
      : { name: '', level: 0, ammo: 0, item: false },
  )
}

function episodeUrl(episode: number, hero: number) {
  const next = new URLSearchParams()
  next.set('episode', String(episode + 1))
  next.set('hero', String(hero))
  if (params.get('touch') === '1') next.set('touch', '1')
  return '?' + next.toString()
}

function takePendingLoad() {
  try {
    const value = sessionStorage.getItem(PENDING_LOAD)
    if (value === null) return null
    sessionStorage.removeItem(PENDING_LOAD)
    const slot = Number(value)
    return Number.isInteger(slot) && slot >= 1 && slot <= SAVE_SLOTS ? slot : null
  } catch {
    return null
  }
}

function stashPendingLoad(slot: number) {
  try {
    sessionStorage.setItem(PENDING_LOAD, String(slot))
    return true
  } catch {
    return false
  }
}

const FONTS = [
  ['Zepplin', 'zepplin.ttf'],
] as const

async function loadFonts(world: World) {
  await Promise.all(
    FONTS.map(async ([family, file]) => {
      try {
        const version = world.assets?.[file]?.[0]
        const url = 'game/' + file + (version ? '?v=' + version : '')
        const face = new FontFace(family, `url(${url})`)
        await face.load()
        document.fonts.add(face)
      } catch {}
    }),
  )
}

class Game extends Phaser.Scene {
  private hero!: Hero
  private combat!: Combat
  private player!: Phaser.GameObjects.Sprite
  private keys!: Phaser.Types.Input.Keyboard.CursorKeys
  private fire!: Phaser.Input.Keyboard.Key
  private episode!: Episode
  private objects!: Phaser.GameObjects.Container
  private pickups = new Map<Item, Phaser.GameObjects.Sprite>()
  private arrows = new Map<Item, Phaser.GameObjects.Sprite>()
  private portalItems = new Map<Item, Phaser.GameObjects.Sprite>()
  private itemSprites = new Map<Item, Phaser.GameObjects.Sprite>()
  private itemStates = new Map<Item, import('./items').ItemState>()
  private portalFrames = new WeakMap<Item, { index: number; time: number }>()
  private picked = new Set<Item>()
  private visited = new Set<number>()
  private hud!: Phaser.GameObjects.Container
  private surface!: Phaser.Textures.CanvasTexture
  private lifts: Lift[] = []
  private menu!: Phaser.GameObjects.Container
  private atTitle = !params.has('episode')
  private dialog!: Phaser.GameObjects.Container
  private dialogMode: 'save' | 'load' | null = null
  private dialogSlot = 0
  private dialogOpened = 0
  private dialogArrow?: Phaser.GameObjects.Image
  private progress!: Progress
  private choice = index
  private dwarf = character
  private inv!: Inventory
  private music!: Music
  private shop?: Shop
  private machine?: Machine
  private assets!: Resources
  private started = false
  private victory = 0
  private completed = false
  private found = 0
  private elapsed = 0
  private portalTime = 0
  private message!: Phaser.GameObjects.Text
  private over = false
  private stats!: GameStats

  preload() {
    this.load.setPath('game/')
    this.load.json('episode', 'episode' + index + '.json')
    this.load.json('world', 'world.json')
  }

  create() {
    const world: World = this.cache.json.get('world')
    this.episode = this.cache.json.get('episode')
    if (!world || !this.episode) {
      loading.error(() => location.reload())
      return
    }
    const plan = new ResourcePlan(world, this.episode)
    this.assets = new Resources(this, plan)
    const pending = readCarry()
    const carry = pending && pending.to === index && pending.hero === heroNumber ? pending : null
    const initial = plan.initial(character)
    if (carry) {
      for (const id of plan.addBelt(validBeltSlots(world, carry.belt))) initial.add(id)
    }
    void loadFonts(world).then(() =>
      queueMicrotask(() =>
        this.assets.require(initial, 'Loading ' + episodeTitle(this.episode), () =>
          this.startGame(world, carry),
        ),
      ),
    )
  }

  private startGame(world: World, carry: CarryData | null) {
    const e = this.episode
    this.progress = new Progress()
    this.hero = new Hero(e)
    this.inv = new Inventory(heroNumber, world.goods)
    this.game.canvas.dataset.hero = this.inv.name
    const slot = takePendingLoad()
    const pendingSave = slot === null ? null : readSave(slot)
    const save = pendingSave?.episode === index && pendingSave.hero === heroNumber ? pendingSave : null
    if (carry && !save) {
      const applied = takeCarry(index, heroNumber)
      if (applied) this.applyCarry(applied)
    }
    this.stats = new GameStats(e.name, this.inv, params.has('hero') ? 'start' : 'default')
    this.music = new Music(e.playlist)
    const candidates = Object.values(e.rooms).flatMap((room) =>
      room.items.filter((i) => i.name === 'KeyMain'),
    )
    Phaser.Utils.Array.Shuffle(candidates)
      .slice(e.keys)
      .forEach((item) => this.picked.add(item))
    const keyboard = this.input.keyboard!
    this.keys = keyboard.createCursorKeys()
    this.fire = keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.CTRL)
    this.surface = this.textures.createCanvas('room', 800, 544)!
    this.add.image(0, 0, 'room').setOrigin(0)
    this.lifts = e.routes.map((r) => new Lift(r, this.add.image(-100, -100, e.lift).setOrigin(0.5, 0)))
    this.objects = this.add.container()
    this.player = this.add.sprite(this.hero.x, this.hero.y, character).setOrigin(0.5, 1)
    this.add.image(0, 486, 'panel').setOrigin(0)
    this.combat = new Combat(this, this.hero, this.inv, world, e)
    this.combat.shots.revealHidden = (x, y, radius) => this.revealHidden(x, y, radius)
    this.combat.shots.blockHit = (body) => {
      const room = e.rooms[this.hero.room]
      const result = hitBlock(room, body)
      if (result === 'broken') {
        this.combat.effects.explode(body.x, body.y)
        this.inv.score += 50
        paint(this, this.surface, room, this.found >= e.keys ? e.opened : undefined)
        this.sound.play('level.emptyblockblow')
      } else if (result) {
        this.sound.play('level.emptyblockhit')
        this.combat.effects.explode(body.x, body.y, 32)
      }
      return !!result
    }
    this.hud = this.add.container()
    this.message = this.add
      .text(400, 60, '', {
        fontFamily: 'Georgia',
        fontSize: '19px',
        align: 'center',
        color: '#ffe5ac',
        backgroundColor: '#22140cec',
        padding: { x: 18, y: 8 },
      })
      .setOrigin(0.5, 0)
      .setVisible(false)
    this.menu = this.add.container().setVisible(false)
    this.dialog = this.add.container().setVisible(false)
    const action = (code: string) => {
      if (this.assets.waiting) return
      if (this.sound.locked) this.sound.unlock()
      if (this.machine?.active) {
        this.machine.key(code)
        return
      }
      if (this.shop?.active) {
        this.shop.key(code)
        return
      }
      if (this.dialogMode) {
        this.dialogKey(code)
        return
      }
      if (!this.menu.visible && ['KeyX', 'KeyZ'].includes(code)) {
        if (!this.combat.strike) this.inv.change(code === 'KeyX' ? 1 : -1)
        this.showHud()
        return
      }
      if (code === 'Escape' && !this.over) {
        if (this.atTitle) return
        this.menu.setVisible(!this.menu.visible)
        if (this.menu.visible) this.drawMenu()
        else touchMode(false)
        return
      }
      if (!this.menu.visible) return
      if (code === 'ArrowLeft') this.choice = (this.choice + 25) % 26
      if (code === 'ArrowRight') this.choice = (this.choice + 1) % 26
      if (['ArrowUp', 'ArrowDown'].includes(code)) this.dwarf = this.dwarf === 'Dwarf1' ? 'Dwarf2' : 'Dwarf1'
      if (code === 'KeyS') {
        if (!this.atTitle) this.openDialog('save')
        return
      }
      if (code === 'KeyL') {
        this.openDialog('load')
        return
      }
      if (code === 'Enter' && this.canStartEpisode(this.choice))
        location.search = episodeUrl(this.choice, Number(this.dwarf.slice(-1)))
      this.drawMenu()
    }
    const handleMenu = (event: KeyboardEvent) => {
      if (event.repeat || event.target instanceof HTMLButtonElement || event.target instanceof HTMLAnchorElement) return
      action(event.code)
    }
    bindTouch(action)
    window.addEventListener('keydown', handleMenu)
    this.events.once('shutdown', () => window.removeEventListener('keydown', handleMenu))
    this.started = true
    this.game.canvas.dataset.episode = e.name
    if (save) this.applySave(save)
    else {
      this.showRoom()
      if (this.atTitle) {
        this.menu.setVisible(true)
        this.drawMenu()
        this.game.canvas.dataset.menu = 'new'
      }
    }
  }

  private openShop() {
    const world: World = this.cache.json.get('world')
    this.shop ??= new Shop(
      this,
      this.inv,
      () => {
        this.dwarf = this.inv.name
        this.game.canvas.dataset.hero = this.inv.name
        this.player.stop().setTexture(this.inv.name)
        this.showHud()
      },
      () => {
        this.portalTime = this.time.now + 5000
        touchMode(false)
        this.music.resume()
      },
      (product) => this.stats.purchased(product),
      () => this.openMachine(),
    )

    this.music.interrupt('shop')
    touchMode(true)
    this.shop.open()
  }

  private openMachine() {
    this.machine ??= new Machine(this, this.inv, () => {
      this.music.resume()
      this.shop?.resume()
    })
    this.music.interrupt('forest')
    touchMode(true)
    this.machine.open()
  }

  private canStartEpisode(choice: number) {
    if (!this.progress.hasAny) return true
    const world: World = this.cache.json.get('world')
    const names = world.episodes.map((episode) => episode.name)
    return choice === 0 || this.progress.isCompleted(names[choice - 1])
  }

  private openDialog(mode: 'save' | 'load') {
    this.dialogMode = mode
    this.dialogSlot = 0
    this.dialogOpened = this.time.now
    this.menu.setVisible(false)
    touchMode(true)
    this.drawDialog()
  }

  private closeDialog() {
    delete this.game.canvas.dataset.storageError
    this.dialogMode = null
    this.dialogArrow = undefined
    this.dialog.removeAll(true)
    this.dialog.setVisible(false)
    if (this.over || this.atTitle) {
      this.menu.setVisible(true)
      this.drawMenu()
    } else {
      this.menu.setVisible(false)
      touchMode(false)
    }
  }

  private dialogKey(code: string) {
    if (code === 'Escape') {
      this.closeDialog()
      return
    }
    if (code === 'ArrowUp') {
      this.dialogSlot = (this.dialogSlot + SAVE_SLOTS - 1) % SAVE_SLOTS
      this.drawDialog()
      return
    }
    if (code === 'ArrowDown') {
      this.dialogSlot = (this.dialogSlot + 1) % SAVE_SLOTS
      this.drawDialog()
      return
    }
    if (code === 'Enter') this.confirmDialog()
  }

  private confirmDialog() {
    if (!this.dialogMode) return
    const slot = this.dialogSlot + 1
    if (this.dialogMode === 'save') {
      if ((!this.over || this.completed) && !writeSave(slot, this.createSave())) {
        this.drawDialog('Save failed. Check browser storage.')
        return
      }
      this.closeDialog()
      return
    }
    if (!this.loadSlot(slot)) {
      // A failed load keeps the slot dialog open.
      this.drawDialog()
    }
  }

  private loadSlot(slot: number) {
    const save = readSave(slot)
    if (!save) return false
    if (save.episode === index && save.hero === this.inv.dwarf) {
      this.applySave(save)
      return true
    }
    if (!stashPendingLoad(slot)) {
      this.drawDialog('Load failed. Check browser storage.')
      return true
    }
    this.dialogMode = null
    this.dialogArrow = undefined
    this.dialog.removeAll(true)
    this.dialog.setVisible(false)
    location.search = episodeUrl(save.episode, save.hero)
    return true
  }

  private createSave(): SaveData {
    const h = this.hero
    const inv = this.inv
    const episode = this.episode
    const visited: string[] = []
    const keysLeft: string[] = []
    const taken: string[] = []
    for (const [key, room] of Object.entries(episode.rooms)) {
      const id = Number(key)
      if (this.visited.has(id)) visited.push(`${id % 80}_${Math.floor(id / 80)}`)
      for (const item of room.items) {
        const id = itemId(Number(key), item)
        if (item.name === 'KeyMain') {
          if (!this.picked.has(item)) keysLeft.push(id)
        } else if (this.picked.has(item)) taken.push(id)
      }
    }
    return {
      episode: index,
      episodePath: episode.name,
      hero: inv.dwarf === 2 ? 2 : 1,
      levelX: h.room % 80,
      levelY: Math.floor(h.room / 80),
      heroX: Math.trunc(h.x),
      heroY: Math.trunc(h.y),
      score: inv.score,
      lives: inv.lives,
      hp: Math.trunc(inv.hp),
      defhp: inv.maxHp,
      keys: this.found,
      compass: inv.owned.has('ItemCompass'),
      pendant: inv.owned.has('ItemPendant'),
      map: inv.owned.has('ItemMap'),
      moneyBet: inv.moneyBet,
      moneyWon: inv.moneyWon,
      items: inv.itemsCollected,
      secretItems: inv.secretGemsCollected,
      belt: this.beltData(),
      visited,
      keysLeft,
      taken,
    }
  }

  private beltData(): BeltSlotData[] {
    return this.inv.belt.slots.map((slot) => ({
      name: slot?.name ?? '',
      level: slot ? 1 : 0,
      ammo: slot ? Math.trunc(slot.remaining) : 0,
      item: !!slot?.item,
    }))
  }

  private restoreBelt(belt: BeltSlotData[]) {
    const world: World = this.cache.json.get('world')
    const inv = this.inv
    const slots = Array<{ name: string; remaining: number; item: boolean; ready: number } | undefined>(
      6,
    ).fill(undefined)
    validBeltSlots(world, belt).forEach((slot, i) => {
      if (i >= slots.length || !slot.name) return
      slots[i] = {
        name: slot.name,
        item: slot.item,
        remaining: Math.max(0, Math.trunc(slot.ammo)),
        ready: 0,
      }
    })
    if (!slots[0]) {
      const name = inv.dwarf === 1 ? 'bt_charge' : 'bt_axe'
      slots[0] = { name, item: false, remaining: 500, ready: 0 }
    }
    inv.belt.slots = slots
    inv.belt.current = 0
  }

  private applyCarry(carry: CarryData) {
    this.restoreBelt(carry.belt)
    for (const name of carry.owned) this.inv.owned.add(name)
  }

  private applySave(save: SaveData) {
    this.atTitle = false
    delete this.game.canvas.dataset.menu
    delete this.game.canvas.dataset.storageError
    const episode = this.episode
    const savedRoom = save.levelX + save.levelY * 80
    const room = episode.rooms[savedRoom] ? savedRoom : episode.start
    const x = episode.rooms[savedRoom] ? save.heroX : episode.player[0]
    const y = episode.rooms[savedRoom] ? save.heroY : episode.player[1]
    Object.assign(this.hero, {
      room,
      x,
      y,
      ascent: 0,
      slow: 0,
      action: 'fall',
      ladder: false,
      riding: undefined,
    })

    const inv = this.inv
    inv.dwarf = save.hero
    inv.score = save.score
    inv.lives = save.lives
    inv.moneyBet = save.moneyBet
    inv.moneyWon = save.moneyWon
    inv.itemsCollected = save.items
    inv.secretGemsCollected = save.secretItems
    inv.owned.clear()
    if (save.compass) inv.owned.add('ItemCompass')
    if (save.pendant) inv.owned.add('ItemPendant')
    if (save.map) inv.owned.add('ItemMap')
    this.restoreBelt(save.belt)
    inv.hp = save.hp

    this.found = save.keys
    this.visited = new Set<number>()
    for (const entry of save.visited) {
      const match = /^(-?\d+)_(-?\d+)$/.exec(entry)
      if (!match) continue
      const id = Number(match[1]) + Number(match[2]) * 80
      if (episode.rooms[id]) this.visited.add(id)
    }
    const keysLeft = new Set(save.keysLeft)
    const taken = new Set(save.taken)
    this.picked = new Set<Item>()
    for (const [key, current] of Object.entries(episode.rooms)) {
      for (const item of current.items) {
        const id = itemId(Number(key), item)
        if (item.name === 'KeyMain') {
          if (!keysLeft.has(id)) this.picked.add(item)
        } else if (taken.has(id)) this.picked.add(item)
      }
    }

    this.completed = false
    this.over = false
    this.victory = 0
    this.portalTime = 0
    this.combat.immune = 0
    this.dialogMode = null
    this.dialogArrow = undefined
    this.dialog.removeAll(true)
    this.dialog.setVisible(false)
    this.menu.setVisible(false)
    this.message.setVisible(false)
    this.dwarf = inv.name
    this.game.canvas.dataset.hero = inv.name
    this.player.setTexture(inv.name)
    touchMode(false)

    const show = () => {
      this.showRoom()
      this.combat.silentKill()
      this.player.setTexture(this.inv.name).setPosition(this.hero.x, this.hero.y)
    }
    const ids = new Set([
      ...this.assets.plan.room(room),
      ...this.assets.plan.addBelt(inv.belt.slots.filter((slot) => !!slot)),
    ])
    this.assets.require(ids, 'Loading save', show)
  }

  private drawDialog(error?: string) {
    const mode = this.dialogMode
    if (!mode) return
    const world: World = this.cache.json.get('world')
    const names = world.episodes.map((episode) => episode.name)
    this.dialog.removeAll(true)
    this.dialogArrow = undefined
    const key = 'save-dialog'
    if (this.textures.exists(key)) this.textures.remove(key)
    const texture = this.textures.createCanvas(key, 356, 495)!
    const ctx = texture.context
    ctx.drawImage(
      this.textures.get('message').getSourceImage() as CanvasImageSource,
      0,
      0,
      356,
      495,
    )
    const strings = world.strings ?? {}
    const title =
      mode === 'save'
        ? strings.ExitMenu_Save || 'Save the game'
        : strings.ExitMenu_Load || 'Load the game'
    ctx.fillStyle = '#af7000'
    ctx.textBaseline = 'alphabetic'
    ctx.font = '28px "Zepplin"'
    ctx.fillText(title, 70, 100)
    ctx.font = '20px "Zepplin"'
    for (let i = 0; i < SAVE_SLOTS; i++) {
      const label = `${i + 1}. ${slotLabel(i + 1, names) || '.....'}`
      ctx.fillText(label, 70, 150 + i * 30)
    }
    if (error) {
      this.game.canvas.dataset.storageError = error
      ctx.font = 'bold 14px Arial, sans-serif'
      ctx.textAlign = 'center'
      ctx.fillStyle = '#781800'
      ctx.fillText(error, 178, 330, 276)
    } else delete this.game.canvas.dataset.storageError
    texture.refresh()
    this.dialog.add(this.add.image(222, 0, key).setOrigin(0))
    this.dialogArrow = this.add
      .image(212, 108 + this.dialogSlot * 30, 'ArrowRight', 0)
      .setOrigin(0)
    this.dialog.add(this.dialogArrow)
    for (let i = 0; i < SAVE_SLOTS; i++) {
      const row = this.add
        .rectangle(292, 134 + i * 30, 240, 28, 0xffffff, 0.001)
        .setOrigin(0)
        .setInteractive({ useHandCursor: true })
      row.on('pointerup', () => {
        if (this.dialogSlot === i) this.confirmDialog()
        else {
          this.dialogSlot = i
          this.drawDialog()
        }
      })
      this.dialog.add(row)
    }
    this.dialog.setVisible(true)
    this.tickDialogArrow()
  }

  private tickDialogArrow() {
    if (!this.dialogArrow) return
    const elapsed = this.time.now - this.dialogOpened
    const idle = 121 * 16
    const frame = elapsed < idle ? 0 : Math.floor((elapsed - idle) / 70) % 18
    this.dialogArrow.setFrame(frame)
  }

  private drawMenu() {
    const world: World = this.cache.json.get('world')
    touchMode(true)
    this.menu.removeAll(true)
    this.menu.add(this.add.image(0, 0, 'menu').setOrigin(0))
    const credit = document.querySelector<HTMLAnchorElement>('#copyright')!
    // Both original backgrounds have the former site printed in their footer.
    this.menu.add(this.add.rectangle(400, 591, 512, 18, 0x000000))
    this.menu.add(
      this.add
        .text(400, 591, credit.textContent!, {
          fontFamily: 'Arial, sans-serif',
          fontStyle: 'bold',
          fontSize: '12px',
        })
        .setOrigin(0.5)
        .setInteractive({ useHandCursor: true })
        .on('pointerup', () => credit.click()),
    )
    const line = (y: number, text: string, size: number, color = '#ffe6ad') =>
      this.menu.add(
        this.add
          .text(413, y, text, {
            fontFamily: 'Georgia',
            fontStyle: 'bold',
            fontSize: size + 'px',
            color,
            stroke: '#341807',
            strokeThickness: 5,
          })
          .setOrigin(0.5),
      )
    const row = (y: number, text: string, run: () => void) => {
      const label = this.add
        .text(413, y, text, {
          fontFamily: 'Georgia',
          fontStyle: 'bold',
          fontSize: '19px',
          color: '#ffe6ad',
          stroke: '#341807',
          strokeThickness: 5,
        })
        .setOrigin(0.5)
        .setInteractive({ useHandCursor: true })
        .on('pointerup', run)
      this.menu.add(label)
    }
    const name = world.episodes[this.choice].name
    const completed = this.progress.isCompleted(name)
    const locked = !this.canStartEpisode(this.choice)
    line(168, this.completed ? 'Episode Complete' : this.over ? 'Game Over' : 'New Game', 32)
    line(234, '◀   Episode ' + (this.choice + 1) + '   ▶', 22)
    line(266, episodeTitle(world.episodes[this.choice]), 18, completed ? '#ffe6ad' : locked ? '#a99b86' : '#9ee37d')
    if (locked) line(294, 'Complete the previous episode first', 14, '#cdb58d')
    line(326, '▲   ' + (this.dwarf === 'Dwarf1' ? 'Fafnir' : 'Thorvald') + '   ▼', 23)
    if (!this.atTitle)
      row(376, touchEnabled ? 'Save Game' : 'S   ·   Save Game', () => this.openDialog('save'))
    row(404, touchEnabled ? 'Load Game' : 'L   ·   Load Game', () => this.openDialog('load'))
    line(450, touchEnabled ? 'OK   ·   Start' : 'Enter   ·   Start', 19)
    if (!this.over && !this.atTitle)
      line(480, touchEnabled ? 'Back   ·   Resume' : 'Esc   ·   Resume', 17)
  }

  private showHud() {
    this.hud.removeAll(true)
    const digits = (x: number, y: number, n: number) =>
      Array.from(String(n), (digit, i) => {
        this.hud.add(this.add.image(x + i * 11, y, 'digits', Number(digit)).setOrigin(0))
      })
    const hp = Phaser.Math.Clamp(Math.round((this.inv.hp * 41) / this.inv.maxHp), 0, 41)
    this.hud.add(
      this.add
        .image(90, 550, 'heart')
        .setOrigin(0)
        .setCrop(0, 41 - hp, 50, hp),
    )
    digits(112, 566, this.inv.lives)
    digits(612, 556, this.inv.score)
    const belt = this.inv.belt
    belt.slots.forEach((s, i) => {
      if (!s) return
      const x = 276 + i * 55
      this.hud.add(this.add.image(x, 546, s.name + 'Icon').setOrigin(0))
      if (i === belt.current) this.hud.add(this.add.image(x, 546, 'select').setOrigin(0))
      if (i > 0)
        Array.from(String(s.item ? Math.trunc(s.remaining / 60) : Math.min(1000, s.remaining)), (n, k) => {
          this.hud.add(this.add.image(x + 2 + k * 9, 577, 'smallDigits', Number(n)).setOrigin(0))
        })
    })
    const map = this.add.graphics()
    this.hud.add(map)
    const id = this.hero.room
    for (const n of Object.keys(this.episode.rooms).map(Number)) {
      const x = (n % 80) - (id % 80),
        y = Math.floor(n / 80) - Math.floor(id / 80)
      if (x < -5 || x >= 5 || Math.abs(y) > 2) continue
      if (this.visited.has(n) || this.inv.owned.has('ItemMap'))
        map.fillStyle(n === id ? 0xb42714 : 0x80552d).fillRect(210 + x * 9, 563 + y * 9, 8, 8)
      if (
        this.inv.owned.has('ItemCompass') &&
        this.episode.rooms[n].items.some((i) => i.name === 'KeyMain' && !this.picked.has(i))
      )
        map.fillStyle(0xffcc00).fillCircle(214 + x * 9, 567 + y * 9, 3)
      if (this.inv.owned.has('ItemPendant') && this.episode.portals.some((p) => p.room === n && p.kind !== 3))
        map.fillStyle(0x2873ae).fillCircle(214 + x * 9, 567 + y * 9, 3)
    }
  }

  private showRoom() {
    this.combat.leave()
    this.objects.removeAll(true)
    this.pickups.clear()
    this.arrows.clear()
    this.portalItems.clear()
    this.itemSprites.clear()
    const id = this.hero.room
    this.visited.add(id)
    // Changing the room origin must not count as lift motion on the next tick.
    for (const lift of this.lifts) lift.project(id)
    const room = this.episode.rooms[id]
    paint(this, this.surface, room, this.found >= this.episode.keys ? this.episode.opened : undefined)
    for (const item of room.items) {
      if (this.picked.has(item)) continue
      const sprite = this.add.sprite(item.x, item.y, item.name).play(item.name + 'goleft')
      this.itemSprites.set(item, sprite)
      if (item.name === 'ArrowJump') this.arrows.set(item, sprite)
      if (item.name === 'Teleport') {
        sprite.stop()
        this.portalItems.set(item, sprite)
      }
      this.objects.add(sprite)
      if (!item.name.startsWith('Arrow') && item.name !== 'Teleport') this.pickups.set(item, sprite)
    }
    this.combat.enter(room.enemies, this.objects)
    this.showHud()
    this.game.canvas.dataset.room = String(id)
    document.getElementById('room-name')!.textContent = episodeTitle(this.episode)
    document.getElementById('room-id')!.textContent = String(id)
    document.getElementById('room-xy')!.textContent = `X ${id % 80} · Y ${Math.floor(id / 80)}`
    document.getElementById('location')!.hidden = false
    this.assets.warm(id)
  }

  private neighborIds(id: number) {
    const column = id % 80
    const row = Math.floor(id / 80)
    const ids: number[] = []
    if (column > 0 && this.episode.rooms[id - 1]) ids.push(id - 1)
    if (column < 79 && this.episode.rooms[id + 1]) ids.push(id + 1)
    if (row > 0 && this.episode.rooms[id - 80]) ids.push(id - 80)
    if (row < 39 && this.episode.rooms[id + 80]) ids.push(id + 80)
    return ids
  }

  private tickItems() {
    const id = this.hero.room
    let scored = false
    for (const roomId of [...this.neighborIds(id), id]) {
      const room = this.episode.rooms[roomId]
      if (!room) continue
      const { removed, score } = updateRoomItems(
        room,
        this.itemStates,
        this.picked,
        this.time.now,
      )
      if (score) {
        this.inv.score += score
        scored = true
      }
      for (const item of removed) {
        this.picked.add(item)
        if (roomId !== id) continue
        this.itemSprites.get(item)?.destroy()
        this.itemSprites.delete(item)
        this.pickups.delete(item)
        this.arrows.delete(item)
        this.portalItems.delete(item)
      }
      if (roomId === id) {
        for (const [item, sprite] of this.itemSprites) {
          if (!this.picked.has(item)) sprite.setPosition(item.x, item.y)
        }
      }
    }
    if (scored) this.showHud()
  }

  private revealHidden(x: number, y: number, radius: number) {
    const room = this.episode.rooms[this.hero.room]
    const popped = revealHiddenItems(
      room,
      this.itemStates,
      x,
      y,
      radius,
      this.time.now,
    )
    for (const item of popped) {
      const sprite = this.add.sprite(item.x, item.y, item.name).play(item.name + 'goleft')
      this.itemSprites.set(item, sprite)
      this.objects.add(sprite)
      if (!item.name.startsWith('Arrow') && item.name !== 'Teleport')
        this.pickups.set(item, sprite)
      if (/^(Diamond|Gem)/.test(item.name))
        this.sound.play(item.name.replace(/^(Diamond|Gem)/, '') + 'Gem')
    }
  }

  private collect() {
    const h = this.hero
    for (const [item, sprite] of this.pickups) {
      if (item.x < h.x - 48 || item.x >= h.x + 48 || item.y < h.y - this.player.height || item.y >= h.y)
        continue
      const name = item.name
      if (name === 'BagSurprise') this.combat.surprise(item.x, item.y)
      let sound = ''
      if (name.startsWith('Bottle')) {
        if (this.inv.hp >= this.inv.maxHp) continue
        this.inv.hp = Math.min(this.inv.maxHp, this.inv.hp + (name === 'Bottle1' ? 25 : 50))
        sound = 'Bottle'
      } else if (name === 'KeyMain') {
        this.found++
        sound = 'KeyPickup'
        if (this.found === this.episode.keys)
          paint(this, this.surface, this.episode.rooms[h.room], this.episode.opened)
      } else if (name.endsWith('Coin')) sound = 'GoldenCoins'
      else if (/^(Diamond|Gem)/.test(name)) sound = name.replace(/^(Diamond|Gem)/, '') + 'Gem'
      if (sound) this.sound.play(sound)
      this.inv.score += item.score + (this.inv.has('Ring2') ? Math.trunc(item.score / 5) : 0)
      if (item.secret) this.inv.secretGemsCollected++
      else this.inv.itemsCollected++
      this.picked.add(item)
      this.pickups.delete(item)
      this.itemSprites.delete(item)
      sprite.destroy()
      this.showHud()
    }
  }

  private teleport() {
    const world: World = this.cache.json.get('world')
    const timeline = world.clips.Teleport.timeline.goleft
    for (const [item, sprite] of this.portalItems) {
      const state = this.portalFrames.get(item) ?? { index: 0, time: 0 }
      if (state.time >= timeline[state.index][1]) {
        state.index = (state.index + 1) % timeline.length
        state.time = 0
      }
      const [frame, , event] = timeline[state.index]
      sprite.setFrame(frame)
      if (!state.time && (event === 'openteleport' || event === 'closeteleport')) {
        const p = this.episode.portals.find(
          (t) =>
            t.room === this.hero.room &&
            item.x >= t.x &&
            item.x < t.x + 64 &&
            item.y >= t.y &&
            item.y < t.y + 64,
        )
        if (p && p.kind !== 3) p.disabled = event === 'closeteleport'
      }
      state.time += 16
      this.portalFrames.set(item, state)
    }
    if (this.time.now < this.portalTime) return
    const h = this.hero
    const portals = this.episode.portals
    const p = portals.find(
      (t) => t.room === h.room && h.x >= t.x && h.x < t.x + 64 && h.y >= t.y && h.y < t.y + 64,
    )
    if (!p || (p.kind !== 1 && !this.keys.down.isDown && !held('ArrowDown'))) return
    if (p.kind === 3 ? this.found < this.episode.keys : p.disabled) return
    if (p.kind === 2) {
      this.assets.require(this.assets.plan.shop(), 'Loading shop', () => this.openShop())
      return
    }
    const dest = portals.find((t) => t.id === p.dest)
    if (!dest || !this.episode.rooms[dest.room]) return
    this.sound.play('TeleportSound')
    this.portalTime = this.time.now + 5000
    Object.assign(h, {
      x: dest.x + 32,
      y: dest.y + 62,
      room: dest.room,
      ascent: 0,
      ladder: false,
      riding: undefined,
    })
  }

  private tick() {
    const h = this.hero
    const before = h.room
    for (const lift of this.lifts) {
      const { x, y } = lift.sprite
      lift.move(h.room)
      if (h.riding === lift.sprite) {
        h.x += lift.sprite.x - x
        h.y += lift.sprite.y - y
      }
    }
    h.platforms = this.lifts.map((l) => l.sprite)
    const k = this.keys
    h.tick(
      +(k.right.isDown || held('ArrowRight')) - +(k.left.isDown || held('ArrowLeft')),
      k.space.isDown || held('Space'),
      +(k.down.isDown || held('ArrowDown')) - +(k.up.isDown || held('ArrowUp')),
      this.combat.strike,
    )
    this.teleport()
    if (before !== h.room) {
      this.assets.require(this.assets.plan.room(h.room), 'Loading room', () => this.showRoom())
    }
    if (this.assets.waiting || this.shop?.active) return
    const room = this.episode.rooms[h.room]
    const block = reveal(room, h)
    if (block) {
      for (let i = 0; i < 4; i++)
        this.combat.effects.explode(
          block[1] + Math.random() * block[5]!,
          block[2] + Math.random() * block[6]!,
        )
      this.sound.play('level.blockshow')
      paint(this, this.surface, room, this.found >= this.episode.keys ? this.episode.opened : undefined)
      const dist = (i: Item) => Math.hypot(i.x - block[1] - (block[5] || 0) / 2, i.y - block[2] - 100)
      const arrow = Array.from(this.arrows.keys()).sort((a, b) => dist(a) - dist(b))[0]
      if (arrow && dist(arrow) < 100) {
        this.arrows.get(arrow)?.destroy()
        this.arrows.delete(arrow)
        this.itemSprites.delete(arrow)
        this.picked.add(arrow)
        this.inv.itemsCollected++
      }
    }
    this.tickItems()
    this.collect()
    const state = () =>
      [
        this.inv.hp,
        this.inv.score,
        this.inv.lives,
        ...this.inv.belt.slots.map((s) => (s?.item ? Math.trunc(s.remaining / 60) : s?.remaining)),
      ].join()
    const old = state()
    const lives = this.inv.lives
    this.combat.tick(this.fire.isDown || held('ControlLeft'))
    if (this.inv.lives < lives || this.inv.hp <= 0) this.stats.death(h.room)
    if (old !== state()) this.showHud()
    if (this.episode.rooms[h.room].clear === 1 && this.combat.cleared && !this.victory) this.victory = 600
    if (this.victory && --this.victory === 0) {
      this.completed = true
      this.progress.complete(this.episode.name)
      this.stats.complete()
      if (index + 1 < 26) {
        writeCarry({
          from: index,
          to: index + 1,
          hero: this.inv.dwarf === 2 ? 2 : 1,
          belt: this.beltData(),
          owned: [...this.inv.owned],
        })
      } else {
        clearCarry()
      }
      this.choice = (index + 1) % 26
      this.music.interrupt(index === 25 ? 'bonus' : 'shop')
    }
    if (this.inv.hp <= 0 || this.completed) {
      this.over = true
      this.menu.setVisible(true)
      this.drawMenu()
    }
    const msg = this.episode.rooms[h.room].messages.find(
      (m) => Math.abs(m.x - h.x) < 32 && Math.abs(m.y - h.y + 32) < 48,
    )
    this.message.setVisible(!!msg)
    if (msg) this.message.setText(msg.text.trim())
  }

  update(_: number, delta: number) {
    if (!this.started || this.assets.waiting) return
    if (this.dialogMode) {
      this.tickDialogArrow()
      return
    }
    if (this.machine?.active) {
      this.machine.update(delta)
      return
    }
    if (this.shop?.active) {
      this.shop.update(delta)
      return
    }
    if (this.menu.visible || this.dialogMode) return
    if (!this.over && !document.hidden && document.hasFocus()) {
      const k = this.keys
      const input =
        k.left.isDown || k.right.isDown || k.up.isDown || k.down.isDown || k.space.isDown ||
        this.fire.isDown || held('ArrowLeft') || held('ArrowRight') || held('ArrowUp') ||
        held('ArrowDown') || held('Space') || held('ControlLeft')
      this.stats.clock.tick(Math.min(delta, 250), input)
    }
    this.elapsed += Math.min(delta, 100)
    while (this.elapsed >= 16 && !this.over && !this.shop?.active && !this.assets.waiting) {
      this.elapsed -= 16
      this.music.tick()
      this.tick()
      finishInputTick()
    }
    const h = this.hero
    if (this.assets.waiting) return
    const action = this.inv.name + this.combat.motion + h.direction
    this.player
      .setPosition(h.x, h.y)
      .play(this.anims.exists(action) ? action : this.inv.name + h.action + h.direction, true)
    this.player.setAlpha(this.combat.immune % 8 > 3 ? 0.45 : 1)
  }
}

new Phaser.Game({
  type: Phaser.CANVAS,
  parent: 'main',
  width: 800,
  height: 600,
  pixelArt: true,
  scene: Game,
  scale: { mode: Phaser.Scale.FIT, max: { width: 800, height: 600 }, autoCenter: Phaser.Scale.CENTER_BOTH },
})
