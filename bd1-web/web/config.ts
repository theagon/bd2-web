export const VIEW_W = 800
export const VIEW_H = 600
export const TILE = 64
export const STEP_MS = 1000 / 60

export const FLAG = {
  LADDER: 16,
  BRIDGE: 32,
  WATER: 128,
  GATE: 512,
  LAVA: 1024,
  EXIT: 2048,
  EXIT_RIGHT: 4096,
  EXIT_BOTTOM: 8192,
  LIFT_TRACK: 16384,
}

export interface MonsterDef {
  name: string
  texture: string
  w: number
  h: number
  hp: number
  speed: number
  flying?: boolean
  boss?: boolean
  damage: number
  score: number
  anim?: string
  frames?: number[]
}

export const MONSTER_DEFS: Record<number, MonsterDef> = {
  1: { name: 'gnome1', texture: 'gnome1', w: 34, h: 52, hp: 3, speed: 1, damage: 1, score: 100 },
  2: { name: 'worm', texture: 'worm', w: 48, h: 30, hp: 2, speed: 1.1, damage: 1, score: 100, frames: [0, 1, 2, 3, 4, 5, 6, 7] },
  3: { name: 'bat', texture: 'bat', w: 40, h: 26, hp: 1, speed: 1.7, flying: true, damage: 1, score: 100, frames: [0, 1, 2, 3, 4, 5] },
  4: { name: 'skel', texture: 'skel', w: 34, h: 52, hp: 3, speed: 1.0, damage: 1, score: 150, frames: [0, 1, 2, 3, 4, 5] },
  5: { name: 'minoskel', texture: 'minoskel', w: 42, h: 54, hp: 5, speed: 1.1, damage: 1, score: 250, frames: [0, 1, 2, 3, 4, 5] },
  6: { name: 'crawler', texture: 'crawler', w: 50, h: 28, hp: 3, speed: 0.9, damage: 1, score: 200, frames: [0, 1, 2, 3, 4, 5] },
  8: { name: 'boss_spider', texture: 'boss_spider', w: 120, h: 80, hp: 14, speed: 0.8, damage: 2, score: 1000, boss: true, anim: 'boss_spider' },
  9: { name: 'boss_worm', texture: 'boss_worm', w: 120, h: 40, hp: 14, speed: 1.0, damage: 2, score: 1000, boss: true, anim: 'boss_worm' },
  10: { name: 'boss_mino', texture: 'boss_mino', w: 90, h: 96, hp: 20, speed: 1.0, damage: 2, score: 1500, boss: true, anim: 'boss_mino' },
  11: { name: 'fire_elemental', texture: 'fire_elemental', w: 64, h: 64, hp: 10, speed: 1.4, flying: true, damage: 2, score: 800, boss: true, anim: 'fire_elemental' },
  12: { name: 'lich', texture: 'lich', w: 72, h: 84, hp: 30, speed: 1.0, damage: 2, score: 3000, boss: true, anim: 'lich' },
}

export const BFRT_MONSTER_DEFS: Record<number, MonsterDef> = {
  2: { name: 'worm', texture: 'worm', w: 48, h: 24, hp: 2, speed: 1.1, damage: 1, score: 100 },
  3: { name: 'bat', texture: 'bat', w: 40, h: 30, hp: 1, speed: 1.7, flying: true, damage: 1, score: 100 },
  4: { name: 'skel', texture: 'skel', w: 38, h: 60, hp: 3, speed: 1.0, damage: 1, score: 150 },
  5: { name: 'minoskel', texture: 'minoskel', w: 48, h: 68, hp: 5, speed: 1.1, damage: 1, score: 250 },
  6: { name: 'crawler', texture: 'crawler', w: 50, h: 28, hp: 3, speed: 0.9, damage: 1, score: 200 },
  8: { name: 'boss_spider', texture: 'boss_spider', w: 110, h: 120, hp: 14, speed: 0.8, damage: 2, score: 1000, boss: true },
  9: { name: 'boss_worm', texture: 'boss_worm', w: 130, h: 70, hp: 14, speed: 1.0, damage: 2, score: 1000, boss: true },
  10: { name: 'boss_mino', texture: 'boss_mino', w: 110, h: 130, hp: 20, speed: 1.0, damage: 2, score: 1500, boss: true },
  11: { name: 'fire_elemental', texture: 'fire_elemental', w: 72, h: 96, hp: 10, speed: 1.4, flying: true, damage: 2, score: 800, boss: true },
  12: { name: 'lich', texture: 'lich', w: 76, h: 100, hp: 30, speed: 1.0, damage: 2, score: 3000, boss: true },
}

export const THEME_TRACKS: Record<number, string> = {
  1: 'gnom2',
  2: 'gnom7',
  3: 'gnom8',
  4: 'gnom9',
  5: 'gnom3',
}

export const BFRT_THEME_TRACKS: Record<number, string> = {
  1: 'b_halo',
  2: 'b_invsbl',
  3: '3dgnom12',
  4: 'b_dstrm',
  5: '3dgnom16',
}

export const ITEM_GEMS: Record<number, 'white' | 'purple' | 'red' | 'cyan' | 'green' | 'blue'> = {
  0: 'white', 1: 'purple', 2: 'red', 3: 'cyan', 4: 'green', 5: 'blue',
  66: 'white', 67: 'purple', 68: 'red', 69: 'cyan', 70: 'green', 71: 'blue',
  83: 'white', 84: 'purple', 85: 'red', 86: 'cyan', 87: 'green', 88: 'blue',
}

export const ORB_ITEMS: Record<number, 'water' | 'fire' | 'air' | 'earth'> = {
  54: 'water',
  55: 'fire',
  56: 'air',
  57: 'earth',
}

export const KEY_ITEMS: Record<number, 'red' | 'white' | 'green'> = {
  40: 'red',
  41: 'white',
  42: 'green',
}

export const DEFAULT_KEYS: Record<string, string> = {
  left: 'ArrowLeft',
  right: 'ArrowRight',
  up: 'ArrowUp',
  down: 'ArrowDown',
  jump: 'Space',
  fire: 'ControlLeft',
  next: 'KeyX',
  prev: 'KeyZ',
  weapon: 'Tab',
  pause: 'Escape',
}
