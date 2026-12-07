// Level builder: ASCII map -> chunked merged geometry with baked vertex lighting, props, doors, decals, nav.
import * as THREE from 'three';
import { World, Door } from './physics.js';
import { Nav } from './nav.js';
import { mulberry32, hash2, nextFrame } from './utils.js';
import { signTexture, graffitiTexture } from './textures.js';
import { PointCloud } from './effects.js';
import { buildWeaponModel } from './weaponModels.js';

export const THEMES = {
  settlement: { wall: 'brick', low: 'concrete', floor: 'floorConcrete', ceil: 'ceil', H: 4.0, amb: [0.07, 0.055, 0.045], step: 'concrete', pipes: 0.12, debris: 0.15, graf: 0.05, fog: [0.07, 0.055, 0.045] },
  station: { wall: 'tile', low: 'tile', floor: 'floorTile', ceil: 'concrete', H: 7, amb: [0.045, 0.055, 0.07], step: 'tile', pipes: 0.1, debris: 0.3, graf: 0.08, pil: 0.0, fog: [0.04, 0.05, 0.065] },
  tunnel: { wall: 'tunnel', low: null, floor: 'ballast', ceil: 'tunnel', H: 5, amb: [0.035, 0.04, 0.05], step: 'gravel', pipes: 0.35, debris: 0.4, graf: 0.04, pilasters: 0.6, fog: [0.035, 0.04, 0.05] },
  maint: { wall: 'rustMetal', low: 'darkMetal', floor: 'grate', ceil: 'ceil', H: 3.0, amb: [0.045, 0.05, 0.04], step: 'metal', pipes: 0.6, debris: 0.2, graf: 0.03, pilasters: 0.5, fog: [0.04, 0.05, 0.04] },
  sewer: { wall: 'brick', low: 'tunnel', floor: 'floorConcrete', ceil: 'tunnel', H: 3.4, amb: [0.035, 0.05, 0.04], step: 'water', pipes: 0.5, debris: 0.3, graf: 0.04, fog: [0.035, 0.055, 0.04] },
  bunker: { wall: 'bunker', low: 'concrete', floor: 'floorConcrete', ceil: 'ceil', H: 3.4, amb: [0.05, 0.055, 0.045], step: 'concrete', pipes: 0.3, debris: 0.15, graf: 0.02, pilasters: 0.4, fog: [0.045, 0.05, 0.04] },
  industrial: { wall: 'rustMetal', low: 'concrete', floor: 'rustMetal', ceil: 'darkMetal', H: 6, amb: [0.055, 0.045, 0.04], step: 'metal', pipes: 0.7, debris: 0.3, graf: 0.04, pilasters: 0.5, fog: [0.06, 0.045, 0.035] },
  lab: { wall: 'labTile', low: 'darkMetal', floor: 'labFloor', ceil: 'ceilPanel', H: 3.4, amb: [0.05, 0.065, 0.075], step: 'tile', pipes: 0.1, debris: 0.06, graf: 0.0, fog: [0.04, 0.06, 0.075] },
  reactor: { wall: 'concrete', low: 'hazard', floor: 'darkMetal', ceil: 'darkMetal', H: 10, amb: [0.06, 0.05, 0.055], step: 'metal', pipes: 0.4, debris: 0.2, graf: 0.0, fog: [0.07, 0.04, 0.04] },
};

export const BASE_LEGEND = {
  P: { k: 'start' }, C: { k: 'checkpoint' }, E: { k: 'exit' },
  D: { k: 'door' }, R: { k: 'door', key: 'red' }, U: { k: 'door', key: 'blue' }, G: { k: 'door', style: 'gate' }, X: { k: 'door', style: 'secret' },
  c: { k: 'enemy', t: 'crawler' }, s: { k: 'enemy', t: 'soldier' }, m: { k: 'enemy', t: 'brute' }, W: { k: 'enemy', t: 'warden' }, Z: { k: 'enemy', t: 'lazarus' },
  h: { k: 'pickup', t: 'medkit' }, a: { k: 'pickup', t: 'ammo' }, A: { k: 'pickup', t: 'armor' }, f: { k: 'pickup', t: 'filter' }, b: { k: 'pickup', t: 'battery' },
  k: { k: 'pickup', t: 'key', key: 'red' }, j: { k: 'pickup', t: 'key', key: 'blue' }, w: { k: 'pickup', t: 'weapon' }, d: { k: 'pickup', t: 'doc' },
  o: { k: 'barrel' }, x: { k: 'crate' }, v: { k: 'car' }, V: { k: 'wagon' }, p: { k: 'pillar' }, t: { k: 'desk' }, T: { k: 'terminal' }, z: { k: 'sandbag' }, H: { k: 'shelf' }, K: { k: 'corpse' },
  l: { k: 'light', c: 'white' }, L: { k: 'light', c: 'red' }, i: { k: 'light', c: 'warm' }, n: { k: 'light', c: 'cold' }, F: { k: 'fire' }, '*': { k: 'steam' }, '^': { k: 'sparks' },
  '~': { k: 'hazard', h: 1 }, '%': { k: 'hazard', h: 2 }, ',': { k: 'blood' }, Q: { k: 'interact' },
};

const DIRS = [{ dx: 0, dz: -1, n: 'N' }, { dx: 1, dz: 0, n: 'E' }, { dx: 0, dz: 1, n: 'S' }, { dx: -1, dz: 0, n: 'W' }];
const LIGHTCOL = { white: [0.8, 0.92, 1.0], red: [1.0, 0.1, 0.06], warm: [1.0, 0.68, 0.32], cold: [0.3, 0.65, 1.0], green: [0.25, 1.0, 0.3], orange: [1.0, 0.5, 0.15] };
const CHUNK = 6;

class Geo {
  constructor() { this.p = []; this.n = []; this.u = []; this.c = []; this.b = []; this.i = []; this.cnt = 0; this.useBake = true; }
  vert(x, y, z, nx, ny, nz, u, v, cr, cg, cb, br, bg, bb) { this.p.push(x, y, z); this.n.push(nx, ny, nz); this.u.push(u, v); this.c.push(cr, cg, cb); this.b.push(br, bg, bb); return this.cnt++; }
  tri(a, b, c) { this.i.push(a, b, c); }
  quad(a, b, c, d) { this.i.push(a, b, c, a, c, d); }
  toGeometry(withBake = true) {
    const g = new THREE.BufferGeometry(), N = this.cnt;
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.p), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(this.n), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(this.u), 2));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.c), 3));
    if (withBake) g.setAttribute('bake', new THREE.BufferAttribute(new Float32Array(this.b), 3));
    g.setIndex(new THREE.BufferAttribute(N > 65535 ? new Uint32Array(this.i) : new Uint16Array(this.i), 1));
    g.computeBoundingSphere(); g.computeBoundingBox(); return g;
  }
}

export class Level {
  constructor(def, ctx) {
    this.def = def; this.ctx = ctx; this.mats = ctx.mats; this.q = ctx.quality; this.done = ctx.done || new Set();
    this.id = def.id; this.cs = def.cell || 2.5;
    this.rng = mulberry32(def.seed || 1);
    this.group = new THREE.Group(); this.group.name = 'level-' + def.id;
    this.legend = { ...BASE_LEGEND, ...(def.legend || {}) };
    this.lights = []; this.spawns = []; this.pickups = []; this.triggers = []; this.interacts = []; this.emitters = [];
    this.barrels = []; this.doors = []; this.checkpoints = []; this.exits = []; this.dynMeshes = []; this.chunkMeshes = [];
    this.start = { x: 0, z: 0, yaw: 0 }; this.secretsTotal = 0; this.flicker = [];
    this.signMats = new Map(); this.disposables = []; this.doorMap = new Map();
  }

  // ---------- helpers ----------
  idx(cx, cz) { return cz * this.w + cx; }
  charAt(cx, cz) { return cx < 0 || cz < 0 || cx >= this.w || cz >= this.h ? '#' : this.grid[cz][cx]; }
  center(cx) { return (cx + 0.5) * this.cs; }
  zoneAtCell(cx, cz) { return this.themes[this.zoneIdx[this.idx(cx, cz)]] || THEMES.maint; }
  zoneAt(x, z) { const cx = Math.floor(x / this.cs), cz = Math.floor(z / this.cs); return this.world.isSolid(cx, cz) ? this.themes[0] : this.zoneAtCell(cx, cz); }
  hazardAt(x, z) { const cx = Math.floor(x / this.cs), cz = Math.floor(z / this.cs); return cx < 0 || cz < 0 || cx >= this.w || cz >= this.h ? 0 : this.hazard[this.idx(cx, cz)]; }
  geo(mat, x, z, bake = true) {
    const k = mat + '|' + Math.floor(x / (this.cs * CHUNK)) + ',' + Math.floor(z / (this.cs * CHUNK));
    let g = this.geos.get(k); if (!g) { g = new Geo(); g.mat = mat; g.bake = bake; g.cx = (Math.floor(x / (this.cs * CHUNK)) + 0.5) * this.cs * CHUNK; g.cz = (Math.floor(z / (this.cs * CHUNK)) + 0.5) * this.cs * CHUNK; this.geos.set(k, g); }
    return g;
  }

  /** baked light at point p with normal n; sample position (sx,sz) must be inside open space. */
  bakeAt(x, y, z, nx, ny, nz, sx, sz, amb, out) {
    out[0] = amb[0]; out[1] = amb[1]; out[2] = amb[2];
    const cx = Math.floor(sx / this.cs), cz = Math.floor(sz / this.cs);
    const list = this.cellLights[cz * this.w + cx]; if (!list) return out;
    for (let i = 0; i < list.length; i++) {
      const L = list[i], dx = L.x - x, dy = L.y - y, dz = L.z - z, d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > L.range * L.range) continue;
      const d = Math.sqrt(d2) + 1e-4, ndl = (nx * dx + ny * dy + nz * dz) / d, w = Math.max(0, ndl * 0.8 + 0.2);
      if (w <= 0.001) continue;
      if (!this.world.los2d(L.x, L.z, sx, sz)) continue;
      const a = 1 - d / L.range, k = L.str * a * a * w * (L.bake === false ? 0 : 1);
      out[0] += L.col[0] * k; out[1] += L.col[1] * k; out[2] += L.col[2] * k;
    }
    return out;
  }
  aoPoint(px, pz) {
    const cs = this.cs, cx = Math.floor(px / cs), cz = Math.floor(pz / cs); let m = 1e9;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      if (!this.world.isSolid(cx + dx, cz + dz)) continue;
      const x0 = (cx + dx) * cs, z0 = (cz + dz) * cs, ex = Math.max(x0 - px, 0, px - x0 - cs), ez = Math.max(z0 - pz, 0, pz - z0 - cs);
      const d = Math.hypot(ex, ez); if (d < m) m = d;
    }
    return 1 - 0.52 * Math.exp(-m / (cs * 0.32));
  }

  // ---------- geometry primitives (world space) ----------
  box(mat, cx, cy, cz, sx, sy, sz, rot = 0, tint = [1, 1, 1], uvs = 0.4, aoMul = 1, bakeMode = true) {
    const g = this.geo(mat, cx, cz), tmp = this._tmp || (this._tmp = [0, 0, 0]);
    const amb = this.zoneAt(cx, cz).amb;
    const cs = Math.cos(rot), sn = Math.sin(rot), hx = sx / 2, hy = sy / 2, hz = sz / 2;
    const faces = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
    const px = Math.min(Math.max(cx, 0.1), this.w * this.cs - 0.1), pz = Math.min(Math.max(cz, 0.1), this.h * this.cs - 0.1);
    let sx2 = px, sz2 = pz; if (this.world.isSolid(Math.floor(sx2 / this.cs), Math.floor(sz2 / this.cs))) { sx2 = cx; sz2 = cz; }
    for (const [fx, fy, fz] of faces) {
      // face basis
      let ux, uy, uz, vx, vy, vz, w, h;
      if (fx) { ux = 0; uy = 0; uz = -fx; vx = 0; vy = 1; vz = 0; w = sz; h = sy; }
      else if (fy) { ux = 1; uy = 0; uz = 0; vx = 0; vy = 0; vz = fy; w = sx; h = sz; }
      else { ux = fz; uy = 0; uz = 0; vx = 0; vy = 1; vz = 0; w = sx; h = sy; }
      const ctrx = fx * hx, ctry = fy * hy, ctrz = fz * hz;
      const n = [fx, fy, fz];
      const nx = n[0] * cs + n[2] * sn, nz = -n[0] * sn + n[2] * cs;
      const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
      const ids = [];
      for (const [a, b] of corners) {
        const lx = ctrx + ux * a * w / 2 + vx * b * h / 2, ly = ctry + uy * a * w / 2 + vy * b * h / 2, lz = ctrz + uz * a * w / 2 + vz * b * h / 2;
        const wx = cx + lx * cs + lz * sn, wz = cz - lx * sn + lz * cs, wy = cy + ly;
        const lightY = fy > 0 ? 1 : fy < 0 ? 0.35 : 0.8;
        this.bakeAt(wx, wy, wz, nx, fy, nz, sx2, sz2, amb, tmp);
        const ao = aoMul * (fy > 0 ? 1 : fy < 0 ? 0.45 : 0.62 + 0.38 * (b + 1) / 2) * (0.9 + 0.1 * lightY);
        ids.push(g.vert(wx, wy, wz, nx, fy, nz, (a * w / 2 + w / 2) * uvs + wx * 0.0, (b * h / 2 + h / 2) * uvs, tint[0] * ao, tint[1] * ao, tint[2] * ao, tmp[0], tmp[1], tmp[2]));
      }
      // winding: ensure CCW from outside
      const e1x = g.p[ids[1] * 3] - g.p[ids[0] * 3], e1y = g.p[ids[1] * 3 + 1] - g.p[ids[0] * 3 + 1], e1z = g.p[ids[1] * 3 + 2] - g.p[ids[0] * 3 + 2];
      const e2x = g.p[ids[2] * 3] - g.p[ids[0] * 3], e2y = g.p[ids[2] * 3 + 1] - g.p[ids[0] * 3 + 1], e2z = g.p[ids[2] * 3 + 2] - g.p[ids[0] * 3 + 2];
      const dot = (e1y * e2z - e1z * e2y) * nx + (e1z * e2x - e1x * e2z) * fy + (e1x * e2y - e1y * e2x) * nz;
      if (dot > 0) g.quad(ids[0], ids[1], ids[2], ids[3]); else g.quad(ids[0], ids[3], ids[2], ids[1]);
    }
  }

  tube(mat, ax, ay, az, bx, by, bz, r, seg = 8, tint = [1, 1, 1], caps = false) {
    const g = this.geo(mat, (ax + bx) / 2, (az + bz) / 2), tmp = this._tmp || (this._tmp = [0, 0, 0]);
    let dx = bx - ax, dy = by - ay, dz = bz - az; const len = Math.hypot(dx, dy, dz) || 1; dx /= len; dy /= len; dz /= len;
    let px = 0, py = 1, pz = 0; if (Math.abs(dy) > 0.9) { px = 1; py = 0; }
    let ux = dy * pz - dz * py, uy = dz * px - dx * pz, uz = dx * py - dy * px; const ul = Math.hypot(ux, uy, uz); ux /= ul; uy /= ul; uz /= ul;
    const vx = dy * uz - dz * uy, vy = dz * ux - dx * uz, vz = dx * uy - dy * ux;
    const mx = (ax + bx) / 2, mz = (az + bz) / 2; let sx = mx, sz = mz; if (this.world.isSolid(Math.floor(sx / this.cs), Math.floor(sz / this.cs))) { sx = ax; sz = az; if (this.world.isSolid(Math.floor(sx / this.cs), Math.floor(sz / this.cs))) { sx = bx; sz = bz; } }
    const amb = this.zoneAt(sx, sz).amb;
    const rows = [];
    for (let e = 0; e < 2; e++) {
      const row = [];
      for (let i = 0; i <= seg; i++) {
        const a = i / seg * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
        const nx = ux * c + vx * s, ny = uy * c + vy * s, nz = uz * c + vz * s;
        const x = (e ? bx : ax) + nx * r, y = (e ? by : ay) + ny * r, z = (e ? bz : az) + nz * r;
        this.bakeAt(x, y, z, nx, ny, nz, sx, sz, amb, tmp);
        const ao = 0.7 + 0.3 * Math.max(0, ny);
        row.push(g.vert(x, y, z, nx, ny, nz, i / seg * Math.PI * 2 * r * 0.4, (e ? len : 0) * 0.4, tint[0] * ao, tint[1] * ao, tint[2] * ao, tmp[0], tmp[1], tmp[2]));
      }
      rows.push(row);
    }
    for (let i = 0; i < seg; i++) g.quad(rows[0][i], rows[1][i], rows[1][i + 1], rows[0][i + 1]);
    if (caps) for (const e of [0, 1]) {
      const cxp = e ? bx : ax, cyp = e ? by : ay, czp = e ? bz : az, sg = e ? 1 : -1;
      this.bakeAt(cxp, cyp, czp, dx * sg, dy * sg, dz * sg, sx, sz, amb, tmp);
      const c0 = g.vert(cxp, cyp, czp, dx * sg, dy * sg, dz * sg, 0.5, 0.5, tint[0], tint[1], tint[2], tmp[0], tmp[1], tmp[2]); const ring = [];
      for (let i = 0; i <= seg; i++) { const a = i / seg * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); ring.push(g.vert(cxp + (ux * c + vx * s) * r, cyp + (uy * c + vy * s) * r, czp + (uz * c + vz * s) * r, dx * sg, dy * sg, dz * sg, 0.5 + c * 0.5, 0.5 + s * 0.5, tint[0], tint[1], tint[2], tmp[0], tmp[1], tmp[2])); }
      for (let i = 0; i < seg; i++) { if (e) g.tri(c0, ring[i], ring[i + 1]); else g.tri(c0, ring[i + 1], ring[i]); }
    }
  }

  /** flat quad on a wall/floor for decals: center, normal, up vector, size. */
  decalQuad(texKey, cx, cy, cz, nx, ny, nz, w, h, rot = 0, tint = 1, mapOverride = null) {
    let b = this.decalBatches.get(texKey);
    if (!b) { b = { g: new Geo(), map: mapOverride }; this.decalBatches.set(texKey, b); }
    const g = b.g, tmp = this._tmp || (this._tmp = [0, 0, 0]);
    let rx, ry, rz, ux, uy, uz;
    if (Math.abs(ny) > 0.9) { rx = Math.cos(rot); ry = 0; rz = Math.sin(rot); ux = -Math.sin(rot) * ny; uy = 0; uz = Math.cos(rot) * ny; }
    else { rx = nz; ry = 0; rz = -nx; ux = 0; uy = 1; uz = 0; }
    const sx = cx + nx * 0.3, sz = cz + nz * 0.3, amb = this.zoneAt(sx, sz).amb;
    this.bakeAt(cx, cy, cz, nx, ny, nz, Math.abs(ny) > 0.9 ? cx : sx, Math.abs(ny) > 0.9 ? cz : sz, amb, tmp);
    const br = Math.min(1.6, (tmp[0] + 0.02) * 1.6 * tint * 0.55), bg = Math.min(1.6, (tmp[1] + 0.02) * 1.6 * tint * 0.55), bb = Math.min(1.6, (tmp[2] + 0.02) * 1.6 * tint * 0.55);
    const o = 0.012, ids = [];
    for (const [a, c] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) ids.push(g.vert(cx + nx * o + rx * a * w / 2 + ux * c * h / 2, cy + ny * o + ry * a * w / 2 + uy * c * h / 2, cz + nz * o + rz * a * w / 2 + uz * c * h / 2, nx, ny, nz, (a + 1) / 2, (c + 1) / 2, br, bg, bb, 0, 0, 0));
    const p = g.p, i0 = ids[0] * 3, i1 = ids[1] * 3, i2 = ids[2] * 3;
    const e1 = [p[i1] - p[i0], p[i1 + 1] - p[i0 + 1], p[i1 + 2] - p[i0 + 2]], e2 = [p[i2] - p[i0], p[i2 + 1] - p[i0 + 1], p[i2 + 2] - p[i0 + 2]];
    const dot = (e1[1] * e2[2] - e1[2] * e2[1]) * nx + (e1[2] * e2[0] - e1[0] * e2[2]) * ny + (e1[0] * e2[1] - e1[1] * e2[0]) * nz;
    if (dot > 0) g.quad(ids[0], ids[1], ids[2], ids[3]); else g.quad(ids[0], ids[3], ids[2], ids[1]);
  }

  signMap(key, make) { let t = this.signMats.get(key); if (!t) { t = make(); this.signMats.set(key, t); this.disposables.push(t); } return t; }

  // ---------- build ----------
  async build(progress = () => {}) {
    const def = this.def, rows = def.map;
    this.h = rows.length; this.w = Math.max(...rows.map((r) => r.length));
    this.grid = rows.map((r) => r.padEnd(this.w, '#').split(''));
    const n = this.w * this.h, cs = this.cs;
    const solid = new Uint8Array(n), ceilH = new Float32Array(n);
    this.themes = []; const themeNames = [def.theme || 'maint'];
    for (const z of def.zones || []) if (!themeNames.includes(z.theme)) themeNames.push(z.theme);
    this.themes = themeNames.map((t) => ({ ...THEMES[t], name: t }));
    this.zoneIdx = new Uint8Array(n); this.zoneRails = new Array(n).fill(null); this.zoneH = new Float32Array(n);
    for (let i = 0; i < n; i++) this.zoneH[i] = 0;
    for (const z of def.zones || []) { const ti = themeNames.indexOf(z.theme); for (let cz = z.r[1]; cz <= z.r[3]; cz++) for (let cx = z.r[0]; cx <= z.r[2]; cx++) if (cx >= 0 && cz >= 0 && cx < this.w && cz < this.h) { this.zoneIdx[this.idx(cx, cz)] = ti; if (z.rails) this.zoneRails[this.idx(cx, cz)] = z.rails; if (z.ceil) this.zoneH[this.idx(cx, cz)] = z.ceil; } }
    for (let cz = 0; cz < this.h; cz++) for (let cx = 0; cx < this.w; cx++) {
      const i = this.idx(cx, cz), ch = this.grid[cz][cx];
      solid[i] = ch === '#' ? 1 : ch === ' ' ? 2 : 0;
      ceilH[i] = this.zoneH[i] || this.themes[this.zoneIdx[i]].H;
    }
    this.hazard = new Uint8Array(n);
    this.world = new World(this.w, this.h, cs, solid, ceilH);
    this.geos = new Map(); this.decalBatches = new Map(); this.instances = { rock: [], sleeper: [], fixture: [], emerg: [], bulb: [] };
    this.cellLights = new Array(n).fill(null);

    // pass 1: entities from chars (lights first so the bake sees them)
    this._scanEntities(); progress(0.1); await nextFrame();
    this._indexLights();
    // pass 2: structure
    this._structure(); progress(0.35); await nextFrame();
    this._props(); progress(0.55); await nextFrame();
    this._autoDecor(); this._decor(); progress(0.7); await nextFrame();
    this._finalize(); progress(0.9); await nextFrame();
    this.nav = new Nav(this.world); this.nav.blockProps();
    for (const d of this.doors) if (d.door.locked) this.nav.lockedDoor[this.idx(d.cx, d.cz)] = 1;
    for (const d of this.doors) this.nav.pass[this.idx(d.cx, d.cz)] = 1;
    this.surface = (x, z) => { const hz = this.hazardAt(x, z); return hz === 2 ? 'water' : this.zoneAt(x, z).step; };
    progress(1);
    return this;
  }

  _addLight(x, y, z, col, str, range, o = {}) {
    const L = { x, y, z, col: typeof col === 'string' ? LIGHTCOL[col] : col, str, range, flick: o.flick || 0, dyn: o.dyn !== false, bake: o.bake !== false, f: 1, seed: this.rng() * 100, t: 0, next: 0, shaft: !!o.shaft, kind: o.kind || 'fluor', id: this.lights.length };
    this.lights.push(L); return L;
  }

  _scanEntities() {
    const def = this.def, cs = this.cs;
    for (let cz = 0; cz < this.h; cz++) for (let cx = 0; cx < this.w; cx++) {
      const ch = this.grid[cz][cx]; if (ch === '#' || ch === ' ' || ch === '.') continue;
      const e = this.legend[ch] || (ch >= '1' && ch <= '9' ? { k: 'trigger' } : null);
      if (!e) { console.warn('Unknown map char', ch, 'at', cx, cz); continue; }
      const x = (cx + 0.5) * cs, z = (cz + 0.5) * cs, H = this.world.ceilH[this.idx(cx, cz)], id = `${def.id}:${ch}@${cx},${cz}`;
      switch (e.k) {
        case 'light': {
          const r = this.rng(), c = e.c;
          if (c === 'white') { const broken = r < 0.12; const L = this._addLight(x, H - 0.3, z, 'white', broken ? 0.55 : 1.05, 11, { flick: broken ? 3 : r < 0.4 ? 1 : 0, shaft: H > 4.5 && r > 0.4 }); L.cx = cx; L.cz = cz; L.H = H; }
          else if (c === 'red') this._addLight(x, H - 0.4, z, 'red', 1.1, 9, { flick: 2, kind: 'emerg' }).H = H;
          else if (c === 'warm') this._addLight(x, H - 0.6, z, 'warm', 1.15, 10, { flick: r < 0.3 ? 4 : 0, kind: 'bulb' }).H = H;
          else this._addLight(x, H - 0.3, z, 'cold', 1.0, 10, { flick: r < 0.2 ? 1 : 0 }).H = H;
          break;
        }
        case 'fire': this._addLight(x, 1.3, z, 'orange', 1.25, 10, { flick: 5, kind: 'fire' }); this.emitters.push({ k: 'fire', x, y: 1.0, z, r: 0.2 }); break;
        case 'steam': this.emitters.push({ k: 'steam', x, y: 0.15, z, dx: (this.rng() - 0.5) * 0.5, dy: 1, dz: (this.rng() - 0.5) * 0.5 }); break;
        case 'sparks': this.emitters.push({ k: 'spark', x, y: H - 0.6, z, t: 0, next: 1 + this.rng() * 4 }); this._addLight(x, H - 0.8, z, [0.5, 0.7, 1], 0.4, 6, { flick: 3, dyn: false, kind: 'spark' }); break;
        case 'hazard': this.hazard[this.idx(cx, cz)] = e.h; if (e.h === 1) this._addLight(x, 0.9, z, 'green', 0.35, 5.5, { dyn: false, kind: 'rad' }); else this._addLight(x, 0.4, z, [0.4, 1, 0.2], 0.3, 4.5, { dyn: false, kind: 'rad' }); break;
        case 'terminal': this._addLight(x, 1.3, z, [0.3, 0.8, 1], 0.4, 5, { dyn: false, kind: 'term' }); break;
        case 'checkpoint': this._addLight(x, 1.4, z, [0.3, 0.9, 1], 0.55, 7, { dyn: false, kind: 'cp' }); break;
        case 'exit': this._addLight(x, 1.8, z, [0.3, 1, 0.45], 0.8, 8, { dyn: false, kind: 'exit' }); break;
        case 'interact': this._addLight(x, 1.2, z, e.glow || [1, 0.7, 0.3], 0.35, 5, { dyn: false, kind: 'term' }); break;
      }
    }
    for (const l of def.extraLights || []) this._addLight(this.center(l.c[0]), l.y ?? 2.5, this.center(l.c[1]), l.col || 'white', l.str ?? 1, l.range ?? 10, { flick: l.flick || 0, dyn: l.dyn !== false });
  }

  _indexLights() {
    const cs = this.cs;
    for (const L of this.lights) {
      const r = Math.ceil(L.range / cs) + 1, lcx = Math.floor(L.x / cs), lcz = Math.floor(L.z / cs);
      for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
        const cx = lcx + dx, cz = lcz + dz; if (cx < 0 || cz < 0 || cx >= this.w || cz >= this.h) continue;
        const i = this.idx(cx, cz); if (this.world.solid[i]) continue;
        (this.cellLights[i] ||= []).push(L);
      }
    }
  }

  _structure() {
    const { w, h, cs, world } = this, tmp = [0, 0, 0], rnd = this.rng;
    const tintV = (x, z) => 0.86 + hash2(Math.floor(x * 3), Math.floor(z * 3), 7) * 0.26;
    for (let cz = 0; cz < h; cz++) for (let cx = 0; cx < w; cx++) {
      const i = this.idx(cx, cz); if (world.solid[i]) continue;
      const th = this.zoneAtCell(cx, cz), H = world.ceilH[i], x0 = cx * cs, z0 = cz * cs, hz = this.hazard[i];
      const isSludge = hz === 2, floorMat = isSludge ? 'sludge' : th.floor;
      const ccx = x0 + cs / 2, ccz = z0 + cs / 2;
      // floor + ceiling: 2x2 subquads
      const sub = 2, st = cs / sub;
      for (const isCeil of [false, true]) {
        const y = isCeil ? H : 0, mat = isCeil ? th.ceil : floorMat;
        if (!isCeil && isSludge) { // simple unlit-baked sludge quad
          const g = this.geo('sludge', ccx, ccz, false); const a = g.vert(x0, -0.05, z0, 0, 1, 0, 0, 0, 1, 1, 1, 0, 0, 0), b = g.vert(x0, -0.05, z0 + cs, 0, 1, 0, 0, 1, 1, 1, 1, 0, 0, 0), c = g.vert(x0 + cs, -0.05, z0 + cs, 0, 1, 0, 1, 1, 1, 1, 1, 0, 0, 0), d = g.vert(x0 + cs, -0.05, z0, 0, 1, 0, 1, 0, 1, 1, 1, 0, 0, 0); g.quad(a, b, c, d); continue;
        }
        const g = this.geo(mat, ccx, ccz);
        for (let sz = 0; sz < sub; sz++) for (let sx = 0; sx < sub; sx++) {
          const xa = x0 + sx * st, xb = xa + st, za = z0 + sz * st, zb = za + st, ids = [];
          for (const [px, pz] of [[xa, za], [xa, zb], [xb, zb], [xb, za]]) {
            const ao = this.aoPoint(px, pz) * (isCeil ? 0.9 : 1), tv = tintV(px, pz) * (isCeil ? 0.8 : 1);
            const spx = px + (ccx - px) * 0.3, spz = pz + (ccz - pz) * 0.3;
            this.bakeAt(px, isCeil ? y - 0.1 : 0.15, pz, 0, isCeil ? -1 : 1, 0, spx, spz, th.amb, tmp);
            ids.push(g.vert(px, y, pz, 0, isCeil ? -1 : 1, 0, px / 2.5, pz / 2.5, ao * tv, ao * tv, ao * tv * (isCeil ? 1 : 1), tmp[0], tmp[1], tmp[2]));
          }
          if (isCeil) g.quad(ids[0], ids[3], ids[2], ids[1]); else g.quad(ids[0], ids[1], ids[2], ids[3]);
        }
      }
      // walls
      for (const d of DIRS) {
        const nx = cx + d.dx, nz = cz + d.dz, solidN = world.isSolid(nx, nz);
        let y0 = 0, y1 = H;
        if (!solidN) { const nH = world.ceilH[this.idx(nx, nz)]; if (nH >= H - 0.01) continue; y0 = nH; }
        // face center on shared edge, normal pointing into this cell
        const ex = x0 + cs / 2 + d.dx * cs / 2, ez = z0 + cs / 2 + d.dz * cs / 2, fnx = -d.dx, fnz = -d.dz;
        const rx = fnz, rz = -fnx; // viewer's right
        const Lx = ex - rx * cs / 2, Lz = ez - rz * cs / 2, Rx = ex + rx * cs / 2, Rz = ez + rz * cs / 2;
        // inside corners darken
        const leftSolid = world.isSolid(cx - rx + d.dx * 0 + 0, cz - rz) && false;
        const aSolid = world.isSolid(cx - rx, cz - rz) || world.isSolid(cx - rx + d.dx, cz - rz + d.dz) === false && false;
        const lc = world.isSolid(cx - rx, cz - rz) ? 0.72 : 1, rc = world.isSolid(cx + rx, cz + rz) ? 0.72 : 1;
        const isSecret = this._secretFace && this._secretFace(cx, cz, d);
        let rowsY = solidN ? [0, 0.45, 1.1, H - 0.9, H] : [y0, y0 + 0.01, y1 - 0.01, y1].filter((v, i, a) => i === 0 || v > a[i - 1] - 1e-6);
        if (solidN && H - 0.9 <= 1.1) rowsY = [0, 0.45, 1.1, H];
        const profile = (y) => (solidN ? (y <= 0.01 ? 0.55 : y <= 0.46 ? 0.82 : y >= H - 0.01 ? 0.62 : y >= H - 0.91 ? 0.95 : 1) : 0.75);
        for (let r = 0; r < rowsY.length - 1; r++) {
          const ya = rowsY[r], yb = rowsY[r + 1]; if (yb - ya < 0.02) continue;
          const lowBand = th.low && solidN && yb <= 1.1 + 1e-6;
          const mat = lowBand ? th.low : th.wall, g = this.geo(mat, ex, ez), ids = [];
          for (const [yy, side] of [[ya, 0], [ya, 1], [yb, 1], [yb, 0]]) {
            const px = side ? Rx : Lx, pz = side ? Rz : Lz, cm = side ? rc : lc;
            const spx = px + (x0 + cs / 2 - px) * 0.35 + fnx * 0.2, spz = pz + (z0 + cs / 2 - pz) * 0.35 + fnz * 0.2;
            this.bakeAt(px + fnx * 0.05, yy, pz + fnz * 0.05, fnx, 0, fnz, spx, spz, th.amb, tmp);
            const ao = profile(yy) * cm * (0.9 + 0.12 * hash2(cx * 7 + d.dx, cz * 5 + d.dz, Math.floor(yy * 2)));
            const u = (px * Math.abs(rx) + pz * Math.abs(rz)) / 2.5 * (rx + rz < 0 ? -1 : 1);
            ids.push(g.vert(px, yy, pz, fnx, 0, fnz, u, yy / 2.5, ao, ao, ao, tmp[0], tmp[1], tmp[2]));
          }
          g.quad(ids[0], ids[1], ids[2], ids[3]);
        }
      }
    }
  }

  // ---------- props ----------
  _nearestWall(cx, cz) { for (const d of DIRS) if (this.world.isSolid(cx + d.dx, cz + d.dz)) return d; return null; }
  _collider(minX, minY, minZ, maxX, maxY, maxZ, kind = 'prop', ref = null) { return this.world.addBox(minX, minY, minZ, maxX, maxY, maxZ, kind, ref); }
  _aabb(cx, cz, sx, sz, rot, h, y0 = 0) { const c = Math.abs(Math.cos(rot)), s = Math.abs(Math.sin(rot)), hx = (sx * c + sz * s) / 2, hz = (sx * s + sz * c) / 2; return this._collider(cx - hx, y0, cz - hz, cx + hx, y0 + h, cz + hz); }

  _props() {
    const { cs, world, def } = this, rnd = this.rng;
    for (let cz = 0; cz < this.h; cz++) for (let cx = 0; cx < this.w; cx++) {
      const ch = this.grid[cz][cx]; if (ch === '#' || ch === ' ' || ch === '.') continue;
      const e = this.legend[ch] || (ch >= '1' && ch <= '9' ? { k: 'trigger' } : null); if (!e) continue;
      const i = this.idx(cx, cz), x = (cx + 0.5) * cs, z = (cz + 0.5) * cs, H = world.ceilH[i], th = this.zoneAtCell(cx, cz), id = `${def.id}:${ch}@${cx},${cz}`;
      const wallD = this._nearestWall(cx, cz);
      const rot90 = () => { const ox = !world.isSolid(cx + 1, cz) && !world.isSolid(cx - 1, cz); const oz = !world.isSolid(cx, cz + 1) && !world.isSolid(cx, cz - 1); return ox && !oz ? 0 : oz && !ox ? Math.PI / 2 : (rnd() < 0.5 ? 0 : Math.PI / 2); };
      switch (e.k) {
        case 'start': this.start = { x, z, yaw: e.yaw ?? def.startYaw ?? 0 }; break;
        case 'crate': {
          const s1 = 1.1 + rnd() * 0.2, r1 = rnd() * 0.5; this.box('crate', x - 0.5, s1 / 2, z - 0.3, s1, s1, s1, r1, [1, 0.95, 0.9], 0.8); this._aabb(x - 0.5, z - 0.3, s1, s1, r1, s1);
          const s2 = 0.8 + rnd() * 0.2, r2 = rnd() * 0.8; this.box('crate', x + 0.55, s2 / 2, z + 0.45, s2, s2, s2, r2, [0.9, 0.9, 0.85], 0.8); this._aabb(x + 0.55, z + 0.45, s2, s2, r2, s2);
          if (rnd() < 0.5) { const s3 = 0.6; this.box('crate', x - 0.5, s1 + s3 / 2, z - 0.3, s3, s3, s3, r1 + 0.4, [0.85, 0.85, 0.8], 0.8); this._collider(x - 0.5 - s1 / 2, s1, z - 0.3 - s1 / 2, x - 0.5 + s1 / 2, s1 + s3, z - 0.3 + s1 / 2); }
          break;
        }
        case 'barrel': {
          const bid = id, taken = this.done.has(bid + ':boom');
          if (!taken) this._makeBarrel(x + (rnd() - 0.5) * 0.4, z + (rnd() - 0.5) * 0.4, bid);
          break;
        }
        case 'car': {
          const rot = rot90(), len = 4.1, wd = 1.85, col = [[0.55, 0.3, 0.2], [0.3, 0.38, 0.3], [0.3, 0.33, 0.42], [0.5, 0.45, 0.3]][Math.floor(rnd() * 4)];
          const bx = (a, b, c, dx, dy, dz, m, t, u = 0.4) => { const co = Math.cos(rot), si = Math.sin(rot); this.box(m, x + dx * co + dz * si, dy, z - dx * si + dz * co, a, b, c, rot, t, u); };
          bx(len, 0.7, wd, 0, 0.62, 0, 'rustMetal', col); bx(2.0, 0.62, wd - 0.2, -0.2, 1.28, 0, 'rustMetal', col); bx(1.7, 0.45, wd - 0.18, -0.2, 1.3, 0, 'glass', [1, 1, 1], 0.2);
          for (const [dx, dz] of [[1.25, 0.8], [1.25, -0.8], [-1.25, 0.8], [-1.25, -0.8]]) bx(0.7, 0.62, 0.28, dx, 0.31, dz * 1.0, 'rubber', [1, 1, 1], 0.5);
          this._aabb(x, z, len, wd, rot, 1.55); break;
        }
        case 'wagon': {
          const axis = this.charAt(cx + 1, cz) === ch || this.charAt(cx - 1, cz) === ch ? 0 : this.charAt(cx, cz + 1) === ch || this.charAt(cx, cz - 1) === ch ? 1 : rot90() === 0 ? 0 : 1;
          const rot = axis === 0 ? 0 : Math.PI / 2, L = cs - 0.02, W = 2.35; const tint = [0.45, 0.62, 0.8];
          this.box('rustMetal', x, 0.85, z, axis === 0 ? L : W, 1.2, axis === 0 ? W : L, 0, tint, 0.4);
          this.box('glass', x, 1.9, z, axis === 0 ? L - 0.1 : W + 0.02, 0.8, axis === 0 ? W + 0.02 : L - 0.1, 0, [1, 1, 1], 0.2);
          this.box('darkMetal', x, 2.55, z, axis === 0 ? L : W - 0.1, 0.55, axis === 0 ? W - 0.1 : L, 0, [0.8, 0.8, 0.8], 0.4);
          this.box('rustMetal', x, 1.9, z, axis === 0 ? 0.3 : W, 0.82, axis === 0 ? W : 0.3, 0, tint, 0.4);
          const m = 0.08; world.addBox(x - (axis === 0 ? cs / 2 : W / 2), 0, z - (axis === 0 ? W / 2 : cs / 2), x + (axis === 0 ? cs / 2 : W / 2), 3.0, z + (axis === 0 ? W / 2 : cs / 2), 'prop');
          break;
        }
        case 'pillar': { const ind = th.name === 'industrial'; if (ind) this.tube('rustMetal', x, 0, z, x, H, z, 0.5, 10, [0.8, 0.75, 0.7], true); else this.box('concrete', x, H / 2, z, 0.85, H, 0.85, 0, [0.9, 0.9, 0.9], 0.8); this._collider(x - 0.45, 0, z - 0.45, x + 0.45, H, z + 0.45); break; }
        case 'desk': {
          const d = wallD || DIRS[0], rot = d.dx ? Math.PI / 2 : 0, ox = d.dx * (cs / 2 - 0.55), oz = d.dz * (cs / 2 - 0.55);
          const px = x + ox, pz = z + oz; this.box('wood', px, 0.38, pz, d.dx ? 0.8 : 1.7, 0.76, d.dx ? 1.7 : 0.8, 0, [0.9, 0.85, 0.8], 0.6);
          this.box('ceilPanel', px + (rnd() - 0.5) * 0.5, 0.79, pz + (rnd() - 0.5) * 0.4, 0.4, 0.03, 0.3, rnd() * 3, [1, 1, 0.9], 0.5);
          this._collider(px - (d.dx ? 0.4 : 0.85), 0, pz - (d.dx ? 0.85 : 0.4), px + (d.dx ? 0.4 : 0.85), 0.8, pz + (d.dx ? 0.85 : 0.4)); break;
        }
        case 'terminal': {
          const d = wallD || DIRS[0], ox = d.dx * (cs / 2 - 0.45), oz = d.dz * (cs / 2 - 0.45), px = x + ox, pz = z + oz;
          this.box('darkMetal', px, 0.5, pz, d.dx ? 0.7 : 1.5, 1.0, d.dx ? 1.5 : 0.7, 0, [1, 1, 1], 0.5);
          const sx = px - d.dx * 0.15, sz = pz - d.dz * 0.15;
          this.box('screen', sx - d.dx * 0.2, 1.22, sz - d.dz * 0.2, d.dx ? 0.1 : 1.1, 0.5, d.dx ? 1.1 : 0.1, 0, [1, 1, 1], 1, 1);
          this._collider(px - (d.dx ? 0.35 : 0.75), 0, pz - (d.dx ? 0.75 : 0.35), px + (d.dx ? 0.35 : 0.75), 1.0, pz + (d.dx ? 0.75 : 0.35)); break;
        }
        case 'sandbag': {
          const rot = rot90(), L = 2.3, D = 0.75; this.box('floorConcrete', x, 0.3, z, L, 0.6, D, rot, [1.3, 1.1, 0.8], 0.9); this.box('floorConcrete', x + (rot ? 0 : 0.2), 0.8, z + (rot ? 0.2 : 0), L * 0.8, 0.45, D * 0.9, rot, [1.2, 1.05, 0.78], 0.9);
          this._aabb(x, z, L, D, rot, 1.0); break;
        }
        case 'shelf': {
          const d = wallD || DIRS[0], px = x + d.dx * (cs / 2 - 0.3), pz = z + d.dz * (cs / 2 - 0.3), sxl = d.dx ? 0.5 : 1.9, szl = d.dx ? 1.9 : 0.5;
          this.box('darkMetal', px, 1.0, pz, sxl, 2.0, szl, 0, [1, 1, 1], 0.6);
          for (let k = 0; k < 3; k++) this.box('crate', px - d.dx * 0.02 + (rnd() - 0.5) * (d.dx ? 0 : 1.1), 0.4 + k * 0.6, pz + (rnd() - 0.5) * (d.dx ? 1.1 : 0), d.dx ? 0.5 : 0.5 + rnd() * 0.4, 0.34, d.dx ? 0.5 + rnd() * 0.4 : 0.5, rnd(), [0.8, 0.8, 0.75], 0.6);
          this._collider(px - sxl / 2, 0, pz - szl / 2, px + sxl / 2, 2.0, pz + szl / 2); break;
        }
        case 'corpse': {
          const rot = rnd() * 6.28, c = Math.cos(rot), s = Math.sin(rot), at = (dx, dz) => [x + dx * c + dz * s, z - dx * s + dz * c];
          const pl = at(0, 0); this.box('darkMetal', pl[0], 0.14, pl[1], 0.5, 0.22, 0.7, rot, [0.5, 0.55, 0.4], 0.4); const hd = at(0, -0.5); this.box('flesh', hd[0], 0.14, hd[1], 0.22, 0.22, 0.24, rot, [0.9, 0.85, 0.8], 0.5);
          for (const sg of [-1, 1]) { const l = at(sg * 0.17, 0.7); this.box('darkMetal', l[0], 0.08, l[1], 0.16, 0.15, 0.7, rot + sg * 0.15, [0.4, 0.45, 0.35], 0.4); const a = at(sg * 0.38, -0.05); this.box('darkMetal', a[0], 0.08, a[1], 0.12, 0.12, 0.6, rot + sg * 0.5, [0.45, 0.5, 0.4], 0.4); }
          this.decalQuad('blood', x, 0.0, z, 0, 1, 0, 2.2 + rnd(), 2.2 + rnd(), rnd() * 6, 1); break;
        }
        case 'fire': { this.tube('rustMetal', x, 0, z, x, 0.95, z, 0.34, 10, [0.45, 0.4, 0.38], true); this._collider(x - 0.36, 0, z - 0.36, x + 0.36, 0.95, z + 0.36); break; }
        case 'steam': { this.tube('rustMetal', x, 0, z, x, 0.25, z, 0.2, 8, [0.6, 0.5, 0.45], true); break; }
        case 'sparks': { this.tube('rubber', x, H, z, x + 0.2, H - 1.1, z + 0.1, 0.03, 5, [1, 1, 1]); break; }
        case 'blood': { this.decalQuad('blood', x, 0, z, 0, 1, 0, 2 + rnd() * 1.2, 2 + rnd() * 1.2, rnd() * 6, 1); if (rnd() < 0.6) this.decalQuad('spray', x + (rnd() - 0.5), 0, z + (rnd() - 0.5), 0, 1, 0, 1.4, 1.4, rnd() * 6, 1); break; }
        case 'light': this._lightFixture(cx, cz, x, z, H, e.c); break;
        case 'hazard': if (e.h === 1) this.decalQuad('radfloor', x, 0, z, 0, 1, 0, cs * 0.95, cs * 0.95, 0, 1); break;
        case 'door': this._makeDoor(cx, cz, x, z, H, e, id); break;
        case 'pickup': this._makePickup(cx, cz, x, z, e, id); break;
        case 'enemy': if (!this.done.has(id)) this.spawns.push({ id, type: e.t, x, z, dormant: e.dormant || null, yaw: rnd() * 6.28, squad: e.squad || null, patrol: e.patrol !== false }); break;
        case 'checkpoint': this.checkpoints.push({ id, x, z, yaw: e.yaw ?? 0, cx, cz }); this.box('darkMetal', x, 0.6, z, 0.3, 1.2, 0.3, 0, [1, 1, 1], 0.5); this.box('emitBlue', x, 1.35, z, 0.36, 0.3, 0.36, 0.7, [1, 1, 1], 1, 1); this._collider(x - 0.2, 0, z - 0.2, x + 0.2, 1.2, z + 0.2); break;
        case 'exit': this._makeExit(cx, cz, x, z, H, id, e); break;
        case 'interact': this._makeInteract(cx, cz, x, z, H, e, id, wallD); break;
        case 'trigger': { const t = (def.triggers || {})[ch]; if (t && !this.done.has(id)) this.triggers.push({ id, ch, x, z, r: t.r ?? cs * 1.2, def: t, fired: false }); break; }
      }
    }
  }

  _makeBarrel(x, z, id) {
    const mat = new THREE.MeshStandardMaterial({ color: 0x9a3a22, roughness: 0.55, metalness: 0.6 });
    const bake = this.bakeAt(x, 0.5, z, 0, 1, 0, x, z, this.zoneAt(x, z).amb, [0, 0, 0]);
    mat.emissive = new THREE.Color(bake[0] * 0.5 + 0.02, bake[1] * 0.4 + 0.015, bake[2] * 0.4 + 0.015);
    const mk = (seg) => { const g = new THREE.CylinderGeometry(0.33, 0.33, 0.95, seg); g.translate(0, 0.475, 0); return g; };
    const lod = new THREE.LOD(), hi = new THREE.Mesh(mk(14), mat), lo = new THREE.Mesh(mk(6), mat);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.335, 0.335, 0.12, 14), new THREE.MeshStandardMaterial({ color: 0xc8a020, roughness: 0.6, emissive: mat.emissive.clone().multiplyScalar(0.6) })); band.position.y = 0.5; hi.add(band);
    lod.addLevel(hi, 0); lod.addLevel(lo, 22); lod.position.set(x, 0, z); this.group.add(lod); this.disposables.push(mat);
    const box = this._collider(x - 0.34, 0, z - 0.34, x + 0.34, 0.95, z + 0.34, 'barrel');
    const b = { id, x, z, hp: 24, box, mesh: lod, dead: false }; box.ref = b; this.barrels.push(b);
  }

  _lightFixture(cx, cz, x, z, H, c) {
    const L = this.lights.find((l) => l.cx === cx && l.cz === cz) || null;
    const m = new THREE.Matrix4(), rot = (this.charAt(cx + 1, cz) === '#' && this.charAt(cx - 1, cz) === '#') ? Math.PI / 2 : 0;
    if (c === 'white' || c === 'cold') m.compose(new THREE.Vector3(x, H - 0.1, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rot), new THREE.Vector3(1, 1, 1));
    else m.setPosition(x, H - (c === 'warm' ? 0.65 : 0.25), z);
    const key = c === 'red' ? 'emerg' : c === 'warm' ? 'bulb' : 'fixture';
    const lightRef = this.lights.find((l) => Math.abs(l.x - x) < 0.01 && Math.abs(l.z - z) < 0.01 && l.kind !== 'spark');
    this.instances[key].push({ m, light: lightRef, cx, cz });
    if (c === 'warm') this.tube('darkMetal', x, H, z, x, H - 0.6, z, 0.015, 4);
  }

  _makeDoor(cx, cz, x, z, H, e, id) {
    const { world, cs } = this, ox = !world.isSolid(cx + 1, cz) && !world.isSolid(cx - 1, cz);
    const alongX = world.isSolid(cx, cz - 1) && world.isSolid(cx, cz + 1) ? true : ox ? false : true; // slab spans X when walls N/S
    const spanX = alongX, T = 0.28, key = e.key || null, style = e.style || 'door';
    const flag = (this.def.gates || {})[`${cx},${cz}`] || e.flag || null;
    const locked = !!key || style === 'gate';
    const door = new Door({ cx, cz, key, flag: style === 'gate' ? (flag || 'gate') : null, style, locked, id, H, spanX });
    const isOpen = this.done.has(id);
    const tex = style === 'secret' ? 'secret' : 'door';
    const hsx = spanX ? cs / 2 : T / 2, hsz = spanX ? T / 2 : cs / 2;
    const g = new Geo(), amb = this.zoneAtCell(cx, cz).amb, bk = this.bakeAt(x, 1.2, z, 0, 0, 1, x, z, amb, [0, 0, 0]);
    // build slab with 6 faces using a temp local method
    const tmpLevel = { geo: () => g, zoneAt: () => ({ amb }), world, bakeAt: () => bk, cs, w: this.w, h: this.h, _tmp: [0, 0, 0] };
    Level.prototype.box.call(tmpLevel, tex, 0, H / 2, 0, hsx * 2, H, hsz * 2, 0, [1, 1, 1], 0.4);
    const mesh = new THREE.Mesh(g.toGeometry(true), this.mats.m[tex]); mesh.position.set(x, 0, z); mesh.castShadow = true; mesh.receiveShadow = true; this.group.add(mesh);
    // frame posts
    const fr = spanX ? [[x - cs / 2 + 0.1, z], [x + cs / 2 - 0.1, z]] : [[x, z - cs / 2 + 0.1], [x, z + cs / 2 - 0.1]];
    for (const [fx, fz] of fr) this.box('darkMetal', fx, H / 2, fz, spanX ? 0.2 : 0.5, H, spanX ? 0.5 : 0.2, 0, [1, 1, 1], 0.5);
    this.box('darkMetal', x, H - 0.1, z, spanX ? cs : 0.5, 0.2, spanX ? 0.5 : cs, 0, [1, 1, 1], 0.5);
    // status light
    const lm = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.16), new THREE.MeshBasicMaterial({ color: 0xffa030 })); lm.position.set(x + (spanX ? cs / 2 - 0.1 : 0.3), 1.5, z + (spanX ? 0.3 : -cs / 2 + 0.1)); this.group.add(lm);
    door.lamp = lm; door.mesh = mesh;
    door.box = world.addBox(x - hsx, 0, z - hsz, x + hsx, H, z + hsz, 'door', door);
    world.doors.push(door); const entry = { door, cx, cz, x, z, H, mesh, lamp: lm, id }; this.doors.push(entry); this.doorMap.set(this.idx(cx, cz), entry);
    if (style === 'secret') this.secretsTotal++;
    if (isOpen) { door.open = door.target = 1; door.locked = false; mesh.position.y = H; door.box.minY = H * 0.99; }
    this.refreshDoorLamp(door);
  }
  refreshDoorLamp(d) {
    const c = d.locked ? (d.key === 'red' ? 0xff2010 : d.key === 'blue' ? 0x2090ff : 0xff2010) : 0x30ff60;
    if (d.style === 'secret') { d.lamp.visible = false; return; }
    d.lamp.material.color.setHex(d.open > 0.5 ? 0x30ff60 : d.locked ? c : 0xffa030);
  }

  _makePickup(cx, cz, x, z, e, id) {
    if (this.done.has(id)) return;
    const p = { id, type: e.t, x, z, y: 0.55, taken: false, key: e.key || null, weapon: e.w || null, doc: e.doc || null, amount: e.amount || null, do: e.do || null, secret: !!e.secret, spin: Math.random() * 6, mesh: null };
    p.mesh = this._pickupMesh(p); p.mesh.position.set(x, p.y, z); this.group.add(p.mesh); this.pickups.push(p);
  }
  _pickupMesh(p) {
    const g = new THREE.Group(), M = (c, r = 0.6, m = 0.2) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m, emissive: c, emissiveIntensity: 0.18 });
    const add = (geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); g.add(m); return m; };
    switch (p.type) {
      case 'medkit': add(new THREE.BoxGeometry(0.4, 0.25, 0.28), M(0xd8d8d0)); add(new THREE.BoxGeometry(0.22, 0.26, 0.05), new THREE.MeshBasicMaterial({ color: 0xff2a20 }), 0, 0, 0.14); add(new THREE.BoxGeometry(0.05, 0.26, 0.22), new THREE.MeshBasicMaterial({ color: 0xff2a20 }), 0, 0, 0.14); p.glow = [1, 0.2, 0.2]; break;
      case 'ammo': add(new THREE.BoxGeometry(0.42, 0.24, 0.26), M(0x4a5434)); add(new THREE.BoxGeometry(0.2, 0.02, 0.1), new THREE.MeshBasicMaterial({ color: 0xffc040 }), 0, 0.13, 0); p.glow = [1, 0.8, 0.3]; break;
      case 'armor': add(new THREE.BoxGeometry(0.42, 0.5, 0.14), M(0x3a4a3a, 0.5, 0.4)); add(new THREE.BoxGeometry(0.3, 0.2, 0.02), new THREE.MeshBasicMaterial({ color: 0x40ff80 }), 0, 0.05, 0.08); p.glow = [0.3, 1, 0.5]; break;
      case 'filter': add(new THREE.CylinderGeometry(0.13, 0.13, 0.22, 10), M(0x707478, 0.5, 0.6)); add(new THREE.CylinderGeometry(0.135, 0.135, 0.04, 10), new THREE.MeshBasicMaterial({ color: 0x40d0ff }), 0, 0.06, 0); p.glow = [0.3, 0.8, 1]; break;
      case 'battery': add(new THREE.CylinderGeometry(0.1, 0.1, 0.3, 8), M(0x2a2a2a, 0.5, 0.7)); add(new THREE.CylinderGeometry(0.102, 0.102, 0.08, 8), new THREE.MeshBasicMaterial({ color: 0xf0e040 }), 0, 0.04, 0); p.glow = [1, 0.95, 0.3]; break;
      case 'key': { const c = p.key === 'red' ? 0xff2a20 : 0x2a90ff; add(new THREE.BoxGeometry(0.32, 0.02, 0.2), new THREE.MeshBasicMaterial({ color: c })); add(new THREE.BoxGeometry(0.1, 0.025, 0.06), M(0xdddddd), -0.08, 0.01, 0); p.glow = p.key === 'red' ? [1, 0.2, 0.15] : [0.2, 0.55, 1]; p.y = 0.9; break; }
      case 'weapon': { const m = buildWeaponModel(p.weapon || 'shotgun'); m.scale.setScalar(1.25); m.rotation.y = Math.PI / 2; g.add(m); p.glow = [1, 0.85, 0.5]; p.y = 0.8; break; }
      case 'doc': add(new THREE.BoxGeometry(0.32, 0.015, 0.24), new THREE.MeshBasicMaterial({ color: 0xd8d0b0 })); add(new THREE.BoxGeometry(0.2, 0.02, 0.01), new THREE.MeshBasicMaterial({ color: 0x302010 }), 0, 0.01, 0.04); p.glow = [1, 1, 0.8]; p.y = 0.75; break;
      default: add(new THREE.BoxGeometry(0.3, 0.3, 0.3), M(0x888888)); p.glow = [1, 1, 1];
    }
    g.traverse((o) => { if (o.isMesh) o.userData.keep = true; }); this.disposables.push(...[]);
    return g;
  }

  _makeExit(cx, cz, x, z, H, id, e) {
    const emit = new THREE.MeshBasicMaterial({ color: 0xff3020 });
    const grp = new THREE.Group(); grp.position.set(x, 0, z);
    const a = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.6, 0.12), emit), b = a.clone(), c = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.12, 0.12), emit);
    a.position.set(-0.75, 1.3, 0); b.position.set(0.75, 1.3, 0); c.position.set(0, 2.6, 0); grp.add(a, b, c);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.45), new THREE.MeshBasicMaterial({ map: this.signMap('exit', () => signTexture(e.label || 'EXIT', { bg: '#0a1a0c', fg: '#50ff80', w: 256, h: 80 })) })); sign.position.set(0, 2.1, 0.05); grp.add(sign);
    const veil = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 2.5), new THREE.MeshBasicMaterial({ color: 0xff3020, transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); veil.position.set(0, 1.3, 0); grp.add(veil);
    this.group.add(grp); this.exits.push({ id, x, z, mat: emit, veil: veil.material, locked: true, group: grp, req: e.req || null });
  }

  _makeInteract(cx, cz, x, z, H, e, id, wallD) {
    if (e.once && this.done.has(id)) { /* already used: still render model in used state */ }
    const d = wallD || DIRS[0], used = this.done.has(id), grp = new THREE.Group();
    const dark = new THREE.MeshStandardMaterial({ color: 0x2a2d2e, roughness: 0.5, metalness: 0.7, emissive: 0x101214 });
    const ind = new THREE.MeshBasicMaterial({ color: used ? 0x30ff60 : (e.indColor || 0xff8020) });
    let px = x, pz = z, hy = 1.2;
    if (e.model === 'panel') { px = x + d.dx * (this.cs / 2 - 0.12); pz = z + d.dz * (this.cs / 2 - 0.12); const b = new THREE.Mesh(new THREE.BoxGeometry(d.dx ? 0.2 : 0.9, 1.1, d.dx ? 0.9 : 0.2), dark); b.position.set(0, 1.4, 0); grp.add(b); const l = new THREE.Mesh(new THREE.BoxGeometry(d.dx ? 0.05 : 0.2, 0.2, d.dx ? 0.2 : 0.05), ind); l.position.set(-d.dx * 0.1, 1.55, -d.dz * 0.1); grp.add(l); this._collider(px - (d.dx ? 0.1 : 0.45), 0.8, pz - (d.dx ? 0.45 : 0.1), px + (d.dx ? 0.1 : 0.45), 2.0, pz + (d.dx ? 0.45 : 0.1)); }
    else if (e.model === 'generator') { const b = new THREE.Mesh(new THREE.BoxGeometry(d.dx ? 1.2 : 2.0, 1.4, d.dx ? 2.0 : 1.2), dark); b.position.set(0, 0.7, 0); grp.add(b); const t = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 1.6, 10), dark); t.rotation.z = Math.PI / 2; t.position.set(0, 1.55, 0); if (d.dx) t.rotation.set(Math.PI / 2, 0, 0); grp.add(t); const l = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.1, 0.05), ind); l.position.set(d.dz ? 0.5 : 0.6, 1.0, d.dz ? 0.62 : 0); grp.add(l); px = x + d.dx * (this.cs / 2 - 0.8); pz = z + d.dz * (this.cs / 2 - 0.8); this._collider(px - (d.dx ? 0.6 : 1.0), 0, pz - (d.dx ? 1.0 : 0.6), px + (d.dx ? 0.6 : 1.0), 1.4, pz + (d.dx ? 1.0 : 0.6)); }
    else { // console / terminal / lever default
      px = x + d.dx * (this.cs / 2 - 0.45); pz = z + d.dz * (this.cs / 2 - 0.45);
      const b = new THREE.Mesh(new THREE.BoxGeometry(d.dx ? 0.7 : 1.3, 1.0, d.dx ? 1.3 : 0.7), dark); b.position.set(0, 0.5, 0); grp.add(b);
      const sc = new THREE.Mesh(new THREE.BoxGeometry(d.dx ? 0.08 : 0.9, 0.45, d.dx ? 0.9 : 0.08), this.mats.m.screen); sc.position.set(-d.dx * 0.18, 1.2, -d.dz * 0.18); grp.add(sc);
      const l = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.06, 0.14), ind); l.position.set(0, 1.02, 0); grp.add(l);
      this._collider(px - (d.dx ? 0.35 : 0.65), 0, pz - (d.dx ? 0.65 : 0.35), px + (d.dx ? 0.35 : 0.65), 1.0, pz + (d.dx ? 0.65 : 0.35));
    }
    grp.position.set(px, 0, pz); this.group.add(grp);
    this.interacts.push({ id, x, z, def: e, used, ind, mesh: grp, prompt: e.prompt || 'Use', requires: e.requires || null });
  }

  // ---------- auto decoration ----------
  _autoDecor() {
    const { cs, world, rnd } = this, r = this.rng, H0 = 0;
    for (let cz = 0; cz < this.h; cz++) for (let cx = 0; cx < this.w; cx++) {
      const i = this.idx(cx, cz); if (world.solid[i]) continue;
      const th = this.zoneAtCell(cx, cz), H = world.ceilH[i], x0 = cx * cs, z0 = cz * cs, hz = this.hazard[i];
      // rubble
      if (r() < th.debris * 0.55 && !hz) for (let k = 0, n = 1 + Math.floor(r() * 3); k < n; k++) {
        const x = x0 + 0.3 + r() * (cs - 0.6), z = z0 + 0.3 + r() * (cs - 0.6), s = 0.08 + r() * 0.2, m = new THREE.Matrix4();
        m.compose(new THREE.Vector3(x, s * 0.4, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(r() * 6, r() * 6, r() * 6)), new THREE.Vector3(s * (0.8 + r() * 0.6), s * 0.7, s * (0.8 + r() * 0.6)));
        this.instances.rock.push({ m, cx, cz, y: s * 0.4, x, z });
      }
      // rails + sleepers
      const rail = this.zoneRails[i];
      if (rail && !hz && !'#'.includes(this.grid[cz][cx])) {
        const ax = rail === 'x', cxm = x0 + cs / 2, czm = z0 + cs / 2;
        for (const o of [-0.72, 0.72]) this.box('darkMetal', ax ? cxm : cxm + o, 0.12, ax ? czm + o : czm, ax ? cs : 0.08, 0.14, ax ? 0.08 : cs, 0, [0.9, 0.7, 0.55], 0.5, 1);
        for (let k = 0; k < 3; k++) { const m = new THREE.Matrix4(), off = (k - 1) * (cs / 3); m.compose(new THREE.Vector3(ax ? cxm + off : cxm, 0.06, ax ? czm : czm + off), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ax ? 0 : Math.PI / 2), new THREE.Vector3(1, 1, 1)); this.instances.sleeper.push({ m, cx, cz, x: cxm, z: czm }); }
      }
      // wall-based deco
      for (const d of DIRS) {
        if (!world.isSolid(cx + d.dx, cz + d.dz)) continue;
        const ex = x0 + cs / 2 + d.dx * cs / 2, ez = z0 + cs / 2 + d.dz * cs / 2, nx = -d.dx, nz = -d.dz, rx = nz, rz = -nx;
        const hs = hash2(cx * 3 + d.dx, cz * 5 + d.dz, 41);
        if (th.pilasters && ((cx + cz) % 2 === 0) && r() < th.pilasters) { // pilaster
          this.box(th.wall === 'tunnel' ? 'tunnel' : 'concrete', ex + nx * 0.17, H / 2, ez + nz * 0.17, Math.abs(rx) * 0.5 + Math.abs(nx) * 0.34, H, Math.abs(rz) * 0.5 + Math.abs(nz) * 0.34, 0, [0.85, 0.85, 0.85], 0.8, 0.9);
        }
        if (r() < th.pipes * 0.5) { // pipe run along the wall
          const y = H - 0.45 - r() * 0.5, rad = 0.07 + r() * 0.07, off = 0.16 + rad;
          this.tube(r() < 0.5 ? 'rustMetal' : 'darkMetal', ex + nx * off - rx * cs / 2, y, ez + nz * off - rz * cs / 2, ex + nx * off + rx * cs / 2, y, ez + nz * off + rz * cs / 2, rad, 8, [0.9, 0.8, 0.75]);
        }
        if (r() < 0.05 && th.name !== 'lab') this.tube('rubber', ex + nx * 0.06 - rx * cs / 2, H - 0.2, ez + nz * 0.06 - rz * cs / 2, ex + nx * 0.06 + rx * cs / 2, H - 0.45, ez + nz * 0.06 + rz * cs / 2, 0.025, 5);
        // graffiti
        if (r() < th.graf * 0.6 && !this.def.noGraffiti) {
          const txt = (this.def.graffiti || ['THEY ARE LISTENING', 'DONT GO NORTH', 'GOD LEFT', 'WE WERE HERE', 'RUN', 'NO LIGHT NO LIFE', 'ASH', 'THE WALLS BREATHE'])[Math.floor(r() * 8) % (this.def.graffiti || [0, 0, 0, 0, 0, 0, 0, 0]).length];
          const key = 'graf:' + txt;
          this.decalQuad(key, ex + nx * 0.01, 1.6 + r() * 0.5, ez + nz * 0.01, nx, 0, nz, 1.7, 0.85, 0, 1, () => graffitiTexture(txt, r() < 0.5 ? '#9a1212' : '#c8c8b0'));
        }
        if (r() < 0.04) this.decalQuad('spray', ex + nx * 0.01 + rx * (r() - 0.5), 0.8 + r() * 1.2, ez + nz * 0.01 + rz * (r() - 0.5), nx, 0, nz, 1.3, 1.3, 0, 1);
        if (r() < 0.05 && !hz) this.decalQuad('puddle', x0 + cs / 2 + nx * -0.5 * 0, 0, z0 + cs / 2, 0, 1, 0, 1.6, 1.2, r() * 6, 0.6);
      }
    }
  }

  _decor() {
    const { cs } = this;
    for (const d of this.def.decor || []) {
      const [cx, cz] = d.c || [0, 0], x = (cx + 0.5) * cs, z = (cz + 0.5) * cs;
      const side = DIRS.find((s) => s.n === d.side) || DIRS[0];
      const ex = x + side.dx * cs / 2, ez = z + side.dz * cs / 2, nx = -side.dx, nz = -side.dz, ox = d.u ? d.u * nz : 0, oz = d.u ? -d.u * nx : 0;
      if (d.t === 'sign') {
        const key = 'sign:' + d.text + (d.sub || '') + (d.style || '');
        const sty = { metro: { bg: '#0e2a52', fg: '#f0f0e8' }, warn: { bg: '#2a2410', fg: '#e8c020' }, lab: { bg: '#10282c', fg: '#a0e8f0' }, bunker: { bg: '#1c2216', fg: '#d8d8b0' }, red: { bg: '#2a0a0a', fg: '#ff5040' } }[d.style || 'warn'];
        this.decalQuad(key, ex + nx * 0.01 + ox, d.y ?? 2.2, ez + nz * 0.01 + oz, nx, 0, nz, d.w ?? 1.8, (d.w ?? 1.8) * (d.sub ? 0.45 : 0.32), 0, 1.4, () => signTexture(d.text, { ...sty, sub: d.sub, w: 256, h: d.sub ? 116 : 80, font: 'bold 38px Impact, "Arial Black", sans-serif' }));
      } else if (d.t === 'graf') {
        const key = 'graf:' + d.text; this.decalQuad(key, ex + nx * 0.01 + ox, d.y ?? 1.5, ez + nz * 0.01 + oz, nx, 0, nz, d.w ?? 2.0, (d.w ?? 2.0) * 0.5, 0, 1, () => graffitiTexture(d.text, d.color || '#a01010'));
      } else if (d.t === 'blood') {
        this.decalQuad('blood', x, 0, z, 0, 1, 0, d.size || 2.5, d.size || 2.5, this.rng() * 6, 1);
      } else if (d.t === 'bloodwall') {
        this.decalQuad('spray', ex + nx * 0.01, 1.2, ez + nz * 0.01, nx, 0, nz, d.size || 2, d.size || 2, 0, 1);
      }
    }
  }

  // ---------- finalize meshes ----------
  _finalize() {
    const mats = this.mats.m, q = this.q;
    for (const [k, g] of this.geos) {
      if (!g.cnt) continue;
      const mat = mats[g.mat]; if (!mat) { console.warn('missing material', g.mat); continue; }
      const mesh = new THREE.Mesh(g.toGeometry(g.bake !== false && g.mat !== 'screen' && g.mat !== 'emitBlue' ? true : g.bake !== false), mat);
      if (g.mat === 'screen' || g.mat === 'emitBlue' || g.mat === 'sludge') { mesh.geometry.deleteAttribute('bake'); }
      mesh.castShadow = g.mat !== 'sludge'; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; mesh.userData.cx = g.cx; mesh.userData.cz = g.cz;
      this.group.add(mesh); this.chunkMeshes.push(mesh); mesh.name = k;
    }
    // decals
    const fx = this.ctx.fxTex;
    for (const [key, b] of this.decalBatches) {
      if (!b.g.cnt) continue;
      let map = key === 'blood' ? fx.blood : key === 'spray' ? fx.bloodSpray : key === 'puddle' ? fx.puddle : key === 'radfloor' ? fx.glow : null;
      if (!map && b.map) { map = typeof b.map === 'function' ? b.map() : b.map; this.disposables.push(map); }
      if (!map) continue;
      const additive = key === 'radfloor';
      const m = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, color: additive ? 0x40ff50 : 0xffffff, opacity: additive ? 0.5 : 1 });
      if (additive) m.vertexColors = false;
      const mesh = new THREE.Mesh(b.g.toGeometry(false), m); mesh.renderOrder = 2; mesh.matrixAutoUpdate = false; this.group.add(mesh); this.disposables.push(m);
    }
    this._buildInstances();
    // glow points for lights
    const glowLights = this.lights.filter((l) => l.kind === 'fluor' || l.kind === 'emerg' || l.kind === 'bulb' || l.kind === 'fire');
    this.glowLights = glowLights;
    this.glow = new PointCloud(Math.max(1, glowLights.length), fx.glow, true);
    glowLights.forEach((l, i) => { this.glow.pos[i * 3] = l.x; this.glow.pos[i * 3 + 1] = l.y - (l.kind === 'fluor' ? 0.1 : 0); this.glow.pos[i * 3 + 2] = l.z; this.glow.size[i] = l.kind === 'fire' ? 1.6 : l.kind === 'emerg' ? 1.0 : 1.5; l._gi = i; });
    this.glow.flush(); this.group.add(this.glow.points);
    // radiation / sludge haze: sprites hovering
    // light shafts
    const sg = new THREE.ConeGeometry(1.5, 1, 12, 1, true); sg.translate(0, -0.5, 0);
    const sm = new THREE.MeshBasicMaterial({ map: fx.shaft, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, color: 0x9ac0e0, fog: true });
    this.disposables.push(sg, sm);
    let ns = 0;
    for (const l of this.lights) if (l.shaft && ns < (q.mist ? 14 : 0)) { const m = new THREE.Mesh(sg, sm); m.position.set(l.x, l.y, l.z); m.scale.set(1, l.y - 0.1, 1); m.renderOrder = 3; this.group.add(m); l.shaftMesh = m; ns++; }
    // exit markers state / lights flicker data
    this.flicker = this.lights.filter((l) => l.flick);
    this.fixtureMeshes = this._fixtureMeshes || [];
    this.group.updateMatrixWorld(true);
  }

  _buildInstances() {
    const defs = {
      rock: { geo: new THREE.DodecahedronGeometry(1, 0), color: [0.34, 0.32, 0.29], bake: true },
      sleeper: { geo: new THREE.BoxGeometry(0.22, 0.1, 2.0), color: [0.2, 0.15, 0.1], bake: true },
      fixture: { geo: new THREE.BoxGeometry(1.4, 0.07, 0.2), color: [1, 1, 1], bake: false },
      emerg: { geo: new THREE.BoxGeometry(0.28, 0.2, 0.28), color: [1, 1, 1], bake: false },
      bulb: { geo: new THREE.SphereGeometry(0.1, 8, 6), color: [1, 1, 1], bake: false },
    };
    this._fixtureMeshes = [];
    const amb0 = [0, 0, 0];
    for (const key of Object.keys(defs)) {
      const list = this.instances[key]; if (!list.length) continue;
      const d = defs[key]; const byChunk = new Map();
      for (const it of list) { const k = Math.floor(it.cx / CHUNK) + ',' + Math.floor(it.cz / CHUNK); (byChunk.get(k) || byChunk.set(k, []).get(k)).push(it); }
      for (const items of byChunk.values()) {
        const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: true }); this.disposables.push(mat);
        const mesh = new THREE.InstancedMesh(d.geo, mat, items.length);
        const c = new THREE.Color();
        items.forEach((it, i) => {
          mesh.setMatrixAt(i, it.m);
          if (d.bake) { const th = this.zoneAtCell(it.cx, it.cz), b = this.bakeAt(it.x, it.y ?? 0.1, it.z, 0, 1, 0, it.x, it.z, th.amb, [0, 0, 0]); c.setRGB(d.color[0] * (b[0] + 0.01) * 1.0, d.color[1] * (b[1] + 0.01) * 1.0, d.color[2] * (b[2] + 0.01) * 1.0); }
          else { const l = it.light, col = l ? l.col : [1, 1, 1]; c.setRGB(col[0] * 1.1, col[1] * 1.1, col[2] * 1.1); if (key === 'emerg') c.setRGB(1, 0.12, 0.06); it.baseColor = c.clone(); }
          mesh.setColorAt(i, c);
        });
        mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        mesh.computeBoundingSphere(); mesh.computeBoundingBox();
        this.group.add(mesh); this.chunkMeshes.push(mesh); mesh.userData.cx = items[0].m.elements[12]; mesh.userData.cz = items[0].m.elements[14];
        if (!d.bake) { mesh.userData.items = items; this._fixtureMeshes.push(mesh); for (const it of items) if (it.light) it.light.inst = { mesh, i: items.indexOf(it), base: it.baseColor }; }
      }
    }
  }

  // ---------- runtime ----------
  update(dt, time, p, quality) {
    const { world } = this;
    // door animation
    for (const dd of this.doors) {
      const d = dd.door;
      if (d.open !== d.target) {
        const sp = (d.style === 'secret' ? 0.9 : 1.25) * dt; d.open = d.target > d.open ? Math.min(d.target, d.open + sp) : Math.max(d.target, d.open - sp);
        dd.mesh.position.y = d.open * dd.H * 0.995; d.box.minY = d.open * dd.H; d.box.active = d.open < 0.999; this.refreshDoorLamp(d);
        if (d.open >= 0.999 && d.target === 1) { d.box.active = false; }
      }
    }
    // light flicker
    const lg = this.glow, fi = this._fixtureMeshes; let gl = false, fxd = false;
    for (const l of this.flicker) {
      const near = Math.abs(l.x - p.x) < 50 && Math.abs(l.z - p.z) < 50; if (!near) continue;
      let f = 1;
      switch (l.flick) {
        case 1: l.t -= dt; if (l.t <= 0) { l.t = Math.random() < 0.7 ? 1 + Math.random() * 6 : 0.04 + Math.random() * 0.1; l.on = l.t > 0.2 ? true : !l.on; } f = l.on === false ? 0.08 : 1; break;
        case 3: l.t -= dt; if (l.t <= 0) { l.t = Math.random() < 0.2 ? 0.05 + Math.random() * 0.4 : 0.2 + Math.random() * 3; l.on = Math.random() < 0.35; } f = l.on ? 0.9 : 0.05; if (l.kind === 'spark') f = Math.random() < 0.1 ? 1 : 0; break;
        case 2: f = 0.35 + 0.65 * Math.max(0, Math.sin(time * 3.2 + l.seed)); break;
        case 4: f = 0.8 + 0.2 * Math.sin(time * 1.3 + l.seed) * Math.sin(time * 7.1 + l.seed); break;
        case 5: f = 0.72 + 0.28 * (Math.sin(time * 13 + l.seed) * 0.5 + Math.sin(time * 23.7 + l.seed * 2) * 0.5); break;
      }
      l.f = f;
      if (l._gi !== undefined) { lg.col[l._gi * 4] = (l.col[0] * 0.55 + 0.1) * f; lg.col[l._gi * 4 + 1] = (l.col[1] * 0.55 + 0.1) * f; lg.col[l._gi * 4 + 2] = (l.col[2] * 0.55 + 0.1) * f; lg.col[l._gi * 4 + 3] = 0.55 * f; gl = true; }
      if (l.inst) { const c = l.inst.base, k = 0.12 + 0.88 * f; this._c = this._c || new THREE.Color(); this._c.setRGB(c.r * k, c.g * k, c.b * k); l.inst.mesh.setColorAt(l.inst.i, this._c); l.inst.mesh.instanceColor.needsUpdate = true; }
      if (l.shaftMesh) l.shaftMesh.material.opacity = 0.16;
    }
    if (gl) lg.flush();
    // pickups bob
    for (const pk of this.pickups) if (!pk.taken && pk.mesh) { pk.mesh.position.y = pk.y + Math.sin(time * 2 + pk.spin) * 0.06; pk.mesh.rotation.y = time * 1.2 + pk.spin; }
    // chunk culling by distance
    const vd = quality.viewDist + this.cs * CHUNK * 0.75, vd2 = vd * vd;
    for (const m of this.chunkMeshes) { const dx = m.userData.cx - p.x, dz = m.userData.cz - p.z; m.visible = dx * dx + dz * dz < vd2 * 1.0; }
  }

  openDoor(dd, instant = false) { const d = dd.door || dd; d.target = 1; if (instant) { d.open = 1; dd.mesh && (dd.mesh.position.y = dd.H); d.box.minY = (dd.H || 3); d.box.active = false; } }
  unlockDoor(d) { d.locked = false; this.nav.lockedDoor[this.idx(d.cx, d.cz)] = 0; this.refreshDoorLamp(d); }
  doorAt(cx, cz) { return this.doorMap.get(this.idx(cx, cz)); }
  addPickup(type, x, z, extra = {}) { const p = { id: null, type, x, z, y: 0.55, taken: false, key: null, weapon: null, doc: null, secret: false, spin: Math.random() * 6, mesh: null, ...extra }; p.mesh = this._pickupMesh(p); p.mesh.position.set(x, p.y, z); this.group.add(p.mesh); this.pickups.push(p); return p; }

  dispose() {
    this.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    for (const d of this.disposables) if (d && d.dispose) d.dispose();
    this.group.removeFromParent();
  }
}
