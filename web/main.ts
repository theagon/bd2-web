import Phaser from 'phaser'
import { Hero } from './movement'
import { Combat } from './combat'
import { Music } from './music'
import { Inventory, Shop } from './shop'
import { hitBlock, reveal } from './blocks'
import { Episode, Item, Lift, World, paint } from './world'

const params = new URLSearchParams(location.search)
const index = Phaser.Math.Clamp(Math.trunc(Number(params.get('episode')) || 1), 1, 26) - 1
const character = params.get('hero') === '2' ? 'Dwarf2' : 'Dwarf1'
const sounds = [
  'GoldenCoins',
  'BlueGem',
  'GreenGem',
  'PurpleGem',
  'RedGem',
  'WhiteGem',
  'KeyPickup',
  'Bottle',
  'Charge',
  'Sabre',
  'Teleport',
]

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
  private portalFrames = new WeakMap<Item, { index: number; time: number }>()
  private picked = new Set<Item>()
  private visited = new Set<number>()
  private hud!: Phaser.GameObjects.Container
  private surface!: Phaser.Textures.CanvasTexture
  private lifts: Lift[] = []
  private menu!: Phaser.GameObjects.Container
  private choice = index
  private dwarf = character
  private inv!: Inventory
  private music!: Music
  private shop!: Shop
  private victory = 0
  private completed = false
  private found = 0
  private elapsed = 0
  private portalTime = 0
  private message!: Phaser.GameObjects.Text
  private over = false

  preload() {
    this.load.setPath('game/')
    const bar = this.add.graphics()
    this.load.on('progress', (p: number) =>
      bar
        .clear()
        .fillStyle(0xb78a52)
        .fillRect(240, 299, 320 * p, 2),
    )
    this.load.image('menu', 'menu1.jpg')
    this.load.spritesheet('particles', 'particles.png', { frameWidth: 5, frameHeight: 5 })
    for (const size of [16, 32, 64])
      this.load.spritesheet('explode' + size, 'explode' + size + '.png', {
        frameWidth: size,
        frameHeight: size,
      })
    for (const id of ['panel', 'heart', 'select', 'board', 'Shelf', 'bt_chargeIcon', 'bt_axeIcon'])
      this.load.image(id, id + '.png')
    for (const id of ['boss_hp', 'boss_hpmax', 'Shop1', 'Shop2']) this.load.image(id, id + '.jpg')
    this.load.spritesheet('smallDigits', 'smallDigits.png', { frameWidth: 8, frameHeight: 11 })
    this.load.spritesheet('digits', 'digits.png', { frameWidth: 10, frameHeight: 20 })
    this.load.once('filecomplete-json-episode', (_: string, __: string, episode: Episode) => {
      this.episode = episode
      const tiles = new Set([episode.opened, episode.lift])
      for (const room of Object.values(episode.rooms)) {
        tiles.add(room.background)
        for (const [id] of room.layers) tiles.add(id)
      }
      for (const id of tiles) this.load.image(id, id + '.png')
    })
    this.load.once('filecomplete-json-world', (_: string, __: string, world: World) => {
      for (const product of world.goods) {
        this.load.image(product.name, product.name + '.png')
        const icon = (product.weapon || product.name) + 'Icon'
        if (product.time || product.weapon) this.load.image(icon, icon + '.png')
      }
      for (const [id, file] of Object.entries(world.samples)) this.load.audio(id, file)
      for (const [name, clip] of Object.entries(world.clips)) {
        this.load.spritesheet(name, name + '.png', { frameWidth: clip.width, frameHeight: clip.height })
      }
    })
    this.load.json('episode', 'episode' + index + '.json')
    this.load.json('world', 'world.json')
    for (const id of sounds) this.load.audio(id, id + '.ogg')
  }

  create() {
    const world: World = this.cache.json.get('world')
    for (const [key, clip] of Object.entries(world.clips)) {
      for (const [action, seq] of Object.entries(clip.timeline)) {
        this.anims.create({
          key: key + action,
          repeat: -1,
          frameRate: 1000,
          frames: seq.map(([frame, ms]) => ({ key, frame, duration: Math.max(0, ms - 1) })),
        })
      }
    }
    const e = this.episode
    this.hero = new Hero(e)
    this.inv = new Inventory(character === 'Dwarf1' ? 1 : 2, world.goods)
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
    this.shop = new Shop(
      this,
      this.inv,
      () => {
        this.dwarf = this.inv.name
        this.player.stop().setTexture(this.inv.name)
        this.showHud()
      },
      () => {
        this.portalTime = this.time.now + 5000
        this.music.resume()
      },
    )
    this.menu = this.add.container().setVisible(false)
    const handleMenu = (event: KeyboardEvent) => {
      if (this.sound.locked) this.sound.unlock()
      if (event.repeat) return
      if (this.shop.active) {
        this.shop.key(event.code)
        return
      }
      if (!this.menu.visible && ['KeyX', 'KeyZ'].includes(event.code)) {
        if (!this.combat.strike) this.inv.change(event.code === 'KeyX' ? 1 : -1)
        this.showHud()
        return
      }
      if (event.code === 'Escape' && !this.over) {
        this.menu.setVisible(!this.menu.visible)
        if (this.menu.visible) this.drawMenu()
        return
      }
      if (!this.menu.visible) return
      if (event.code === 'ArrowLeft') this.choice = (this.choice + 25) % 26
      if (event.code === 'ArrowRight') this.choice = (this.choice + 1) % 26
      if (['ArrowUp', 'ArrowDown'].includes(event.code))
        this.dwarf = this.dwarf === 'Dwarf1' ? 'Dwarf2' : 'Dwarf1'
      if (event.code === 'Enter')
        location.search = '?episode=' + (this.choice + 1) + '&hero=' + this.dwarf.slice(-1)
      this.drawMenu()
    }
    window.addEventListener('keydown', handleMenu)
    this.events.once('shutdown', () => window.removeEventListener('keydown', handleMenu))
    this.showRoom()
    this.game.canvas.dataset.episode = e.name
  }

  private drawMenu() {
    const world: World = this.cache.json.get('world')
    this.menu.removeAll(true)
    this.menu.add(this.add.image(0, 0, 'menu').setOrigin(0))
    const line = (y: number, text: string, size: number) =>
      this.menu.add(
        this.add
          .text(413, y, text, {
            fontFamily: 'Georgia',
            fontStyle: 'bold',
            fontSize: size + 'px',
            color: '#ffe6ad',
            stroke: '#341807',
            strokeThickness: 5,
          })
          .setOrigin(0.5),
      )
    line(170, this.completed ? 'Episode Complete' : this.over ? 'Game Over' : 'New Game', 32)
    line(244, '◀   Episode ' + (this.choice + 1) + '   ▶', 22)
    line(278, world.episodes[this.choice].name, 18)
    line(350, '▲   ' + (this.dwarf === 'Dwarf1' ? 'Fafnir' : 'Thorvald') + '   ▼', 23)
    line(436, 'Enter   ·   Start', 19)
    if (!this.over) line(473, 'Esc   ·   Resume', 17)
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
    this.objects.removeAll(true)
    this.pickups.clear()
    this.arrows.clear()
    this.portalItems.clear()
    const id = this.hero.room
    this.visited.add(id)
    const room = this.episode.rooms[id]
    paint(this, this.surface, room, this.found >= this.episode.keys ? this.episode.opened : undefined)
    for (const item of room.items) {
      if (this.picked.has(item)) continue
      const sprite = this.add.sprite(item.x, item.y, item.name).play(item.name + 'goleft')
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
      this.picked.add(item)
      this.pickups.delete(item)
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
    if (!p || (p.kind !== 1 && !this.keys.down.isDown)) return
    if (p.kind === 3 ? this.found < this.episode.keys : p.disabled) return
    if (p.kind === 2) {
      this.music.interrupt('shop')
      this.shop.open()
      return
    }
    const dest = portals.find((t) => t.id === p.dest)
    if (!dest || !this.episode.rooms[dest.room]) return
    this.sound.play('Teleport')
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
      +k.right.isDown - +k.left.isDown,
      k.space.isDown,
      +k.down.isDown - +k.up.isDown,
      this.combat.strike,
    )
    this.teleport()
    if (before !== h.room) this.showRoom()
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
        this.picked.add(arrow)
      }
    }
    this.collect()
    const state = () =>
      [
        this.inv.hp,
        this.inv.score,
        this.inv.lives,
        ...this.inv.belt.slots.map((s) => (s?.item ? Math.trunc(s.remaining / 60) : s?.remaining)),
      ].join()
    const old = state()
    this.combat.tick(this.fire.isDown)
    if (old !== state()) this.showHud()
    if (this.episode.rooms[h.room].clear === 1 && this.combat.cleared && !this.victory) this.victory = 600
    if (this.victory && --this.victory === 0) {
      this.completed = true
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
    if (this.shop.active) {
      this.shop.update(delta)
      return
    }
    if (this.menu.visible) return
    this.elapsed += Math.min(delta, 100)
    while (this.elapsed >= 16 && !this.over && !this.shop.active) {
      this.elapsed -= 16
      this.music.tick()
      this.tick()
    }
    const h = this.hero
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
