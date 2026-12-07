// All HTML UI: HUD, menus, settings, saves, journal, documents, cinematics, menu background.
import { Emitter, clamp, fmtTime } from './utils.js';
import { settings, QUALITY, BINDING_LABELS } from './settings.js';
import { DOCS, TIPS, CREDITS } from './story.js';
import { saveSystem } from './saveSystem.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const keyName = (c) => (c || '').replace(/^Key/, '').replace(/^Digit/, '').replace('ShiftLeft', 'L-Shift').replace('ControlLeft', 'L-Ctrl').replace('Space', 'Space').replace(/^Arrow/, '↑↓←→'.length ? 'Arrow ' : '').replace('Backquote', '`');
export const fullscreenToggle = () => {
  const d = document, el = d.documentElement;
  if (d.fullscreenElement || d.webkitFullscreenElement) (d.exitFullscreen || d.webkitExitFullscreen).call(d);
  else { const f = el.requestFullscreen || el.webkitRequestFullscreen; if (f) f.call(el).catch(() => {}); }
};

export class UI extends Emitter {
  constructor(levelNames) {
    super(); this.levelNames = levelNames; this.cache = {}; this.screens = {}; this.stack = []; this.menuOn = false; this.toastN = 0;
    this.hud = $('#hud'); this.root = $('#screens');
    this._buildHud(); this._buildScreens(); this._grain(); this._menuBg();
    settings.on('change', () => { this._syncSettings(); });
  }

  // ---------- HUD ----------
  _buildHud() {
    this.hud.innerHTML = `
      <div id="objective" class="hud-box"><div class="t">OBJECTIVE</div><div class="x" id="obj-text">—</div></div>
      <div id="toasts"></div>
      <div id="rad-warn" class="hud-box hidden">RADIATION</div>
      <div id="timer" class="hud-box hidden"><small>PURGE IN</small><span id="timer-v">90</span></div>
      <div id="boss" class="hidden"><div class="n" id="boss-n"></div><div class="bar"><i id="boss-bar"></i></div></div>
      <div id="crosshair"><i class="t"></i><i class="b"></i><i class="l"></i><i class="r"></i><i class="dot"></i></div>
      <div id="hitmarker"><i></i><i></i><i></i><i></i></div>
      <div id="prompt" class="hud-box hidden"></div>
      <div id="subtitle" class="hud-box hidden"><span class="who"></span><span class="tx"></span></div>
      <div id="dmg-arrows"></div>
      <div id="hud-status" class="hud-box">
        <div class="mini" id="mini-light"><span class="ico">LIGHT [F]</span><div class="bar" id="bar-battery"><i></i></div><b id="batt-n">×0</b></div>
        <div class="mini" id="mini-mask"><span class="ico">FILTER [G]</span><div class="bar" id="bar-filter"><i></i></div><b id="filt-n">×0</b></div>
        <div class="mini"><span class="ico">MEDKIT [H]</span><b id="med-n" style="font-size:20px">0</b></div>
      </div>
      <div id="hud-vitals" class="hud-box">
        <div class="stat" id="stat-health"><div class="hud-label">Health</div><div class="num" id="v-health">100</div><div class="bar" id="bar-health"><i></i></div></div>
        <div class="stat" id="stat-armor"><div class="hud-label">Armor</div><div class="num" id="v-armor">0</div><div class="bar" id="bar-armor"><i></i></div></div>
      </div>
      <div id="hud-slots" class="hud-box">${[1, 2, 3, 4, 5].map((i) => `<div class="slot" data-s="${i}">${i}</div>`).join('')}</div>
      <div id="hud-ammo" class="hud-box"><div><span id="ammo-mag">0</span><span id="ammo-res">/ 0</span></div><div id="ammo-name">—</div><div id="ammo-type"></div></div>`;
    this.el = { health: $('#v-health'), armor: $('#v-armor'), bh: $('#bar-health > i'), ba: $('#bar-armor > i'), sh: $('#stat-health'), bhw: $('#bar-health'), mag: $('#ammo-mag'), res: $('#ammo-res'), name: $('#ammo-name'), type: $('#ammo-type'), slots: $$('.slot'), prompt: $('#prompt'), obj: $('#obj-text'), objBox: $('#objective'), sub: $('#subtitle'), toasts: $('#toasts'), cross: $('#crosshair'), hit: $('#hitmarker'), arrows: $('#dmg-arrows'), boss: $('#boss'), bossN: $('#boss-n'), bossBar: $('#boss-bar'), timer: $('#timer'), timerV: $('#timer-v'), rad: $('#rad-warn'), battBar: $('#bar-battery > i'), filtBar: $('#bar-filter > i'), battN: $('#batt-n'), filtN: $('#filt-n'), medN: $('#med-n'), miniLight: $('#mini-light'), miniMask: $('#mini-mask'), fxDamage: $('#fx-damage'), fxLow: $('#fx-lowhp'), fxMask: $('#fx-mask'), fxRad: $('#fx-rad'), fxFlash: $('#fx-flash'), perf: $('#perf') };
  }
  showHud(on) { this.hud.classList.toggle('hidden', !on); }
  _set(k, v, fn) { if (this.cache[k] !== v) { this.cache[k] = v; fn(v); } }

  /** Per-frame HUD sync from game state. */
  update(g, dt) {
    const p = g.player, inv = g.inv, w = g.weapons, e = this.el;
    this._set('hp', Math.ceil(p.health), (v) => { e.health.textContent = v; e.bh.style.width = clamp(v, 0, 100) + '%'; e.sh.classList.toggle('low', v <= 30); e.bhw.classList.toggle('low', v <= 30); });
    this._set('ar', Math.ceil(p.armor), (v) => { e.armor.textContent = v; e.ba.style.width = clamp(v, 0, 100) + '%'; });
    this._set('bt', Math.round(p.battery), (v) => { e.battBar.style.width = v + '%'; });
    this._set('ft', Math.round(p.filter), (v) => { e.filtBar.style.width = v + '%'; });
    this._set('bn', inv.batteries, (v) => { e.battN.textContent = '×' + v; });
    this._set('fn', inv.filters, (v) => { e.filtN.textContent = '×' + v; });
    this._set('mn', inv.medkits, (v) => { e.medN.textContent = v; });
    this._set('fl', p.flashlight, (v) => e.miniLight.classList.toggle('on', v));
    this._set('mk', p.mask, (v) => { e.miniMask.classList.toggle('on', v); e.fxMask.style.opacity = v ? 1 : 0; });
    this._set('low', p.health <= 30 && !p.dead, (v) => { e.fxLow.style.opacity = v ? 1 : 0; });
    // crosshair
    const spread = w.def ? (w.def.spread * (1 - w.adsK) + w.def.aimSpread * w.adsK + w.bloom) * 1700 + (p.moving ? 5 : 0) + (p.sprinting ? 8 : 0) + (p.body.onGround ? 0 : 8) : 4;
    e.cross.style.setProperty('--g', clamp(spread, 0, 40).toFixed(1) + 'px'); e.cross.classList.toggle('ads', w.adsK > 0.6); e.cross.style.opacity = w.adsK > 0.8 && w.def && w.def.id !== 'shotgun' ? 0.25 : p.sprinting ? 0.2 : 1;
  }
  refreshAmmo() {
    const g = this.g, w = g.weapons, inv = g.inv, e = this.el; if (!w.def) return;
    const mag = inv.mags[w.cur], res = inv.ammo[w.def.ammo];
    this._set('mag', mag, (v) => { e.mag.textContent = v; e.mag.classList.toggle('low', v <= Math.ceil(w.def.mag * 0.2)); });
    this._set('res', res, (v) => { e.res.textContent = '/ ' + v; });
    this._set('wn', w.cur, () => { e.name.textContent = w.def.name; e.type.textContent = ({ '9mm': '9×19 mm', '556': '5.56×45 mm', shell: '12 GAUGE', '127': '12.7×99 mm' })[w.def.ammo]; });
    e.slots.forEach((s, i) => { const id = ['pistol', 'smg', 'shotgun', 'rifle', 'heavy'][i]; s.classList.toggle('have', inv.has(id)); s.classList.toggle('cur', id === w.cur); });
  }
  prompt(text, locked = false, key = null) {
    const k = (text || '') + locked + key; if (this.cache.pr === k) return; this.cache.pr = k;
    if (!text) { this.el.prompt.classList.add('hidden'); return; }
    this.el.prompt.classList.remove('hidden'); this.el.prompt.classList.toggle('locked', locked);
    this.el.prompt.innerHTML = `${key ? `<b>${key}</b>` : ''}${text}`;
  }
  objective(text, flash = true) { this.el.obj.textContent = text || '—'; if (flash) { this.el.objBox.classList.remove('flash'); void this.el.objBox.offsetWidth; this.el.objBox.classList.add('flash'); } }
  toast(text, kind = 'info', ms = 2400) {
    const d = document.createElement('div'); d.className = 'toast ' + kind; d.textContent = text; this.el.toasts.appendChild(d);
    while (this.el.toasts.children.length > 5) this.el.toasts.firstChild.remove();
    setTimeout(() => d.classList.add('out'), ms); setTimeout(() => d.remove(), ms + 450);
  }
  subtitle(who, text, kind = '') { const s = this.el.sub; s.classList.remove('hidden', 'signal', 'ash', 'okoye'); if (kind) s.classList.add(kind); $('.who', s).textContent = who; $('.tx', s).textContent = text; }
  hideSubtitle() { this.el.sub.classList.add('hidden'); }
  hitMarker(kill, head) { const h = this.el.hit; h.className = 'show' + (kill ? ' kill' : head ? ' head' : ''); clearTimeout(this._hm); this._hm = setTimeout(() => { h.className = ''; }, kill ? 220 : 110); }
  hurt(angle, amount) {
    const f = this.el.fxDamage; f.style.opacity = clamp(0.35 + amount / 40, 0.35, 1); clearTimeout(this._hf); this._hf = setTimeout(() => { f.style.opacity = 0; }, 90);
    if (angle === null) return;
    const a = document.createElement('div'); a.className = 'dmg-arrow'; a.style.transform = `rotate(${(-angle * 180 / Math.PI).toFixed(0)}deg)`; this.el.arrows.appendChild(a);
    setTimeout(() => a.classList.add('out'), 400); setTimeout(() => a.remove(), 1400);
  }
  flash(c = '#fff', ms = 120) { const f = this.el.fxFlash; f.style.background = c; f.style.transition = 'none'; f.style.opacity = 0.7; requestAnimationFrame(() => { f.style.transition = `opacity ${ms}ms`; f.style.opacity = 0; }); }
  setBoss(name, frac) { const b = this.el.boss; if (name === null) { b.classList.add('hidden'); return; } b.classList.remove('hidden'); this.el.bossN.textContent = name; this.el.bossBar.style.width = clamp(frac * 100, 0, 100) + '%'; }
  setTimer(sec) { const t = this.el.timer; if (sec === null) { t.classList.add('hidden'); return; } t.classList.remove('hidden'); this.el.timerV.textContent = Math.max(0, Math.ceil(sec)); }
  setRad(level, masked) { const r = this.el.rad; const k = level + '|' + masked; if (this.cache.rad === k) return; this.cache.rad = k; if (!level) { r.classList.add('hidden'); this.el.fxRad.style.opacity = 0; return; } r.classList.remove('hidden'); r.classList.toggle('danger', !masked); r.textContent = masked ? 'RADIATION — FILTERED' : 'RADIATION — PUT ON MASK [G]'; this.el.fxRad.style.opacity = masked ? 0.5 : 1; }
  setPerf(txt) { const p = this.el.perf; if (txt === null) { p.classList.add('hidden'); return; } p.classList.remove('hidden'); p.textContent = txt; }

  // ---------- screens ----------
  _screen(id, cls, html) { const d = document.createElement('div'); d.id = 'screen-' + id; d.className = 'screen hidden ' + cls; d.innerHTML = html; this.root.appendChild(d); this.screens[id] = d; return d; }
  show(id, opts) { const s = this.screens[id]; if (!s) return; if (this['_r_' + id]) this['_r_' + id](s, opts); s.classList.remove('hidden'); const f = $('.btn:not([disabled])', s); if (f && !this._noFocus) f.focus({ preventScroll: true }); this.visible = id; }
  hide(id) { const s = this.screens[id]; if (s) s.classList.add('hidden'); }
  hideAll() { for (const k in this.screens) this.screens[k].classList.add('hidden'); this.menuOn = false; this.visible = null; this.stack.length = 0; }
  isOpen(id) { return this.screens[id] && !this.screens[id].classList.contains('hidden'); }
  anyOpen() { return Object.values(this.screens).some((s) => !s.classList.contains('hidden')); }
  /** open a screen on top of another (settings from pause) */
  push(id, opts) { const cur = Object.keys(this.screens).find((k) => this.isOpen(k) && !['loading'].includes(k)); if (cur) { this.stack.push(cur); this.hide(cur); } this.show(id, opts); }
  back() { const cur = this.visible; if (cur) this.hide(cur); const prev = this.stack.pop(); if (prev) this.show(prev); else this.emit('action', 'closeAll'); }

  _buildScreens() {
    const act = (n, d) => this.emit('action', n, d);
    this.act = act;
    const sfx = (k) => this.emit('uisound', k);
    // main
    this._screen('main', 'solid', `<canvas id="menu-bg"></canvas>
      <div class="menu-left"><h1 class="title">Last Light<span>Below Zero</span></h1>
        <div class="btns"><button class="btn primary" data-a="continue" id="b-cont">Continue</button><button class="btn" data-a="new">New Game</button><button class="btn" data-a="load">Load Game</button><button class="btn" data-a="settings">Settings</button><button class="btn" data-a="controls">Controls</button><button class="btn" data-a="credits">Credits</button></div></div>
      <div class="footer-note">EMBER STATION · LINE 3 · YEAR 2047 &nbsp;—&nbsp; BEST PLAYED WITH HEADPHONES</div>`);
    this._screen('new', 'dim', `<div class="panel mid"><h2>New Campaign</h2><div class="help">Choose a difficulty. It affects enemy health, damage, and accuracy. Progress saves automatically at checkpoints.</div>
      <div class="diff" id="diff-pick"><button class="btn center" data-d="0">Scout<br><small>Relaxed</small></button><button class="btn center sel" data-d="1">Veteran<br><small>Intended</small></button><button class="btn center" data-d="2">Survivor<br><small>Brutal</small></button></div>
      <div class="row"><label>Skip intro cinematic</label><input type="checkbox" id="skip-intro"></div>
      <div class="btns" style="margin-top:18px"><button class="btn primary" data-a="startnew">Begin Mission</button><button class="btn" data-a="back">Back</button></div></div>`);
    this._screen('load', 'dim', `<div class="panel wide"><h2>Load Game</h2><div class="slotlist" id="slot-list"></div><div class="btns" style="margin-top:18px"><button class="btn" data-a="back">Back</button></div></div>`);
    this._screen('save', 'dim', `<div class="panel wide"><h2>Save Game</h2><div class="slotlist" id="save-list"></div><div class="btns" style="margin-top:18px"><button class="btn" data-a="back">Back</button></div></div>`);
    this._screen('settings', 'dim', `<div class="panel wide"><h2>Settings</h2><div class="tabs" id="set-tabs"><div class="tab on" data-t="gfx">Graphics</div><div class="tab" data-t="aud">Audio</div><div class="tab" data-t="ctl">Controls</div><div class="tab" data-t="key">Key Bindings</div></div><div id="set-body"></div>
      <div class="btns" style="margin-top:18px;flex-direction:row;min-width:0"><button class="btn" data-a="back">Back</button><button class="btn danger" data-a="resetset">Reset to Defaults</button></div></div>`);
    this._screen('controls', 'dim', `<div class="panel wide"><h2>Controls</h2><div id="ctl-list"></div><div class="btns" style="margin-top:18px"><button class="btn" data-a="back">Back</button></div></div>`);
    this._screen('credits', 'dim', `<div class="panel mid"><h2>Credits</h2><div class="credits" id="cred"></div><div class="btns" style="margin-top:18px"><button class="btn" data-a="back">Back</button></div></div>`);
    this._screen('pause', 'dim', `<div class="panel narrow"><h2>Paused</h2><div class="btns"><button class="btn primary" data-a="resume">Resume</button><button class="btn" data-a="savemenu">Save Game</button><button class="btn" data-a="fullscreen">Fullscreen</button><button class="btn" data-a="settings">Settings</button><button class="btn" data-a="controls">Controls</button><button class="btn" data-a="restartcp">Restart Checkpoint</button><button class="btn danger" data-a="tomenu">Return to Main Menu</button></div><div class="help" id="pause-info" style="margin-top:14px"></div></div>`);
    this._screen('dead', 'dim', `<div class="panel narrow" style="text-align:center"><h1 class="title" style="color:#c33;font-size:54px">You Died</h1><div class="help" id="dead-info" style="margin:12px 0 18px"></div><div class="btns"><button class="btn primary center" data-a="respawn">Respawn at Checkpoint</button><button class="btn danger center" data-a="tomenu">Main Menu</button></div></div>`);
    this._screen('loading', 'solid', `<div class="inner"><h1 class="title" style="font-size:44px">Last Light<span>Loading</span></h1><div id="loadbar"><i></i></div><div id="loadtip"></div><div id="loadstat"></div></div>`);
    this._screen('briefing', 'solid', `<div class="panel mid brief" style="text-align:left"><div class="hud-label" id="br-num"></div><h2 id="br-title"></h2><div class="sub" id="br-sub"></div><p id="br-text"></p><div class="btns" style="margin-top:20px"><button class="btn primary" data-a="begin">Begin</button></div></div>`);
    this._screen('complete', 'dim', `<div class="panel mid brief"><div class="hud-label">MISSION COMPLETE</div><h2 id="cm-title"></h2><div class="stats" id="cm-stats"></div><div class="btns"><button class="btn primary" data-a="nextlevel">Continue</button></div></div>`);
    this._screen('journal', 'dim', `<div class="panel wide"><h2>Field Journal</h2><div class="journal"><div><h3>Objectives</h3><ul id="j-obj"></ul></div><div><h3>Documents <span id="j-count"></span></h3><ul id="j-docs"></ul></div></div><div class="btns" style="margin-top:18px"><button class="btn" data-a="closejournal">Close [Tab]</button></div></div>`);
    this._screen('doc', 'dim', `<div class="paper"><h2 id="doc-title"></h2><pre id="doc-text"></pre><div class="close">[ Esc / click to close ]</div></div>`);
    this._screen('intro', 'letterbox', `<div id="intro-text"></div><div id="intro-skip">[SPACE] SKIP</div>`);
    this._screen('end', 'solid', `<div id="end-text" style="font-size:24px;letter-spacing:2px;text-align:center;max-width:800px;min-height:3em"></div><div id="end-credits" class="credits hidden"></div><div class="btns hidden" id="end-btns" style="margin-top:24px"><button class="btn primary center" data-a="tomenu">Return to Main Menu</button></div>`);
    // delegate clicks
    this.root.addEventListener('click', (e) => {
      const b = e.target.closest('[data-a]'); if (b && !b.disabled) { sfx('click'); this._action(b.dataset.a, b); return; }
      const d = e.target.closest('#diff-pick [data-d]'); if (d) { $$('#diff-pick .btn').forEach((x) => x.classList.toggle('sel', x === d)); this.difficulty = +d.dataset.d; sfx('click'); }
      const t = e.target.closest('.tab'); if (t) { this._tab = t.dataset.t; $$('#set-tabs .tab').forEach((x) => x.classList.toggle('on', x === t)); this._renderSettings(); sfx('click'); }
      if (e.target.closest('#screen-doc')) { this.act('closedoc'); }
    });
    this.root.addEventListener('mouseover', (e) => { if (e.target.closest && e.target.closest('.btn') && this._lastHover !== e.target) { this._lastHover = e.target; sfx('hover'); } });
    this.difficulty = 1; this._tab = 'gfx';
  }
  _action(a, el) {
    switch (a) {
      case 'back': this.emit('uisound', 'back'); this.back(); break;
      case 'settings': this.push('settings'); break;
      case 'controls': this.push('controls'); break;
      case 'credits': this.push('credits'); break;
      case 'load': this.push('load'); break;
      case 'new': this.push('new'); break;
      case 'savemenu': this.push('save'); break;
      case 'resetset': settings.resetAll(); this._renderSettings(); break;
      case 'startnew': this.emit('action', 'startnew', { difficulty: this.difficulty, skipIntro: $('#skip-intro').checked }); break;
      default: this.emit('action', a, el.dataset);
    }
  }

  _r_main(s) { this.menuOn = true; const l = saveSystem.latest(this.levelNames.length - 1); $('#b-cont').disabled = !l; this._menuStart(); }
  _r_load(s) { this._renderSlots($('#slot-list'), false); }
  _r_save(s) { this._renderSlots($('#save-list'), true); }
  _r_settings() { this._renderSettings(); }
  _r_credits() { $('#cred').innerHTML = CREDITS.map(([a, b]) => `<b>${a}</b>${b}`).join(''); }
  _r_controls() {
    const b = settings.v.bindings, k = (a) => `<span class="key">${keyName(b[a])}</span>`;
    $('#ctl-list').innerHTML = `<div class="keygrid">${Object.keys(BINDING_LABELS).map((a) => `<div class="keyrow"><span>${BINDING_LABELS[a]}</span>${k(a)}</div>`).join('')}
      <div class="keyrow"><span>Fire</span><span class="key">Mouse 1</span></div><div class="keyrow"><span>Aim down sights</span><span class="key">Mouse 2</span></div><div class="keyrow"><span>Cycle weapon</span><span class="key">Wheel</span></div><div class="keyrow"><span>Pause</span><span class="key">Esc / P</span></div></div>
      <h3>Gamepad (optional)</h3><div class="help">Left stick move · Right stick look · RT fire · LT aim · A jump · B crouch · X reload · Y interact · LB/RB weapons · L3 sprint · R3 flashlight · D-pad up medkit / left mask · Back journal · Start pause</div>
      <h3>Survival</h3><div class="help"><b>Flashlight</b> drains batteries. <b>Gas mask</b> filters radiation (drains the filter). <b>Medkits</b> heal 45 over time. <b>Armor</b> absorbs 60% of damage. Gunfire and sprinting make noise; crouching and darkness hide you.</div>`;
  }
  _r_pause(s) { const g = this.g; $('#pause-info').innerHTML = g ? `${this.levelNames[g.levelIndex]} · ${fmtTime(g.stats.time)} · kills ${g.stats.kills}` : ''; }
  _r_dead(s, o) { $('#dead-info').textContent = (o && o.msg) || 'The dark takes another scout.'; }
  _r_journal(s) {
    const g = this.g, L = g.levelDef; $('#j-obj').innerHTML = L.objectives.map((o, i) => `<li class="${i < g.objIndex ? 'done' : i === g.objIndex ? 'cur' : ''}">${i < g.objIndex ? '✓ ' : i === g.objIndex ? '▶ ' : '· '}${i <= g.objIndex ? o.text : '???'}</li>`).join('');
    const docs = g.inv.docs; $('#j-count').textContent = `(${docs.length})`; $('#j-docs').innerHTML = docs.length ? docs.map((d) => `<li class="doc" data-doc="${d}">${DOCS[d] ? DOCS[d].title : d}</li>`).join('') : '<li style="color:#666">No documents found yet.</li>';
    $$('#j-docs .doc').forEach((li) => li.addEventListener('click', (e) => { e.stopPropagation(); this.push('doc', { id: li.dataset.doc }); }));
  }
  _r_doc(s, o) { const d = DOCS[o.id]; $('#doc-title').textContent = d.title; $('#doc-text').textContent = d.text; }

  _renderSlots(list, saving) {
    const res = saveSystem.list(this.levelNames.length - 1);
    list.innerHTML = res.map(({ slot, save, recovered, corrupted }) => {
      const label = slot === 'auto' ? 'Autosave (checkpoint)' : 'Slot ' + slot.slice(-1);
      if (!save) return `<div class="slotrow"><div class="meta">${label}<small>${corrupted ? 'Save data was corrupted and has been removed' : 'Empty'}</small></div>${saving && slot !== 'auto' ? `<button class="btn small" data-a="saveslot" data-slot="${slot}">Save here</button>` : ''}</div>`;
      const dt = new Date(save.ts).toLocaleString(), dn = ['Scout', 'Veteran', 'Survivor'][save.difficulty];
      return `<div class="slotrow"><div class="meta">${label} — ${this.levelNames[save.level]}<small>${dt} · HP ${Math.round(save.player.health)} · ${dn} · kills ${save.stats.kills} · ${fmtTime(save.stats.time)}${recovered ? ' · recovered from backup' : ''}</small></div>
        ${saving ? (slot !== 'auto' ? `<button class="btn small" data-a="saveslot" data-slot="${slot}">Overwrite</button>` : '') : `<button class="btn small primary" data-a="loadslot" data-slot="${slot}">Load</button>`}
        ${slot !== 'auto' ? `<button class="btn small danger" data-a="delslot" data-slot="${slot}">Delete</button>` : ''}</div>`;
    }).join('');
  }

  // ---- settings ----
  _renderSettings() {
    const v = settings.v, body = $('#set-body'), t = this._tab;
    const slider = (k, label, min, max, step, fmt = (x) => x) => `<div class="row"><label>${label}</label><input type="range" data-k="${k}" min="${min}" max="${max}" step="${step}" value="${v[k]}"><span class="val" data-v="${k}">${fmt(v[k])}</span></div>`;
    const check = (k, label) => `<div class="row"><label>${label}</label><input type="checkbox" data-k="${k}" ${v[k] ? 'checked' : ''}></div>`;
    if (t === 'gfx') body.innerHTML = `<div class="row"><label>Graphics quality</label><select data-k="quality">${Object.keys(QUALITY).map((q) => `<option value="${q}" ${v.quality === q ? 'selected' : ''}>${q[0].toUpperCase() + q.slice(1)}</option>`).join('')}</select></div>
      ${check('adaptive', 'Adaptive resolution')}${slider('resScale', 'Resolution scale', 0.4, 1, 0.05, (x) => Math.round(x * 100) + '%')}${slider('fov', 'Field of view', 60, 110, 1, (x) => x + '°')}${check('headBob', 'Head bob')}${check('showFps', 'Show FPS / stats')}
      <div class="row"><label>Screen shape</label><select data-k="displayMode">${[['fill', 'Fill window (full frame)'], ['16:9', '16:9 letterbox'], ['16:10', '16:10 letterbox'], ['21:9', '21:9 cinematic'], ['4:3', '4:3 letterbox']].map(([k, n]) => `<option value="${k}" ${v.displayMode === k ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
      ${slider('uiScale', 'Interface scale', 0.7, 1.5, 0.05, (x) => Math.round(x * 100) + '%')}${check('autoFullscreen', 'Enter fullscreen when a mission starts')}
      <div class="row"><label>Fullscreen</label><button class="btn small" data-a="fullscreen">Toggle fullscreen</button></div><div class="help" style="margin-top:10px">Texture size applies on the next level load. Low: no shadows/bloom. Medium: flashlight shadows. High: + bloom, more lights and particles.</div>`;
    else if (t === 'aud') body.innerHTML = `${slider('master', 'Master volume', 0, 1, 0.01, (x) => Math.round(x * 100))}${slider('music', 'Music volume', 0, 1, 0.01, (x) => Math.round(x * 100))}${slider('sfx', 'Sound effects volume', 0, 1, 0.01, (x) => Math.round(x * 100))}<div class="row"><label>Test sound</label><button class="btn small" data-a="testsound">Play</button></div>`;
    else if (t === 'ctl') body.innerHTML = `${slider('sensitivity', 'Mouse sensitivity', 0.1, 3, 0.05, (x) => x.toFixed(2))}${check('invertY', 'Invert Y axis')}<div class="help" style="margin-top:12px">Gamepads are detected automatically. Plug in a controller and press any button.</div>`;
    else { const b = v.bindings; body.innerHTML = `<div class="keygrid">${Object.keys(BINDING_LABELS).map((a) => `<div class="keyrow"><span>${BINDING_LABELS[a]}</span><span class="key" data-bind="${a}">${keyName(b[a])}</span></div>`).join('')}</div><div class="btns" style="margin-top:12px"><button class="btn small" data-a="resetkeys">Reset key bindings</button></div><div class="help" style="margin-top:8px">Click a key, then press the new key. Esc cancels.</div>`; }
    $$('[data-k]', body).forEach((el) => {
      const k = el.dataset.k;
      const on = () => { let val = el.type === 'checkbox' ? el.checked : el.type === 'range' ? parseFloat(el.value) : el.value; if (k === 'difficulty') val = +val; settings.set(k, val); const lbl = $(`[data-v="${k}"]`, body); if (lbl) { const fmt = { resScale: (x) => Math.round(x * 100) + '%', uiScale: (x) => Math.round(x * 100) + '%', fov: (x) => x + '°', master: (x) => Math.round(x * 100), music: (x) => Math.round(x * 100), sfx: (x) => Math.round(x * 100), sensitivity: (x) => x.toFixed(2) }[k]; lbl.textContent = fmt ? fmt(val) : val; } if (['master', 'music', 'sfx'].includes(k)) this.emit('uisound', 'hover'); };
      el.addEventListener(el.type === 'range' ? 'input' : 'change', on);
    });
    $$('[data-bind]', body).forEach((el) => el.addEventListener('click', () => { $$('.key.wait').forEach((x) => x.classList.remove('wait')); el.classList.add('wait'); el.textContent = 'press key…'; this.emit('rebind', el.dataset.bind); }));
  }
  _syncSettings() { if (this.isOpen('settings')) { /* values already in DOM; refresh keys */ if (this._tab === 'key') this._renderSettings(); } }

  // ---------- loading / cinematic ----------
  loading(p, stat) { $('#loadbar > i').style.width = Math.round(p * 100) + '%'; if (stat !== undefined) $('#loadstat').textContent = stat; }
  loadTip() { $('#loadtip').textContent = 'TIP — ' + TIPS[Math.floor(Math.random() * TIPS.length)]; }
  briefing(i, b) { $('#br-num').textContent = `MISSION ${i + 1} / ${this.levelNames.length}`; $('#br-title').textContent = b.title; $('#br-sub').textContent = b.sub; $('#br-text').textContent = b.text; }
  complete(title, rows) { $('#cm-title').textContent = title; $('#cm-stats').innerHTML = rows.map(([a, b]) => `<span>${a}</span><span>${b}</span>`).join(''); }
  introText(t, big = false) { const e = $('#intro-text'); e.style.opacity = 0; setTimeout(() => { e.textContent = t; e.classList.toggle('big', big); e.style.opacity = 1; }, 300); }

  // ---------- animated menu background (pseudo-3D metro tunnel) ----------
  _grain() { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), d = x.createImageData(128, 128); for (let i = 0; i < d.data.length; i += 4) { const v = Math.random() * 255; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; } x.putImageData(d, 0, 0); $('#fx-grain').style.backgroundImage = `url(${c.toDataURL()})`; }
  _menuBg() { this._mt = 0; this._motes = Array.from({ length: 70 }, () => ({ x: Math.random(), y: Math.random(), s: Math.random(), v: 0.01 + Math.random() * 0.03 })); }
  _menuStart() {
    if (this._menuRun) return; this._menuRun = true; const cv = $('#menu-bg'), ctx = cv.getContext('2d'); let last = performance.now();
    const loop = (now) => {
      if (!this.isOpen('main') && !this.isOpen('new') && !this.isOpen('load') && !this.isOpen('settings') && !this.isOpen('controls') && !this.isOpen('credits')) { this._menuRun = false; return; }
      requestAnimationFrame(loop);
      if (!this.isOpen('main')) return;
      const dt = Math.min(0.05, (now - last) / 1000); last = now; this._mt += dt;
      const w = cv.width = cv.clientWidth, h = cv.height = cv.clientHeight, cx = w * 0.64 + Math.sin(this._mt * 0.2) * 20, cy = h * 0.46;
      const bg = ctx.createRadialGradient(cx, cy, 10, cx, cy, w * 0.7); bg.addColorStop(0, '#1a2018'); bg.addColorStop(1, '#030403'); ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
      const N = 16, speed = 0.25;
      for (let i = N; i >= 0; i--) {
        const z = (i - ((this._mt * speed) % 1)), s = 1 / (z * 0.55 + 0.25), rw = s * w * 0.20, rh = s * h * 0.17, a = clamp(1 - z / N, 0, 1);
        if (rw > w * 3) continue;
        const flick = (i % 5 === 0 && Math.sin(this._mt * 31 + i) > 0.8) ? 0.1 : 1;
        ctx.strokeStyle = `rgba(${70 * a + 20},${80 * a + 24},${68 * a + 20},${0.75 * a})`; ctx.lineWidth = Math.max(1, s * 5);
        ctx.beginPath(); ctx.moveTo(cx - rw, cy + rh); ctx.lineTo(cx - rw, cy - rh * 0.3); ctx.quadraticCurveTo(cx - rw, cy - rh * 1.15, cx, cy - rh * 1.15); ctx.quadraticCurveTo(cx + rw, cy - rh * 1.15, cx + rw, cy - rh * 0.3); ctx.lineTo(cx + rw, cy + rh); ctx.stroke();
        if (i % 3 === 0) { ctx.fillStyle = `rgba(150,200,230,${0.5 * a * flick})`; ctx.fillRect(cx - s * 14, cy - rh * 1.1, s * 28, Math.max(2, s * 3)); const g = ctx.createRadialGradient(cx, cy - rh * 1.0, 0, cx, cy - rh, s * 150); g.addColorStop(0, `rgba(140,190,230,${0.18 * a * flick})`); g.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = g; ctx.fillRect(cx - s * 160, cy - rh * 1.3, s * 320, s * 320); }
        ctx.fillStyle = `rgba(70,50,35,${0.5 * a})`; ctx.fillRect(cx - rw * 0.55, cy + rh, rw * 1.1, Math.max(1, s * 2));
      }
      ctx.strokeStyle = 'rgba(110,100,85,0.35)'; ctx.lineWidth = 2; for (const o of [-0.18, 0.18]) { ctx.beginPath(); ctx.moveTo(cx + o * 30, cy + 8); ctx.lineTo(cx + o * w * 2.2, h); ctx.stroke(); }
      // red emergency pulse at the end of the tunnel
      const pulse = 0.5 + 0.5 * Math.sin(this._mt * 2.2); const eg = ctx.createRadialGradient(cx, cy, 0, cx, cy, 90); eg.addColorStop(0, `rgba(255,60,30,${0.35 * pulse})`); eg.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = eg; ctx.fillRect(cx - 100, cy - 100, 200, 200);
      for (const m of this._motes) { m.y -= m.v * dt; m.x += Math.sin(this._mt + m.s * 9) * 0.0004; if (m.y < 0) { m.y = 1; m.x = Math.random(); } ctx.fillStyle = `rgba(255,${150 + m.s * 80 | 0},60,${0.25 + 0.4 * m.s})`; ctx.fillRect(m.x * w, m.y * h, 1 + m.s * 2, 1 + m.s * 2); }
    };
    requestAnimationFrame(loop);
  }
}
