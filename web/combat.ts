import type Phaser from 'phaser'
import { Hero, solid } from './movement'
import type { Enemy, World, Episode } from './world'
import type { Inventory } from './shop'
import { Monster } from './monsters'
import { Effects } from './effects'
import { Projectiles, type Aim, type Body } from './weapons'

export class Combat {
  units: Monster[] = []
  shots: Projectiles
  effects!: Effects
  immune = 0
  private ring = { ready: 0 }
  private frame = 0
  private attackUntil = 0
  private attackSlot = 0
  private originals = new Map<Enemy, { max: number; revive: number }>()
  private bosses: Enemy[] = []
  private bossFrame: Phaser.GameObjects.Image
  private bossBar: Phaser.GameObjects.Image
  private get now() {
    return this.frame * 16
  }
  get strike() {
    return this.attackUntil > this.now
  }
  get motion() {
    return this.strike
      ? 'strike' + (1 + this.attackSlot)
      : this.hero.action === 'go1'
        ? 'go' + (this.inv.belt.current + 1)
        : this.hero.action
  }
  get cleared() {
    return !this.units.some((u) => u.hostile && u.targetable)
  }
  constructor(
    private scene: Phaser.Scene,
    private hero: Hero,
    private inv: Inventory,
    private world: World,
    private episode: Episode,
  ) {
    this.shots = new Projectiles(
      scene,
      world,
      this.wall,
      (name, x, y, hostile, life) => {
        this.add(
          { type_name: name, x, y, hp: episode.hp[name], dir: 0, boss: false },
          hostile,
          this.now + life,
        )
      },
      (p) => {
        if (Math.hypot(p.x - hero.x, p.y - hero.y) < 50) inv.score -= Math.trunc(inv.score / 100)
      },
    )
    this.bossFrame = scene.add.image(200, 50, 'boss_hpmax').setOrigin(0)
    this.bossBar = scene.add.image(220, 50, 'boss_hp').setOrigin(0)
  }

  private wall = (x: number, y: number) => {
    const grid = this.episode.rooms[this.hero.room].grid
    return solid(grid[Math.floor(y / 16)]?.[Math.floor(x / 16)])
  }

  private add(data: Enemy, hostile = true, expires = Infinity) {
    if (this.units.length >= 32) return
    const sprite = this.scene.add.sprite(data.x, data.y, data.type_name).setOrigin(0.5, 1)
    this.shots.group.add(sprite)
    this.units.push(
      new Monster(
        data,
        sprite,
        this.world,
        this.shots,
        this.wall,
        hostile,
        expires,
        (x, y) => this.episode.rooms[this.hero.room].grid[Math.floor(y / 16)]?.[Math.floor(x / 16)] ?? '.',
        (name) => this.scene.sound.play('creatures.' + name, { pan: sprite.x / 400 - 1 }),
      ),
    )
  }

  surprise(x: number, y: number) {
    for (let i = 1 + Math.floor(Math.random() * 4); i > 0; i--)
      this.add(
        { type_name: 'Bat', x, y, hp: this.episode.hp.Bat, dir: 0, boss: false },
        true,
        this.now + 5000 + Math.random() * 10000,
      )
  }

  enter(enemies: Enemy[], group: Phaser.GameObjects.Container) {
    this.shots.group = group
    this.effects = new Effects(this.scene, group)
    this.shots.effects = this.effects
    this.shots.shots = []
    this.units = []
    this.bosses = enemies.filter((d) => d.boss)
    for (const data of enemies) {
      if (!this.originals.has(data)) this.originals.set(data, { max: data.hp, revive: Infinity })
      const original = this.originals.get(data)!
      if (data.hp <= 0 && !data.boss && original.revive < this.now) data.hp = original.max
      if (data.hp > 0) this.add(data)
    }
    this.drawBoss()
  }

  // Loading a save kills creatures on the loaded screen with 10000 damage each,
  // without awarding score. Creatures above that HP stay alive at their new HP.
  silentKill() {
    const survivors: Monster[] = []
    for (const unit of this.units) {
      if (unit.targetable) unit.data.hp -= 10000
      if (unit.data.hp > 0) {
        survivors.push(unit)
        continue
      }
      const original = this.originals.get(unit.data)
      if (original) original.revive = this.now + 180000
      unit.body.destroy()
    }
    this.units = survivors
    this.shots.shots = []
    this.drawBoss()
  }

  private drawBoss() {
    const total = this.bosses.reduce((sum, b) => sum + this.originals.get(b)!.max, 0)
    const hp = this.bosses.reduce((sum, b) => sum + Math.max(0, b.hp), 0)
    this.bossFrame.setVisible(hp > 0)
    this.bossBar.setVisible(hp > 0)
    if (hp > 0) this.bossBar.setCrop(0, 0, Math.floor((360 * hp) / total), 40)
  }

  private attack(fire: boolean, body: Body) {
    const inv = this.inv,
      slot = inv.weapon
    const owner = { body, dir: this.hero.direction === 'left' ? -1 : 1, type: inv.name, hostile: false }
    if (inv.has('Ring5')) this.shots.fire(owner, this.ring, 'bt_stardance', 1, 0)
    if (fire && !this.strike && slot.ready < this.now) {
      this.attackSlot = inv.belt.current
      const seq = this.world.clips[inv.name].timeline['strike' + (1 + this.attackSlot) + 'left']
      let duration = 0
      for (const [, ms, event] of seq) {
        duration += ms
        if (event === 'strikeend') break
      }
      this.attackUntil = this.now + duration
    }
    if (this.strike && slot.ready < this.now && this.shots.fire(owner, slot, slot.name)) {
      if (!this.world.arsenal[slot.name].levels[0].unlimited) slot.remaining--
    }
  }

  private hurt(power: number, hit: string) {
    if (this.immune || this.inv.has('Ring1') || power <= 0) return
    this.inv.hp -= power
    this.immune = 63
    if (hit === 'slow') this.hero.slow = 63
    if (this.inv.hp <= 0 && this.inv.lives > 0) {
      this.inv.lives--
      this.inv.hp = this.inv.maxHp
    }
  }

  tick(fire: boolean) {
    this.frame++
    this.effects.tick()
    this.shots.now = this.now
    if (this.immune) this.immune--
    const { width, height } = this.world.clips[this.inv.name]
    const player: Aim = {
      x: this.hero.x,
      y: this.hero.y,
      width,
      height,
      hostile: false,
      player: true,
      damage: (power, hit) => this.hurt(power, hit),
    }
    const pin = this.inv.has('ItemPin')
    const alarms = new Set<string>()
    for (const u of this.units) {
      if (
        (u.type === 'Bee' || u.type === 'Bat') &&
        !pin &&
        Math.hypot(u.body.x - player.x, u.body.y - player.y) < 200
      )
        alarms.add(u.type)
    }
    for (const u of this.units.slice()) {
      if (u.expires <= this.now) {
        u.data.hp = 0
        continue
      }
      const nearest = this.units
        .filter((v) => v.hostile !== u.hostile && v.targetable)
        .sort(
          (a, b) =>
            Math.hypot(a.body.x - u.body.x, a.body.y - u.body.y) -
            Math.hypot(b.body.x - u.body.x, b.body.y - u.body.y),
        )[0]
      if (!u.hostile && !nearest) {
        u.data.hp = 0
        continue
      }
      u.tick(nearest?.body ?? player, alarms.has(u.type), pin)
    }
    this.attack(fire, player)
    if (!this.inv.has('Ring3')) {
      const hazards = this.episode.rooms[this.hero.room].hazards
      let total = 0
      for (
        let x = Math.max(0, Math.floor((player.x - 10) / 16));
        x < Math.min(49, Math.floor((player.x + 10) / 16));
        x++
      ) {
        for (let y = Math.max(0, Math.floor((player.y - 60) / 16)); y < Math.floor(player.y / 16); y++)
          total += hazards[y * 50 + x] ?? 0
        if (total > 0) this.hurt(total / 10, '')
      }
    }
    this.shots.targets = [
      player,
      ...this.units
        .filter((u) => u.targetable)
        .map(
          (u): Aim => ({
            x: u.body.x,
            y: u.body.y,
            width: u.body.width,
            height: u.body.height,
            hostile: u.hostile,
            damage: (power) => u.damage(power),
          }),
        ),
    ]
    this.shots.tick()
    this.units = this.units.filter((u) => {
      if (u.data.hp > 0) return true
      const original = this.originals.get(u.data)
      if (original) {
        this.inv.score += Math.trunc(original.max / 2)
        original.revive = this.now + 180000
      }
      this.effects.explode(u.body.x, u.body.y)
      u.body.destroy()
      return false
    })
    this.drawBoss()
    this.inv.tick(this.frame)
  }
}
