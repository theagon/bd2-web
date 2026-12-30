import { byId, clamp, type PhoneHost } from './host'

const roomWidth = 800
const roomHeight = 544
const canvasHeight = 600

export function createCamera(host: PhoneHost) {
  const stage = byId('main')
  const belt = byId('quick-belt')
  const hero = host.hero
  let previousRoom: number | undefined
  let cameraX = 0,
    cameraY = 0
  let viewportWidth = 0,
    viewportHeight = 0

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
    if (previousRoom !== hero.room || viewportWidth !== width || viewportHeight !== height) {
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
    stage.style.setProperty('--pan-x', (-cameraX * zoom).toFixed(2) + 'px')
    stage.style.setProperty('--pan-y', (-cameraY * zoom).toFixed(2) + 'px')
    host.setBossBarY(cameraY + bossY)
    const screenX = (hero.x - cameraX) / visibleWidth,
      screenY = (hero.y - cameraY) / visibleHeight
    byId('walk').classList.toggle('over-hero', screenX < 0.29 && screenY > 0.68)
    byId('fight').classList.toggle('over-hero', screenX > 0.7 && screenY > 0.57)
  }
  function reset() {
    previousRoom = undefined
    host.setBossBarY(50)
  }
  return { follow, reset }
}
