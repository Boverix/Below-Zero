// Weapon definitions, first-person viewmodels, procedural animation, hitscan firing, reloading.
import * as THREE from 'three';
import { clamp, lerp, damp, smooth } from './utils.js';
import { buildWeaponModel } from './weaponModels.js';

export const WEAPONS = {
  pistol: { id: 'pistol', name: 'VK-9 Combat Pistol', slot: 1, ammo: '9mm', mag: 15, dmg: 30, rate: 4.6, auto: false, pellets: 1, spread: 0.011, aimSpread: 0.0025, recoil: [0.9, 0.35], kick: 0.07, reload: 1.55, range: 160, flash: 0.9, moveMul: 1, adsFov: 0.86, hip: [0.17, -0.17, -0.33], ads: [0.0, -0.093, -0.26], hands: { r: [0, -0.05, 0.08], l: [-0.02, -0.06, 0.04] } },
  smg: { id: 'smg', name: 'MX-5 Submachine Gun', slot: 2, ammo: '9mm', mag: 30, dmg: 15, rate: 14, auto: true, pellets: 1, spread: 0.03, aimSpread: 0.013, recoil: [0.5, 0.4], kick: 0.04, reload: 1.95, range: 120, flash: 0.8, moveMul: 1.03, adsFov: 0.86, hip: [0.17, -0.19, -0.36], ads: [0.0, -0.105, -0.26], hands: { r: [0, -0.1, 0.12], l: [0, -0.07, -0.14] } },
  shotgun: { id: 'shotgun', name: 'BR-12 Pump Shotgun', slot: 3, ammo: 'shell', mag: 8, dmg: 12, rate: 1.15, auto: false, pellets: 10, spread: 0.065, aimSpread: 0.05, recoil: [5.2, 1.2], kick: 0.18, reload: 0.5, shellReload: true, range: 60, flash: 1.5, moveMul: 0.97, adsFov: 0.9, hip: [0.18, -0.2, -0.38], ads: [0.0, -0.115, -0.3], hands: { r: [0, -0.1, 0.12], l: [0, -0.04, -0.34] }, pumpT: 0.45 },
  rifle: { id: 'rifle', name: 'AR-74 Assault Rifle', slot: 4, ammo: '556', mag: 30, dmg: 27, rate: 9.5, auto: true, pellets: 1, spread: 0.022, aimSpread: 0.0035, recoil: [0.95, 0.45], kick: 0.05, reload: 2.35, range: 220, flash: 1.0, moveMul: 0.96, adsFov: 0.72, hip: [0.18, -0.2, -0.4], ads: [0.0, -0.1, -0.27], hands: { r: [0, -0.1, 0.1], l: [0, -0.06, -0.3] } },
  heavy: { id: 'heavy', name: 'HX-12 Heavy Machine Gun', slot: 5, ammo: '127', mag: 80, dmg: 34, rate: 8.2, auto: true, pellets: 1, spread: 0.04, aimSpread: 0.022, recoil: [1.5, 0.8], kick: 0.09, reload: 4.6, range: 250, flash: 1.7, moveMul: 0.8, adsFov: 0.85, hip: [0.2, -0.22, -0.45], ads: [0.0, -0.13, -0.38], hands: { r: [0, -0.12, 0.2], l: [0, -0.1, -0.25] } },
};
export const SLOT_ORDER = ['pistol', 'smg', 'shotgun', 'rifle', 'heavy'];

const ph = (t, a, b) => clamp((t - a) / (b - a), 0, 1);

export class WeaponSystem {
  constructor(game) {
    this.g = game; this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(52, 1, 0.01, 10);
    this.amb = new THREE.AmbientLight(0x8898aa, 1.1); this.sun = new THREE.DirectionalLight(0xfff0e0, 1.6); this.sun.position.set(0.5, 1, 0.8);
    this.flashLight = new THREE.PointLight(0xffa850, 0, 3, 2); this.flashLight.position.set(0.1, 0, -0.5);
    this.scene.add(this.amb, this.sun, this.flashLight);
    this.holder = new THREE.Group(); this.scene.add(this.holder);
    this.models = {}; this.cur = null; this.model = null; this.def = null;
    this.state = 'ready'; this.cool = 0; this.reloadT = 0; this.switchT = 0; this.switchTo = null; this.pumpT = 0; this.shellT = 0;
    this.adsK = 0; this.kick = 0; this.kickRot = 0; this.bloom = 0; this.flashT = 0; this.sway = new THREE.Vector2(); this.recoilTick = 0; this.bobT = 0; this.sprintK = 0; this.drawK = 1;
    this.flashSprite = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.36), new THREE.MeshBasicMaterial({ map: game.fxTex.flash, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    this.flashSprite.visible = false; this.flashSprite.renderOrder = 10;
    this._v = new THREE.Vector3(); this._d = new THREE.Vector3(); this._o = new THREE.Vector3(); this.onHit = null;
    this.hands = new THREE.Group(); this.holder.add(this.hands);
    const sleeve = new THREE.MeshStandardMaterial({ color: 0x2c3326, roughness: 0.9 }), glove = new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.7 });
    this.armR = this._arm(sleeve, glove); this.armL = this._arm(sleeve, glove); this.hands.add(this.armR.g, this.armL.g);
  }
  _arm(sleeve, glove) { const g = new THREE.Group(); const s = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.075, 0.5), sleeve), h = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.08, 0.1), glove); s.position.z = 0.28; g.add(s, h); return { g, s, h }; }

  get ammoType() { return this.def.ammo; }
  magNow() { return this.g.inv.mags[this.cur]; }

  equip(id, instant = false) {
    const def = WEAPONS[id]; if (!def) return;
    if (this.model) this.holder.remove(this.model);
    this.cur = id; this.def = def; this.g.inv.current = id;
    if (this.g.inv.mags[id] === undefined || this.g.inv.mags[id] < 0) this.g.inv.mags[id] = def.mag;
    this.model = this.models[id] || (this.models[id] = buildWeaponModel(id)); this.holder.add(this.model);
    const mz = this.model.getObjectByName('muzzle'); if (mz) { mz.add(this.flashSprite); this.flashSprite.position.set(0, 0, -0.04); }
    this.mag = this.model.getObjectByName('mag'); this.bolt = this.model.getObjectByName('bolt'); this.pump = this.model.getObjectByName('pump');
    this.magBase = this.mag ? this.mag.position.clone() : null; this.boltBase = this.bolt ? this.bolt.position.clone() : null; this.pumpBase = this.pump ? this.pump.position.clone() : null;
    // arms follow hand anchors
    const h = def.hands;
    this.armR.h.position.set(h.r[0], h.r[1], h.r[2]); this.armL.h.position.set(h.l[0], h.l[1], h.l[2]);
    this.model.add(this.armR.g, this.armL.g); this.armR.g.position.set(h.r[0], h.r[1] - 0.02, h.r[2] + 0.03); this.armL.g.position.set(h.l[0], h.l[1] - 0.02, h.l[2]);
    this.armR.g.rotation.set(0.5, -0.12, 0); this.armL.g.rotation.set(0.7, 0.35, 0); this.armR.h.position.set(0, 0, 0); this.armL.h.position.set(0, 0, 0);
    this.state = 'ready'; this.reloadT = 0; this.cool = 0.0; this.bloom = 0; this.pumpT = 0;
    if (instant) { this.drawK = 0; } else this.drawK = 1;
  }

  switchToWeapon(id) {
    if (id === this.cur || !this.g.inv.has(id) || this.state === 'switching') return false;
    this.state = 'switching'; this.switchT = 0; this.switchTo = id; this.g.audio.equip(); this.reloadT = 0; return true;
  }
  cycle(dir) {
    const owned = SLOT_ORDER.filter((w) => this.g.inv.has(w)); if (owned.length < 2) return;
    let i = owned.indexOf(this.cur); i = (i + dir + owned.length) % owned.length; this.switchToWeapon(owned[i]);
  }

  startReload() {
    const d = this.def, inv = this.g.inv; if (this.state !== 'ready' && this.state !== 'fire') return;
    if (inv.mags[this.cur] >= d.mag || inv.ammo[d.ammo] <= 0) return;
    this.state = 'reloading'; this.reloadT = 0; this.shellT = 0;
    if (!d.shellReload) this.g.audio.reload(this.cur, d.reload);
  }

  update(dt, input, player, inputEnabled) {
    const d = this.def, inv = this.g.inv; if (!d) return;
    this.cool -= dt; this.flashT -= dt; this.lastDt = dt;
    this.flashSprite.visible = this.flashT > 0; this.flashLight.intensity = this.flashT > 0 ? 3.5 * d.flash : 0;
    this.bloom = Math.max(0, this.bloom - dt * (0.9 + (d.auto ? 0.6 : 1.2)));
    const sprint = player.sprinting && this.state !== 'reloading';
    this.sprintK = damp(this.sprintK, sprint ? 1 : 0, 9, dt);
    const wantAim = inputEnabled && input.aim && !player.sprinting && this.state !== 'switching' && !(this.state === 'reloading' && !d.shellReload);
    this.adsK = damp(this.adsK, wantAim ? 1 : 0, 14, dt);
    player.aiming = wantAim;
    this.drawK = damp(this.drawK, 1, 9, dt);

    if (inputEnabled && !player.dead) {
      // weapon select
      for (let i = 0; i < 5; i++) if (input.pressed('weapon' + (i + 1))) this.switchToWeapon(SLOT_ORDER[i]);
      if (input.pressed('nextWeapon') || input.wheel > 0) this.cycle(1);
      if (input.pressed('prevWeapon') || input.wheel < 0) this.cycle(-1);
      if (input.pressed('reload')) this.startReload();
    }
    switch (this.state) {
      case 'switching': {
        this.switchT += dt; const dur = 0.42;
        if (this.switchT >= dur * 0.5 && this.switchTo) { const nid = this.switchTo; this.switchTo = null; this.equip(nid); this.drawK = 0; }
        if (this.switchT >= dur) this.state = 'ready'; break;
      }
      case 'reloading': {
        this.reloadT += dt;
        if (d.shellReload) {
          this.shellT += dt; if (this.shellT >= d.reload) { this.shellT = 0; if (inv.ammo[d.ammo] > 0 && inv.mags[this.cur] < d.mag) { inv.mags[this.cur]++; inv.ammo[d.ammo]--; this.g.audio.reload('shotgun', 0.4); this.g.ui.refreshAmmo(); } if (inv.mags[this.cur] >= d.mag || inv.ammo[d.ammo] <= 0) { this.state = 'ready'; this.reloadT = 0; } }
          if (inputEnabled && input.firePressed && inv.mags[this.cur] > 0) { this.state = 'ready'; }
        } else if (this.reloadT >= d.reload) {
          const need = d.mag - inv.mags[this.cur], take = Math.min(need, inv.ammo[d.ammo]); inv.mags[this.cur] += take; inv.ammo[d.ammo] -= take; this.state = 'ready'; this.reloadT = 0; this.g.ui.refreshAmmo();
        }
        break;
      }
    }
    if (this.pumpT > 0) { this.pumpT -= dt; if (this.pumpT <= 0) { this.g.audio.pump(); this.ejectCasing(); } }
    // fire
    if ((this.state === 'ready' || (this.state === 'reloading' && d.shellReload)) && inputEnabled && !player.dead && !player.sprinting) {
      const want = d.auto ? input.fire : input.firePressed || (input.fire && this._held && this.cool < -0.1 && false);
      if (want && this.cool <= 0 && this.pumpT <= 0) {
        if (inv.mags[this.cur] > 0) { if (this.state === 'reloading') { this.state = 'ready'; this.reloadT = 0; } this.fire(player); }
        else if (input.firePressed || (d.auto && this.cool < -0.2)) { if (inv.ammo[d.ammo] > 0) this.startReload(); else { this.g.audio.empty(); this.cool = 0.25; this.g.ui.toast('Out of ammo', 'warn', 1000); } }
      }
    }
    if (this.state === 'ready' && inv.mags[this.cur] <= 0 && inv.ammo[d.ammo] > 0 && this.cool <= -0.15 && inputEnabled) this.startReload();
    this.animate(dt, player);
  }

  muzzleWorld(out) {
    const mz = this.model && this.model.getObjectByName('muzzle'); if (!mz) return out.copy(this.g.camera.position);
    mz.getWorldPosition(out); // viewmodel space (camera at origin, identity) -> world
    return this.g.camera.localToWorld(out);
  }

  fire(player) {
    const d = this.def, inv = this.g.inv, cam = this.g.camera, g = this.g;
    inv.mags[this.cur]--; this.cool = 1 / d.rate; this.state = 'ready'; this.flashT = 0.05; this.flashSprite.material.rotation = Math.random() * 6.28; this.flashSprite.scale.setScalar(d.flash * (0.8 + Math.random() * 0.5));
    player.lastFire = g.time;
    const aim = this.adsK, base = lerp(d.spread, d.aimSpread, aim);
    const moveF = 1 + (player.moving ? (player.sprinting ? 1.6 : 0.7) : 0) + (player.body.onGround ? 0 : 1.6) - (player.crouching ? 0.25 : 0);
    const spread = base * moveF + this.bloom;
    cam.getWorldDirection(this._d); const fx = this._d.x, fy = this._d.y, fz = this._d.z;
    const eye = cam.position, w = g.world, em = g.enemies;
    const mz = this.muzzleWorld(this._o); const tracerEvery = d.pellets > 1 ? 3 : (d.auto ? 2 : 1);
    let anyHit = false, anyKill = false, anyHead = false;
    const cr = new THREE.Vector3(fx, fy, fz).cross(new THREE.Vector3(0, 1, 0)).normalize(), cu = new THREE.Vector3().crossVectors(cr, new THREE.Vector3(fx, fy, fz)).normalize();
    for (let p = 0; p < d.pellets; p++) {
      const a = Math.random() * 6.2832, r = spread * Math.sqrt(Math.random());
      let dx = fx + (cr.x * Math.cos(a) + cu.x * Math.sin(a)) * r, dy = fy + (cr.y * Math.cos(a) + cu.y * Math.sin(a)) * r, dz = fz + (cr.z * Math.cos(a) + cu.z * Math.sin(a)) * r;
      const l = Math.hypot(dx, dy, dz); dx /= l; dy /= l; dz /= l;
      const wh = w.raycast(eye.x, eye.y, eye.z, dx, dy, dz, d.range), tw = wh.kind ? wh.t : d.range;
      const hx = wh.x, hy = wh.y, hz = wh.z, hk = wh.kind, hnx = wh.nx, hny = wh.ny, hnz = wh.nz, hbox = wh.box;
      const en = em.trace(eye.x, eye.y, eye.z, dx, dy, dz, tw);
      let endT = tw;
      if (en) {
        endT = en.t; const fall = d.pellets > 1 ? clamp(1.15 - endT / 28, 0.2, 1) : 1;
        const px = eye.x + dx * en.t, py = eye.y + dy * en.t, pz = eye.z + dz * en.t;
        const res = em.damage(en.e, d.dmg * fall * g.dmgMul, { head: en.head, x: px, y: py, z: pz, dx, dy: 0.2, dz }, g.aiCtx);
        anyHit = true; if (res && res.killed) anyKill = true; if (en.head) anyHead = true;
        // blood on wall behind
        const bw = w.raycast(px, py, pz, dx, dy, dz, 5); if (bw.kind === 1 || bw.kind === 2) g.fx.decal('blood', bw.x, bw.y, bw.z, bw.nx, bw.ny, bw.nz, 0.7 + Math.random() * 0.6);
      } else if (hk) {
        const metal = hk === 4 || g.level.zoneAt(hx, hz).name === 'maint' || g.level.zoneAt(hx, hz).name === 'industrial';
        g.fx.impact(hx, hy, hz, hnx, hny, hnz, metal); if (p < 3 || d.pellets === 1) g.fx.decal('hole', hx, hy, hz, hnx, hny, hnz, 0.1 + Math.random() * 0.06);
        if (p === 0) g.audio.impact({ x: hx, y: hy, z: hz }, metal ? 'metal' : 'wall'); if (Math.random() < 0.15) g.audio.ricochet({ x: hx, y: hy, z: hz });
        if (hk === 4 && hbox && hbox.kind === 'barrel') g.damageBarrel(hbox.ref, d.dmg);
      }
      if (p % tracerEvery === 0) g.fx.tracer(mz.x, mz.y, mz.z, eye.x + dx * endT, eye.y + dy * endT, eye.z + dz * endT, 1, 0.85, 0.5);
    }
    if (anyHit) { this.onHit && this.onHit(anyKill, anyHead); }
    // effects
    g.audio.gun(this.cur); g.noise(eye.x, eye.z, 48);
    g.fx.flashLight(mz.x + fx * 0.3, mz.y + 0.05, mz.z + fz * 0.3, 0xffaa55, 26 * d.flash, 0.06, 12);
    g.fx.muzzleSmoke(mz.x, mz.y, mz.z, fx, fy, fz);
    const bc = this.bloom; this.bloom = Math.min(0.06, this.bloom + (d.auto ? 0.0035 : 0.006) * (d.pellets > 1 ? 0 : 1));
    // recoil
    const [up, side] = d.recoil, ads = 1 - aim * 0.4, rnd = Math.random() * 2 - 1;
    player.addRecoil(up * 0.0075 * ads * (1 + (Math.random() * 0.3)), side * 0.0014 * rnd * ads);
    this.kick = Math.min(1.4, this.kick + d.kick * 6); this.kickRot = Math.min(1.5, this.kickRot + d.kick * 5);
    if (d.pumpT) this.pumpT = d.pumpT; else this.ejectCasing();
    g.ui.refreshAmmo();
  }

  ejectCasing() {
    const g = this.g, e = this.model.getObjectByName('eject'); if (!e) return; const p = this._v; e.getWorldPosition(p); g.camera.localToWorld(p);
    const cr = new THREE.Vector3().setFromMatrixColumn(g.camera.matrixWorld, 0), cu = new THREE.Vector3().setFromMatrixColumn(g.camera.matrixWorld, 1);
    g.fx.casing(p.x, p.y, p.z, cr.x * (1.4 + Math.random()) + cu.x * 1.2, cr.y * 1.4 + cu.y * 1.6, cr.z * (1.4 + Math.random()) + cu.z * 1.2);
  }

  animate(dt, player) {
    const d = this.def, h = this.holder, t = this.g.time;
    this.kick = damp(this.kick, 0, 12, dt); this.kickRot = damp(this.kickRot, 0, 11, dt);
    // sway from look
    const lk = this.g.lookDelta; this.sway.x = damp(this.sway.x, clamp(-lk.x * 0.6, -0.04, 0.04), 8, dt); this.sway.y = damp(this.sway.y, clamp(lk.y * 0.6, -0.04, 0.04), 8, dt);
    const a = this.adsK, bobMul = 1 - a * 0.85;
    const speed = Math.hypot(player.vel.x, player.vel.z) * (player.body.onGround ? 1 : 0.2); this.bobT += dt * (speed * 1.3 + 0.4);
    const bx = Math.sin(this.bobT) * 0.012 * Math.min(1, speed / 4) * bobMul, by = Math.abs(Math.cos(this.bobT)) * -0.014 * Math.min(1, speed / 4) * bobMul;
    const breathe = Math.sin(t * 1.4) * 0.0015 * (1 - a * 0.7);
    const hip = d.hip, ads = d.ads;
    let px = lerp(hip[0], ads[0], a) + bx + this.sway.x, py = lerp(hip[1], ads[1], a) + by + breathe + this.sway.y * 0.6, pz = lerp(hip[2], ads[2], a) + this.kick * 0.09;
    let rx = this.kickRot * 0.045 + this.sway.y * 0.5, ry = this.sway.x * 0.9, rz = this.sway.x * 0.5;
    // sprint pose
    const sp = this.sprintK; px += -0.07 * sp; py += -0.08 * sp; rx += 0.25 * sp * 0 - 0.1 * sp; ry += 0.55 * sp; rz += 0.22 * sp;
    // draw / switch
    let dr = 1 - this.drawK; if (this.state === 'switching') { const k = this.switchT / 0.42; dr = k < 0.5 ? smooth(k / 0.5) : 0; }
    py += -0.35 * dr; rx += -0.8 * dr; ry += 0.3 * dr;
    // reload
    if (this.state === 'reloading') {
      if (d.shellReload) {
        const k = this.shellT / d.reload, ins = Math.sin(k * Math.PI);
        py += -0.05 - ins * 0.02; rx += 0.35; rz += 0.35; px += -0.03; if (this.pump) this.pump.position.z = this.pumpBase.z;
      } else {
        const t0 = this.reloadT / d.reload;
        const dip = Math.sin(Math.PI * ph(t0, 0.02, 0.92));
        py += -0.09 * dip; px += -0.05 * dip; rz += 0.55 * dip; rx += 0.22 * dip; ry += -0.25 * dip;
        if (this.mag) { const out = ph(t0, 0.18, 0.38) - ph(t0, 0.5, 0.68); this.mag.position.y = this.magBase.y - 0.28 * out; this.mag.position.x = this.magBase.x - (this.cur === 'heavy' ? 0.25 : 0.0) * out; this.mag.visible = !(t0 > 0.32 && t0 < 0.5); }
        if (this.bolt) { const b = Math.sin(Math.PI * ph(t0, 0.76, 0.92)); this.bolt.position.z = this.boltBase.z + 0.07 * b; }
      }
    } else { if (this.mag) { this.mag.position.copy(this.magBase); this.mag.visible = true; } if (this.bolt) { this.bolt.position.z = this.boltBase.z + (this.flashT > 0.025 ? 0.04 : 0); } }
    if (this.pump && this.state !== 'reloading') { const k = this.pumpT > 0 ? 1 - this.pumpT / d.pumpT : 1; this.pump.position.z = this.pumpBase.z + Math.sin(clamp(k, 0, 1) * Math.PI) * 0.16; }
    h.position.set(px, py, pz); h.rotation.set(rx, ry, rz);
  }

  /** Called each frame by game after environment light is known. */
  setLightLevel(v) { this.amb.intensity = 0.55 + v * 1.1; this.sun.intensity = 0.7 + v * 1.4; }
  resize(aspect) { this.camera.aspect = aspect; this.camera.updateProjectionMatrix(); }
}
