// Procedural texture + material library (canvas based; no external image files).
import * as THREE from 'three';
import { mulberry32, nextFrame } from './utils.js';

// ---------- noise fields (tileable) ----------
function field(size, freq, oct, seed) {
  const rnd = mulberry32(seed), out = new Float32Array(size * size);
  let amp = 1, total = 0;
  for (let o = 0; o < oct; o++) {
    const f = freq << o, lat = new Float32Array(f * f);
    for (let i = 0; i < lat.length; i++) lat[i] = rnd();
    const cell = size / f;
    for (let y = 0; y < size; y++) {
      const fy = y / cell, y0 = Math.floor(fy), ty = fy - y0, sy = ty * ty * (3 - 2 * ty), ya = y0 % f, yb = (y0 + 1) % f;
      for (let x = 0; x < size; x++) {
        const fx = x / cell, x0 = Math.floor(fx), tx = fx - x0, sx = tx * tx * (3 - 2 * tx), xa = x0 % f, xb = (x0 + 1) % f;
        const a = lat[ya * f + xa], b = lat[ya * f + xb], c = lat[yb * f + xa], d = lat[yb * f + xb];
        out[y * size + x] += amp * ((a + (b - a) * sx) + ((c + (d - c) * sx) - (a + (b - a) * sx)) * sy);
      }
    }
    total += amp; amp *= 0.5;
  }
  for (let i = 0; i < out.length; i++) out[i] /= total;
  return out;
}

function canvas(size) { const c = document.createElement('canvas'); c.width = c.height = size; return c; }

/** Fill canvas from per-pixel function f(x,y,i,out). */
function fillPx(ctx, size, f) {
  const img = ctx.createImageData(size, size), d = img.data, out = [0, 0, 0];
  for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++, i++) {
    f(x, y, i, out);
    const k = i * 4; d[k] = out[0]; d[k + 1] = out[1]; d[k + 2] = out[2]; d[k + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
}

function normalFrom(srcCanvas, strength = 2.2) {
  const size = srcCanvas.width, s = srcCanvas.getContext('2d').getImageData(0, 0, size, size).data;
  const h = new Float32Array(size * size);
  for (let i = 0; i < h.length; i++) h[i] = (s[i * 4] * 0.3 + s[i * 4 + 1] * 0.55 + s[i * 4 + 2] * 0.15) / 255;
  const c = canvas(size), ctx = c.getContext('2d'), img = ctx.createImageData(size, size), d = img.data;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const xl = (x - 1 + size) % size, xr = (x + 1) % size, yu = (y - 1 + size) % size, yd = (y + 1) % size;
    const dx = (h[y * size + xr] - h[y * size + xl]) * strength, dy = (h[yd * size + x] - h[yu * size + x]) * strength;
    const l = 1 / Math.hypot(dx, dy, 1), k = (y * size + x) * 4;
    d[k] = (-dx * l * 0.5 + 0.5) * 255; d[k + 1] = (dy * l * 0.5 + 0.5) * 255; d[k + 2] = (l * 0.5 + 0.5) * 255; d[k + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

function toTex(c, srgb = true, aniso = 4) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = aniso; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

const clamp255 = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);
function crack(ctx, size, rnd, n, color = 'rgba(15,14,12,0.7)') {
  ctx.strokeStyle = color; ctx.lineCap = 'round';
  for (let k = 0; k < n; k++) {
    let x = rnd() * size, y = rnd() * size, a = rnd() * 6.28;
    ctx.lineWidth = 0.6 + rnd() * 1.2; ctx.beginPath(); ctx.moveTo(x, y);
    const len = 8 + rnd() * 24;
    for (let i = 0; i < len; i++) { a += (rnd() - 0.5) * 0.9; x += Math.cos(a) * size * 0.012; y += Math.sin(a) * size * 0.012; ctx.lineTo(x, y); }
    ctx.stroke();
  }
}
function streaks(ctx, size, rnd, n, color) {
  for (let k = 0; k < n; k++) {
    const x = rnd() * size, y = rnd() * size * 0.6, l = size * (0.1 + rnd() * 0.5), w = 1 + rnd() * 5;
    const g = ctx.createLinearGradient(0, y, 0, y + l); g.addColorStop(0, color); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(x, y, w, l);
  }
}
function blotches(ctx, size, rnd, n, rgb, aMax, rMin, rMax) {
  for (let k = 0; k < n; k++) {
    const x = rnd() * size, y = rnd() * size, r = rMin + rnd() * (rMax - rMin);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, `rgba(${rgb},${aMax * rnd()})`); g.addColorStop(1, `rgba(${rgb},0)`);
    ctx.fillStyle = g;
    for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) { if ((ox && x + ox + r < 0) || false) continue; ctx.save(); ctx.translate(ox, oy); ctx.fillRect(x - r, y - r, r * 2, r * 2); ctx.restore(); }
  }
}

// ---------- texture painters ----------
const PAINT = {
  concrete(ctx, S, F, rnd) {
    fillPx(ctx, S, (x, y, i, o) => { const v = 0.42 + F.A[i] * 0.4 + (F.B[i] - 0.5) * 0.22 + (rnd() - 0.5) * 0.05; o[0] = clamp255(v * 200); o[1] = clamp255(v * 196); o[2] = clamp255(v * 188); });
    blotches(ctx, S, rnd, 10, '30,28,24', 0.45, S * 0.05, S * 0.18);
    streaks(ctx, S, rnd, 14, 'rgba(25,24,20,0.5)'); crack(ctx, S, rnd, 5);
  },
  tunnel(ctx, S, F, rnd) {
    fillPx(ctx, S, (x, y, i, o) => { const v = 0.28 + F.A[i] * 0.34 + (F.C[i] - 0.5) * 0.2; o[0] = clamp255(v * 190); o[1] = clamp255(v * 186); o[2] = clamp255(v * 178); });
    blotches(ctx, S, rnd, 14, '14,12,10', 0.6, S * 0.06, S * 0.2); streaks(ctx, S, rnd, 20, 'rgba(20,18,12,0.6)');
    ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = 2; for (let k = 1; k < 4; k++) { ctx.beginPath(); ctx.moveTo(0, S * k / 4); ctx.lineTo(S, S * k / 4); ctx.stroke(); }
    crack(ctx, S, rnd, 4);
  },
  brick(ctx, S, F, rnd) {
    ctx.fillStyle = '#2a2622'; ctx.fillRect(0, 0, S, S);
    const rows = 8, bh = S / rows, bw = S / 4;
    for (let r = 0; r < rows; r++) for (let c = -1; c < 5; c++) {
      const off = (r % 2) * bw / 2, x = c * bw + off + 2, y = r * bh + 2;
      const v = 0.55 + rnd() * 0.45, base = [128 * v, 62 * v, 46 * v];
      ctx.fillStyle = `rgb(${base[0] | 0},${base[1] | 0},${base[2] | 0})`; ctx.fillRect(x, y, bw - 4, bh - 4);
      if (rnd() < 0.12) { ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fillRect(x + rnd() * bw * 0.5, y + rnd() * bh * 0.4, bw * 0.3, bh * 0.4); }
    }
    const img = ctx.getImageData(0, 0, S, S), d = img.data;
    for (let i = 0; i < S * S; i++) { const n = 0.55 + F.A[i] * 0.7; d[i * 4] *= n; d[i * 4 + 1] *= n; d[i * 4 + 2] *= n; }
    ctx.putImageData(img, 0, 0); blotches(ctx, S, rnd, 8, '10,10,8', 0.5, S * 0.05, S * 0.15); streaks(ctx, S, rnd, 10, 'rgba(10,10,8,0.5)');
  },
  tile(ctx, S, F, rnd) {
    const n = 8, t = S / n;
    ctx.fillStyle = '#3c423c'; ctx.fillRect(0, 0, S, S);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const v = 0.75 + rnd() * 0.25; ctx.fillStyle = `rgb(${150 * v | 0},${162 * v | 0},${150 * v | 0})`; ctx.fillRect(x * t + 1.5, y * t + 1.5, t - 3, t - 3);
    }
    const img = ctx.getImageData(0, 0, S, S), d = img.data;
    for (let i = 0; i < S * S; i++) { const n2 = 0.4 + F.A[i] * 0.8; d[i * 4] *= n2; d[i * 4 + 1] *= n2; d[i * 4 + 2] *= n2; }
    ctx.putImageData(img, 0, 0); streaks(ctx, S, rnd, 16, 'rgba(15,14,8,0.6)'); crack(ctx, S, rnd, 6); blotches(ctx, S, rnd, 8, '20,18,10', 0.5, S * 0.05, S * 0.14);
  },
  labTile(ctx, S, F, rnd) {
    fillPx(ctx, S, (x, y, i, o) => { const v = 0.62 + F.A[i] * 0.22; o[0] = clamp255(v * 190); o[1] = clamp255(v * 205); o[2] = clamp255(v * 205); });
    ctx.strokeStyle = 'rgba(30,45,50,0.8)'; ctx.lineWidth = 3;
    for (let k = 0; k <= 4; k++) { ctx.beginPath(); ctx.moveTo(k * S / 4, 0); ctx.lineTo(k * S / 4, S); ctx.moveTo(0, k * S / 4); ctx.lineTo(S, k * S / 4); ctx.stroke(); }
    ctx.fillStyle = 'rgba(40,60,70,0.55)'; for (let k = 0; k < 4; k++) for (let j = 0; j < 4; j++) { ctx.fillRect(k * S / 4 + 8, j * S / 4 + 8, 4, 4); ctx.fillRect((k + 1) * S / 4 - 12, (j + 1) * S / 4 - 12, 4, 4); }
    streaks(ctx, S, rnd, 8, 'rgba(25,40,20,0.45)'); blotches(ctx, S, rnd, 6, '30,38,20', 0.4, S * 0.04, S * 0.12);
  },
  rustMetal(ctx, S, F, rnd) {
    fillPx(ctx, S, (x, y, i, o) => {
      const r = F.A[i], m = Math.max(0, (F.B[i] - 0.42) * 2.2), base = 0.35 + F.C[i] * 0.25;
      o[0] = clamp255((base * 150) * (1 - m) + (150 + F.B[i] * 60) * m * 0.9); o[1] = clamp255((base * 150) * (1 - m) + (70 + r * 30) * m * 0.9); o[2] = clamp255((base * 150) * (1 - m) + 34 * m);
    });
    ctx.strokeStyle = 'rgba(0,0,0,0.65)'; ctx.lineWidth = 3;
    for (let k = 0; k <= 2; k++) { ctx.beginPath(); ctx.moveTo(k * S / 2, 0); ctx.lineTo(k * S / 2, S); ctx.moveTo(0, k * S / 2); ctx.lineTo(S, k * S / 2); ctx.stroke(); }
    ctx.fillStyle = 'rgba(30,26,22,0.9)';
    for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) for (const [ox, oy] of [[10, 10], [S / 2 - 10, 10], [10, S / 2 - 10], [S / 2 - 10, S / 2 - 10]]) { ctx.beginPath(); ctx.arc(a * S / 2 + ox, b * S / 2 + oy, 3, 0, 6.3); ctx.fill(); }
    streaks(ctx, S, rnd, 22, 'rgba(70,30,10,0.55)');
  },
  darkMetal(ctx, S, F, rnd) {
    fillPx(ctx, S, (x, y, i, o) => { const v = 0.22 + F.A[i] * 0.22 + (rnd() - 0.5) * 0.03; o[0] = clamp255(v * 150); o[1] = clamp255(v * 158); o[2] = clamp255(v * 165); });
    ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = 2; ctx.strokeRect(2, 2, S - 4, S - 4);
    ctx.strokeStyle = 'rgba(180,190,200,0.18)'; for (let k = 0; k < 30; k++) { const x = rnd() * S, y = rnd() * S; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (rnd() - 0.5) * 40, y + (rnd() - 0.5) * 6); ctx.stroke(); }
    blotches(ctx, S, rnd, 6, '90,50,20', 0.35, S * 0.03, S * 0.1);
  },
  grate(ctx, S, F, rnd) {
    ctx.fillStyle = '#0b0b0c'; ctx.fillRect(0, 0, S, S);
    const n = 16, t = S / n;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { ctx.fillStyle = '#040404'; ctx.fillRect(x * t + 3, y * t + 3, t - 6, t - 6); }
    ctx.fillStyle = 'rgba(120,115,105,0.9)'; for (let k = 0; k < n; k++) { ctx.fillRect(k * t, 0, 3, S); ctx.fillRect(0, k * t, S, 3); }
    const img = ctx.getImageData(0, 0, S, S), d = img.data;
    for (let i = 0; i < S * S; i++) { const n2 = 0.5 + F.A[i] * 0.9; d[i * 4] *= n2; d[i * 4 + 1] *= n2 * 0.92; d[i * 4 + 2] *= n2 * 0.85; }
    ctx.putImageData(img, 0, 0);
  },
  floorConcrete(ctx, S, F, rnd) {
    fillPx(ctx, S, (x, y, i, o) => { const v = 0.3 + F.A[i] * 0.32 + (F.C[i] - 0.5) * 0.16 + (rnd() - 0.5) * 0.06; o[0] = clamp255(v * 190); o[1] = clamp255(v * 186); o[2] = clamp255(v * 178); });
    blotches(ctx, S, rnd, 12, '12,10,8', 0.55, S * 0.05, S * 0.2); blotches(ctx, S, rnd, 3, '70,20,14', 0.4, S * 0.04, S * 0.1); crack(ctx, S, rnd, 5);
    ctx.strokeStyle = 'rgba(0,0,0,0.4)'; ctx.lineWidth = 2; ctx.strokeRect(0, 0, S, S);
  },
  ballast(ctx, S, F, rnd) {
    fillPx(ctx, S, (x, y, i, o) => { const v = 0.18 + F.B[i] * 0.4 * (0.5 + rnd() * 0.8); o[0] = clamp255(v * 170); o[1] = clamp255(v * 165); o[2] = clamp255(v * 158); });
    blotches(ctx, S, rnd, 8, '8,8,8', 0.6, S * 0.06, S * 0.18);
  },
  floorTile(ctx, S, F, rnd) {
    const n = 4, t = S / n;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const v = ((x + y) & 1 ? 0.62 : 0.46) + rnd() * 0.08; ctx.fillStyle = `rgb(${150 * v | 0},${150 * v | 0},${140 * v | 0})`; ctx.fillRect(x * t, y * t, t, t); }
    const img = ctx.getImageData(0, 0, S, S), d = img.data;
    for (let i = 0; i < S * S; i++) { const n2 = 0.35 + F.A[i] * 0.9; d[i * 4] *= n2; d[i * 4 + 1] *= n2; d[i * 4 + 2] *= n2; }
    ctx.putImageData(img, 0, 0); ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = 2;
    for (let k = 0; k <= n; k++) { ctx.beginPath(); ctx.moveTo(k * t, 0); ctx.lineTo(k * t, S); ctx.moveTo(0, k * t); ctx.lineTo(S, k * t); ctx.stroke(); }
    blotches(ctx, S, rnd, 10, '12,10,8', 0.5, S * 0.05, S * 0.16); crack(ctx, S, rnd, 4);
  },
  labFloor(ctx, S, F, rnd) {
    fillPx(ctx, S, (x, y, i, o) => { const v = 0.4 + F.A[i] * 0.16; o[0] = clamp255(v * 140); o[1] = clamp255(v * 160); o[2] = clamp255(v * 170); });
    ctx.strokeStyle = 'rgba(10,20,25,0.7)'; ctx.lineWidth = 2; ctx.strokeRect(1, 1, S - 2, S - 2); ctx.beginPath(); ctx.moveTo(S / 2, 0); ctx.lineTo(S / 2, S); ctx.moveTo(0, S / 2); ctx.lineTo(S, S / 2); ctx.stroke();
    blotches(ctx, S, rnd, 8, '40,12,10', 0.28, S * 0.03, S * 0.1);
  },
  ceil(ctx, S, F, rnd) {
    fillPx(ctx, S, (x, y, i, o) => { const v = 0.2 + F.A[i] * 0.22; o[0] = clamp255(v * 180); o[1] = clamp255(v * 176); o[2] = clamp255(v * 168); });
    ctx.strokeStyle = 'rgba(0,0,0,0.55)'; ctx.lineWidth = 3; ctx.strokeRect(0, 0, S, S); streaks(ctx, S, rnd, 10, 'rgba(10,10,6,0.6)');
    blotches(ctx, S, rnd, 8, '6,6,4', 0.6, S * 0.05, S * 0.2);
  },
  ceilPanel(ctx, S, F, rnd) {
    fillPx(ctx, S, (x, y, i, o) => { const v = 0.4 + F.A[i] * 0.18; o[0] = clamp255(v * 190); o[1] = clamp255(v * 195); o[2] = clamp255(v * 190); });
    ctx.strokeStyle = 'rgba(15,20,20,0.8)'; ctx.lineWidth = 4; for (let k = 0; k <= 2; k++) { ctx.beginPath(); ctx.moveTo(k * S / 2, 0); ctx.lineTo(k * S / 2, S); ctx.moveTo(0, k * S / 2); ctx.lineTo(S, k * S / 2); ctx.stroke(); }
    blotches(ctx, S, rnd, 6, '30,25,10', 0.45, S * 0.05, S * 0.14);
  },
  bunker(ctx, S, F, rnd) {
    fillPx(ctx, S, (x, y, i, o) => { const v = 0.36 + F.A[i] * 0.3 + (F.C[i] - 0.5) * 0.14; o[0] = clamp255(v * 120); o[1] = clamp255(v * 140); o[2] = clamp255(v * 108); });
    ctx.strokeStyle = 'rgba(0,0,0,0.55)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(S / 2, 0); ctx.lineTo(S / 2, S); ctx.stroke(); ctx.beginPath(); ctx.moveTo(0, S * 0.75); ctx.lineTo(S, S * 0.75); ctx.stroke();
    streaks(ctx, S, rnd, 22, 'rgba(20,18,8,0.55)'); blotches(ctx, S, rnd, 10, '24,20,10', 0.5, S * 0.04, S * 0.15); crack(ctx, S, rnd, 4);
    ctx.fillStyle = 'rgba(210,205,180,0.5)'; ctx.font = `bold ${S * 0.09}px Impact, sans-serif`; ctx.fillText('SECTOR', S * 0.08, S * 0.28); ctx.fillText('07-B', S * 0.08, S * 0.38);
  },
  hazard(ctx, S, F, rnd) {
    ctx.fillStyle = '#16140f'; ctx.fillRect(0, 0, S, S);
    ctx.fillStyle = '#b8960f'; const w = S / 6;
    for (let k = -8; k < 16; k++) { ctx.beginPath(); ctx.moveTo(k * w, 0); ctx.lineTo(k * w + w / 2, 0); ctx.lineTo(k * w + w / 2 - S, S); ctx.lineTo(k * w - S, S); ctx.fill(); }
    const img = ctx.getImageData(0, 0, S, S), d = img.data;
    for (let i = 0; i < S * S; i++) { const n = 0.3 + F.A[i] * 0.95; d[i * 4] *= n; d[i * 4 + 1] *= n; d[i * 4 + 2] *= n; }
    ctx.putImageData(img, 0, 0); streaks(ctx, S, rnd, 8, 'rgba(0,0,0,0.5)');
  },
  wood(ctx, S, F, rnd) {
    const n = 5, t = S / n;
    for (let k = 0; k < n; k++) { const v = 0.65 + rnd() * 0.35; ctx.fillStyle = `rgb(${120 * v | 0},${86 * v | 0},${54 * v | 0})`; ctx.fillRect(0, k * t, S, t); ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(0, k * t, S, 2); }
    const img = ctx.getImageData(0, 0, S, S), d = img.data;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const i = y * S + x, g = 0.55 + F.B[(y * S + (x * 7) % S)] * 0.7; d[i * 4] *= g; d[i * 4 + 1] *= g; d[i * 4 + 2] *= g; }
    ctx.putImageData(img, 0, 0); streaks(ctx, S, rnd, 8, 'rgba(0,0,0,0.4)');
  },
  crate(ctx, S, F, rnd) {
    PAINT.wood(ctx, S, F, rnd);
    ctx.strokeStyle = 'rgba(20,16,10,0.9)'; ctx.lineWidth = S * 0.06; ctx.strokeRect(S * 0.03, S * 0.03, S * 0.94, S * 0.94);
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(S, S); ctx.stroke();
    ctx.fillStyle = 'rgba(190,200,160,0.55)'; ctx.font = `bold ${S * 0.1}px Impact, sans-serif`; ctx.fillText('ARMY', S * 0.55, S * 0.2);
  },
  door(ctx, S, F, rnd) {
    fillPx(ctx, S, (x, y, i, o) => { const v = 0.3 + F.A[i] * 0.26; o[0] = clamp255(v * 150); o[1] = clamp255(v * 140); o[2] = clamp255(v * 120); });
    ctx.strokeStyle = 'rgba(0,0,0,0.7)'; ctx.lineWidth = 5; ctx.strokeRect(10, 10, S - 20, S - 20); ctx.strokeRect(S * 0.2, S * 0.18, S * 0.6, S * 0.64);
    ctx.fillStyle = '#a58a14'; for (let k = 0; k < 6; k++) { ctx.beginPath(); ctx.moveTo(S * 0.05 + k * S * 0.16, S * 0.9); ctx.lineTo(S * 0.13 + k * S * 0.16, S * 0.9); ctx.lineTo(S * 0.18 + k * S * 0.16, S * 0.97); ctx.lineTo(S * 0.1 + k * S * 0.16, S * 0.97); ctx.fill(); }
    blotches(ctx, S, rnd, 8, '110,50,16', 0.55, S * 0.04, S * 0.14); streaks(ctx, S, rnd, 14, 'rgba(70,30,10,0.55)');
  },
  secret(ctx, S, F, rnd) {
    PAINT.concrete(ctx, S, F, rnd);
    ctx.strokeStyle = 'rgba(10,10,10,0.85)'; ctx.lineWidth = 3; ctx.strokeRect(S * 0.1, S * 0.05, S * 0.8, S * 0.95);
    ctx.strokeStyle = 'rgba(190,190,170,0.35)'; ctx.lineWidth = 2; for (let k = 0; k < 4; k++) { ctx.beginPath(); ctx.moveTo(S * 0.42 + k * 6, S * 0.5); ctx.lineTo(S * 0.42 + k * 6 + 4, S * 0.62); ctx.stroke(); }
  },
  flesh(ctx, S, F, rnd) {
    fillPx(ctx, S, (x, y, i, o) => { const v = F.A[i], w = F.B[i]; o[0] = clamp255(80 + v * 90 + w * 30); o[1] = clamp255(44 + v * 40); o[2] = clamp255(40 + v * 36); });
    ctx.strokeStyle = 'rgba(90,10,10,0.5)'; ctx.lineWidth = 2; for (let k = 0; k < 30; k++) { ctx.beginPath(); let x = rnd() * S, y = rnd() * S; ctx.moveTo(x, y); for (let j = 0; j < 8; j++) { x += (rnd() - 0.5) * 30; y += (rnd() - 0.5) * 30; ctx.lineTo(x, y); } ctx.stroke(); }
    blotches(ctx, S, rnd, 10, '30,60,30', 0.4, S * 0.04, S * 0.14);
  },
  armor(ctx, S, F, rnd) {
    fillPx(ctx, S, (x, y, i, o) => { const v = 0.24 + F.A[i] * 0.26; o[0] = clamp255(v * 130); o[1] = clamp255(v * 145); o[2] = clamp255(v * 130); });
    ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = 3; ctx.strokeRect(4, 4, S - 8, S - 8); streaks(ctx, S, rnd, 8, 'rgba(10,10,6,0.5)'); crack(ctx, S, rnd, 2);
  },
};

// definitions: key -> {paint, fields seed, normal strength, rough, metal, repeat?}
const DEFS = {
  concrete: { p: 'concrete', rough: 0.95, metal: 0, n: 2.2 },
  tunnel: { p: 'tunnel', rough: 0.97, metal: 0, n: 2.6 },
  brick: { p: 'brick', rough: 0.92, metal: 0, n: 3.2 },
  tile: { p: 'tile', rough: 0.55, metal: 0, n: 2.4 },
  labTile: { p: 'labTile', rough: 0.4, metal: 0.05, n: 1.6 },
  rustMetal: { p: 'rustMetal', rough: 0.7, metal: 0.5, n: 2.6 },
  darkMetal: { p: 'darkMetal', rough: 0.5, metal: 0.65, n: 1.6 },
  grate: { p: 'grate', rough: 0.6, metal: 0.55, n: 3 },
  floorConcrete: { p: 'floorConcrete', rough: 0.88, metal: 0, n: 2 },
  ballast: { p: 'ballast', rough: 1, metal: 0, n: 4 },
  floorTile: { p: 'floorTile', rough: 0.45, metal: 0, n: 2 },
  labFloor: { p: 'labFloor', rough: 0.3, metal: 0.05, n: 1.3 },
  ceil: { p: 'ceil', rough: 1, metal: 0, n: 1.6 },
  ceilPanel: { p: 'ceilPanel', rough: 0.9, metal: 0, n: 1.4 },
  bunker: { p: 'bunker', rough: 0.9, metal: 0, n: 2 },
  hazard: { p: 'hazard', rough: 0.8, metal: 0.1, n: 1.5 },
  wood: { p: 'wood', rough: 0.9, metal: 0, n: 2 },
  crate: { p: 'crate', rough: 0.9, metal: 0, n: 2 },
  door: { p: 'door', rough: 0.65, metal: 0.55, n: 2.2 },
  secret: { p: 'secret', rough: 0.95, metal: 0, n: 2.5 },
  flesh: { p: 'flesh', rough: 0.45, metal: 0, n: 2.8 },
  armor: { p: 'armor', rough: 0.5, metal: 0.5, n: 1.8 },
};

/** Inject baked-lightmap attribute into a standard material (vertex 'bake' attr is added to emissive). */
export function patchBake(mat) {
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 bake;\nvarying vec3 vBake;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBake = bake;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vBake;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vBake * diffuseColor.rgb;');
  };
  mat.customProgramCacheKey = () => 'bake1';
  return mat;
}

export class Materials {
  constructor() { this.m = {}; this.tex = {}; this.size = 512; }

  /** Async so a loading screen can show progress. */
  async build(size, normalMaps, onProgress) {
    this.size = size;
    const keys = Object.keys(DEFS);
    const F = {};
    F.A = field(size, 4, 5, 11); F.B = field(size, 8, 4, 23); F.C = field(size, 2, 3, 37);
    let n = 0;
    for (const key of keys) {
      const d = DEFS[key], rnd = mulberry32(key.length * 977 + n * 131 + 7);
      const c = canvas(size), ctx = c.getContext('2d');
      PAINT[d.p](ctx, size, F, rnd);
      const map = toTex(c, true);
      const params = { map, roughness: d.rough, metalness: d.metal, vertexColors: true };
      if (normalMaps) { params.normalMap = toTex(normalFrom(c, d.n), false); params.normalScale = new THREE.Vector2(1, 1); }
      this.m[key] = patchBake(new THREE.MeshStandardMaterial(params));
      this.tex[key] = map;
      n++; onProgress && onProgress(n / keys.length);
      await nextFrame();
    }
    // unlit materials
    this.m.black = new THREE.MeshBasicMaterial({ color: 0x050505 });
    this.m.emitWhite = new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true });
    this.m.emitRed = new THREE.MeshBasicMaterial({ color: 0xff2410 });
    this.m.emitGreen = new THREE.MeshBasicMaterial({ color: 0x40ff70 });
    this.m.emitBlue = new THREE.MeshBasicMaterial({ color: 0x60b8ff });
    this.m.emitAmber = new THREE.MeshBasicMaterial({ color: 0xffa030 });
    this.m.glass = patchBake(new THREE.MeshStandardMaterial({ color: 0x0a1014, roughness: 0.12, metalness: 0.9, vertexColors: true }));
    this.m.rubber = patchBake(new THREE.MeshStandardMaterial({ color: 0x0c0c0c, roughness: 0.95, vertexColors: true }));
    this.m.sludge = new THREE.MeshStandardMaterial({ color: 0x1c3a10, emissive: 0x2c7a10, emissiveIntensity: 0.9, roughness: 0.2, metalness: 0.2 });
    this.m.rad = new THREE.MeshBasicMaterial({ color: 0x44ff44, transparent: true, opacity: 0.1, depthWrite: false, blending: THREE.AdditiveBlending });
    this.m.screen = new THREE.MeshBasicMaterial({ map: makeScreenTexture() });
    this.m.screenGreen = new THREE.MeshBasicMaterial({ map: makeScreenTexture('#7dffa0', 3) });
    return this;
  }
}

// ---------- special textures ----------
export function makeScreenTexture(color = '#7ad8ff', seed = 1) {
  const c = canvas(128), x = c.getContext('2d'), r = mulberry32(seed * 91);
  x.fillStyle = '#031014'; x.fillRect(0, 0, 128, 128);
  x.strokeStyle = color; x.fillStyle = color; x.font = '10px monospace'; x.globalAlpha = 0.85;
  for (let i = 0; i < 9; i++) x.fillRect(8, 10 + i * 12, 20 + r() * 90, 3);
  x.beginPath(); x.moveTo(0, 100); for (let i = 0; i < 128; i += 4) x.lineTo(i, 100 - r() * 24); x.stroke();
  x.globalAlpha = 0.18; for (let i = 0; i < 128; i += 3) x.fillRect(0, i, 128, 1);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export function signTexture(text, { bg = '#1a1a14', fg = '#d8c98a', w = 256, h = 96, border = true, font = 'bold 40px Impact, "Arial Black", sans-serif', sub = null } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d');
  x.fillStyle = bg; x.fillRect(0, 0, w, h);
  if (border) { x.strokeStyle = fg; x.lineWidth = 4; x.strokeRect(5, 5, w - 10, h - 10); }
  x.fillStyle = fg; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = font;
  x.fillText(text, w / 2, sub ? h * 0.38 : h / 2, w - 24);
  if (sub) { x.font = 'bold 18px monospace'; x.fillText(sub, w / 2, h * 0.78, w - 24); }
  // wear
  x.globalCompositeOperation = 'destination-out'; const r = mulberry32(text.length * 31);
  for (let i = 0; i < 40; i++) { x.fillStyle = `rgba(0,0,0,${r() * 0.5})`; x.fillRect(r() * w, r() * h, 2 + r() * 14, 1 + r() * 3); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

export function graffitiTexture(text, color = '#a01010') {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128;
  const x = c.getContext('2d'); x.clearRect(0, 0, 256, 128);
  x.fillStyle = color; x.font = 'bold 44px "Comic Sans MS", "Marker Felt", cursive'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.shadowColor = color; x.shadowBlur = 2; x.save(); x.rotate(-0.06); x.fillText(text, 128, 64, 240); x.restore();
  x.globalCompositeOperation = 'destination-out'; const r = mulberry32(text.length * 17);
  for (let i = 0; i < 50; i++) { x.fillStyle = `rgba(0,0,0,${r() * 0.6})`; x.fillRect(r() * 256, r() * 128, 2 + r() * 12, 2 + r() * 5); }
  for (let i = 0; i < 10; i++) { x.fillStyle = color; x.globalCompositeOperation = 'source-over'; x.fillRect(20 + r() * 220, 80 + r() * 20, 2, 10 + r() * 30); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

function radial(size, stops) {
  const c = canvas(size), x = c.getContext('2d'), g = x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [o, col] of stops) g.addColorStop(o, col);
  x.fillStyle = g; x.fillRect(0, 0, size, size); return c;
}

export function makeFxTextures() {
  const T = {}, mk = (c) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; };
  T.soft = mk(radial(64, [[0, 'rgba(255,255,255,1)'], [0.4, 'rgba(255,255,255,0.45)'], [1, 'rgba(255,255,255,0)']]));
  T.glow = mk(radial(64, [[0, 'rgba(255,255,255,1)'], [0.15, 'rgba(255,255,255,0.7)'], [0.5, 'rgba(255,255,255,0.12)'], [1, 'rgba(255,255,255,0)']]));
  // smoke puff: noisy radial
  const sm = canvas(64), sx = sm.getContext('2d'); const r = mulberry32(5);
  for (let i = 0; i < 26; i++) { const px = 32 + (r() - 0.5) * 26, py = 32 + (r() - 0.5) * 26, rad = 10 + r() * 14; const g = sx.createRadialGradient(px, py, 0, px, py, rad); g.addColorStop(0, 'rgba(255,255,255,0.22)'); g.addColorStop(1, 'rgba(255,255,255,0)'); sx.fillStyle = g; sx.fillRect(0, 0, 64, 64); }
  T.smoke = mk(sm);
  // muzzle star
  const st = canvas(128), xx = st.getContext('2d'); xx.translate(64, 64);
  const g0 = xx.createRadialGradient(0, 0, 0, 0, 0, 60); g0.addColorStop(0, 'rgba(255,255,230,1)'); g0.addColorStop(0.25, 'rgba(255,200,90,0.8)'); g0.addColorStop(1, 'rgba(255,120,20,0)');
  xx.fillStyle = g0; xx.beginPath(); for (let i = 0; i < 16; i++) { const a = i / 16 * 6.283, rad = i % 2 ? 18 : (i % 4 === 0 ? 62 : 38); xx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad); } xx.closePath(); xx.fill();
  T.flash = mk(st);
  // blood splat
  const bl = canvas(128), bx = bl.getContext('2d'); const rb = mulberry32(9);
  for (let i = 0; i < 40; i++) { const a = rb() * 6.283, d = rb() * 40, rad = 2 + rb() * (14 - d / 5); const px = 64 + Math.cos(a) * d, py = 64 + Math.sin(a) * d; const g = bx.createRadialGradient(px, py, 0, px, py, rad); g.addColorStop(0, 'rgba(110,8,8,0.95)'); g.addColorStop(0.7, 'rgba(70,4,4,0.8)'); g.addColorStop(1, 'rgba(50,2,2,0)'); bx.fillStyle = g; bx.fillRect(px - rad, py - rad, rad * 2, rad * 2); }
  T.blood = mk(bl);
  const bl2 = canvas(128), b2 = bl2.getContext('2d'); const r3 = mulberry32(21);
  for (let i = 0; i < 70; i++) { const a = r3() * 6.283, d = Math.pow(r3(), 0.6) * 58, rad = 1 + r3() * 4; b2.fillStyle = `rgba(${70 + r3() * 40},4,4,${0.5 + r3() * 0.5})`; b2.beginPath(); b2.arc(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, rad, 0, 6.3); b2.fill(); }
  T.bloodSpray = mk(bl2);
  // bullet hole
  const bh = canvas(64), hx = bh.getContext('2d'); const g1 = hx.createRadialGradient(32, 32, 0, 32, 32, 28); g1.addColorStop(0, 'rgba(0,0,0,0.95)'); g1.addColorStop(0.22, 'rgba(0,0,0,0.9)'); g1.addColorStop(0.5, 'rgba(20,18,14,0.35)'); g1.addColorStop(1, 'rgba(0,0,0,0)'); hx.fillStyle = g1; hx.fillRect(0, 0, 64, 64);
  T.hole = mk(bh);
  // scorch
  T.scorch = mk(radial(128, [[0, 'rgba(0,0,0,0.9)'], [0.5, 'rgba(10,8,6,0.6)'], [1, 'rgba(0,0,0,0)']]));
  // light shaft gradient
  const sh = canvas(64), shx = sh.getContext('2d'); const lg = shx.createLinearGradient(0, 0, 0, 64); lg.addColorStop(0, 'rgba(255,255,255,0.5)'); lg.addColorStop(1, 'rgba(255,255,255,0)'); shx.fillStyle = lg; shx.fillRect(0, 0, 64, 64);
  T.shaft = mk(sh);
  // puddle
  const pd = canvas(64), px = pd.getContext('2d'); const pg = px.createRadialGradient(32, 32, 4, 32, 32, 30); pg.addColorStop(0, 'rgba(12,16,18,0.85)'); pg.addColorStop(0.8, 'rgba(12,16,18,0.6)'); pg.addColorStop(1, 'rgba(12,16,18,0)'); px.fillStyle = pg; px.fillRect(0, 0, 64, 64);
  T.puddle = mk(pd);
  return T;
}
