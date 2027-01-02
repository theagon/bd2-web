import type Phaser from 'phaser'
import { Hero, solid } from './movement'
import { collisionSize, type Enemy, type World, type Episode } from './world'
import type { DynamicLights } from './lighting'
import type { Inventory } from './shop'
import { Monster, type MonsterBody } from './monsters'
import { Effects } from './effects'
import { Projectiles, random, type Aim, type Body, type Point } from './weapons'
import { ScorePopups } from './popups'
import { playSound } from './sound'
import { positionalPan } from './pans'

const BOSS_BAR_Y = 50

type RoomState = { units: Monster[] }

export type CombatLayers = {
  effects?: Phaser.GameObjects.Container
  projectiles?: Phaser.GameObjects.Container
  popups?: Phaser.GameObjects.Container
}

export function playerVisible(immune: number, frameCounter: number) {
  return !(immune > 0 && (frameCounter & 4) === 0)
}

export function chooseTarget(unit: Monster, units: Monster[], player: Body | null) {
  let target: Body | null = player && unit.hostile ? player : null
  let targetVisible = target ? unit.sees(target) : false
  const distance = (body: Body) =>
    Math.trunc(Math.hypot(body.x - unit.body.x, body.y - unit.body.y))
  for (const other of units) {
    if (other === unit || other.hostile === unit.hostile || !other.targetable) continue
    const visible = unit.sees(other.body)
    if (
      !target ||
      (visible && !targetVisible) ||
      (visible === targetVisible && distance(other.body) < distance(target))
    ) {
      target = other.body
      targetVisible = visible
    }
  }
  return target
}

export class Combat {
  units: Monster[] = []
  shots: Projectiles
  effects!: Effects
  popups: ScorePopups
  immune = 0
  private frame = 0
  private attackUntil = 0
  private originals = new Map<Enemy, { max: number; revive: number }>()
  private rooms = new Map<number, RoomState>()
  private current = -1
  private bosses: Enemy[] = []
  private deathCause = ''
  private monsterGroup?: Phaser.GameObjects.Container
  private bossFrame: Phaser.GameObjects.Image
  private bossBar: Phaser.GameObjects.Image
  private hpLabels = new Map<Monster, Phaser.GameObjects.Text>()
  showMonsterHP = false

  setBossBar(centerX = 400, y = BOSS_BAR_Y) {
    this.bossFrame.setPosition(centerX - 200, y)
    this.bossBar.setPosition(centerX - 180, y)
  }

  private get now() {
    return this.frame * 16
  }
  get strike() {
    return this.attackUntil > this.now
  }
  get motion() {
    return this.strike
      ? 'strike' + (1 + this.inv.belt.current)
      : this.hero.action === 'go1'
        ? 'go' + (this.inv.belt.current + 1)
        : this.hero.action
  }
  get cleared() {
    return !this.units.some((u) => u.hostile && u.data.hp > 0)
  }
  constructor(
    private scene: Phaser.Scene,
    private hero: Hero,
    private inv: Inventory,
    private world: World,
    private episode: Episode,
    lights?: DynamicLights,
    private onKill?: (dwarf: number, boss: boolean, enemy: string) => void,
  ) {
    this.popups = new ScorePopups(scene)
    this.shots = new Projectiles(
      scene,
      world,
      this.wall,
      (name, x, y, hostile, life, fromSeed) => {
        this.add(
          { type_name: name, x, y, hp: episode.hp[name], dir: 0, boss: false },
          hostile,
          this.now + life,
          fromSeed,
        )
      },
      (p, limit) => this.drainGold(p, limit),
    )
    this.shots.lights = lights
    this.bossFrame = scene.add.image(200, BOSS_BAR_Y, 'boss_hpmax').setOrigin(0).setDepth(-3)
    this.bossBar = scene.add.image(220, BOSS_BAR_Y, 'boss_hp').setOrigin(0).setDepth(-3)
  }

  private drainGold(p: Point, limit: number) {
    const amount = limit < 2 ? 1 : 1 + random(limit - 1)
    if (this.inv.score > 0) this.popups.add(Math.trunc(p.x), Math.trunc(p.y), -amount)
    this.inv.score = Math.max(0, this.inv.score - amount)
  }

  private wall = (x: number, y: number) => {
    const grid = this.episode.rooms[this.hero.room].grid
    return solid(grid[Math.floor(y / 16)]?.[Math.floor(x / 16)])
  }

  private original(data: Enemy) {
    let original = this.originals.get(data)
    if (!original) {
      original = { max: Math.max(0, data.hp), revive: Infinity }
      this.originals.set(data, original)
    }
    return original
  }

  private headlessBody(x: number, y: number, width: number, height: number): MonsterBody {
    return {
      x,
      y,
      width,
      height,
      setFrame() {},
      setPosition(nx, ny) {
        this.x = nx
        this.y = ny
        return this
      },
    }
  }

  private makeMonster(roomId: number, data: Enemy, hostile: boolean, expires: number) {
    const size = collisionSize(this.world.clips[data.type_name], 32, 32)
    const body = this.headlessBody(data.x, data.y, size.width, size.height)
    const grid = (x: number, y: number) => {
      const room = this.episode.rooms[roomId]
      return room?.grid[Math.floor(y / 16)]?.[Math.floor(x / 16)] ?? '.'
    }
    let unit!: Monster
    unit = new Monster(
      data,
      body,
      this.world,
      this.shots,
      (x, y) => solid(grid(x, y)),
      hostile,
      expires,
      grid,
      (name) => this.creatureSound(roomId, name, unit.body.x),
    )
    return unit
  }

  private creatureSound(_roomId: number, name: string, x: number) {
    const key = 'creatures.' + name
    const file = this.world.samples?.[key]
    if (!file || !this.world.assets?.[file]) return
    playSound(this.scene, this.world, key, { pan: positionalPan(x) })
  }

  private roomState(roomId: number, enemies?: Enemy[]) {
    let state = this.rooms.get(roomId)
    if (state) return state
    state = { units: [] }
    this.rooms.set(roomId, state)
    const list = enemies ?? this.episode.rooms[roomId]?.enemies ?? []
    for (const data of list) {
      const original = this.original(data)
      if (original.max === 0 && data.hp > 0) original.max = data.hp
      if (data.hp > 0 && state.units.length < 32)
        state.units.push(this.makeMonster(roomId, data, true, Infinity))
    }
    return state
  }

  private attach(unit: Monster) {
    const body = unit.body
    const sprite = this.scene.add.sprite(body.x, body.y, unit.type).setOrigin(0.5, 1)
    ;(this.monsterGroup ?? this.shots.group).add(sprite)
    const size = collisionSize(this.world.clips[unit.type], body.width, body.height)
    const attached: MonsterBody = {
      get parentContainer() {
        return sprite.parentContainer
      },
      get x() {
        return sprite.x
      },
      set x(value: number) {
        sprite.x = value
      },
      get y() {
        return sprite.y
      },
      set y(value: number) {
        sprite.y = value
      },
      width: size.width,
      height: size.height,
      setFrame(frame: number) {
        return sprite.setFrame(frame)
      },
      setPosition(x: number, y: number) {
        return sprite.setPosition(x, y)
      },
      destroy() {
        return sprite.destroy()
      },
    }
    const display = attached as MonsterBody & {
      setDisplayOrigin?: (x: number, y: number) => unknown
    }
    display.setDisplayOrigin = (x, y) => {
      const target = sprite as Phaser.GameObjects.Sprite & {
        setDisplayOrigin?: (x: number, y: number) => unknown
      }
      return target.setDisplayOrigin?.(x, y)
    }
    unit.setBody(attached)
    return sprite
  }

  private removeHpLabel(unit: Monster) {
    this.hpLabels.get(unit)?.destroy()
    this.hpLabels.delete(unit)
  }

  private syncHpLabels() {
    const live = new Set<Monster>()
    if (this.showMonsterHP) {
      for (const unit of this.units) {
        if (!unit.hostile || unit.data.hp <= 0) continue
        live.add(unit)
        let label = this.hpLabels.get(unit)
        if (!label) {
          label = this.scene.add
            .text(unit.body.x, unit.body.y, '', {
              fontFamily: 'Arial, sans-serif',
              fontSize: '12px',
              color: '#ffffff',
              stroke: '#000000',
              strokeThickness: 2,
            })
            .setOrigin(0.5, 1)
            .setDepth(98.5)
          this.hpLabels.set(unit, label)
        }
        label.setText(String(Math.max(0, Math.ceil(unit.data.hp))))
        label.setPosition(unit.body.x, unit.body.y - 2).setVisible(true)
      }
    }
    for (const [unit, label] of this.hpLabels) {
      if (!live.has(unit)) {
        label.destroy()
        this.hpLabels.delete(unit)
      }
    }
  }

  private detach(unit: Monster) {
    this.removeHpLabel(unit)
    const body = unit.body
    const size = collisionSize(this.world.clips[unit.type], body.width, body.height)
    unit.setBody(this.headlessBody(body.x, body.y, size.width, size.height))
  }

  private nearestOpponent(units: Monster[], x: number, y: number, hostile: boolean) {
    let best: Body | null = null
    let bestDistance = 1e6
    if (hostile && this.inv.hp > 0) {
      best = { x: this.hero.x, y: this.hero.y, width: 0, height: 0 }
      bestDistance = Math.hypot(this.hero.x - x, this.hero.y - y)
    }
    for (const other of units) {
      if (other.hostile === hostile || !other.targetable) continue
      const distance = Math.hypot(other.body.x - x, other.body.y - y)
      if (distance < bestDistance) {
        best = other.body
        bestDistance = distance
      }
    }
    return best
  }

  private add(data: Enemy, hostile = true, expires = Infinity, fromSeed = false) {
    if (this.current < 0) return
    const state = this.roomState(this.current)
    if (state.units.length >= 32) return
    const unit = this.makeMonster(this.current, data, hostile, expires)
    if (data.type_name === 'Bat' && !fromSeed) {
      unit.prepareSummonedBat(this.nearestOpponent(state.units, data.x, data.y, hostile))
      this.creatureSound(this.current, 'bat', data.x)
    }
    state.units.push(unit)
    this.attach(unit)
  }

  private neighborIds(roomId: number) {
    const column = roomId % 80
    const row = Math.floor(roomId / 80)
    const ids: number[] = []
    if (column > 0 && this.episode.rooms[roomId - 1]) ids.push(roomId - 1)
    if (column < 79 && this.episode.rooms[roomId + 1]) ids.push(roomId + 1)
    if (row > 0 && this.episode.rooms[roomId - 80]) ids.push(roomId - 80)
    if (row < 39 && this.episode.rooms[roomId + 80]) ids.push(roomId + 80)
    return ids
  }

  private updateBackgroundRoom(roomId: number) {
    const room = this.episode.rooms[roomId]
    if (!room) return
    const state = this.roomState(roomId)

    for (let i = state.units.length - 1; i >= 0; i--) {
      const unit = state.units[i]
      if (unit.data.hp > 0) continue
      const original = this.originals.get(unit.data)
      if (original && original.revive === Infinity) original.revive = this.now + 180000
      state.units.splice(i, 1)
    }

    for (const data of room.enemies) {
      if (data.hp > 0) continue
      const original = this.originals.get(data)
      if (!original || original.revive > this.now || state.units.length >= 32) continue
      original.revive = Infinity
      data.hp = original.max
      state.units.push(this.makeMonster(roomId, data, true, Infinity))
    }

    const pin = this.inv.has('ItemPin')
    for (const unit of state.units) unit.siblings = state.units
    for (const unit of state.units.slice()) {
      if (unit.expires !== Infinity) continue
      const original = this.originals.get(unit.data)
      if (original && unit.data.hp > 0 && unit.data.hp < original.max) unit.data.hp++
      unit.tick(null, false, pin, false)
    }
  }

  removeExpiredSummons() {
    for (const [roomId, state] of this.rooms) {
      for (let i = state.units.length - 1; i >= 0; i--) {
        const unit = state.units[i]
        if (unit.expires === Infinity) continue
        if (
          roomId === this.current &&
          unit.expires > this.now &&
          this.inv.hp > 0
        )
          continue
        if (roomId === this.current) this.effects?.explode(unit.body.x, unit.body.y)
        unit.body.destroy?.()
        this.removeHpLabel(unit)
        state.units.splice(i, 1)
      }
    }
  }

  surprise(x: number, y: number) {
    for (let i = 1 + Math.floor(Math.random() * 4); i > 0; i--)
      this.add(
        { type_name: 'Bat', x, y, hp: this.episode.hp.Bat, dir: 0, boss: false },
        true,
        this.now + 5000 + Math.random() * 10000,
      )
  }

  leave() {
    if (this.current < 0) return
    const state = this.rooms.get(this.current)
    if (state)
      for (const unit of state.units) {
        const sprite = unit.body
        this.detach(unit)
        sprite.destroy?.()
      }
    this.units = []
    this.bosses = []
    this.bossFrame.setVisible(false)
    this.bossBar.setVisible(false)
    this.current = -1
  }

  enter(
    enemies: Enemy[],
    group: Phaser.GameObjects.Container,
    layers: CombatLayers = {},
  ) {
    if (this.current >= 0) this.leave()
    this.monsterGroup = group
    this.shots.group = layers.projectiles ?? group
    this.popups.attach(layers.popups ?? group)
    if (!this.effects) {
      this.effects = new Effects(this.scene, layers.effects ?? group)
      this.shots.effects = this.effects
    }
    const roomId = this.hero.room
    const state = this.roomState(roomId, enemies)
    for (const data of enemies) this.original(data)
    this.current = roomId
    this.units = state.units
    for (const unit of this.units) {
      if (this.current === roomId) this.attach(unit)
    }
    this.bosses = enemies.filter((d) => d.boss)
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
      unit.body.destroy?.()
    }
    this.units.splice(0, this.units.length, ...survivors)
    for (const shot of this.shots.shots) shot.sprite?.destroy()
    this.shots.shots = []
    this.popups?.clear()
    this.effects?.clear()
    this.drawBoss()
  }

  private drawBoss() {
    const hasBoss = this.bosses.length > 0
    const total = this.bosses.reduce((sum, b) => sum + this.originals.get(b)!.max, 0)
    const hp = this.bosses.reduce((sum, b) => sum + Math.max(0, b.hp), 0)
    this.bossFrame.setVisible(hasBoss)
    this.bossBar.setVisible(hasBoss && hp > 0)
    if (hp > 0) {
      const width = total > 0 ? Math.min(360, Math.floor((360 * hp) / total)) : 0
      this.bossBar.setCrop(0, 0, width, 40)
    }
  }

  private fireWeapon(
    owner: { body: Body; dir: number; type: string; hostile: boolean },
    slot: import('./shop').Slot,
  ) {
    const level = Math.max(1, Math.trunc(slot.level || 1))
    if (!this.shots.fire(owner, slot, slot.name, level)) return false
    const rules = this.world.arsenal[slot.name].levels
    const rule = rules[level - 1] ?? rules[0]
    if (!rule.unlimited) slot.remaining--
    return true
  }

  private attack(fire: boolean, body: Body) {
    const inv = this.inv,
      slot = inv.weapon
    const owner = { body, dir: this.hero.direction === 'left' ? -1 : 1, type: inv.name, hostile: false }
    if (inv.has('Ring5')) this.fireWeapon(owner, slot)
    if (fire && !this.strike && slot.ready < this.now) {
      const seq = this.world.clips[inv.name].timeline['strike' + (1 + inv.belt.current) + 'left']
      let duration = 0
      for (const [, ms, event] of seq) {
        duration += ms
        if (event === 'strikeend') break
      }
      this.attackUntil = this.now + duration
    }
    if (this.strike && slot.ready < this.now) this.fireWeapon(owner, slot)
  }

  private hurt(power: number, hit: string, source = '') {
    let damaged = false
    if (!(this.immune || this.inv.has('Ring1') || power <= 0)) {
      const before = this.inv.hp
      this.inv.hp -= power
      damaged = this.inv.hp < before
      this.immune = 63
    }
    if (hit === 'slow' && this.hero.slow === 0) this.hero.slow = 62
    if (damaged && this.inv.hp <= 0 && !this.deathCause) this.deathCause = source || 'Unknown'
  }

  consumeDeathCause() {
    const cause = this.deathCause || 'Unknown'
    this.deathCause = ''
    return cause
  }

  private playerAim(): Aim {
    const playerClip = this.world.clips[this.inv.name]
    const { width, height } = collisionSize(playerClip)
    const inv = this.inv
    return {
      x: this.hero.x,
      y: this.hero.y,
      width,
      height,
      hostile: false,
      player: true,
      get hittable() {
        return inv.hp > 0
      },
      damage: (power, hit, source) => this.hurt(power, hit, source),
    }
  }

  advance() {
    this.frame++
    this.shots.now = this.now
    if (this.immune) this.immune--
  }

  updateCreatures() {
    for (const id of this.neighborIds(this.hero.room)) this.updateBackgroundRoom(id)
    const player = this.playerAim()
    const pin = this.inv.has('ItemPin')
    const livePlayer = this.inv.hp > 0 ? player : null
    for (const unit of this.units) unit.siblings = this.units
    for (const u of this.units.slice()) {
      if (u.expires <= this.now) {
        u.data.hp = 0
        continue
      }
      const target = chooseTarget(u, this.units, livePlayer)
      u.tick(target, false, pin, true, livePlayer)
    }
  }

  playerTurn(fire: boolean) {
    const player = this.playerAim()
    this.attack(fire, player)
    if (!this.inv.has('Ring3')) {
      const hazards = this.episode.rooms[this.hero.room]?.hazards ?? {}
      let total = 0
      for (
        let x = Math.max(0, Math.floor((player.x - 10) / 16));
        x < Math.min(49, Math.floor((player.x + 10) / 16));
        x++
      ) {
        for (let y = Math.max(0, Math.floor((player.y - 60) / 16)); y < Math.floor(player.y / 16); y++)
          total += hazards[y * 50 + x] ?? 0
        if (total > 0) this.hurt(total / 10, '', 'Hazards')
      }
    }
  }

  updateShots() {
    const player = this.playerAim()
    const inv = this.inv
    const playerClip = this.world.clips[this.inv.name]
    this.shots.targets = [
      ...(this.inv.hp > 0
        ? [
            {
              ...player,
              width: playerClip?.width ?? player.width,
              height: playerClip?.height ?? player.height,
              get hittable() {
                return inv.hp > 0
              },
            },
          ]
        : []),
      ...this.units
        .filter((u) => u.targetable)
        .map((u): Aim => {
          const clip = this.world.clips[u.type]
          return {
            x: u.body.x,
            y: u.body.y,
            width: clip?.width ?? u.body.width,
            height: clip?.height ?? u.body.height,
            hostile: u.hostile,
            get hittable() {
              return u.targetable
            },
            damage: (power) => u.damage(power),
          }
        }),
    ]
    this.shots.tick()
    for (let i = this.units.length - 1; i >= 0; i--) {
      const u = this.units[i]
      if (u.data.hp > 0) continue
      if (u.hostile) this.onKill?.(this.inv.dwarf, !!u.data.boss, u.type)
      const original = this.originals.get(u.data)
      if (original) {
        const reward = Math.trunc(original.max / 2)
        this.inv.score += reward
        this.popups.add(Math.trunc(u.body.x), Math.trunc(u.body.y), reward)
        original.revive = this.now + 180000
      }
      if (u.type === '-bb-_Gribarus') this.shots.destroySeeds()
      this.effects.explode(u.body.x, u.body.y)
      u.body.destroy?.()
      this.removeHpLabel(u)
      this.units.splice(i, 1)
    }
    this.drawBoss()
  }

  updateEffects(frameCounter?: number) {
    this.effects.tick(frameCounter)
  }

  finish() {
    this.popups.tick()
    this.drawBoss()
    this.syncHpLabels()
    this.inv.tick(this.frame)
  }

  tick(fire: boolean, frameCounter?: number) {
    this.advance()
    this.updateCreatures()
    this.playerTurn(fire)
    this.updateShots()
    this.removeExpiredSummons()
    this.updateEffects(frameCounter)
    this.finish()
  }
}
