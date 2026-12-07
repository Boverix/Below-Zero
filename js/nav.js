// Grid navigation: A* over open cells (8-connected, no corner cutting) with a pooled heap.
export class Nav {
  constructor(world) {
    this.world = world; this.w = world.w; this.h = world.h; this.cs = world.cs;
    const n = this.w * this.h;
    this.pass = new Uint8Array(n);       // 1 = walkable
    this.lockedDoor = new Uint8Array(n); // 1 = door that enemies cannot open
    this.near = new Uint8Array(n);       // adjacent to wall (path penalty)
    this.g = new Float32Array(n); this.parent = new Int32Array(n); this.stamp = new Int32Array(n); this.gen = 0;
    this.heap = new Int32Array(n * 4); this.hf = new Float32Array(n * 4); this.hs = 0;
    this.maxIter = 6000;
    for (let i = 0; i < n; i++) this.pass[i] = world.solid[i] === 0 ? 1 : 0;
    for (let z = 0; z < this.h; z++) for (let x = 0; x < this.w; x++) {
      const i = z * this.w + x; if (!this.pass[i]) continue;
      if (world.isSolid(x + 1, z) || world.isSolid(x - 1, z) || world.isSolid(x, z + 1) || world.isSolid(x, z - 1)) this.near[i] = 1;
    }
  }

  /** Mark cells blocked by large static props (footprint covers most of the cell). */
  blockProps() {
    const cs = this.cs;
    for (const b of this.world.boxes) {
      if (!b.active || b.kind === 'door' || b.maxY < 0.7 || b.minY > 0.5) continue;
      const x0 = Math.floor(b.minX / cs), x1 = Math.floor(b.maxX / cs), z0 = Math.floor(b.minZ / cs), z1 = Math.floor(b.maxZ / cs);
      for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
        if (!this.world.inBounds(x, z)) continue;
        const ox = Math.min(b.maxX, (x + 1) * cs) - Math.max(b.minX, x * cs);
        const oz = Math.min(b.maxZ, (z + 1) * cs) - Math.max(b.minZ, z * cs);
        if (ox * oz > cs * cs * 0.34 || (ox > cs * 0.8 && oz > cs * 0.3) || (oz > cs * 0.8 && ox > cs * 0.3)) this.pass[z * this.w + x] = 0;
      }
    }
  }
  unblock(cx, cz) { const i = cz * this.w + cx; if (this.world.solid[i] === 0) this.pass[i] = 1; }

  walkable(cx, cz) { if (cx < 0 || cz < 0 || cx >= this.w || cz >= this.h) return false; const i = cz * this.w + cx; return this.pass[i] === 1 && this.lockedDoor[i] === 0; }
  cellIndex(x, z) { return Math.floor(z / this.cs) * this.w + Math.floor(x / this.cs); }

  /** nearest walkable cell index to a world point (searches ring up to 3). */
  snap(x, z) {
    const cx = Math.floor(x / this.cs), cz = Math.floor(z / this.cs);
    if (this.walkable(cx, cz)) return cz * this.w + cx;
    for (let r = 1; r <= 3; r++) for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
      if (this.walkable(cx + dx, cz + dz)) return (cz + dz) * this.w + cx + dx;
    }
    return -1;
  }

  _push(i, f) {
    let k = this.hs++; const H = this.heap, F = this.hf;
    while (k > 0) { const p = (k - 1) >> 1; if (F[p] <= f) break; H[k] = H[p]; F[k] = F[p]; k = p; }
    H[k] = i; F[k] = f;
  }
  _pop() {
    const H = this.heap, F = this.hf, top = H[0]; this.hs--;
    if (this.hs > 0) {
      const i = H[this.hs], f = F[this.hs]; let k = 0;
      for (;;) {
        let c = k * 2 + 1; if (c >= this.hs) break;
        if (c + 1 < this.hs && F[c + 1] < F[c]) c++;
        if (F[c] >= f) break; H[k] = H[c]; F[k] = F[c]; k = c;
      }
      H[k] = i; F[k] = f;
    }
    return top;
  }

  /** Returns array of cell indices from start to goal (inclusive) or null. */
  find(sx, sz, tx, tz, out = []) {
    const s = this.snap(sx, sz), t = this.snap(tx, tz);
    out.length = 0;
    if (s < 0 || t < 0) return null;
    if (s === t) { out.push(s); return out; }
    const W = this.w, gen = ++this.gen, g = this.g, par = this.parent, st = this.stamp;
    const tcx = t % W, tcz = (t / W) | 0;
    this.hs = 0; g[s] = 0; par[s] = -1; st[s] = gen; this._push(s, 0);
    let it = 0, found = false;
    const closed = this._closed || (this._closed = new Int32Array(this.w * this.h));
    while (this.hs > 0 && it++ < this.maxIter) {
      const c = this._pop();
      if (closed[c] === gen) continue; closed[c] = gen;
      if (c === t) { found = true; break; }
      const cx = c % W, cz = (c / W) | 0;
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dz) continue;
        const nx = cx + dx, nz = cz + dz;
        if (!this.walkable(nx, nz)) continue;
        if (dx && dz && (!this.walkable(cx + dx, cz) || !this.walkable(cx, cz + dz))) continue;
        const ni = nz * W + nx;
        const ng = g[c] + (dx && dz ? 1.414 : 1) + this.near[ni] * 0.35;
        if (st[ni] !== gen || ng < g[ni]) {
          st[ni] = gen; g[ni] = ng; par[ni] = c;
          const hx = Math.abs(nx - tcx), hz = Math.abs(nz - tcz);
          this._push(ni, ng + (hx + hz) + (1.414 - 2) * Math.min(hx, hz));
        }
      }
    }
    if (!found) return null;
    for (let c = t; c !== -1; c = par[c]) out.push(c);
    out.reverse();
    return out;
  }

  /** Is the straight segment free of impassable cells (sampled)? */
  lineClear(ax, az, bx, bz, r = 0.4) {
    const dx = bx - ax, dz = bz - az, d = Math.hypot(dx, dz);
    const n = Math.max(1, Math.ceil(d / (this.cs * 0.4)));
    const nx = d > 0 ? -dz / d * r : 0, nz = d > 0 ? dx / d * r : 0;
    for (let i = 0; i <= n; i++) {
      const t = i / n, x = ax + dx * t, z = az + dz * t;
      if (!this.walkable(Math.floor(x / this.cs), Math.floor(z / this.cs))) return false;
      if (!this.walkable(Math.floor((x + nx) / this.cs), Math.floor((z + nz) / this.cs))) return false;
      if (!this.walkable(Math.floor((x - nx) / this.cs), Math.floor((z - nz) / this.cs))) return false;
    }
    return true;
  }
  centerX(i) { return ((i % this.w) + 0.5) * this.cs; }
  centerZ(i) { return (((i / this.w) | 0) + 0.5) * this.cs; }
}
