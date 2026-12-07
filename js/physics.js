// World collision: grid walls + AABB props/doors, player body movement, enemy circle movement and raycasting.
const STEP = 0.55, EPS = 0.001;

export class Door {
  constructor(o) {
    Object.assign(this, { open: 0, target: 0, locked: false, key: null, flag: null, style: 'door', hold: 0, id: '' }, o);
  }
}

export class World {
  constructor(w, h, cs, solid, ceilH) {
    this.w = w; this.h = h; this.cs = cs; this.solid = solid; this.ceilH = ceilH;
    this.boxes = [];
    this.cellBoxes = new Array(w * h).fill(null);
    this.doors = [];
    this.hit = { kind: 0, t: 0, x: 0, y: 0, z: 0, nx: 0, ny: 0, nz: 0, box: null };
  }

  inBounds(cx, cz) { return cx >= 0 && cz >= 0 && cx < this.w && cz < this.h; }
  isSolid(cx, cz) { return cx < 0 || cz < 0 || cx >= this.w || cz >= this.h || this.solid[cz * this.w + cx] !== 0; }
  cellOf(v) { return Math.floor(v / this.cs); }
  ceilAt(x, z) {
    const cx = Math.floor(x / this.cs), cz = Math.floor(z / this.cs);
    if (this.isSolid(cx, cz)) return 0;
    return this.ceilH[cz * this.w + cx];
  }

  addBox(minX, minY, minZ, maxX, maxY, maxZ, kind = 'prop', ref = null) {
    const b = { minX, minY, minZ, maxX, maxY, maxZ, kind, ref, active: true };
    this.boxes.push(b);
    const cs = this.cs;
    const x0 = Math.max(0, Math.floor(minX / cs)), x1 = Math.min(this.w - 1, Math.floor(maxX / cs));
    const z0 = Math.max(0, Math.floor(minZ / cs)), z1 = Math.min(this.h - 1, Math.floor(maxZ / cs));
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      const i = z * this.w + x;
      (this.cellBoxes[i] ||= []).push(b);
    }
    return b;
  }

  // ---------- Player body ----------
  moveBody(b, dt) {
    const p = b.pos, v = b.vel;
    p.x += v.x * dt; this._horiz(b, 0);
    p.z += v.z * dt; this._horiz(b, 1);
    const prevY = p.y, prevHead = p.y + b.height;
    p.y += v.y * dt;
    b.onGround = false;
    const ch = this.ceilAt(p.x, p.z);
    if (p.y + b.height > ch) { p.y = ch - b.height; if (v.y > 0) v.y = 0; }
    let floor = 0;
    const r = b.radius, cs = this.cs;
    const x0 = Math.floor((p.x - r) / cs), x1 = Math.floor((p.x + r) / cs), z0 = Math.floor((p.z - r) / cs), z1 = Math.floor((p.z + r) / cs);
    for (let cz = z0; cz <= z1; cz++) for (let cx = x0; cx <= x1; cx++) {
      if (!this.inBounds(cx, cz)) continue;
      const list = this.cellBoxes[cz * this.w + cx]; if (!list) continue;
      for (let k = 0; k < list.length; k++) {
        const bx = list[k]; if (!bx.active) continue;
        if (p.x + r <= bx.minX || p.x - r >= bx.maxX || p.z + r <= bx.minZ || p.z - r >= bx.maxZ) continue;
        if (bx.maxY <= prevY + 0.06 && bx.maxY > floor && bx.maxY - bx.minY > 0.05 && !(bx.kind === 'door')) floor = bx.maxY;
        else if (bx.minY >= prevHead - 0.06 && p.y + b.height > bx.minY && v.y >= 0) { p.y = bx.minY - b.height; if (v.y > 0) v.y = 0; }
      }
    }
    if (p.y <= floor + 1e-4) {
      if (v.y < 0) b.impact = -v.y;
      p.y = floor; if (v.y < 0) v.y = 0; b.onGround = true;
    }
  }

  _horiz(b, axis) {
    const p = b.pos, v = b.vel, r = b.radius, cs = this.cs;
    const x0 = Math.floor((p.x - r) / cs), x1 = Math.floor((p.x + r) / cs), z0 = Math.floor((p.z - r) / cs), z1 = Math.floor((p.z + r) / cs);
    const vel = axis === 0 ? v.x : v.z;
    for (let cz = z0; cz <= z1; cz++) for (let cx = x0; cx <= x1; cx++) {
      if (this.isSolid(cx, cz)) { this._push(p, v, axis, vel, cx * cs, cx * cs + cs, cz * cs, cz * cs + cs, r); continue; }
      const list = this.cellBoxes[cz * this.w + cx]; if (!list) continue;
      for (let k = 0; k < list.length; k++) {
        const bx = list[k]; if (!bx.active) continue;
        const head = p.y + b.height;
        if (p.y >= bx.maxY - 0.001 || head <= bx.minY + 0.001) continue;
        if (p.x + r <= bx.minX || p.x - r >= bx.maxX || p.z + r <= bx.minZ || p.z - r >= bx.maxZ) continue;
        if (bx.kind !== 'door' && bx.maxY - p.y <= STEP && v.y <= 0.5 && head + (bx.maxY - p.y) < this.ceilAt(p.x, p.z)) { p.y = bx.maxY; b.stepped = true; continue; }
        this._push(p, v, axis, vel, bx.minX, bx.maxX, bx.minZ, bx.maxZ, r);
      }
    }
  }

  _push(p, v, axis, vel, minX, maxX, minZ, maxZ, r) {
    if (p.x + r <= minX || p.x - r >= maxX || p.z + r <= minZ || p.z - r >= maxZ) return;
    if (axis === 0) {
      if (vel > 0 || (vel === 0 && p.x < (minX + maxX) / 2)) p.x = minX - r - EPS; else p.x = maxX + r + EPS;
      v.x = 0;
    } else {
      if (vel > 0 || (vel === 0 && p.z < (minZ + maxZ) / 2)) p.z = minZ - r - EPS; else p.z = maxZ + r + EPS;
      v.z = 0;
    }
  }

  /** Can a body of given radius/height stand at (x,y,z)? Used for uncrouching. */
  fits(x, y, z, r, h) {
    if (y + h > this.ceilAt(x, z) - 0.01) return false;
    const cs = this.cs;
    const x0 = Math.floor((x - r) / cs), x1 = Math.floor((x + r) / cs), z0 = Math.floor((z - r) / cs), z1 = Math.floor((z + r) / cs);
    for (let cz = z0; cz <= z1; cz++) for (let cx = x0; cx <= x1; cx++) {
      const list = this.inBounds(cx, cz) && this.cellBoxes[cz * this.w + cx]; if (!list) continue;
      for (const bx of list) {
        if (!bx.active || x + r <= bx.minX || x - r >= bx.maxX || z + r <= bx.minZ || z - r >= bx.maxZ) continue;
        if (y < bx.maxY - 0.01 && y + h > bx.minY + 0.01) return false;
      }
    }
    return true;
  }

  // ---------- 2D circle movement for AI ----------
  /** Moves pos (x,z) by dx,dz. height = body height for door/box blocking. returns true if blocked. */
  moveCircle(pos, r, h, dx, dz) {
    let blocked = false;
    pos.x += dx; if (this._circle(pos, r, h, 0, dx)) blocked = true;
    pos.z += dz; if (this._circle(pos, r, h, 1, dz)) blocked = true;
    return blocked;
  }
  _circle(p, r, h, axis, vel) {
    const cs = this.cs; let hit = false;
    const x0 = Math.floor((p.x - r) / cs), x1 = Math.floor((p.x + r) / cs), z0 = Math.floor((p.z - r) / cs), z1 = Math.floor((p.z + r) / cs);
    const dummy = this._dv || (this._dv = { x: 0, z: 0 });
    for (let cz = z0; cz <= z1; cz++) for (let cx = x0; cx <= x1; cx++) {
      if (this.isSolid(cx, cz)) { if (this._pushC(p, axis, vel, cx * cs, cx * cs + cs, cz * cs, cz * cs + cs, r)) hit = true; continue; }
      const list = this.cellBoxes[cz * this.w + cx]; if (!list) continue;
      for (let k = 0; k < list.length; k++) {
        const bx = list[k]; if (!bx.active) continue;
        if (bx.maxY < 0.35 || bx.minY >= h) continue;
        if (this._pushC(p, axis, vel, bx.minX, bx.maxX, bx.minZ, bx.maxZ, r)) hit = true;
      }
    }
    return hit;
  }
  _pushC(p, axis, vel, minX, maxX, minZ, maxZ, r) {
    if (p.x + r <= minX || p.x - r >= maxX || p.z + r <= minZ || p.z - r >= maxZ) return false;
    if (axis === 0) { if (vel > 0 || (vel === 0 && p.x < (minX + maxX) / 2)) p.x = minX - r - EPS; else p.x = maxX + r + EPS; }
    else { if (vel > 0 || (vel === 0 && p.z < (minZ + maxZ) / 2)) p.z = minZ - r - EPS; else p.z = maxZ + r + EPS; }
    return true;
  }

  // ---------- Raycast ----------
  /** kind: 0 none, 1 wall, 2 floor, 3 ceiling, 4 box. Direction must be normalized. Returns this.hit (reused). */
  raycast(ox, oy, oz, dx, dy, dz, maxT, skipKinds = null) {
    const out = this.hit, cs = this.cs;
    out.kind = 0; out.t = maxT; out.box = null;
    let cx = Math.floor(ox / cs), cz = Math.floor(oz / cs);
    const sx = dx > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1;
    const tdx = dx !== 0 ? Math.abs(cs / dx) : Infinity, tdz = dz !== 0 ? Math.abs(cs / dz) : Infinity;
    let tmx = dx !== 0 ? ((dx > 0 ? (cx + 1) * cs : cx * cs) - ox) / dx : Infinity;
    let tmz = dz !== 0 ? ((dz > 0 ? (cz + 1) * cs : cz * cs) - oz) / dz : Infinity;
    let tEnter = 0, axis = -1, best = maxT;
    for (let iter = 0; iter < 400; iter++) {
      if (tEnter > best) break;
      if (this.isSolid(cx, cz)) {
        if (tEnter < best) {
          best = tEnter; out.kind = 1; out.box = null;
          out.nx = axis === 0 ? -sx : 0; out.ny = 0; out.nz = axis === 1 ? -sz : 0;
          if (axis === -1) { out.nx = -dx; out.nz = -dz; }
        }
        break;
      }
      const i = cz * this.w + cx;
      const tExit = Math.min(tmx, tmz);
      const list = this.cellBoxes[i];
      if (list) for (let k = 0; k < list.length; k++) {
        const bx = list[k]; if (!bx.active) continue;
        if (skipKinds && skipKinds.has(bx.kind)) continue;
        const t = this._rayBox(ox, oy, oz, dx, dy, dz, bx, best);
        if (t >= 0 && t < best) { best = t; out.kind = 4; out.box = bx; out.nx = this._bn[0]; out.ny = this._bn[1]; out.nz = this._bn[2]; }
      }
      if (dy < 0) { const tf = -oy / dy; if (tf >= tEnter - 1e-6 && tf <= tExit && tf < best) { best = tf; out.kind = 2; out.box = null; out.nx = 0; out.ny = 1; out.nz = 0; } }
      else if (dy > 0) { const tc = (this.ceilH[i] - oy) / dy; if (tc >= tEnter - 1e-6 && tc <= tExit && tc < best) { best = tc; out.kind = 3; out.box = null; out.nx = 0; out.ny = -1; out.nz = 0; } }
      if (best <= tExit) break;
      if (tmx < tmz) { cx += sx; tEnter = tmx; tmx += tdx; axis = 0; } else { cz += sz; tEnter = tmz; tmz += tdz; axis = 1; }
    }
    if (out.kind !== 0) { out.t = best; out.x = ox + dx * best; out.y = oy + dy * best; out.z = oz + dz * best; }
    return out;
  }

  _rayBox(ox, oy, oz, dx, dy, dz, b, maxT) {
    let tmin = 0, tmax = maxT, nx = 0, ny = 0, nz = 0;
    const bn = this._bn || (this._bn = [0, 0, 0]);
    // x
    if (Math.abs(dx) < 1e-9) { if (ox < b.minX || ox > b.maxX) return -1; }
    else {
      let t1 = (b.minX - ox) / dx, t2 = (b.maxX - ox) / dx, n = -1;
      if (t1 > t2) { const s = t1; t1 = t2; t2 = s; n = 1; }
      if (t1 > tmin) { tmin = t1; nx = n; ny = 0; nz = 0; }
      if (t2 < tmax) tmax = t2; if (tmin > tmax) return -1;
    }
    if (Math.abs(dy) < 1e-9) { if (oy < b.minY || oy > b.maxY) return -1; }
    else {
      let t1 = (b.minY - oy) / dy, t2 = (b.maxY - oy) / dy, n = -1;
      if (t1 > t2) { const s = t1; t1 = t2; t2 = s; n = 1; }
      if (t1 > tmin) { tmin = t1; nx = 0; ny = n; nz = 0; }
      if (t2 < tmax) tmax = t2; if (tmin > tmax) return -1;
    }
    if (Math.abs(dz) < 1e-9) { if (oz < b.minZ || oz > b.maxZ) return -1; }
    else {
      let t1 = (b.minZ - oz) / dz, t2 = (b.maxZ - oz) / dz, n = -1;
      if (t1 > t2) { const s = t1; t1 = t2; t2 = s; n = 1; }
      if (t1 > tmin) { tmin = t1; nx = 0; ny = 0; nz = n; }
      if (t2 < tmax) tmax = t2; if (tmin > tmax) return -1;
    }
    bn[0] = nx; bn[1] = ny; bn[2] = nz;
    return tmin;
  }

  /** Line of sight between two points (walls, closed doors, tall props). */
  los(ax, ay, az, bx, by, bz) {
    let dx = bx - ax, dy = by - ay, dz = bz - az;
    const d = Math.hypot(dx, dy, dz); if (d < 1e-4) return true;
    dx /= d; dy /= d; dz /= d;
    return this.raycast(ax, ay, az, dx, dy, dz, d - 0.05).kind === 0;
  }

  /** 2D grid-only visibility (cheap, used for lightmap baking). */
  los2d(ax, az, bx, bz) {
    const cs = this.cs;
    let cx = Math.floor(ax / cs), cz = Math.floor(az / cs);
    const ex = Math.floor(bx / cs), ez = Math.floor(bz / cs);
    const dx = bx - ax, dz = bz - az;
    const sx = dx > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1;
    const tdx = dx !== 0 ? Math.abs(cs / dx) : Infinity, tdz = dz !== 0 ? Math.abs(cs / dz) : Infinity;
    let tmx = dx !== 0 ? ((dx > 0 ? (cx + 1) * cs : cx * cs) - ax) / dx : Infinity;
    let tmz = dz !== 0 ? ((dz > 0 ? (cz + 1) * cs : cz * cs) - az) / dz : Infinity;
    for (let i = 0; i < 200; i++) {
      if (this.isSolid(cx, cz)) return false;
      if (cx === ex && cz === ez) return true;
      if (tmx > 1 && tmz > 1) return true;
      if (tmx < tmz) { cx += sx; tmx += tdx; } else { cz += sz; tmz += tdz; }
    }
    return true;
  }
}
