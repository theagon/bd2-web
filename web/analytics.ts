import { Playtime } from './playtime'
import type { Inventory, Product } from './shop'

type Fields = Record<string, string | number>
type Tracker = { track: (name: string, data: Fields) => Promise<unknown> }
const pending: Array<[string, Fields]> = []
const live = location.hostname === 'bravedwarves.com' && navigator.doNotTrack !== '1'

function send(name: string, data: Fields) {
  if (!live) return
  const tracker = (window as Window & { umami?: Tracker }).umami
  if (tracker) {
    // A blocked or broken tracker must never interrupt the game loop.
    void Promise.resolve().then(() => tracker.track(name, data)).catch(() => {})
  } else if (pending.length < 32) {
    pending.push([name, data])
  }
}

if (live) {
  const script = document.createElement('script')
  script.src = '/script.js'
  script.dataset.websiteId = 'c0633aa3-9c45-45a2-b49d-0fa88023ccbf'
  script.dataset.excludeSearch = 'true'
  script.dataset.excludeHash = 'true'
  script.onload = () => {
    for (const [name, data] of pending.splice(0)) send(name, data)
  }
  document.head.append(script)
}

export class GameStats {
  private deaths = 0
  readonly clock = new Playtime((name) => {
    this.event(name)
    if (name === 'play-start') this.selected(this.initialSource)
  })

  constructor(
    private episode: string,
    private inv: Inventory,
    private initialSource: 'default' | 'start',
  ) {}

  private event(name: string, fields: Fields = {}) {
    const dwarf = this.inv.dwarf === 1 ? 'Fafnir' : 'Thorvald'
    send(name, { episode: this.episode, dwarf, ...fields })
  }

  selected(source: 'default' | 'start' | 'shop') {
    this.event('dwarf-select', { source })
  }

  purchased(item: Product) {
    this.event('shop-purchase', { item: item.name, price: item.price })
  }

  death(room: number) {
    this.deaths++
    this.event('player-death', {
      room, result: this.inv.hp > 0 ? 'revive' : 'game-over', seconds: this.clock.seconds,
    })
  }

  complete() {
    this.event('episode-complete', {
      deaths: this.deaths, score: this.inv.score, seconds: this.clock.seconds,
    })
  }
}
