export type Track = [string, number]

type SavedTrack = { channel?: HTMLAudioElement; remaining: number }

// Each file contains a single tracker traversal. The INI timer, not the
// length of the module, determines when to begin the 100-tick fade.
export class Music {
  private cursor = 0
  private channel?: HTMLAudioElement
  private stack: SavedTrack[] = []
  private deadline = 0
  private remaining = 0
  private fade = 100
  private unlocked = false
  private focused = true
  private special = false
  private volume = 0.2

  constructor(private tracks: Track[]) {
    const start = () => {
      if (this.unlocked) return
      this.unlocked = true
      if (!this.channel) this.next()
      else this.play()
    }
    window.addEventListener('keydown', start)
    window.addEventListener('pointerdown', start)
    window.addEventListener('blur', () => {
      this.focused = false
      this.channel?.pause()
    })
    window.addEventListener('focus', () => {
      this.focused = true
      this.play()
    })
  }

  private play() {
    if (this.unlocked && this.focused)
      this.channel?.play().catch((error) => {
        if (error.name === 'NotAllowedError') this.unlocked = false
        else if (error.name !== 'AbortError') console.error(error)
      })
  }

  setVolume(percent: number) {
    this.volume = Math.max(0, Math.min(1, percent / 100))
    if (this.channel) this.channel.volume = this.volume * (this.fade / 100)
  }

  // The menu uses the root music_list.ini rather than the selected episode.
  // Keeping the same array avoids restarting the menu theme on sub-menu returns.
  setTracks(tracks: Track[]) {
    if (this.tracks === tracks) return
    this.stack = []
    this.special = false
    this.tracks = tracks
    this.cursor = 0
    this.fade = 100
    this.channel?.pause()
    this.channel = undefined
    this.next()
  }

  private load(name: string) {
    this.channel?.pause()
    this.channel = new Audio('game/music/' + name + '.ogg')
    this.channel.loop = true
    this.fade = 100
    this.channel.volume = this.volume
    this.play()
  }

  private next() {
    if (!this.tracks.length) return
    const [name, seconds] = this.tracks[this.cursor]
    this.deadline = performance.now() + seconds * 1000
    this.fade = 100
    this.load(name)
  }

  tick() {
    if (!this.channel || this.special || !this.focused || performance.now() <= this.deadline) return
    this.channel.volume = this.volume * (--this.fade / 100)
    if (!this.fade) {
      this.cursor = (this.cursor + 1) % this.tracks.length
      this.next()
    }
  }

  interrupt(name: string) {
    this.stack.push({ channel: this.channel, remaining: this.deadline - performance.now() })
    this.special = true
    this.load(name)
  }

  resume() {
    const saved = this.stack.pop()
    this.channel?.pause()
    this.channel = saved?.channel
    this.remaining = saved?.remaining ?? 0
    this.special = this.stack.length > 0
    if (saved) this.deadline = performance.now() + saved.remaining
    if (this.channel) this.play()
    else if (this.unlocked) this.next()
  }

  restore() {
    if (!this.stack.length) return
    const saved = this.stack[0]
    this.stack = []
    this.channel?.pause()
    this.channel = saved.channel
    this.remaining = saved.remaining
    this.special = false
    if (saved) this.deadline = performance.now() + saved.remaining
    if (this.channel) this.play()
    else if (this.unlocked) this.next()
  }
}
