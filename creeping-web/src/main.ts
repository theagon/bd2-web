import './shims';
import { Game } from './game';
import { Ui } from './ui';

const ui = new Ui();
const game = new Game(ui);
(window as any).__game = game;
(window as any).__ui = ui;

async function boot() {
  await game.init();
  ui.setLoading(0.82, 'Polishing armour...');
  await game.skins.preload(['spider', 'triton_warrior', 'triton_shaman', 'spider_boss', 'sly']);
  ui.setLoading(1, 'Ready');
  game.startLoop();
  ui.showTitle(game.hasSave());
  (window as any).__ready = true;
}

boot().catch((err) => {
  console.error(err);
  const pre = document.createElement('pre');
  pre.style.cssText = 'position:fixed;left:10px;top:10px;color:#f88;z-index:99;white-space:pre-wrap;max-width:90vw';
  pre.textContent = String(err?.stack || err);
  document.body.appendChild(pre);
});
