import { bindControls } from './controls'
import { mountPhone } from './phone'
import { CLASSIC_PAUSE, FULL_PAUSE, type HeldAction, type PauseAction } from './actions'
import { touchEnabled, clearTouch, bindTouch, held as touchHeld, touchMode, finishInputTick } from './touch'
import { highlightKeys, loading } from './screen'
import { GameStats } from './analytics'
import { PlayerStats } from './playerStats'
import { Cheat, CheatInput } from './cheats'
import { ResourcePlan } from './plan'
import { Resources } from './resources'
import Phaser from 'phaser'
import { Hero } from './movement'
import { Combat, playerVisible } from './combat'
import { Music, type Track } from './music'
import { AmbientSounds } from './ambient'
import { Machine } from './machine'
import { Inventory, Shop } from './shop'
import { hitBlockResult, reveal } from './blocks'
import {
  advanceItemAnimator,
  countCollectibleItems,
  countHiddenGems,
  countsTowardCollected,
  createItemAnimator,
  inPickupBox,
  itemAnimatorEvent,
  itemAnimatorFrame,
  itemBob,
  itemDefinition,
  itemSparklePoint,
  revealHiddenItems,
  updateRoomItems,
  type ItemAnimatorState,
} from './items'
import { creatureDisplayOrigin, Episode, Item, Lift, World, isTerrificSample, paint } from './world'
import { playSound, type SampleAudio } from './sound'
import { Lighting, playerLightColor } from './lighting'
import { RoomMessage, messageActive, resetMessages, touchedMessage, triangleWave } from './messages'
import { episodeTitle } from './titles'
import { CursorAnimator, TICK_MS } from './cursor'
import { ClipFrame, TimelinePlayer } from './timeline'
import { positionalPan } from './pans'
import { ACTIONS, Action, DEFAULT_KEYS, DetailLevel, KEY_NAMES, Settings, canBind } from './settings'
import { activeProfile, addProfile, deleteProfile, profileNames, setActiveProfile } from './profiles'
import { deluxeText } from './deluxe40'
import { HighScores, MAX_SCORE_NAME } from './scores'
import { startGlobalScoreRun, submitGlobalScore } from './globalScores'
import { GamepadInput, PadAction } from './gamepad'
import { EpisodeMap, WorldCell, type MapRoom } from './maps'
import { UI, UI_FONTS, HELP_TEXTS, CREDITS_TEXT, previewUrl, image, onImageLoad, preloadBase } from './ui'
import { UI_FONT, centered, drawText, drawSheetFrame, measureText, formatText, stripColorTags } from './draw'
import {
  BeltSlotData,
  CarryData,
  Progress,
  SAVE_SLOTS,
  SaveData,
  clearCarry,
  episodeUnlocked,
  itemId,
  readCarry,
  readSave,
  slotLabel,
  takeCarry,
  writeCarry,
  writeSave,
} from './saves'

const params = new URLSearchParams(location.search)
const requestedEpisode = params.get('episode')
const parsedEpisode =
  requestedEpisode && /^\d+$/.test(requestedEpisode) ? Number(requestedEpisode) : NaN
const episodeValid = Number.isInteger(parsedEpisode) && parsedEpisode >= 1 && parsedEpisode <= 26
const index = episodeValid ? parsedEpisode - 1 : 0
const character = params.get('hero') === '2' ? 'Dwarf2' : 'Dwarf1'
const heroNumber: 1 | 2 = character === 'Dwarf2' ? 2 : 1
const PENDING_LOAD = 'bd2.pending-load'
// Hold navigation keys for ten 16 ms ticks before repeating, regardless of display refresh rate.
const SCREEN_REPEAT_INTERVAL = 160
const INPUT_GATE_TICKS = 10
const EPISODE_CONFIRM_TICKS = 6
const PAD_FIRE = 'PadFire'
type InputSource = 'keyboard' | 'gamepad' | 'touch' | 'pointer'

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
  if (touchEnabled) next.set('touch', '1')
  return '?' + next.toString()
}

type Screen =
  | 'none'
  | 'title'
  | 'menu'
  | 'episodes'
  | 'scores'
  | 'options'
  | 'profiles'
  | 'help'
  | 'credits'
  | 'completed'
  | 'ending'
  | 'exit'
  | 'map'
  | 'gameover'

interface CompletionStats {
  episodePath: string
  episodeTitle: string
  seconds: number
  itemsCollected: number
  itemsTotal: number
  secretsCollected: number
  secretsTotal: number
  score: number
  moneyBet: number
  moneyWon: number
}

interface Rocket {
  fuse: number
  x: number
  y: number
  vx: number
  vy: number
  type: number
  burn: number
}

interface Spark {
  type: number
  frame: number
  x: number
  y: number
  vx: number
  vy: number
  counter: number
}

const TRADER_ANIMATIONS = ['ask1left', 'ask2left', 'ask3left']

const MENU_CURSOR_IDLE = 31
const HERO_CURSOR_IDLE = 21
const OPTIONS_CURSOR_IDLE = 31
const EXIT_CURSOR_IDLE = 121
const ARROW_RIGHT_FRAMES = 18
const ARROW_UP_FRAMES = 16

const OPTION_ROWS: [string, string][] = [
  ['Option_Music', '#ffffff'],
  ['Option_Sound', '#ffffff'],
  ['Option_Detail', '#00ff00'],
  ['Option_Child', '#00afff'],
  ['Control_Pad', '#ff80ff'],
  ['Control_Left', '#ffdf00'],
  ['Control_Right', '#ffdf00'],
  ['Control_Up', '#ffdf00'],
  ['Control_Down', '#ffdf00'],
  ['Control_Jump', '#ffdf00'],
  ['Control_Fire', '#ffdf00'],
  ['Control_Next', '#ffdf00'],
  ['Control_Map', '#ffdf00'],
  ['Control_Prev', '#ffdf00'],
  ['Control_Mouse', '#ff80ff'],
  ['Option_MonsterHP', '#00ff00'],
  ['Control_back', '#ff0000'],
]
const KEY_ROWS: Action[] = ['left', 'right', 'up', 'down', 'jump', 'fire', 'next', 'map', 'prev']
const OPTION_STEP = 27
const DETAIL_NAMES = ['Detail_Low', 'Detail_Medium', 'Detail_High']
const TOUCH_CODES: Record<Action, string> = {
  left: 'ArrowLeft',
  right: 'ArrowRight',
  up: 'ArrowUp',
  down: 'ArrowDown',
  jump: 'Space',
  fire: 'ControlLeft',
  next: 'KeyX',
  prev: 'WeaponPrev',
  map: 'MapToggle',
}
const NUMPAD_CODES: Partial<Record<Action, string>> = {
  left: 'Numpad4',
  right: 'Numpad6',
  up: 'Numpad8',
  down: 'Numpad2',
}
const randomInt = () => Math.floor(Math.random() * 32768)
const padCode = (action: PadAction): string => {
  if (action === 'confirm' || action === 'jump') return 'Enter'
  if (action === 'back') return 'Escape'
  if (action === 'fire') return PAD_FIRE
  if (action === 'map') return 'MapToggle'
  if (action === 'next') return 'KeyX'
  return 'Arrow' + action[0].toUpperCase() + action.slice(1)
}
const hex = (value: number) => '#' + value.toString(16).padStart(6, '0')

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

const PACK_FONTS = [['Zepplin', 'zepplin.ttf']] as const

async function loadFonts(world: World) {
  await Promise.all([
    ...UI_FONTS.map(async ({ family, url, weight }) => {
      try {
        const face = new FontFace(family, `url(${url})`, { weight })
        await face.load()
        document.fonts.add(face)
      } catch {}
    }),
    ...PACK_FONTS.map(async ([family, file]) => {
      try {
        const version = world.assets?.[file]?.[0]
        if (!version) return // Keep the original face optional in older packs.
        const url = 'game/' + file + '?v=' + version
        const face = new FontFace(family, `url(${url})`)
        await face.load()
        document.fonts.add(face)
      } catch {}
    }),
  ])
}

class Game extends Phaser.Scene {
  private world!: World
  private frameCounter = 0
  private gameNow = 0
  private hero!: Hero
  private combat!: Combat
  private player!: Phaser.GameObjects.Sprite
  private controls!: ReturnType<typeof bindControls>
  private phone?: ReturnType<typeof mountPhone>
  private episode!: Episode
  private objects!: Phaser.GameObjects.Container
  private units!: Phaser.GameObjects.Container
  private effectsLayer!: Phaser.GameObjects.Container
  private projectilesLayer!: Phaser.GameObjects.Container
  private popupsLayer!: Phaser.GameObjects.Container
  private pickups = new Map<Item, Phaser.GameObjects.Sprite>()
  private arrows = new Map<Item, Phaser.GameObjects.Sprite>()
  private itemSprites = new Map<Item, Phaser.GameObjects.Sprite>()
  private itemStates = new Map<Item, import('./items').ItemState>()
  private itemAnimators = new Map<string, ItemAnimatorState>()
  private animationsPaused = false
  private picked = new Set<Item>()
  private visited = new Set<number>()
  private hud!: Phaser.GameObjects.Container
  private hudPanel!: Phaser.GameObjects.Image
  private hudHeart!: Phaser.GameObjects.Image
  private hudStale = false
  private displayedHp = 0
  private surface!: Phaser.Textures.CanvasTexture
  private lighting!: Lighting
  private lifts: Lift[] = []
  private atTitle = !episodeValid
  private dialog!: Phaser.GameObjects.Container
  private dialogError?: string
  private dialogMode: 'save' | 'load' | null = null
  private dialogSlot = 0
  private dialogTicks = 0
  private dialogIdleTicks = 0
  private dialogElapsed = 0
  private dialogArrow?: Phaser.GameObjects.Image
  private progress!: Progress
  private inv!: Inventory
  private music!: Music
  private shopReturn?: { tracks: Track[]; key: string }
  private machinePreviousTrack = ''
  private machinePreviousPlaylist?: { tracks: Track[]; key: string }
  private ambient!: AmbientSounds
  private ambientTime = 0
  private shop?: Shop
  private machine?: Machine
  private assets!: Resources
  private started = false
  private victory = 0
  private completed = false
  private itemsTotal = 0
  private secretsTotal = 0
  private found = 0
  private elapsed = 0
  private musicElapsed = 0
  private screenElapsed = 0
  private uiTicks = 0
  private portalTime = 0
  private openMessage: string | null = null
  private scrollSprites: { message: RoomMessage; sprite: Phaser.GameObjects.Image }[] = []
  private over = false
  private stats!: GameStats
  private lifetime = new PlayerStats()
  private profile = activeProfile()
  private settings = new Settings(this.profile)
  private scores = new HighScores()
  private cheatInput = new CheatInput()
  private cheated = false
  private gamepad = new GamepadInput()
  private padInOverlay = false
  private episodeMap!: EpisodeMap
  private screen: Screen = 'none'
  private screenTicks = 0
  private episodeConfirmTick = 0
  private titleWaitingForFireRelease = false
  private cursorIdleTicks = 0
  private drawnCursorFrame = 0
  private overlayDirty = false
  private menuCursor = new CursorAnimator(ARROW_RIGHT_FRAMES)
  private episodeUpCursor = new CursorAnimator(ARROW_UP_FRAMES, 3000)
  private episodeRightCursor = new CursorAnimator(ARROW_RIGHT_FRAMES)
  private optionsLeftCursor = new CursorAnimator(ARROW_RIGHT_FRAMES)
  private optionsRightCursor = new CursorAnimator(ARROW_RIGHT_FRAMES)
  private exitCursor = new CursorAnimator(ARROW_RIGHT_FRAMES)
  private dialogCursor = new CursorAnimator(ARROW_RIGHT_FRAMES)
  private menuSelection = 0
  private menuLoadMode = false
  private menuError = ''
  private episodeHeroStep = false
  private episodeHero = 0
  private episodeSelection = 0
  private helpPage = 0
  private optionsSelection = 0
  private optionsWaiting = -1
  private optionsOldKey = ''
  private optionsBack: Screen = 'menu'
  private profileSelection = 0
  private profileMode: 'select' | 'add' | 'delete' = 'select'
  private profileName = ''
  private profileError = ''
  private pointerFire = false
  private detailOnEnter: DetailLevel = 2
  private scoreState: 'showing' | 'entering' = 'showing'
  private scoreHighlight = -1
  private scoreTyped = ''
  private scoreRunStart = 0
  private scoreRunToken: Promise<string | null> = Promise.resolve(null)
  private completionStats: CompletionStats | null = null
  private exitSelection: PauseAction = 'resume'
  private rockets: Rocket[] = []
  private sparks: Spark[] = []
  private endingTicks = 0
  private endingClock = 0
  private endingIdleIndex = 0
  private endingNextIdle = 0
  private endingTrader = new TimelinePlayer()
  private endingHero = new TimelinePlayer()
  private completedClock = 0
  private completedIdleIndex = 0
  private completedNextIdle = 0
  private completedTrader = new TimelinePlayer()
  private helpClock = 0
  private helpIdleIndex = 0
  private helpNextIdle = 0
  private helpNextAmbient = 0
  private helpAmbientCount = 0
  private helpTrader = new TimelinePlayer()
  private helpTeleport = new TimelinePlayer()
  private helpKeyPlayer = new TimelinePlayer()
  private helpHeroes: { player: TimelinePlayer; step: number; nextChange: number }[] = [
    { player: new TimelinePlayer(), step: 0, nextChange: 0 },
    { player: new TimelinePlayer(), step: 0, nextChange: 0 },
  ]
  private uiTexture!: Phaser.Textures.CanvasTexture
  private uiImage!: Phaser.GameObjects.Image
  private gameOverTexture!: Phaser.Textures.CanvasTexture
  private gameOverImage!: Phaser.GameObjects.Image
  private menuTracks: Track[] = [
    ['mines2', 120],
    ['mines2', 120],
    ['shop', 180],
  ]
  private repeatCode?: string
  private repeatSource: InputSource = 'keyboard'
  private repeatElapsed = 0

  init() {
    this.controls = bindControls(touchHeld, highlightKeys, {
      isBound: (code) => ACTIONS.some((action) => this.settings.data.keys[action] === code),
      ignore: ({ target, code }) => {
        if (target instanceof HTMLAnchorElement || target instanceof HTMLInputElement) return true
        if (!(target instanceof HTMLButtonElement)) return false
        return this.phone?.ignoresKey(target, code) ?? true
      },
      onKeyDown: (event, fresh) => {
        if (!this.started) return
        if (
          [
            'ArrowLeft',
            'ArrowRight',
            'ArrowUp',
            'ArrowDown',
            'Space',
            'Tab',
            'Enter',
            'Escape',
            'Backspace',
            'PageUp',
            'PageDown',
          ].includes(event.code)
        )
          event.preventDefault()
        if (fresh) this.keyDown(event)
        else if (
          event.repeat &&
          !document.hidden &&
          document.hasFocus() &&
          this.screen === 'scores' &&
          this.scoreState === 'entering'
        )
          this.scoresKey(event.code, event.key)
      },
    })
    this.events.once('shutdown', this.controls.destroy)
  }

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
    preloadBase()
    onImageLoad(() => {
      if (!this.started) return
      if (this.screen !== 'none') this.redrawOverlay()
      else this.showHud()
    })
    const pending = readCarry(this.profile)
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
    this.world = world
    this.frameCounter = 0
    this.gameNow = 0
    this.animationsPaused = false
    this.initItemAnimators()
    this.cheated = false
    this.cheatInput.clear()
    delete this.game.canvas.dataset.cheated
    const e = this.episode
    for (const room of Object.values(e.rooms)) {
      room.items.forEach((item, index) => {
        if (item.slot === undefined) item.slot = index
      })
      room.hiddenItems?.forEach((item, index) => {
        if (item.slot === undefined) item.slot = index
      })
    }
    this.itemsTotal = countCollectibleItems(e.rooms)
    this.secretsTotal = countHiddenGems(e.rooms)
    this.progress = new Progress(this.profile)
    resetMessages(e.rooms)
    this.openMessage = null
    delete this.game.canvas.dataset.message
    this.hero = new Hero(e)
    this.episodeMap = new EpisodeMap(e)
    this.inv = new Inventory(heroNumber, world.goods)
    this.game.canvas.dataset.hero = this.inv.name
    const slot = takePendingLoad()
    const pendingSave = slot === null ? null : readSave(slot, this.profile)
    const save = pendingSave?.episode === index && pendingSave.hero === heroNumber ? pendingSave : null
    this.beginScoreRun(save?.score ?? 0)
    if (carry && !save) {
      const applied = takeCarry(index, heroNumber, this.profile)
      if (applied) this.applyCarry(applied)
    }
    this.stats = new GameStats(e.name, this.inv, params.has('hero') ? 'start' : 'default')
    // v1 packs predate menuPlaylist; the root tracks are part of the pack.
    this.menuTracks = world.menuPlaylist ?? this.menuTracks
    this.music = new Music(
      this.atTitle ? this.menuTracks : e.playlist,
      this.atTitle ? 'menu' : 'episode:' + e.name,
      world.musicLoops,
    )
    this.ambient = new AmbientSounds({
      has: (name) => !!this.sampleFile(name),
      play: (name, volume, pan) => this.playSample(name, volume, pan),
    })
    this.ambient.loadEpisode(e)
    this.ambientTime = 0
    this.applySettings()
    this.input.keyboard!.addCapture('LEFT,RIGHT,UP,DOWN,SPACE,CTRL')
    this.controls.clear()
    this.surface = this.textures.createCanvas('room', 800, 544)!
    this.add.image(0, 0, 'room').setOrigin(0).setDepth(-6)
    this.gameOverTexture = this.textures.createCanvas('game-over', 800, 544)!
    this.gameOverImage = this.add
      .image(0, 0, 'game-over')
      .setOrigin(0)
      .setDepth(-5.9)
      .setVisible(false)
    this.lighting = new Lighting(this, this.settings.data.detail)
    this.lifts = e.routes.map((r) =>
      new Lift(r, this.add.image(-100, -100, e.lift).setOrigin(0.5, 0).setDepth(-4)),
    )
    this.objects = this.add.container().setDepth(-5)
    this.units = this.add.container().setDepth(-2)
    this.effectsLayer = this.add.container().setDepth(-0.75)
    this.projectilesLayer = this.add.container().setDepth(-0.5)
    this.popupsLayer = this.add.container().setDepth(98)
    this.player = this.add
      .sprite(this.hero.x, this.hero.y, character)
      .setOrigin(0.5, 1)
      .setDepth(-1)
    this.setPlayerOrigin()
    this.hudPanel = this.add.image(0, 486, 'panel').setOrigin(0).setDepth(99)
    this.combat = new Combat(
      this,
      this.hero,
      this.inv,
      world,
      e,
      this.lighting,
      (dwarf, boss) => this.lifetime.kill(dwarf === 2 ? 2 : 1, boss),
    )
    this.combat.showMonsterHP = this.settings.data.showMonsterHP
    this.combat.shots.revealHidden = (x, y, radius) => this.revealHidden(x, y, radius)
    this.combat.shots.blockHit = (body) => {
      const room = e.rooms[this.hero.room]
      const hit = hitBlockResult(room, body)
      if (hit?.result === 'broken') {
        for (let i = 0; i < 4; i++) {
          this.combat.effects.explode(
            hit.x + (randomInt() % hit.width),
            hit.y + (randomInt() % hit.height),
          )
        }
        this.inv.score += 50
        this.combat.popups.add(hit.x, hit.y, 50)
        this.paintRoom(room, this.found >= e.keys ? e.opened : undefined)
        this.playSample('level.emptyblockblow', this.settings.data.musicVolume, 50)
      } else if (hit) {
        this.playSample('level.emptyblockhit', this.settings.data.musicVolume, 50)
        this.combat.effects.explode(Math.trunc(body.x), Math.trunc(body.y), 32)
      }
      return !!hit
    }
    this.hud = this.add.container().setDepth(100)
    this.dialog = this.add.container().setVisible(false).setDepth(95)
    this.uiTexture = this.textures.createCanvas('ui-overlay', 800, 600)!
    this.uiImage = this.add.image(0, 0, 'ui-overlay').setOrigin(0).setDepth(1000).setVisible(false)
    const action = (code: string) => this.action(code, undefined, 'touch')
    bindTouch(action)
    if (touchEnabled) this.setupPhone(this.hudPanel)
    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) =>
      this.pointerDown(pointer.x, pointer.y),
    )
    this.input.on('pointerup', () => {
      this.pointerFire = false
    })
    this.input.on('pointerupoutside', () => {
      this.pointerFire = false
    })
    this.started = true
    this.game.canvas.dataset.episode = e.name
    if (save) this.applySave(save)
    else {
      this.showRoom()
      if (this.atTitle) {
        this.menuSelection = 0
        this.menuLoadMode = false
        this.showScreen('title')
      }
    }
  }

  private setupPhone(panel: Phaser.GameObjects.Image) {
    const phone = mountPhone({
      hero: this.hero,
      inventory: this.inv,
      shop: () => this.shop,
      machine: () => this.machine,
      plan: this.assets.plan,
      profile: () => this.profile,
      arrows: this.arrows,
      settings: this.settings.data,
      changeSettings: (changes) => {
        Object.assign(this.settings.data, changes)
        this.applySettings()
      },
      closeOptions: () => this.leaveOptions(),
      view: () => {
        if (this.dialogMode) return 'storage'
        if (this.machine?.active) return 'slots'
        if (this.shop?.active) return 'shop'
        if (this.openMessage !== null) return 'note'
        if (this.screen === 'exit') return 'pause'
        if (this.screen === 'menu' && this.menuLoadMode) return 'saves'
        if (this.screen === 'episodes' && this.episodeHeroStep) return 'heroes'
        return this.screen === 'none' ? 'play' : this.screen
      },
      storageMode: () => this.dialogMode,
      storageSelection: () => this.dialogSlot,
      selectSlot: (index) => {
        if (this.dialogMode && this.dialogSlot !== index) {
          this.dialogSlot = index
          this.drawDialog()
        } else if (this.menuLoadMode && this.menuSelection !== index) {
          this.menuSelection = index
          this.redrawOverlay()
        }
      },
      storageError: () => this.dialogMode ? this.dialogError : this.menuError,
      chooseSlot: (index) => {
        if (!this.dialogMode || this.assets.waiting) return
        this.dialogSlot = index
        this.confirmDialog()
      },
      startSelection: () => {
        if (this.screen !== 'episodes') return this.menuSelection
        return this.episodeHeroStep ? this.episodeHero : this.episodeSelection
      },
      chooseStart: (index) => {
        if (this.screen === 'menu') this.menuSelection = index
        if (this.screen === 'episodes') {
          if (this.episodeHeroStep) this.episodeHero = index
          else {
            this.episodeSelection = index
            this.redrawOverlay()
          }
        }
        this.action('Enter', undefined, 'touch')
      },
      episodeStatus: (index) => this.episodeStatus(index),
      message: () => this.openMessage,
      episodeTitle: () => episodeTitle(this.episode),
      mapRooms: () => this.visibleMapRooms(),
      pauseSelection: () => this.exitSelection,
      selectPause: (action) => { this.exitSelection = action },
      loading: () => this.assets.waiting,
      canEnter: () => {
        const portal = this.availablePortal()
        return !!portal && portal.kind !== 1 && !this.hero.ladder
      },
      keys: () => [this.found, this.episode.keys],
      ammo: (slot) => (this.unlimited(slot) ? '' : String(slot.remaining)),
      selectWeapon: (slot) => {
        this.inv.equip(slot)
        this.showHud()
      },
      action: (code) => this.action(code, undefined, 'touch'),
      choosePause: (action) => {
        if (this.screen === 'exit' && !this.dialogMode) this.choosePause(action)
      },
      clearInput: () => {
        clearTouch()
        this.controls.clear()
      },
      showPanel: (visible) => {
        this.dialog.setVisible(visible && !!this.dialogMode)
        panel.setVisible(visible)
        this.hud.setVisible(visible)
        if (visible && this.hudStale) this.showHud()
        // Full Screen renders these sheets over the current camera position.
        if (this.screen === 'exit' || this.screen === 'map' || this.openMessage !== null)
          this.uiImage.setVisible(visible)
        this.scale.refresh()
      },
      setBossBar: (x, y) => this.combat.setBossBar(x, y),
      delta: () => this.game.loop.delta,
    })
    this.phone = phone
    this.events.on('postupdate', phone.refresh)
    this.events.once('shutdown', () => {
      this.events.off('postupdate', phone.refresh)
      phone.destroy()
      this.phone = undefined
    })
  }

  private openShop() {
    const world: World = this.cache.json.get('world')
    this.shop ??= new Shop(
      this,
      this.inv,
      () => {
        this.game.canvas.dataset.hero = this.inv.name
        this.player.stop().setTexture(this.inv.name)
        this.setPlayerOrigin()
        this.showHud()
      },
      () => {
        touchMode(false)
        if (this.shopReturn)
          this.music.loadPlaylist(this.shopReturn.tracks, this.shopReturn.key)
      },
      (product) => {
        this.stats.purchased(product)
        this.lifetime.purchase(product.price)
      },
      () => this.openMachine(),
      () => this.gameNow,
      this.sampleAudio(),
      (action) => this.modalHeld(action as Action),
    )

    this.shopReturn = this.music.playlistKey
      ? { tracks: this.music.playlistTracks, key: this.music.playlistKey }
      : undefined
    this.combat.popups.clear()
    this.music.play('shop')
    touchMode(true)
    this.repeatCode = undefined
    this.shop.open()
  }

  private openMachine() {
    this.machine ??= new Machine(
      this,
      this.inv,
      () => {
        if (this.machinePreviousPlaylist)
          this.music.loadPlaylist(
            this.machinePreviousPlaylist.tracks,
            this.machinePreviousPlaylist.key,
          )
        else if (this.machinePreviousTrack) this.music.play(this.machinePreviousTrack)
        this.shop?.resume()
        this.showHud()
      },
      this.sampleAudio(),
      (action) => this.modalHeld(action as Action),
    )
    this.machinePreviousTrack = this.music.currentTrack
    this.machinePreviousPlaylist = this.music.playlistKey
      ? { tracks: this.music.playlistTracks, key: this.music.playlistKey }
      : undefined
    this.combat.popups.clear()
    this.music.play('forest')
    touchMode(true)
    this.repeatCode = undefined
    this.machine.open()
  }

  private canStartEpisode(choice: number) {
    const world: World = this.cache.json.get('world')
    return episodeUnlocked(world.episodes, this.progress, choice)
  }

  private openDialog(mode: 'save' | 'load') {
    this.repeatCode = undefined
    this.dialogMode = mode
    this.dialogSlot = 0
    this.dialogTicks = 0
    this.dialogIdleTicks = 0
    this.dialogElapsed = 0
    touchMode(true)
    this.drawDialog()
    this.updateOverlayLayers()
  }

  private closeDialog() {
    delete this.game.canvas.dataset.storageError
    this.dialogMode = null
    this.dialogArrow = undefined
    this.dialog.removeAll(true)
    this.dialog.setVisible(false)
    this.updateOverlayLayers()
    if (this.screen === 'none') {
      touchMode(false)
      this.uiImage?.setVisible(false)
    } else {
      touchMode(true)
      this.redrawOverlay()
    }
  }

  private dialogKey(code: string, source: InputSource = 'keyboard') {
    if (this.timed(source) && this.dialogTicks < INPUT_GATE_TICKS) return
    code = this.screenCode(code)
    if (code === 'Escape') {
      this.closeDialog()
      return
    }
    if (code === 'ArrowUp') {
      this.dialogSlot = (this.dialogSlot + SAVE_SLOTS - 1) % SAVE_SLOTS
      this.dialogIdleTicks = 0
      this.drawDialog()
      return
    }
    if (code === 'ArrowDown') {
      this.dialogSlot = (this.dialogSlot + 1) % SAVE_SLOTS
      this.dialogIdleTicks = 0
      this.drawDialog()
      return
    }
    if (code === 'Enter') this.confirmDialog()
  }

  private confirmDialog() {
    if (!this.dialogMode) return
    const slot = this.dialogSlot + 1
    if (this.dialogMode === 'save') {
      if (this.phone?.askOverwrite(slot, () => this.saveSlot(slot))) return
      this.saveSlot(slot)
      return
    }
    if (!this.loadSlot(slot)) {
      // A failed load keeps the slot dialog open.
      this.drawDialog()
    }
  }

  private saveSlot(slot: number) {
    if (this.dialogMode !== 'save') return
    if ((!this.over || this.completed) && !writeSave(slot, this.createSave(), this.profile)) {
      this.drawDialog('Save failed. Check browser storage.')
      return
    }
    this.closeDialog()
    if (this.screen === 'exit') this.resumeGame()
  }

  private loadSlot(slot: number) {
    const save = readSave(slot, this.profile)
    if (!save) return false
    if (save.episode === index && save.hero === this.inv.dwarf) {
      this.applySave(save)
      return true
    }
    if (!stashPendingLoad(slot)) {
      if (this.screen === 'menu') {
        this.menuError = 'Load failed. Check browser storage.'
        this.game.canvas.dataset.storageError = this.menuError
        this.redrawOverlay()
        return false
      }
      this.drawDialog('Load failed. Check browser storage.')
      return true
    }
    this.dialogMode = null
    this.dialogArrow = undefined
    this.dialog.removeAll(true)
    this.dialog.setVisible(false)
    this.updateOverlayLayers()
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
      ...(this.cheated ? { cheated: true } : {}),
    }
  }

  private beltData(): BeltSlotData[] {
    return this.inv.belt.slots.map((slot) => ({
      name: slot?.name ?? '',
      level: slot ? slot.level : 0,
      ammo: slot ? Math.trunc(slot.remaining) : 0,
      item: !!slot?.item,
    }))
  }

  private restoreBelt(belt: BeltSlotData[]) {
    const world: World = this.cache.json.get('world')
    const inv = this.inv
    const slots = Array<
      { name: string; remaining: number; item: boolean; ready: number; level: number } | undefined
    >(6).fill(undefined)
    validBeltSlots(world, belt).forEach((slot, i) => {
      if (i >= slots.length || !slot.name) return
      const maxLevel = slot.item ? 1 : (world.arsenal[slot.name]?.levels.length ?? 1)
      slots[i] = {
        name: slot.name,
        item: slot.item,
        remaining: Math.max(0, Math.trunc(slot.ammo)),
        ready: 0,
        level: Math.min(Math.max(1, Math.trunc(slot.level) || 1), maxLevel),
      }
    })
    if (!slots[0]) {
      const name = inv.dwarf === 1 ? 'bt_charge' : 'bt_axe'
      slots[0] = { name, item: false, remaining: 500, ready: 0, level: 1 }
    }
    inv.belt.slots = slots
    inv.belt.current = 0
  }

  private applyCarry(carry: CarryData) {
    this.restoreBelt(carry.belt)
    for (const name of carry.owned) this.inv.owned.add(name)
  }

  private applySave(save: SaveData) {
    const fromTitle = this.atTitle
    this.atTitle = false
    if (fromTitle) this.music.pauseLoading()
    delete this.game.canvas.dataset.menu
    delete this.game.canvas.dataset.menuLoad
    delete this.game.canvas.dataset.storageError
    const episode = this.episode
    const savedRoom = save.levelX + save.levelY * 80
    const room = episode.rooms[savedRoom] ? savedRoom : episode.start
    const x = episode.rooms[savedRoom] ? save.heroX : episode.player[0]
    const y = episode.rooms[savedRoom] ? save.heroY : episode.player[1]
    this.hero.resetAt(room, x, y)

    const inv = this.inv
    if (save.score !== this.scoreRunStart) this.beginScoreRun(save.score)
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
    inv.maxHp = save.defhp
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
    this.completionStats = null
    this.victory = 0
    this.cheated = !!save.cheated
    this.cheatInput.clear()
    if (this.cheated) this.game.canvas.dataset.cheated = 'true'
    else delete this.game.canvas.dataset.cheated
    this.dialogMode = null
    this.dialogArrow = undefined
    this.dialog.removeAll(true)
    this.dialog.setVisible(false)
    this.screen = 'none'
    delete this.game.canvas.dataset.screen
    this.uiImage?.setVisible(false)
    this.gameOverImage?.setVisible(false)
    this.updateOverlayLayers()
    this.controls.clear()
    this.game.canvas.dataset.hero = inv.name
    this.player.setTexture(inv.name)
    this.setPlayerOrigin()
    touchMode(false)
    this.applySettings()

    const show = () => {
      if (fromTitle) {
        this.music.loadPlaylist(this.episode.playlist, 'episode:' + this.episode.name)
        this.music.resumeLoading()
      }
      this.showRoom()
      this.combat.silentKill()
      this.player.setTexture(this.inv.name).setPosition(this.hero.x, this.hero.y)
      this.setPlayerOrigin()
    }
    const ids = new Set([
      ...this.assets.plan.room(room),
      ...this.assets.plan.addBelt(inv.belt.slots.filter((slot) => !!slot)),
    ])
    this.assets.require(ids, 'Loading save', show)
  }

  private drawDialog(error?: string) {
    this.dialogError = error
    const mode = this.dialogMode
    if (!mode) return
    const world: World = this.cache.json.get('world')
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
      const label = `${i + 1}. ${slotLabel(i + 1, world.episodes, this.profile) || '.....'}`
      ctx.fillText(label, 70, 150 + i * 30)
    }
    if (error) {
      this.game.canvas.dataset.storageError = error
      ctx.font = `bold 14px "${UI_FONT}", Arial, sans-serif`
      ctx.textAlign = 'center'
      ctx.fillStyle = '#781800'
      ctx.fillText(error, 178, 330, 276)
    } else delete this.game.canvas.dataset.storageError
    texture.refresh()
    this.dialog.add(this.add.image(222, 0, key).setOrigin(0))
    this.dialogArrow = this.add
      .image(212, 108 + this.dialogSlot * 30, 'ArrowRight', this.dialogCursorDisplay())
      .setOrigin(0)
    this.dialog.add(this.dialogArrow)
    for (let i = 0; i < SAVE_SLOTS; i++) {
      const row = this.add
        .rectangle(292, 134 + i * 30, 240, 28, 0xffffff, 0.001)
        .setOrigin(0)
        .setInteractive({ useHandCursor: true })
      row.on('pointerup', () => {
        if (this.phone?.coversCanvas()) return
        if (this.dialogSlot === i) this.confirmDialog()
        else {
          this.dialogSlot = i
          this.drawDialog()
        }
      })
      this.dialog.add(row)
    }
    this.dialog.setVisible(!this.phone?.coversCanvas())
    this.dialogArrow.setFrame(this.dialogCursorDisplay())
  }

  private dialogCursorDisplay() {
    return this.dialogIdleTicks <= 121 ? 0 : this.dialogCursor.frame
  }

  private tickDialogStep() {
    this.uiTicks++
    this.dialogTicks++
    this.dialogIdleTicks++
    this.tickScreenRepeat(TICK_MS)
    if (!this.dialogMode) return
    this.dialogCursor.update(this.uiTicks)
    this.dialogArrow?.setFrame(this.dialogCursorDisplay())
  }

  private strings() {
    return ((this.cache.json.get('world') as World | undefined)?.strings ?? {}) as Record<string, string>
  }

  private setPlayerOrigin() {
    const world = this.cache.json.get('world') as World | undefined
    const origin = creatureDisplayOrigin(world?.clips[this.inv.name], this.inv.name, 1)
    if (origin) this.player.setDisplayOrigin(origin.x, origin.y)
  }

  private activeCursorFrame() {
    switch (this.screen) {
      case 'menu':
        return this.cursorIdleTicks <= MENU_CURSOR_IDLE ? 0 : this.menuCursor.frame
      case 'episodes':
        return this.episodeHeroStep
          ? this.cursorIdleTicks < HERO_CURSOR_IDLE
            ? 0
            : this.episodeUpCursor.frame
          : this.cursorIdleTicks < MENU_CURSOR_IDLE
            ? 0
            : this.episodeRightCursor.frame
      case 'options':
        return this.cursorIdleTicks <= OPTIONS_CURSOR_IDLE
          ? 0
          : this.optionsWaiting >= 0
            ? this.optionsRightCursor.frame
            : this.optionsLeftCursor.frame
      case 'exit':
        return this.cursorIdleTicks <= EXIT_CURSOR_IDLE ? 0 : this.exitCursor.frame
      default:
        return null
    }
  }

  private updateScreenCursor() {
    const tick = this.uiTicks
    switch (this.screen) {
      case 'menu':
        this.menuCursor.update(tick)
        break
      case 'episodes':
        if (this.episodeHeroStep) this.episodeUpCursor.update(tick)
        else this.episodeRightCursor.update(tick)
        break
      case 'options':
        if (this.optionsWaiting >= 0) this.optionsRightCursor.update(tick)
        else this.optionsLeftCursor.update(tick)
        break
      case 'exit':
        this.exitCursor.update(tick)
        break
      default:
        return
    }
    const frame = this.activeCursorFrame() ?? 0
    if (frame !== this.drawnCursorFrame) {
      this.drawnCursorFrame = frame
      this.overlayDirty = true
    }
  }

  private resetCursorIdle() {
    this.cursorIdleTicks = 0
  }

  private applySettings(repaint = false) {
    const data = this.settings.data
    this.music?.setVolume(data.musicVolume)
    this.gamepad.setEnabled(data.gamepad)
    if (this.combat) this.combat.showMonsterHP = data.showMonsterHP
    if (repaint && this.surface && this.episode && this.hero) {
      const room = this.episode.rooms[this.hero.room]
      if (room) this.paintRoom(room, this.found >= this.episode.keys ? this.episode.opened : undefined)
    }
  }

  private paintRoom(room: import('./world').Room, opened?: string) {
    paint(this, this.surface, room, opened, {
      parentMode: this.settings.data.parentMode,
    })
    this.lighting?.configure(
      room,
      this.settings.data.detail,
      this.settings.data.parentMode,
    )
  }

  private showScreen(screen: Screen) {
    this.repeatCode = undefined
    this.repeatElapsed = 0
    if (screen !== 'menu') {
      this.menuError = ''
      delete this.game.canvas.dataset.storageError
    }
    document.documentElement.dataset.textEntry = String(
      (screen === 'scores' && this.scoreState === 'entering') ||
        (screen === 'options' && this.optionsWaiting >= 0),
    )
    delete this.game.canvas.dataset.episodeStatus
    if (screen === 'menu') this.ensureMenuMusic()
    this.screen = screen
    this.screenTicks = 0
    this.screenElapsed = 0
    this.episodeConfirmTick = 0
    if (screen === 'title') this.titleWaitingForFireRelease = this.down('fire')
    this.resetCursorIdle()
    this.drawnCursorFrame = 0
    this.updateOverlayLayers()
    if (screen === 'none') {
      delete this.game.canvas.dataset.screen
      this.uiImage?.setVisible(false)
      this.gameOverImage?.setVisible(false)
      touchMode(false)
      return
    }
    if (screen === 'gameover') {
      this.game.canvas.dataset.screen = screen
      this.drawGameOver()
      this.uiImage?.setVisible(false)
      touchMode(true)
      return
    }
    this.gameOverImage?.setVisible(false)
    if (screen === 'help') this.resetHelpAnimation()
    else if (screen === 'completed') this.resetCompletedAnimation()
    else if (screen === 'ending') this.resetEndingAnimation()
    this.game.canvas.dataset.screen = screen
    this.uiImage.setVisible(true)
    touchMode(screen !== 'map')
    this.redrawOverlay()
  }

  private clipTimelines(key: string) {
    const world: World | undefined = this.cache.json.get('world')
    return world?.clips[key]?.timeline ?? {}
  }

  private heroTimeline(hero: number, name: string) {
    return this.clipTimelines(hero === 1 ? 'Dwarf1' : 'Dwarf2')[name]
  }

  private completedTraderKey() {
    const world: World | undefined = this.cache.json.get('world')
    return world?.clips.TraderLeft?.timeline?.stayleft?.length ? 'TraderLeft' : 'Trader'
  }

  private playTraderAsk(player: TimelinePlayer, index: number, key = 'Trader') {
    const timelines = this.clipTimelines(key)
    const name = TRADER_ANIMATIONS[index % TRADER_ANIMATIONS.length]
    player.play(timelines[name], timelines.stayleft)
  }

  private teleportTimeline() {
    const timelines = this.clipTimelines('Teleport')
    if (timelines.go_helpleft?.length) return timelines.go_helpleft
    // Older packs only export GO; GO_HELP uses the same frames with shorter
    // open and closed holds.
    return (timelines.goleft ?? []).map(
      ([frame, delay, event]) => [frame, delay > 1000 ? 3000 : delay, event] as ClipFrame,
    )
  }

  private resetHelpAnimation() {
    this.helpClock = 0
    this.helpIdleIndex = 0
    this.helpNextIdle = 0
    this.helpNextAmbient = 0
    this.helpTrader.play(this.clipTimelines('Trader').stayleft)
    for (let i = 0; i < 2; i++) {
      const hero = this.helpHeroes[i]
      hero.step = 0
      hero.nextChange = 0
      hero.player.play(this.heroTimeline(i + 1, 'go1left'))
    }
    this.helpTeleport.play(this.teleportTimeline())
    this.helpKeyPlayer.play(this.clipTimelines('KeyMain').goleft)
  }

  private resetCompletedAnimation() {
    this.completedClock = 0
    this.completedIdleIndex = 0
    this.completedNextIdle = 0
    this.completedTrader.play(this.clipTimelines(this.completedTraderKey()).stayleft)
  }

  private resetEndingAnimation() {
    this.endingClock = 0
    this.endingIdleIndex = 0
    this.endingNextIdle = 0
    this.endingTrader.play(this.clipTimelines('Trader').stayleft)
    this.endingHero.play(this.clipTimelines(this.inv.name).stay1left)
  }

  private playAmbient(key: string) {
    if (!this.cache.audio.exists(key)) return
    const volume = (randomInt() % 20) + 80
    const pan = randomInt() % 100
    const master = this.settings.data.soundVolume
    try {
      playSound(this, undefined, key, {
        volume: master > 0 ? Math.min(volume, master) / master : 0,
        pan: pan / 100,
      })
    } catch {}
  }

  private advanceHelp() {
    this.helpClock += TICK_MS
    const now = this.helpClock
    if (this.helpNextIdle < now) {
      this.helpIdleIndex++
      this.helpNextIdle = now + (randomInt() % 3000) + 2000
      this.playTraderAsk(this.helpTrader, this.helpIdleIndex)
    } else {
      this.helpTrader.advance()
    }
    const heroIndex = this.helpPage - 1
    if (heroIndex === 0 || heroIndex === 1) {
      const hero = this.helpHeroes[heroIndex]
      if (hero.nextChange < now) {
        hero.step = (hero.step + 1) & 1
        hero.nextChange = now + (hero.step !== 0 ? 1000 : 6000)
        hero.player.play(this.heroTimeline(heroIndex + 1, hero.step !== 0 ? 'strike1left' : 'go1left'))
      } else {
        hero.player.advance()
      }
    }
    this.helpTeleport.advance()
    this.helpKeyPlayer.advance()
    if (this.helpNextAmbient < now) {
      this.playAmbient('shop.wave')
      this.helpAmbientCount++
      this.helpNextAmbient = now + (randomInt() % 6000) + 1500
      if (this.helpAmbientCount % 3 === 0) this.playAmbient('shop.gulls')
    }
    this.overlayDirty = true
  }

  private advanceCompleted() {
    this.completedClock += TICK_MS
    const now = this.completedClock
    if (this.completedNextIdle < now) {
      this.completedIdleIndex++
      this.completedNextIdle = now + (randomInt() % 3000) + 2000
      this.playTraderAsk(this.completedTrader, this.completedIdleIndex, this.completedTraderKey())
    } else {
      this.completedTrader.advance()
    }
    this.overlayDirty = true
  }

  private resumeGame() {
    delete this.game.canvas.dataset.storageError
    this.dialog.removeAll(true)
    this.dialog.setVisible(false)
    this.showScreen('none')
  }

  private openTitleMenu() {
    this.game.canvas.dataset.menu = 'new'
    this.menuSelection = 0
    this.menuLoadMode = false
    this.menuError = ''
    delete this.game.canvas.dataset.storageError
    this.showScreen('menu')
  }

  private ensureMenuMusic() {
    if (this.music.playlistKey !== 'menu')
      this.music.loadPlaylist(this.menuTracks, 'menu')
  }

  private openMainMenu() {
    this.atTitle = true
    this.ambient?.reset()
    try {
      history.replaceState(null, '', location.pathname + (touchEnabled ? '?touch=1' : ''))
    } catch {}
    this.game.canvas.dataset.menu = 'new'
    this.menuSelection = 0
    this.menuLoadMode = false
    this.menuError = ''
    delete this.game.canvas.dataset.storageError
    this.showScreen('menu')
  }

  private exitToMainMenu() {
    location.assign(location.pathname + (touchEnabled ? '?touch=1' : ''))
  }

  private toggleMap() {
    if (this.over) return
    if (this.screen === 'map') this.resumeGame()
    else if (this.screen === 'none') this.showScreen('map')
  }

  private openScores(score: number, menuMusic = false) {
    if (menuMusic) this.ensureMenuMusic()
    this.scoreTyped = ''
    this.scoreHighlight = -1
    this.scoreState = 'showing'
    if (!this.cheated && this.scores.qualifies(score)) {
      this.scoreHighlight = this.scores.insert(score)
      this.scoreState = 'entering'
    }
    this.showScreen('scores')
    if (this.scoreState === 'entering') {
      this.phone?.enterScore(score, (name) => {
        this.scoreTyped = name
        this.finalizeScoreName()
      })
    }
  }

  private openExit() {
    if (this.over) return
    this.exitSelection = 'resume'
    this.showScreen('exit')
  }

  private beginScoreRun(startScore: number) {
    this.scoreRunStart = startScore
    this.scoreRunToken = startGlobalScoreRun(index, startScore)
  }

  private finalizeScoreName() {
    if (this.scoreHighlight >= 0 && this.scoreHighlight < this.scores.entries.length) {
      const entry = this.scores.entries[this.scoreHighlight]
      entry.name = (this.scoreTyped || 'Player').slice(0, MAX_SCORE_NAME)
      this.scores.save()
      const submission = { name: entry.name, score: entry.score }
      void this.scoreRunToken
        .then((token) => token ?? startGlobalScoreRun(index, this.scoreRunStart))
        .then((token) => {
          if (token) return submitGlobalScore({ ...submission, token })
        })
    }
    this.scoreState = 'showing'
    this.redrawOverlay()
  }

  private leaveScores() {
    this.openMainMenu()
  }

  private completeEpisode() {
    if (this.completed) return
    this.completed = true
    this.over = true
    this.progress.complete(this.episode.name)
    this.stats.complete()
    this.lifetime.completeEpisode(
      this.episode.name,
      this.inv.dwarf === 2 ? 2 : 1,
      this.inv.score,
    )
    if (index + 1 < 26) {
      writeCarry(
        {
          from: index,
          to: index + 1,
          hero: this.inv.dwarf === 2 ? 2 : 1,
          belt: this.beltData(),
          owned: [...this.inv.owned],
        },
        this.profile,
      )
    } else {
      clearCarry(this.profile)
    }
    this.completionStats = {
      episodePath: this.episode.name,
      episodeTitle: episodeTitle(this.episode),
      seconds: Math.floor(this.gameNow / 1000),
      itemsCollected: this.inv.itemsCollected,
      itemsTotal: this.itemsTotal,
      secretsCollected: this.inv.secretGemsCollected,
      secretsTotal: this.secretsTotal,
      score: this.inv.score,
      moneyBet: this.inv.moneyBet,
      moneyWon: this.inv.moneyWon,
    }
    this.music.loadPlaylist(this.menuTracks, 'menu')
    this.assets.require(this.assets.plan.results(), 'Loading results', () => {
      this.music.play('shop')
      this.showScreen('completed')
    })
  }

  private finishCompleted() {
    if (!this.completionStats) return
    if (index === 25) {
      this.rockets = []
      this.sparks = []
      this.endingTicks = 0
      this.music.play('bonus')
      this.showScreen('ending')
    } else {
      this.openScores(this.completionStats.score)
    }
  }

  private screenCode(code: string) {
    const keys = this.settings.data.keys
    if (keys.up && code === keys.up) return 'ArrowUp'
    if (keys.down && code === keys.down) return 'ArrowDown'
    if (keys.left && code === keys.left) return 'ArrowLeft'
    if (keys.right && code === keys.right) return 'ArrowRight'
    return code
  }

  private modalCode(code: string) {
    const keys = this.settings.data.keys
    if (keys.fire && code === keys.fire) return 'ControlLeft'
    if (keys.jump && code === keys.jump) return 'Space'
    if (code === 'ControlLeft' && keys.fire !== 'ControlLeft') return ''
    if (code === 'Space' && keys.jump !== 'Space') return ''
    return this.screenCode(code)
  }

  private timed(source: InputSource) {
    return source === 'keyboard' || source === 'gamepad'
  }

  private inputReady(source: InputSource, ticks = INPUT_GATE_TICKS) {
    return !this.timed(source) || this.screenTicks >= ticks
  }

  private modalHeld(action: Action) {
    const keys = this.settings.data.keys
    const code = keys[action]
    if (code && this.controls.isPressed(code)) return true
    const direction: Record<string, string> = {
      left: 'ArrowLeft',
      right: 'ArrowRight',
      up: 'ArrowUp',
      down: 'ArrowDown',
    }
    if (direction[action] && this.controls.isPressed(direction[action])) return true
    if (touchHeld(TOUCH_CODES[action])) return true
    const numpad = NUMPAD_CODES[action]
    if (numpad && code === DEFAULT_KEYS[action] && this.controls.isPressed(numpad)) return true
    return action === 'prev' ? false : this.gamepad.isDown(action as PadAction)
  }

  private trackScreenRepeat(code: string, source: InputSource = 'keyboard') {
    if (this.machine?.active || this.shop?.active) {
      this.repeatCode = undefined
      return
    }
    const direction = this.screenCode(code)
    let repeat = false
    if (this.dialogMode) {
      repeat = direction === 'ArrowUp' || direction === 'ArrowDown'
    } else if (this.screen === 'options' && this.optionsWaiting >= 0) {
      repeat = false
    } else if (this.screen === 'menu' || this.screen === 'options' || this.screen === 'profiles' || this.screen === 'exit') {
      repeat = direction === 'ArrowUp' || direction === 'ArrowDown'
    } else if (this.screen === 'episodes') {
      repeat = this.episodeHeroStep
        ? direction === 'ArrowLeft' || direction === 'ArrowRight'
        : direction === 'ArrowUp' || direction === 'ArrowDown'
    }
    if (!repeat) {
      this.repeatCode = undefined
      return
    }
    this.repeatCode = code
    this.repeatSource = source
    this.repeatElapsed = 0
  }

  private tickScreenRepeat(delta: number) {
    if (!this.repeatCode) return
    const code = this.repeatCode
    const pad =
      code === 'ArrowLeft'
        ? 'left'
        : code === 'ArrowRight'
          ? 'right'
          : code === 'ArrowUp'
            ? 'up'
            : code === 'ArrowDown'
              ? 'down'
              : undefined
    if (
      !this.controls.isPressed(code) &&
      !touchHeld(code) &&
      !(pad && this.gamepad.isDown(pad))
    ) {
      this.repeatCode = undefined
      this.repeatElapsed = 0
      return
    }
    this.repeatElapsed += delta
    if (this.repeatElapsed < SCREEN_REPEAT_INTERVAL) return
    if (!this.inputReady(this.repeatSource)) return
    this.repeatElapsed = 0
    this.action(code, undefined, this.repeatSource)
  }

  private keyDown(event: KeyboardEvent) {
    const cheat = this.cheatKey(event)
    if (cheat || (this.cheatInput.pending && (event.code === 'KeyS' || event.code === 'KeyL'))) return
    this.action(event.code, event.key)
  }

  private cheatKey(event: KeyboardEvent): Cheat | null {
    if (
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      this.screen !== 'none' ||
      this.over ||
      this.assets.waiting ||
      this.dialogMode ||
      this.shop?.active ||
      this.machine?.active ||
      this.openMessage !== null
    ) {
      this.cheatInput.clear()
      return null
    }
    const cheat = this.cheatInput.feed(event.key)
    if (cheat) this.applyCheat(cheat)
    return cheat
  }

  private applyCheat(cheat: Cheat) {
    this.cheated = true
    this.game.canvas.dataset.cheated = 'true'
    if (cheat === 'keys') {
      this.grantAllKeys()
      return
    }
    if (cheat === 'money') {
      this.inv.score += 10000
      this.showHud()
      return
    }
    if (cheat === 'map') {
      this.inv.owned.add('ItemMap')
      this.showHud()
      return
    }
    if (cheat === 'compass') {
      this.inv.owned.add('ItemCompass')
      this.showHud()
      return
    }
    this.completeEpisode()
  }

  private grantAllKeys() {
    for (const room of Object.values(this.episode.rooms)) {
      for (const item of room.items) {
        if (item.name === 'KeyMain') this.picked.add(item)
      }
    }
    for (const [item, sprite] of [...this.pickups]) {
      if (item.name !== 'KeyMain') continue
      this.pickups.delete(item)
      this.itemSprites.delete(item)
      sprite.destroy()
    }
    this.found = this.episode.keys
    this.paintRoom(this.episode.rooms[this.hero.room], this.episode.opened)
    this.showHud()
  }

  private action(code: string, key?: string, source: InputSource = 'keyboard') {
    if (this.assets.waiting) return
    if (this.sound.locked) this.sound.unlock()
    if (this.screen === 'title') {
      if (this.titleWaitingForFireRelease) return
      this.openTitleMenu()
      return
    }
    if (this.openMessage !== null) {
      const fire = this.settings.data.keys.fire
      if (
        code === 'Escape' ||
        code === 'Enter' ||
        code === PAD_FIRE ||
        (!!fire && code === fire)
      )
        this.closeMessageOverlay()
      return
    }
    this.trackScreenRepeat(code, source)
    if (this.machine?.active) {
      this.machine.key(this.modalCode(code), this.timed(source))
      return
    }
    if (this.shop?.active) {
      this.shop.key(this.modalCode(code), this.timed(source))
      return
    }
    if (this.dialogMode) {
      this.dialogKey(code, source)
      return
    }
    switch (this.screen) {
      case 'menu':
        this.menuKey(code, key, source)
        return
      case 'episodes':
        this.episodesKey(code, source)
        return
      case 'scores':
        this.scoresKey(code, key)
        return
      case 'options':
        if (!this.phone?.optionsKey(this.screenCode(code))) this.optionsKey(code, key, source)
        return
      case 'profiles':
        this.profilesKey(code, key, source)
        return
      case 'help':
        this.helpKey(code, source)
        return
      case 'credits':
        this.creditsKey(code, source)
        return
      case 'completed':
        this.completedKey(code)
        return
      case 'ending':
        this.endingKey(code)
        return
      case 'exit':
        this.exitKey(code, source)
        return
      case 'map':
        this.mapKey(code)
        return
      case 'gameover':
        this.gameOverKey(code)
        return
      case 'none':
        this.gameplayKey(code)
        return
    }
  }

  private isNextWeaponKey(code: string) {
    const next = this.settings.data.keys.next
    return !!next && code === next
  }

  private isPrevWeaponKey(code: string) {
    const prev = this.settings.data.keys.prev
    return !!prev && code === prev
  }

  private gameplayKey(code: string) {
    if (
      code === 'MapToggle' ||
      (!!this.settings.data.keys.map && code === this.settings.data.keys.map)
    ) {
      this.toggleMap()
      return
    }
    if (code === 'Escape' || code === 'Pause') {
      this.openExit()
      return
    }
    if (code === 'KeyS') {
      if (!this.over) this.openDialog('save')
      return
    }
    if (code === 'KeyL') {
      this.openDialog('load')
      return
    }
    if (code === 'WeaponPrev' || this.isPrevWeaponKey(code)) {
      this.inv.change(-1)
      this.showHud()
      return
    }
    if (code === 'WeaponNext' || this.isNextWeaponKey(code)) {
      this.inv.change(1)
      this.showHud()
    }
  }

  private confirmCode(code: string) {
    return (
      code === 'Enter' ||
      code === 'Space' ||
      code === PAD_FIRE ||
      (!!this.settings.data.keys.fire && code === this.settings.data.keys.fire)
    )
  }

  private exitConfirmCode(code: string) {
    return (
      code === 'Enter' ||
      code === PAD_FIRE ||
      (!!this.settings.data.keys.fire && code === this.settings.data.keys.fire)
    )
  }

  private menuKey(code: string, _key?: string, source: InputSource = 'keyboard') {
    code = this.screenCode(code)
    if (this.menuLoadMode) {
      if (code === 'Escape') {
        this.menuLoadMode = false
        this.menuSelection = 0
        this.menuError = ''
        delete this.game.canvas.dataset.storageError
        this.redrawOverlay()
        return
      }
      if (!this.inputReady(source)) return
      if (code === 'ArrowUp') {
        this.menuSelection = (this.menuSelection + SAVE_SLOTS - 1) % SAVE_SLOTS
        this.resetCursorIdle()
        this.redrawOverlay()
        return
      }
      if (code === 'ArrowDown') {
        this.menuSelection = (this.menuSelection + 1) % SAVE_SLOTS
        this.resetCursorIdle()
        this.redrawOverlay()
        return
      }
      if (this.confirmCode(code)) {
        this.loadSlot(this.menuSelection + 1)
      }
      return
    }
    if (code === 'KeyL') {
      this.menuLoadMode = true
      this.menuSelection = 0
      this.menuError = ''
      delete this.game.canvas.dataset.storageError
      this.redrawOverlay()
      return
    }
    if (!this.inputReady(source)) return
    if (code === 'ArrowUp') {
      this.menuSelection = (this.menuSelection + 7) % 8
      this.resetCursorIdle()
      this.redrawOverlay()
      return
    }
    if (code === 'ArrowDown') {
      this.menuSelection = (this.menuSelection + 1) % 8
      this.resetCursorIdle()
      this.redrawOverlay()
      return
    }
    if (!this.confirmCode(code)) return
    switch (this.menuSelection) {
      case 0:
        this.episodeHeroStep = true
        this.episodeHero = 0
        this.episodeSelection = 0
        this.showScreen('episodes')
        break
      case 1:
        this.menuLoadMode = true
        this.menuSelection = 0
        this.menuError = ''
        delete this.game.canvas.dataset.storageError
        this.redrawOverlay()
        break
      case 2:
        this.openScores(0)
        break
      case 3:
        this.optionsBack = 'menu'
        this.optionsSelection = 0
        this.optionsWaiting = -1
        this.detailOnEnter = this.settings.data.detail
        this.showScreen('options')
        break
      case 4:
        this.helpPage = 0
        this.assets.require(this.assets.plan.help(), 'Loading help', () => {
          this.music.play('shop')
          this.showScreen('help')
        })
        break
      case 5:
        this.showScreen('credits')
        break
      case 6:
        this.profileMode = 'select'
        this.profileSelection = 0
        this.profileError = ''
        this.showScreen('profiles')
        break
      case 7:
        this.exitToMainMenu()
        break
    }
  }

  private profileRows() {
    if (this.profileMode === 'delete') return [...profileNames(), '__back']
    if (this.profileMode === 'select') return [...profileNames(), '__add', '__delete', '__back']
    return []
  }

  private profilenameLabel(name: string) {
    if (name === '__add') return deluxeText(this.strings(), 'Profile_Add', 'New player')
    if (name === '__delete') return deluxeText(this.strings(), 'Profile_Delete', 'Delete player')
    if (name === '__back') return 'Back'
    return name === activeProfile() ? '* ' + name : name
  }

  private profilesKey(code: string, key?: string, source: InputSource = 'keyboard') {
    if (!this.inputReady(source)) return
    const strings = this.strings()
    if (this.profileMode === 'add') {
      if (code === 'Escape') {
        this.profileMode = 'select'
        this.profileError = ''
        this.redrawOverlay()
        return
      }
      if (code === 'Backspace') {
        this.profileName = this.profileName.slice(0, -1)
        this.profileError = ''
        this.redrawOverlay()
        return
      }
      if (code === 'Enter') {
        if (!addProfile(this.profileName)) {
          this.profileError = 'Enter a unique player name'
          this.redrawOverlay()
          return
        }
        const name = this.profileName.trim()
        setActiveProfile(name)
        location.reload()
        return
      }
      if (key && key.length === 1 && key >= ' ' && this.profileName.length < 24) {
        this.profileName += key
        this.profileError = ''
        this.redrawOverlay()
      }
      return
    }
    const rows = this.profileRows()
    if (code === 'Escape') {
      if (this.profileMode === 'delete') {
        this.profileMode = 'select'
        this.profileSelection = 0
      } else {
        this.menuSelection = 6
        this.showScreen('menu')
        return
      }
      this.redrawOverlay()
      return
    }
    if (code === 'ArrowUp') {
      this.profileSelection = (this.profileSelection + rows.length - 1) % rows.length
      this.redrawOverlay()
      return
    }
    if (code === 'ArrowDown') {
      this.profileSelection = (this.profileSelection + 1) % rows.length
      this.redrawOverlay()
      return
    }
    if (code !== 'Enter') return
    const choice = rows[this.profileSelection]
    if (!choice) return
    if (choice === '__back') {
      if (this.profileMode === 'delete') {
        this.profileMode = 'select'
        this.profileSelection = 0
        this.redrawOverlay()
      } else {
        this.menuSelection = 6
        this.showScreen('menu')
      }
      return
    }
    if (choice === '__add') {
      this.profileMode = 'add'
      this.profileName = ''
      this.profileError = ''
      this.redrawOverlay()
      return
    }
    if (choice === '__delete') {
      this.profileMode = 'delete'
      this.profileSelection = 0
      this.redrawOverlay()
      return
    }
    if (this.profileMode === 'delete') {
      if (profileNames().length <= 1) {
        this.profileError = 'Keep at least one player'
        this.redrawOverlay()
        return
      }
      const activeDeleted = activeProfile().toLowerCase() === choice.toLowerCase()
      if (deleteProfile(choice)) {
        const stillExists = profileNames().some(
          (name) => name.toLowerCase() === this.profile.toLowerCase(),
        )
        if (activeDeleted || !stillExists) {
          this.profile = activeProfile()
          this.settings.reload(this.profile)
          this.progress = new Progress(this.profile)
          this.applySettings()
        }
      }
      this.profileSelection = Math.min(this.profileSelection, this.profileRows().length - 1)
      this.redrawOverlay()
      return
    }
    if (setActiveProfile(choice)) location.reload()
  }

  private episodesKey(code: string, source: InputSource = 'keyboard') {
    code = this.screenCode(code)
    if (code === 'Escape') {
      this.menuSelection = 0
      this.showScreen('menu')
      return
    }
    const directionReady = this.inputReady(source)
    const confirmReady =
      !this.timed(source) || this.screenTicks - this.episodeConfirmTick >= EPISODE_CONFIRM_TICKS
    if (this.episodeHeroStep) {
      if (code === 'ArrowLeft') {
        if (!directionReady) return
        this.episodeHero = 0
        this.resetCursorIdle()
        this.redrawOverlay()
        return
      }
      if (code === 'ArrowRight') {
        if (!directionReady) return
        this.episodeHero = 1
        this.resetCursorIdle()
        this.redrawOverlay()
        return
      }
      if (this.confirmCode(code)) {
        if (!confirmReady) return
        this.episodeConfirmTick = this.screenTicks
        this.episodeHeroStep = false
        this.episodeSelection = 0
        this.resetCursorIdle()
        this.redrawOverlay()
      }
      return
    }
    const world: World = this.cache.json.get('world')
    const count = world.episodes.length + 1
    if (code === 'ArrowUp') {
      if (!directionReady) return
      this.episodeSelection = (this.episodeSelection + count - 1) % count
      this.resetCursorIdle()
      this.redrawOverlay()
      return
    }
    if (code === 'ArrowDown') {
      if (!directionReady) return
      this.episodeSelection = (this.episodeSelection + 1) % count
      this.resetCursorIdle()
      this.redrawOverlay()
      return
    }
    if (!this.confirmCode(code)) return
    if (!confirmReady) return
    this.episodeConfirmTick = this.screenTicks
    if (this.episodeSelection === world.episodes.length) {
      this.menuSelection = 0
      this.showScreen('menu')
      return
    }
    if (this.canStartEpisode(this.episodeSelection)) {
      location.search = episodeUrl(this.episodeSelection, this.episodeHero === 0 ? 1 : 2)
    }
  }

  private scoresKey(code: string, key?: string) {
    if (this.scoreState === 'entering') {
      if (code === 'Backspace') {
        this.scoreTyped = this.scoreTyped.slice(0, -1)
        this.redrawOverlay()
        return
      }
      if (code === 'Enter') {
        if (this.screenTicks > 30) this.finalizeScoreName()
        return
      }
      if (key && key.length === 1 && key >= ' ' && this.scoreTyped.length < MAX_SCORE_NAME) {
        this.scoreTyped += key
        this.redrawOverlay()
      }
      return
    }
    // A confirmed name is a separate action. The initial debounce only protects read-only scores.
    if (this.scoreHighlight >= 0 || this.screenTicks > 5 || this.down('fire')) this.leaveScores()
  }

  private optionsKey(code: string, _key?: string, source: InputSource = 'keyboard') {
    const data = this.settings.data
    if (!this.inputReady(source)) return
    if (this.optionsWaiting >= 0) {
      if (code === 'Escape') {
        const action = KEY_ROWS[this.optionsWaiting - 5]
        data.keys[action] = this.optionsOldKey
        this.optionsWaiting = -1
        this.redrawOverlay()
        return
      }
      if (source === 'keyboard' && code) {
        if (!canBind(code)) return
        const action = KEY_ROWS[this.optionsWaiting - 5]
        for (const other of KEY_ROWS) {
          if (data.keys[other] === code) data.keys[other] = ''
        }
        data.keys[action] = code
        this.optionsWaiting = -1
        this.applySettings()
        this.redrawOverlay()
      }
      return
    }
    code = this.screenCode(code)
    if (code === 'ArrowUp') {
      this.optionsSelection = (this.optionsSelection + OPTION_ROWS.length - 1) % OPTION_ROWS.length
      this.resetCursorIdle()
      this.redrawOverlay()
      return
    }
    if (code === 'ArrowDown') {
      this.optionsSelection = (this.optionsSelection + 1) % OPTION_ROWS.length
      this.resetCursorIdle()
      this.redrawOverlay()
      return
    }
    if (code === 'Escape') {
      data.detail = this.detailOnEnter
      this.leaveOptions()
      return
    }
    const isKeyRow = this.optionsSelection >= 5 && this.optionsSelection < 5 + KEY_ROWS.length
    if (isKeyRow) {
      if (source === 'keyboard' && code === 'Enter') {
        const action = KEY_ROWS[this.optionsSelection - 5]
        this.optionsOldKey = data.keys[action]
        data.keys[action] = ''
        this.optionsWaiting = this.optionsSelection
        this.redrawOverlay()
      }
      return
    }
    const decrease = code === 'ArrowLeft'
    const change = code === 'Enter' || code === 'ArrowLeft' || code === 'ArrowRight'
    if (!change) return
    let repaint = false
    switch (this.optionsSelection) {
      case 0:
        data.musicVolume = decrease
          ? Math.max(0, data.musicVolume - (data.musicVolume !== 0 ? 5 : 0))
          : data.musicVolume < 100
            ? data.musicVolume + 5
            : data.musicVolume
        break
      case 1:
        data.soundVolume = decrease
          ? Math.max(0, data.soundVolume - (data.soundVolume !== 0 ? 5 : 0))
          : data.soundVolume < 100
            ? data.soundVolume + 5
            : data.soundVolume
        break
      case 2:
        data.detail = ((data.detail + 1) % 3) as DetailLevel
        repaint = true
        break
      case 3:
        data.parentMode = !data.parentMode
        repaint = true
        break
      case 4:
        data.gamepad = !data.gamepad
        break
      case 14:
        data.mouse = !data.mouse
        break
      case 15:
        data.showMonsterHP = !data.showMonsterHP
        break
      case 16:
        this.leaveOptions()
        return
    }
    this.applySettings(repaint)
    if (this.optionsSelection === 1) {
      try {
        playSound(this, undefined, 'weapon.fireball', { volume: 1, pan: 0.5 })
      } catch {}
    }
    this.redrawOverlay()
  }

  private leaveOptions() {
    this.settings.save()
    this.applySettings(true)
    if (this.optionsBack === 'exit') {
      this.exitSelection = 'options'
      this.showScreen('exit')
    } else {
      this.menuSelection = 3
      this.showScreen('menu')
    }
  }

  private helpKey(code: string, source: InputSource) {
    if (this.inputReady(source, 10)) {
      const next =
        code === 'Enter' ||
        code === 'PageDown' ||
        code === 'Space' ||
        code === 'ArrowDown'
      const previous = code === 'PageUp' || code === 'Backspace' || code === 'ArrowUp'
      if (next && this.helpPage < 8) {
        this.helpPage++
        this.redrawOverlay()
      } else if (previous && this.helpPage > 0) {
        this.helpPage--
        this.redrawOverlay()
      }
    }
    if (this.inputReady(source, 11) && code === 'Escape') {
      this.menuSelection = 4
      this.showScreen('menu')
    }
  }

  private creditsKey(code: string, source: InputSource) {
    if (
      this.inputReady(source, 11) &&
      (this.confirmCode(code) || code === 'Escape')
    ) {
      this.menuSelection = 5
      this.showScreen('menu')
    }
  }

  private pauseIndex(choices: typeof CLASSIC_PAUSE | typeof FULL_PAUSE) {
    // Switching to Classic while Layout is selected falls back to Resume.
    return Math.max(0, choices.findIndex(([action]) => action === this.exitSelection))
  }

  private exitKey(code: string, source: InputSource = 'keyboard') {
    code = this.screenCode(code)
    if (code === 'KeyS') {
      this.openDialog('save')
      return
    }
    if (code === 'KeyL') {
      this.openDialog('load')
      return
    }
    // A phone player can pause by touch and immediately dismiss with Escape.
    if (!this.inputReady(source) && !(touchEnabled && code === 'Escape')) return
    if (code === 'Escape') {
      this.resumeGame()
      return
    }
    const choices = this.phone?.usesFullLayout() ? FULL_PAUSE : CLASSIC_PAUSE
    const index = this.pauseIndex(choices)
    if (code === 'ArrowUp' || code === 'ArrowDown') {
      const step = code === 'ArrowUp' ? -1 : 1
      this.exitSelection = choices[(index + step + choices.length) % choices.length][0]
      this.resetCursorIdle()
      this.redrawOverlay()
      return
    }
    if (code === 'MapToggle') {
      this.showScreen('map')
      return
    }
    if (this.exitConfirmCode(code)) this.choosePause(choices[index][0])
  }

  private choosePause(action: PauseAction) {
    this.exitSelection = action
    switch (action) {
      case 'map':
        this.showScreen('map')
        break
      case 'layout':
        this.phone?.openLayout()
        break
      case 'resume':
        this.resumeGame()
        break
      case 'options':
        this.optionsBack = 'exit'
        this.optionsSelection = 0
        this.optionsWaiting = -1
        this.detailOnEnter = this.settings.data.detail
        this.showScreen('options')
        break
      case 'save':
        this.openDialog('save')
        break
      case 'load':
        this.openDialog('load')
        break
      case 'exit':
        this.openScores(this.inv.score, true)
        break
    }
  }

  private completedKey(code: string) {
    if (this.down('fire') || (this.screenTicks >= 11 && !!code)) this.finishCompleted()
  }

  private endingKey(code: string) {
    if (
      this.endingTicks > 60 &&
      (this.confirmCode(code) || code === 'Escape')
    ) {
      this.openScores(this.completionStats?.score ?? 0)
    }
  }

  private mapKey(code: string) {
    if (
      (touchEnabled && code === 'Escape') ||
      code === 'MapToggle' ||
      (!!this.settings.data.keys.map && code === this.settings.data.keys.map)
    ) {
      this.resumeGame()
    }
  }

  private gameOverKey(code: string) {
    if (this.screenTicks > 5 && this.confirmCode(code)) {
      this.openScores(this.inv.score, true)
    }
  }

  private pointerDown(x: number, y: number) {
    // Phaser can also see a pointer aimed at the touch menu over the canvas.
    if (this.dialogMode || this.phone?.coversCanvas()) return
    if (this.screen === 'none' && !touchEnabled && this.settings.data.mouse) {
      this.pointerFire = true
      return
    }
    if (this.screen === 'menu') {
      if (this.menuLoadMode) {
        if (y >= 292 && y < 472) {
          const row = Math.max(0, Math.min(SAVE_SLOTS - 1, Math.floor((y - 297) / 35)))
          this.menuSelection = row
          this.menuError = ''
          delete this.game.canvas.dataset.storageError
          this.redrawOverlay()
          this.loadSlot(row + 1)
        }
      } else if (y >= 263 && y < 520 && x >= 215 && x <= 560) {
        const row = Math.floor((y - 263) / 32)
        this.menuSelection = row
        this.redrawOverlay()
        this.menuKey('Enter', undefined, 'pointer')
      }
      return
    }
    if (this.screen === 'episodes') {
      if (this.episodeHeroStep) {
        if (x >= 180 && x <= 370) this.episodeHero = 0
        else if (x >= 430 && x <= 620) this.episodeHero = 1
        this.redrawOverlay()
      } else {
        const world: World = this.cache.json.get('world')
        const row = Math.floor((y - 40) / 20)
        if (x >= 365 && x <= 720 && y >= 40 && y <= 580 && row >= 0 && row <= world.episodes.length) {
          this.episodeSelection = row
          this.redrawOverlay()
          this.episodesKey('Enter', 'pointer')
        }
      }
      return
    }
    if (this.screen === 'options') {
      const row = Math.floor((y - 72) / OPTION_STEP)
      if (row >= 0 && row < OPTION_ROWS.length) {
        this.optionsSelection = row
        this.redrawOverlay()
        if (x >= 620) this.optionsKey('Enter', undefined, 'pointer')
      }
      return
    }
    if (this.screen === 'profiles' && this.profileMode !== 'add') {
      const rows = this.profileRows()
      const row = Math.floor((y - 165) / 40)
      if (row >= 0 && row < rows.length) {
        this.profileSelection = row
        this.redrawOverlay()
        this.profilesKey('Enter', undefined, 'pointer')
      }
      return
    }
    if (this.screen === 'exit') {
      if (y >= 122 && y < 122 + CLASSIC_PAUSE.length * 50) {
        const row = Math.max(0, Math.floor((y - 127) / 50))
        this.exitSelection = CLASSIC_PAUSE[row][0]
        this.redrawOverlay()
        this.exitKey('Enter', 'pointer')
      }
      return
    }
    if (
      (touchEnabled && (this.screen === 'title' || this.screen === 'gameover')) ||
      this.screen === 'scores' || this.screen === 'completed' ||
      this.screen === 'ending' || this.screen === 'credits'
    ) {
      this.action('Enter', undefined, 'pointer')
      return
    }
    if (this.screen === 'help') {
      if (this.screenTicks > 9 && y >= 540) {
        this.helpPage = x >= 400 ? Math.min(8, this.helpPage + 1) : Math.max(0, this.helpPage - 1)
        this.redrawOverlay()
      }
    }
  }

  private down(input: HeldAction): boolean {
    // Full Screen distinguishes the two actions bound to Down on other devices.
    if (this.phone?.held(input)) return true
    const action = input === 'descend' || input === 'enter' ? 'down' : input
    const code = this.settings.data.keys[action]
    const numpad = NUMPAD_CODES[action]
    return (
      (!!code && this.controls.isPressed(code)) ||
      (!!numpad && code === DEFAULT_KEYS[action] && this.controls.isPressed(numpad)) ||
      touchHeld(TOUCH_CODES[action]) ||
      (action === 'prev' ? false : this.gamepad.isDown(action as PadAction)) ||
      (input === 'fire' && this.pointerFire)
    )
  }

  private pollGamepad(frozen: boolean) {
    // Wait for neutral after a modal closes. Confirm also maps to Jump.
    if (this.padInOverlay && !frozen) this.gamepad.reset()
    this.padInOverlay = frozen
    try {
      this.gamepad.poll(navigator.getGamepads?.() ?? [], !document.hidden && document.hasFocus())
    } catch {
      this.gamepad.poll([])
    }
    if (frozen) {
      this.repeatCode = undefined
      if (this.gamepad.anyPressed) this.phone?.handleModalPad(this.gamepad)
      return
    }
    const modal = this.machine?.active || this.shop?.active || this.openMessage !== null
    const seen = new Set<string>()
    const dispatch = (code: string) => {
      if (!code || seen.has(code)) return
      seen.add(code)
      this.action(code, undefined, 'gamepad')
    }
    const waitingForOptionsKey = this.screen === 'options' && this.optionsWaiting >= 0
    for (const action of [
      'left',
      'right',
      'up',
      'down',
      'jump',
      'fire',
      'next',
      'map',
      'confirm',
      'back',
    ] as PadAction[]) {
      if (!this.gamepad.wasPressed(action)) continue
      if (this.phone?.frozen()) return
      if (waitingForOptionsKey) {
        if (action === 'back') dispatch('Escape')
        continue
      }
      if (modal) dispatch(padCode(action))
      else if (this.screen === 'none' && !this.dialogMode) {
        if (action === 'map') this.toggleMap()
        else if (action === 'back') this.openExit()
        else if (action === 'next') dispatch('WeaponNext')
      } else {
        dispatch(padCode(action))
      }
    }
  }

  private overlayText(
    ctx: CanvasRenderingContext2D,
    text: string,
    x: number,
    y: number,
    size: number,
    options: {
      family?: string
      color?: string
      align?: 'left' | 'center' | 'right'
      shadow?: number
      shadowColor?: string
    } = {},
  ) {
    drawText(ctx, text, x, y, {
      family: options.family ?? UI_FONT,
      size,
      color: options.color ?? '#ffffff',
      align: options.align ?? 'left',
      shadow: options.shadow ?? 1,
      shadowColor: options.shadowColor ?? '#000000',
      lineHeight: size + 2,
    })
  }

  private gameSource(key: string) {
    if (!this.textures.exists(key)) return null
    const source = this.textures.get(key).getSourceImage()
    return source instanceof HTMLImageElement || source instanceof HTMLCanvasElement ? source : null
  }

  private drawGameFrame(
    ctx: CanvasRenderingContext2D,
    key: string,
    frame: number,
    x: number,
    y: number,
    width: number,
    height: number,
  ) {
    const source = this.gameSource(key)
    if (!source) return
    const columns = Math.max(1, Math.floor(source.width / width))
    drawSheetFrame(ctx, source as HTMLImageElement, width, height, x, y, { frame, columns })
  }

  private drawTexture(ctx: CanvasRenderingContext2D, key: string, x: number, y: number) {
    const source = this.gameSource(key)
    if (!source) return
    ctx.drawImage(source, 0, 0, source.width, source.height, x, y, source.width, source.height)
  }

  private drawClip(
    ctx: CanvasRenderingContext2D,
    key: string,
    player: TimelinePlayer,
    x: number,
    bottom: number,
  ) {
    const world: World | undefined = this.cache.json.get('world')
    const clip = world?.clips[key]
    if (!clip) return
    this.drawGameFrame(ctx, key, player.frame, x, bottom - clip.height, clip.width, clip.height)
  }

  private drawMenuFooter(ctx: CanvasRenderingContext2D) {
    const credit = document.querySelector<HTMLAnchorElement>('#copyright')
    if (!credit) return
    ctx.fillStyle = '#000000'
    ctx.fillRect(144, 582, 512, 18)
    ctx.fillStyle = '#ffffff'
    ctx.font = `bold 12px "${UI_FONT}", Arial, sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(credit.textContent ?? '', 400, 591)
    ctx.textAlign = 'left'
    ctx.textBaseline = 'alphabetic'
  }

  private redrawOverlay() {
    document.documentElement.dataset.textEntry = String(
      (this.screen === 'scores' && this.scoreState === 'entering') ||
        (this.screen === 'options' && this.optionsWaiting >= 0) ||
        (this.screen === 'profiles' && this.profileMode === 'add'),
    )
    if (this.screen === 'none' || this.screen === 'gameover') return
    const ctx = this.uiTexture.context
    ctx.clearRect(0, 0, 800, 600)
    switch (this.screen) {
      case 'title':
        this.drawTitle(ctx)
        break
      case 'menu':
        this.drawMainMenu(ctx)
        break
      case 'episodes':
        this.drawEpisodes(ctx)
        break
      case 'scores':
        this.drawScores(ctx)
        break
      case 'options':
        this.drawOptions(ctx)
        break
      case 'profiles':
        this.drawProfiles(ctx)
        break
      case 'help':
        this.drawHelp(ctx)
        break
      case 'credits':
        this.drawCredits(ctx)
        break
      case 'completed':
        this.drawCompleted(ctx)
        break
      case 'ending':
        this.drawEnding(ctx)
        break
      case 'exit':
        this.drawExitMenu(ctx)
        break
      case 'map':
        this.drawMap(ctx)
        break
    }
    this.uiTexture.refresh()
    this.drawnCursorFrame = this.activeCursorFrame() ?? 0
    this.overlayDirty = false
  }

  private background(ctx: CanvasRenderingContext2D, url: string | null) {
    const img = image(url)
    if (img) {
      ctx.drawImage(img, 0, 0, 800, 600)
      return
    }
    ctx.fillStyle = '#000000'
    ctx.fillRect(0, 0, 800, 600)
  }

  private continuePrompt(strings: Record<string, string>) {
    return touchEnabled ? 'Tap to continue' : strings.AnyKey ?? 'Press any key to continue'
  }

  private drawTitle(ctx: CanvasRenderingContext2D) {
    this.background(ctx, UI.title)
    const strings = this.strings()
    const prompt = this.continuePrompt(strings)
    this.overlayText(ctx, prompt, centered(measureText(ctx, prompt, 18)) - 2, 528, 18, {
      shadow: 2,
    })
    this.overlayText(ctx, 'v.1.40', 739, 569, 12, { shadow: 1 })
  }

  private drawMainMenu(ctx: CanvasRenderingContext2D) {
    this.background(ctx, UI.menu)
    const strings = this.strings()
    if (this.menuLoadMode) {
      this.game.canvas.dataset.menuLoad = 'true'
      const title = strings.ExitMenu_Load ?? 'Load the game'
      const world: World = this.cache.json.get('world')
      this.overlayText(ctx, title, 400, 230, 32, { align: 'center', shadow: 1 })
      for (let slot = 1; slot <= SAVE_SLOTS; slot++) {
        const label = `${slot}. ${slotLabel(slot, world.episodes, this.profile) || '.....'}`
        this.overlayText(ctx, label, 250, 300 + (slot - 1) * 35, 20, { shadow: 1 })
      }
      if (this.menuError) {
        this.overlayText(ctx, this.menuError, 400, 580, 18, {
          align: 'center',
          shadow: 1,
          color: '#ffb0b0',
        })
      } else {
        this.overlayText(ctx, strings.Help_Esc ?? 'ESCAPE - exit.', 400, 580, 18, {
          align: 'center',
          shadow: 1,
        })
      }
      this.drawGameFrame(
        ctx,
        'ArrowRight',
        this.activeCursorFrame() ?? 0,
        250 - 80,
        this.menuSelection * 35 + 258,
        80,
        64,
      )
      return
    }
    delete this.game.canvas.dataset.menuLoad
    const entries = [
      'Menu_Begin',
      'Menu_Load',
      'Menu_Score',
      'Menu_Options',
      'Menu_Help',
      'Menu_Credits',
      'Menu_Profile',
      'Menu_ExitGame',
    ]
    const greeting = deluxeText(strings, 'Menu_Greeting', 'Hello, %s!')
    if (greeting.includes('%s'))
      this.overlayText(ctx, formatText(greeting, activeProfile()), 40, 42, 16, {
        color: '#ffff00',
        shadow: 1,
      })
    entries.forEach((entry, i) => {
      this.overlayText(ctx, deluxeText(strings, entry, entry), 300, 290 + i * 32, 30, {
        family: 'Zepplin',
        color: '#ffff00',
        shadow: 1,
      })
    })
    this.drawGameFrame(
      ctx,
      'ArrowRight',
      this.activeCursorFrame() ?? 0,
      300 - 80,
      290 + this.menuSelection * 32 - 36,
      80,
      64,
    )
    this.drawMenuFooter(ctx)
  }

  private episodeStatus(index: number) {
    if (!this.canStartEpisode(index)) return 'locked'
    return this.progress.isCompleted(this.assets.plan.world.episodes[index].name) ? 'completed' : 'open'
  }

  private drawEpisodes(ctx: CanvasRenderingContext2D) {
    this.background(ctx, UI.menu)
    const world: World = this.cache.json.get('world')
    const strings = this.strings()
    if (this.episodeHeroStep) {
      delete this.game.canvas.dataset.episodeStatus
      const title = strings.Character_Select ?? 'Select your hero'
      this.overlayText(ctx, title, 400, 560, 26, { align: 'center', shadow: 2 })
      const p1 = image(UI.portrait1)
      const p2 = image(UI.portrait2)
      if (p1) ctx.drawImage(p1, 200, 300, 150, 150)
      if (p2) ctx.drawImage(p2, 450, 300, 150, 150)
      this.drawGameFrame(
        ctx,
        'ArrowUp',
        this.activeCursorFrame() ?? 0,
        this.episodeHero * 250 + 230,
        450,
        80,
        80,
      )
      return
    }
    this.overlayText(ctx, strings.Episode_Select ?? 'Select episode to play', 120, 500, 26, {
      shadow: 1,
    })
    const colors = { locked: '#808080', completed: '#ffff00', open: '#00ff00' }
    world.episodes.forEach((episode, i) => {
      this.overlayText(ctx, episodeTitle(episode), 450, 50 + i * 20, 18, {
        color: colors[this.episodeStatus(i)],
        shadow: 1,
      })
    })
    this.overlayText(ctx, strings.Back ?? 'Back to main menu', 450, 50 + world.episodes.length * 20, 18, {
      color: '#ff8aff',
      shadow: 1,
    })
    if (this.episodeSelection < world.episodes.length) {
      const selected = world.episodes[this.episodeSelection]
      const state = this.episodeStatus(this.episodeSelection)
      const locked = state === 'locked'
      this.game.canvas.dataset.episodeStatus = state
      const status = locked
        ? (strings.Episode_Prev ?? 'You have to complete\n previous episode').replaceAll('\\n', '\n')
        : state === 'completed'
          ? strings.Episode_OK ?? 'Completed!'
          : ''
      if (status) {
        this.overlayText(ctx, status, 120, 542, 20, {
          color: locked ? '#ffffff' : '#ffff00',
          shadow: 1,
        })
      }
      const img = image(previewUrl(selected.name))
      if (img) ctx.drawImage(img, 100, 250, 240, 180)
      const frame = image(UI.episodeframe)
      if (frame) ctx.drawImage(frame, 84, 234, 272, 212)
    } else {
      delete this.game.canvas.dataset.episodeStatus
    }
    this.drawGameFrame(
      ctx,
      'ArrowRight',
      this.activeCursorFrame() ?? 0,
      450 - 80,
      this.episodeSelection * 20 + 15,
      80,
      64,
    )
  }

  private drawScores(ctx: CanvasRenderingContext2D) {
    this.background(ctx, UI.score)
    const strings = this.strings()
    this.overlayText(ctx, strings.BestPlayers ?? 'Top Scores', 400, 80, 30, {
      align: 'center',
      shadow: 2,
    })
    this.scores.entries.forEach((entry, i) => {
      const y = 150 + i * 32
      const color =
        i === this.scoreHighlight ? '#ffffff' : i % 2 === 0 ? '#ffff00' : '#00ff00'
      const editing = i === this.scoreHighlight && this.scoreState === 'entering'
      const name = editing ? `${this.scoreTyped}_` : entry.name
      const score = String(entry.score)
      this.overlayText(ctx, name, 100, y + 3, 24, { color, shadow: 2 })
      const width = measureText(ctx, score, 24)
      this.overlayText(ctx, score, 700 - width, y, 24, { color, shadow: 2 })
    })
    if (this.scoreState === 'showing') {
      this.overlayText(ctx, this.continuePrompt(strings), 400, 570, 20, {
        align: 'center',
        shadow: 2,
      })
    }
  }

  private drawProfiles(ctx: CanvasRenderingContext2D) {
    this.background(ctx, UI.menu)
    const strings = this.strings()
    ctx.fillStyle = 'rgba(0, 0, 0, 0.62)'
    ctx.fillRect(120, 70, 560, 460)
    const title =
      this.profileMode === 'add'
        ? deluxeText(strings, 'Profile_Add_Text', 'Enter player name')
        : this.profileMode === 'delete'
          ? deluxeText(strings, 'Profile_Delete_Text', 'Choose a player to delete')
          : deluxeText(strings, 'Profile_Select_Text', 'Choose a player')
    this.overlayText(ctx, title, 400, 120, 28, { align: 'center', color: '#ffff00', shadow: 1 })
    if (this.profileMode === 'add') {
      const name = this.profileName || '_'
      this.overlayText(ctx, name, 400, 270, 32, { align: 'center', color: '#ffffff', shadow: 1 })
      if (this.profileError)
        this.overlayText(ctx, this.profileError, 400, 330, 18, {
          align: 'center',
          color: '#ffb0b0',
          shadow: 1,
        })
      this.overlayText(ctx, 'Enter to confirm   Esc to cancel', 400, 510, 16, {
        align: 'center',
        color: '#d3b994',
        shadow: 1,
      })
      return
    }
    const rows = this.profileRows()
    const arrow = image(UI.arrowRight)
    rows.forEach((name, i) => {
      const y = 185 + i * 40
      const selected = i === this.profileSelection
      this.overlayText(ctx, this.profilenameLabel(name), 400, y, 26, {
        align: 'center',
        color: selected ? '#ffff00' : '#ffffff',
        shadow: 1,
      })
      if (selected && arrow) ctx.drawImage(arrow, 190, y - 20, 24, 24)
    })
    if (this.profileError)
      this.overlayText(ctx, this.profileError, 400, 510, 16, {
        align: 'center',
        color: '#ffb0b0',
        shadow: 1,
      })
  }

  private drawOptions(ctx: CanvasRenderingContext2D) {
    this.background(ctx, UI.menu)
    const strings = this.strings()
    const data = this.settings.data
    const valueOf = (index: number): string | null => {
      if (index === 0) return `${data.musicVolume} %`
      if (index === 1) return `${data.soundVolume} %`
      if (index === 2) return deluxeText(strings, DETAIL_NAMES[data.detail], '')
      if (index === 3) return deluxeText(strings, data.parentMode ? 'Child_ON' : 'Child_OFF', '')
      if (index === 4)
        return deluxeText(strings, data.gamepad ? 'GamePadOn' : 'GamePadOff', '')
      if (index === 14) return data.mouse ? 'On' : 'Off'
      if (index === 15) return data.showMonsterHP ? 'On' : 'Off'
      if (index === 16) return null
      const action = KEY_ROWS[index - 5]
      const code = data.keys[action]
      return code ? (KEY_NAMES[code] ?? '.....') : '.....'
    }
    OPTION_ROWS.forEach(([label, color], i) => {
      const y = 108 + i * OPTION_STEP
      const text = deluxeText(strings, label, label)
      const value = valueOf(i)
      const valueColor = i >= 5 && i <= 13 ? '#ffffff' : color
      const width = measureText(ctx, text, 21)
      this.overlayText(ctx, text, 560 - width, y, 21, { color, shadow: 1 })
      if (value !== null)
        this.overlayText(ctx, value, 640, y, 21, { color: valueColor, shadow: 1 })
    })
    if (this.optionsSelection === 4) {
      const help1 = 'Stick / D-pad: move   A: jump / OK   X / RT: fire   Y / LB / RB: weapon'
      const help2 = 'View / Select: map   B / Start: back / pause'
      this.overlayText(ctx, help1, 400, 548, 18, { align: 'center', shadow: 1 })
      this.overlayText(ctx, help2, 400, 570, 18, { align: 'center', shadow: 1 })
    } else {
      const key = `${OPTION_ROWS[this.optionsSelection][0]}_TXT`
      this.overlayText(ctx, deluxeText(strings, key, ''), 400, 570, 18, {
        align: 'center',
        shadow: 1,
      })
    }
    const arrow = this.optionsWaiting >= 0 ? 'ArrowRight' : 'ArrowLeft'
    this.drawGameFrame(
      ctx,
      arrow,
      this.activeCursorFrame() ?? 0,
      560,
      this.optionsSelection * OPTION_STEP + 72,
      80,
      64,
    )
  }

  private drawHelp(ctx: CanvasRenderingContext2D) {
    this.background(ctx, UI.howtoplay)
    const strings = this.strings()
    const page = this.helpPage
    const content = HELP_TEXTS[page] ?? ''
    const shadowed = stripColorTags(content)
    this.overlayText(ctx, shadowed, 51, 51, 21, {
      family: 'Zepplin',
      color: '#808000',
      shadow: 0,
    })
    this.overlayText(ctx, content, 50, 50, 21, {
      family: 'Zepplin',
      color: '#ffff00',
      shadow: 0,
    })
    this.overlayText(
      ctx,
      formatText(strings.Help_Page ?? 'Page %d/%d', page + 1, 9),
      680,
      20,
      20,
      { family: 'Zepplin', color: '#00ff00', shadow: 0 },
    )
    const parts: string[] = []
    if (page !== 0) parts.push(`${strings.Help_Prev ?? ''}    `)
    if (page !== 8) parts.push(strings.Help_Next ?? '')
    parts.push(`    ${strings.Help_Esc ?? ''}`)
    this.overlayText(ctx, touchEnabled ? 'Tap the arrows to turn the page' : parts.join(''), 400, 580, 18, {
      family: 'Zepplin',
      color: '#ffffff',
      align: 'center',
      shadow: 0,
    })
    if (page === 0) {
      const img = image(UI.help1)
      if (img) ctx.drawImage(img, 200, 200, 356, 145)
    } else if (page === 1 || page === 2) {
      this.drawClip(
        ctx,
        page === 1 ? 'Dwarf1' : 'Dwarf2',
        this.helpHeroes[page - 1].player,
        100,
        200,
      )
    } else if (page === 3) {
      this.drawTexture(ctx, 'ItemPin', 50, 100)
      this.drawTexture(ctx, 'ItemBowl', 50, 280)
    } else if (page === 4) {
      this.drawTexture(ctx, 'WeaponHammer', 50, 70)
      this.drawTexture(ctx, 'ItemCompass', 50, 200)
      this.drawTexture(ctx, 'ItemMap', 50, 330)
    } else if (page === 5) {
      this.drawTexture(ctx, 'Ring1', 50, 70)
      this.drawTexture(ctx, 'Ring2', 50, 200)
      this.drawTexture(ctx, 'Ring3', 50, 330)
    } else if (page === 6) {
      this.drawTexture(ctx, 'Ring4', 50, 70)
      this.drawTexture(ctx, 'Ring5', 50, 200)
    } else if (page === 7) {
      const img = image(UI.help8)
      if (img) ctx.drawImage(img, 50, 200, 190, 160)
      this.drawGameFrame(ctx, 'Teleport', this.helpTeleport.frame, 50, 400, 192, 128)
    } else if (page === 8) {
      const img = image(UI.help9)
      if (img) ctx.drawImage(img, 50, 200, 354, 228)
      for (let i = 0; i < 7; i++) {
        this.drawGameFrame(ctx, 'KeyMain', this.helpKeyPlayer.frame, 50 + i * 40, 100, 32, 48)
      }
    }
    this.drawClip(ctx, 'Trader', this.helpTrader, 400, 547)
  }

  private drawCredits(ctx: CanvasRenderingContext2D) {
    this.background(ctx, UI.credits)
    this.overlayText(ctx, stripColorTags(CREDITS_TEXT), 101, 101, 20, {
      color: '#000000',
      shadow: 0,
    })
    this.overlayText(ctx, CREDITS_TEXT, 100, 100, 20, {
      color: '#ffffff',
      shadow: 0,
    })
  }

  private drawCompleted(ctx: CanvasRenderingContext2D) {
    this.background(ctx, UI.score)
    const strings = this.strings()
    const stats = this.completionStats
    const img = image(previewUrl(this.episode.name))
    if (img) ctx.drawImage(img, 475, 275, 240, 180)
    const frame = image(UI.episodeframe)
    if (frame) ctx.drawImage(frame, 459, 259, 272, 212)
    this.drawClip(ctx, this.completedTraderKey(), this.completedTrader, 380, 460)
    if (!stats) return
    const lines = [
      strings.Completed1 ?? '',
      formatText(strings.Completed2 ?? '', stats.episodeTitle),
      formatText(
        strings.Completed3 ?? '',
        Math.trunc(stats.seconds / 3600),
        Math.trunc((stats.seconds % 3600) / 60),
      ),
      formatText(strings.Completed4 ?? '', stats.itemsCollected, stats.itemsTotal),
    ]
    if (stats.secretsTotal !== 0)
      lines.push(formatText(strings.Completed5 ?? '', stats.secretsCollected, stats.secretsTotal))
    if (stats.moneyBet !== 0 || stats.moneyWon !== 0)
      lines.push(formatText(strings.Completed6 ?? '', stats.moneyBet, stats.moneyWon))
    lines.push(formatText(strings.Completed7 ?? '', stats.score))
    lines.forEach((line, i) => {
      this.overlayText(ctx, line, 100, 160 + i * 40, 20, { color: '#ffffff', shadow: 0 })
    })
    this.overlayText(ctx, this.continuePrompt(strings), 400, 570, 20, {
      align: 'center',
      shadow: 2,
    })
  }

  private drawEnding(ctx: CanvasRenderingContext2D) {
    this.background(ctx, UI.theend)
    const strings = this.strings()
    const lines = ['HappyEnd1', 'HappyEnd2', 'HappyEnd3', 'HappyEnd4']
    lines.forEach((key, i) => {
      this.overlayText(ctx, strings[key] ?? '', 50, 50 + i * 50, 28, {
        color: '#0080ff',
        shadow: 1,
        shadowColor: '#000000',
      })
    })
    this.overlayText(ctx, this.continuePrompt(strings), 400, 595, 18, {
      align: 'center',
      shadow: 0,
    })
    this.drawClip(ctx, 'Trader', this.endingTrader, 250, 583)
    this.drawClip(ctx, this.inv.name, this.endingHero, 330, 583)
    const particles = this.gameSource('particles')
    if (!particles) return
    for (const spark of this.sparks) {
      const column = spark.type >= 4 ? spark.frame * 5 - 5 : (spark.frame + 2) * 5
      const row = spark.type >= 4 ? spark.type * 5 - 5 : spark.type * 5 + 10
      ctx.drawImage(particles, column, row, 5, 5, Math.trunc(spark.x), Math.trunc(spark.y), 5, 5)
    }
  }

  private drawExitMenu(ctx: CanvasRenderingContext2D) {
    const parchment = this.gameSource('message')
    const left = Math.trunc((800 - 356) / 2)
    if (parchment) ctx.drawImage(parchment, 0, 0, 356, 495, left, 0, 356, 495)
    const strings = this.strings()
    CLASSIC_PAUSE.forEach(([, key], i) => {
      this.overlayText(ctx, strings[key] ?? key, left + 80, 150 + i * 50, 28, {
        family: 'Zepplin',
        color: '#af7000',
        shadow: 0,
      })
    })
    this.drawGameFrame(
      ctx,
      'ArrowRight',
      this.activeCursorFrame() ?? 0,
      left + 80 - 80,
      this.pauseIndex(CLASSIC_PAUSE) * 50 + 108,
      80,
      64,
    )
  }

  private visibleMapRooms() {
    const [left, top, right, bottom] = this.episodeMap.border
    const showAll = this.inv.owned.has('ItemMap')
    const showKeys = this.inv.owned.has('ItemCompass')
    const showPortals = this.inv.owned.has('ItemPendant')
    const rooms: MapRoom[] = []
    for (let row = top; row < bottom; row++) {
      for (let column = left; column < right; column++) {
        const id = column + row * 80
        const visited = this.visited.has(id)
        if (!visited && !showAll) continue
        const walls = this.episodeMap.at(column, row)
        if (!(walls & WorldCell.Exists)) continue
        const key = showKeys && this.roomHasKey(id)
        const portal = showPortals && this.roomHasPortal(id)
        const artifact = !!this.episode.rooms[id]?.hiddenItems?.length
        rooms.push({ column, row, walls, visited, key, portal, artifact })
      }
    }
    return rooms
  }

  private roomHasKey(id: number) {
    return !!this.episode.rooms[id]?.items.some((item) => item.name === 'KeyMain' && !this.picked.has(item))
  }

  private roomHasPortal(id: number) {
    return this.episode.portals.some((portal) => portal.room === id && portal.kind !== 3)
  }

  private drawMap(ctx: CanvasRenderingContext2D) {
    const strings = this.strings()
    const map = image(UI.gamemap)
    if (map) ctx.drawImage(map, 0, 0, 800, 500)
    const totalRooms = Object.keys(this.episode.rooms).length
    const puzzle = totalRooms === 0 ? 0 : Math.min(100, Math.floor((this.visited.size * 100) / totalRooms))
    const labels = [
      `${deluxeText(strings, 'MapMap', 'Map')}: ${episodeTitle(this.episode)}`,
      `Position: ${this.hero.room % 80},${Math.floor(this.hero.room / 80)}`,
      formatText(strings.MapKeys ?? 'Keys: %d / %d', this.found, this.episode.keys),
      formatText(strings.MapScore ?? 'Score: %d', this.inv.score),
      formatText(deluxeText(strings, 'MapInfo', 'Puzzle solved %d%%'), puzzle),
      `${deluxeText(strings, 'MapArtefact', 'Artifacts')}: ${this.inv.secretGemsCollected} / ${this.secretsTotal}`,
    ]
    labels.forEach((text, i) => {
      this.overlayText(ctx, text, 100, 145 + i * 31, 18, {
        family: 'Zepplin',
        color: '#af7000',
        shadow: 0,
      })
    })
    const sheets = image(UI.cells)
    const [left, , right, bottom] = this.episodeMap.border
    const column = this.hero.room % 80
    const row = Math.floor(this.hero.room / 80)
    const originX = Math.trunc(((left - right) * 9 + 800) / 2)
    const pos = (c: number, r: number): [number, number] => [originX + (c - left) * 9, r * 9 + 120]
    const rooms = this.visibleMapRooms()
    const cell = (frame: number, x: number, y: number) => {
      if (sheets) ctx.drawImage(sheets, frame * 10, 0, 10, 10, x, y, 10, 10)
    }
    const openWalls: [number, number][] = [
      [WorldCell.WallLeft, 0],
      [WorldCell.WallRight, 1],
      [WorldCell.WallTop, 2],
      [WorldCell.WallBottom, 3],
    ]
    const closedWalls: [number, number][] = [
      [WorldCell.WallLeft, 4],
      [WorldCell.WallRight, 5],
      [WorldCell.WallTop, 6],
      [WorldCell.WallBottom, 7],
    ]
    for (const room of rooms) {
      // Preserve the original last-row clipping and draw shared walls last.
      if (room.row === bottom - 1) continue
      const [x, y] = pos(room.column, room.row)
      cell(room.visited ? 8 : 11, x, y)
      if (room.column === column && room.row === row) cell(9, x, y)
      if (room.key) cell(10, x, y)
      if (room.portal) cell(12, x, y)
      for (const [flag, frame] of openWalls) {
        if ((room.walls & flag) === 0) cell(frame, x, y)
      }
    }
    const mapX = image(UI.mapX)
    for (const room of rooms) {
      const [x, y] = pos(room.column, room.row)
      for (const [flag, frame] of closedWalls) {
        if ((room.walls & flag) !== 0) cell(frame, x, y)
      }
      if (room.artifact && mapX) ctx.drawImage(mapX, 0, 0, 18, 18, x, y, 9, 9)
    }
    const legend = [
      ['MapLegendCurrent', 9],
      ['MapLegendTeleports', 12],
      ['MapLegendKeys', 10],
      ['MapLegendDoor', 8],
    ] as const
    legend.forEach(([key, frame], i) => {
      const y = 438 + i * 24
      if (sheets) ctx.drawImage(sheets, frame * 10, 0, 10, 10, 548, y - 9, 10, 10)
      this.overlayText(ctx, deluxeText(strings, key, key), 566, y, 15, {
        family: 'Zepplin',
        color: '#af7000',
        shadow: 0,
      })
    })
    if (mapX) ctx.drawImage(mapX, 0, 0, 18, 18, 548, 534, 10, 10)
    this.overlayText(ctx, deluxeText(strings, 'ArtefactInfo', 'Show map to obtain artefact location'), 566, 543, 13, {
      family: 'Zepplin',
      color: '#af7000',
      shadow: 0,
    })
  }

  private drawGameOver() {
    const ctx = this.gameOverTexture.context
    ctx.clearRect(0, 0, 800, 544)
    const strings = this.strings()
    this.overlayText(ctx, strings.GameOver ?? 'Game Over', 400, 300, 54, {
      family: 'Zepplin',
      align: 'center',
      shadow: 0,
    })
    this.overlayText(ctx, this.continuePrompt(strings), 400, 350, 28, {
      family: 'Zepplin',
      align: 'center',
      shadow: 0,
    })
    this.gameOverTexture.refresh()
    this.gameOverImage.setVisible(true)
  }

  private updateEnding() {
    this.endingTicks++
    if (this.endingTicks % 100 === 0 && this.rockets.length < 8) {
      const angle = ((randomInt() % 60) + 240) * (Math.PI / 180)
      const speed = (randomInt() % 5) + 5
      this.rockets.push({
        fuse: (randomInt() % 50) + 300,
        type: (randomInt() % 3) + 4,
        x: (randomInt() % 400) + 200,
        y: 400,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        burn: Math.trunc(speed),
      })
    }
    this.rockets = this.rockets.filter((rocket) => {
      rocket.fuse -= rocket.burn
      if (rocket.fuse < 1) {
        this.sparks = this.sparks.slice(200)
        for (let i = 0; i < 200; i++) {
          const spark = this.spawnSpark(Math.trunc(rocket.x), Math.trunc(rocket.y), rocket.type)
          if (spark) {
            const angle = (randomInt() % 360) * (Math.PI / 180)
            const force = ((randomInt() % 700) + 100) * 0.005
            spark.vx = Math.cos(angle) * force
            spark.vy = Math.sin(angle) * force
          }
        }
        return false
      }
      rocket.x += rocket.vx
      rocket.y += rocket.vy
      if (rocket.fuse > 30) {
        for (let i = 0; i < 2; i++) {
          const spark = this.spawnSpark(
            Math.trunc((randomInt() % 10) - 5 + rocket.x),
            Math.trunc((randomInt() % 10) - 5 + rocket.y),
            rocket.type - 3,
          )
          if (spark) {
            spark.vx = rocket.vx * 0.5
            spark.vy = rocket.vy * 0.5
          }
        }
      }
      return true
    })
    this.sparks = this.sparks.filter((spark) => {
      spark.x += spark.vx
      spark.y += spark.vy
      if (spark.type >= 4 && (this.endingTicks & 15) === 0) spark.vy += 1
      spark.counter--
      if (spark.counter === 0) {
        spark.counter = spark.type >= 4 ? 5 : 2
        spark.frame++
      }
      return spark.frame <= 20
    })
  }

  private spawnSpark(x: number, y: number, type: number) {
    if (this.sparks.length >= 500) return null
    const spark: Spark = { type, frame: 3, x, y, vx: 0, vy: 0, counter: 1 }
    this.sparks.push(spark)
    return spark
  }

  private advanceEnding() {
    this.endingClock += TICK_MS
    const now = this.endingClock
    this.endingHero.advance()
    if (this.endingNextIdle < now) {
      this.endingIdleIndex++
      this.endingNextIdle = now + (randomInt() % 3000) + 2000
      this.playTraderAsk(this.endingTrader, this.endingIdleIndex)
    } else {
      this.endingTrader.advance()
    }
    this.updateEnding()
    this.overlayDirty = true
  }

  private showHud() {
    // Full Screen hides the classic panel. Rebuild it when it next appears.
    this.hudStale = !this.hud.visible
    if (this.hudStale) return
    this.hud.removeAll(true)
    const digits = (x: number, y: number, n: number) =>
      Array.from(String(n), (digit, i) => {
        this.hud.add(this.add.image(x + i * 11, y, 'digits', Number(digit)).setOrigin(0))
      })
    this.hudHeart = this.add.image(90, 550, 'heart').setOrigin(0)
    this.hud.add(this.hudHeart)
    this.drawHeart()
    digits(112, 566, this.inv.lives)
    digits(612, 556, this.inv.score)
    const belt = this.inv.belt
    belt.slots.forEach((s, i) => {
      if (!s) return
      const x = 276 + i * 55
      this.hud.add(this.add.image(x, 546, s.name + 'Icon').setOrigin(0))
      if (i === belt.current) this.hud.add(this.add.image(x, 546, 'select').setOrigin(0))
      if (!this.unlimited(s))
        Array.from(
          String(s.item ? Math.trunc(s.remaining / 60) : Math.min(1000, Math.max(0, s.remaining))),
          (n, k) => {
            this.hud.add(this.add.image(x + 2 + k * 9, 577, 'smallDigits', Number(n)).setOrigin(0))
          },
        )
    })
    const id = this.hero.room
    const column = id % 80
    const row = Math.floor(id / 80)
    const inside = (c: number, r: number) => c >= 0 && c < 80 && r >= 0 && r < 40
    const visited = (c: number, r: number) => inside(c, r) && this.visited.has(c + r * 80)
    const showAll = this.inv.owned.has('ItemMap')
    const showKeys = this.inv.owned.has('ItemCompass')
    const showTeleports = this.inv.owned.has('ItemPendant')
    const cells = image(UI.cells)
    if (this.textures.exists('hud-map')) this.textures.remove('hud-map')
    const map = this.textures.createCanvas('hud-map', 91, 46)!
    const ctx = map.context
    ctx.imageSmoothingEnabled = false
    const picture = (frame: number, x: number, y: number) => {
      if (cells) ctx.drawImage(cells, frame * 10, 0, 10, 10, x, y, 10, 10)
    }
    const openWalls: [number, number][] = [
      [WorldCell.WallLeft, 0],
      [WorldCell.WallRight, 1],
      [WorldCell.WallTop, 2],
      [WorldCell.WallBottom, 3],
    ]
    const closedWalls: [number, number][] = [
      [WorldCell.WallLeft, 4],
      [WorldCell.WallRight, 5],
      [WorldCell.WallTop, 6],
      [WorldCell.WallBottom, 7],
    ]
    for (let j = 0; j < 5; j++) {
      for (let i = 0; i < 10; i++) {
        const c = column - 5 + i
        const r = row - 2 + j
        if (!inside(c, r)) continue
        const flags = this.episodeMap.at(c, r)
        if (!(flags & WorldCell.Exists)) continue
        const realVisit = visited(c, r)
        const seen = realVisit || visited(i, j)
        if (!seen && !showAll) continue
        const x = i * 9
        const y = j * 9
        picture(realVisit ? 8 : 11, x, y)
        if (c === column && r === row) picture(9, x, y)
        if (showKeys && this.roomHasKey(c + r * 80)) picture(10, x, y)
        if (showTeleports && this.roomHasPortal(c + r * 80)) picture(12, x, y)
        for (const [flag, frame] of openWalls) {
          if ((flags & flag) === 0) picture(frame, x, y)
        }
      }
    }
    for (let j = 0; j < 5; j++) {
      for (let i = 0; i < 10; i++) {
        const c = column - 5 + i
        const r = row - 2 + j
        if (!inside(c, r)) continue
        const flags = this.episodeMap.at(c, r)
        if (!(flags & WorldCell.Exists)) continue
        if (!showAll && !visited(c, r)) continue
        const x = i * 9
        const y = j * 9
        for (const [flag, frame] of closedWalls) {
          if ((flags & flag) !== 0) picture(frame, x, y)
        }
      }
    }
    map.refresh()
    this.hud.add(this.add.image(165, 545, 'hud-map').setOrigin(0))
  }

  private unlimited(slot: { name: string; item: boolean }) {
    if (slot.item) return false
    const world: World | undefined = this.cache.json.get('world')
    return !!world?.arsenal[slot.name]?.levels[0]?.unlimited
  }

  private drawHeart() {
    if (!this.hudHeart) return
    const fill = Phaser.Math.Clamp(
      Math.trunc((this.displayedHp * 41) / this.inv.maxHp),
      0,
      41,
    )
    if (fill <= 0) {
      this.hudHeart.setVisible(false)
      return
    }
    this.hudHeart.setVisible(true).setCrop(0, 41 - fill, 50, fill)
  }

  private updateHud() {
    const hp = Math.max(0, Math.trunc(this.inv.hp))
    if (hp < this.displayedHp) this.displayedHp--
    if (this.displayedHp < hp) this.displayedHp++
    this.drawHeart()
  }

  private sampleAudio(): SampleAudio {
    return {
      soundVolume: () => this.settings.data.soundVolume,
      musicVolume: () => this.settings.data.musicVolume,
      play: (name, volume, pan) => this.playSample(name, volume, pan),
    }
  }

  private sampleFile(name: string) {
    const world: World | undefined = this.cache.json.get('world')
    const id = name.toLowerCase()
    const file = world?.samples?.[id]
    return file && world?.assets?.[file] ? { id, file } : null
  }

  private playSample(name: string, volume = 100, pan = 0) {
    const world: World | undefined = this.cache.json.get('world')
    if (this.settings.data.parentMode && isTerrificSample(world, name)) return
    const sample = this.sampleFile(name)
    if (!sample || !this.cache.audio.exists(sample.id)) return
    const setting = this.settings.data.soundVolume
    if (setting <= 0 || volume <= 0) return
    const level = Math.min(volume, setting) / setting
    const position = Math.max(-1, Math.min(1, pan / 100))
    playSound(this, undefined, sample.id, { volume: level, pan: position })
  }

  private enterRoomEffects(id: number) {
    const room = this.episode.rooms[id]
    if (!room) return
    this.visited.add(id)
    if (!this.atTitle) this.lifetime.visitRoom()
    this.lighting.setRoom(room)
    this.paintRoom(room, this.found >= this.episode.keys ? this.episode.opened : undefined)
    this.combat.effects?.setRoom(room)
    this.ambient.enterScreen(String(id), room.sounds, room.links)
  }

  private showRoom() {
    this.combat.leave()
    for (const { sprite } of this.scrollSprites) sprite.destroy()
    this.scrollSprites = []
    this.objects.removeAll(true)
    this.pickups.clear()
    this.arrows.clear()
    this.itemSprites.clear()
    const id = this.hero.room
    this.visited.add(id)
    // Changing the room origin must not count as lift motion on the next tick.
    for (const lift of this.lifts) lift.project(id)
    const room = this.episode.rooms[id]
    this.enterRoomEffects(id)
    if (this.textures.exists('scroll')) {
      for (const message of room.messages) {
        if (!messageActive(message)) continue
        const sprite = this.add
          .image(message.x - 24, message.y - 60, 'scroll')
          .setOrigin(0)
          .setDepth(-5.625)
        this.scrollSprites.push({ message, sprite })
      }
    }
    this.updateScrollSprites()
    for (const item of room.items) {
      if (this.picked.has(item)) continue
      const sprite = this.add
        .sprite(item.x, item.y, item.name, itemAnimatorFrame(this.itemAnimator(item.name)))
      this.itemSprites.set(item, sprite)
      this.placeItem(room, item, sprite)
      if (item.name.startsWith('Arrow')) this.arrows.set(item, sprite)
      this.objects.add(sprite)
      if (!item.name.startsWith('Arrow') && item.name !== 'Teleport') this.pickups.set(item, sprite)
    }
    this.combat.enter(room.enemies, this.units, {
      effects: this.effectsLayer,
      projectiles: this.projectilesLayer,
      popups: this.popupsLayer,
    })
    this.combat.effects.setRoom(room)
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

  private placeItem(room: import('./world').Room, item: Item, sprite: Phaser.GameObjects.Sprite) {
    const { fly } = itemDefinition(this.world, item.name)
    const slot = item.slot ?? Math.max(0, room.items.indexOf(item))
    sprite.setPosition(Math.trunc(item.x), Math.trunc(item.y) - itemBob(this.frameCounter, slot, fly))
  }

  private tickItems() {
    const id = this.hero.room
    let scored = false
    for (const roomId of [...this.neighborIds(id), id]) {
      const room = this.episode.rooms[roomId]
      if (!room) continue
      const { removed, score, popups } = updateRoomItems(
        room,
        this.itemStates,
        this.picked,
        this.gameNow,
      )
      if (score) {
        this.inv.score += score
        scored = true
      }
      for (const popup of popups)
        this.combat.popups.add(popup.x, popup.y, popup.value)
      for (const item of removed) {
        const index = room.items.indexOf(item)
        if (index >= 0) room.items.splice(index, 1)
        this.itemStates.delete(item)
        if (roomId !== id) continue
        this.itemSprites.get(item)?.destroy()
        this.itemSprites.delete(item)
        this.pickups.delete(item)
        this.arrows.delete(item)
      }
      if (roomId === id) {
        for (const [item, sprite] of this.itemSprites) {
          if (!this.picked.has(item)) this.placeItem(room, item, sprite)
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
      this.gameNow,
    )
    for (const item of popped) {
      const sprite = this.add.sprite(
        item.x,
        item.y,
        item.name,
        itemAnimatorFrame(this.itemAnimator(item.name)),
      )
      this.itemSprites.set(item, sprite)
      this.placeItem(room, item, sprite)
      this.objects.add(sprite)
      if (!item.name.startsWith('Arrow') && item.name !== 'Teleport')
        this.pickups.set(item, sprite)
      if (/^(Diamond|Gem)/.test(item.name))
        playSound(this, undefined, item.name.replace(/^(Diamond|Gem)/, '') + 'Gem', {
          pan: positionalPan(item.x),
        })
    }
  }

  private collect() {
    const h = this.hero
    for (const [item, sprite] of this.pickups) {
      if (!inPickupBox(item, h, this.player.height)) continue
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
          this.paintRoom(this.episode.rooms[h.room], this.episode.opened)
      } else if (name.endsWith('Coin')) sound = 'GoldenCoins'
      else if (/^(Diamond|Gem)/.test(name)) sound = name.replace(/^(Diamond|Gem)/, '') + 'Gem'
      if (sound) playSound(this, undefined, sound, { pan: positionalPan(item.x) })
      const bonus = this.inv.has('Ring2') ? Math.trunc(item.score / 5) : 0
      this.inv.score += item.score
      this.combat.popups.add(Math.trunc(item.x), Math.trunc(item.y), item.score)
      if (bonus !== 0) {
        this.inv.score += bonus
        this.combat.popups.add(Math.trunc(item.x), Math.trunc(item.y), bonus)
      }
      if (item.secret) {
        this.inv.secretGemsCollected++
        this.lifetime.collect(true)
      } else if (countsTowardCollected(name)) {
        this.inv.itemsCollected++
        this.lifetime.collect(false)
      }
      this.picked.add(item)
      this.pickups.delete(item)
      this.itemSprites.delete(item)
      sprite.destroy()
      this.showHud()
    }
  }

  private sparkleItems() {
    const room = this.episode.rooms[this.hero.room]
    for (const item of room.items) {
      if (this.picked.has(item) || !this.itemSprites.has(item)) continue
      const point = itemSparklePoint(this.world, item, this.frameCounter)
      if (point) this.combat.effects.sparkle(point.x, point.y)
    }
  }

  private initItemAnimators() {
    this.itemAnimators.clear()
    const clips = new Map(
      Object.keys(this.world.clips).map((key) => [
        key.toLowerCase(),
        this.world.clips[key],
      ]),
    )
    for (const name of Object.keys(this.world.items ?? {})) {
      const clip = clips.get(name.toLowerCase())
      this.itemAnimators.set(
        name.toLowerCase(),
        createItemAnimator(clip?.timeline.goleft ?? []),
      )
    }
  }

  private itemAnimator(name: string) {
    const key = name.toLowerCase()
    let animator = this.itemAnimators.get(key)
    if (!animator) {
      const clipKey = Object.keys(this.world.clips).find(
        (clip) => clip.toLowerCase() === key,
      )
      animator = createItemAnimator(
        clipKey ? (this.world.clips[clipKey].timeline.goleft ?? []) : [],
      )
      this.itemAnimators.set(key, animator)
    }
    return animator
  }

  private advanceItemAnimations() {
    for (const animator of this.itemAnimators.values()) advanceItemAnimator(animator)
    for (const [item, sprite] of this.itemSprites) {
      sprite.setFrame(itemAnimatorFrame(this.itemAnimator(item.name)))
    }
  }

  private animationsHeld() {
    return (
      this.openMessage !== null ||
      this.dialogMode !== null ||
      this.screen === 'map' ||
      this.screen === 'exit'
    )
  }

  private syncAnimations(phoneFrozen = this.phone?.frozen() ?? false) {
    const paused = phoneFrozen || this.animationsHeld()
    if (paused === this.animationsPaused) return
    this.animationsPaused = paused
    if (paused) this.anims.pauseAll()
    else this.anims.resumeAll()
  }

  private updateOverlayLayers() {
    const pauseShade =
      this.screen === 'exit' ||
      this.dialogMode !== null ||
      this.openMessage !== null
    if (this.uiImage) {
      const overlayDepth =
        this.screen === 'exit' || this.screen === 'map' || this.openMessage !== null
          ? 90
          : 1000
      this.uiImage.setDepth(overlayDepth)
    }
    this.lighting?.setOverlayVisible(pauseShade)
    this.syncAnimations()
  }

  private updateTeleportItems() {
    const room = this.episode.rooms[this.hero.room]
    for (const item of room.items) {
      const event = itemAnimatorEvent(this.itemAnimator(item.name)).toLowerCase()
      if (event !== 'openteleport' && event !== 'closeteleport') continue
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
  }

  private availablePortal() {
    if (this.inv.hp <= 0 || this.gameNow < this.portalTime) return
    const h = this.hero
    const portals = this.episode.portals
    const p = portals.find(
      (t) => t.room === h.room && h.x >= t.x && h.x < t.x + 64 && h.y >= t.y && h.y < t.y + 64,
    )
    if (!p || (p.kind === 3 ? this.found < this.episode.keys : p.disabled)) return
    if (p.kind === 2) return p
    const dest = portals.find((t) => t.id === p.dest)
    if (dest && this.episode.rooms[dest.room]) return p
  }

  private teleport() {
    const p = this.availablePortal()
    if (!p || (p.kind !== 1 && !this.down('enter'))) return false
    const h = this.hero
    const portals = this.episode.portals
    if (p.kind === 2) {
      this.playSample('level.teleport', this.settings.data.musicVolume, 50)
      this.portalTime = this.gameNow + 5000
      this.assets.require(this.assets.plan.shop(), 'Loading shop', () => this.openShop())
      return false
    }
    const dest = portals.find((t) => t.id === p.dest)
    if (!dest || !this.episode.rooms[dest.room]) return false
    this.playSample('level.teleport', this.settings.data.musicVolume, 50)
    this.portalTime = this.gameNow + 5000
    Object.assign(h, {
      x: dest.x + 32,
      y: dest.y + 62,
      room: dest.room,
      riding: undefined,
    })
    return true
  }

  private openMessageOverlay(message: RoomMessage) {
    message.active = false
    const index = this.scrollSprites.findIndex((entry) => entry.message === message)
    if (index >= 0) {
      this.scrollSprites[index].sprite.destroy()
      this.scrollSprites.splice(index, 1)
    }
    this.openMessage = message.text
    this.game.canvas.dataset.message = 'open'
    this.updateOverlayLayers()
    this.drawMessageOverlay()
  }

  private closeMessageOverlay() {
    if (this.openMessage === null) return
    this.openMessage = null
    delete this.game.canvas.dataset.message
    const ctx = this.uiTexture.context
    ctx.clearRect(0, 0, 800, 600)
    this.uiTexture.refresh()
    if (this.screen === 'none') this.uiImage.setVisible(false)
    this.updateOverlayLayers()
  }

  private drawMessageOverlay() {
    if (this.openMessage === null) return
    const ctx = this.uiTexture.context
    ctx.clearRect(0, 0, 800, 600)
    const parchment = this.gameSource('message')
    const left = Math.trunc((800 - 356) / 2)
    if (parchment) ctx.drawImage(parchment, 0, 0, 356, 495, left, 0, 356, 495)
    drawText(ctx, this.openMessage, left + 64, 100, {
      family: 'Zepplin',
      size: 20,
      color: '#af7000',
      shadow: 0,
      lineHeight: 22,
    })
    drawText(ctx, 'P.S. Press fire to continue', left + 64, 400, {
      family: 'Zepplin',
      size: 16,
      color: '#af7000',
      shadow: 0,
      lineHeight: 18,
    })
    this.uiTexture.refresh()
    this.uiImage.setVisible(true)
  }

  private updateScrollSprites() {
    const bob = triangleWave(this.frameCounter)
    for (const { message, sprite } of this.scrollSprites) {
      sprite.setPosition(message.x - 24, message.y - 60 + bob)
    }
  }

  private lightRoom(room: import('./world').Room) {
    const h = this.hero
    this.lighting.addDynamicLight(h.x, h.y - 40, 100, playerLightColor(room), 1)
    for (const message of room.messages) {
      if (!messageActive(message)) continue
      this.lighting.addDynamicLight(
        message.x,
        message.y - 0x23 + triangleWave(this.frameCounter),
        0x50,
        0xffff00,
        1,
      )
    }
    this.lighting.render(this.gameNow)
  }

  private tick() {
    this.frameCounter++
    this.gameNow += 16
    this.lighting.tick()
    const h = this.hero
    this.ambientTime += 16
    const before = h.room
    for (const lift of this.lifts) {
      const { x, y } = lift.platform
      lift.move(h.room)
      if (h.riding === lift.platform) {
        h.x += lift.platform.x - x
        h.y += lift.platform.y - y
      }
    }
    this.advanceItemAnimations()
    h.platforms = this.lifts.map((l) => l.platform)
    this.updateTeleportItems()
    this.combat.advance()
    this.combat.updateCreatures()
    this.tickItems()
    const inWater = h.waterAt()
    if (inWater && !h.inWater)
      this.playSample('level.watersplash', this.settings.data.musicVolume, 50)
    h.inWater = inWater
    // Keep a doorway tap ahead of movement without skipping gravity or effect timers.
    const entering = this.phone?.held('enter')
    h.tick(
      entering ? 0 : +this.down('right') - +this.down('left'),
      !entering && this.down('jump'),
      entering ? 0 : +this.down('descend') - +this.down('up'),
      this.combat.strike,
    )
    if (before !== h.room) {
      this.assets.require(this.assets.plan.room(h.room), 'Loading room', () => this.showRoom())
    }
    if (this.assets.waiting || this.shop?.active) return
    const room = this.episode.rooms[h.room]
    const state = () =>
      [
        this.inv.hp,
        this.inv.score,
        this.inv.lives,
        ...this.inv.belt.slots.map((s) => (s?.item ? Math.trunc(s.remaining / 60) : s?.remaining)),
      ].join()
    const old = state()
    const weapon = this.inv.weapon
    this.combat.playerTurn(this.down('fire'))
    const block = reveal(room, h, { falling: h.falling, width: 20 })
    if (block) {
      const width = Math.max(1, block[5] || 1)
      const height = Math.max(1, block[6] || 1)
      for (let i = 0; i < 4; i++)
        this.combat.effects.explode(
          block[1] + (randomInt() % width),
          block[2] + (randomInt() % height),
        )
      this.playSample('level.blockshow', this.settings.data.musicVolume, 50)
      this.paintRoom(room, this.found >= this.episode.keys ? this.episode.opened : undefined)
      const centerX = block[1] + (block[5] || 0) / 2
      for (const [arrow, sprite] of [...this.arrows]) {
        if (arrow.name !== 'ArrowJump') continue
        if (Math.abs(arrow.x - centerX) >= 100 || Math.abs(arrow.y - block[2] - 100) >= 100)
          continue
        sprite.destroy()
        this.arrows.delete(arrow)
        this.itemSprites.delete(arrow)
        this.itemStates.delete(arrow)
        const index = room.items.indexOf(arrow)
        if (index >= 0) room.items.splice(index, 1)
      }
    }
    this.collect()
    this.combat.updateShots()
    this.combat.removeExpiredSummons()
    this.combat.updateEffects(this.frameCounter)
    const message = touchedMessage(this.episode.rooms[h.room].messages, h.x, h.y)
    if (message) {
      this.lighting.render(this.gameNow)
      this.openMessageOverlay(message)
      return
    }
    this.ambient.update(this.ambientTime)
    const beforeTeleport = h.room
    const teleported = this.teleport()
    if (beforeTeleport !== h.room) {
      this.assets.require(this.assets.plan.room(h.room), 'Loading room', () => this.showRoom())
      if (this.assets.waiting) return
    } else if (teleported) {
      this.enterRoomEffects(h.room)
    }
    if (this.shop?.active) return
    const current = this.episode.rooms[h.room]
    if (current.clear === 1 && this.combat.cleared && !this.victory) this.victory = 600
    if (this.victory && --this.victory === 0) {
      this.completeEpisode()
      return
    }
    this.sparkleItems()
    this.lightRoom(current)
    if (this.inv.hp <= 0) {
      this.handleDeath()
      this.stats.death(h.room)
      this.lifetime.death(this.inv.dwarf === 2 ? 2 : 1, this.inv.score, this.over)
    }
    this.combat.finish()
    if (old !== state() || weapon !== this.inv.weapon) this.showHud()
    if (this.over) return
  }

  private handleDeath() {
    if (this.inv.hp > 0) return
    if (this.inv.lives === 0) {
      this.over = true
      this.showScreen('gameover')
      return
    }
    this.inv.lives--
    this.inv.hp = this.inv.maxHp
    this.hero.revive()
  }

  private tickScreenStep() {
    this.uiTicks++
    this.screenTicks++
    this.cursorIdleTicks++
    this.tickScreenRepeat(TICK_MS)
    if (this.screen === 'none') return
    this.updateScreenCursor()
    if (this.screen === 'title') {
      if (this.titleWaitingForFireRelease && !this.down('fire'))
        this.titleWaitingForFireRelease = false
      return
    }
    if (
      this.screen === 'episodes' &&
      this.screenTicks - this.episodeConfirmTick >= EPISODE_CONFIRM_TICKS &&
      this.down('fire')
    )
      this.episodesKey(PAD_FIRE, 'keyboard')
    if (this.screen === 'help') {
      this.advanceHelp()
      if (this.screenTicks > 9 && this.helpPage < 8 && this.down('fire')) {
        this.helpPage++
        this.overlayDirty = true
      }
    } else if (this.screen === 'completed') this.advanceCompleted()
    else if (this.screen === 'ending') this.advanceEnding()
    if (this.screen === 'completed' && this.down('fire'))
      this.finishCompleted()
    else if (this.screen === 'ending' && this.endingTicks > 60 && this.down('fire'))
      this.openScores(this.completionStats?.score ?? 0)
    else if (this.screen === 'gameover' && this.screenTicks > 5 && this.down('fire'))
      this.openScores(this.inv.score, true)
    else if (
      this.screen === 'scores' &&
      this.scoreState === 'showing' &&
      this.down('fire')
    )
      this.leaveScores()
    else if (this.screen === 'credits' && this.screenTicks > 10 && this.down('fire')) {
      this.menuSelection = 5
      this.showScreen('menu')
    }
  }

  update(_: number, delta: number) {
    if (!this.started) return
    this.musicElapsed += Math.min(delta, 250)
    while (this.musicElapsed >= 16) {
      this.musicElapsed -= 16
      this.music.tick()
    }
    if (this.assets.waiting) return
    const frozen = this.phone?.frozen() ?? false
    this.syncAnimations(frozen)
    this.pollGamepad(frozen)
    if (frozen || this.phone?.frozen()) return
    if (this.openMessage !== null) {
      if (this.down('fire')) this.closeMessageOverlay()
      return
    }
    const frameDelta = Math.min(Math.max(delta, 0), 100)
    if (this.dialogMode) {
      this.dialogElapsed += frameDelta
      while (this.dialogElapsed >= TICK_MS && this.dialogMode) {
        this.dialogElapsed -= TICK_MS
        this.tickDialogStep()
      }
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
    if (this.screen !== 'none') {
      this.screenElapsed += frameDelta
      while (this.screenElapsed >= TICK_MS && !this.dialogMode) {
        this.screenElapsed -= TICK_MS
        const before: Screen = this.screen
        this.tickScreenStep()
        if ((this.screen as Screen) === 'none' || this.screen !== before) break
      }
      if ((this.screen as Screen) === 'none') return
      // An opaque phone screen hides the canvas menu. Repaint it once uncovered.
      if (this.overlayDirty && !this.phone?.coversCanvas()) {
        this.overlayDirty = false
        this.redrawOverlay()
      }
      return
    }
    if (!this.over && !document.hidden && document.hasFocus()) {
      const input =
        this.down('left') ||
        this.down('right') ||
        this.down('up') ||
        this.down('descend') ||
        this.down('enter') ||
        this.down('jump') ||
        this.down('fire')
      this.stats.clock.tick(Math.min(delta, 250), input)
      this.lifetime.tick(Math.min(Math.max(delta, 0), 250), this.inv.dwarf === 2 ? 2 : 1)
    }
    this.elapsed += Math.min(delta, 250)
    while (
      this.elapsed >= TICK_MS &&
      !this.over &&
      !this.shop?.active &&
      !this.assets.waiting &&
      this.screen === 'none' &&
      this.openMessage === null
    ) {
      this.elapsed -= TICK_MS
      this.uiTicks++
      const striking = this.combat.strike
      this.tick()
      this.updateHud()
      finishInputTick()
      this.phone?.finishTick(striking)
    }
    const h = this.hero
    if (this.assets.waiting) return
    this.updateScrollSprites()
    if (this.animationsPaused) return
    const action = this.inv.name + this.combat.motion + h.direction
    const fallback = this.inv.name + h.action + h.direction
    const playable = this.anims.exists(action)
      ? action
      : this.anims.exists(fallback)
        ? fallback
        : this.inv.name + 'stay1' + h.direction
    this.player
      .setPosition(h.x, h.y)
      .play(playable, true)
    this.player.setAlpha(1)
    this.player.setVisible(playerVisible(this.combat.immune, this.frameCounter))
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
