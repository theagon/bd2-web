import type Phaser from 'phaser'
import type { World } from './world'

type Voice = Phaser.Sound.BaseSound
const voices = new WeakMap<object, Map<string, Voice[]>>()

function worldFromScene(scene: Phaser.Scene) {
  const cache = (scene as { cache?: { json?: { get?: (key: string) => unknown } } }).cache
  return cache?.json?.get?.('world') as World | undefined
}

export function sampleId(world: World | undefined, name: string) {
  const id = name.toLowerCase()
  if (world?.samples?.[id]) return id
  const item = 'items.' + id
  if (world?.samples?.[item]) return item
  return id
}

function destroyVoice(scene: Phaser.Scene, sound: Voice) {
  const manager = scene.sound as { remove?: (voice: Voice) => boolean }
  if (typeof manager.remove === 'function' && manager.remove(sound)) return
  sound.destroy()
}

export function maxSources(world: World | undefined, name: string) {
  const limits = world?.sampleMaxSources
  if (!limits) return Infinity
  const id = sampleId(world, name)
  const limit = limits[id] ?? limits[name.toLowerCase()] ?? 1
  return limit > 0 ? Math.trunc(limit) : 1
}

export function playSound(
  scene: Phaser.Scene,
  world: World | undefined,
  name: string,
  config?: Phaser.Types.Sound.SoundConfig,
) {
  const resolved = world ?? worldFromScene(scene)
  const limit = maxSources(resolved, name)
  if (limit === Infinity || typeof scene.sound.add !== 'function') {
    return scene.sound.play(name, config)
  }
  const trackKey = sampleId(resolved, name)
  let map = voices.get(scene)
  if (!map) {
    map = new Map()
    voices.set(scene, map)
  }
  const tracked = (map.get(trackKey) ?? []).filter(
    (voice) => voice.isPlaying || voice.isPaused,
  )
  while (tracked.length >= limit) {
    const expired = tracked.shift()
    if (!expired) continue
    expired.stop()
    destroyVoice(scene, expired)
  }
  map.set(trackKey, tracked)
  const sound = scene.sound.add(name) as Voice | undefined
  if (!sound) return false
  if (typeof sound.once === 'function') {
    sound.once('complete', () => destroyVoice(scene, sound))
  }
  const started = sound.play(config)
  if (started === false) {
    destroyVoice(scene, sound)
    return false
  }
  tracked.push(sound)
  return started
}

export type SampleAudio = {
  soundVolume(): number
  musicVolume(): number
  play(name: string, volume?: number, pan?: number): void
}

export function sceneSampleAudio(scene: Phaser.Scene): SampleAudio {
  return {
    soundVolume: () => 100,
    musicVolume: () => 100,
    play(name, volume = 100, pan = 0) {
      if (volume <= 0) return
      playSound(scene, undefined, name, {
        volume: Math.min(100, volume) / 100,
        pan: Math.max(-1, Math.min(1, pan / 100)),
      })
    },
  }
}
