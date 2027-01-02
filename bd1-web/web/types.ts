export type Cell = [number, number, number, number, number, number]

export interface LevelData {
  id: number
  w: number
  h: number
  third: number
  theme: number
  start: [number, number]
  hdr3: number
  hdr4: number
  messages: string[]
  cells: Cell[]
  items: [number, number, number][]
  lifts: [number, number, number][]
  monsters: [number, number, number, number][]
}

export interface LevelMeta {
  id: number
  w: number
  h: number
  theme: number
  start: [number, number]
}

export interface ThemeData {
  name: string
  tiles: string
  anim: string
}

export interface AnmFrame { [name: string]: [number, number, number, number] }
export interface AnmAnim { frames: [string, number][]; loop: boolean }
export interface AnmFile { frames: AnmFrame; animations: { [name: string]: AnmAnim } }

export interface SheetData {
  fw: number
  fh: number
  cols: number
  rows: number
  count: number
}

export interface HeroAnimData {
  texture: string
  anims: Record<string, number[]>
}

export interface WorldData {
  variant?: 'bd1' | 'bfrt'
  maxLevel?: number
  saveKey?: string
  soundExt?: string
  asset?: string
  levels: LevelMeta[]
  themes: { [key: string]: ThemeData }
  help: string[]
  anims: { [key: string]: AnmFile }
  music: string[]
  sounds: string[]
  fonts: string[]
  sheets?: Record<string, SheetData>
  heroes?: Record<string, HeroAnimData>
  soundAliases?: Record<string, string>
}

export interface Settings {
  music: number
  sound: number
  hero: number
  unlocked: number
  maxLevel: number
  scores: { name: string; score: number; level: number }[]
}
