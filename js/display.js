// Viewport / stage sizing: fill, fixed aspect letterbox, UI scale, fullscreen helpers.
import { settings } from './settings.js';

export const ASPECTS = { fill: 0, '16:9': 16 / 9, '16:10': 16 / 10, '21:9': 21 / 9, '4:3': 4 / 3 };

export function viewportSize() {
  const de = document.documentElement;
  let w = window.innerWidth || de.clientWidth || 640, h = window.innerHeight || de.clientHeight || 360;
  return { w: Math.max(240, Math.round(w)), h: Math.max(180, Math.round(h)) };
}

export function computeStage(vw, vh, mode) {
  const a = ASPECTS[mode] || 0;
  if (!a) return { x: 0, y: 0, w: vw, h: vh };
  let w = vw, h = Math.round(vw / a);
  if (h > vh) { h = vh; w = Math.round(vh * a); }
  return { x: Math.floor((vw - w) / 2), y: Math.floor((vh - h) / 2), w, h };
}

/** Positions #app as the stage and scales HUD / menus to the stage size. */
export function applyStage(stage, isTouch) {
  const app = document.getElementById('app'); if (!app) return;
  const s = app.style; s.position = 'fixed'; s.inset = 'auto'; s.left = stage.x + 'px'; s.top = stage.y + 'px'; s.width = stage.w + 'px'; s.height = stage.h + 'px';
  const u = settings.v.uiScale;
  const hud = Math.min(1.8, Math.max(0.6, stage.h / (isTouch ? 400 : 720))) * u;
  const menu = Math.min(1.6, Math.max(0.6, stage.h / 680)) * u;
  const set = (id, z) => { const el = document.getElementById(id); if (el) el.style.zoom = z.toFixed(3); };
  set('hud', hud); set('screens', menu);
  app.dataset.aspect = (stage.w / stage.h).toFixed(2);
}

export function isFullscreen() { return !!(document.fullscreenElement || document.webkitFullscreenElement); }

export async function setFullscreen(on) {
  const el = document.documentElement;
  try {
    if (on && !isFullscreen()) {
      const f = el.requestFullscreen || el.webkitRequestFullscreen;
      if (f) { await f.call(el, { navigationUI: 'hide' }); }
      try { if (screen.orientation && screen.orientation.lock) await screen.orientation.lock('landscape'); } catch (e) { /* not supported / not allowed */ }
    } else if (!on && isFullscreen()) {
      try { if (screen.orientation && screen.orientation.unlock) screen.orientation.unlock(); } catch (e) { /* ignore */ }
      const f = document.exitFullscreen || document.webkitExitFullscreen; if (f) await f.call(document);
    }
  } catch (e) { /* user gesture missing or denied */ }
  return isFullscreen();
}
export const fullscreenToggle = () => setFullscreen(!isFullscreen());
export const fullscreenSupported = () => !!(document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen);
