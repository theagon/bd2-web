import Phaser from 'phaser'
import {
  VIEW_W, VIEW_H, TILE, STEP_MS, FLAG, MONSTER_DEFS, BFRT_MONSTER_DEFS,
  THEME_TRACKS, BFRT_THEME_TRACKS,
  ITEM_GEMS, ORB_ITEMS, KEY_ITEMS,
} from './config'
import type { MonsterDef } from './config'
import type { WorldData, LevelData, LevelMeta, Cell, AnmFile } from './types'

type Mode = 'title' | 'menu' | 'select' | 'help' | 'options' | 'scores' | 'levels' | 'playing' | 'paused' | 'complete' | 'gameover' | 'ending'

interface SaveData {
  hero: number
  unlocked: number
  scores: { name: string; score: number; level: number }[]
  music: number
  sound: number
}

interface RunState {
  hero: number
  lives: number
  hp: number
  maxHp: number
  score: number
  keys: { red: boolean; white: boolean; green: boolean }
  orbs: Record<string, { unlocked: boolean; energy: number }>
  currentOrb: string
  currentWeapon: number
  weapons: boolean[]
  time: number
}

interface ItemObj {
  t: number
  id: number
  x: number
  y: number
  active: boolean
  sprite?: Phaser.GameObjects.Image
}

interface EnemyObj {
  type: number
  def: MonsterDef
  x: number
  y: number
  vx: number
  vy: number
  w: number
  h: number
  hp: number
  maxHp: number
  facing: number
  onGround: boolean
  timer: number
  flash: number
  dead: boolean
  sprite: Phaser.GameObjects.Image
  animTime: number
  hurtCooldown: number
}

interface ShotObj {
  x: number
  y: number
  vx: number
  vy: number
  w: number
  h: number
  dmg: number
  life: number
  enemy: boolean
  kind: string
  pierce: number
  gravity: number
  sprite?: Phaser.GameObjects.Image
}

interface LiftObj {
  kind: number
  x0: number
  y0: number
  min: number
  max: number
  pos: number
  dir: number
  speed: number
  y: number
  w: number
  h: number
  sprite: Phaser.GameObjects.Image
  dx: number
  dy: number
}

interface FloatText {
  text: Phaser.GameObjects.Text
  life: number
}

const MENU_ITEMS = ['NEW GAME', 'PASSWORD', 'OPTIONS', 'HISCORE', 'HELP', 'EXIT']

const IMAGE_ASSETS: [string, string][] = [
  ['front', 'front.png'],
  ['nag', 'nag.png'],
  ['menu_bg', 'menu/menu.png'],
  ['menu_main', 'menu/mainmenu.png'],
  ['menu_item', 'menu/menuitem.png'],
  ['menu_left', 'menu/leftdwarf.png'],
  ['menu_right', 'menu/rightdwarf.png'],
  ['menu_left_sel', 'menu/ldwarfsel.png'],
  ['menu_right_sel', 'menu/rdwarfsel.png'],
  ['menu_select', 'menu/selectdwarf.png'],
  ['menu_cnames', 'menu/cnames.png'],
  ['menu_exit', 'menu/exit.png'],
  ['menu_redefine', 'menu/redefine.png'],
  ['scores_bg', 'scores.png'],
  ['panel', 'panel.png'],
  ['weapanel', 'weapanel.png'],
  ['weapons', 'weapons.png'],
  ['items', 'items.png'],
  ['hint', 'hint.png'],
  ['pause', 'pause.png'],
  ['quit', 'quit.png'],
  ['gameover', 'gameover.png'],
  ['explode', 'explode.png'],
  ['shots', 'shots.png'],
  ['particles', 'particles.png'],
  ['help0', 'help/help0.png'],
  ['help1', 'help/help1.png'],
  ['help2', 'help/help2.png'],
  ['help3', 'help/help3.png'],
  ['blocks1', 'blocks1.png'],
  ['blocks2', 'blocks2.png'],
  ['blocks3', 'blocks3.png'],
  ['blocks4', 'blocks4.png'],
  ['blocks5', 'blocks5.png'],
  ['animate1', 'animate1.png'],
  ['animate2', 'animate2.png'],
  ['animate3', 'animate3.png'],
  ['animate4', 'animate4.png'],
  ['animate5', 'animate5.png'],
  ['gnome1', 'creatures/gnome1.png'],
  ['gnome1fire', 'creatures/gnome1fire.png'],
  ['gnome1die', 'creatures/gnome1die.png'],
  ['gnome2_axe', 'creatures/gnome2_axe.png'],
  ['gnome2_whip', 'creatures/gnome2_whip.png'],
  ['gnome2_ms', 'creatures/gnome2_ms.png'],
  ['gnome2_hm', 'creatures/gnome2_hm.png'],
  ['gnome2water', 'creatures/gnome2water.png'],
  ['gnome2die', 'creatures/gnome2die.png'],
  ['gnomes_death', 'creatures/gnomes_death.png'],
  ['worm', 'creatures/worm.png'],
  ['bat', 'creatures/bat.png'],
  ['red_bat', 'creatures/red_bat.png'],
  ['skel', 'creatures/skel.png'],
  ['minoskel', 'creatures/minoskel.png'],
  ['crawler', 'creatures/crawler.png'],
  ['spider', 'creatures/spider.png'],
  ['boss_spider', 'creatures/boss_spider.png'],
  ['boss_worm', 'creatures/boss_worm.png'],
  ['boss_mino', 'creatures/boss_mino.png'],
  ['fire_elemental', 'creatures/fire_elemental.png'],
  ['lich', 'creatures/lich.png'],
  ['happytitle', 'happyend/enter.png'],
  ['gnomewin1', 'happyend/gnome1.png'],
  ['gnomewin2', 'happyend/gnome2.png'],
  ['gnomewin3', 'happyend/gnome3.png'],
  ['gnomewin4', 'happyend/gnome4.png'],
  ['gnomewin5', 'happyend/gnome5.png'],
  ['gnomewin6', 'happyend/gnome6.png'],
  ['gnomewin7', 'happyend/gnome7.png'],
  ['gnomewin8', 'happyend/gnome8.png'],
  ['gnomewin9', 'happyend/gnome9.png'],
  ['gnomewin10', 'happyend/gnome10.png'],
]

const BFRT_IMAGE_ASSETS: [string, string][] = [
  ['front', 'front.png'],
  ['menu_bg', 'menu/menu.png'],
  ['menu_select1', 'menu/select1.png'],
  ['menu_select2', 'menu/select2.png'],
  ['scores_bg', 'scores.png'],
  ['panel', 'panel.png'],
  ['items', 'items.png'],
  ['head1', 'heads/head1.png'],
  ['head2', 'heads/head2.png'],
  ['ending', 'ending.png'],
  ['help0', 'help/help0.png'],
  ['help1', 'help/help1.png'],
  ['help2', 'help/help2.png'],
  ['help3', 'help/help3.png'],
  ['help4', 'help/help4.png'],
  ['blocks1', 'blocks1.png'],
  ['blocks2', 'blocks2.png'],
  ['blocks3', 'blocks3.png'],
  ['blocks4', 'blocks4.png'],
  ['blocks5', 'blocks5.png'],
  ['animate1', 'animate1.png'],
  ['animate2', 'animate2.png'],
  ['animate3', 'animate3.png'],
  ['animate4', 'animate4.png'],
  ['animate5', 'animate5.png'],
]

export class MainScene extends Phaser.Scene {
  private world!: WorldData
  private mode: Mode = 'title'
  private held = new Set<string>()
  private pressed = new Set<string>()
  private keyHandlers: ((e: KeyboardEvent) => void)[] = []
  private save: SaveData = { hero: 1, unlocked: 1, scores: [], music: 80, sound: 80 }
  private run!: RunState
  private levelCache = new Map<number, LevelData>()
  private transitioning = false
  private level: LevelData | null = null
  private levelMeta: LevelMeta | null = null

  private menuIndex = 0
  private menuObjects: Phaser.GameObjects.GameObject[] = []
  private helpPage = 0
  private selectHero = 1
  private levelSelectPage = 0
  private acc = 0
  private tick = 0
  private currentMusic = ''
  private soundObjects = new Map<string, Phaser.Sound.BaseSound>()

  private worldObjects: Phaser.GameObjects.GameObject[] = []
  private playerSprite!: Phaser.GameObjects.Image
  private px = 0
  private py = 0
  private pvx = 0
  private pvy = 0
  private pw = 28
  private ph = 50
  private facing = 1
  private onGround = false
  private onLadder = false
  private inWater = false
  private invuln = 0
  private attackTimer = 0
  private attackCooldown = 0
  private castTimer = 0
  private animTick = 0
  private hurtFlash = 0
  private deadTimer = 0
  private exitX = 0
  private exitY = 0
  private bossLevel = false
  private doorOpen = false
  private doorAnim = 0
  private doorSprite: Phaser.GameObjects.Image | null = null
  private items: ItemObj[] = []
  private enemies: EnemyObj[] = []
  private shots: ShotObj[] = []
  private lifts: LiftObj[] = []
  private floats: FloatText[] = []
  private hpSprite: Phaser.GameObjects.Image | null = null
  private heartIcon: Phaser.GameObjects.Image | null = null
  private hudObjects: Phaser.GameObjects.GameObject[] = []
  private hudTexts: Record<string, Phaser.GameObjects.Text> = {}
  private orbIcon: Phaser.GameObjects.Image | null = null
  private hudKeyIcons: Phaser.GameObjects.Image[] = []
  private headSprite: Phaser.GameObjects.Image | null = null
  private pauseIndex = 0

  constructor() {
    super('main')
  }

  preload() {
    this.world = this.registry.get('world') as WorldData
    const asset = this.world.asset || 'game/'
    const bfrt = this.world.variant === 'bfrt'
    const images = bfrt ? BFRT_IMAGE_ASSETS : IMAGE_ASSETS
    for (const [key, file] of images) {
      this.load.image(key, asset + 'img/' + file)
    }
    if (bfrt) {
      for (const key of Object.keys(this.world.sheets || {})) {
        this.load.image(key, asset + 'img/creatures/' + key + '.png')
      }
    }
    for (const m of this.world.music) {
      this.load.audio('m_' + m, asset + 'audio/music/' + m + '.ogg')
    }
    const ext = this.world.soundExt || '.wav'
    for (const s of this.world.sounds) {
      this.load.audio('s_' + s, asset + 'audio/sfx/' + s + ext)
    }
    const loading = this.add.text(VIEW_W / 2, VIEW_H / 2, 'Loading...', {
      fontFamily: 'Viking, serif', fontSize: '40px', color: '#ffd84a',
    }).setOrigin(0.5)
    this.load.on('complete', () => loading.destroy())
  }

  create() {
    this.loadSave()
    this.setupFrames()
    this.input.keyboard?.addCapture('SPACE,TAB,UP,DOWN,LEFT,RIGHT,ENTER')
    this.game.canvas.setAttribute('data-screen', 'title')
    window.addEventListener('keydown', this.onWindowKeyDown)
    window.addEventListener('keyup', this.onWindowKeyUp)
    this.events.once('shutdown', () => {
      window.removeEventListener('keydown', this.onWindowKeyDown)
      window.removeEventListener('keyup', this.onWindowKeyUp)
    })
    this.showTitle()
  }

  private setupFrames() {
    this.addGridFrames('items', 32, 32, 20, 5, 'i')
    if (this.world.variant === 'bfrt') {
      for (const [key, s] of Object.entries(this.world.sheets || {})) {
        this.addGridFrames(key, s.fw, s.fh, s.cols, s.rows, 'f')
      }
    } else {
      this.addGridFrames('gnome1', 80, 80, 8, 6, 'f')
      this.addGridFrames('gnome1fire', 80, 80, 8, 6, 'f')
      this.addGridFrames('gnome1die', 80, 74, 8, 1, 'f')
      this.addGridFrames('gnome2die', 80, 120, 8, 1, 'f')
      for (const k of ['gnome2_axe', 'gnome2_whip', 'gnome2_ms', 'gnome2_hm', 'gnome2water']) {
        this.addGridFrames(k, 128, 120, 5, 8, 'f')
      }
      this.addGridFrames('gnomes_death', 80, 74, 8, 2, 'f')
      this.addGridFrames('worm', 64, 50, 10, 1, 'f')
      this.addGridFrames('bat', 64, 54, 10, 2, 'f')
      this.addGridFrames('red_bat', 64, 54, 10, 1, 'f')
      this.addGridFrames('skel', 64, 70, 10, 6, 'f')
      this.addGridFrames('minoskel', 64, 60, 10, 6, 'f')
      this.addGridFrames('crawler', 64, 64, 10, 1, 'f')
      this.addGridFrames('spider', 64, 40, 10, 1, 'f')
    }
    for (const k of ['explode']) this.addGridFrames(k, 64, 64, 10, 1, 'f')
    for (let t = 1; t <= 5; t++) {
      this.addGridFrames('blocks' + t, 64, 64, 10, 9, 't')
      this.addGridFrames('animate' + t, 128, 128, 5, 3, 'd')
    }
    const panel = this.textures.get('panel')
    const rect = (name: string, x: number, y: number, w: number, h: number) => {
      if (!panel.has(name)) panel.add(name, 0, x, y, w, h)
    }
    rect('heart_empty', 0, 0, 64, 64)
    rect('heart_full', 64, 0, 64, 64)
    rect('bubble_water', 128, 0, 64, 64)
    rect('bubble_fire', 416, 20, 64, 64)
    rect('bubble_earth', 480, 0, 64, 64)
    rect('bubble_air', 544, 0, 64, 64)
    rect('w1', 192, 0, 30, 28)
    rect('w2', 192, 28, 30, 28)
    rect('w3', 192, 56, 30, 28)
    rect('f1', 222, 0, 30, 28)
    rect('f2', 222, 28, 30, 28)
    rect('f3', 222, 56, 30, 28)
    rect('a1', 252, 0, 30, 28)
    rect('a2', 252, 28, 30, 28)
    rect('a3', 252, 56, 30, 28)
    rect('e1', 282, 0, 30, 28)
    rect('e2', 282, 28, 30, 28)
    rect('e3', 282, 56, 30, 28)
    rect('head2', 0, 64, 64, 64)
    rect('head1', 64, 64, 64, 64)
    rect('money', 128, 64, 64, 64)
    for (const [key, anm] of Object.entries(this.world.anims)) {
      const tex = this.textures.get(key)
      for (const [name, r] of Object.entries(anm.frames)) {
        const frameName = 'a:' + name
        if (!tex.has(frameName)) tex.add(frameName, 0, r[0], r[1], r[2], r[3])
      }
    }
  }

  private addGridFrames(key: string, fw: number, fh: number, cols: number, rows: number, prefix: string) {
    if (!this.textures.exists(key)) return
    const tex = this.textures.get(key)
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (c * fw + fw > tex.getSourceImage().width || r * fh + fh > tex.getSourceImage().height) continue
        const name = prefix + (r * cols + c)
        if (!tex.has(name)) tex.add(name, 0, c * fw, r * fh, fw, fh)
      }
    }
  }

  private loadSave() {
    try {
      const raw = localStorage.getItem(this.world.saveKey || 'bd1.save')
      if (raw) {
        const s = JSON.parse(raw) as Partial<SaveData>
        this.save = {
          hero: Number(s.hero) || 1,
          unlocked: Math.max(1, Number(s.unlocked) || 1),
          scores: Array.isArray(s.scores) ? s.scores.slice(0, 10) : [],
          music: typeof s.music === 'number' ? s.music : 80,
          sound: typeof s.sound === 'number' ? s.sound : 80,
        }
      }
    } catch {
    }
  }

  private persist() {
    try {
      localStorage.setItem(this.world.saveKey || 'bd1.save', JSON.stringify(this.save))
    } catch {
    }
  }

  private applyVolume() {
    const music = this.sound.get(this.currentMusic) as (Phaser.Sound.BaseSound & { setVolume(v: number): void }) | null
    if (music) music.setVolume(this.save.music / 100)
  }

  private playMusic(key: string) {
    const full = 'm_' + key
    if (this.currentMusic === full) return
    if (this.currentMusic) {
      const old = this.sound.get(this.currentMusic)
      if (old) old.destroy()
    }
    this.currentMusic = ''
    if (!this.textures || !this.cache.audio.exists(full)) return
    try {
      const snd = this.sound.add(full, { loop: true, volume: this.save.music / 100 })
      snd.play()
      this.currentMusic = full
    } catch {
    }
  }

  private stopMusic() {
    if (this.currentMusic) {
      const old = this.sound.get(this.currentMusic)
      if (old) old.destroy()
      this.currentMusic = ''
    }
  }

  private menuTrack() {
    return this.world.variant === 'bfrt' ? 'b_strght' : 'gnom2'
  }

  private bossTrack() {
    return this.world.variant === 'bfrt' ? 'b_highw' : 'boss_theme'
  }

  private endingTrack() {
    return this.world.variant === 'bfrt' ? 'fl4' : 'happy_end'
  }

  private themeTrack(theme: number) {
    const map = this.world.variant === 'bfrt' ? BFRT_THEME_TRACKS : THEME_TRACKS
    return map[theme] || this.menuTrack()
  }

  private sfx(name: string, vol = 1) {
    const mapped = this.world.soundAliases?.[name] || name
    const key = 's_' + mapped
    if (!this.cache.audio.exists(key) || this.save.sound <= 0) return
    try {
      const snd = this.sound.add(key, { volume: (this.save.sound / 100) * vol })
      snd.play()
      snd.once('complete', () => snd.destroy())
    } catch {
    }
  }

  private onWindowKeyDown = (e: KeyboardEvent) => {
    if (['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter'].includes(e.code)) e.preventDefault()
    if (e.repeat) return
    this.held.add(e.code)
    this.pressed.add(e.code)
    this.handleKeyDown(e)
  }

  private onWindowKeyUp = (e: KeyboardEvent) => {
    this.held.delete(e.code)
  }

  private justPressed(...codes: string[]) {
    return codes.some((c) => this.pressed.has(c))
  }

  private isHeld(...codes: string[]) {
    return codes.some((c) => this.held.has(c))
  }

  private handleKeyDown(e: KeyboardEvent) {
    const code = e.code
    if (this.mode === 'title') {
      this.showMenu()
      return
    }
    if (this.mode === 'select') {
      const leftHero = this.world.variant === 'bfrt' ? 2 : 1
      const rightHero = this.world.variant === 'bfrt' ? 1 : 2
      if (code === 'ArrowLeft' || code === 'KeyA') { this.selectHero = leftHero; this.refreshSelect() }
      else if (code === 'ArrowRight' || code === 'KeyD') { this.selectHero = rightHero; this.refreshSelect() }
      else if (code === 'Enter' || code === 'Space' || code === 'ControlLeft') {
        this.save.hero = this.selectHero
        this.persist()
        this.startNewRun(this.selectHero, 1)
      } else if (code === 'Escape') this.showMenu()
      return
    }
    if (this.mode === 'menu') {
      if (code === 'ArrowUp' || code === 'KeyW') this.moveMenu(-1)
      else if (code === 'ArrowDown' || code === 'KeyS') this.moveMenu(1)
      else if (code === 'Enter' || code === 'Space' || code === 'ControlLeft') this.activateMenuItem()
      return
    }
    if (this.mode === 'help') {
      const pages = this.world.help.length || 4
      if (code === 'ArrowRight' || code === 'Space' || code === 'Enter' || code === 'PageDown') { this.helpPage = (this.helpPage + 1) % pages; this.showHelp(this.helpPage) }
      else if (code === 'ArrowLeft' || code === 'PageUp') { this.helpPage = (this.helpPage + pages - 1) % pages; this.showHelp(this.helpPage) }
      else if (code === 'Escape') this.showMenu()
      return
    }
    if (this.mode === 'options') {
      if (code === 'ArrowUp' || code === 'KeyW') { this.optionsIndex = (this.optionsIndex + 2) % 3; this.showOptions() }
      else if (code === 'ArrowDown' || code === 'KeyS') { this.optionsIndex = (this.optionsIndex + 1) % 3; this.showOptions() }
      else if (code === 'ArrowLeft' || code === 'KeyA') this.adjustOption(-10)
      else if (code === 'ArrowRight' || code === 'KeyD') this.adjustOption(10)
      else if (code === 'Escape' || code === 'Enter') this.showMenu()
      return
    }
    if (this.mode === 'scores') {
      if (code === 'Escape' || code === 'Enter' || code === 'Space') this.showMenu()
      return
    }
    if (this.mode === 'levels') {
      if (code === 'Escape') this.showMenu()
      else if (code === 'ArrowLeft' || code === 'KeyA' || code === 'PageUp') this.changeLevelPage(-1)
      else if (code === 'ArrowRight' || code === 'KeyD' || code === 'PageDown') this.changeLevelPage(1)
      return
    }
    if (this.mode === 'playing') {
      if (code === 'Escape' || code === 'KeyP') { this.pauseGame(); return }
    } else if (this.mode === 'paused') {
      if (code === 'Escape' || code === 'KeyP') { this.resumeGame(); return }
      if (code === 'ArrowUp' || code === 'KeyW') { this.pauseIndex = (this.pauseIndex + 2) % 3; this.refreshPause() }
      else if (code === 'ArrowDown' || code === 'KeyS') { this.pauseIndex = (this.pauseIndex + 1) % 3; this.refreshPause() }
      else if (code === 'Enter' || code === 'Space' || code === 'ControlLeft') {
        if (this.pauseIndex === 0) this.resumeGame()
        else if (this.pauseIndex === 1) this.showOptions()
        else { this.stopMusic(); this.showMenu() }
      }
      return
    } else if (this.mode === 'complete') {
      if (code === 'Enter' || code === 'Space' || code === 'ControlLeft') this.afterComplete()
      return
    } else if (this.mode === 'gameover') {
      if (code === 'Enter' || code === 'Space' || code === 'ControlLeft') this.showMenu()
      return
    } else if (this.mode === 'ending') {
      if (code === 'Enter' || code === 'Space' || code === 'ControlLeft') this.showMenu()
      return
    }
  }

  private handlePointer(x: number, y: number) {
    if (this.mode === 'title') { this.showMenu(); return }
  }

  private clearView() {
    this.cameras.main.setScroll(0, 0)
    this.menuObjects.forEach((o) => o.destroy())
    this.menuObjects = []
    this.hudObjects.forEach((o) => o.destroy())
    this.hudObjects = []
    this.worldObjects.forEach((o) => o.destroy())
    this.worldObjects = []
    this.hudTexts = {}
    this.hpSprite = null
    this.heartIcon = null
    this.orbIcon = null
    this.headSprite = null
    this.hudKeyIcons = []
    this.children.removeAll(true)
  }

  private setMode(mode: Mode) {
    this.mode = mode
    this.game.canvas.setAttribute('data-screen', mode)
  }

  private bgImage(key: string, scale = this.world.variant === 'bfrt' ? 1 : 1.25) {
    return this.add.image(0, 0, key).setOrigin(0).setScale(scale).setDepth(0)
  }

  private goldText(x: number, y: number, text: string, size = 34, color = '#ffe14a') {
    return this.add.text(x, y, text, {
      fontFamily: 'Viking, Georgia, serif',
      fontSize: size + 'px',
      color,
      stroke: '#4a2400',
      strokeThickness: 5,
      align: 'center',
    }).setOrigin(0.5).setDepth(10).setScrollFactor(0)
  }

  private bodyText(x: number, y: number, text: string, size = 20, color = '#ffe14a', align: 'left' | 'center' = 'left') {
    return this.add.text(x, y, text, {
      fontFamily: 'Avgard, Arial, sans-serif',
      fontSize: size + 'px',
      color,
      lineSpacing: 2,
      align,
    }).setDepth(10).setScrollFactor(0)
  }

  private showTitle() {
    this.stopMusic()
    this.clearView()
    this.setMode('title')
    this.bgImage('front')
    const prompt = this.goldText(VIEW_W / 2, 545, 'Press any key', 24, '#ffe14a')
    this.tweens.add({ targets: prompt, alpha: 0.25, duration: 700, yoyo: true, repeat: -1 })
    this.menuObjects.push(prompt)
  }

  private showMenu() {
    this.stopMusic()
    this.clearView()
    this.setMode('menu')
    this.playMusic(this.menuTrack())
    this.bgImage('menu_bg')
    if (this.world.variant === 'bfrt') {
      this.add.rectangle(420, 320, 380, 390, 0x0b0805, 0.62).setDepth(2)
    } else {
      this.add.image(210, 470, 'menu_left').setScale(1.25).setOrigin(0.5, 1).setDepth(5)
      this.add.image(590, 470, 'menu_right').setScale(1.25).setOrigin(0.5, 1).setDepth(5)
    }
    this.menuIndex = 0
    MENU_ITEMS.forEach((label, i) => {
      const t = this.goldText(400, 170 + i * 50, label, 36)
      t.setInteractive({ useHandCursor: true })
      t.on('pointerover', () => { this.menuIndex = i; this.refreshMenu() })
      t.on('pointerdown', () => { this.menuIndex = i; this.activateMenuItem() })
      this.menuObjects.push(t)
    })
    this.refreshMenu()
  }

  private menuTexts(): Phaser.GameObjects.Text[] {
    return this.menuObjects.filter((o) => o instanceof Phaser.GameObjects.Text) as Phaser.GameObjects.Text[]
  }

  private refreshMenu() {
    const texts = this.menuTexts()
    texts.forEach((t, i) => {
      if (i < MENU_ITEMS.length) {
        t.setColor(i === this.menuIndex ? '#ffffff' : '#ffe14a')
        t.setScale(i === this.menuIndex ? 1.06 : 1)
      }
    })
  }

  private moveMenu(delta: number) {
    this.menuIndex = (this.menuIndex + delta + MENU_ITEMS.length) % MENU_ITEMS.length
    this.refreshMenu()
  }

  private activateMenuItem() {
    const item = MENU_ITEMS[this.menuIndex]
    if (item === 'NEW GAME') this.showSelect()
    else if (item === 'PASSWORD') this.showLevels()
    else if (item === 'OPTIONS') this.showOptions()
    else if (item === 'HISCORE') this.showScores()
    else if (item === 'HELP') { this.helpPage = 0; this.showHelp(0) }
    else if (item === 'EXIT') this.showTitle()
  }

  private showSelect() {
    this.clearView()
    this.setMode('select')
    this.bgImage('menu_bg')
    this.selectHero = this.save.hero === 2 ? 2 : 1
    if (this.world.variant !== 'bfrt') this.goldText(VIEW_W / 2, 80, 'select hero', 48)
    this.refreshSelect()
  }

  private refreshSelect() {
    this.menuObjects.forEach((o) => o.destroy())
    this.menuObjects = []
    if (this.world.variant === 'bfrt') {
      const book = this.add.image(VIEW_W / 2, VIEW_H / 2, this.selectHero === 1 ? 'menu_select2' : 'menu_select1')
        .setScale(2).setDepth(3)
      const title = this.goldText(VIEW_W / 2, 50, 'SELECT YOUR HERO', 40)
      const leftZone = this.add.zone(0, 120, 400, 420).setOrigin(0).setInteractive({ useHandCursor: true })
      leftZone.on('pointerdown', () => { this.selectHero = 2; this.refreshSelect() })
      const rightZone = this.add.zone(400, 120, 400, 420).setOrigin(0).setInteractive({ useHandCursor: true })
      rightZone.on('pointerdown', () => { this.selectHero = 1; this.refreshSelect() })
      const names = this.goldText(VIEW_W / 2, 520, this.selectHero === 1 ? 'Magician' : 'Warrior', 30, '#fff3b0').setDepth(10)
      const hint = this.bodyText(VIEW_W / 2, 570, 'Left / Right: choose          Space / Enter: start          Esc: back', 18, '#ffffff', 'center').setOrigin(0.5)
      this.menuObjects.push(title, book, leftZone, rightZone, names, hint)
      return
    }
    const left = this.add.image(230, 480, 'menu_left').setScale(1.45).setOrigin(0.5, 1).setDepth(5)
    const right = this.add.image(570, 480, 'menu_right').setScale(1.45).setOrigin(0.5, 1).setDepth(5)
    const glow = this.add.image(this.selectHero === 1 ? 230 : 570, 300, this.selectHero === 1 ? 'menu_left_sel' : 'menu_right_sel')
      .setScale(1.35).setOrigin(0.5, 0.5).setDepth(4).setAlpha(0.9)
    this.tweens.add({ targets: glow, alpha: 0.45, duration: 600, yoyo: true, repeat: -1 })
    left.setInteractive({ useHandCursor: true }).on('pointerdown', () => { this.selectHero = 1; this.refreshSelect() })
    right.setInteractive({ useHandCursor: true }).on('pointerdown', () => { this.selectHero = 2; this.refreshSelect() })
    const hint = this.bodyText(VIEW_W / 2, 560, 'Left / Right: choose          Space / Enter: start          Esc: back', 18, '#ffffff', 'center').setOrigin(0.5)
    this.menuObjects.push(left, right, glow, hint)
  }

  private showHelp(page: number) {
    this.clearView()
    this.setMode('help')
    const bfrt = this.world.variant === 'bfrt'
    this.bgImage('menu_bg')
    if (bfrt) this.add.rectangle(0, 0, VIEW_W, VIEW_H, 0x0b0805, 0.8).setOrigin(0).setDepth(1)
    this.helpPage = page
    this.goldText(VIEW_W / 2, bfrt ? 38 : 50, this.world.variant === 'bfrt' ? 'BACK FOR TREASURES' : 'BRAVE DWARVES', bfrt ? 34 : 38)
    const imKey = 'help' + page
    const img = this.textures.get(imKey).getSourceImage()
    const scale = bfrt ? Math.min(1, 480 / img.width, 170 / img.height) : Math.min(1.25, 520 / img.width, 225 / img.height)
    const pic = this.add.image(VIEW_W / 2, bfrt ? 145 : 195, imKey).setScale(scale).setOrigin(0.5).setDepth(5)
    const text = this.world.help[page] || ''
    const lines = text.split('\n').map((l) => l.trim()).filter((l) => l.length > 0)
    const clean = lines.join('\n').replace(/<[^>]+>/g, '')
    const body = this.add.text(VIEW_W / 2, bfrt ? 242 : 340, clean, {
      fontFamily: 'Avgard, Arial, sans-serif',
      fontSize: bfrt ? '16px' : '17px',
      color: '#fff3b0',
      align: 'center',
      wordWrap: { width: bfrt ? 680 : 720 },
      lineSpacing: bfrt ? 2 : 3,
      stroke: '#3b2400',
      strokeThickness: bfrt ? 4 : 3,
    }).setOrigin(0.5, 0).setDepth(10).setScrollFactor(0)
    const pages = this.world.help.length || 4
    const footer = this.bodyText(VIEW_W / 2, bfrt ? 580 : 574, `Page Up / Left: previous     Page ${page + 1}/${pages}     Page Down / Right / Space: next     Esc: menu`, 15, '#ffe14a', 'center').setOrigin(0.5)
    this.menuObjects.push(pic, body, footer)
    const next = this.add.zone(0, 0, VIEW_W, VIEW_H).setOrigin(0).setInteractive()
    next.on('pointerdown', (p: Phaser.Input.Pointer) => {
      if (p.x < VIEW_W / 2) { this.showHelp((page + pages - 1) % pages) } else { this.showHelp((page + 1) % pages) }
    })
    next.setDepth(-1)
  }

  private optionsIndex = 0
  private showOptions() {
    this.clearView()
    this.setMode('options')
    this.bgImage('menu_bg')
    this.goldText(VIEW_W / 2, 80, 'OPTIONS', 44)
    const line = (i: number, label: string, value: string) => {
      const y = 190 + i * 48
      const col = i === this.optionsIndex ? '#ffffff' : '#ffe14a'
      this.goldText(400, y, `${label}  ${value}`, 30, col)
    }
    line(0, 'MUSIC VOLUME', `${this.save.music}`)
    line(1, 'SOUND VOLUME', `${this.save.sound}`)
    line(2, 'BACK TO MENU', '')
    const controls = this.add.text(40, 350, [
      'CONTROLS',
      'Move: Left / Right          Jump: Space          Ladder: Up / Down',
      'Fire / attack: Left Ctrl (or J)          Next / previous weapon or orb: X / Z',
      'Weapon / orb menu: Tab          Pause: Escape',
      'Left / Right: adjust volume          Up / Down: choose          Enter: back',
    ].join('\n'), {
      fontFamily: 'Avgard, Arial, sans-serif', fontSize: '17px', color: '#fff3b0', lineSpacing: 6,
      stroke: '#3b2400', strokeThickness: 3,
    }).setDepth(10)
    this.menuObjects.push(controls)
  }

  private adjustOption(delta: number) {
    if (this.optionsIndex === 0) {
      this.save.music = Phaser.Math.Clamp(this.save.music + delta, 0, 100)
      this.applyVolume()
    } else if (this.optionsIndex === 1) {
      this.save.sound = Phaser.Math.Clamp(this.save.sound + delta, 0, 100)
    } else {
      this.showMenu(); return
    }
    this.persist()
    this.showOptions()
  }

  private showScores() {
    this.clearView()
    this.setMode('scores')
    this.bgImage('menu_bg')
    this.add.image(VIEW_W / 2, 280, 'scores_bg').setScale(2).setDepth(5)
    this.goldText(VIEW_W / 2, 100, 'HIGH SCORES', 40)
    const rows = this.save.scores.length
      ? this.save.scores.slice(0, 10).map((s, i) => `${String(i + 1).padStart(2, ' ')}. ${s.name.padEnd(14, ' ')}  ${String(s.score).padStart(8, ' ')}  L${s.level}`).join('\n')
      : 'No scores yet.\nPlay a game to set one!'
    this.add.text(VIEW_W / 2, 300, rows, {
      fontFamily: 'Avgard, monospace', fontSize: '21px', color: '#4a2400', align: 'center', lineSpacing: 5,
    }).setOrigin(0.5).setDepth(10).setScrollFactor(0)
    this.bodyText(VIEW_W / 2, 565, 'Press Enter or Esc to return', 18, '#ffe14a', 'center').setOrigin(0.5)
  }

  private levelPageCount() {
    const levels = this.world.levels.filter((l) => l.id <= 1000)
    return Math.max(1, Math.ceil(levels.length / 50))
  }

  private changeLevelPage(delta: number) {
    const pages = this.levelPageCount()
    this.levelSelectPage = (this.levelSelectPage + delta + pages) % pages
    this.showLevels()
  }

  private showLevels() {
    this.clearView()
    this.setMode('levels')
    this.bgImage('menu_bg')
    if (this.world.variant === 'bfrt') {
      this.add.rectangle(0, 0, VIEW_W, VIEW_H, 0x0b0805, 0.84).setOrigin(0).setDepth(1)
    } else {
      this.add.rectangle(VIEW_W / 2, VIEW_H / 2, 760, 560, 0x0b0805, 0.55).setDepth(1)
    }
    this.goldText(VIEW_W / 2, 45, 'PASSWORD / LEVEL SELECT', 30)
    const body = this.bodyText(VIEW_W / 2, 82, 'Choose any level to start (progress is saved as you finish levels)', 17, '#fff3b0', 'center').setOrigin(0.5)
    this.menuObjects.push(body)
    const all = this.world.levels.filter((l) => l.id <= 1000)
    const pages = this.levelPageCount()
    this.levelSelectPage = Phaser.Math.Clamp(this.levelSelectPage, 0, pages - 1)
    const levels = all.slice(this.levelSelectPage * 50, this.levelSelectPage * 50 + 50)
    const cols = 10
    levels.forEach((lv, i) => {
      const cx = 90 + (i % cols) * 68
      const cy = 140 + Math.floor(i / cols) * 66
      const unlocked = lv.id <= this.save.unlocked
      const t = this.add.text(cx, cy, String(lv.id), {
        fontFamily: 'Viking, serif', fontSize: '26px', color: unlocked ? '#ffe14a' : '#9b8b58',
        stroke: '#3b2400', strokeThickness: 3,
      }).setOrigin(0.5).setDepth(10).setInteractive({ useHandCursor: true })
      t.on('pointerdown', () => this.startNewRun(this.save.hero, lv.id))
      this.menuObjects.push(t)
    })
    const bonus = this.world.levels.filter((l) => l.id > 1000)
    bonus.forEach((lv, i) => {
      const t = this.add.text(160 + i * 120, 510, 'BONUS ' + (i + 1), {
        fontFamily: 'Viking, serif', fontSize: '21px', color: '#ffe14a', stroke: '#3b2400', strokeThickness: 3,
      }).setOrigin(0.5).setDepth(10).setInteractive({ useHandCursor: true })
      t.on('pointerdown', () => this.startNewRun(this.save.hero, lv.id))
      this.menuObjects.push(t)
    })
    if (pages > 1) {
      for (const dir of [-1, 1]) {
        const x = VIEW_W / 2 + dir * 320
        const t = this.add.text(x, 508, dir < 0 ? '<' : '>', {
          fontFamily: 'Arial, sans-serif', fontSize: '36px', color: '#ffe14a', stroke: '#3b2400', strokeThickness: 3,
        }).setOrigin(0.5).setDepth(10).setInteractive({ useHandCursor: true })
        t.on('pointerdown', () => this.changeLevelPage(dir))
        this.menuObjects.push(t)
      }
      this.bodyText(VIEW_W / 2, 548, `Page ${this.levelSelectPage + 1} / ${pages}    Left / Right: change page`, 17, '#ffe14a', 'center').setOrigin(0.5)
    }
    this.bodyText(VIEW_W / 2, 578, 'Esc: back to menu', 15, '#fff3b0', 'center').setOrigin(0.5)
  }

  private newRun(hero: number): RunState {
    return {
      hero,
      lives: 3,
      hp: 3,
      maxHp: 3,
      score: 0,
      keys: { red: false, white: false, green: false },
      orbs: {
        fire: { unlocked: hero === 1, energy: hero === 1 ? 40 : 0 },
        water: { unlocked: false, energy: 0 },
        air: { unlocked: false, energy: 0 },
        earth: { unlocked: false, energy: 0 },
      },
      currentOrb: 'fire',
      currentWeapon: 1,
      weapons: [true, true, true, true],
      time: 0,
    }
  }

  private startNewRun(hero: number, levelId: number) {
    this.run = this.newRun(hero)
    void this.startLevel(levelId)
  }

  private async loadLevelData(id: number): Promise<LevelData> {
    if (!this.levelCache.has(id)) {
      const asset = this.world.asset || 'game/'
      const data = await fetch(asset + 'levels/' + id + '.json').then((r) => r.json()) as LevelData
      this.levelCache.set(id, data)
    }
    return this.levelCache.get(id)!
  }

  private levelName(id: number, theme: number): string {
    const t = this.world.themes[String(theme)]?.name || 'Cave'
    return id > 1000 ? `Bonus ${id - 1000} - ${t}` : `Level ${id} - ${t}`
  }

  private async startLevel(id: number, keepRun = true) {
    if (this.transitioning) return
    this.transitioning = true
    this.stopMusic()
    this.clearView()
    try {
      const data = await this.loadLevelData(id)
      if (!keepRun || !this.run) this.run = this.newRun(this.save.hero)
      this.level = data
      this.levelMeta = this.world.levels.find((l) => l.id === id) || null
      this.setMode('playing')
      this.setupLevelView(data)
      const hasBoss = data.monsters.some((m) => m[0] >= 8)
      this.playMusic(hasBoss ? this.bossTrack() : this.themeTrack(data.theme))
    } finally {
      this.transitioning = false
    }
  }

  private restartLevel() {
    if (!this.level) return
    const id = this.level.id
    void this.startLevel(id, true)
  }

  private setupLevelView(lv: LevelData) {
    this.run.keys = { red: false, white: false, green: false }
    this.bossLevel = lv.monsters.some((m) => m[0] >= 8)
    const theme = lv.theme
    const tilesKey = 'blocks' + theme
    const animKey = 'animate' + theme
    const rows = (layer: number): number[][] => {
      const out: number[][] = []
      for (let y = 0; y < lv.h; y++) {
        const row: number[] = []
        for (let x = 0; x < lv.w; x++) {
          const v = lv.cells[y * lv.w + x][layer]
          row.push(v > 0 && v < 90 ? v : -1)
        }
        out.push(row)
      }
      return out
    }
    const mapW = lv.w * TILE
    const mapH = lv.h * TILE
    this.cameras.main.setBounds(0, 0, mapW, mapH)
    this.cameras.main.setBackgroundColor('#0b0b10')
    this.cameras.main.roundPixels = true
    for (const layer of [1, 2, 3]) {
      const map = this.make.tilemap({ data: rows(layer), tileWidth: TILE, tileHeight: TILE })
      const ts = map.addTilesetImage(tilesKey, tilesKey, TILE, TILE, 0, 0, 0)
      if (ts) {
        const l = map.createLayer(0, ts, 0, 0)
        if (l) l.setDepth(layer)
      }
    }
    this.exitX = lv.hdr3
    this.exitY = lv.hdr4
    this.doorOpen = false
    this.doorAnim = 0
    this.doorSprite = this.add.image(this.exitX * TILE, this.exitY * TILE, animKey, 'd0')
      .setOrigin(0, 0).setDepth(6)
    this.lifts = []
    for (const [k, lx, ly] of lv.lifts) {
      const kind = k
      let min = lx, max = lx
      if (kind === 1) {
        let x = lx
        while (x > 0 && (this.rawCell(lv, x - 1, ly)?.[5] || 0) & FLAG.LIFT_TRACK) x--
        min = x; x = lx
        while (x < lv.w - 1 && (this.rawCell(lv, x + 1, ly)?.[5] || 0) & FLAG.LIFT_TRACK) x++
        max = x
      } else {
        let y = ly
        while (y > 0 && (this.rawCell(lv, lx, y - 1)?.[5] || 0) & FLAG.GATE) y--
        min = y; y = ly
        while (y < lv.h - 1 && (this.rawCell(lv, lx, y + 1)?.[5] || 0) & FLAG.GATE) y++
        max = y
      }
      if (max <= min) max = Math.min(kind === 1 ? lv.w - 1 : lv.h - 1, min + 2)
      const sprite = this.add.rectangle(lx * TILE + 32, ly * TILE + 8, 96, 16, 0xc9973f, 1)
        .setStrokeStyle(3, 0x5b3410).setDepth(5)
      this.lifts.push({
        kind, x0: lx, y0: ly, min, max, pos: kind === 1 ? lx : ly, dir: 1, speed: 0.9,
        y: ly * TILE + 8, w: 96, h: 16, sprite: sprite as unknown as Phaser.GameObjects.Image, dx: 0, dy: 0,
      })
    }
    this.items = []
    for (const [t, x, y] of lv.items) {
      const itemId = t - 1
      if (itemId < 0 || itemId >= 100) continue
      const sp = this.add.image(x, y, 'items', 'i' + itemId).setOrigin(0, 0).setDepth(4)
      this.items.push({ t, id: itemId, x, y, active: true, sprite: sp })
    }
    this.enemies = []
    const defs = this.world.variant === 'bfrt' ? BFRT_MONSTER_DEFS : MONSTER_DEFS
    for (const [type, , x, y] of lv.monsters) {
      let def = defs[type]
      if (!def) continue
      const sheet = this.world.sheets?.[def.texture]
      if (sheet && !def.frames) def = { ...def, frames: Array.from({ length: sheet.count }, (_, i) => i) }
      const isFlying = !!def.flying
      const feetY = isFlying ? y + 16 : y + 1
      const sp = this.add.image(x + 16, feetY, def.texture, this.enemyFrame(def, 0))
        .setOrigin(0.5, 1).setDepth(8)
      const e: EnemyObj = {
        type, def, x: x + 16, y: feetY, vx: def.speed, vy: 0,
        w: def.w, h: def.h, hp: def.hp, maxHp: def.hp, facing: -1,
        onGround: false, timer: 40 + ((x + y) % 80), flash: 0, dead: false, sprite: sp,
        animTime: 0, hurtCooldown: 0,
      }
      this.enemies.push(e)
    }
    const startX = (lv.start[0] + 0.5) * TILE
    const startY = (lv.start[1] + 1) * TILE
    this.px = startX; this.py = startY; this.pvx = 0; this.pvy = 0
    this.facing = 1; this.onGround = false; this.onLadder = false; this.inWater = false
    this.invuln = 60; this.attackTimer = 0; this.attackCooldown = 0; this.castTimer = 0
    this.animTick = 0; this.hurtFlash = 0; this.deadTimer = 0
    this.playerSprite = this.add.image(this.px, this.py + 8, this.heroTexture(), 'f0')
      .setOrigin(0.5, 1).setDepth(9)
    this.shots = []
    this.floats = []
    this.acc = 0
    this.tick = 0
    this.cameras.main.scrollX = Phaser.Math.Clamp(this.px - VIEW_W / 2, 0, Math.max(0, mapW - VIEW_W))
    this.cameras.main.scrollY = Phaser.Math.Clamp(this.py - VIEW_H / 2 - 30, 0, Math.max(0, mapH - VIEW_H))
    this.createHud()
    this.pressed.clear()
    this.sfx('boulder_start', 0.5)
  }

  private rawCell(lv: LevelData, x: number, y: number): Cell | null {
    if (x < 0 || y < 0 || x >= lv.w || y >= lv.h) return null
    return lv.cells[y * lv.w + x]
  }

  private cellAt(x: number, y: number): Cell | null {
    if (!this.level) return null
    return this.rawCell(this.level, Math.floor(x / TILE), Math.floor(y / TILE))
  }

  private enemyFrame(def: MonsterDef, t: number): string {
    if (def.anim) {
      const anm = this.world.anims[def.anim]
      if (anm) {
        const names = Object.keys(anm.animations)
        const anim = anm.animations[names[0]]
        if (anim && anim.frames.length) {
          const f = anim.frames[Math.floor(t / 8) % anim.frames.length][0]
          if (anm.frames[f]) return 'a:' + f
        }
      }
    }
    const frames = def.frames || [0]
    return 'f' + frames[Math.floor(t / 8) % frames.length]
  }

  private heroTexture(): string {
    if (this.world.variant === 'bfrt') return this.run.hero === 1 ? 'gnome1' : 'gnome2'
    if (this.run.hero === 1) return 'gnome1'
    const weapons = ['gnome2_whip', 'gnome2_axe', 'gnome2_ms', 'gnome2_hm']
    return weapons[this.run.currentWeapon % 4]
  }

  private flipFor(facing: number): boolean {
    return this.world.variant === 'bfrt' ? facing > 0 : facing < 0
  }

  private solidCell(cx: number, cy: number): boolean {
    const lv = this.level!
    if (cx < 0 || cx >= lv.w) return true
    if (cy < 0) return true
    if (cy >= lv.h) return false
    if (cx >= this.exitX && cx <= this.exitX + 1 && cy >= this.exitY && cy <= this.exitY + 1 && !this.doorOpen) return true
    const c = lv.cells[cy * lv.w + cx]
    const f = c[5]
    if (f & (FLAG.LADDER | FLAG.WATER | FLAG.LAVA | FLAG.BRIDGE)) return false
    return c[0] === 1
  }

  private platformCell(cx: number, cy: number): boolean {
    const c = this.cellAt(cx * TILE + 1, cy * TILE + 1)
    return !!c && (c[5] & FLAG.BRIDGE) !== 0
  }

  private ladderCell(cx: number, cy: number): boolean {
    const c = this.cellAt(cx * TILE + 1, cy * TILE + 1)
    return !!c && (c[5] & FLAG.LADDER) !== 0
  }

  private liquidCell(cx: number, cy: number): number {
    const c = this.cellAt(cx * TILE + 1, cy * TILE + 1)
    if (!c) return 0
    if (c[5] & FLAG.LAVA) return 2
    if (c[5] & FLAG.WATER) return 1
    return 0
  }

  private createHud() {
    const mk = (key: string, frame: string, x: number, y: number, scale = 1) => {
      const im = this.add.image(x, y, key, frame).setScrollFactor(0).setDepth(1000).setScale(scale)
      this.hudObjects.push(im)
      return im
    }
    this.orbIcon = mk('panel', this.run.hero === 1 ? this.orbBubbleFrame() : 'bubble_water', 36, 36, 1.0)
    this.hudTexts.energy = this.add.text(74, 12, '', {
      fontFamily: 'Viking, serif', fontSize: '26px', color: '#ffe14a', stroke: '#3b2400', strokeThickness: 4,
    }).setScrollFactor(0).setDepth(1001)
    this.heartIcon = mk('panel', 'heart_full', VIEW_W - 36, 36, 1.0)
    this.hudTexts.health = this.add.text(VIEW_W - 74, 12, '', {
      fontFamily: 'Viking, serif', fontSize: '26px', color: '#ffe14a', stroke: '#3b2400', strokeThickness: 4,
    }).setOrigin(1, 0).setScrollFactor(0).setDepth(1001)
    this.hudKeyIcons = []
    ;['i40', 'i41', 'i42'].forEach((fr, i) => {
      const im = this.add.image(364 + i * 36, 62, 'items', fr).setScrollFactor(0).setDepth(1000).setScale(1.05).setVisible(false)
      this.hudObjects.push(im)
      this.hudKeyIcons.push(im)
    })
    mk('panel', 'money', 36, VIEW_H - 36, 1.0)
    this.hudTexts.score = this.add.text(74, VIEW_H - 60, '', {
      fontFamily: 'Viking, serif', fontSize: '28px', color: '#ffe14a', stroke: '#3b2400', strokeThickness: 4,
    }).setScrollFactor(0).setDepth(1001)
    if (this.world.variant === 'bfrt') {
      this.headSprite = this.add.image(VIEW_W - 36, VIEW_H - 36, this.run.hero === 1 ? 'head1' : 'head2')
        .setScrollFactor(0).setDepth(1000).setScale(0.95)
      this.hudObjects.push(this.headSprite)
    } else {
      const headFrame = this.run.hero === 1 ? 'head1' : 'head2'
      mk('panel', headFrame, VIEW_W - 36, VIEW_H - 36, 1.0)
    }
    this.hudTexts.lives = this.add.text(VIEW_W - 74, VIEW_H - 58, '', {
      fontFamily: 'Viking, serif', fontSize: '24px', color: '#ffe14a', stroke: '#3b2400', strokeThickness: 4,
    }).setOrigin(1, 0).setScrollFactor(0).setDepth(1001)
    this.hudTexts.level = this.add.text(VIEW_W / 2, 16, '', {
      fontFamily: 'Viking, serif', fontSize: '24px', color: '#ffe14a', stroke: '#3b2400', strokeThickness: 4,
    }).setOrigin(0.5, 0).setScrollFactor(0).setDepth(1001)
    for (const k of Object.keys(this.hudTexts)) this.hudObjects.push(this.hudTexts[k])
    this.updateHud()
  }

  private orbBubbleFrame(): string {
    return 'bubble_' + (this.run.currentOrb || 'water')
  }

  private updateHud() {
    if (!this.run) return
    const energy = this.run.orbs[this.run.currentOrb]?.energy || 0
    this.hudTexts.energy?.setText(String(Math.floor(energy)))
    this.hudTexts.health?.setText(String(Math.max(0, this.run.hp)))
    this.hudTexts.lives?.setText('x' + Math.max(0, this.run.lives))
    this.hudTexts.score?.setText(String(this.run.score))
    if (this.level) this.hudTexts.level?.setText(this.levelName(this.level.id, this.level.theme))
    this.heartIcon?.setFrame(this.run.hp > 0 ? 'heart_full' : 'heart_empty')
    const keys = this.run.keys
    this.hudKeyIcons.forEach((im, i) => {
      const have = i === 0 ? keys.red : i === 1 ? keys.white : keys.green
      im.setVisible(have)
    })
    if (this.orbIcon && this.run.hero === 1) this.orbIcon.setFrame(this.orbBubbleFrame())
    if (this.headSprite) {
      this.headSprite.setTexture(this.run.hero === 1 ? 'head1' : 'head2')
    } else {
      const head = this.hudObjects.find((o) => o instanceof Phaser.GameObjects.Image && (o.frame?.name === 'head1' || o.frame?.name === 'head2')) as Phaser.GameObjects.Image | undefined
      if (head) head.setFrame(this.run.hero === 1 ? 'head1' : 'head2')
    }
  }

  private pauseObjects: Phaser.GameObjects.GameObject[] = []
  private pauseLabels: Phaser.GameObjects.GameObject[] = []
  private refreshPause() {
    this.pauseLabels.forEach((o) => o.destroy())
    this.pauseLabels = []
    const labels = ['RESUME', 'OPTIONS', 'EXIT TO MENU']
    labels.forEach((label, i) => {
      const t = this.goldText(400, 300 + i * 50, label, 30, i === this.pauseIndex ? '#ffffff' : '#ffe14a').setDepth(2100)
      this.pauseLabels.push(t)
    })
  }

  private pauseGame() {
    this.mode = 'paused'
    this.pauseIndex = 0
    this.game.canvas.setAttribute('data-screen', 'paused')
    const overlay = this.add.rectangle(0, 0, VIEW_W, VIEW_H, 0x000000, 0.63).setOrigin(0).setScrollFactor(0).setDepth(2000)
    const title = this.goldText(400, 210, 'PAUSED', 54).setDepth(2100)
    this.pauseObjects.push(overlay, title)
    this.refreshPause()
  }

  private resumeGame() {
    this.pauseObjects.forEach((o) => o.destroy())
    this.pauseObjects = []
    this.pauseLabels.forEach((o) => o.destroy())
    this.pauseLabels = []
    this.mode = 'playing'
    this.game.canvas.setAttribute('data-screen', 'playing')
    this.pressed.clear()
  }

  private completeLevel() {
    if (this.mode !== 'playing') return
    this.setMode('complete')
    this.sfx('exitdoor', 1)
    const bonus = 500 + (this.run.keys.red && this.run.keys.white && this.run.keys.green ? 500 : 0)
    this.run.score += bonus
    const maxLevel = this.world.maxLevel || 50
    this.save.unlocked = Math.max(this.save.unlocked, this.level && this.level.id < 1000 ? Math.min(maxLevel, this.level.id + 1) : maxLevel)
    this.recordScore()
    this.persist()
    const overlay = this.add.rectangle(0, 0, VIEW_W, VIEW_H, 0x000000, 0.7).setOrigin(0).setScrollFactor(0).setDepth(2000)
    const info = [
      this.level ? this.levelName(this.level.id, this.level.theme) : '',
      `Score: ${this.run.score}`,
      `Lives: ${this.run.lives}`,
      `Level bonus: ${bonus}`,
      '',
      this.level && this.level.id < 50 ? 'Press fire / Enter to continue' : 'Press fire / Enter to continue',
    ].join('\n')
    this.add.text(VIEW_W / 2, 320, info, {
      fontFamily: 'Avgard, Arial, sans-serif', fontSize: '24px', color: '#fff3b0', align: 'center', lineSpacing: 8,
      stroke: '#3b2400', strokeThickness: 3,
    }).setOrigin(0.5).setScrollFactor(0).setDepth(2100)
    this.menuObjects.push(overlay)
    this.menuObjects.push(this.goldText(VIEW_W / 2, 170, 'LEVEL COMPLETE!', 46).setDepth(2100))
  }

  private recordScore() {
    if (!this.level) return
    const entry = { name: this.run.hero === 1 ? 'Magician' : 'Warrior', score: this.run.score, level: this.level.id }
    const scores = [...this.save.scores, entry].sort((a, b) => b.score - a.score).slice(0, 10)
    this.save.scores = scores
  }

  private afterComplete() {
    if (!this.level) { this.showMenu(); return }
    const id = this.level.id
    const maxLevel = this.world.maxLevel || 50
    if (id >= 1 && id < maxLevel) {
      this.run.hp = this.run.maxHp
      void this.startLevel(id + 1, true)
    } else if (id === maxLevel) {
      this.showEnding()
    } else if (id >= 1001 && id < 1005) {
      void this.startLevel(id + 1, true)
    } else {
      this.showMenu()
    }
  }

  private showEnding() {
    this.stopMusic()
    this.clearView()
    this.setMode('ending')
    this.playMusic(this.endingTrack())
    const bfrt = this.world.variant === 'bfrt'
    this.bgImage(bfrt ? 'ending' : 'front')
    this.add.rectangle(0, 0, VIEW_W, VIEW_H, 0x000000, bfrt ? 0.45 : 0.35).setOrigin(0).setDepth(1)
    this.goldText(VIEW_W / 2, 110, bfrt ? 'TREASURES RECLAIMED!' : 'CONGRATULATIONS, BRAVE HERO!', 36)
    const body = (bfrt ? [
      'You have fought through the caves,',
      'beaten the monsters and recovered the treasures.',
      'The Evil is driven out of the dwarves home!',
      '',
      `Final score: ${this.run.score}`,
      '',
      'Brave Dwarves: Back for Treasures',
      'Copyright 2002-2004 GameOver-Games Ltd.',
    ] : [
      'You have cleared your underground home',
      'and defeated The Lich.',
      '',
      'Now all dwarves can return to their home and resume the work.',
      '',
      `Final score: ${this.run.score}`,
      '',
      'Arts: Katerina Lukashevska, Marat Khafisoff',
      'Levels: Dmitry Visotsky   Music: Valery Belozercev',
      'Programming: Andy N. Goncharoff, Eugene Kladoff',
      '',
      'Copyright 2001 GameOverGames / Alawar Entertainment',
    ]).join('\n')
    this.add.text(VIEW_W / 2, 330, body, {
      fontFamily: 'Avgard, Arial, sans-serif', fontSize: '20px', color: '#fff3b0', align: 'center', lineSpacing: 5,
      stroke: '#3b2400', strokeThickness: 3,
    }).setOrigin(0.5).setDepth(10).setScrollFactor(0)
    this.bodyText(VIEW_W / 2, 565, 'Press fire / Enter to return to the menu', 20, '#ffe14a', 'center').setOrigin(0.5)
  }

  private gameOver() {
    this.setMode('gameover')
    this.recordScore()
    this.persist()
    this.stopMusic()
    const overlay = this.add.rectangle(0, 0, VIEW_W, VIEW_H, 0x000000, 0.75).setOrigin(0).setScrollFactor(0).setDepth(2000)
    this.goldText(VIEW_W / 2, 220, 'GAME OVER', 58)
    this.add.text(VIEW_W / 2, 330, `Score: ${this.run.score}\nPress fire / Enter to return to menu`, {
      fontFamily: 'Avgard, Arial, sans-serif', fontSize: '26px', color: '#fff3b0', align: 'center', lineSpacing: 8,
      stroke: '#3b2400', strokeThickness: 3,
    }).setOrigin(0.5).setScrollFactor(0).setDepth(2100)
    this.menuObjects.push(overlay)
    this.sfx('teleport', 1)
  }

  update(_time: number, delta: number) {
    this.handlePointerHover()
    if (this.mode === 'playing') {
      this.acc += Math.min(delta, 100)
      let steps = 0
      while (this.acc >= STEP_MS && steps < 6) {
        this.step()
        this.acc -= STEP_MS
        steps++
        if (this.mode !== 'playing') break
      }
      this.updateVisuals()
    } else if (this.mode === 'paused' || this.mode === 'complete' || this.mode === 'gameover') {
      this.updateVisuals(false)
    }
    this.pressed.clear()
  }

  private handlePointerHover() {
  }

  private step() {
    if (!this.level) return
    this.tick++
    this.animTick++
    const lv = this.level
    if (this.invuln > 0) this.invuln--
    if (this.attackTimer > 0) this.attackTimer--
    if (this.attackCooldown > 0) this.attackCooldown--
    if (this.castTimer > 0) this.castTimer--
    if (this.hurtFlash > 0) this.hurtFlash--
    this.run.time++

    this.stepPlayer()
    this.stepShots()
    this.stepEnemies()
    this.stepLifts()
    this.stepItems()
    this.stepDoor()
    this.stepFloats()
    this.updateHud()
  }

  private stepPlayer() {
    const lv = this.level!
    const left = this.isHeld('ArrowLeft', 'KeyA')
    const right = this.isHeld('ArrowRight', 'KeyD')
    const up = this.isHeld('ArrowUp', 'KeyW')
    const down = this.isHeld('ArrowDown', 'KeyS')
    const jump = this.justPressed('Space', 'ArrowUp')
    const fire = this.isHeld('ControlLeft', 'KeyJ') || this.justPressed('ControlLeft', 'KeyJ')
    const firePress = this.firePressEdge()

    const midCell = this.liquidCell(Math.floor(this.px / TILE), Math.floor((this.py - this.ph * 0.5) / TILE))
    const feetCell = this.liquidCell(Math.floor(this.px / TILE), Math.floor((this.py - 4) / TILE))
    const wasInWater = this.inWater
    this.inWater = midCell === 1 || feetCell === 1
    if ((midCell === 2 || feetCell === 2) && this.invuln <= 0) {
      this.hurtPlayer(1, this.px < lv.w * TILE / 2 ? -1 : 1)
      this.pvy = -6
    }
    if (this.inWater && !wasInWater) this.sfx('watersplash', 0.6)

    const cx = Math.floor(this.px / TILE)
    const bodyY = this.py - this.ph * 0.5
    const onLadderHere = this.ladderCell(cx, Math.floor((this.py - 8) / TILE)) ||
      this.ladderCell(cx, Math.floor(bodyY / TILE)) ||
      this.ladderCell(Math.floor((this.px - this.pw / 2 + 2) / TILE), Math.floor(bodyY / TILE)) ||
      this.ladderCell(Math.floor((this.px + this.pw / 2 - 2) / TILE), Math.floor(bodyY / TILE))
    if (onLadderHere && (up || down)) this.onLadder = true
    if (!onLadderHere) this.onLadder = false
    if (this.onLadder && jump) {
      this.onLadder = false
      this.pvy = -8.5
      this.onGround = false
    }

    let speed = this.inWater ? 2.0 : 3.3
    if (this.run.hp <= 1) speed *= 0.95
    let move = 0
    if (left) move -= 1
    if (right) move += 1
    if (move !== 0) this.facing = move
    if (this.onLadder) speed *= 0.65
    this.pvx = move * speed
    if (this.attackTimer > 0 && this.onGround) this.pvx *= 0.35

    if (jump && (this.onGround || this.inWater) && !this.onLadder) {
      this.pvy = this.inWater ? -7.8 : -11.4
      this.onGround = false
      this.sfx('walk', 0.15)
    }

    if (this.onLadder) {
      this.pvy = up ? -2.4 : down ? 2.5 : 0
    } else {
      this.pvy += this.inWater ? 0.22 : 0.56
      if (this.pvy > (this.inWater ? 4 : 12)) this.pvy = this.inWater ? 4 : 12
    }

    this.px += this.pvx
    const hw = this.pw / 2
    {
      const top = this.py - this.ph
      const bottom = this.py - 1
      const y0 = Math.floor(top / TILE), y1 = Math.floor(bottom / TILE)
      if (this.pvx > 0) {
        const tx = Math.floor((this.px + hw) / TILE)
        for (let ty = y0; ty <= y1; ty++) if (this.solidCell(tx, ty)) { this.px = tx * TILE - hw; this.pvx = 0; break }
      } else if (this.pvx < 0) {
        const tx = Math.floor((this.px - hw) / TILE)
        for (let ty = y0; ty <= y1; ty++) if (this.solidCell(tx, ty)) { this.px = (tx + 1) * TILE + hw; this.pvx = 0; break }
      }
    }
    this.px = Phaser.Math.Clamp(this.px, this.pw / 2, lv.w * TILE - this.pw / 2)

    const prevBottom = this.py
    this.py += this.pvy
    const three = this.pw / 2 - 3
    if (this.pvy >= 0) {
      this.onGround = false
      const ty = Math.floor(this.py / TILE)
      let landed = false
      for (let tx = Math.floor((this.px - three) / TILE); tx <= Math.floor((this.px + three) / TILE); tx++) {
        const topY = ty * TILE
        if (this.py >= topY && prevBottom <= topY + 2) {
          if (this.solidCell(tx, ty) || (this.platformCell(tx, ty) && !down)) {
            this.py = topY; this.pvy = 0; this.onGround = true; landed = true; break
          }
        }
      }
      if (!landed) this.onGround = false
    } else {
      const ty = Math.floor((this.py - this.ph) / TILE)
      for (let tx = Math.floor((this.px - three) / TILE); tx <= Math.floor((this.px + three) / TILE); tx++) {
        if (this.solidCell(tx, ty)) { this.py = (ty + 1) * TILE + this.ph; this.pvy = 0; break }
      }
    }
    if (this.onLadder && this.pvy < 0) {
      const nextY = this.py - this.ph * 0.5 - 4
      if (!this.ladderCell(Math.floor(this.px / TILE), Math.floor(nextY / TILE))) {
        this.pvy = 0
      }
      const feetRow = Math.floor(prevBottom / TILE)
      const under = this.rawCell(lv, Math.floor(this.px / TILE), feetRow)
      if (under && (under[5] & FLAG.LADDER) && under[0] === 1) {
        const top = feetRow * TILE
        if (this.py < top) { this.py = top; this.pvy = 0 }
      }
    }

    if (this.py > lv.h * TILE + 80) {
      this.py = (lv.start[1] + 1) * TILE
      this.px = (lv.start[0] + 0.5) * TILE
      this.pvy = 0
      if (this.invuln <= 0) { this.hurtPlayer(1, 0) } else { this.hurtPlayer(0, 0) }
    }

    if (firePress) this.doFire()
    if (this.justPressed('KeyX', 'KeyE')) this.cycleOrb(1)
    if (this.justPressed('KeyZ', 'KeyQ')) this.cycleOrb(-1)
    if (this.justPressed('Tab')) this.cycleOrb(1)
  }

  private fireLastState = false
  private firePressEdge(): boolean {
    const down = this.isHeld('ControlLeft', 'KeyJ')
    const edge = down && !this.fireLastState
    this.fireLastState = down
    return edge
  }

  private cycleOrb(dir: number) {
    if (this.run.hero === 1) {
      const order = ['fire', 'water', 'air', 'earth']
      let idx = order.indexOf(this.run.currentOrb)
      for (let n = 0; n < 4; n++) {
        idx = (idx + dir + 4) % 4
        if (this.run.orbs[order[idx]].unlocked) { this.run.currentOrb = order[idx]; break }
      }
    } else {
      let idx = this.run.currentWeapon
      for (let n = 0; n < 4; n++) {
        idx = (idx + dir + 4) % 4
        if (this.run.weapons[idx]) { this.run.currentWeapon = idx; break }
      }
    }
    this.updateHud()
    this.sfx('clock', 0.25)
  }

  private doFire() {
    if (this.run.hero === 1) {
      if (this.castTimer > 0) return
      const orbName = this.run.currentOrb
      const orb = this.run.orbs[orbName]
      if (!orb || !orb.unlocked) return
      const level = orb.energy >= 200 ? 3 : orb.energy >= 100 ? 2 : 1
      const cost = level
      if (orb.energy < cost) { this.addFloat(this.px, this.py - 70, 'no energy', '#ff9d6b'); return }
      orb.energy -= cost
      this.castTimer = 15
      const sx = this.px + this.facing * 22
      const sy = this.py - this.ph * 0.55
      const speed = orbName === 'air' ? 10 : orbName === 'water' ? 7.5 : orbName === 'fire' ? 7 : 5.5
      const dmg = level + (orbName === 'earth' ? 1 : 0)
      const kind = orbName
      this.shots.push({
        x: sx, y: sy, vx: this.facing * speed, vy: orbName === 'earth' ? -1.5 : 0,
        w: 22, h: 22, dmg, life: orbName === 'air' ? 55 : 90, enemy: false, kind, pierce: orbName === 'water' ? 1 : 0,
        gravity: orbName === 'earth' ? 0.22 : 0, sprite: undefined,
      })
      this.sfx(orbName === 'fire' ? 'fireball' : orbName === 'water' ? 'waterarrow' : orbName === 'air' ? 'charge' : 'boulder_start', 0.5)
    } else {
      if (this.attackCooldown > 0) return
      this.attackTimer = 16
      this.attackCooldown = 26
      const weapons = ['whip', 'axe', 'ms', 'hm']
      const w = weapons[this.run.currentWeapon % 4]
      const range = w === 'whip' ? 92 : w === 'axe' ? 70 : w === 'ms' ? 80 : 66
      const dmg = w === 'axe' ? 2 : w === 'ms' ? 2 : w === 'hm' ? 3 : 1
      this.sfx(w === 'whip' ? 'whip' : w === 'hm' ? 'hammer' : 'axe', 0.6)
      const hx = this.px + this.facing * (range / 2 + 16)
      const hy = this.py - this.ph * 0.55
      for (const e of this.enemies) {
        if (e.dead) continue
        if (Math.abs(e.x - hx) < range / 2 + e.w / 2 && Math.abs((e.y - e.h / 2) - hy) < e.h / 2 + 26) {
          this.damageEnemy(e, dmg, this.facing)
        }
      }
    }
  }

  private stepShots() {
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i]
      s.x += s.vx
      s.y += s.vy
      s.vy += s.gravity
      s.life--
      let dead = s.life <= 0
      if (!dead) {
        const cx = Math.floor(s.x / TILE), cy = Math.floor(s.y / TILE)
        if (this.solidCell(cx, cy) && !(this.exitX <= cx && cx <= this.exitX + 1 && this.exitY <= cy && cy <= this.exitY + 1)) dead = true
      }
      if (!dead) {
        if (s.enemy) {
          if (Math.abs(s.x - this.px) < this.pw / 2 + s.w / 2 && s.y > this.py - this.ph && s.y < this.py) {
            this.hurtPlayer(s.dmg, s.vx > 0 ? 1 : -1)
            dead = true
          }
        } else {
          for (const e of this.enemies) {
            if (e.dead) continue
            if (Math.abs(s.x - e.x) < e.w / 2 + s.w / 2 && s.y > e.y - e.h && s.y < e.y) {
              this.damageEnemy(e, s.dmg, Math.sign(s.vx) || 1)
              if (s.pierce > 0) { s.pierce-- } else { dead = true }
              break
            }
          }
        }
      }
      if (dead) {
        this.spawnBurst(s.x, s.y, s.kind, s.enemy)
        s.sprite?.destroy()
        this.shots.splice(i, 1)
      }
    }
  }

  private spawnBurst(x: number, y: number, kind: string, enemy: boolean) {
    const colors = enemy ? [0xff5533, 0xffaa22] : kind === 'fire' ? [0xff6622, 0xffcc33] : kind === 'water' ? [0x44aaff, 0xaaddff] : kind === 'air' ? [0xffff88, 0x99ccff] : [0xbb8844, 0x886633]
    for (let i = 0; i < 5; i++) {
      const c = this.add.circle(x, y, 4, colors[i % colors.length]).setDepth(30)
      const vx = Phaser.Math.Between(-2, 2), vy = Phaser.Math.Between(-2, 2)
      this.tweens.add({ targets: c, x: x + vx * 14, y: y + vy * 14, alpha: 0, duration: 220, onComplete: () => c.destroy() })
    }
  }

  private stepEnemies() {
    const lv = this.level!
    for (const e of this.enemies) {
      if (e.dead) continue
      e.timer++
      e.animTime++
      if (e.flash > 0) e.flash--
      if (e.hurtCooldown > 0) e.hurtCooldown--
      const dx = this.px - e.x, dy = (this.py - this.ph / 2) - (e.y - e.h / 2)
      const dist = Math.hypot(dx, dy)
      if (e.def.flying) {
        if (dist < 420) {
          e.vx = Phaser.Math.Clamp(e.vx + Math.sign(dx) * 0.03, -e.def.speed, e.def.speed)
        }
        e.x += e.vx
        e.y += Math.sin(e.timer / 28) * 0.7
        e.x = Phaser.Math.Clamp(e.x, 20, lv.w * TILE - 20)
        if (e.y < 20) e.y = 20
        if (e.y > lv.h * TILE) e.y = lv.h * TILE
      } else {
        e.vy += 0.5
        if (e.vy > 10) e.vy = 10
        e.vx = Math.sign(e.vx || 1) * e.def.speed
        e.facing = e.vx < 0 ? -1 : 1
        const nx = e.x + e.vx
        const footY = e.y + 2
        const aheadX = nx + Math.sign(e.vx) * e.w / 2
        const solidAhead = this.solidCell(Math.floor(aheadX / TILE), Math.floor((e.y - e.h * 0.5) / TILE))
        const hasFloor = this.solidCell(Math.floor(aheadX / TILE), Math.floor(footY / TILE)) || this.platformCell(Math.floor(aheadX / TILE), Math.floor(footY / TILE))
        if (solidAhead || (!hasFloor && e.onGround)) {
          e.vx = -e.vx
        } else {
          e.x = nx
        }
        const prevY = e.y
        e.y += e.vy
        const ty = Math.floor(e.y / TILE)
        let landed = false
        for (let tx = Math.floor((e.x - e.w / 2 + 3) / TILE); tx <= Math.floor((e.x + e.w / 2 - 3) / TILE); tx++) {
          const top = ty * TILE
          if (this.solidCell(tx, ty) || this.platformCell(tx, ty)) {
            if (e.y >= top && prevY <= top + 4 + Math.max(0, e.vy)) {
              e.y = top; e.vy = 0; e.onGround = true; landed = true; break
            }
          }
        }
        if (!landed) e.onGround = false
        if (e.y > lv.h * TILE + 100) { e.dead = true; e.sprite.destroy(); continue }
        e.x = Phaser.Math.Clamp(e.x, e.w / 2, lv.w * TILE - e.w / 2)
      }
      const wantsShoot = e.type === 4 || e.type === 5 || e.type === 6 || e.type === 11 || e.type === 12 || (e.def.boss && e.type !== 9)
      if (wantsShoot && e.timer > 80 && dist < 480 && e.timer % (e.def.boss ? 70 : 130) === 0) {
        const ang = Math.atan2(dy, dx)
        const spd = e.def.boss ? 4.2 : 3.2
        this.shots.push({
          x: e.x, y: e.y - e.h * 0.55, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd,
          w: 16, h: 16, dmg: e.def.damage, life: 180, enemy: true, kind: 'enemy', pierce: 0, gravity: 0,
        })
        this.sfx('crawler_fire', 0.3)
      }
      if (Math.abs(e.x - this.px) < this.pw / 2 + e.w / 2 - 4 && Math.abs((e.y - e.h / 2) - (this.py - this.ph / 2)) < this.ph / 2 + e.h / 2 - 4) {
        if (this.invuln <= 0) this.hurtPlayer(e.def.damage, e.x < this.px ? 1 : -1)
      }
    }
    this.enemies = this.enemies.filter((e) => !e.dead)
  }

  private damageEnemy(e: EnemyObj, dmg: number, dir: number) {
    if (e.dead) return
    e.hp -= dmg
    e.flash = 8
    e.hurtCooldown = 10
    if (!e.def.boss) e.x += dir * 8
    this.sfx('boulder_blow', 0.35)
    if (e.hp <= 0) {
      e.dead = true
      this.run.score += e.def.score
      this.addFloat(e.x, e.y - e.h, '+' + e.def.score, '#ffe14a')
      this.spawnBurst(e.x, e.y - e.h / 2, 'earth', true)
      e.sprite.destroy()
    }
  }

  private stepLifts() {
    for (const l of this.lifts) {
      l.dx = 0; l.dy = 0
      if (l.kind === 1) {
        const target = l.pos + l.dir * l.speed
        if (target < l.min) { l.dir = 1 } else if (target > l.max) { l.dir = -1 }
        const np = Phaser.Math.Clamp(l.pos + l.dir * l.speed, l.min, l.max)
        l.dx = (np - l.pos) * TILE
        l.pos = np
        l.sprite.x = l.pos * TILE + 32
        l.y = l.y0 * TILE + 8
      } else {
        const target = l.pos + l.dir * l.speed
        if (target < l.min) { l.dir = 1 } else if (target > l.max) { l.dir = -1 }
        const np = Phaser.Math.Clamp(l.pos + l.dir * l.speed, l.min, l.max)
        l.dy = (np - l.pos) * TILE
        l.pos = np
        l.sprite.y = l.pos * TILE + 56
        l.y = l.pos * TILE + 56
      }
    }
    for (const l of this.lifts) {
      const top = l.y - l.h / 2
      const bottom = l.y + l.h / 2
      const cx = l.kind === 1 ? l.sprite.x : l.x0 * TILE + 32
      const halfW = l.w / 2
      if (this.px + this.pw / 2 > cx - halfW && this.px - this.pw / 2 < cx + halfW) {
        if (this.pvy >= 0 && this.py <= top + 12 && this.py >= top - 4) {
          this.py = top; this.pvy = 0; this.onGround = true
          this.px += l.dx
          if (l.kind === 2) this.py += l.dy
        }
      }
    }
  }

  private stepItems() {
    for (const it of this.items) {
      if (!it.active) continue
      if (it.x < this.px + this.pw / 2 && it.x + 32 > this.px - this.pw / 2 &&
          it.y < this.py && it.y + 32 > this.py - this.ph) {
        this.collectItem(it)
      }
    }
  }

  private collectItem(it: ItemObj) {
    it.active = false
    it.sprite?.destroy()
    const id = it.id
    const addEnergy = (color: 'white' | 'purple' | 'red' | 'cyan' | 'green' | 'blue') => {
      if (color === 'white') { this.run.orbs.air.energy += 5; this.run.score += 10 }
      else if (color === 'purple') { this.run.orbs.fire.energy += 3; this.run.orbs.earth.energy += 3; this.run.score += 10 }
      else if (color === 'red') { this.run.orbs.fire.energy += 5; this.run.score += 10 }
      else if (color === 'cyan') { this.run.orbs.air.energy += 3; this.run.orbs.water.energy += 3; this.run.score += 10 }
      else if (color === 'green') { this.run.orbs.earth.energy += 5; this.run.score += 10 }
      else { this.run.orbs.water.energy += 5; this.run.score += 10 }
      this.sfx('diamodpickup', 0.5)
    }
    const gem = ITEM_GEMS[id]
    if (gem) { addEnergy(gem); return }
    const key = KEY_ITEMS[id]
    if (key) {
      this.run.keys[key] = true
      this.run.score += 100
      this.addFloat(this.px, this.py - 70, key.toUpperCase() + ' KEY', '#ffffff')
      this.sfx('keypickup', 0.8)
      this.updateHud()
      return
    }
    const orb = ORB_ITEMS[id]
    if (orb) {
      const was = this.run.orbs[orb].unlocked
      this.run.orbs[orb].unlocked = true
      this.run.orbs[orb].energy += 20
      this.run.score += 500
      this.addFloat(this.px, this.py - 70, orb.toUpperCase() + ' ORB!', '#88e0ff')
      this.sfx('bt_magic', 0.8)
      if (!was) this.run.currentOrb = orb
      this.updateHud()
      return
    }
    if (this.world.variant === 'bfrt') {
      if (id === 51 || id === 46 || id === 47 || id === 48 || id === 52) {
        if (this.run.hp < this.run.maxHp) { this.run.hp++; this.addFloat(this.px, this.py - 70, '+1 HP', '#ff6688') }
        else this.run.score += 100
        this.sfx('heart', 0.5)
      } else if (id === 43 || id === 44 || id === 45) {
        for (const o of Object.values(this.run.orbs)) o.energy += 10
        this.run.orbs[this.run.currentOrb].energy += 15
        this.run.score += 50
        this.sfx('bottle', 0.5)
      } else if (id === 58) {
        this.run.score += 250
        this.run.orbs[this.run.currentOrb].energy += 10
        this.sfx('goldchest', 0.5)
      } else if (id === 59) {
        this.run.orbs[this.run.currentOrb].energy += 20
        this.run.score += 100
        this.sfx('goldencoins', 0.4)
      } else if (id === 49) {
        this.invuln = Math.max(this.invuln, 180)
        this.run.score += 100
      } else if (id >= 11 && id <= 39) {
        this.run.score += 150
        this.sfx('goldencoins', 0.4)
      } else if (id >= 60 && id <= 73) {
        this.run.score += 200
        this.sfx('goldchest', 0.4)
      } else {
        this.run.score += 100
        this.sfx('diamodpickup', 0.3)
      }
      this.updateHud()
      return
    }
    if (id === 50) {
      if (this.run.hp < this.run.maxHp) { this.run.hp++; this.addFloat(this.px, this.py - 70, '+1 HP', '#ff6688') }
      else this.run.score += 100
      this.sfx('goldchest', 0.5)
    } else if (id >= 8 && id <= 10) {
      if (this.run.maxHp < 5) { this.run.maxHp++; this.run.hp++; this.addFloat(this.px, this.py - 70, 'MAX HP +1', '#88ff88') }
      this.run.score += 100
    } else if (id >= 43 && id <= 49) {
      if (id === 46 || id === 47) { if (this.run.hp < this.run.maxHp) this.run.hp++ }
      else {
        this.run.orbs[this.run.currentOrb].energy += 15
        this.run.orbs.fire.energy += 5; this.run.orbs.water.energy += 5; this.run.orbs.air.energy += 5; this.run.orbs.earth.energy += 5
      }
      this.run.score += 50
      this.sfx('goldchest', 0.4)
    } else if (id === 53) {
      for (const o of Object.values(this.run.orbs)) o.energy += 15
      this.run.score += 100
    } else if (id === 19) {
      this.invuln = Math.max(this.invuln, 180)
      this.run.score += 100
    } else if (id === 6 || id === 7 || id === 58 || id === 59 || id === 64 || id === 65 || id === 72 || id === 73 || id === 89) {
      this.run.score += 150
      this.sfx('goldchest', 0.5)
    } else if (id >= 11 && id <= 39) {
      this.run.score += 100
      this.sfx('goldchest', 0.4)
    } else if (id >= 60 && id <= 62) {
      this.run.score += 100
      this.sfx('diamodpickup', 0.4)
    } else {
      this.run.score += 50
      this.sfx('diamodpickup', 0.3)
    }
    this.updateHud()
  }

  private hurtPlayer(dmg: number, dir: number) {
    if (dmg <= 0) return
    if (this.invuln > 0) return
    this.run.hp -= dmg
    this.invuln = 90
    this.hurtFlash = 20
    this.pvx = dir * 4
    this.pvy = -5
    this.sfx('burn', 0.5)
    if (this.run.hp <= 0) {
      this.run.lives--
      if (this.run.lives <= 0) {
        this.run.hp = 0
        this.gameOver()
      } else {
        this.run.hp = this.run.maxHp
        this.invuln = 120
        const lv = this.level!
        this.px = (lv.start[0] + 0.5) * TILE
        this.py = (lv.start[1] + 1) * TILE
        this.pvx = 0; this.pvy = 0; this.onLadder = false
        this.addFloat(this.px, this.py - 70, 'Ouch!', '#ff8866')
      }
    }
    this.updateHud()
  }

  private stepDoor() {
    if (!this.level) return
    const keysDone = this.run.keys.red && this.run.keys.white && this.run.keys.green
    const unlocked = this.bossLevel ? !this.enemies.some((e) => e.def.boss) : keysDone
    if (unlocked && !this.doorOpen) {
      this.doorAnim++
      if (this.doorAnim === 1) this.sfx('exitdoor', 0.8)
      const frame = Math.min(8, 1 + Math.floor(this.doorAnim / 4))
      this.doorSprite?.setFrame('d' + frame)
      if (this.doorAnim >= 32) { this.doorOpen = true; this.doorSprite?.setFrame('d8') }
    }
    if (this.doorOpen) {
      const dx = this.exitX * TILE, dy = this.exitY * TILE
      if (this.px > dx + 16 && this.px < dx + TILE * 2 - 16 && this.py > dy + 24 && this.py < dy + TILE * 2 + 12) {
        this.completeLevel()
      }
    }
  }

  private addFloat(x: number, y: number, text: string, color: string) {
    const t = this.add.text(x, y, text, {
      fontFamily: 'Avgard, Arial, sans-serif', fontSize: '18px', color, stroke: '#000000', strokeThickness: 4,
    }).setOrigin(0.5).setDepth(50)
    this.floats.push({ text: t, life: 50 })
  }

  private stepFloats() {
    for (let i = this.floats.length - 1; i >= 0; i--) {
      const f = this.floats[i]
      f.life--
      f.text.y -= 0.7
      f.text.setAlpha(Math.min(1, f.life / 25))
      if (f.life <= 0) { f.text.destroy(); this.floats.splice(i, 1) }
    }
  }

  private updateVisuals(full = true) {
    if (!this.level || !this.playerSprite) return
    if (full) {
      const cam = this.cameras.main
      const mapW = this.level.w * TILE, mapH = this.level.h * TILE
      const targetX = Phaser.Math.Clamp(this.px - VIEW_W / 2, 0, Math.max(0, mapW - VIEW_W))
      const targetY = Phaser.Math.Clamp(this.py - VIEW_H / 2 - 30, 0, Math.max(0, mapH - VIEW_H))
      cam.scrollX += (targetX - cam.scrollX) * 0.18
      cam.scrollY += (targetY - cam.scrollY) * 0.18
      const moving = Math.abs(this.pvx) > 0.3 && this.onGround
      let frame = 0
      if (this.world.variant === 'bfrt' && this.world.heroes) {
        const hero = this.world.heroes[String(this.run.hero)]
        const anims = hero.anims
        let list = anims.idle || [0]
        if (this.onLadder) list = anims.climb || list
        else if (!this.onGround) list = anims.jump || list
        else if (this.castTimer > 0 || this.attackTimer > 0) list = anims.fire || list
        else if (moving) list = anims.walk || list
        frame = list[Math.floor(this.animTick / 5) % list.length] ?? 0
        this.playerSprite.setTexture(hero.texture)
        this.playerSprite.setFrame('f' + frame)
      } else if (this.run.hero === 1) {
        if (this.onLadder) frame = 16 + (Math.floor(this.animTick / 8) % 4)
        else if (!this.onGround) frame = 44
        else if (this.castTimer > 0) frame = 28 + (Math.floor((15 - this.castTimer) / 4) % 4)
        else if (moving) frame = 1 + (Math.floor(this.animTick / 5) % 8)
        else frame = 0
        this.playerSprite.setTexture('gnome1')
        this.playerSprite.setFrame('f' + frame)
      } else {
        const tex = this.heroTexture()
        if (this.onLadder) frame = 10 + (Math.floor(this.animTick / 8) % 3)
        else if (!this.onGround) frame = 20
        else if (this.attackTimer > 0) frame = 16 + (Math.floor((16 - this.attackTimer) / 4) % 4)
        else if (moving) frame = 1 + (Math.floor(this.animTick / 5) % 9)
        else frame = 0
        this.playerSprite.setTexture(tex)
        this.playerSprite.setFrame('f' + frame)
      }
      this.playerSprite.setPosition(this.px, this.py + 8)
      this.playerSprite.setFlipX(this.flipFor(this.facing))
      this.playerSprite.setAlpha(this.invuln > 0 && this.invuln % 12 < 6 ? 0.45 : 1)
      this.playerSprite.setTint(this.hurtFlash > 0 ? 0xff7777 : 0xffffff)
      for (const e of this.enemies) {
        if (e.dead) continue
        const tex = e.def.texture
        let fr = this.enemyFrame(e.def, e.animTime)
        e.sprite.setTexture(tex)
        if (e.def.anim) {
          const anm = this.world.anims[e.def.anim]
          if (anm) {
            const names = Object.keys(anm.animations)
            const anim = anm.animations[names[0]]
            if (anim && anim.frames.length) {
              const name = anim.frames[Math.floor(e.animTime / 8) % anim.frames.length][0]
              if (anm.frames[name]) fr = 'a:' + name
            }
          }
        }
        try { e.sprite.setFrame(fr) } catch { /* ignore */ }
        e.sprite.setPosition(e.x, e.y)
        e.sprite.setFlipX(this.world.variant === 'bfrt' ? e.facing > 0 : (e.facing < 0 && !e.def.anim))
        e.sprite.setTint(e.flash > 0 ? 0xffaaaa : 0xffffff)
      }
      for (const s of this.shots) {
        if (!s.sprite) {
          if (s.enemy) {
            const col = 0xff5533
            const obj = this.add.circle(s.x, s.y, 8, col).setDepth(20)
            s.sprite = obj as unknown as Phaser.GameObjects.Image
          } else {
            const orbFrame: Record<string, number> = { water: 54, fire: 55, air: 56, earth: 57 }
            s.sprite = this.add.image(s.x, s.y, 'items', 'i' + (orbFrame[s.kind] ?? 55)).setDepth(20).setScale(0.95)
          }
        }
        s.sprite.setPosition(s.x, s.y)
      }
      for (const l of this.lifts) {
        const cx = l.kind === 1 ? l.sprite.x : l.x0 * TILE + 32
        if (l.kind === 2) l.sprite.setPosition(cx, l.y)
      }
    }
  }
}
