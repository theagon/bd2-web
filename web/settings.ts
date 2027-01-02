import { activeProfile, profileKey } from './profiles'

export type Action = 'left' | 'right' | 'up' | 'down' | 'jump' | 'fire' | 'next' | 'prev' | 'map'
export type DetailLevel = 0 | 1 | 2

export const ACTIONS: Action[] = [
  'left',
  'right',
  'up',
  'down',
  'jump',
  'fire',
  'next',
  'prev',
  'map',
]

export const SETTINGS_KEY = 'bd2.settings'

export const DEFAULT_KEYS: Record<Action, string> = {
  left: 'ArrowLeft',
  right: 'ArrowRight',
  up: 'ArrowUp',
  down: 'ArrowDown',
  jump: 'Space',
  fire: 'ControlLeft',
  next: 'KeyX',
  prev: 'KeyZ',
  map: 'Tab',
}

export interface SettingsData {
  musicVolume: number
  soundVolume: number
  detail: DetailLevel
  parentMode: boolean
  gamepad: boolean
  mouse: boolean
  mouseMode: 1 | 2
  showMonsterHP: boolean
  keys: Record<Action, string>
}

export const DEFAULT_SETTINGS: SettingsData = {
  musicVolume: 20,
  soundVolume: 40,
  detail: 2,
  parentMode: false,
  gamepad: false,
  mouse: true,
  mouseMode: 1,
  showMonsterHP: false,
  keys: { ...DEFAULT_KEYS },
}

export const KEY_NAMES: Record<string, string> = {
  Escape: 'ESC',
  Digit1: '1',
  Digit2: '2',
  Digit3: '3',
  Digit4: '4',
  Digit5: '5',
  Digit6: '6',
  Digit7: '7',
  Digit8: '8',
  Digit9: '9',
  Digit0: '0',
  Minus: '-',
  Equal: '=',
  Backspace: 'BACK',
  Tab: 'TAB',
  KeyQ: 'Q',
  KeyW: 'W',
  KeyE: 'E',
  KeyR: 'R',
  KeyT: 'T',
  KeyY: 'Y',
  KeyU: 'U',
  KeyI: 'I',
  KeyO: 'O',
  KeyP: 'P',
  BracketLeft: '[',
  BracketRight: ']',
  Enter: 'RETURN',
  ControlLeft: 'LCTRL',
  KeyA: 'A',
  KeyS: 'S',
  KeyD: 'D',
  KeyF: 'F',
  KeyG: 'G',
  KeyH: 'H',
  KeyJ: 'J',
  KeyK: 'K',
  KeyL: 'L',
  Semicolon: ';',
  Quote: "'",
  Backquote: 'GRAVE',
  ShiftLeft: 'LSHIFT',
  Backslash: 'SLASH',
  KeyZ: 'Z',
  KeyX: 'X',
  KeyC: 'C',
  KeyV: 'V',
  KeyB: 'B',
  KeyN: 'N',
  KeyM: 'M',
  Comma: ', L',
  Period: '.',
  Slash: '/',
  ShiftRight: 'RSHIFT',
  NumpadMultiply: 'NUM*',
  AltLeft: 'LALT',
  Space: 'SPACE',
  CapsLock: 'CAPS',
  F1: 'F1',
  F2: 'F2',
  F3: 'F3',
  F4: 'F4',
  F5: 'F5',
  F6: 'F6',
  F7: 'F7',
  F8: 'F8',
  F9: 'F9',
  F10: 'F10',
  F11: 'F11',
  F12: 'F12',
  Numpad7: 'NUM7',
  Numpad8: 'NUM8',
  Numpad9: 'NUM9',
  NumpadSubtract: 'NUM-',
  Numpad4: 'NUM4',
  Numpad5: 'NUM5',
  Numpad6: 'NUM6',
  NumpadAdd: 'NUM+',
  Numpad1: 'NUM1',
  Numpad2: 'NUM2',
  Numpad3: 'NUM3',
  Numpad0: 'NUM0',
  NumpadDecimal: 'NUM.',
  NumpadEnter: 'NUMENTER',
  ControlRight: 'RCONTROL',
  NumpadDivide: '/',
  AltRight: 'RALT',
  Home: 'HOME',
  ArrowUp: 'UP',
  PageUp: 'PGUP',
  ArrowLeft: 'LEFT',
  ArrowRight: 'RIGHT',
  End: 'END',
  ArrowDown: 'DOWN',
  PageDown: 'PGDN',
  Insert: 'INSERT',
  Delete: 'DELETE',
  NumLock: 'NUM',
  ScrollLock: 'SCROLL',
  Pause: 'PAUSE',
  IntlBackslash: 'OEM102',
  PrintScreen: 'SysReq',
}

const NON_SCANCODE_KEYS = new Set(['Pause', 'NumLock', 'ScrollLock', 'IntlBackslash', 'PrintScreen'])

export function canBind(code: string) {
  return !!code && code in KEY_NAMES && !NON_SCANCODE_KEYS.has(code)
}

export function keyName(code: string) {
  if (!code) return '.....'
  return (
    KEY_NAMES[code] ??
    code
      .replace(/^Key/, '')
      .replace(/^Digit/, '')
      .replace(/^Numpad/, 'NUM')
      .toUpperCase()
  )
}

function store(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

function clampVolume(value: unknown, fallback: number) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  return Math.max(0, Math.min(100, Math.trunc(value)))
}

function normalizeKeys(value: unknown): Record<Action, string> {
  const source = value && typeof value === 'object' ? (value as Partial<Record<Action, unknown>>) : {}
  const keys: Record<Action, string> = { ...DEFAULT_KEYS }
  const used = new Set<string>()
  for (const action of ACTIONS) {
    const candidate = source[action]
    const code = typeof candidate === 'string' ? candidate : DEFAULT_KEYS[action]
    if (!code || used.has(code)) {
      keys[action] = ''
    } else {
      keys[action] = code
      used.add(code)
    }
  }
  return keys
}

export function normalizeSettings(value: unknown): SettingsData {
  const source =
    value && typeof value === 'object' ? (value as Partial<SettingsData>) : ({} as Partial<SettingsData>)
  const detail =
    source.detail === 0 || source.detail === 1 || source.detail === 2
      ? (source.detail as DetailLevel)
      : DEFAULT_SETTINGS.detail
  return {
    musicVolume: clampVolume(source.musicVolume, DEFAULT_SETTINGS.musicVolume),
    soundVolume: clampVolume(source.soundVolume, DEFAULT_SETTINGS.soundVolume),
    detail,
    parentMode: !!source.parentMode,
    gamepad: !!source.gamepad,
    mouse: source.mouse === undefined ? DEFAULT_SETTINGS.mouse : !!source.mouse,
    mouseMode: source.mouseMode === 2 ? 2 : 1,
    showMonsterHP: !!source.showMonsterHP,
    keys: normalizeKeys(source.keys),
  }
}

export function readSettings(profile?: string): SettingsData {
  try {
    const raw = store()?.getItem(profileKey(SETTINGS_KEY, profile))
    if (!raw) return normalizeSettings(DEFAULT_SETTINGS)
    return normalizeSettings(JSON.parse(raw))
  } catch {
    return normalizeSettings(DEFAULT_SETTINGS)
  }
}

export class Settings {
  data: SettingsData
  private profile: string

  constructor(profile = activeProfile()) {
    this.profile = profile
    this.data = readSettings(profile)
  }

  reload(profile = activeProfile()) {
    this.profile = profile
    Object.assign(this.data, readSettings(profile))
  }

  save() {
    try {
      store()?.setItem(profileKey(SETTINGS_KEY, this.profile), JSON.stringify(this.data))
      return true
    } catch {
      return false
    }
  }
}
