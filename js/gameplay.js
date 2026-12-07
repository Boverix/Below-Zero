// Gameplay systems mixed into Game: per-frame update, interaction, pickups, triggers, hazards, action DSL, barrels, radio.
import { clamp, rr, damp } from './utils.js';
import { settings } from './settings.js';
import { RADIO, DOCS } from './story.js';
import { WEAPONS } from './weapons.js';
import { AMMO_CAP, AMMO_NAME } from './inventory.js';

const AMMO_GIVE = { '9mm': 20, '556': 24, shell: 6, '127': 50 };
const WEAPON_AMMO = { smg: 30, shotgun: 8, rifle: 30, heavy: 80, pistol: 15 };
const KEYNAME = { red: 'RED keycard', blue: 'BLUE keycard' };
const MOVE_MUL = { pistol: 1, smg: 0.98, shotgun: 0.95, rifle: 0.93, heavy: 0.8 };
const keyLabel = (code) => (code || '').replace(/^Key|^Digit/, '').replace('Space', 'SPACE').replace('ShiftLeft', 'SHIFT').toUpperCase();

export function mixinGameplay(Game) {
  const P = Game.prototype;

  P.canSprint = function () { return !this.player.dead && this.weapons.state !== 'switching'; };
  P.weaponMoveMul = function () { return MOVE_MUL[this.weapons.cur] ?? 1; };
  P.fxShake = function () { return Math.min(1.5, this.shakeAmt + this.fx.shake); };
  P.shake = function (n) { this.shakeAmt = Math.min(1.5, Math.max(this.shakeAmt, n)); };
  P.noise = function (x, z, r) { if (this.enemies && this.state === 'playing') this.enemies.noise(x, z, r, this.aiCtx); };
  P.schedule = function (t, fn) { this.delayed.push({ t, fn }); };

  P._ctx = function (dt) {
    const c = this.aiCtx; c.time = this.time; c.pathBudget = 3; c.coverBudget = 2; c.combat = false; c.viewDist = settings.q.viewDist; c.diff = this.diff; return c;
  };

  // ------------------------------------------------------------ main update
  P.updatePlaying = function (dt) {
    const p = this.player, inp = this.input, lvl = this.level;
    this.time += dt; this.stats.time += dt; inp.pollGamepad();
    if (inp.pressed('flashlight')) this.toggleFlashlight();
    if (inp.pressed('mask')) this.toggleMask();
    if (inp.pressed('medkit')) this.useMedkit();
    if (inp.pressed('journal')) { this.openJournal(); return; }
    const yaw0 = p.yaw, pit0 = p.pitch;
    p.update(dt, inp, this.world, this);
    this.lookDelta.x = (p.yaw - yaw0) * 8; this.lookDelta.y = (p.pitch - pit0) * 8;
    this.weapons.update(dt, inp, p, true);
    if (inp.pressed('use')) this.useAction();
    this._interactPrompt();
    this._pickups(dt); this._triggers(); this._checkpointsAndExits();
    this._survival(dt);
    this._doors(dt);
    lvl.update(dt, this.time, p.pos, settings.q);
    this._emitters(dt);
    const ctx = this._ctx(dt); this.enemies.update(dt, ctx);
    this._music(dt, ctx.combat);
    this.fx.update(dt, this.camera.position, this.camera); this.shakeAmt = Math.max(0, this.shakeAmt - dt * 2);
    this.lightPool.update(dt, lvl, this.camera.position, this.world);
    this.flashlight.update(dt, p.flashlight, p.battery);
    this._lightLevel(dt);
    const d = this.camera.getWorldDirection(this._fwd || (this._fwd = new this.camera.position.constructor()));
    this.audio.updateListener(this.camera.position, d.x, d.y, d.z);
    this._radio(dt); this._timer(dt); this._boss(); this._delayed(dt);
    this.ui.update(this, dt);
  };

  P._lightLevel = function (dt) {
    this._llT = (this._llT || 0) - dt;
    if (this._llT <= 0) {
      this._llT = 0.2; const p = this.player.pos; let s = 0;
      for (const l of this.level.lights) { const dx = l.x - p.x, dz = l.z - p.z, d2 = dx * dx + dz * dz; if (d2 > 144) continue; s += (l.str * (l.f ?? 1)) / (1 + 0.12 * d2); }
      this.lightLevel = clamp(s * 0.9 + 0.05, 0, 1);
    }
    const ll = this.lightLevel ?? 0.3, pl = this.player;
    this.weapons.setLightLevel(clamp(Math.max(ll, pl.flashlight ? 0.5 : 0), 0, 1));
    pl.vis = clamp((0.3 + 0.7 * Math.max(ll, pl.flashlight ? 0.75 : 0)) * (pl.crouching ? 0.72 : 1) * (pl.sprinting ? 1.3 : 1), 0.12, 1.3);
  };

  P._music = function (dt, combat) {
    this.combatT = combat ? 7 : Math.max(0, this.combatT - dt);
    const want = this.boss && !this.boss.dead ? 'boss' : this.combatT > 0 ? 'combat' : (this.baseMood || this.levelDef.music?.mood || 'explore');
    if (want !== this.mood) { this.mood = want; this.audio.setMood(want, this.levelDef.music?.root || 55); }
    this.audio.setTension(this.boss && !this.boss.dead ? 1 : this.combatT > 0 ? 0.8 : 0.15 + (this.player.health < 40 ? 0.3 : 0));
  };

  // ------------------------------------------------------------ toggles
  P.toggleFlashlight = function () {
    const p = this.player;
    if (!p.flashlight) { if (p.battery <= 0 && !this._swapBattery()) { this.ui.toast('Flashlight battery is empty', 'warn'); this.audio.empty(); return; } p.flashlight = true; }
    else p.flashlight = false;
    this.audio.flashlight(p.flashlight);
  };
  P._swapBattery = function () { if (this.inv.batteries > 0) { this.inv.batteries--; this.player.battery = 100; this.ui.toast('Battery replaced', 'info', 1600); this.audio.pickup('item'); return true; } return false; };
  P.toggleMask = function () {
    const p = this.player; p.mask = !p.mask; this.audio.mask(p.mask); this.audio.setMaskBreath(p.mask);
    if (p.mask && p.filter <= 0 && !this._swapFilter()) this.ui.toast('Mask filter exhausted', 'warn');
  };
  P._swapFilter = function () { if (this.inv.filters > 0) { this.inv.filters--; this.player.filter = 100; this.ui.toast('Filter replaced', 'info', 1600); this.audio.pickup('item'); return true; } return false; };
  P.useMedkit = function () {
    const p = this.player;
    if (p.medCD > 0 || p.dead) return;
    if (this.inv.medkits <= 0) { this.ui.toast('No medkits', 'warn', 1200); return; }
    if (p.health >= p.maxHealth - 1) { this.ui.toast('Health is full', 'info', 1200); return; }
    this.inv.medkits--; p.healQueue += 45; p.medCD = 1.4; this.audio.medkit(); this.ui.flash('#30ff80', 200);
  };

  // ------------------------------------------------------------ survival
  P._survival = function (dt) {
    const p = this.player, lvl = this.level, hz = this.hz, inv = this.inv;
    // flashlight battery
    if (p.flashlight) { p.battery -= dt * 0.5; if (p.battery <= 0) { p.battery = 0; if (!this._swapBattery()) { p.flashlight = false; this.audio.flashlight(false); this.ui.toast('Flashlight battery depleted', 'warn'); } } }
    // hazards
    const h = lvl.hazardAt(p.pos.x, p.pos.z);
    let near = 0;
    if (!h) { const cs = lvl.cs, cx = Math.floor(p.pos.x / cs), cz = Math.floor(p.pos.z / cs); for (let dz = -1; dz <= 1 && !near; dz++) for (let dx = -1; dx <= 1; dx++) if (lvl.hazardAt((cx + dx + 0.5) * cs, (cz + dz + 0.5) * cs) === 1) { near = 1; break; } }
    const target = h === 1 ? 1 : near ? 0.3 : 0;
    hz.rad = damp(hz.rad, target, 3, dt);
    if (hz.rad > 0.05) { hz.geiger -= dt; if (hz.geiger <= 0) { this.audio.geiger(0.25 + hz.rad * 0.4); hz.geiger = rr(0.04, 0.5) / (0.25 + hz.rad * 2.5); } }
    const protectedNow = p.mask && p.filter > 0;
    if (p.mask) { p.filter -= dt * (h === 1 ? 1.6 : 0.12); if (p.filter <= 0) { p.filter = 0; if (!this._swapFilter()) { if (this._warnF !== true) { this.ui.toast('Mask filter exhausted', 'warn'); this._warnF = true; } } else this._warnF = false; } }
    hz.tick -= dt;
    if (h === 1 && !protectedNow && hz.tick <= 0) { hz.tick = 0.5; p.damage(2.2, p.pos.x, p.pos.z, 'rad'); }
    if (h === 2) { p.speedMul = 0.62; if (hz.tick <= 0) { hz.tick = 0.5; p.damage(3, p.pos.x, p.pos.z, 'toxic'); } } else p.speedMul = 1;
    if (hz.tick < 0) hz.tick = 0;
    this.ui.setRad(Math.round(hz.rad * 10) / 10, protectedNow);
    // heartbeat
    if (p.health < 30 && !p.dead) { this._hb = (this._hb || 0) - dt; if (this._hb <= 0) { this._hb = 0.95; this.audio.heartbeat(0.55); } }
  };

  // ------------------------------------------------------------ doors / interaction
  P._doors = function (dt) {
    const p = this.player.pos, en = this.enemies.list;
    for (const dd of this.level.doors) {
      const d = dd.door; if (d.target !== 1 || d.style === 'secret' || d.style === 'gate') continue;
      if (d.hold > 0) { d.hold -= dt; continue; }
      let blocked = Math.hypot(p.x - dd.x, p.z - dd.z) < 1.9;
      if (!blocked) for (const e of en) { if (!e.dead && Math.abs(e.pos.x - dd.x) < 1.8 && Math.abs(e.pos.z - dd.z) < 1.8) { blocked = true; break; } }
      if (blocked) d.hold = 0.4; else { d.target = 0; this.audio.door({ x: dd.x, y: 1, z: dd.z }, 'close'); }
    }
  };

  P._facing = function (x, z) {
    const p = this.player.pos, dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz) || 1e-6, fx = -Math.sin(this.player.yaw), fz = -Math.cos(this.player.yaw);
    return { d, dot: (dx * fx + dz * fz) / d };
  };

  P._findUsable = function () {
    let best = null, bd = 99;
    for (const it of this.level.interacts) {
      if (it.used && it.def.once) continue; const f = this._facing(it.x, it.z); if (f.d < 2.7 && f.dot > 0.25 && f.d < bd) { bd = f.d; best = { kind: 'interact', it }; }
    }
    for (const dd of this.level.doors) {
      const d = dd.door; if (d.open > 0.5 && d.target === 1) continue; if (d.style === 'secret' && d.locked === false && d.open > 0) continue;
      const f = this._facing(dd.x, dd.z); if (f.d < 3.1 && f.dot > 0.35 && f.d < bd) { bd = f.d; best = { kind: 'door', dd }; }
    }
    for (const ex of this.level.exits) { const f = this._facing(ex.x, ex.z); if (f.d < 2.6 && f.d < bd) { bd = f.d; best = { kind: 'exit', ex }; } }
    return best;
  };

  P._interactPrompt = function () {
    const u = this._findUsable(), key = keyLabel(settings.v.bindings.use); this._usable = u;
    if (!u) { this.ui.prompt(null); return; }
    if (u.kind === 'interact') { const it = u.it, locked = !!(it.requires && !this.flags[it.requires]); this.ui.prompt(it.prompt, locked, key); }
    else if (u.kind === 'door') {
      const d = u.dd.door;
      if (d.locked && d.key && !this.inv.keys.has(d.key)) this.ui.prompt(`Locked — requires ${KEYNAME[d.key] || d.key + ' key'}`, true, null);
      else if (d.locked && d.flag && !this.flags[d.flag]) this.ui.prompt('Sealed — no power', true, null);
      else if (d.locked && d.key) this.ui.prompt(`Use ${KEYNAME[d.key] || 'keycard'}`, false, key);
      else this.ui.prompt(d.style === 'secret' ? 'Push the panel' : 'Open door', false, key);
    } else if (u.kind === 'exit') { const ok = !u.ex.req || this.flags[u.ex.req]; this.ui.prompt(ok ? 'Proceed' : 'Exit sealed', !ok, ok ? key : null); }
  };

  P.useAction = function () {
    const u = this._usable; if (!u) return;
    if (u.kind === 'interact') {
      const it = u.it;
      if (it.requires && !this.flags[it.requires]) { this.ui.toast(it.def.requiresMsg || 'Cannot use yet', 'warn'); this.audio.keycard(false); return; }
      if (it.def.once) { it.used = true; if (it.ind) it.ind.color.setHex(0x30ff60); this.done.add(it.id); }
      this.audio.beep(900, 0.25); this.run(it.def.do || []);
    } else if (u.kind === 'door') this.useDoor(u.dd);
    else if (u.kind === 'exit') { const ex = u.ex; if (!ex.req || this.flags[ex.req]) this.completeLevel(); else { this.ui.toast('The exit is sealed', 'warn'); this.audio.keycard(false); } }
  };

  P.useDoor = function (dd) {
    const d = dd.door, pos = { x: dd.x, y: 1.2, z: dd.z };
    if (d.locked) {
      if (d.key) { if (this.inv.keys.has(d.key)) { this.level.unlockDoor(d); this.audio.keycard(true); this.ui.toast(`${KEYNAME[d.key] || 'Keycard'} accepted`); } else { this.audio.keycard(false); this.ui.toast(`Requires ${KEYNAME[d.key] || d.key}`, 'warn'); return; } }
      else if (d.flag) { if (this.flags[d.flag]) this.level.unlockDoor(d); else { this.audio.keycard(false); this.ui.toast('The gate is sealed — no power', 'warn'); return; } }
      else return;
    }
    if (d.style === 'secret' && d.open === 0 && !this.done.has(d.id)) { this.stats.secrets++; this.ui.toast('Secret area discovered', 'info', 2200); this.audio.stinger(); }
    d.target = 1; d.hold = d.style === 'gate' ? 999 : 5; this.done.add(d.id); this.audio.door(pos, 'open');
  };

  // ------------------------------------------------------------ pickups / triggers / checkpoints
  P._pickups = function () {
    const pp = this.player.pos;
    for (const pk of this.level.pickups) {
      if (pk.taken) continue; const dx = pk.x - pp.x, dz = pk.z - pp.z; if (dx * dx + dz * dz > 1.5 * 1.5) continue;
      if (this._collect(pk)) { pk.taken = true; if (pk.mesh) pk.mesh.visible = false; if (pk.id) this.done.add(pk.id); if (pk.do) this.run(pk.do); }
    }
    const L = this.level.pickups; if (L.length > 120) this.level.pickups = L.filter((k) => !k.taken || k.id);
  };

  P._collect = function (pk) {
    const inv = this.inv, ui = this.ui, p = this.player;
    switch (pk.type) {
      case 'medkit': if (inv.medkits >= 5) { this._fullMsg('Medkits full'); return false; } inv.medkits++; ui.toast('Medkit +1'); this.audio.pickup('med'); return true;
      case 'armor': if (p.armor >= 100) { this._fullMsg('Armor full'); return false; } p.armor = Math.min(100, p.armor + 40); ui.toast('Armor +40'); this.audio.pickup('armor'); return true;
      case 'filter': if (inv.filters >= 4) { this._fullMsg('Filters full'); return false; } inv.filters++; ui.toast('Mask filter +1'); this.audio.pickup('item'); return true;
      case 'battery': if (inv.batteries >= 4) { this._fullMsg('Batteries full'); return false; } inv.batteries++; ui.toast('Flashlight battery +1'); this.audio.pickup('item'); return true;
      case 'key': inv.keys.add(pk.key); ui.toast(`${KEYNAME[pk.key] || 'Keycard'} acquired`, 'info', 3000); this.audio.keycard(true); return true;
      case 'ammo': {
        const owned = [...new Set(inv.weapons.map((w) => WEAPONS[w].ammo))].filter((a) => inv.ammo[a] < AMMO_CAP[a]);
        if (!owned.length) { this._fullMsg('Ammo full'); return false; }
        const cur = WEAPONS[this.weapons.cur].ammo, type = owned.includes(cur) && Math.random() < 0.5 ? cur : owned[(Math.random() * owned.length) | 0];
        const n = inv.addAmmo(type, pk.amount || AMMO_GIVE[type]); ui.toast(`${AMMO_NAME[type]} +${n}`); this.audio.pickup('ammo'); ui.refreshAmmo(); return true;
      }
      case 'weapon': {
        const w = pk.weapon, def = WEAPONS[w]; if (!def) return true;
        const isNew = inv.unlock(w, def.mag); inv.addAmmo(def.ammo, WEAPON_AMMO[w] || 20);
        ui.toast(isNew ? `${def.name} acquired` : `${AMMO_NAME[def.ammo]} +${WEAPON_AMMO[w]}`, 'info', 3000); this.audio.pickup('weapon');
        if (isNew) this.weapons.switchToWeapon(w); if (pk.secret) { this.stats.secrets++; } ui.refreshAmmo(); return true;
      }
      case 'doc': {
        if (!inv.docs.includes(pk.doc)) inv.docs.push(pk.doc);
        if (pk.secret) { this.stats.secrets++; ui.toast('Secret document found', 'info', 2200); }
        this.audio.paper(); this.openDoc(pk.doc); return true;
      }
      default: return true;
    }
  };
  P._fullMsg = function (m) { if (this.time - (this._fullT || -9) > 2) { this._fullT = this.time; this.ui.toast(m, 'warn', 1200); } };

  P._triggers = function () {
    const pp = this.player.pos;
    for (const t of this.level.triggers) {
      if (t.fired) continue; const dx = t.x - pp.x, dz = t.z - pp.z; if (dx * dx + dz * dz > t.r * t.r) continue;
      const c = t.def.if; if (c && (c[0] === '!' ? this.flags[c.slice(1)] : !this.flags[c])) continue;
      t.fired = true; this.done.add(t.id); this.run(t.def.do || []);
    }
  };

  P._checkpointsAndExits = function () {
    const pp = this.player.pos;
    for (const cp of this.level.checkpoints) {
      if (this.done.has(cp.id)) continue; const dx = cp.x - pp.x, dz = cp.z - pp.z; if (dx * dx + dz * dz > 2.4 * 2.4) continue;
      this.done.add(cp.id); this.saveCheckpoint(cp.x, cp.z, cp.yaw || this.player.yaw, cp.id);
    }
  };

  P._emitters = function (dt) {
    const p = this.player.pos, fx = this.fx;
    for (const em of this.level.emitters) {
      const dx = em.x - p.x, dz = em.z - p.z; if (dx * dx + dz * dz > 1300) continue;
      if (em.k === 'fire') { em.acc = (em.acc || 0) + dt * 16; while (em.acc > 1) { em.acc--; fx.fireSource(em.x, em.y, em.z, 1); } }
      else if (em.k === 'steam') { em.acc = (em.acc || 0) + dt * 9; while (em.acc > 1) { em.acc--; fx.steamSource(em.x, em.y, em.z, em.dx, em.dy, em.dz); } }
      else if (em.k === 'spark') { em.next -= dt; if (em.next <= 0) { em.next = rr(1.2, 5); fx.sparkSource(em.x, em.y, em.z); this.audio.spark({ x: em.x, y: em.y, z: em.z }); } }
    }
  };

  // ------------------------------------------------------------ action DSL
  P.run = function (list) {
    for (const a of list || []) {
      if (a.radio) this.playRadio(a.radio);
      if (a.say) { this.ui.subtitle('ASH', a.say, 'ash'); this._subHide = this.time + 3.5; }
      if (a.obj) this.completeObjective(a.obj);
      if (a.flag) this.setFlag(a.flag);
      if (a.key) { this.inv.keys.add(a.key); this.audio.keycard(true); }
      if (a.wake) this.enemies.wake(a.wake, this.aiCtx);
      if (a.music) { this.baseMood = a.music; }
      if (a.stinger) this.audio.stinger();
      if (a.checkpoint) this.saveCheckpoint(this.player.pos.x, this.player.pos.z, this.player.yaw, 'cp_' + (a.id || Math.round(this.time)));
      if (a.shake) this.shake(a.shake);
      if (a.sound && typeof this.audio[a.sound] === 'function') this.audio[a.sound]({ x: this.player.pos.x, y: 1.5, z: this.player.pos.z });
      if (a.toast) this.ui.toast(a.toast);
      if (a.spawn) for (const [type, cx, cz] of a.spawn) { const e = this.enemies.spawn(type, this.level.center(cx), this.level.center(cz), { diff: this.diff, rise: true }); e.state = 'chase'; e.alert = 1; e.last.x = this.player.pos.x; e.last.z = this.player.pos.z; e.last.t = this.time; }
      if (a.timer) { this.timer = { t: a.timer, total: a.timer, beep: 0 }; this.audio.alarm(); }
      if (a.giveDoc) { if (!this.inv.docs.includes(a.giveDoc)) { this.inv.docs.push(a.giveDoc); this.ui.toast('Document: ' + (DOCS[a.giveDoc] ? DOCS[a.giveDoc].title : a.giveDoc)); } }
      if (a.end) this.completeLevel();
    }
  };

  P.completeObjective = function (id) {
    const objs = this.levelDef.objectives, i = objs.findIndex((o) => o.id === id); if (i < 0) return;
    if (i + 1 > this.objIndex) { this.objIndex = Math.min(objs.length - 1, i + 1); if (i === objs.length - 1) this.objIndex = objs.length; this._applyObjectiveText(true); this.audio.ui('click'); this.ui.toast('Objective updated', 'info', 1800); }
  };
  P._applyObjectiveText = function (flash) {
    const objs = this.levelDef.objectives, o = objs[Math.min(this.objIndex, objs.length - 1)];
    this.ui.objective(this.objIndex >= objs.length ? 'Proceed to the exit' : o.text, flash);
  };
  P._announceObjective = function () { this._applyObjectiveText(true); };

  P.setFlag = function (name) {
    if (this.flags[name]) return; this.flags[name] = true;
    for (const dd of this.level.doors) { const d = dd.door; if (d.locked && d.flag === name) { this.level.unlockDoor(d); this.level.openDoor(dd); d.hold = 999; this.audio.door({ x: dd.x, y: 1, z: dd.z }, 'open'); this.done.add(d.id); } }
    this.refreshExits();
  };
  P.refreshExits = function () {
    for (const ex of this.level.exits) { const ok = !ex.req || this.flags[ex.req]; ex.locked = !ok; ex.mat.color.setHex(ok ? 0x40ff70 : 0xff3020); ex.veil.color.setHex(ok ? 0x40ff70 : 0xff3020); }
  };
  P._applyFlagsToWorld = function () {
    for (const dd of this.level.doors) { const d = dd.door; if (d.flag && this.flags[d.flag]) { this.level.unlockDoor(d); this.level.openDoor(dd, true); d.hold = 999; } if (this.done.has(d.id) && d.style === 'secret') { d.locked = false; this.level.openDoor(dd, true); d.hold = 999; } }
    this.refreshExits();
  };

  // ------------------------------------------------------------ radio / timer / boss
  P.playRadio = function (id) { const l = RADIO[id]; if (l) for (const x of l) this.radioQ.push(x); };
  P._radio = function (dt) {
    if (this.radioT > 0) { this.radioT -= dt; if (this.radioT <= 0 && !this.radioQ.length) this.ui.hideSubtitle(); }
    else if (this._subHide && this.time > this._subHide) { this._subHide = 0; this.ui.hideSubtitle(); }
    if (this.radioT <= 0 && this.radioQ.length) {
      const l = this.radioQ.shift(), w = (l.who || '').toLowerCase(), kind = w === 'ash' ? 'ash' : w === 'okoye' ? 'okoye' : w === 'signal' ? 'signal' : '';
      const dur = this.audio.radio(l.text, l.v || 0); this.ui.subtitle(l.who, l.text, kind); this.radioT = dur + 0.5;
    }
  };
  P._timer = function (dt) {
    const t = this.timer; if (!t) return; t.t -= dt; t.beep -= dt;
    if (t.beep <= 0) { t.beep = t.t < 20 ? 0.5 : 1; this.audio.beep(t.t < 20 ? 1400 : 900, 0.25); }
    this.ui.setTimer(Math.max(0, t.t)); this.shake(0.05);
    if (t.t <= 0) { this.timer = null; this.ui.setTimer(null); this.deathPending = 'The purge caught you.'; this.player.god = false; this.player.damage(99999, this.player.pos.x, this.player.pos.z, 'explosion'); this.deathMsg = 'The purge caught you.'; }
  };
  P._boss = function () {
    const b = this.boss; if (!b) return;
    if (b.dead) { this.ui.setBoss(null); this.boss = null; return; }
    this.ui.setBoss(b.def.name, clamp(b.hp / b.maxHp, 0, 1));
  };
  P._delayed = function (dt) {
    for (let i = this.delayed.length - 1; i >= 0; i--) { const d = this.delayed[i]; d.t -= dt; if (d.t <= 0) { this.delayed.splice(i, 1); d.fn(); } }
  };

  // ------------------------------------------------------------ enemies callbacks
  P.onBoss = function (e) { this.boss = e; this.ui.setBoss(e.def.name, 1); this.audio.stinger(); this.shake(0.5); };
  P.onAlert = function (e) { this.combatT = 7; };
  P.summon = function (e) {
    const n = e.phase >= 3 ? 5 : 3;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.283, r = rr(3.5, 7), x = e.pos.x + Math.cos(a) * r, z = e.pos.z + Math.sin(a) * r, cs = this.level.cs;
      if (this.world.isSolid(Math.floor(x / cs), Math.floor(z / cs))) continue;
      const c = this.enemies.spawn('crawler', x, z, { diff: this.diff, rise: true }); c.state = 'chase'; c.alert = 1; c.last.x = this.player.pos.x; c.last.z = this.player.pos.z; c.last.t = this.time; c.last.seen = true;
    }
  };
  P._onEnemyDeath = function (e) {
    this.stats.kills++; if (e.id) this.done.add(e.id);
    if (e.type === 'soldier' && Math.random() < 0.4) this.level.addPickup('ammo', e.pos.x, e.pos.z);
    else if (e.type === 'crawler' && Math.random() < 0.05) this.level.addPickup('medkit', e.pos.x, e.pos.z);
    if (e.def.boss) { this.ui.setBoss(null); this.boss = null; this.shake(0.8); this.audio.stinger(); const k = this.levelDef.onBossKill; if (k) this.schedule(2.2, () => this.run(k)); }
  };

  // ------------------------------------------------------------ barrels
  P.damageBarrel = function (b, dmg) {
    if (!b || b.dead) return; b.hp -= dmg; if (b.hp > 0) { this.fx.sparks(b.x, 1, b.z, 0, 1, 0, 3); return; }
    b.dead = true; this.done.add(b.id); if (b.box) b.box.active = false; if (b.mesh) b.mesh.visible = false;
    const R = 5.5, x = b.x, z = b.z, pp = this.player.pos;
    this.fx.explosion(x, 0.9, z, R, 1); this.audio.explosion({ x, y: 1, z }, 1); this.fx.decal('scorch', x, 0.02, z, 0, 1, 0, 2.8, true);
    this.enemies.explode(x, 1, z, R, 170, this.aiCtx); this.noise(x, z, 60);
    const d = Math.hypot(pp.x - x, pp.z - z); if (d < R) { const f = 1 - d / R; this.player.damage(75 * f + 5, x, z, 'explosion'); const l = d || 1; this.aiCtx.knock((pp.x - x) / l, (pp.z - z) / l, 9 * f); this.shake(0.9); }
    for (const o of this.level.barrels) if (!o.dead && Math.hypot(o.x - x, o.z - z) < 3.8) this.schedule(0.12 + Math.random() * 0.25, () => this.damageBarrel(o, 100));
  };
}
