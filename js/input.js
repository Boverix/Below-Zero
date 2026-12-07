// Keyboard / mouse / gamepad input with rebindable actions and pointer lock.
import { settings } from './settings.js';

const PAD = { jump: 0, crouch: 1, reload: 2, use: 3, prevWeapon: 4, nextWeapon: 5, journal: 8, sprint: 10, flashlight: 11, medkit: 12, mask: 14 };

export class Input {
  constructor(el) {
    this.el = el;
    this.keys = new Set();
    this.pressedKeys = new Set();
    this.mouse = [false, false, false];
    this.mousePressed = [false, false, false];
    this.dx = 0; this.dy = 0; this.wheel = 0;
    this.locked = false; this.fallback = false; this.enabled = false;
    this.touchDown = new Set(); this.touchPressed = new Set(); this.touchMove = { x: 0, z: 0 }; this.touchLook = { x: 0, y: 0 }; this.touchFire = false; this.touchAim = false;
    this.virtual = new Set();           // actions forced on (tests / touch)
    this.virtualPressed = new Set();
    this.padPrev = []; this.padPressed = new Set(); this.padDown = new Set();
    this.padMove = { x: 0, z: 0 }; this.padLook = { x: 0, y: 0 };
    this.padFire = false; this.padAim = false;
    this.onPauseRequest = null; this.onRebind = null; this.rebinding = null;
    this.byCode = {};
    this.rebuild();
    settings.on('change', () => this.rebuild());

    window.addEventListener('keydown', (e) => {
      if (this.rebinding) { e.preventDefault(); const a = this.rebinding; this.rebinding = null; if (e.code !== 'Escape') settings.setBinding(a, e.code); this.onRebind && this.onRebind(a, e.code); return; }
      if (!this.enabled) return;
      if (e.code === 'Tab' || e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
      if (!e.repeat) this.pressedKeys.add(e.code);
      this.keys.add(e.code);
      if (e.code === 'Escape' && this.fallback && this.onPauseRequest) this.onPauseRequest();
      if (e.code === 'KeyP' && this.onPauseRequest) this.onPauseRequest();
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => { this.keys.clear(); this.mouse.fill(false); });
    el.addEventListener('mousedown', (e) => { if (!this.enabled) return; this.mouse[e.button] = true; this.mousePressed[e.button] = true; e.preventDefault(); });
    window.addEventListener('mouseup', (e) => { this.mouse[e.button] = false; });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('mousemove', (e) => {
      if (!this.enabled || !(this.locked || this.fallback)) return;
      this.dx += e.movementX || 0; this.dy += e.movementY || 0;
    });
    window.addEventListener('wheel', (e) => { if (this.enabled) this.wheel += Math.sign(e.deltaY); }, { passive: true });
    document.addEventListener('pointerlockchange', () => {
      const was = this.locked;
      this.locked = document.pointerLockElement === el;
      if (was && !this.locked && this.enabled && this.onPauseRequest) this.onPauseRequest();
    });
    document.addEventListener('pointerlockerror', () => { this.fallback = true; });
  }

  rebuild() {
    this.byCode = {};
    const b = settings.v.bindings;
    for (const a in b) (this.byCode[b[a]] ||= []).push(a);
  }

  requestLock() {
    if (this.touchMode) { this.fallback = true; return; }
    if (!this.el.requestPointerLock) { this.fallback = true; return; }
    try {
      const p = this.el.requestPointerLock();
      if (p && p.catch) p.catch(() => { this.fallback = true; });
    } catch (e) { this.fallback = true; }
  }
  exitLock() { if (document.pointerLockElement) document.exitPointerLock(); this.locked = false; }

  down(action) {
    if (this.virtual.has(action) || this.touchDown.has(action)) return true;
    if (this.keys.has(settings.v.bindings[action])) return true;
    return this.padDown.has(action);
  }
  pressed(action) {
    if (this.virtualPressed.has(action) || this.touchPressed.has(action)) return true;
    if (this.pressedKeys.has(settings.v.bindings[action])) return true;
    return this.padPressed.has(action);
  }
  get fire() { return this.mouse[0] || this.padFire || this.touchFire || this.virtual.has('fire'); }
  get firePressed() { return this.mousePressed[0] || this._touchFireEdge || this.virtualPressed.has('fire'); }
  get aim() { return this.mouse[2] || this.padAim || this.touchAim || this.virtual.has('aim'); }

  moveAxis(out) {
    let x = 0, z = 0;
    if (this.down('forward')) z += 1; if (this.down('back')) z -= 1;
    if (this.down('right')) x += 1; if (this.down('left')) x -= 1;
    x += this.padMove.x + this.touchMove.x; z += this.padMove.z + this.touchMove.z;
    const l = Math.hypot(x, z); if (l > 1) { x /= l; z /= l; }
    out.x = x; out.z = z; return out;
  }

  /** Mouse look delta (radians) plus gamepad look contribution. */
  consumeLook(dt, out) {
    const k = 0.0022 * settings.v.sensitivity;
    out.x = this.dx * k + this.padLook.x * 2.8 * settings.v.sensitivity * dt;
    out.y = this.dy * k + this.padLook.y * 2.2 * settings.v.sensitivity * dt;
    out.x += this.touchLook.x * k * 1.5; out.y += this.touchLook.y * k * 1.5; this.touchLook.x = this.touchLook.y = 0;
    this.dx = 0; this.dy = 0; return out;
  }

  pollGamepad() {
    this.padPressed.clear(); this.padDown.clear();
    this.padMove.x = this.padMove.z = 0; this.padLook.x = this.padLook.y = 0; this.padFire = this.padAim = false;
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const gp = pads && [...pads].find((g) => g && g.connected);
    if (!gp) return;
    const dz = (v) => (Math.abs(v) < 0.18 ? 0 : v);
    this.padMove.x = dz(gp.axes[0] || 0); this.padMove.z = -dz(gp.axes[1] || 0);
    this.padLook.x = dz(gp.axes[2] || 0); this.padLook.y = dz(gp.axes[3] || 0);
    const btn = (i) => !!(gp.buttons[i] && gp.buttons[i].pressed);
    this.padFire = btn(7) || (gp.buttons[7] && gp.buttons[7].value > 0.4);
    this.padAim = btn(6) || (gp.buttons[6] && gp.buttons[6].value > 0.4);
    for (const a in PAD) {
      const i = PAD[a], d = btn(i);
      if (d) this.padDown.add(a);
      if (d && !this.padPrev[i]) this.padPressed.add(a);
      this.padPrev[i] = d;
    }
    if (btn(9) && !this.padPrev[9]) { this.padPrev[9] = true; this.onPauseRequest && this.onPauseRequest(); } else if (!btn(9)) this.padPrev[9] = false;
    this.padActive = true;
  }

  endFrame() {
    this.pressedKeys.clear(); this.mousePressed[0] = this.mousePressed[1] = this.mousePressed[2] = false;
    this.virtualPressed.clear(); this.touchPressed.clear(); this._touchFireEdge = false; this.wheel = 0;
  }

  // test helpers
  sim(action, on = true) { if (on) { this.virtual.add(action); this.virtualPressed.add(action); } else this.virtual.delete(action); }
}
