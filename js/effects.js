// Particles, decals, tracers, casings, atmosphere. Everything pooled; no per-frame allocations.
import * as THREE from 'three';
import { rr } from './utils.js';

const VERT = `
attribute vec4 aColor; attribute float aSize; varying vec4 vC; varying float vFog;
uniform float uScale; uniform float uFogDensity;
void main(){ vC=aColor; vec4 mv=modelViewMatrix*vec4(position,1.0);
  float d=-mv.z; vFog=1.0-exp(-uFogDensity*uFogDensity*d*d);
  gl_PointSize=min(aSize*uScale/max(d,0.1),380.0); gl_Position=projectionMatrix*mv; }`;
const FRAG = `
uniform sampler2D map; uniform vec3 uFogColor; uniform float uAdditive; varying vec4 vC; varying float vFog;
void main(){ vec4 t=texture2D(map,gl_PointCoord); float a=t.a*vC.a; if(a<0.003) discard;
  vec3 col=mix(vC.rgb,uFogColor,vFog*(1.0-uAdditive)); a*=mix(1.0,1.0-vFog,uAdditive);
  gl_FragColor=vec4(col,a); }`;

export const sharedUniforms = { uScale: { value: 600 }, uFogColor: { value: new THREE.Color(0x05070a) }, uFogDensity: { value: 0.03 } };

export class PointCloud {
  constructor(count, tex, additive) {
    this.count = count;
    this.pos = new Float32Array(count * 3); this.col = new Float32Array(count * 4); this.size = new Float32Array(count);
    const g = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.aCol = new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage);
    this.aSize = new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.aPos); g.setAttribute('aColor', this.aCol); g.setAttribute('aSize', this.aSize);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    const m = new THREE.ShaderMaterial({
      uniforms: { map: { value: tex }, uAdditive: { value: additive ? 1 : 0 }, uScale: sharedUniforms.uScale, uFogColor: sharedUniforms.uFogColor, uFogDensity: sharedUniforms.uFogDensity },
      vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(g, m); this.points.frustumCulled = false; this.points.renderOrder = additive ? 5 : 4;
  }
  flush() { this.aPos.needsUpdate = this.aCol.needsUpdate = this.aSize.needsUpdate = true; }
}

class ParticleSystem extends PointCloud {
  constructor(count, tex, additive) {
    super(count, tex, additive);
    this.v = new Float32Array(count * 3); this.life = new Float32Array(count); this.max = new Float32Array(count);
    this.s0 = new Float32Array(count); this.s1 = new Float32Array(count); this.c0 = new Float32Array(count * 4); this.c1 = new Float32Array(count * 3);
    this.grav = new Float32Array(count); this.drag = new Float32Array(count); this.bounce = new Float32Array(count);
    this.head = 0;
  }
  spawn(x, y, z, vx, vy, vz, s0, s1, life, r, g, b, a, grav = 0, drag = 0, r1 = r, g1 = g, b1 = b, bounce = 0) {
    const i = this.head; this.head = (i + 1) % this.count; const i3 = i * 3, i4 = i * 4;
    this.pos[i3] = x; this.pos[i3 + 1] = y; this.pos[i3 + 2] = z; this.v[i3] = vx; this.v[i3 + 1] = vy; this.v[i3 + 2] = vz;
    this.life[i] = life; this.max[i] = life; this.s0[i] = s0; this.s1[i] = s1;
    this.c0[i4] = r; this.c0[i4 + 1] = g; this.c0[i4 + 2] = b; this.c0[i4 + 3] = a; this.c1[i3] = r1; this.c1[i3 + 1] = g1; this.c1[i3 + 2] = b1;
    this.grav[i] = grav; this.drag[i] = drag; this.bounce[i] = bounce;
  }
  update(dt) {
    const { pos, v, life, max, col, size } = this;
    for (let i = 0; i < this.count; i++) {
      if (life[i] <= 0) { if (size[i] !== 0) { size[i] = 0; col[i * 4 + 3] = 0; } continue; }
      life[i] -= dt; const i3 = i * 3, i4 = i * 4;
      if (life[i] <= 0) { size[i] = 0; col[i4 + 3] = 0; continue; }
      const t = 1 - life[i] / max[i], dr = Math.max(0, 1 - this.drag[i] * dt);
      v[i3] *= dr; v[i3 + 1] = v[i3 + 1] * dr - this.grav[i] * dt; v[i3 + 2] *= dr;
      pos[i3] += v[i3] * dt; pos[i3 + 1] += v[i3 + 1] * dt; pos[i3 + 2] += v[i3 + 2] * dt;
      if (pos[i3 + 1] < 0.03 && this.grav[i] > 0) { if (this.bounce[i] > 0) { pos[i3 + 1] = 0.03; v[i3 + 1] *= -this.bounce[i]; v[i3] *= 0.6; v[i3 + 2] *= 0.6; } else { v[i3] = v[i3 + 1] = v[i3 + 2] = 0; pos[i3 + 1] = 0.03; } }
      size[i] = this.s0[i] + (this.s1[i] - this.s0[i]) * t;
      col[i4] = this.c0[i4] + (this.c1[i3] - this.c0[i4]) * t; col[i4 + 1] = this.c0[i4 + 1] + (this.c1[i3 + 1] - this.c0[i4 + 1]) * t; col[i4 + 2] = this.c0[i4 + 2] + (this.c1[i3 + 2] - this.c0[i4 + 2]) * t;
      col[i4 + 3] = this.c0[i4 + 3] * (1 - t) * Math.min(1, t * 12);
    }
    this.flush();
  }
}

const Z = new THREE.Vector3(0, 0, 1), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _n = new THREE.Vector3();

export class Effects {
  constructor(scene, tex, quality) {
    this.scene = scene; this.tex = tex; this.q = quality;
    this.add = new ParticleSystem(Math.max(300, quality.particles * 0.45 | 0), tex.soft, true);
    this.smoke = new ParticleSystem(Math.max(200, quality.particles * 0.55 | 0), tex.smoke, false);
    this.glowTex = tex.glow;
    scene.add(this.smoke.points, this.add.points);
    // decal pools
    this.decalGeo = new THREE.PlaneGeometry(1, 1);
    const dm = (map, opacity = 1) => new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, opacity, color: 0xffffff, fog: true });
    this.decalMats = { blood: dm(tex.blood), spray: dm(tex.bloodSpray), hole: dm(tex.hole), scorch: dm(tex.scorch, 0.85) };
    this.decalPools = {};
    for (const [k, n] of [['blood', quality.decals], ['hole', quality.decals], ['scorch', 8]]) {
      const arr = []; for (let i = 0; i < n; i++) { const m = new THREE.Mesh(this.decalGeo, this.decalMats[k === 'blood' ? (i % 2 ? 'blood' : 'spray') : k]); m.visible = false; m.frustumCulled = true; scene.add(m); arr.push(m); }
      this.decalPools[k] = { arr, i: 0 };
    }
    // tracers
    this.maxTracers = 24; this.tr = { pos: new Float32Array(this.maxTracers * 6), col: new Float32Array(this.maxTracers * 6), life: new Float32Array(this.maxTracers), i: 0 };
    const tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.BufferAttribute(this.tr.pos, 3).setUsage(THREE.DynamicDrawUsage)); tg.setAttribute('color', new THREE.BufferAttribute(this.tr.col, 3).setUsage(THREE.DynamicDrawUsage));
    tg.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    this.tracerLines = new THREE.LineSegments(tg, new THREE.LineBasicMaterial({ vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false }));
    this.tracerLines.frustumCulled = false; scene.add(this.tracerLines);
    // casings
    this.nCas = 28; const cg = new THREE.CylinderGeometry(0.012, 0.012, 0.05, 5);
    this.casings = new THREE.InstancedMesh(cg, new THREE.MeshStandardMaterial({ color: 0xb08a30, metalness: 0.9, roughness: 0.35 }), this.nCas); this.casings.frustumCulled = false;
    this.cas = { p: new Float32Array(this.nCas * 3), v: new Float32Array(this.nCas * 3), r: new Float32Array(this.nCas * 3), life: new Float32Array(this.nCas), i: 0 };
    this._m = new THREE.Matrix4(); this._e = new THREE.Euler(); const zero = new THREE.Matrix4().makeScale(0, 0, 0); for (let i = 0; i < this.nCas; i++) this.casings.setMatrixAt(i, zero);
    scene.add(this.casings);
    // fx lights
    this.lights = [0, 1].map(() => { const l = new THREE.PointLight(0xffaa55, 0, 18, 2); scene.add(l); return { l, t: 0, dur: 0.1, peak: 0 }; });
    // shockwave rings
    this.rings = []; const rg = new THREE.RingGeometry(0.85, 1, 40); rg.rotateX(-Math.PI / 2);
    for (let i = 0; i < 3; i++) { const m = new THREE.Mesh(rg, new THREE.MeshBasicMaterial({ color: 0xff8040, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false })); m.visible = false; scene.add(m); this.rings.push({ m, t: 0, dur: 0.6, max: 8 }); }
    // atmosphere: motes + mist
    this.motes = new ParticleSystem(Math.max(1, quality.motes), tex.soft, true);
    this.mist = new ParticleSystem(Math.max(1, quality.mist || 1), tex.smoke, false);
    this.useMist = quality.mist > 0; this.useMotes = quality.motes > 0;
    scene.add(this.motes.points); if (this.useMist) scene.add(this.mist.points);
    this._atmoInit = false; this.shake = 0;
  }

  setQuality(q) { this.q = q; }
  reset() {
    for (const s of [this.add, this.smoke, this.motes, this.mist]) { s.life.fill(0); s.size.fill(0); s.col.fill(0); s.flush(); }
    for (const k in this.decalPools) for (const m of this.decalPools[k].arr) m.visible = false;
    this.tr.life.fill(0); this.cas.life.fill(0); this._atmoInit = false;
    for (const l of this.lights) { l.l.intensity = 0; l.t = 0; l.peak = 0; }
    for (const r of this.rings) { r.m.visible = false; r.t = 0; }
  }

  // ---------- high level ----------
  sparks(x, y, z, nx, ny, nz, n = 6) {
    for (let i = 0; i < n; i++) this.add.spawn(x, y, z, nx * rr(1, 4) + rr(-2, 2), ny * rr(1, 4) + rr(0, 2.5), nz * rr(1, 4) + rr(-2, 2), 0.05, 0.015, rr(0.2, 0.5), 1, rr(0.6, 0.9), 0.3, 1, 9, 0.5, 1, 0.3, 0.05, 0.3);
  }
  impact(x, y, z, nx, ny, nz, metal = false) {
    this.sparks(x, y, z, nx, ny, nz, metal ? 8 : 4);
    for (let i = 0; i < 2; i++) this.smoke.spawn(x + nx * 0.05, y + ny * 0.05, z + nz * 0.05, nx * 0.6 + rr(-0.2, 0.2), ny * 0.6 + rr(0, 0.3), nz * 0.6 + rr(-0.2, 0.2), 0.1, 0.55, rr(0.5, 0.9), 0.5, 0.48, 0.44, 0.35, -0.1, 1.5);
  }
  blood(x, y, z, dx, dy, dz, n = 8, scale = 1) {
    for (let i = 0; i < n; i++) this.smoke.spawn(x, y, z, dx * rr(0.5, 3) + rr(-1.2, 1.2), dy * 2 + rr(0, 1.8), dz * rr(0.5, 3) + rr(-1.2, 1.2), 0.07 * scale, 0.03 * scale, rr(0.35, 0.8), 0.45, 0.02, 0.02, 0.9, 11, 0.8, 0.25, 0.01, 0.01, 0);
    this.smoke.spawn(x, y, z, dx * 0.5, 0.2, dz * 0.5, 0.2 * scale, 0.7 * scale, 0.5, 0.35, 0.02, 0.02, 0.35, 0, 2);
  }
  acid(x, y, z, n = 10) {
    for (let i = 0; i < n; i++) this.add.spawn(x, y, z, rr(-2.5, 2.5), rr(0.5, 4), rr(-2.5, 2.5), 0.12, 0.03, rr(0.3, 0.7), 0.3, 1, 0.1, 0.9, 9, 0.4, 0.1, 0.5, 0.05);
  }
  puff(x, y, z, size = 1, r = 0.4, g = 0.38, b = 0.35, a = 0.4, n = 3) {
    for (let i = 0; i < n; i++) this.smoke.spawn(x + rr(-0.2, 0.2), y, z + rr(-0.2, 0.2), rr(-0.3, 0.3), rr(0.2, 0.7), rr(-0.3, 0.3), size * 0.4, size * 1.8, rr(1.2, 2.5), r, g, b, a, -0.05, 0.6);
  }
  muzzleSmoke(x, y, z, dx, dy, dz) { this.smoke.spawn(x, y, z, dx * 1.2 + rr(-0.1, 0.1), dy * 1.2 + 0.2, dz * 1.2 + rr(-0.1, 0.1), 0.08, 0.5, rr(0.6, 1.1), 0.6, 0.58, 0.55, 0.22, -0.2, 1.8); }
  explosion(x, y, z, radius = 5, shake = 1) {
    for (let i = 0; i < 26; i++) this.add.spawn(x + rr(-0.5, 0.5), y + rr(0, 0.6), z + rr(-0.5, 0.5), rr(-1, 1) * radius * 0.9, rr(0.2, 1.4) * radius * 0.8, rr(-1, 1) * radius * 0.9, 0.9 * (radius / 4), 0.15, rr(0.4, 0.9), 1, 0.7, 0.2, 0.9, -1, 2.5, 1, 0.15, 0.02);
    for (let i = 0; i < 16; i++) this.smoke.spawn(x + rr(-0.8, 0.8), y + rr(0, 1), z + rr(-0.8, 0.8), rr(-1, 1) * 2.4, rr(0.5, 3), rr(-1, 1) * 2.4, 0.8, 3.4 * (radius / 4), rr(1.8, 3.6), 0.12, 0.11, 0.1, 0.65, -0.4, 1.2, 0.22, 0.2, 0.18);
    for (let i = 0; i < 30; i++) this.add.spawn(x, y + 0.3, z, rr(-1, 1) * radius * 1.8, rr(0.5, 1.6) * radius * 1.2, rr(-1, 1) * radius * 1.8, 0.07, 0.02, rr(0.5, 1.3), 1, 0.8, 0.3, 1, 11, 0.3, 1, 0.3, 0.05, 0.35);
    this.flashLight(x, y + 1.2, z, 0xff8a3a, 90 * (radius / 5), 0.7, 26);
    this.ring(x, y + 0.1, z, radius * 0.9, 0.45, 0xffa050);
    this.shake = Math.max(this.shake, shake);
    this.decal('scorch', x, 0.02, z, 0, 1, 0, radius * 0.9);
  }
  fireSource(x, y, z, size = 1) { this.add.spawn(x + rr(-0.15, 0.15) * size, y, z + rr(-0.15, 0.15) * size, rr(-0.15, 0.15), rr(0.8, 1.6), rr(-0.15, 0.15), 0.5 * size, 0.1, rr(0.5, 0.9), 1, 0.55, 0.12, 0.55, -0.3, 0.6, 0.9, 0.12, 0.02); if (Math.random() < 0.3) this.smoke.spawn(x, y + 0.6 * size, z, rr(-0.1, 0.1), 0.8, rr(-0.1, 0.1), 0.4 * size, 1.4 * size, 2, 0.1, 0.1, 0.1, 0.3, -0.2, 0.3); if (Math.random() < 0.1) this.add.spawn(x, y + 0.2, z, rr(-0.5, 0.5), rr(1.5, 3), rr(-0.5, 0.5), 0.04, 0.01, rr(0.6, 1.2), 1, 0.6, 0.2, 1, 1.2, 0.2); }
  steamSource(x, y, z, dx, dy, dz) { this.smoke.spawn(x, y, z, dx * rr(1, 2) + rr(-0.2, 0.2), dy * rr(1, 2), dz * rr(1, 2) + rr(-0.2, 0.2), 0.15, 1.2, rr(0.8, 1.4), 0.75, 0.78, 0.8, 0.28, -0.2, 0.9); }
  sparkSource(x, y, z) { for (let i = 0; i < 8; i++) this.add.spawn(x, y, z, rr(-2, 2), rr(-1, 2), rr(-2, 2), 0.05, 0.01, rr(0.25, 0.6), 0.6, 0.8, 1, 1, 8, 0.3, 0.2, 0.4, 1, 0.35); this.flashLight(x, y - 0.2, z, 0x88aaff, 8, 0.12, 10); }
  gib(x, y, z, n = 14) { for (let i = 0; i < n; i++) this.smoke.spawn(x + rr(-0.3, 0.3), y + rr(0, 1), z + rr(-0.3, 0.3), rr(-1, 1) * 3, rr(1, 4), rr(-1, 1) * 3, 0.12, 0.05, rr(0.6, 1.2), 0.4, 0.02, 0.02, 0.95, 10, 0.4, 0.2, 0.01, 0.01, 0.25); }

  flashLight(x, y, z, color, intensity, dur, range = 15) {
    let s = this.lights[0]; if (s.t > this.lights[1].t) s = this.lights[1];
    s.l.position.set(x, y, z); s.l.color.set(color); s.l.distance = range; s.peak = intensity; s.dur = dur; s.t = dur; s.l.intensity = intensity;
  }
  ring(x, y, z, max, dur, color = 0xff8040) {
    const r = this.rings.find((q) => !q.m.visible) || this.rings[0];
    r.m.position.set(x, y, z); r.t = dur; r.dur = dur; r.max = max; r.m.visible = true; r.m.material.color.set(color);
  }

  decal(kind, x, y, z, nx, ny, nz, size = 0.5, rotate = true) {
    const pool = this.decalPools[kind === 'spray' ? 'blood' : kind]; if (!pool) return;
    const m = pool.arr[pool.i]; pool.i = (pool.i + 1) % pool.arr.length;
    _n.set(nx, ny, nz); _q.setFromUnitVectors(Z, _n);
    if (rotate) { _q2.setFromAxisAngle(Z, Math.random() * 6.283); _q.multiply(_q2); }
    m.quaternion.copy(_q); m.position.set(x + nx * 0.015, y + ny * 0.015, z + nz * 0.015); m.scale.set(size, size, 1); m.visible = true;
  }

  tracer(x0, y0, z0, x1, y1, z1, r = 1, g = 0.8, b = 0.4) {
    const t = this.tr, i = t.i; t.i = (i + 1) % this.maxTracers; const k = i * 6;
    t.pos[k] = x0; t.pos[k + 1] = y0; t.pos[k + 2] = z0; t.pos[k + 3] = x1; t.pos[k + 4] = y1; t.pos[k + 5] = z1;
    t.col[k] = r; t.col[k + 1] = g; t.col[k + 2] = b; t.col[k + 3] = r * 0.2; t.col[k + 4] = g * 0.2; t.col[k + 5] = b * 0.2; t.life[i] = 0.07;
  }

  casing(x, y, z, vx, vy, vz) {
    const c = this.cas, i = c.i, k = i * 3; c.i = (i + 1) % this.nCas;
    c.p[k] = x; c.p[k + 1] = y; c.p[k + 2] = z; c.v[k] = vx; c.v[k + 1] = vy; c.v[k + 2] = vz; c.r[k] = Math.random() * 6; c.r[k + 1] = Math.random() * 6; c.r[k + 2] = Math.random() * 6; c.life[i] = 2.2;
  }

  // ---------- update ----------
  update(dt, camPos, camera) {
    this.add.update(dt); this.smoke.update(dt);
    // fx lights
    for (const s of this.lights) if (s.t > 0) { s.t -= dt; s.l.intensity = Math.max(0, s.peak * (s.t / s.dur)); if (s.t <= 0) s.l.intensity = 0; }
    // rings
    for (const r of this.rings) if (r.m.visible) { r.t -= dt; const k = 1 - r.t / r.dur; if (k >= 1) { r.m.visible = false; continue; } r.m.scale.setScalar(Math.max(0.1, r.max * k)); r.m.material.opacity = (1 - k) * 0.8; }
    // tracers
    const t = this.tr; let dirty = false;
    for (let i = 0; i < this.maxTracers; i++) if (t.life[i] > 0) { t.life[i] -= dt; if (t.life[i] <= 0) { t.pos.fill(0, i * 6, i * 6 + 6); } dirty = true; }
    if (dirty) this.tracerLines.geometry.attributes.position.needsUpdate = true;
    // casings
    const c = this.cas; let cd = false; const m = this._m, e = this._e;
    for (let i = 0; i < this.nCas; i++) {
      if (c.life[i] <= 0) continue; c.life[i] -= dt; const k = i * 3; cd = true;
      c.v[k + 1] -= 9.8 * dt; c.p[k] += c.v[k] * dt; c.p[k + 1] += c.v[k + 1] * dt; c.p[k + 2] += c.v[k + 2] * dt;
      if (c.p[k + 1] < 0.02) { c.p[k + 1] = 0.02; c.v[k + 1] *= -0.35; c.v[k] *= 0.5; c.v[k + 2] *= 0.5; }
      c.r[k] += dt * 9; c.r[k + 2] += dt * 6;
      if (c.life[i] <= 0) m.makeScale(0, 0, 0); else { e.set(c.r[k], c.r[k + 1], c.r[k + 2]); m.makeRotationFromEuler(e); m.setPosition(c.p[k], c.p[k + 1], c.p[k + 2]); }
      this.casings.setMatrixAt(i, m);
    }
    if (cd) this.casings.instanceMatrix.needsUpdate = true;
    this._atmosphere(dt, camPos);
    this.shake = Math.max(0, this.shake - dt * 2.2);
  }

  _atmosphere(dt, p) {
    const M = this.motes, S = this.mist, R = 12;
    if (!this._atmoInit) {
      this._atmoInit = true;
      for (let i = 0; i < M.count; i++) { M.pos[i * 3] = p.x + rr(-R, R); M.pos[i * 3 + 1] = rr(0.2, 4); M.pos[i * 3 + 2] = p.z + rr(-R, R); M.v[i * 3] = rr(-0.05, 0.05); M.v[i * 3 + 1] = rr(-0.02, 0.04); M.v[i * 3 + 2] = rr(-0.05, 0.05); M.size[i] = rr(0.025, 0.055); M.col[i * 4] = 0.7; M.col[i * 4 + 1] = 0.7; M.col[i * 4 + 2] = 0.65; M.col[i * 4 + 3] = rr(0.12, 0.4); }
      for (let i = 0; i < S.count; i++) { S.pos[i * 3] = p.x + rr(-16, 16); S.pos[i * 3 + 1] = rr(0.3, 1.4); S.pos[i * 3 + 2] = p.z + rr(-16, 16); S.v[i * 3] = rr(-0.2, 0.2); S.v[i * 3 + 2] = rr(-0.2, 0.2); S.size[i] = rr(3, 6); S.col[i * 4] = 0.5; S.col[i * 4 + 1] = 0.55; S.col[i * 4 + 2] = 0.58; S.col[i * 4 + 3] = 0.045; }
    }
    if (this.useMotes) {
      for (let i = 0; i < M.count; i++) {
        const k = i * 3; M.pos[k] += M.v[k] * dt; M.pos[k + 1] += M.v[k + 1] * dt; M.pos[k + 2] += M.v[k + 2] * dt;
        if (M.pos[k] - p.x > R) M.pos[k] -= 2 * R; else if (M.pos[k] - p.x < -R) M.pos[k] += 2 * R;
        if (M.pos[k + 2] - p.z > R) M.pos[k + 2] -= 2 * R; else if (M.pos[k + 2] - p.z < -R) M.pos[k + 2] += 2 * R;
        if (M.pos[k + 1] > 4.5) M.pos[k + 1] = 0.2; else if (M.pos[k + 1] < 0.1) M.pos[k + 1] = 4.2;
      }
      M.flush();
    }
    if (this.useMist) {
      for (let i = 0; i < S.count; i++) {
        const k = i * 3; S.pos[k] += S.v[k] * dt; S.pos[k + 2] += S.v[k + 2] * dt;
        if (S.pos[k] - p.x > 16) S.pos[k] -= 32; else if (S.pos[k] - p.x < -16) S.pos[k] += 32;
        if (S.pos[k + 2] - p.z > 16) S.pos[k + 2] -= 32; else if (S.pos[k + 2] - p.z < -16) S.pos[k + 2] += 32;
      }
      S.flush();
    }
  }
}
