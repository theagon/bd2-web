import { assetUrl } from './util';

const SFX_NAMES = [
  'coin1', 'coin2', 'coin3', 'crystal1', 'crystal2', 'crystal3', 'health', 'key', 'crystal_all',
  'axe_swish', 'axe_hit', 'axe_hitchar', 'staff_shoot', 'staff_sphere', 'magic_effect', 'staff_flying', 'staff_explosion',
  'swish_left', 'swish_right', 'stab_body', 'stab_block', 'spider_attack', 'spider_damage', 'spider_death',
  'club_swish', 'club_hit', 'triton_damage', 'triton_death', 'triton_growl', 'fireball_shoot', 'fireball_explosion', 'shaman_growl',
  'lever', 'step1', 'step2', 'step3', 'bird1', 'bird5', 'brook',
];

export class AudioManager {
  private ctx: AudioContext | null = null;
  private sfxBuffers = new Map<string, AudioBuffer>();
  private pending = new Map<string, Promise<AudioBuffer | null>>();
  private music = new Map<string, HTMLAudioElement>();
  private musicVol = new Map<string, number>();
  private currentMusic = '';
  private targetVol: Record<string, number> = {};
  private masterSfx: GainNode | null = null;
  enabled = true;

  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    try {
      const AC = (window as any).AudioContext || (window as any).webkitAudioContext;
      this.ctx = new AC();
      this.masterSfx = this.ctx!.createGain();
      this.masterSfx.gain.value = 0.7;
      this.masterSfx.connect(this.ctx!.destination);
      for (const n of SFX_NAMES) this.loadSfx(n);
    } catch { this.enabled = false; }
  }

  private async loadSfx(name: string): Promise<AudioBuffer | null> {
    if (!this.ctx) return null;
    const cached = this.sfxBuffers.get(name);
    if (cached) return cached;
    const p = this.pending.get(name);
    if (p) return p;
    const load = (async () => {
      try {
        const res = await fetch(assetUrl(`game/audio/${name}.ogg`));
        if (!res.ok) return null;
        const arr = await res.arrayBuffer();
        const buf = await this.ctx!.decodeAudioData(arr);
        this.sfxBuffers.set(name, buf);
        return buf;
      } catch { return null; }
    })();
    this.pending.set(name, load);
    return load;
  }

  sfx(name: string, volume = 0.6, pitch = 1) {
    if (!this.enabled || !this.ctx || !this.masterSfx) return;
    const play = (buf: AudioBuffer | null) => {
      if (!buf || !this.ctx || !this.masterSfx) return;
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = pitch;
      const g = this.ctx.createGain();
      g.gain.value = volume;
      src.connect(g); g.connect(this.masterSfx);
      src.start();
    };
    const cached = this.sfxBuffers.get(name);
    if (cached) play(cached);
    else this.loadSfx(name).then(play);
  }

  private ensureMusic(name: string): HTMLAudioElement {
    let el = this.music.get(name);
    if (!el) {
      el = new Audio(assetUrl(`game/audio/${name}.ogg`));
      el.loop = true;
      el.preload = 'auto';
      el.volume = 0;
      this.music.set(name, el);
      this.musicVol.set(name, 0);
    }
    return el;
  }

  playMusic(name: string) {
    if (this.currentMusic === name) return;
    this.currentMusic = name;
    for (const k of Object.keys(this.targetVol)) this.targetVol[k] = 0;
    for (const k of this.musicVol.keys()) this.targetVol[k] = 0;
    this.targetVol[name] = name === 'main_theme' ? 0.45 : 0.34;
    if (!this.enabled) return;
    const el = this.ensureMusic(name);
    el.play().catch(() => {});
  }

  stopMusic() {
    this.currentMusic = '';
    for (const k of Object.keys(this.targetVol)) this.targetVol[k] = 0;
  }

  update(dt: number) {
    if (!this.enabled) return;
    for (const [name, el] of this.music) {
      const target = this.targetVol[name] ?? 0;
      const cur = this.musicVol.get(name) ?? 0;
      const next = cur + (target - cur) * Math.min(1, dt * 2.5);
      this.musicVol.set(name, next);
      el.volume = Math.max(0, Math.min(1, next));
      if (next > 0.005 && el.paused && this.currentMusic) el.play().catch(() => {});
      if (next <= 0.005 && !el.paused && target === 0) el.pause();
    }
  }
}
