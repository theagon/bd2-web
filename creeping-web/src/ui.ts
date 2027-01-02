import { assetUrl } from './util';

const $ = (id: string) => document.getElementById(id)!;

export interface UiCallbacks {
  onNew: () => void;
  onContinue: () => void;
  onResume: () => void;
  onSave: () => void;
  onLoad: () => void;
  onRestart: () => void;
  onQuit: () => void;
  onEndTitle: () => void;
  onEndRetry: () => void;
  onNextLevel: () => void;
  onSelectLevel: (levelId: string) => void;
}

interface MapCfg { img: string; w: number; h: number; zx: number; zy: number; kuv: number; }

const MAP_CFGS: Record<number, MapCfg> = {
  0: { img: '', w: 256, h: 256, zx: 128, zy: 128, kuv: 1 },
  1: { img: 'map_level1.png', w: 2048, h: 1409, zx: 234, zy: 1054, kuv: 3.4 },
  2: { img: 'map_level2.png', w: 1470, h: 1550, zx: 338, zy: 954, kuv: 3.9 },
  3: { img: 'map_level3.png', w: 1878, h: 702, zx: 1374, zy: 374, kuv: 1.87 },
  4: { img: 'map_level4.png', w: 1050, h: 903, zx: 455, zy: 459, kuv: 0.86 },
  5: { img: 'map_level5.png', w: 663, h: 1254, zx: 291, zy: 903, kuv: 2.9 },
  6: { img: 'map_level6.png', w: 1169, h: 835, zx: 1035, zy: 590, kuv: 1.41 },
  7: { img: 'map_level7.png', w: 902, h: 850, zx: 180, zy: 1050, kuv: 1.21 },
  8: { img: 'map_level8.png', w: 896, h: 465, zx: 747, zy: 248, kuv: 1.8 },
  9: { img: 'map_level9.png', w: 1001, h: 920, zx: 450, zy: 523, kuv: 2.95 },
};

export interface DialogPage {
  portrait: string;
  name: string;
  text: string;
}

export interface MinimapState {
  px: number;
  pz: number;
  yaw: number;
  companion?: { x: number; z: number };
  enemies: { x: number; z: number; boss?: boolean }[];
  target?: { x: number; z: number };
  saves: { x: number; z: number }[];
}

export class Ui {
  private cb!: UiCallbacks;
  private mapImg: HTMLImageElement | null = null;
  private mapCfg: MapCfg = MAP_CFGS[1];
  private mapScale = 1;
  private mapOff: [number, number] = [0, 0];
  private dialogPages: DialogPage[] = [];
  private dialogIndex = 0;
  private dialogDone: (() => void) | null = null;
  private mapBig = false;
  private lastPrompt = '';
  minimapCtx: CanvasRenderingContext2D;

  constructor() {
    this.minimapCtx = ($('minimap') as HTMLCanvasElement).getContext('2d')!;
  }

  init(cb: UiCallbacks) {
    this.cb = cb;
    const img = (id: string, path: string) => { const el = $(id) as HTMLImageElement; el.src = assetUrl(path); };
    img('loading-logo', 'game/ui/logo.png');
    img('title-logo', 'game/ui/logo.png');
    img('portrait-thorvald', 'game/ui/thorvald.png');
    img('portrait-fafnir', 'game/ui/fafnir.png');
    $('title').style.backgroundImage = `url(${assetUrl('game/ui/main_bg.png')})`;
    for (const b of document.querySelectorAll<HTMLButtonElement>('.btn')) {
      b.style.backgroundImage = `url(${assetUrl('game/ui/button.png')})`;
    }
    for (const id of ['title-level', 'pause-level']) {
      const sel = $(id) as HTMLSelectElement;
      for (const lvl of ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0']) {
        const opt = document.createElement('option');
        opt.value = 'level0' + lvl;
        opt.textContent = lvl === '0' ? 'Город (уровень 0)' : `Уровень ${lvl}`;
        sel.appendChild(opt);
      }
      sel.addEventListener('change', () => this.cb.onSelectLevel(sel.value));
    }
    $('btn-end-next').addEventListener('click', () => this.cb.onNextLevel());
    this.setLevel(1);
    $('btn-new').addEventListener('click', () => this.cb.onNew());
    $('btn-continue').addEventListener('click', () => this.cb.onContinue());
    $('btn-resume').addEventListener('click', () => this.cb.onResume());
    $('btn-save').addEventListener('click', () => this.cb.onSave());
    $('btn-load').addEventListener('click', () => this.cb.onLoad());
    $('btn-restart').addEventListener('click', () => this.cb.onRestart());
    $('btn-quit').addEventListener('click', () => this.cb.onQuit());
    $('btn-end-title').addEventListener('click', () => this.cb.onEndTitle());
    $('btn-end-retry').addEventListener('click', () => this.cb.onEndRetry());
    $('dialog').addEventListener('click', () => this.advanceDialog());
  }

  setLoading(pct: number, text: string) {
    ($('loading-bar') as HTMLElement).style.width = Math.round(pct * 100) + '%';
    $('loading-text').textContent = text;
  }

  hideLoading() { $('loading').classList.add('hidden'); }

  showTitle(hasSave: boolean) {
    $('title').classList.remove('hidden');
    $('hud').classList.add('hidden');
    $('pause').classList.add('hidden');
    $('end').classList.add('hidden');
    $('loading').classList.add('hidden');
    ($('btn-continue') as HTMLButtonElement).disabled = !hasSave;
  }

  hideTitle() { $('title').classList.add('hidden'); }

  setLevel(levelNum: number) {
    this.mapCfg = MAP_CFGS[levelNum] ?? MAP_CFGS[1];
    const label = levelNum === 0 ? 'Уровень 0 · Город · [M]' : `Уровень ${levelNum} · [M]`;
    $('map-label').textContent = label;
    for (const id of ['title-level', 'pause-level']) {
      const sel = $(id) as HTMLSelectElement;
      if (sel) sel.value = `level0${levelNum}`;
    }
    if (!this.mapCfg.img) { this.mapImg = null; return; }
    const m = new Image();
    const cfg = this.mapCfg;
    m.onload = () => { if (this.mapCfg === cfg) this.mapImg = m; };
    m.src = assetUrl('game/ui/' + this.mapCfg.img);
  }

  showHud() { $('hud').classList.remove('hidden'); }

  setHero(key: string, data: { hp: number; maxHp: number; weapon: string; active: boolean; alive: boolean }) {
    const card = $('card-' + key);
    card.classList.toggle('active', data.active);
    card.classList.toggle('dead', !data.alive);
    $('hp-' + key).style.width = Math.max(0, Math.min(100, (data.hp / data.maxHp) * 100)) + '%';
    $('weapon-' + key).textContent = data.weapon;
  }

  setStats(gold: number, crystals: number, potions: number) {
    $('gold').textContent = String(gold);
    $('crystals').textContent = String(crystals);
    $('potions').textContent = String(potions);
  }

  setObjective(text: string, extra = '') {
    $('obj-text').textContent = text;
    $('obj-extra').textContent = extra;
  }

  setBoss(name: string, frac: number | null) {
    const wrap = $('boss-wrap');
    if (frac === null) { wrap.classList.add('hidden'); return; }
    wrap.classList.remove('hidden');
    $('boss-name').textContent = name;
    $('boss-fill').style.width = Math.max(0, Math.min(100, frac * 100)) + '%';
  }

  toast(text: string) {
    const box = $('toasts');
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = text;
    box.appendChild(el);
    while (box.children.length > 4) box.firstElementChild?.remove();
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 450); }, 2600);
  }

  setPrompt(text: string | null) {
    const t = text ?? '';
    if (t === this.lastPrompt) return;
    this.lastPrompt = t;
    const el = $('prompt');
    if (!text) { el.classList.remove('on'); return; }
    $('prompt-text').textContent = text;
    el.classList.add('on');
  }

  showDialog(pages: DialogPage[], onDone?: () => void) {
    this.dialogPages = pages;
    this.dialogIndex = 0;
    this.dialogDone = onDone ?? null;
    $('dialog').classList.remove('hidden');
    this.renderDialogPage();
  }

  private renderDialogPage() {
    const p = this.dialogPages[this.dialogIndex];
    if (!p) return;
    ($('dlg-portrait') as HTMLImageElement).src = assetUrl(p.portrait);
    $('dlg-name').textContent = p.name;
    $('dlg-text').textContent = p.text;
  }

  advanceDialog() {
    if ($('dialog').classList.contains('hidden')) return;
    this.dialogIndex++;
    if (this.dialogIndex >= this.dialogPages.length) {
      this.closeDialog();
      const cb = this.dialogDone;
      this.dialogDone = null;
      if (cb) cb();
    } else this.renderDialogPage();
  }

  closeDialog() { $('dialog').classList.add('hidden'); }
  dialogOpen() { return !$('dialog').classList.contains('hidden'); }

  showPause(info: string, hasSave: boolean) {
    $('pause').classList.remove('hidden');
    $('pause-info').textContent = info;
    ($('btn-load') as HTMLButtonElement).disabled = !hasSave;
  }

  hidePause() { $('pause').classList.add('hidden'); }

  showEnd(victory: boolean, stats: { gold: number; crystals: number; kills: number; time: string }, hasNext = false, title?: string, text?: string) {
    $('end').classList.remove('hidden');
    $('btn-end-next').classList.toggle('hidden', !hasNext);
    $('end-title').textContent = title ?? (victory ? 'Победа!' : 'Поражение');
    $('end-text').textContent = text ?? (victory
      ? 'Королева пауков повержена, и ползучие тени отступают из долины. Мир возвращается в земли гномов.'
      : 'Герои пали во тьме. Восстаньте снова и доведите дело до конца.');
    $('end-stats').innerHTML = `<span>Золото: ${stats.gold}</span><span>Кристаллы: ${stats.crystals}</span><span>Побеждено: ${stats.kills}</span><span>Время: ${stats.time}</span>`;
    ($('btn-end-retry') as HTMLButtonElement).textContent = victory ? 'Играть снова' : 'Загрузить игру';
  }

  hideEnd() { $('end').classList.add('hidden'); }

  flashDamage() {
    const el = $('damage-flash');
    el.style.opacity = '1';
    setTimeout(() => { el.style.opacity = '0'; }, 130);
  }

  fade(on: boolean) { $('fade').style.opacity = on ? '1' : '0'; }

  toggleMap(force?: boolean) {
    this.mapBig = force ?? !this.mapBig;
    $('minimap-wrap').classList.toggle('big', this.mapBig);
  }

  mapOpen() { return this.mapBig; }

  private toMap(x: number, z: number): [number, number] {
    const c = this.mapCfg;
    const px = c.zx + x * c.kuv, py = c.zy - z * c.kuv;
    return [px * this.mapScale + this.mapOff[0], py * this.mapScale + this.mapOff[1]];
  }

  drawMinimap(s: MinimapState) {
    const ctx = this.minimapCtx;
    const c = this.mapCfg;
    this.mapScale = Math.min(460 / c.w, 316 / c.h);
    this.mapOff = [(460 - c.w * this.mapScale) / 2, (316 - c.h * this.mapScale) / 2];
    ctx.clearRect(0, 0, 460, 316);
    ctx.fillStyle = '#1a120b';
    ctx.fillRect(0, 0, 460, 316);
    if (this.mapImg) ctx.drawImage(this.mapImg, this.mapOff[0], this.mapOff[1], c.w * this.mapScale, c.h * this.mapScale);
    else { ctx.fillStyle = '#241a10'; ctx.fillRect(0, 0, 460, 316); }
    ctx.fillStyle = 'rgba(8, 5, 2, 0.25)';
    ctx.fillRect(0, 0, 460, 316);
    for (const sv of s.saves) {
      const [mx, my] = this.toMap(sv.x, sv.z);
      ctx.fillStyle = '#6fd0ff';
      ctx.fillRect(mx - 3, my - 3, 6, 6);
      ctx.strokeStyle = '#0b2f4a';
      ctx.strokeRect(mx - 3, my - 3, 6, 6);
    }
    for (const e of s.enemies) {
      const [mx, my] = this.toMap(e.x, e.z);
      ctx.beginPath();
      ctx.arc(mx, my, e.boss ? 6 : 3, 0, Math.PI * 2);
      ctx.fillStyle = e.boss ? '#ff3b30' : '#e0453a';
      ctx.fill();
      if (e.boss) { ctx.strokeStyle = '#ffd0c0'; ctx.lineWidth = 2; ctx.stroke(); }
    }
    if (s.target) {
      const [mx, my] = this.toMap(s.target.x, s.target.z);
      const pulse = 5 + Math.sin(performance.now() / 220) * 2;
      ctx.save();
      ctx.translate(mx, my);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = '#ffd45e';
      ctx.strokeStyle = '#4a2c05';
      ctx.lineWidth = 2;
      ctx.fillRect(-pulse, -pulse, pulse * 2, pulse * 2);
      ctx.strokeRect(-pulse, -pulse, pulse * 2, pulse * 2);
      ctx.restore();
    }
    if (s.companion) {
      const [cx, cy] = this.toMap(s.companion.x, s.companion.z);
      ctx.beginPath();
      ctx.arc(cx, cy, 3.5, 0, Math.PI * 2);
      ctx.fillStyle = '#7fe08a';
      ctx.fill();
    }
    const [hx, hy] = this.toMap(s.px, s.pz);
    ctx.save();
    ctx.translate(hx, hy);
    ctx.rotate(-s.yaw);
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(5.5, 6);
    ctx.lineTo(0, 3);
    ctx.lineTo(-5.5, 6);
    ctx.closePath();
    ctx.fillStyle = '#fff2a8';
    ctx.strokeStyle = '#3a2206';
    ctx.lineWidth = 2;
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = 'rgba(240,197,106,0.65)';
    ctx.lineWidth = 3;
    ctx.strokeRect(1.5, 1.5, 457, 313);
  }
}
