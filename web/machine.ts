import type Phaser from 'phaser'
import type { Inventory } from './shop'
import type { World } from './world'
import { sceneSampleAudio, type SampleAudio } from './sound'
import { UI_FONT, measureText } from './draw'
import { CursorAnimator } from './cursor'

const SYMBOLS = 6
const SYMBOL_SIZE = 80
const REEL_LENGTH = SYMBOLS * SYMBOL_SIZE
const REEL_STEP = 20
const REEL_X = [278, 372, 466]
const REEL_Y = 325
const CHAIN_X = 660
const CHAIN_Y = 182
const CHAIN_REST = 200
const CHAIN_PULL = 20
const CHAIN_RETURN = 2
const MENU_ROWS = 8
const LABEL_RIGHT = 290
const FIRST_LABEL_Y = 65
const LABEL_STEP = 22
const ARROW_IDLE = 61
const LEAVE_TICKS = 10
const REPEAT_TICKS = 10
const CONFIRM_CODES = ['Enter', 'Space', 'ControlLeft', 'PadFire']
const FALLBACK_LABELS = ['100', '500', '1000', '5000', '10000', 'Clear bet', 'Spin', 'Exit']
const PAYOUT_TRIPLES: Record<number, number> = { 1: 5, 2: 8, 3: 10, 4: 12, 5: 20 }
const PAYOUT_FIRST_SYMBOL = [0, 1, 2, 4]

type MachineState = 'betting' | 'pulling' | 'spinning'

const randomInt = () => Math.floor(Math.random() * 32768)

export function slotWin(symbols: number[], bet: number, cheat = false) {
  const firstSymbols = symbols.filter((symbol) => symbol === 0).length
  let multiplier = 0
  if (!cheat && firstSymbols !== 0) multiplier = PAYOUT_FIRST_SYMBOL[firstSymbols] ?? 0
  else if (symbols[0] === symbols[1] && symbols[1] === symbols[2])
    multiplier = PAYOUT_TRIPLES[symbols[0]] ?? 0
  return bet * multiplier
}

function shadowText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  size: number,
  color: string,
  family: string,
  shadow = 1,
) {
  ctx.font = `${size}px "${family}", Arial, sans-serif`
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  if (shadow) {
    ctx.fillStyle = '#000000'
    ctx.fillText(text, x + shadow, y + shadow)
  }
  ctx.fillStyle = color
  ctx.fillText(text, x, y)
}

function sourceImage(scene: Phaser.Scene, key: string) {
  return scene.textures.get(key).getSourceImage() as CanvasImageSource
}

export class Machine {
  private layer: Phaser.GameObjects.Container
  private menu: Phaser.GameObjects.Container
  private digits: Phaser.GameObjects.Container
  private arrow: Phaser.GameObjects.Sprite
  private chainTexture: Phaser.Textures.CanvasTexture
  private reelsTexture: Phaser.Textures.CanvasTexture
  private chainSource: CanvasImageSource
  private reelSources: CanvasImageSource[]
  private strings: Record<string, string>
  private keys: { a: Phaser.Input.Keyboard.Key; s: Phaser.Input.Keyboard.Key; d: Phaser.Input.Keyboard.Key }
  private state: MachineState = 'betting'
  private arrowCursor = new CursorAnimator(18, 1500)
  private arrowClock = 0
  private selection = 0
  private counter = 0
  private openedTicks = 0
  private bet = 0
  private chain = CHAIN_REST
  private reels = [0, 0, 0]
  private remaining = [0, 0, 0]
  private elapsed = 0
  private showing = false
  private touchMenu = false
  private audio: SampleAudio

  constructor(
    private scene: Phaser.Scene,
    private inv: Inventory,
    private leave: () => void,
    audio?: SampleAudio,
    private held: (action: string) => boolean = () => false,
    private resolved?: (bet: number, won: number) => void,
  ) {
    this.audio = audio ?? sceneSampleAudio(scene)
    const world: World | undefined = scene.cache.json.get('world')
    this.strings = world?.strings ?? {}
    this.layer = scene.add.container().setDepth(200).setVisible(false)
    this.menu = scene.add.container()
    this.digits = scene.add.container()
    const image = (x: number, y: number, key: string) =>
      scene.add.image(x, y, key).setOrigin(0)

    this.layer.add(image(0, 0, 'slot'))
    if (scene.textures.exists('machine-chain')) scene.textures.remove('machine-chain')
    this.chainTexture = scene.textures.createCanvas('machine-chain', 40, 256)!
    this.chainSource = sourceImage(scene, 'chain')
    this.layer.add(scene.add.image(CHAIN_X, CHAIN_Y, 'machine-chain').setOrigin(0))

    if (scene.textures.exists('machine-reels')) scene.textures.remove('machine-reels')
    this.reelsTexture = scene.textures.createCanvas('machine-reels', REEL_X[2] + 80 - REEL_X[0], 80)!
    this.reelsTexture.context.imageSmoothingEnabled = false
    this.reelSources = Array.from({ length: SYMBOLS }, (_, i) => sourceImage(scene, `pic0${i + 1}`))
    this.layer.add(scene.add.image(REEL_X[0], REEL_Y, 'machine-reels').setOrigin(0))

    if (scene.textures.exists('machine-menu')) scene.textures.remove('machine-menu')
    const menuTexture = scene.textures.createCanvas('machine-menu', 400, 240)!
    const ctx = menuTexture.context
    for (let row = 0; row < MENU_ROWS; row++) {
      const y = FIRST_LABEL_Y + row * LABEL_STEP
      const label = this.label(row)
      const color = y > 174 ? '#ffee97' : '#fbd197'
      const x = LABEL_RIGHT - measureText(ctx, label, 20, UI_FONT)
      shadowText(ctx, label, x, y, 20, color, UI_FONT, 2)
    }
    menuTexture.refresh()
    this.menu.add(scene.add.image(0, 0, 'machine-menu').setOrigin(0))
    this.arrow = scene.add.sprite(LABEL_RIGHT, 25, 'ArrowLeft', 0).setOrigin(0)
    this.menu.add([this.arrow, this.digits])
    this.layer.add(this.menu)

    const keyboard = scene.input.keyboard!
    this.keys = {
      a: keyboard.addKey(65),
      s: keyboard.addKey(83),
      d: keyboard.addKey(68),
    }
  }

  get active() {
    return this.showing
  }

  label(row: number) {
    return this.strings[`Slot_Bet${row + 1}`] ?? FALLBACK_LABELS[row]
  }
  get betting() {
    return this.showing && this.state === 'betting'
  }
  get wager() {
    return this.bet
  }
  get selectedRow() {
    return this.selection
  }
  setTouchMenu(enabled: boolean) {
    this.touchMenu = enabled
    this.menu.setVisible(!enabled && this.betting)
  }
  private betTotal(row: number) {
    return this.bet + Number.parseInt(this.label(row), 10)
  }
  canChoose(row: number) {
    if (!this.betting || row < 0 || row >= MENU_ROWS) return false
    if (row < 5) return this.betTotal(row) <= this.inv.score
    return row === 7 || this.bet > 0
  }
  choose(row: number) {
    if (!this.canChoose(row)) return
    this.moveSelection(row - this.selection)
    this.confirm()
  }

  open() {
    this.showing = true
    this.state = 'betting'
    this.selection = 0
    this.counter = 0
    this.openedTicks = 0
    this.bet = 0
    this.chain = CHAIN_REST
    this.reels = this.reels.map(() => (randomInt() % SYMBOLS) * SYMBOL_SIZE)
    this.remaining = [0, 0, 0]
    this.elapsed = 0
    this.arrow.setFrame(0).setPosition(LABEL_RIGHT, 25)
    this.layer.setVisible(true)
    this.menu.setVisible(!this.touchMenu)
    this.drawChain()
    this.drawReels()
    this.drawDigits()
  }

  key(code: string, timed = true) {
    if (!this.showing) return
    if (code === 'Escape') {
      if (this.openedTicks > LEAVE_TICKS) this.exit()
      return
    }
    if (this.state !== 'betting') return
    if (timed && this.counter < REPEAT_TICKS) return
    if (code === 'ArrowDown') {
      this.moveSelection(1)
      return
    }
    if (code === 'ArrowUp') {
      this.moveSelection(-1)
      return
    }
    if (!CONFIRM_CODES.includes(code)) return
    this.confirm()
  }
  private moveSelection(step: number) {
    this.selection = (this.selection + MENU_ROWS + step) % MENU_ROWS
    this.counter = 0
    this.arrow.setFrame(0).setPosition(LABEL_RIGHT, this.selection * LABEL_STEP + 25)
  }
  private pollHeld() {
    if (this.counter < REPEAT_TICKS) return
    if (this.held('down')) this.moveSelection(1)
    if (this.held('up')) this.moveSelection(-1)
    if (this.held('fire') || this.held('jump')) this.confirm()
  }
  private confirm() {
    this.counter = 0
    if (this.selection === 5) {
      this.bet = 0
      this.drawDigits()
      return
    }
    if (this.selection === 6) {
      if (this.bet !== 0) {
        this.state = 'pulling'
        this.menu.setVisible(false)
        this.audio.play('shop.chain', this.audio.musicVolume(), 50)
      }
      return
    }
    if (this.selection === 7) {
      this.bet = 0
      this.exit()
      return
    }
    const total = this.betTotal(this.selection)
    if (total <= this.inv.score) {
      this.bet = total
      this.audio.play('shop.cash', this.audio.musicVolume(), 50)
    }
    this.drawDigits()
  }

  update(delta: number) {
    if (!this.showing) return
    this.elapsed += Math.min(250, delta)
    while (this.elapsed >= 16) {
      this.elapsed -= 16
      this.tick()
    }
  }

  private tick() {
    this.openedTicks++
    this.arrowClock++
    if (this.state === 'betting') {
      this.chain = Math.min(CHAIN_REST, this.chain + CHAIN_RETURN)
      this.updateArrow()
      this.counter++
      this.pollHeld()
    } else if (this.state === 'pulling') {
      this.chain -= CHAIN_PULL
      if (this.chain < 1) this.startSpin()
    } else {
      this.chain = Math.min(CHAIN_REST, this.chain + CHAIN_RETURN)
      this.spin()
    }
    this.drawChain()
    this.drawReels()
    if (this.state === 'betting') this.menu.setVisible(!this.touchMenu)
  }

  private updateArrow() {
    this.arrowCursor.update(this.arrowClock)
    this.arrow.setFrame(this.counter < ARROW_IDLE ? 0 : this.arrowCursor.frame)
  }

  private startSpin() {
    this.state = 'spinning'
    const first = ((randomInt() % 7) + 8) * SYMBOL_SIZE
    const second = ((randomInt() % 5) + 5) * SYMBOL_SIZE + first
    const third = ((randomInt() % 5) + 5) * SYMBOL_SIZE + second
    this.remaining = [first, second, third]
  }

  private spin() {
    this.remaining.forEach((distance, index) => {
      if (distance !== 0) {
        this.reels[index] = (this.reels[index] + REEL_STEP) % REEL_LENGTH
        this.remaining[index] = distance - REEL_STEP
      }
    })
    if (this.remaining.every((distance) => distance === 0)) {
      this.resolve()
      return
    }
    this.audio.play('shop.chain2', this.audio.musicVolume(), 50)
  }

  private resolve() {
    this.inv.moneyBet += this.bet
    this.inv.score -= this.bet
    const cheat = this.keys.a.isDown && this.keys.s.isDown && this.keys.d.isDown
    if (cheat) this.reels = [400, 400, 400]
    const symbols = this.reels.map((position) => Math.trunc(position / SYMBOL_SIZE))
    const win = slotWin(symbols, this.bet, cheat)
    this.inv.score += win
    this.inv.moneyWon += win
    this.resolved?.(this.bet, win)
    if (this.inv.score < this.bet) {
      this.bet = 0
      this.selection = 0
      this.arrow.setPosition(LABEL_RIGHT, 25)
    }
    this.state = 'betting'
    this.drawDigits()
  }

  private drawChain() {
    const ctx = this.chainTexture.context
    ctx.clearRect(0, 0, 40, 256)
    const top = Math.max(0, this.chain)
    if (top < 256)
      ctx.drawImage(this.chainSource, 0, top, 40, 256 - top, 0, 0, 40, 256 - top)
    this.chainTexture.refresh()
  }

  private drawReels() {
    const ctx = this.reelsTexture.context
    ctx.imageSmoothingEnabled = false
    ctx.clearRect(0, 0, this.reelsTexture.width, 80)
    this.reels.forEach((position, index) => {
      const x = REEL_X[index] - REEL_X[0]
      const symbol = Math.trunc(position / SYMBOL_SIZE) % SYMBOLS
      const offset = position % SYMBOL_SIZE
      const current = this.reelSources[symbol]
      ctx.drawImage(current, 0, offset, 80, 80 - offset, x, 0, 80, 80 - offset)
      if (offset !== 0) {
        const next = this.reelSources[(symbol + 1) % SYMBOLS]
        ctx.drawImage(next, 0, 0, 80, offset, x, 80 - offset, 80, offset)
      }
    })
    this.reelsTexture.refresh()
  }

  private drawDigits() {
    this.digits.removeAll(true)
    const number = (x: number, y: number, value: number) => {
      let started = false
      let cursor = x
      for (let divisor = 100000000; divisor !== 0; divisor = Math.trunc(divisor / 10)) {
        const digit = Math.trunc(value / divisor)
        const remaining = value % divisor
        if (started || digit !== 0 || divisor < 10) {
          started = true
          this.digits.add(
            this.scene.add.image(cursor, y, 'digits', digit).setOrigin(0),
          )
          cursor += 11
        }
        value = remaining
      }
    }
    number(390, 258, Math.max(0, this.bet))
    number(390, 278, Math.max(0, this.inv.score))
  }

  private exit() {
    this.showing = false
    this.layer.setVisible(false)
    this.leave()
  }
}
