export type Cheat = 'keys' | 'money' | 'map' | 'compass' | 'end'

const CODES: Record<string, Cheat> = {
  giveallkeys: 'keys',
  givemoney: 'money',
  givemap: 'map',
  givecompas: 'compass',
  theend: 'end',
}

const CODE_LIST = Object.keys(CODES)

export class CheatInput {
  private typed = ''

  get pending() {
    return this.typed.length > 0
  }

  clear() {
    this.typed = ''
  }

  feed(key: string): Cheat | null {
    if (key.length !== 1) {
      this.clear()
      return null
    }
    const char = key.toLowerCase()
    if (char < 'a' || char > 'z') {
      this.clear()
      return null
    }
    this.typed += char
    while (this.typed && !CODE_LIST.some((code) => code.startsWith(this.typed))) {
      this.typed = this.typed.slice(1)
    }
    const cheat = CODES[this.typed]
    if (cheat) {
      this.clear()
      return cheat
    }
    return null
  }
}
