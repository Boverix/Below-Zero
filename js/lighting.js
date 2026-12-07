// Dynamic light pool (nearest N baked-light sources become real point lights) + flashlight.
import * as THREE from 'three';

const SCALE = 17;

export class LightPool {
  constructor(scene, count) {
    this.scene = scene; this.slots = []; this.t = 0; this.setCount(count);
  }
  setCount(n) {
    for (const s of this.slots) { this.scene.remove(s.light); s.light.dispose && s.light.dispose(); }
    this.slots = [];
    for (let i = 0; i < n; i++) { const l = new THREE.PointLight(0xffffff, 0, 16, 2); l.castShadow = false; this.scene.add(l); this.slots.push({ light: l, src: null, want: null, cur: 0 }); }
  }
  clear() { for (const s of this.slots) { s.src = s.want = null; s.cur = 0; s.light.intensity = 0; } }

  update(dt, level, eye, world) {
    this.t -= dt;
    if (this.t <= 0 && level) {
      this.t = 0.2; const cand = [];
      for (const L of level.lights) {
        if (!L.dyn) continue; const dx = L.x - eye.x, dz = L.z - eye.z, d2 = dx * dx + dz * dz; if (d2 > 24 * 24) continue;
        let score = d2; if (d2 > 6) { if (!world.los2d(eye.x, eye.z, L.x, L.z)) score *= 5; }
        cand.push([score, L]);
      }
      cand.sort((a, b) => a[0] - b[0]);
      const top = cand.slice(0, this.slots.length).map((c) => c[1]);
      // keep existing assignments that are still in the top set
      const free = [];
      for (const s of this.slots) { if (s.want && top.includes(s.want)) top.splice(top.indexOf(s.want), 1); else { s.want = null; free.push(s); } }
      for (const s of free) { if (top.length) s.want = top.shift(); }
    }
    for (const s of this.slots) {
      if (s.src !== s.want) { s.cur += (0 - s.cur) * Math.min(1, dt * 14); if (s.cur < 0.4) { s.src = s.want; if (s.src) { s.light.position.set(s.src.x, s.src.y - 0.25, s.src.z); s.light.color.setRGB(s.src.col[0], s.src.col[1], s.src.col[2]); s.light.distance = s.src.range + 6; } } }
      const target = s.src ? s.src.str * SCALE * s.src.f : 0;
      s.cur += (target - s.cur) * Math.min(1, dt * (s.src === s.want ? 18 : 14));
      s.light.intensity = s.cur < 0.05 ? 0 : s.cur;
    }
  }
}

export class Flashlight {
  constructor(camera, quality) {
    this.camera = camera;
    this.spot = new THREE.SpotLight(0xe8f0ff, 0, 40, 0.46, 0.55, 1.6);
    this.spot.position.set(0.12, -0.08, 0); this.spot.target.position.set(0, 0, -5);
    camera.add(this.spot); camera.add(this.spot.target); this.apply(quality); this.on = false; this.k = 0; this.flick = 0;
  }
  apply(q) {
    const s = this.spot; s.castShadow = !!q.shadows;
    if (q.shadows) { s.shadow.mapSize.set(q.shadowMap, q.shadowMap); s.shadow.camera.near = 0.3; s.shadow.camera.far = 32; s.shadow.bias = -0.0006; s.shadow.normalBias = 0.03; if (s.shadow.map) { s.shadow.map.dispose(); s.shadow.map = null; } }
  }
  update(dt, on, battery) {
    this.on = on; let target = on ? 1 : 0;
    if (on && battery < 15) { this.flick -= dt; if (this.flick < -0.5) this.flick = Math.random() * 0.4; target = this.flick > 0 && this.flick < 0.18 ? 0.1 : 0.55; }
    this.k += (target - this.k) * Math.min(1, dt * 30); this.spot.intensity = this.k * 70;
  }
}
