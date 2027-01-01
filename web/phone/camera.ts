import { byId, clamp, type Buttons, type PhoneHost } from './host'

const roomWidth = 800
const roomHeight = 544
const canvasHeight = 600

export function createCamera(host: PhoneHost, buttons: Buttons) {
  const stage = byId('main')
  const belt = byId('quick-belt')
  const overlay = byId('controls-overlay')
  const hero = host.hero
  let previousRoom: number | undefined
  let cameraX = 0,
    cameraY = 0
  let viewportWidth = 0,
    viewportHeight = 0

  // Room hints and controls share the same red arrows. Dim only hints
  // passing under a thumb button, without changing the level's item state.
  const controls = [
    buttons.left, buttons.right, buttons.jump, buttons.attack,
    buttons.climb, buttons.descend, buttons.enter,
  ]
  let targets: { x: number; y: number; radius: number; hidden: boolean }[] = []
  function measureControls() {
    const bounds = stage.getBoundingClientRect()
    targets = controls.map((button) => {
      const rect = button.getBoundingClientRect()
      return {
        x: rect.left + rect.width / 2 - bounds.left,
        y: rect.top + rect.height / 2 - bounds.top,
        radius: rect.width / 2,
        hidden: button.hidden,
      }
    })
  }
  function shadeArrows(zoom: number) {
    for (const sprite of host.arrows.values()) {
      const x = (sprite.x - cameraX) * zoom
      const y = (sprite.y - cameraY) * zoom
      // The atlas has transparent margins. Fade across the painted edge.
      const radius = Math.max(sprite.displayWidth, sprite.displayHeight) * zoom * 0.38
      let alpha = 1
      for (const button of targets) {
        if (button.hidden) continue
        const gap = Math.hypot(x - button.x, y - button.y) - button.radius
        alpha = Math.min(alpha, clamp(1 - 1.5 * (radius - gap) / radius, 0.08, 1))
      }
      sprite.setAlpha(alpha)
    }
  }

  function follow() {
    const width = stage.clientWidth,
      height = stage.clientHeight
    if (!width || !height) return
    const zoom = Math.max(width / roomWidth, height / roomHeight)
    // The belt moves to a second row on narrow screens. Leave room for its ammo badges.
    const bossY = belt.hidden
      ? 12
      : (belt.getBoundingClientRect().bottom - stage.getBoundingClientRect().top + 10) / zoom
    const visibleWidth = width / zoom,
      visibleHeight = height / zoom
    const maxX = Math.max(0, roomWidth - visibleWidth),
      maxY = Math.max(0, roomHeight - visibleHeight)
    const resized = viewportWidth !== width || viewportHeight !== height
    if (resized || previousRoom !== hero.room) targets = []
    if (host.arrows.size && !overlay.hidden && controls.some((button, i) => targets[i]?.hidden !== button.hidden))
      measureControls()
    if (previousRoom !== hero.room || resized) {
      previousRoom = hero.room
      viewportWidth = width
      viewportHeight = height
      cameraX = clamp(hero.x - visibleWidth * 0.5, 0, maxX)
      cameraY = clamp(hero.y - visibleHeight * 0.64, 0, maxY)
      stage.style.setProperty('--canvas-w', roomWidth * zoom + 'px')
      stage.style.setProperty('--canvas-h', canvasHeight * zoom + 'px')
    }
    // Ease out of the central band, then keep the whole dwarf in view.
    const ease = 1 - Math.exp(-Math.min(70, host.delta()) / 65)
    const targetX = clamp(cameraX, hero.x - visibleWidth * 0.56, hero.x - visibleWidth * 0.44)
    const targetY = clamp(cameraY, hero.y - visibleHeight * 0.72, hero.y - visibleHeight * 0.46)
    cameraX += (clamp(targetX, 0, maxX) - cameraX) * ease
    cameraY += (clamp(targetY, 0, maxY) - cameraY) * ease
    cameraX = clamp(clamp(cameraX, hero.x - visibleWidth + 44, hero.x - 44), 0, maxX)
    cameraY = clamp(clamp(cameraY, hero.y - visibleHeight + 20, hero.y - 80), 0, maxY)
    if (!overlay.hidden) shadeArrows(zoom)
    stage.style.setProperty('--pan-x', (-cameraX * zoom).toFixed(2) + 'px')
    stage.style.setProperty('--pan-y', (-cameraY * zoom).toFixed(2) + 'px')
    host.setBossBar(cameraX + visibleWidth / 2, cameraY + bossY)
    const screenX = (hero.x - cameraX) / visibleWidth,
      screenY = (hero.y - cameraY) / visibleHeight
    byId('walk').classList.toggle('over-hero', screenX < 0.29 && screenY > 0.68)
    byId('fight').classList.toggle('over-hero', screenX > 0.7 && screenY > 0.57)
  }
  function reset() {
    for (const sprite of host.arrows.values()) sprite.setAlpha(1)
    targets = []
    previousRoom = undefined
    host.setBossBar()
  }
  return { follow, reset }
}
