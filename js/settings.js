// Settings: validated, persisted in LocalStorage, observable.
import { Emitter, clamp } from './utils.js';

const KEY = 'lastlight.settings.v1';

export const DEFAULT_BINDINGS = {
  forward: 'KeyW', back: 'KeyS', left: 'KeyA', right: 'KeyD',
  jump: 'Space', crouch: 'KeyC', sprint: 'ShiftLeft',
  reload: 'KeyR', use: 'KeyE', flashlight: 'KeyF', mask: 'KeyG', medkit: 'KeyH',
  weapon1: 'Digit1', weapon2: 'Digit2', weapon3: 'Digit3', weapon4: 'Digit4', weapon5: 'Digit5',
  nextWeapon: 'KeyX', prevWeapon: 'KeyZ', journal: 'Tab',
};

export const BINDING_LABELS = {
  forward: 'Move forward', back: 'Move backward', left: 'Strafe left', right: 'Strafe right',
  jump: 'Jump', crouch: 'Crouch', sprint: 'Sprint', reload: 'Reload', use: 'Interact',
  flashlight: 'Flashlight', mask: 'Gas mask', medkit: 'Use medkit',
  weapon1: 'Weapon 1 (Pistol)', weapon2: 'Weapon 2 (SMG)', weapon3: 'Weapon 3 (Shotgun)',
  weapon4: 'Weapon 4 (Rifle)', weapon5: 'Weapon 5 (Heavy)', nextWeapon: 'Next weapon',
  prevWeapon: 'Previous weapon', journal: 'Journal / objectives',
};

export const QUALITY = {
  low:    { shadows: false, shadowMap: 512,  bloom: false, lights: 3, particles: 500,  decals: 24, texSize: 256, normalMaps: false, viewDist: 38, mist: 0,  motes: 40,  pixelCap: 1, pixels: 1.0e6 },
  medium: { shadows: true,  shadowMap: 512,  bloom: false, lights: 4, particles: 900,  decals: 48, texSize: 512, normalMaps: true,  viewDist: 52, mist: 8,  motes: 90,  pixelCap: 1.25, pixels: 2.1e6 },
  high:   { shadows: true,  shadowMap: 1024, bloom: true,  lights: 6, particles: 1600, decals: 96, texSize: 512, normalMaps: true,  viewDist: 70, mist: 16, motes: 160, pixelCap: 1.5, pixels: 3.7e6 },
};

const DEFAULTS = {
  quality: 'medium', adaptive: true, resScale: 1, sensitivity: 1, invertY: false,
  master: 0.8, music: 0.5, sfx: 0.9, fov: 75, difficulty: 1, showFps: false, headBob: true,
  displayMode: 'fill', uiScale: 1, autoFullscreen: false,
  bindings: { ...DEFAULT_BINDINGS },
};

class Settings extends Emitter {
  constructor() { super(); this.v = JSON.parse(JSON.stringify(DEFAULTS)); }

  load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return;
      this.v = this.validate(JSON.parse(raw));
    } catch (e) {
      console.warn('Settings corrupted, using defaults', e);
      this.v = this.validate({});
      try { localStorage.removeItem(KEY); } catch (_) {}
    }
  }

  validate(o) {
    const d = DEFAULTS, r = {};
    if (!o || typeof o !== 'object') o = {};
    const num = (k, a, b) => { r[k] = typeof o[k] === 'number' && isFinite(o[k]) ? clamp(o[k], a, b) : d[k]; };
    const bool = (k) => { r[k] = typeof o[k] === 'boolean' ? o[k] : d[k]; };
    r.quality = QUALITY[o.quality] ? o.quality : d.quality;
    r.displayMode = ['fill', '16:9', '16:10', '21:9', '4:3'].includes(o.displayMode) ? o.displayMode : d.displayMode;
    bool('autoFullscreen'); bool('adaptive'); bool('invertY'); bool('showFps'); bool('headBob');
    num('resScale', 0.4, 1); num('uiScale', 0.7, 1.5); num('sensitivity', 0.1, 4); num('master', 0, 1); num('music', 0, 1);
    num('sfx', 0, 1); num('fov', 60, 110); num('difficulty', 0, 2);
    r.difficulty = Math.round(r.difficulty);
    r.bindings = { ...DEFAULT_BINDINGS };
    if (o.bindings && typeof o.bindings === 'object') {
      for (const k of Object.keys(DEFAULT_BINDINGS)) {
        if (typeof o.bindings[k] === 'string' && o.bindings[k].length < 24) r.bindings[k] = o.bindings[k];
      }
    }
    return r;
  }

  save() { try { localStorage.setItem(KEY, JSON.stringify(this.v)); } catch (e) { /* storage full/blocked */ } }
  get(k) { return this.v[k]; }
  set(k, val) { this.v[k] = val; this.save(); this.emit('change', k, val); }
  setBinding(action, code) {
    for (const k in this.v.bindings) if (this.v.bindings[k] === code && k !== action) this.v.bindings[k] = this.v.bindings[action];
    this.v.bindings[action] = code; this.save(); this.emit('change', 'bindings', this.v.bindings);
  }
  resetBindings() { this.v.bindings = { ...DEFAULT_BINDINGS }; this.save(); this.emit('change', 'bindings', this.v.bindings); }
  resetAll() { this.v = this.validate({}); this.save(); this.emit('change', '*'); }
  get q() { return QUALITY[this.v.quality]; }
}

export const settings = new Settings();
