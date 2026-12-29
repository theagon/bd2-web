export type Track = [string, number]
export type MusicLoop = { loopStart: number; loopEnd?: number }

export const FALLBACK_MUSIC_LOOPS: Record<string, number> = {
  bonus2: 20.48,
  bonus3: 14,
  dark1: 28.16,
  winter1: 5.12,
}

export function musicFadeGain(level: number, fade: number) {
  return Math.trunc(level * (Math.max(0, fade) / 100)) / 100
}

export function musicLoopStart(name: string, loops?: Record<string, MusicLoop>) {
  const id = name.toLowerCase()
  return loops?.[id]?.loopStart ?? FALLBACK_MUSIC_LOOPS[id] ?? 0
}

export class Music {
  playlistKey: string | null
  currentTrack = ''
  private tracks: Track[]
  private cursor = 0
  private channel?: HTMLAudioElement
  private now = 0
  private deadline = 0
  private fade = 100
  private fading = false
  private playing = false
  private loading = false
  private unlocked = false
  private focused = true
  private volume = 20

  constructor(
    tracks: Track[],
    key: string | null = null,
    private loops?: Record<string, MusicLoop>,
  ) {
    this.tracks = tracks
    this.playlistKey = key
    const unlock = () => {
      if (this.unlocked) return
      this.unlocked = true
      if (!this.playing) {
        if (this.tracks.length) this.startTrack()
        else if (this.currentTrack) this.start(this.currentTrack)
      } else this.playChannel()
    }
    window.addEventListener('keydown', unlock)
    window.addEventListener('pointerdown', unlock)
    window.addEventListener('blur', () => {
      this.focused = false
      this.channel?.pause()
    })
    window.addEventListener('focus', () => {
      this.focused = true
      this.playChannel()
    })
  }

  get playlistTracks() {
    return this.tracks
  }

  private playChannel() {
    if (this.unlocked && this.focused && this.playing)
      this.channel?.play().catch((error) => {
        if (error.name === 'NotAllowedError') this.unlocked = false
        else if (error.name !== 'AbortError') console.error(error)
      })
  }

  private applyVolume() {
    if (this.channel) this.channel.volume = musicFadeGain(this.volume, this.fade)
  }

  setVolume(percent: number) {
    this.volume = Math.max(0, Math.min(100, Math.trunc(percent)))
    this.applyVolume()
  }

  loadPlaylist(tracks: Track[], key: string | null = null) {
    this.tracks = tracks
    this.playlistKey = key
    this.cursor = 0
    if (this.playing) this.fadeOut()
  }

  play(name: string) {
    this.tracks = []
    this.playlistKey = null
    this.cursor = 0
    this.start(name)
  }

  stop() {
    this.channel?.pause()
    this.channel = undefined
    this.playing = false
    this.fading = false
  }

  pauseLoading() {
    this.loading = true
    this.stop()
  }

  resumeLoading() {
    this.loading = false
  }

  private fadeOut() {
    if (!this.fading && this.playing) {
      this.fading = true
      this.fade = 100
    }
  }

  private start(name: string) {
    this.currentTrack = name
    this.channel?.pause()
    this.channel = undefined
    this.fading = false
    this.fade = 100
    this.playing = false
    if (!name || !this.unlocked) return
    const channel = new Audio('game/music/' + name + '.ogg')
    this.channel = channel
    const loopStart = musicLoopStart(name, this.loops)
    if (loopStart > 0) {
      channel.loop = false
      channel.addEventListener('ended', () => {
        if (this.channel !== channel || !this.playing) return
        channel.currentTime = loopStart
        this.playChannel()
      })
    } else {
      channel.loop = true
    }
    channel.volume = musicFadeGain(this.volume, 100)
    this.playing = true
    this.playChannel()
  }

  private startTrack() {
    if (!this.tracks.length) return
    const [name, seconds] = this.tracks[this.cursor]
    this.deadline = this.now + seconds * 1000
    this.start(name)
  }

  tick() {
    if (!this.focused || !this.unlocked || this.loading) return
    this.now += 16
    if (this.fading) {
      if (this.fade <= 0) this.stop()
      else {
        this.fade = Math.max(0, this.fade - 1)
        this.applyVolume()
      }
    }
    if (!this.tracks.length) return
    if (!this.playing) {
      this.startTrack()
      return
    }
    if (!this.fading && this.now > this.deadline) {
      this.fadeOut()
      this.cursor = (this.cursor + 1) % this.tracks.length
    }
  }
}
