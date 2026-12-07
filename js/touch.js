// On-screen touch controls: floating move stick, drag-to-look, action buttons. Active only on touch devices.
import { settings } from './settings.js';

export const isTouchDevice = () => (('ontouchstart' in window) || navigator.maxTouchPoints > 0) && window.matchMedia('(pointer: coarse)').matches;

const cap = (el, id) => { try { el.setPointerCapture(id); } catch (e) { /* synthetic or finished pointer */ } };

export class TouchControls {
  constructor(input, game) {
    this.input = input; this.game = game; this.visible = false; this.moveId = null; this.lookId = null; this.origin = { x: 0, y: 0 }; this.lastLook = { x: 0, y: 0 };
    const root = this.root = document.createElement('div'); root.id = 'touch'; root.className = 'hidden';
    root.innerHTML = `
      <div class="t-zone t-move"></div><div class="t-zone t-look"></div>
      <div class="t-stick hidden"><i></i></div>
      <button class="tb t-fire" data-h="fire">FIRE</button><button class="tb t-aim" data-h="aim">AIM</button>
      <button class="tb t-jump" data-a="jump">JUMP</button><button class="tb t-crouch" data-t="crouch">CROUCH</button>
      <button class="tb t-reload" data-a="reload">RELOAD</button><button class="tb t-use" data-a="use">USE</button>
      <button class="tb t-weap" data-a="nextWeapon">SWAP</button><button class="tb t-light small" data-a="flashlight">LIGHT</button>
      <button class="tb t-mask small" data-a="mask">MASK</button><button class="tb t-med small" data-a="medkit">MED</button>
      <button class="tb t-journal small" data-a="journal">LOG</button><button class="tb t-pause small" data-p="1">II</button>
      <div class="t-rotate">Rotate your phone to landscape</div>`;
    document.getElementById('app').appendChild(root);
    this.stick = root.querySelector('.t-stick'); this.knob = this.stick.firstElementChild;
    const mv = root.querySelector('.t-move'), lk = root.querySelector('.t-look');
    mv.addEventListener('pointerdown', (e) => this._moveStart(e)); lk.addEventListener('pointerdown', (e) => { this.lookId = e.pointerId; cap(lk, e.pointerId); this.lastLook.x = e.clientX; this.lastLook.y = e.clientY; e.preventDefault(); });
    for (const [el, fn] of [[mv, (e) => this._moveMove(e)], [lk, (e) => this._lookMove(e)]]) el.addEventListener('pointermove', fn);
    for (const ev of ['pointerup', 'pointercancel']) { mv.addEventListener(ev, (e) => this._moveEnd(e)); lk.addEventListener(ev, (e) => { if (e.pointerId === this.lookId) this.lookId = null; }); }
    root.querySelectorAll('.tb').forEach((b) => {
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); cap(b, e.pointerId); b.classList.add('on'); this._btn(b, true); });
      for (const ev of ['pointerup', 'pointercancel']) b.addEventListener(ev, () => { b.classList.remove('on'); this._btn(b, false); });
    });
    root.addEventListener('contextmenu', (e) => e.preventDefault());
    root.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
  }
  _btn(b, down) {
    const i = this.input, d = b.dataset;
    if (d.h === 'fire') { i.touchFire = down; if (down) i._touchFireEdge = true; }
    else if (d.h === 'aim') i.touchAim = down;
    else if (d.p) { if (down) this.game.pause(); }
    else if (d.t) { if (down) { i.touchDown.has(d.t) ? i.touchDown.delete(d.t) : i.touchDown.add(d.t); b.classList.toggle('on', i.touchDown.has(d.t)); } else b.classList.toggle('on', i.touchDown.has(d.t)); }
    else if (d.a) { if (down) { i.touchPressed.add(d.a); } }
  }
  _moveStart(e) { if (this.moveId !== null) return; this.moveId = e.pointerId; cap(e.currentTarget, e.pointerId); this.origin.x = e.clientX; this.origin.y = e.clientY; this.stick.style.left = e.clientX + 'px'; this.stick.style.top = e.clientY + 'px'; this.stick.classList.remove('hidden'); this.knob.style.transform = 'translate(0,0)'; e.preventDefault(); }
  _moveMove(e) {
    if (e.pointerId !== this.moveId) return; const R = 55; let dx = e.clientX - this.origin.x, dy = e.clientY - this.origin.y; const l = Math.hypot(dx, dy) || 1, m = Math.min(1, l / R);
    dx = dx / l * m; dy = dy / l * m; this.knob.style.transform = `translate(${dx * R}px,${dy * R}px)`;
    const dead = m < 0.15 ? 0 : m; this.input.touchMove.x = dx * (dead ? 1 : 0); this.input.touchMove.z = -dy * (dead ? 1 : 0);
    if (m > 0.97 && -dy > 0.6) this.input.touchDown.add('sprint'); else this.input.touchDown.delete('sprint');
  }
  _moveEnd(e) { if (e.pointerId !== this.moveId) return; this.moveId = null; this.input.touchMove.x = this.input.touchMove.z = 0; this.input.touchDown.delete('sprint'); this.stick.classList.add('hidden'); }
  _lookMove(e) { if (e.pointerId !== this.lookId) return; this.input.touchLook.x += e.clientX - this.lastLook.x; this.input.touchLook.y += e.clientY - this.lastLook.y; this.lastLook.x = e.clientX; this.lastLook.y = e.clientY; }
  show(on) {
    if (on === this.visible) return; this.visible = on; this.root.classList.toggle('hidden', !on);
    if (!on) { const i = this.input; i.touchFire = i.touchAim = false; i.touchMove.x = i.touchMove.z = 0; i.touchDown.clear(); this.moveId = this.lookId = null; this.stick.classList.add('hidden'); this.root.querySelectorAll('.tb.on').forEach((b) => b.classList.remove('on')); }
  }
}
