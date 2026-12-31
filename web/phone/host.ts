import type Phaser from 'phaser'
import type { Item } from '../world'
import type { MapRoom } from '../maps'
import type { Hero } from '../movement'
import type { ResourcePlan } from '../plan'
import type { Inventory, Slot } from '../shop'

export type StartView = 'title' | 'menu' | 'saves' | 'heroes' | 'episodes'
export type PhoneView =
  | StartView
  | 'classic' | 'play' | 'note' | 'pause' | 'map'
  | 'shop' | 'slots' | 'storage' | 'options' | 'help'
  | 'scores' | 'credits' | 'completed' | 'ending' | 'gameover'
export type PauseAction = 'resume' | 'options' | 'save' | 'load' | 'exit'

export interface PhoneHost {
  hero: Hero
  inventory: Inventory
  plan: ResourcePlan
  arrows: ReadonlyMap<Item, Phaser.GameObjects.Sprite>
  view(): PhoneView
  startSelection(): number
  chooseStart(index: number): void
  episodeStatus(index: number): 'locked' | 'completed' | 'open'
  message(): string | null
  mapRooms(): MapRoom[]
  pauseSelection(): PauseAction
  canChooseLayout(): boolean
  loading(): boolean
  canEnter(): boolean
  keys(): [number, number]
  ammo(slot: Slot): string
  selectWeapon(slot: Slot): void
  action(code: string): void
  choosePause(action: PauseAction): void
  clearInput(): void
  showPanel(visible: boolean): void
  setBossBarY(y: number): void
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
