import type Phaser from 'phaser'
import type { Item } from '../world'
import type { MapRoom } from '../maps'
import type { Hero } from '../movement'
import type { SettingsData } from '../settings'
import type { PauseAction } from '../actions'
import type { ResourcePlan } from '../plan'
import type { Inventory, Shop, Slot } from '../shop'
import type { Machine } from '../machine'

export type StartView = 'title' | 'menu' | 'saves' | 'heroes' | 'episodes'
export type PhoneView =
  | StartView
  | 'classic' | 'play' | 'note' | 'pause' | 'map'
  | 'shop' | 'slots' | 'storage' | 'options' | 'help'
  | 'scores' | 'credits' | 'completed' | 'ending' | 'gameover' | 'profiles'

export function canChooseLayout(view: PhoneView) {
  return view === 'title' || view === 'menu' || view === 'saves' || view === 'pause'
}

export interface PhoneHost {
  hero: Hero
  inventory: Inventory
  shop(): Shop | undefined
  machine(): Machine | undefined
  plan: ResourcePlan
  profile(): string
  settings: Readonly<SettingsData>
  changeSettings(changes: Partial<Omit<SettingsData, 'keys'>>): void
  closeOptions(): void
  arrows: ReadonlyMap<Item, Phaser.GameObjects.Sprite>
  view(): PhoneView
  storageMode(): 'save' | 'load' | null
  storageSelection(): number
  storageError(): string | undefined
  selectSlot(index: number): void
  chooseSlot(index: number): void
  startSelection(): number
  chooseStart(index: number): void
  episodeStatus(index: number): 'locked' | 'completed' | 'open'
  message(): string | null
  mapRooms(): MapRoom[]
  pauseSelection(): PauseAction
  episodeTitle(): string
  loading(): boolean
  canEnter(): boolean
  keys(): [number, number]
  ammo(slot: Slot): string
  selectWeapon(slot: Slot): void
  action(code: string): void
  selectPause(action: PauseAction): void
  choosePause(action: PauseAction): void
  clearInput(): void
  showPanel(visible: boolean): void
  setBossBar(centerX?: number, y?: number): void
  delta(): number
}

export const roles = [
  'left',
  'right',
  'attack',
  'jump',
  'enter',
  'climb',
  'descend',
  'weapon',
  'pause',
] as const
export type Role = (typeof roles)[number]
export type Buttons = Record<Role, HTMLButtonElement>
export const byId = (id: string) => document.getElementById(id)!
export const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(value, max))

// Writing an unchanged value still invalidates style, so the per-frame paths skip it.
export function setHidden(element: HTMLElement, hidden: boolean) {
  if (element.hidden !== hidden) element.hidden = hidden
}

// A key pressed inside a dialog must never reach the game beneath it.
export function bindDialog(id: string, signal: AbortSignal, cancelId?: string) {
  const dialog = byId(id) as HTMLDialogElement
  dialog.addEventListener('keydown', (event) => event.stopPropagation(), { signal })
  if (cancelId) byId(cancelId).addEventListener('click', () => dialog.close(), { signal })
  return dialog
}

export function preference(key: string) {
  try {
    return localStorage.getItem('bd2.touch.' + key)
  } catch {
    return null
  }
}

export function remember(key: string, value: string) {
  try {
    localStorage.setItem('bd2.touch.' + key, value)
  } catch {
    /* Storage can be disabled. */
  }
}
