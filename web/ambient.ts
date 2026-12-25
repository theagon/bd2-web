import type { GlobalSounds, SoundRecord } from './world'

export interface AmbientSound {
  id: number
  name: string
  x: number
  volume: number
  periodMin: number
  periodMax: number
  nextTime: number
}

export interface SoundBank {
  has(name: string): boolean
  play(name: string, volume?: number, pan?: number): void
}

const MAX_SOUNDS = 8

const int = (value: string | undefined) => Number.parseInt(value ?? '', 10) || 0

export const ambientPan = (x: number) => Math.trunc((x * 100) / 800)

const defaultRandom = () => Math.floor(Math.random() * 32768)

type GlobalSource =
  | { globalSounds?: GlobalSounds; [key: string]: unknown }
  | GlobalSounds
  | undefined

function globalSections(source: GlobalSource): Record<string, Record<string, string>> {
  if (!source) return {}
  const nested = (source as { globalSounds?: GlobalSounds }).globalSounds
  if (nested && typeof nested === 'object' && !Array.isArray(nested)) return nested
  return source as GlobalSounds
}

export class AmbientSounds {
  private global: AmbientSound[] = []
  private local: AmbientSound[] = []
  private screens = new Map<string, AmbientSound[]>()
  private muted = new Set<number>()

  constructor(
    private sounds: SoundBank,
    private randomInt: () => number = defaultRandom,
  ) {}

  loadEpisode(source: GlobalSource) {
    const ini = globalSections(source)
    this.global = []
    this.local = []
    this.screens.clear()
    this.muted.clear()

    for (let index = 0; index < MAX_SOUNDS && ini[`Sound ${index}`]; index++) {
      const section = ini[`Sound ${index}`]
      const name = section['Name'] ?? ''
      const x = int(section['PosX'])
      const y = int(section['PosY'])

      if (!this.sounds.has(name)) continue

      this.global.push({
        id: ((x << 16) | y) >>> 0,
        name,
        x,
        volume: int(section['Volume']),
        periodMin: int(section['Period_min']),
        periodMax: int(section['Period_max']),
        nextTime: 1,
      })
    }
  }

  reset() {
    this.global = []
    this.local = []
    this.screens.clear()
    this.muted.clear()
  }

  enterScreen(key: string, records: SoundRecord[] = [], links: number[] = []) {
    this.local = this.screens.get(key) ?? this.createScreenSounds(records)
    this.screens.set(key, this.local)
    this.muted = new Set(links.map((link) => link >>> 0))
  }

  private createScreenSounds(records: SoundRecord[]): AmbientSound[] {
    return records
      .filter(([name]) => this.sounds.has(name))
      .slice(0, MAX_SOUNDS)
      .map(([name, x, , volume, periodMin, periodMax]) => ({
        id: 0,
        name,
        x,
        volume,
        periodMin,
        periodMax,
        nextTime: 0,
      }))
  }

  update(now: number) {
    for (const sound of this.local) {
      if (sound.volume !== 0 && sound.nextTime <= now) {
        this.sounds.play(sound.name, sound.volume, ambientPan(sound.x))
        const range = sound.periodMax - sound.periodMin
        sound.nextTime = (range > 0 ? this.randomInt() % range : 0) + sound.periodMin + now
      }
    }

    for (const sound of this.global) {
      if (sound.volume !== 0 && sound.nextTime <= now) {
        const range = sound.periodMax + 1 - sound.periodMin
        sound.nextTime = (range > 0 ? this.randomInt() % range : 0) + sound.periodMin + now

        if (!this.muted.has(sound.id)) {
          this.sounds.play(sound.name, sound.volume, ambientPan(sound.x))
        }
      }
    }
  }
}
