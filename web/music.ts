export type Track = [string, number]

// Each file contains a single tracker traversal. The INI timer, not the
// length of the module, determines when to begin the 100-tick fade.
export class Music {
  private cursor = 0
  private channel?: HTMLAudioElement
  private saved?: HTMLAudioElement
  private deadline = 0
  private remaining = 0
  private fade = 100
  private unlocked = false
  private focused = true
  private special = false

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

  private load(name: string) {
    this.channel?.pause()
    this.channel = new Audio('game/music/' + name + '.ogg')
    this.channel.loop = true
    this.channel.volume = 0.5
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
    this.channel.volume = 0.5 * (--this.fade / 100)
    if (!this.fade) {
      this.cursor = (this.cursor + 1) % this.tracks.length
      this.next()
    }
  }

  interrupt(name: string) {
    this.saved = this.channel
    this.remaining = this.deadline - performance.now()
    this.special = true
    this.load(name)
  }

  resume() {
    this.channel?.pause()
    this.channel = this.saved
    this.saved = undefined
    this.special = false
    this.deadline = performance.now() + this.remaining
    if (this.channel) this.play()
    else if (this.unlocked) this.next()
  }
}
