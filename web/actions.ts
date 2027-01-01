import type { Action } from './settings'

export type HeldAction = Action | 'descend' | 'enter'

// Order and labels belong together. Classic labels are keys in the game strings.
export const CLASSIC_PAUSE = [
  ['resume', 'ExitMenu_No'],
  ['options', 'ExitMenu_Options'],
  ['save', 'ExitMenu_Save'],
  ['load', 'ExitMenu_Load'],
  ['exit', 'ExitMenu_Yes'],
] as const

export const FULL_PAUSE = [
  ['resume', 'Resume'],
  ['map', 'Map'],
  ['save', 'Save game'],
  ['load', 'Load game'],
  ['options', 'Options'],
  ['layout', 'Layout'],
  ['exit', 'Exit to main menu'],
] as const

export type PauseAction = (typeof FULL_PAUSE | typeof CLASSIC_PAUSE)[number][0]
