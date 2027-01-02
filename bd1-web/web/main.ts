import Phaser from 'phaser'
import { MainScene } from './scene'
import type { WorldData } from './types'

async function boot() {
  const params = new URLSearchParams(location.search)
  const path = location.pathname
  const bfrt = path.includes('/treasures') || params.get('game') === 'bfrt' || params.get('game') === 'treasures'
  const prefix = bfrt ? 'game-bfrt/' : 'game/'
  const world: WorldData = await fetch(prefix + 'world.json').then((r) => r.json())
  world.asset = prefix
  world.variant = bfrt ? 'bfrt' : 'bd1'
  world.maxLevel = bfrt ? 100 : 50
  world.saveKey = bfrt ? 'bfrt.save' : 'bd1.save'
  world.soundExt = bfrt ? '.ogg' : '.wav'
  world.soundAliases = bfrt ? { diamodpickup: 'bluegem' } : undefined
  document.title = bfrt ? 'Brave Dwarves: Back for Treasures - Web Edition' : 'Brave Dwarves - Web Edition'
  document.body.dataset.game = bfrt ? 'bfrt' : 'bd1'
  const levelsInfo = document.getElementById('adv-levels')
  if (levelsInfo) levelsInfo.textContent = bfrt ? '100 + 5 bonus' : '50 + 5 bonus'
  const switchBox = document.getElementById('game-switch') as HTMLDetailsElement | null
  if (switchBox) {
    const links = switchBox.querySelectorAll<HTMLAnchorElement>('a[data-game-link]')
    const inBd1 = path.startsWith('/bd1')
    const inTreasures = path.startsWith('/treasures')
    const hrefs: Record<string, string> = inTreasures
      ? { bd2: '../', bd1: '../bd1/', bfrt: './' }
      : { bd2: '../', bd1: './', bfrt: '../treasures/' }
    links.forEach((a) => {
      const game = a.dataset.gameLink || ''
      a.href = hrefs[game] || './'
      if ((game === 'bd1' && inBd1) || (game === 'bfrt' && inTreasures)) a.setAttribute('aria-current', 'page')
      else a.removeAttribute('aria-current')
    })
    const current = switchBox.querySelector('[data-current-game]')
    if (current) current.textContent = bfrt ? 'Back for Treasures' : 'Brave Dwarves 1'
    if (!inBd1 && !inTreasures) switchBox.hidden = true
    document.addEventListener('pointerdown', (e) => {
      if (switchBox.open && !switchBox.contains(e.target as Node)) switchBox.open = false
    })
  }
  try {
    await Promise.all([
      document.fonts.load('32px Viking'),
      document.fonts.load('20px Avgard'),
      document.fonts.load('bold 20px Avgard'),
    ])
  } catch {
    void 0
  }
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: 'game',
    width: 800,
    height: 600,
    backgroundColor: '#000000',
    pixelArt: true,
    scale: {
      mode: Phaser.Scale.FIT,
      autoCenter: Phaser.Scale.CENTER_BOTH,
      width: 800,
      height: 600,
    },
    audio: { disableWebAudio: false },
    scene: [],
  })
  game.registry.set('world', world)
  game.scene.add('main', MainScene, true)
  ;(window as unknown as { __bd1: Phaser.Game }).__bd1 = game
}

void boot()
