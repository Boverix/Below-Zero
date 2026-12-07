// Entry point: boot, error handling, first-gesture audio unlock.
import { settings } from './settings.js';
import { AudioSystem } from './audio.js';
import { UI } from './ui.js';
import { Game } from './game.js';
import { LEVELS } from './levelData.js';
import { isTouchDevice } from './touch.js';
import { fullscreenToggle, fullscreenSupported } from './display.js';

function fatal(msg) {
  let f = document.getElementById('fatal');
  if (!f) { f = document.createElement('div'); f.id = 'fatal'; document.body.appendChild(f); }
  f.style.display = 'block'; f.textContent = msg;
}

window.addEventListener('error', (e) => { console.error(e.error || e.message); });
window.addEventListener('unhandledrejection', (e) => { console.error(e.reason); });

function webglOK() {
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch (e) { return false; }
}

function boot() {
  if (!webglOK()) { fatal('LAST LIGHT: BELOW ZERO needs WebGL, which is unavailable in this browser.\nTry a current version of Chrome, Firefox, Edge or Safari with hardware acceleration enabled.'); return; }
  const firstRun = !localStorage.getItem('lastlight.settings.v1');
  settings.load();
  if (firstRun && isTouchDevice()) { settings.set('quality', 'low'); settings.set('resScale', 0.75); }
  const audio = new AudioSystem();
  const ui = new UI(LEVELS.map((l) => l.name));
  const canvas = document.getElementById('gl');
  let game;
  try { game = new Game(canvas, ui, audio); } catch (e) { console.error(e); fatal('Failed to start renderer:\n' + (e && e.stack || e)); return; }
  const vol = () => audio.setVolumes(settings.v.master, settings.v.music, settings.v.sfx);
  vol(); settings.on('change', vol);
  const unlock = () => { audio.init(); vol(); };
  window.addEventListener('pointerdown', unlock, { once: false, capture: true });
  window.addEventListener('keydown', unlock, { once: false, capture: true });
  if (fullscreenSupported()) {
    const fb = document.createElement('button'); fb.id = 'fs-btn'; fb.title = 'Toggle fullscreen'; fb.setAttribute('aria-label', 'Toggle fullscreen'); fb.textContent = '⛶';
    fb.addEventListener('click', () => fullscreenToggle()); document.getElementById('app').appendChild(fb);
  }
  game.setState('menu'); ui.show('main');
  window.__LL = { game, ui, audio, settings, input: game.input };
}

boot();
