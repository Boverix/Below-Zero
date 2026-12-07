// Enemy definitions, procedural rigs, pooling manager, projectiles.
import * as THREE from 'three';
import { rr, clamp, angleDiff, TAU } from './utils.js';
import { think } from './enemyAI.js';

export const ENEMY_DEFS = {
  crawler: { name: 'Hollowed', hp: 46, walk: 1.3, run: 5.4, r: 0.38, h: 1.25, headY: 1.05, headR: 0.22, sight: 24, fov: 2.5, hearing: 1.0, head: 2.0, body: 1.0, score: 10,
    melee: { dmg: 12, range: 1.6, wind: 0.28, cd: 0.85 }, leap: { dmg: 15, minD: 3.5, maxD: 8.5, cd: 3.4, dur: 0.55 }, ai: 'melee' },
  soldier: { name: 'Directorate Guard', hp: 78, walk: 1.8, run: 4.3, r: 0.4, h: 1.8, headY: 1.62, headR: 0.17, sight: 36, fov: 2.2, hearing: 1.2, head: 2.2, body: 1.0, armor: 0.3, score: 25,
    shoot: { dmg: 6, rate: 6, spread: 0.028, range: 38, reload: 2.4, mag: 24 }, ai: 'ranged' },
  brute: { name: 'Bloated Mutant', hp: 380, walk: 1.5, run: 3.0, r: 0.85, h: 2.7, headY: 2.45, headR: 0.32, sight: 26, fov: 2.0, hearing: 0.9, head: 1.6, body: 0.85, score: 90, stagger: 55,
    melee: { dmg: 30, range: 3.3, wind: 0.7, cd: 1.5 }, slam: { dmg: 34, radius: 4.8, wind: 1.0, cd: 5.5 }, charge: { dmg: 40, speed: 10.5, cd: 9 }, ai: 'brute' },
  warden: { name: 'THE WARDEN', hp: 1500, walk: 1.8, run: 3.6, r: 1.0, h: 3.2, headY: 2.95, headR: 0.36, sight: 40, fov: 3.0, hearing: 1.2, head: 1.7, body: 0.8, score: 500, stagger: 160, boss: true, scale: 1.2,
    melee: { dmg: 38, range: 3.9, wind: 0.6, cd: 1.3 }, slam: { dmg: 40, radius: 5.8, wind: 0.9, cd: 4.5 }, charge: { dmg: 48, speed: 12, cd: 8 }, summon: true, ai: 'brute' },
  lazarus: { name: 'LAZARUS — SUBJECT ZERO', hp: 2600, walk: 1.8, run: 3.4, r: 1.3, h: 4.4, headY: 3.9, headR: 0.5, sight: 60, fov: 6.28, hearing: 2.0, head: 1.9, body: 0.65, score: 1000, stagger: 9999, boss: true, scale: 1.55,
    melee: { dmg: 40, range: 4.8, wind: 0.55, cd: 1.2 }, slam: { dmg: 38, radius: 6.8, wind: 0.9, cd: 4.2 }, spit: { dmg: 16, cd: 2.6 }, summon: true, ai: 'brute', spitter: true },
};

// ---------- rig builders ----------
const G = {};
const geo = (k, f) => (G[k] ||= f());
const MAT = {};
function mats(m) {
  if (MAT.ready) return MAT;
  const std = (o) => new THREE.MeshStandardMaterial(o);
  MAT.flesh = std({ map: m.tex.flesh, color: 0xc8b0a0, roughness: 0.5 });
  MAT.pale = std({ color: 0x8c7a70, roughness: 0.55 });
  MAT.dark = std({ color: 0x2a2220, roughness: 0.7 });
  MAT.cloth = std({ color: 0x2a3028, roughness: 0.85 });
  MAT.armor = std({ map: m.tex.armor, color: 0xbbc4b0, roughness: 0.5, metalness: 0.5 });
  MAT.armor2 = std({ map: m.tex.armor, color: 0x706858, roughness: 0.55, metalness: 0.5 });
  MAT.gun = std({ color: 0x1a1b1c, roughness: 0.5, metalness: 0.8 });
  MAT.bruteSkin = std({ map: m.tex.flesh, color: 0x9ab090, roughness: 0.55 });
  MAT.bossSkin = std({ map: m.tex.flesh, color: 0xb08878, roughness: 0.5 });
  MAT.lazSkin = std({ map: m.tex.flesh, color: 0xc89098, roughness: 0.4 });
  MAT.eyeO = new THREE.MeshBasicMaterial({ color: 0xff8a20 });
  MAT.eyeR = new THREE.MeshBasicMaterial({ color: 0xff2010 });
  MAT.visor = new THREE.MeshBasicMaterial({ color: 0xffb040 });
  MAT.core = new THREE.MeshBasicMaterial({ color: 0xff3a30 });
  MAT.vein = new THREE.MeshBasicMaterial({ color: 0x55ff70 });
  MAT.flash = new THREE.MeshBasicMaterial({ color: 0xffffff });
  MAT.ready = true; return MAT;
}
const box = (w, h, d) => geo(`b${w},${h},${d}`, () => new THREE.BoxGeometry(w, h, d));
const sph = (r, s = 8) => geo(`s${r},${s}`, () => new THREE.SphereGeometry(r, s, Math.max(5, s - 2)));
const cylg = (r1, r2, h, s = 7) => geo(`c${r1},${r2},${h},${s}`, () => new THREE.CylinderGeometry(r1, r2, h, s));
function part(parent, g, m, x, y, z, detail = false) { const mesh = new THREE.Mesh(g, m); mesh.position.set(x, y, z); mesh.castShadow = true; if (detail) mesh.userData.detail = true; parent.add(mesh); return mesh; }
function pivot(parent, x, y, z) { const o = new THREE.Group(); o.position.set(x, y, z); parent.add(o); return o; }

function buildCrawler(M) {
  const root = new THREE.Group(), P = {};
  P.hips = pivot(root, 0, 0.62, 0); P.torso = pivot(P.hips, 0, 0.0, 0); P.torso.rotation.x = 0.7;
  part(P.torso, box(0.46, 0.6, 0.3), M.flesh, 0, 0.3, 0); part(P.torso, box(0.5, 0.2, 0.34), M.pale, 0, 0.55, 0);
  for (let i = 0; i < 4; i++) part(P.torso, box(0.05, 0.1, 0.05), M.dark, 0.0, 0.2 + i * 0.12, -0.18, true).rotation.x = 0.4;
  P.head = pivot(P.torso, 0, 0.7, 0.05); part(P.head, sph(0.19, 8), M.pale, 0, 0, 0); part(P.head, box(0.2, 0.08, 0.2), M.dark, 0, -0.12, 0.08);
  part(P.head, box(0.05, 0.03, 0.02), M.eyeO, -0.08, 0.04, 0.17); part(P.head, box(0.05, 0.03, 0.02), M.eyeO, 0.08, 0.04, 0.17);
  for (const s of [-1, 1]) { part(P.head, box(0.02, 0.05, 0.02), M.pale, s * 0.05, -0.15, 0.16, true); }
  for (const s of [-1, 1]) {
    const arm = pivot(P.torso, s * 0.3, 0.55, 0); part(arm, box(0.11, 0.55, 0.11), M.pale, 0, -0.27, 0); const fore = pivot(arm, 0, -0.55, 0); part(fore, box(0.1, 0.6, 0.1), M.flesh, 0, -0.3, 0); part(fore, box(0.12, 0.1, 0.18), M.dark, 0, -0.62, 0.04, true);
    for (const f of [-0.04, 0, 0.04]) part(fore, box(0.015, 0.015, 0.14), M.dark, f, -0.64, 0.14, true);
    P[s < 0 ? 'armL' : 'armR'] = arm; P[s < 0 ? 'foreL' : 'foreR'] = fore;
    const leg = pivot(P.hips, s * 0.16, 0, 0); part(leg, box(0.16, 0.4, 0.16), M.flesh, 0, -0.2, 0); const shin = pivot(leg, 0, -0.4, 0); shin.rotation.x = 0.6; part(shin, box(0.12, 0.42, 0.12), M.pale, 0, -0.2, 0.0); part(shin, box(0.12, 0.06, 0.22), M.dark, 0, -0.44, 0.06);
    P[s < 0 ? 'legL' : 'legR'] = leg; P[s < 0 ? 'shinL' : 'shinR'] = shin;
  }
  return { root, P };
}
function buildSoldier(M) {
  const root = new THREE.Group(), P = {};
  P.hips = pivot(root, 0, 0.95, 0); part(P.hips, box(0.4, 0.22, 0.26), M.cloth, 0, 0, 0);
  P.torso = pivot(P.hips, 0, 0.1, 0); part(P.torso, box(0.5, 0.58, 0.3), M.armor, 0, 0.3, 0); part(P.torso, box(0.46, 0.2, 0.08), M.armor2, 0, 0.32, -0.18, true); part(P.torso, box(0.3, 0.38, 0.14), M.armor2, 0, 0.3, 0.2, true);
  part(P.torso, box(0.62, 0.12, 0.34), M.armor2, 0, 0.58, 0);
  P.head = pivot(P.torso, 0, 0.72, 0); part(P.head, sph(0.15, 8), M.armor, 0, 0, 0); part(P.head, box(0.22, 0.07, 0.04), M.visor, 0, 0.0, -0.13); part(P.head, box(0.16, 0.14, 0.1), M.dark, 0, -0.1, -0.06, true);
  part(P.head, box(0.02, 0.1, 0.02), M.gun, 0.14, 0.12, 0, true);
  for (const s of [-1, 1]) {
    const arm = pivot(P.torso, s * 0.34, 0.55, 0); part(arm, box(0.13, 0.32, 0.13), M.armor2, 0, -0.14, 0); const fore = pivot(arm, 0, -0.3, 0); part(fore, box(0.11, 0.3, 0.11), M.cloth, 0, -0.14, 0); part(fore, box(0.1, 0.1, 0.1), M.gun, 0, -0.32, 0, true);
    P[s < 0 ? 'armL' : 'armR'] = arm; P[s < 0 ? 'foreL' : 'foreR'] = fore;
    const leg = pivot(P.hips, s * 0.13, -0.05, 0); part(leg, box(0.17, 0.45, 0.18), M.cloth, 0, -0.22, 0); part(leg, box(0.19, 0.14, 0.2), M.armor2, 0, -0.14, -0.02, true); const shin = pivot(leg, 0, -0.45, 0); part(shin, box(0.14, 0.42, 0.15), M.armor2, 0, -0.2, 0); part(shin, box(0.15, 0.08, 0.26), M.dark, 0, -0.43, -0.04);
    P[s < 0 ? 'legL' : 'legR'] = leg; P[s < 0 ? 'shinL' : 'shinR'] = shin;
  }
  P.gun = pivot(P.torso, 0.18, 0.4, -0.35); part(P.gun, box(0.07, 0.1, 0.55), M.gun, 0, 0, 0); part(P.gun, box(0.04, 0.04, 0.3), M.gun, 0, 0.02, -0.4); part(P.gun, box(0.05, 0.16, 0.06), M.gun, 0, -0.12, 0.05);
  P.muzzle = pivot(P.gun, 0, 0.02, -0.58);
  return { root, P };
}
function buildBrute(M, kind) {
  const root = new THREE.Group(), P = {}, skin = kind === 'lazarus' ? M.lazSkin : kind === 'warden' ? M.bossSkin : M.bruteSkin;
  P.hips = pivot(root, 0, 1.15, 0); part(P.hips, box(0.9, 0.5, 0.6), M.dark, 0, 0, 0);
  P.torso = pivot(P.hips, 0, 0.2, 0); P.torso.rotation.x = 0.25;
  part(P.torso, box(1.35, 1.1, 0.85), skin, 0, 0.6, 0); part(P.torso, box(1.1, 0.5, 0.7), M.flesh, 0.05, 0.15, 0.06);
  part(P.torso, box(0.5, 0.5, 0.1), kind === 'brute' ? M.dark : M.core, 0, 0.65, -0.46, kind === 'brute');
  for (let i = 0; i < 5; i++) part(P.torso, box(0.06, 0.4 + (i % 2) * 0.2, 0.06), M.vein, -0.5 + i * 0.25, 0.7, 0.44, true);
  if (kind !== 'brute') for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { const sp = part(P.torso, cylg(0.0, 0.1, 0.5, 5), M.dark, s * 0.75, 1.2 + i * 0.12, 0.0, true); sp.rotation.z = -s * (0.8 + i * 0.2); }
  P.head = pivot(P.torso, 0, 1.25, -0.1); part(P.head, sph(0.3, 8), M.pale, 0, 0, 0); part(P.head, box(0.4, 0.14, 0.3), M.dark, 0, -0.17, -0.05); part(P.head, box(0.08, 0.05, 0.03), kind === 'brute' ? M.eyeO : M.eyeR, -0.1, 0.06, -0.26); part(P.head, box(0.08, 0.05, 0.03), kind === 'brute' ? M.eyeO : M.eyeR, 0.1, 0.06, -0.26);
  for (const s of [-1, 1]) {
    const big = s > 0, sc = big ? 1.25 : 1;
    const arm = pivot(P.torso, s * 0.85, 1.0, 0); part(arm, box(0.4 * sc, 0.85, 0.4 * sc), skin, 0, -0.4, 0); const fore = pivot(arm, 0, -0.8, 0); part(fore, box(0.42 * sc, 0.8, 0.42 * sc), M.flesh, 0, -0.4, 0); part(fore, box(0.6 * sc, 0.5 * sc, 0.6 * sc), M.pale, 0, -0.95, 0);
    for (const f of [-0.2, 0, 0.2]) part(fore, box(0.08, 0.3, 0.08), M.dark, f * sc, -1.3, -0.1, true);
    P[s < 0 ? 'armL' : 'armR'] = arm; P[s < 0 ? 'foreL' : 'foreR'] = fore;
    const leg = pivot(P.hips, s * 0.3, -0.2, 0); part(leg, box(0.45, 0.6, 0.45), skin, 0, -0.3, 0); const shin = pivot(leg, 0, -0.6, 0); part(shin, box(0.4, 0.55, 0.42), M.flesh, 0, -0.27, 0); part(shin, box(0.45, 0.12, 0.6), M.dark, 0, -0.58, -0.08);
    P[s < 0 ? 'legL' : 'legR'] = leg; P[s < 0 ? 'shinL' : 'shinR'] = shin;
  }
  if (kind === 'lazarus') { // tendrils
    P.tend = [];
    for (let i = 0; i < 4; i++) { const t0 = pivot(P.torso, (i - 1.5) * 0.4, 1.0, 0.45); let cur = t0; const segs = []; for (let k = 0; k < 4; k++) { part(cur, cylg(0.09 - k * 0.015, 0.07 - k * 0.015, 0.55, 5), M.flesh, 0, 0.27, 0); const nx = pivot(cur, 0, 0.55, 0); segs.push(nx); cur = nx; } P.tend.push({ root: t0, segs }); }
    P.coreMesh = part(P.torso, sph(0.34, 8), M.core, 0, 0.7, -0.5);
  }
  return { root, P };
}

let _uid = 1;
export class Enemy {
  constructor(type) { this.type = type; this.def = ENEMY_DEFS[type]; this.pos = new THREE.Vector3(); this.meshes = []; this.uid = _uid++; }
}

export class EnemyManager {
  constructor(scene, mats_, audio, fx) {
    this.scene = scene; this.audio = audio; this.fx = fx; this.M = mats(mats_);
    this.list = []; this.pool = { crawler: [], soldier: [], brute: [], warden: [], lazarus: [] };
    this.corpses = []; this.maxCorpses = 14; this.listeners = {};
    this.tmp = new THREE.Vector3(); this.projectiles = new Projectiles(scene, fx, audio);
    this.shockwaves = []; this.reserved = new Map();
  }

  rig(type) {
    const M = this.M, pool = this.pool[type];
    if (pool.length) return pool.pop();
    const b = type === 'crawler' ? buildCrawler(M) : type === 'soldier' ? buildSoldier(M) : buildBrute(M, type);
    const meshes = []; b.root.traverse((o) => { if (o.isMesh) { meshes.push(o); o.userData.mat = o.material; const m = o.material; if (m && m.emissive && !m.userData.lit) { m.userData.lit = 1; if (m.emissive.getHex() === 0) m.emissive.copy(m.color).multiplyScalar(0.14); } } });
    const sc = ENEMY_DEFS[type].scale || 1; b.root.scale.setScalar(sc);
    b.meshes = meshes; b.details = meshes.filter((m) => m.userData.detail); return b;
  }

  spawn(type, x, z, opts = {}) {
    const def = ENEMY_DEFS[type], e = new Enemy(type), rig = this.rig(type), d = opts.diff || { hp: 1, dmg: 1, speed: 1 };
    e.rig = rig; e.root = rig.root; e.P = rig.P; e.meshes = rig.meshes; e.id = opts.id || null; e.dormant = opts.dormant || null;
    e.pos.set(x, 0, z); e.yaw = opts.yaw ?? rr(0, TAU); e.hp = e.maxHp = def.hp * d.hp; e.dmgMul = d.dmg; e.spd = d.speed;
    e.state = e.dormant ? 'dormant' : 'idle'; e.t = rr(0, 2); e.alert = 0; e.dead = false; e.deadT = 0; e.anim = rr(0, 6); e.flash = 0; e.speedNow = 0;
    e.vel = new THREE.Vector3(); e.path = null; e.pathI = 0; e.repath = 0; e.goal = { x, z }; e.last = { x, z, t: -99, seen: false };
    e.home = { x, z }; e.patrol = opts.patrol !== false; e.atkCD = rr(0.2, 1); e.windup = 0; e.mag = def.shoot ? def.shoot.mag : 0; e.burst = 0; e.shotT = 0;
    e.cover = null; e.coverT = 0; e.stuckT = 0; e.stuckX = x; e.stuckZ = z; e.stagger = 0; e.dmgAcc = 0; e.attack = null; e.phase = 1; e.sumDone = 0; e.leapCD = rr(1, 3); e.spawnT = opts.rise ? 0.9 : 0; e.crouch = 0; e.squad = opts.squad || null; e.tint = 1;
    e.cd = { slam: rr(1, 3), charge: rr(3, 6), spit: 2, summon: 0, melee: 0 }; e.hearT = 0; e.screamed = false; e.lodDetail = true; e.deathStyle = Math.random() < 0.5 ? 1 : -1; e.chargeDir = { x: 0, z: 1 };
    e.root.position.set(x, 0, z); e.root.rotation.set(0, e.yaw, 0); e.root.visible = !e.dormant; this.scene.add(e.root);
    for (const m of e.meshes) m.material = m.userData.mat;
    this.resetPose(e);
    this.list.push(e); this.emit('spawn', e); return e;
  }
  on(ev, fn) { (this.listeners[ev] ||= []).push(fn); }
  emit(ev, a, b) { const l = this.listeners[ev]; if (l) for (const f of l) f(a, b); }

  resetPose(e) { e.root.rotation.x = 0; e.root.rotation.z = 0; e.root.position.y = 0; for (const k in e.P) { const p = e.P[k]; if (p && p.rotation && k !== 'torso' && k !== 'shinL' && k !== 'shinR' && k !== 'hips' && k !== 'gun') p.rotation.set(0, 0, 0); } if (e.type === 'crawler') { e.P.torso.rotation.x = 0.7; e.P.shinL.rotation.x = e.P.shinR.rotation.x = 0.6; } if (e.type === 'brute' || e.type === 'warden' || e.type === 'lazarus') e.P.torso.rotation.x = 0.25; if (e.type === 'soldier') { e.P.torso.rotation.x = 0; e.P.hips.position.y = 0.95; } }

  release(e) {
    this.scene.remove(e.root); const i = this.list.indexOf(e); if (i >= 0) this.list.splice(i, 1);
    const c = this.corpses.indexOf(e); if (c >= 0) this.corpses.splice(c, 1);
    this.pool[e.type].push(e.rig);
  }
  clear() { for (const e of [...this.list]) this.release(e); this.reserved.clear(); this.list.length = 0; this.corpses.length = 0; this.projectiles.clear(); }

  alive() { return this.list.filter((e) => !e.dead && e.state !== 'dormant'); }

  wake(group, ctx) {
    for (const e of this.list) if (e.dormant === group && e.state === 'dormant') { e.state = 'chase'; e.dormant = null; e.root.visible = true; e.alert = 1; e.last.x = ctx.player.pos.x; e.last.z = ctx.player.pos.z; e.last.t = ctx.time; e.last.seen = true; e.spawnT = 0.01; }
  }

  noise(x, z, radius, ctx) {
    for (const e of this.list) {
      if (e.dead || e.state === 'dormant') continue;
      const dx = e.pos.x - x, dz = e.pos.z - z, d2 = dx * dx + dz * dz, r = radius * e.def.hearing;
      if (d2 > r * r) continue;
      if (e.state === 'idle' || e.state === 'patrol' || e.state === 'investigate' || e.state === 'search') { e.state = 'investigate'; e.goal.x = x; e.goal.z = z; e.t = 0; e.path = null; e.hearT = 6; }
    }
  }
  alertNear(e, ctx, radius = 22) {
    for (const o of this.list) {
      if (o === e || o.dead || o.state === 'dormant') continue;
      const dx = o.pos.x - e.pos.x, dz = o.pos.z - e.pos.z; if (dx * dx + dz * dz > radius * radius) continue;
      if (o.state === 'idle' || o.state === 'patrol' || o.state === 'investigate' || o.state === 'search') { o.state = o.def.ai === 'ranged' ? 'investigate' : 'chase'; o.goal.x = ctx.player.pos.x; o.goal.z = ctx.player.pos.z; o.last.x = ctx.player.pos.x; o.last.z = ctx.player.pos.z; o.last.t = ctx.time; o.alert = 0.7; o.path = null; }
    }
  }

  setFlash(e, on) { for (const m of e.meshes) m.material = on ? this.M.flash : m.userData.mat; }

  /** Apply damage. info: {head:bool, x,y,z, dx,dy,dz}. Returns {killed, head}. */
  damage(e, amount, info, ctx) {
    if (e.dead) return null;
    const def = e.def; let a = amount * (info && info.head ? def.head : def.body);
    if (def.armor && !(info && info.head)) a *= 1 - def.armor;
    if (e.stagger > 0 && def.stagger) a *= 1.35;
    e.hp -= a; e.flash = 0.07; e.dmgAcc += a;
    if (e.state === 'idle' || e.state === 'patrol' || e.state === 'investigate' || e.state === 'search' || e.state === 'dormant') { e.state = 'chase'; e.alert = 1; e.last.x = ctx.player.pos.x; e.last.z = ctx.player.pos.z; e.last.t = ctx.time; e.path = null; if (def.ai === 'ranged') this.alertNear(e, ctx, 26); }
    if (info) { this.fx.blood(info.x, info.y, info.z, info.dx || 0, info.dy || 0, info.dz || 0, info.head ? 10 : 6); this.audio.impact({ x: info.x, y: info.y, z: info.z }, 'flesh'); }
    if (def.stagger && e.dmgAcc > def.stagger && e.state !== 'charge' && !def.boss) { e.stagger = 0.5; e.dmgAcc = 0; e.attack = null; e.windup = 0; }
    else if (!def.stagger && Math.random() < 0.35) { e.stagger = 0.18; }
    if (e.hp <= 0) { this.kill(e, info, ctx); return { killed: true, head: !!(info && info.head) }; }
    if (Math.random() < 0.25 && e.pain === undefined) { e.pain = 0.6; this.audio.growl(def.ai === 'ranged' ? 'soldier' : 'pain', e.pos); }
    return { killed: false, head: !!(info && info.head) };
  }

  kill(e, info, ctx) {
    e.dead = true; e.state = 'dead'; e.deadT = 0; e.attack = null; e.setHit = false;
    this.audio.growl(e.def.ai === 'ranged' ? 'soldierDie' : e.type === 'crawler' ? 'death' : 'boss', e.pos);
    this.fx.blood(e.pos.x, 0.8 * (e.def.scale || 1), e.pos.z, info ? info.dx : 0, 0.5, info ? info.dz : 0, 18, 1.4);
    this.fx.decal('blood', e.pos.x, 0.01, e.pos.z, 0, 1, 0, 1.6 * (e.def.scale || 1), true);
    this.corpses.push(e); if (this.corpses.length > this.maxCorpses) this.release(this.corpses[0]);
    this.emit('death', e, info);
  }

  /** Radial explosion damage to enemies. */
  explode(x, y, z, radius, dmg, ctx) {
    for (const e of [...this.list]) {
      if (e.dead || e.state === 'dormant') continue;
      const dx = e.pos.x - x, dz = e.pos.z - z, d = Math.hypot(dx, dz) - e.def.r;
      if (d > radius) continue;
      const f = 1 - clamp(d / radius, 0, 1);
      this.damage(e, dmg * (0.25 + 0.75 * f), { head: false, x: e.pos.x, y: 1, z: e.pos.z, dx: dx / (d + 1), dy: 0.5, dz: dz / (d + 1) }, ctx);
    }
  }

  /** Ray vs enemies. Returns nearest {enemy, t, head} or null (not closer than maxT). */
  trace(ox, oy, oz, dx, dy, dz, maxT) {
    let best = null, bt = maxT;
    for (const e of this.list) {
      if (e.dead || e.state === 'dormant' || !e.root.visible) continue;
      const def = e.def, sc = def.scale || 1;
      // head sphere
      const hx = e.pos.x, hy = def.headY, hz = e.pos.z;
      let t = raySphere(ox, oy, oz, dx, dy, dz, hx, hy, hz, def.headR * sc * 1.05);
      if (t >= 0 && t < bt) { bt = t; best = { e, t, head: true }; continue; }
      // body: vertical cylinder
      t = rayCyl(ox, oy, oz, dx, dy, dz, e.pos.x, e.pos.z, def.r * 0.95, 0, (def.headY - def.headR * 0.6) * (e.crouch > 0.5 ? 1 : 1));
      if (t >= 0 && t < bt) { bt = t; best = { e, t, head: false }; }
    }
    return best;
  }

  update(dt, ctx) {
    const p = ctx.player.pos;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const e = this.list[i];
      if (e.dormant) continue;
      const dx = e.pos.x - p.x, dz = e.pos.z - p.z, d2 = dx * dx + dz * dz;
      e.distP = Math.sqrt(d2);
      if (e.dead) { this.animateDead(e, dt); continue; }
      // LOD / budget: far & unalerted enemies update rarely
      const far = e.distP > 55 && e.state !== 'chase' && e.state !== 'attack';
      e.root.visible = e.distP < ctx.viewDist + 12;
      if (far) { e.skip = (e.skip || 0) + dt; if (e.skip < 0.4) continue; const dtf = e.skip; e.skip = 0; this.step(e, dtf, ctx); continue; }
      const mid = e.distP > 28 && e.state !== 'chase' && e.state !== 'attack' && e.state !== 'cover';
      if (mid) { e.skip = (e.skip || 0) + dt; if (e.skip < 0.1) { continue; } const dtm = e.skip; e.skip = 0; this.step(e, dtm, ctx); continue; }
      this.step(e, dt, ctx);
      const detail = e.distP < 22; if (detail !== e.lodDetail) { e.lodDetail = detail; for (const m of e.rig.details) m.visible = detail; }
    }
    this.projectiles.update(dt, ctx);
  }

  step(e, dt, ctx) {
    if (e.spawnT > 0) { e.spawnT -= dt; e.root.position.y = -1.4 * clamp(e.spawnT / 0.9, 0, 1) * (e.def.scale || 1); if (e.spawnT > 0) return; e.root.position.y = 0; }
    if (e.flash > 0) { e.flash -= dt; this.setFlash(e, e.flash > 0); }
    if (e.pain !== undefined) { e.pain -= dt; if (e.pain <= 0) e.pain = undefined; }
    if (e.stagger > 0) { e.stagger -= dt; this.animate(e, dt, 0, 'stagger'); return; }
    think(e, dt, ctx, this);
    e.root.position.set(e.pos.x, e.root.position.y, e.pos.z);
    e.root.rotation.y = e.yaw;
  }

  animateDead(e, dt) {
    e.deadT += dt; const k = clamp(e.deadT / 0.6, 0, 1), ease = 1 - (1 - k) * (1 - k), P = e.P, s = e.def.scale || 1;
    if (e.deadT > 0.6 && e.setHit) return;
    if (k >= 1) e.setHit = true;
    if (e.flash > 0) { e.flash -= dt; this.setFlash(e, e.flash > 0); }
    const e0 = e.type === 'crawler' ? 0.45 : e.type === 'soldier' ? 0.2 : 0.55;
    e.root.rotation.set(-ease * 1.5 * e.deathStyle * (e.type === 'crawler' ? 0.9 : 1), e.yaw, (e.type === 'crawler' ? ease * 0.6 * e.deathStyle : 0) , 'YXZ');
    e.root.rotation.order = 'YXZ'; e.root.rotation.y = e.yaw;
    e.root.position.y = -ease * (e.type === 'soldier' ? 0.62 : e.type === 'crawler' ? 0.45 : 1.15 * s) * 0.5;
    if (P.armL) { P.armL.rotation.x = -ease * 1.3; P.armR.rotation.x = -ease * 0.8; P.armL.rotation.z = ease * 0.5; P.armR.rotation.z = -ease * 0.5; }
    if (P.legL) { P.legL.rotation.x = ease * 0.3; P.legR.rotation.x = -ease * 0.2; }
    if (P.head) P.head.rotation.x = ease * 0.4;
    if (e.deadT > 0.3 && !e.pool) { e.pool = true; this.fx.decal('blood', e.pos.x, 0.012, e.pos.z, 0, 1, 0, 2.2 * (e.def.scale || 1)); }
  }

  /** Generic procedural animation. speed in m/s. */
  animate(e, dt, speed, mode) {
    const P = e.P, type = e.type, sc = e.def.scale || 1;
    e.anim += dt * (2 + speed * (type === 'crawler' ? 2.4 : type === 'soldier' ? 1.7 : 1.1));
    const ph = e.anim, sw = Math.min(1, speed / (type === 'crawler' ? 5 : 3)), s1 = Math.sin(ph), s2 = Math.sin(ph + Math.PI);
    if (type === 'crawler') {
      P.legL.rotation.x = s1 * 0.9 * sw; P.legR.rotation.x = s2 * 0.9 * sw; P.shinL.rotation.x = 0.6 + Math.max(0, -s1) * 0.9 * sw; P.shinR.rotation.x = 0.6 + Math.max(0, -s2) * 0.9 * sw;
      P.armL.rotation.x = s2 * 1.1 * sw - 0.1; P.armR.rotation.x = s1 * 1.1 * sw - 0.1; P.foreL.rotation.x = -0.3; P.foreR.rotation.x = -0.3;
      P.torso.rotation.x = 0.7 + sw * 0.25 + Math.sin(ph * 2) * 0.05 * sw; P.hips.position.y = 0.62 + Math.abs(Math.sin(ph)) * 0.08 * sw;
      P.head.rotation.x = -0.5 + Math.sin(e.anim * 0.7) * 0.05; P.head.rotation.y = mode === 'idle' ? Math.sin(e.anim * 0.5) * 0.5 : 0; P.head.rotation.z = Math.sin(e.anim * 3) * 0.05 * sw;
      if (mode === 'attack') { const k = e.attackK || 0; P.armR.rotation.x = -2.2 * k + 0.2; P.armL.rotation.x = -1.8 * k; P.torso.rotation.x = 0.7 + 0.4 * k; }
      if (mode === 'leap') { P.armL.rotation.x = P.armR.rotation.x = -2.5; P.legL.rotation.x = P.legR.rotation.x = 1.0; P.torso.rotation.x = 1.1; }
      if (mode === 'scream') { P.head.rotation.x = -1.0; P.torso.rotation.x = 0.1; P.armL.rotation.x = P.armR.rotation.x = -0.8; P.armL.rotation.z = 0.8; P.armR.rotation.z = -0.8; }
      else { P.armL.rotation.z = P.armR.rotation.z = 0; }
      if (mode === 'stagger') { P.torso.rotation.x = 0.2; P.head.rotation.x = 0.4; }
    } else if (type === 'soldier') {
      const crouch = e.crouch;
      P.legL.rotation.x = s1 * 0.75 * sw - crouch * 1.1; P.legR.rotation.x = s2 * 0.75 * sw - crouch * 1.1; P.shinL.rotation.x = Math.max(0, -s1) * 0.9 * sw + crouch * 1.8; P.shinR.rotation.x = Math.max(0, -s2) * 0.9 * sw + crouch * 1.8;
      P.hips.position.y = 0.95 - crouch * 0.42 + Math.abs(Math.sin(ph)) * 0.04 * sw;
      const aim = (mode === 'aim' || mode === 'shoot') ? 1 : 0;
      P.armR.rotation.x = aim ? -1.35 : s1 * 0.4 * sw - 0.5; P.armL.rotation.x = aim ? -1.45 : s2 * 0.4 * sw - 0.5; P.foreR.rotation.x = aim ? -0.15 : -0.5; P.foreL.rotation.x = aim ? -0.25 : -0.5;
      P.armL.rotation.y = aim ? 0.35 : 0; P.armR.rotation.y = aim ? -0.12 : 0;
      P.torso.rotation.x = crouch * 0.35 + (aim ? -0.05 : 0.05 * sw); P.head.rotation.x = -crouch * 0.3; P.torso.rotation.y = aim ? 0.3 : 0;
      P.gun.rotation.x = aim ? 0 : 0.5; P.gun.position.set(aim ? 0.05 : 0.18, aim ? 0.55 : 0.35, -0.3);
      if (mode === 'shoot') { P.torso.rotation.x -= (e.shotKick || 0) * 0.12; }
      if (mode === 'reload') { P.armL.rotation.x = -0.9; P.foreL.rotation.x = -1.0; P.gun.rotation.x = 0.4; }
      if (mode === 'stagger') { P.torso.rotation.x = 0.35; }
    } else { // brute family
      const heavy = Math.sin(ph);
      P.legL.rotation.x = s1 * 0.55 * sw; P.legR.rotation.x = s2 * 0.55 * sw; P.shinL.rotation.x = Math.max(0, -s1) * 0.6 * sw; P.shinR.rotation.x = Math.max(0, -s2) * 0.6 * sw;
      P.hips.position.y = 1.15 + Math.abs(heavy) * 0.1 * sw; P.torso.rotation.z = heavy * 0.08 * sw; P.torso.rotation.x = 0.25 + sw * 0.1;
      P.armL.rotation.x = s2 * 0.35 * sw - 0.1; P.armR.rotation.x = s1 * 0.25 * sw - 0.1; P.armL.rotation.z = P.armR.rotation.z = 0; P.foreL.rotation.x = P.foreR.rotation.x = -0.2; P.torso.rotation.y = 0;
      P.head.rotation.x = 0.1 + Math.sin(e.anim * 0.6) * 0.04;
      if (mode === 'swing') { const k = e.attackK || 0; P.armR.rotation.x = -2.6 * (1 - Math.abs(k - 0.35) * 1.4) + 0.2; P.torso.rotation.y = (k - 0.4) * 1.2; P.armR.rotation.z = -0.3; }
      if (mode === 'slam') { const k = e.attackK || 0; const up = k < 0.6 ? k / 0.6 : 1 - (k - 0.6) / 0.15; P.armL.rotation.x = P.armR.rotation.x = k < 0.62 ? -3.0 * (k / 0.62) : -3.0 + 3.6 * Math.min(1, (k - 0.62) / 0.12); P.torso.rotation.x = 0.25 - (k < 0.62 ? 0.5 * k / 0.62 : -0.5); P.foreL.rotation.x = P.foreR.rotation.x = -0.5; }
      if (mode === 'charge') { P.torso.rotation.x = 0.85; P.armL.rotation.x = P.armR.rotation.x = -0.4; P.head.rotation.x = -0.5; }
      if (mode === 'roar') { P.torso.rotation.x = -0.3; P.head.rotation.x = -0.8; P.armL.rotation.x = P.armR.rotation.x = -0.9; P.armL.rotation.z = 0.9; P.armR.rotation.z = -0.9; }
      if (mode === 'stagger') { P.torso.rotation.x = -0.15; P.head.rotation.x = 0.5; }
      if (mode === 'spit') { P.torso.rotation.x = -0.35; P.head.rotation.x = -0.6; P.armL.rotation.x = P.armR.rotation.x = -0.5; }
      if (P.tend) P.tend.forEach((t, i) => t.segs.forEach((s, k) => { s.rotation.x = Math.sin(e.anim * 1.3 + i + k * 0.7) * 0.4 + 0.2; s.rotation.z = Math.cos(e.anim * 1.1 + i * 1.3 + k) * 0.4; }));
      if (P.coreMesh) { const pulse = 1 + Math.sin(e.anim * 2.5) * 0.12; P.coreMesh.scale.setScalar(pulse); }
    }
  }
}

function raySphere(ox, oy, oz, dx, dy, dz, cx, cy, cz, r) {
  const lx = cx - ox, ly = cy - oy, lz = cz - oz, tca = lx * dx + ly * dy + lz * dz; if (tca < 0) return -1;
  const d2 = lx * lx + ly * ly + lz * lz - tca * tca, r2 = r * r; if (d2 > r2) return -1;
  return tca - Math.sqrt(r2 - d2);
}
function rayCyl(ox, oy, oz, dx, dy, dz, cx, cz, r, y0, y1) {
  const px = ox - cx, pz = oz - cz, a = dx * dx + dz * dz; if (a < 1e-9) return -1;
  const b = 2 * (px * dx + pz * dz), c = px * px + pz * pz - r * r, disc = b * b - 4 * a * c; if (disc < 0) return -1;
  const sq = Math.sqrt(disc); let t = (-b - sq) / (2 * a); if (t < 0) t = (-b + sq) / (2 * a); if (t < 0) return -1;
  const y = oy + dy * t; if (y < y0 || y > y1) return -1; return t;
}
export { raySphere, rayCyl };

// ---------- projectiles (acid spit) ----------
class Projectiles {
  constructor(scene, fx, audio) {
    this.fx = fx; this.audio = audio; this.list = [];
    const g = new THREE.SphereGeometry(0.2, 8, 6), m = new THREE.MeshBasicMaterial({ color: 0x70ff30 });
    this.pool = []; for (let i = 0; i < 14; i++) { const mesh = new THREE.Mesh(g, m); mesh.visible = false; scene.add(mesh); this.pool.push({ mesh, on: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, dmg: 0 }); }
  }
  fire(x, y, z, tx, ty, tz, speed, dmg) {
    const p = this.pool.find((q) => !q.on); if (!p) return;
    const dx = tx - x, dy = ty - y, dz = tz - z, d = Math.hypot(dx, dy, dz) || 1, t = d / speed;
    p.on = true; p.x = x; p.y = y; p.z = z; p.vx = dx / t; p.vz = dz / t; p.vy = dy / t + 0.5 * 9.8 * 0.45 * t; p.life = 6; p.dmg = dmg; p.mesh.visible = true; p.mesh.position.set(x, y, z);
    this.audio.spit({ x, y, z });
  }
  clear() { for (const p of this.pool) { p.on = false; p.mesh.visible = false; } }
  update(dt, ctx) {
    for (const p of this.pool) {
      if (!p.on) continue;
      p.life -= dt; const ox = p.x, oy = p.y, oz = p.z;
      p.vy -= 9.8 * 0.45 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      p.mesh.position.set(p.x, p.y, p.z); p.mesh.scale.setScalar(1 + Math.sin(p.life * 20) * 0.1);
      this.fx.add.spawn(p.x, p.y, p.z, rr(-0.3, 0.3), rr(-0.3, 0.3), rr(-0.3, 0.3), 0.3, 0.05, 0.3, 0.3, 1, 0.1, 0.8, 0, 1);
      let hit = false, pp = ctx.player.pos;
      const dx = p.x - pp.x, dy = p.y - (pp.y + 0.9), dz = p.z - pp.z;
      if (dx * dx + dz * dz < 0.55 * 0.55 && Math.abs(dy) < 1.0) { ctx.damagePlayer(p.dmg * ctx.diff.dmg, ox, oz, 'acid'); hit = true; }
      if (!hit) { const l = Math.hypot(p.x - ox, p.y - oy, p.z - oz) + 1e-6; const r = ctx.world.raycast(ox, oy, oz, (p.x - ox) / l, (p.y - oy) / l, (p.z - oz) / l, l); if (r.kind) hit = true; }
      if (p.y < 0.05) hit = true;
      if (hit || p.life <= 0) { p.on = false; p.mesh.visible = false; this.fx.acid(p.x, Math.max(0.1, p.y), p.z, 12); this.audio.splat({ x: p.x, y: p.y, z: p.z }); if (hit) { const d2 = (p.x - pp.x) ** 2 + (p.z - pp.z) ** 2; if (d2 < 2.2 * 2.2 && d2 > 0.3) ctx.damagePlayer(p.dmg * 0.4 * ctx.diff.dmg, p.x, p.z, 'acid'); this.fx.decal('scorch', p.x, 0.02, p.z, 0, 1, 0, 1.2); } }
    }
  }
}
