/// <reference types="vite/client" />
import arrowDown from './ui/arrow-down.png'
import arrowLeft from './ui/arrow-left.png'
import arrowRight from './ui/arrow-right.png'
import arrowUp from './ui/arrow-up.png'
import cells from './ui/cells.png'
import credits from './ui/credits.jpg'
import episodeframe from './ui/episodeframe.png'
import gamemap from './ui/gamemap.png'
import help1 from './ui/help1.png'
import help8 from './ui/help8.jpg'
import help9 from './ui/help9.png'
import howtoplay from './ui/howtoplay.jpg'
import loadingArt from './ui/loading.jpg'
import mapX from './ui/map-x.png'
import menu from './ui/menu1.jpg'
import portrait1 from './ui/portrait1.jpg'
import portrait2 from './ui/portrait2.jpg'
import score from './ui/score.jpg'
import theend from './ui/theend.jpg'
import title from './ui/title1.jpg'
import aileron400 from './ui/fonts/aileron-latin-400-normal.woff2?url'
import aileron700 from './ui/fonts/aileron-latin-700-normal.woff2?url'
import { UI_FONT } from './draw'
import creditsText from './ui/text/credits_eng.txt?raw'
import hp1 from './ui/text/hp1.txt?raw'
import hp2 from './ui/text/hp2.txt?raw'
import hp3 from './ui/text/hp3.txt?raw'
import hp4 from './ui/text/hp4.txt?raw'
import hp5 from './ui/text/hp5.txt?raw'
import hp6 from './ui/text/hp6.txt?raw'
import hp7 from './ui/text/hp7.txt?raw'
import hp8 from './ui/text/hp8.txt?raw'
import hp9 from './ui/text/hp9.txt?raw'
import type { World } from './world'

export const UI_FONTS = [
  { family: UI_FONT, url: aileron400, weight: '400' },
  { family: UI_FONT, url: aileron700, weight: '700' },
] as const

export const UI = {
  arrowDown,
  arrowLeft,
  arrowRight,
  arrowUp,
  cells,
  credits,
  episodeframe,
  gamemap,
  help1,
  help8,
  help9,
  howtoplay,
  loadingArt,
  mapX,
  menu,
  portrait1,
  portrait2,
  score,
  theend,
  title,
}

export const HELP_TEXTS = [hp1, hp2, hp3, hp4, hp5, hp6, hp7, hp8, hp9].map((text) =>
  text.replace(/\r/g, ''),
)

export const CREDITS_TEXT = creditsText.replace(/\r/g, '').trimEnd()

export const PREVIEWS: Record<string, string> = {}
const previewFiles = import.meta.glob('./ui/previews/*.jpg', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>
for (const [path, url] of Object.entries(previewFiles)) {
  const name = path.split('/').pop()!.replace(/\.jpg$/i, '').toLowerCase()
  PREVIEWS[name] = url
}

export function previewUrl(path: string) {
  return PREVIEWS[path.toLowerCase()] ?? ''
}

const images = new Map<string, HTMLImageElement>()
const failed = new Set<string>()
const listeners = new Set<() => void>()

export function image(url: string | null | undefined): HTMLImageElement | null {
  if (!url) return null
  const ready = images.get(url)
  if (ready) return ready
  if (failed.has(url)) return null
  const img = new Image()
  img.onload = () => {
    images.set(url, img)
    for (const listener of [...listeners]) listener()
  }
  img.onerror = () => failed.add(url)
  img.src = url
  return null
}

export function onImageLoad(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function preloadBase() {
  for (const url of Object.values(UI)) image(url)
}

export function gameAsset(world: World, name: string, extension = '.png') {
  const file = name + extension
  const entry = world.assets?.[file]
  return 'game/' + file + (entry ? '?v=' + entry[0] : '')
}
