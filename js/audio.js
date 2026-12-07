// Fully procedural audio (Web Audio API): weapons, creatures, ambience, generative music, radio voice, 3D panning.
import { rr, clamp } from './utils.js';

const WEAPONS = {
  pistol:  { f: [2200, 500], q: 0.8, dur: 0.14, g: 0.8, th: [170, 55], thd: 0.11, thg: 0.7, rev: 0.25 },
  smg:     { f: [3200, 900], q: 0.7, dur: 0.08, g: 0.65, th: [210, 80], thd: 0.07, thg: 0.55, rev: 0.18 },
  rifle:   { f: [1800, 320], q: 0.6, dur: 0.17, g: 0.95, th: [130, 40], thd: 0.14, thg: 0.85, rev: 0.3 },
  shotgun: { f: [3000, 160], q: 0.5, dur: 0.38, g: 1.15, th: [95, 28], thd: 0.3, thg: 1.0, rev: 0.4 },
  heavy:   { f: [2000, 130], q: 0.5, dur: 0.24, g: 1.1, th: [80, 24], thd: 0.22, thg: 1.0, rev: 0.35 },
  enemy:   { f: [2600, 700], q: 0.8, dur: 0.12, g: 0.6, th: [150, 60], thd: 0.09, thg: 0.5, rev: 0.3 },
};

export class AudioSystem {
  constructor() {
    this.ctx = null; this.ready = false; this.voices = 0;
    this.vol = { master: 0.8, music: 0.5, sfx: 0.9 };
    this.mood = 'none'; this.tension = 0; this.tensionTarget = 0;
    this.amb = { wind: 0.5, hum: 0.5, buzz: 0, drips: 0.5, rumble: 0.5, creak: 0.5 };
    this._nextAmb = 0; this._musicStep = 0; this._nextStepT = 0; this.root = 55;
    this.listener = { x: 0, y: 0, z: 0 };
  }

  init() {
    if (this.ctx) { this.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try { this.ctx = new AC({ latencyHint: 'interactive' }); } catch (e) { return; }
    const c = this.ctx;
    this.master = c.createGain(); this.master.gain.value = this.vol.master;
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.2;
    this.sfxBus = c.createGain(); this.musicBus = c.createGain(); this.ambBus = c.createGain();
    this.sfxBus.gain.value = this.vol.sfx; this.musicBus.gain.value = this.vol.music; this.ambBus.gain.value = 0.7;
    this.ambBus.connect(this.sfxBus); this.sfxBus.connect(this.master); this.musicBus.connect(this.master);
    this.master.connect(comp); comp.connect(c.destination);
    // reverb
    this.reverb = c.createConvolver(); this.reverb.buffer = this._impulse(2.4, 3);
    this.reverbIn = c.createGain(); this.reverbIn.gain.value = 1; this.reverbOut = c.createGain(); this.reverbOut.gain.value = 0.55;
    this.reverbIn.connect(this.reverb); this.reverb.connect(this.reverbOut); this.reverbOut.connect(this.sfxBus);
    // noise buffers
    this.noiseBuf = this._noiseBuffer(3, false); this.pinkBuf = this._noiseBuffer(4, true);
    this.ready = true;
    this._startAmbience(); this._startMusic();
    this.resume();
  }
  resume() { if (this.ctx && this.ctx.state !== 'running') this.ctx.resume().catch(() => {}); }
  suspendWorld(on) { if (!this.ready) return; this.sfxBus.gain.setTargetAtTime(on ? this.vol.sfx * 0.25 : this.vol.sfx, this.ctx.currentTime, 0.08); }

  setVolumes(m, mu, s) {
    this.vol.master = m; this.vol.music = mu; this.vol.sfx = s;
    if (!this.ready) return; const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(m, t, 0.03); this.musicBus.gain.setTargetAtTime(mu, t, 0.03); this.sfxBus.gain.setTargetAtTime(s, t, 0.03);
  }

  _impulse(sec, decay) {
    const c = this.ctx, len = (c.sampleRate * sec) | 0, b = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); let lp = 0; for (let i = 0; i < len; i++) { lp += ((Math.random() * 2 - 1) - lp) * (0.55 - 0.4 * i / len); d[i] = lp * Math.pow(1 - i / len, decay); } }
    return b;
  }
  _noiseBuffer(sec, pink) {
    const c = this.ctx, len = (c.sampleRate * sec) | 0, b = c.createBuffer(1, len, c.sampleRate), d = b.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; if (pink) { b0 = 0.99765 * b0 + w * 0.099046; b1 = 0.963 * b1 + w * 0.2965164; b2 = 0.57 * b2 + w * 1.0526913; d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.2; } else d[i] = w; }
    return b;
  }

  updateListener(p, fx, fy, fz) {
    if (!this.ready) return; const l = this.ctx.listener, t = this.ctx.currentTime;
    this.listener.x = p.x; this.listener.y = p.y; this.listener.z = p.z;
    if (l.positionX) { l.positionX.setTargetAtTime(p.x, t, 0.02); l.positionY.setTargetAtTime(p.y, t, 0.02); l.positionZ.setTargetAtTime(p.z, t, 0.02); l.forwardX.setTargetAtTime(fx, t, 0.02); l.forwardY.setTargetAtTime(fy, t, 0.02); l.forwardZ.setTargetAtTime(fz, t, 0.02); l.upX.value = 0; l.upY.value = 1; l.upZ.value = 0; }
    else { l.setPosition(p.x, p.y, p.z); l.setOrientation(fx, fy, fz, 0, 1, 0); }
  }

  // output node for a sound (positional if pos given). Returns {node, done(durSec)}
  _out(pos, vol = 1) {
    const c = this.ctx, g = c.createGain(); g.gain.value = vol;
    let tail = g;
    if (pos) {
      const p = c.createPanner(); p.panningModel = 'equalpower'; p.distanceModel = 'inverse'; p.refDistance = 2.5; p.rolloffFactor = 1.35; p.maxDistance = 120;
      if (p.positionX) { p.positionX.value = pos.x; p.positionY.value = pos.y; p.positionZ.value = pos.z; } else p.setPosition(pos.x, pos.y, pos.z);
      g.connect(p); p.connect(this.sfxBus); tail = p;
    } else g.connect(this.sfxBus);
    return { node: g, tail };
  }
  _reverbSend(node, amt) { if (amt <= 0) return; const s = this.ctx.createGain(); s.gain.value = amt; node.connect(s); s.connect(this.reverbIn); }
  _free(o, sec) { this.voices++; setTimeout(() => { this.voices--; try { o.node.disconnect(); o.tail.disconnect(); } catch (e) {} }, sec * 1000 + 250); }

  _burst(out, o) {
    const c = this.ctx, t = c.currentTime + (o.when || 0);
    const src = c.createBufferSource(); src.buffer = o.pink ? this.pinkBuf : this.noiseBuf; src.loop = true; src.loopStart = Math.random() * 0.5;
    const f = c.createBiquadFilter(); f.type = o.type || 'bandpass'; f.Q.value = o.q || 0.7;
    f.frequency.setValueAtTime(o.f0, t); if (o.f1) f.frequency.exponentialRampToValueAtTime(Math.max(20, o.f1), t + o.dur);
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(o.g, t + (o.attack || 0.004)); g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
    src.connect(f); f.connect(g); g.connect(out); src.start(t, Math.random() * 2); src.stop(t + o.dur + 0.05);
  }
  _tone(out, o) {
    const c = this.ctx, t = c.currentTime + (o.when || 0);
    const osc = c.createOscillator(); osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(o.f0, t); if (o.f1) osc.frequency.exponentialRampToValueAtTime(Math.max(10, o.f1), t + o.dur);
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(o.g, t + (o.attack || 0.005)); g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
    osc.connect(g); g.connect(out); osc.start(t); osc.stop(t + o.dur + 0.05); return osc;
  }

  // ---------- one-shots ----------
  gun(kind, pos = null) {
    if (!this.ready || this.voices > 36) return;
    const w = WEAPONS[kind] || WEAPONS.pistol, o = this._out(pos, pos ? 1.1 : 0.9), jit = rr(0.92, 1.08);
    this._burst(o.node, { type: 'bandpass', f0: w.f[0] * jit, f1: w.f[1], q: w.q, dur: w.dur, g: w.g });
    this._burst(o.node, { type: 'highpass', f0: 5000, dur: 0.025, g: w.g * 0.5 });
    this._tone(o.node, { type: 'sine', f0: w.th[0] * jit, f1: w.th[1], dur: w.thd, g: w.thg });
    if (kind === 'shotgun' || kind === 'heavy') this._tone(o.node, { type: 'triangle', f0: 60, f1: 22, dur: 0.4, g: 0.7 });
    this._reverbSend(o.node, w.rev); this._free(o, 1);
  }
  click(pitch = 1, vol = 0.5, pos = null, when = 0) {
    if (!this.ready) return; const o = this._out(pos, vol);
    this._burst(o.node, { type: 'highpass', f0: 2800 * pitch, dur: 0.03, g: 0.9, when });
    this._tone(o.node, { type: 'square', f0: 1400 * pitch, f1: 700 * pitch, dur: 0.03, g: 0.18, when });
    this._free(o, 0.2);
  }
  thunk(vol = 0.6, when = 0, f = 220) {
    if (!this.ready) return; const o = this._out(null, vol);
    this._burst(o.node, { type: 'lowpass', f0: 900, f1: 200, dur: 0.07, g: 1, when });
    this._tone(o.node, { type: 'sine', f0: f, f1: f * 0.4, dur: 0.08, g: 0.8, when });
    this._free(o, 0.3);
  }
  reload(kind, dur) {
    if (!this.ready) return;
    if (kind === 'shotgun') { for (let i = 0; i < 4; i++) { this.thunk(0.35, i * dur / 5, 300); this.click(0.8, 0.4, null, i * dur / 5 + 0.05); } return; }
    this.click(0.7, 0.55, null, dur * 0.18); this.thunk(0.5, dur * 0.3, 160);
    this.thunk(0.65, dur * 0.58, 240); this.click(1.1, 0.6, null, dur * 0.62);
    this.click(0.6, 0.7, null, dur * 0.82); this.click(1.3, 0.6, null, dur * 0.88);
  }
  pump() { this.click(0.6, 0.6, null, 0.1); this.click(1.0, 0.6, null, 0.24); this.thunk(0.35, 0.18, 200); }
  empty() { this.click(1.4, 0.5); }
  equip() { this.click(0.9, 0.35); this.thunk(0.3, 0.06, 260); }
  hitMarker() { if (!this.ready) return; const o = this._out(null, 0.4); this._tone(o.node, { type: 'triangle', f0: 1800, f1: 1200, dur: 0.05, g: 0.5 }); this._free(o, 0.2); }
  headshot() { if (!this.ready) return; const o = this._out(null, 0.5); this._tone(o.node, { type: 'triangle', f0: 2600, f1: 1800, dur: 0.09, g: 0.6 }); this._tone(o.node, { type: 'sine', f0: 900, f1: 600, dur: 0.12, g: 0.4 }); this._free(o, 0.3); }
  impact(pos, kind = 'wall') {
    if (!this.ready || this.voices > 30) return; const o = this._out(pos, 0.7);
    if (kind === 'flesh') this._burst(o.node, { type: 'lowpass', f0: 700, f1: 150, dur: 0.12, g: 0.9 });
    else if (kind === 'metal') { this._burst(o.node, { type: 'highpass', f0: 3000, dur: 0.05, g: 0.6 }); this._tone(o.node, { type: 'sine', f0: 1700, f1: 1500, dur: 0.14, g: 0.2 }); }
    else this._burst(o.node, { type: 'bandpass', f0: 1200, f1: 400, dur: 0.08, g: 0.6 });
    this._free(o, 0.4);
  }
  ricochet(pos) { if (!this.ready) return; const o = this._out(pos, 0.5); this._tone(o.node, { type: 'sawtooth', f0: rr(2200, 3200), f1: rr(700, 1200), dur: 0.25, g: 0.15 }); this._reverbSend(o.node, 0.3); this._free(o, 0.6); }
  step(surface, vol = 0.5, pos = null) {
    if (!this.ready || this.voices > 34) return; const o = this._out(pos, vol);
    const j = rr(0.85, 1.2);
    if (surface === 'metal') { this._burst(o.node, { type: 'bandpass', f0: 1400 * j, f1: 600, q: 2, dur: 0.1, g: 0.6 }); this._tone(o.node, { type: 'sine', f0: 380 * j, f1: 300, dur: 0.1, g: 0.2 }); }
    else if (surface === 'gravel') { for (let i = 0; i < 4; i++) this._burst(o.node, { type: 'highpass', f0: 1800 * j, dur: 0.05, g: 0.35, when: i * 0.02 }); }
    else if (surface === 'water') { this._burst(o.node, { type: 'bandpass', f0: 900 * j, f1: 300, q: 1.2, dur: 0.22, g: 0.55, pink: true }); }
    else if (surface === 'tile') { this._burst(o.node, { type: 'bandpass', f0: 1000 * j, f1: 400, dur: 0.07, g: 0.6 }); this._tone(o.node, { type: 'sine', f0: 200 * j, f1: 90, dur: 0.07, g: 0.35 }); }
    else { this._burst(o.node, { type: 'lowpass', f0: 650 * j, f1: 200, dur: 0.08, g: 0.9 }); }
    this._reverbSend(o.node, 0.12); this._free(o, 0.4);
  }
  land(vol = 0.7) { if (!this.ready) return; const o = this._out(null, vol); this._burst(o.node, { type: 'lowpass', f0: 500, f1: 90, dur: 0.18, g: 1.1 }); this._tone(o.node, { type: 'sine', f0: 90, f1: 40, dur: 0.15, g: 0.8 }); this._free(o, 0.5); }
  hurt(big = false) {
    if (!this.ready) return; const o = this._out(null, big ? 1 : 0.7);
    this._burst(o.node, { type: 'lowpass', f0: 600, f1: 120, dur: 0.2, g: 1 });
    this._tone(o.node, { type: 'sawtooth', f0: 190, f1: 110, dur: 0.22, g: 0.12 });
    this._tone(o.node, { type: 'sine', f0: 70, f1: 40, dur: 0.18, g: 0.8 }); this._free(o, 0.5);
  }
  heartbeat(vol = 0.5) { if (!this.ready) return; const o = this._out(null, vol); this._tone(o.node, { type: 'sine', f0: 62, f1: 38, dur: 0.18, g: 1 }); this._tone(o.node, { type: 'sine', f0: 58, f1: 36, dur: 0.16, g: 0.7, when: 0.2 }); this._free(o, 0.6); }
  geiger(vol = 0.5) { if (!this.ready) return; const o = this._out(null, vol); this._burst(o.node, { type: 'highpass', f0: 3500, dur: 0.012, g: 1 }); this._tone(o.node, { type: 'square', f0: 2400, dur: 0.008, g: 0.15 }); this._free(o, 0.15); }
  pickup(kind = 'item') {
    if (!this.ready) return; const o = this._out(null, 0.55), f = kind === 'ammo' ? 520 : kind === 'health' ? 440 : kind === 'weapon' ? 330 : 600;
    this._tone(o.node, { type: 'triangle', f0: f, f1: f * 1.5, dur: 0.12, g: 0.5 }); this._tone(o.node, { type: 'triangle', f0: f * 1.5, f1: f * 2, dur: 0.14, g: 0.4, when: 0.09 }); this._free(o, 0.4);
  }
  medkit() { if (!this.ready) return; const o = this._out(null, 0.6); this._burst(o.node, { type: 'bandpass', f0: 1600, f1: 2400, q: 3, dur: 0.35, g: 0.4 }); this._tone(o.node, { type: 'sine', f0: 600, f1: 900, dur: 0.4, g: 0.25, when: 0.1 }); this._free(o, 0.8); }
  ui(kind = 'click') {
    if (!this.ready) return; const o = this._out(null, 0.4);
    if (kind === 'hover') this._tone(o.node, { type: 'triangle', f0: 700, f1: 800, dur: 0.04, g: 0.2 });
    else if (kind === 'back') this._tone(o.node, { type: 'square', f0: 300, f1: 200, dur: 0.07, g: 0.2 });
    else if (kind === 'deny') { this._tone(o.node, { type: 'square', f0: 150, dur: 0.18, g: 0.25 }); this._tone(o.node, { type: 'square', f0: 120, dur: 0.18, g: 0.25, when: 0.2 }); }
    else { this._tone(o.node, { type: 'square', f0: 520, f1: 760, dur: 0.06, g: 0.2 }); this._burst(o.node, { type: 'highpass', f0: 3000, dur: 0.02, g: 0.3 }); }
    this._free(o, 0.5);
  }
  flashlight(on) { this.click(on ? 1.1 : 0.8, 0.5); }
  mask(on) { if (!this.ready) return; const o = this._out(null, 0.6); this._burst(o.node, { type: 'bandpass', f0: on ? 500 : 900, f1: on ? 900 : 400, q: 1, dur: 0.5, g: 0.6, pink: true }); this._free(o, 0.8); }
  door(pos, kind = 'open') {
    if (!this.ready) return; const o = this._out(pos, 1);
    if (kind === 'locked') { this._tone(o.node, { type: 'square', f0: 110, dur: 0.12, g: 0.25 }); this._tone(o.node, { type: 'square', f0: 90, dur: 0.14, g: 0.25, when: 0.16 }); }
    else { this._burst(o.node, { type: 'bandpass', f0: 300, f1: 160, q: 2, dur: 0.9, g: 0.6, pink: true }); this._tone(o.node, { type: 'sawtooth', f0: 70, f1: 110, dur: 0.8, g: 0.12 }); this._burst(o.node, { type: 'highpass', f0: 2500, dur: 0.05, g: 0.5, when: 0.05 }); this._burst(o.node, { type: 'lowpass', f0: 400, dur: 0.12, g: 0.8, when: 0.85 }); }
    this._reverbSend(o.node, 0.25); this._free(o, 1.5);
  }
  keycard(ok = true) { if (!this.ready) return; const o = this._out(null, 0.5); if (ok) { this._tone(o.node, { type: 'square', f0: 880, dur: 0.08, g: 0.2 }); this._tone(o.node, { type: 'square', f0: 1320, dur: 0.12, g: 0.2, when: 0.1 }); } else this.ui('deny'); this._free(o, 0.4); }
  paper() { if (!this.ready) return; const o = this._out(null, 0.5); this._burst(o.node, { type: 'highpass', f0: 2500, dur: 0.18, g: 0.5, pink: true }); this._free(o, 0.4); }
  explosion(pos, big = 1) {
    if (!this.ready) return; const o = this._out(pos, 1.5 * big);
    this._burst(o.node, { type: 'lowpass', f0: 2600, f1: 50, q: 0.6, dur: 1.5, g: 1.4, pink: true });
    this._tone(o.node, { type: 'sine', f0: 90, f1: 18, dur: 1.2, g: 1.4 });
    this._burst(o.node, { type: 'highpass', f0: 2000, dur: 0.1, g: 0.9 });
    this._reverbSend(o.node, 0.8); this._free(o, 2.2);
  }
  distantBoom() {
    if (!this.ready) return; const o = this._out(null, rr(0.3, 0.7));
    this._burst(o.node, { type: 'lowpass', f0: 300, f1: 40, q: 0.8, dur: 2.5, g: 1.2, pink: true, attack: 0.1 });
    this._tone(o.node, { type: 'sine', f0: 50, f1: 20, dur: 2, g: 1, attack: 0.05 }); this._reverbSend(o.node, 1); this._free(o, 3);
  }
  creak(pos = null) {
    if (!this.ready) return; const o = this._out(pos, rr(0.15, 0.3)); const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator(); osc.type = 'sawtooth'; const f = rr(90, 260); osc.frequency.setValueAtTime(f, t); osc.frequency.linearRampToValueAtTime(f * rr(0.6, 1.5), t + 1.4);
    const bp = this.ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 14; bp.frequency.setValueAtTime(rr(500, 1500), t); bp.frequency.linearRampToValueAtTime(rr(300, 1800), t + 1.4);
    const g = this.ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + 0.4); g.gain.linearRampToValueAtTime(0, t + 1.5);
    osc.connect(bp); bp.connect(g); g.connect(o.node); osc.start(t); osc.stop(t + 1.6); this._reverbSend(o.node, 0.6); this._free(o, 1.8);
  }
  drip() { if (!this.ready) return; const o = this._out(null, rr(0.1, 0.3)); const f = rr(900, 1800); this._tone(o.node, { type: 'sine', f0: f, f1: f * 0.55, dur: 0.08, g: 0.6 }); this._reverbSend(o.node, 0.9); this._free(o, 0.6); }
  clang(pos = null) { if (!this.ready) return; const o = this._out(pos, 0.3); const f = rr(300, 700); this._tone(o.node, { type: 'sine', f0: f, dur: 1.2, g: 0.5 }); this._tone(o.node, { type: 'sine', f0: f * 2.76, dur: 0.8, g: 0.3 }); this._burst(o.node, { type: 'highpass', f0: 3000, dur: 0.03, g: 0.7 }); this._reverbSend(o.node, 1); this._free(o, 1.6); }
  spark(pos) { if (!this.ready) return; const o = this._out(pos, 0.5); for (let i = 0; i < 5; i++) this._burst(o.node, { type: 'highpass', f0: 3000, dur: 0.03, g: 0.7, when: i * 0.03 + rr(0, 0.02) }); this._free(o, 0.5); }
  steam(pos) { if (!this.ready) return; const o = this._out(pos, 0.5); this._burst(o.node, { type: 'highpass', f0: 2000, f1: 1200, dur: 1.4, g: 0.35, pink: true, attack: 0.1 }); this._free(o, 1.6); }

  // creatures
  growl(kind, pos) {
    if (!this.ready || this.voices > 32) return; const o = this._out(pos, 1), c = this.ctx, t = c.currentTime;
    const cfg = {
      crawler: { f: [380, 190], d: 0.55, g: 0.22, vib: 38, bp: [1100, 2200], noise: 0.35 },
      screech: { f: [900, 1700], d: 0.8, g: 0.2, vib: 55, bp: [2000, 3200], noise: 0.5 },
      brute: { f: [70, 42], d: 1.1, g: 0.5, vib: 9, bp: [300, 700], noise: 0.5 },
      boss: { f: [48, 28], d: 2.0, g: 0.8, vib: 6, bp: [200, 500], noise: 0.7 },
      pain: { f: [260, 140], d: 0.35, g: 0.2, vib: 25, bp: [900, 1500], noise: 0.25 },
      death: { f: [220, 60], d: 0.9, g: 0.22, vib: 22, bp: [700, 1200], noise: 0.4 },
      soldier: { f: [130, 100], d: 0.28, g: 0.2, vib: 0, bp: [700, 1500], noise: 0.15 },
      soldierDie: { f: [160, 70], d: 0.6, g: 0.2, vib: 8, bp: [600, 1300], noise: 0.2 },
    }[kind] || { f: [200, 100], d: 0.5, g: 0.2, vib: 10, bp: [600, 1200], noise: 0.3 };
    const osc = c.createOscillator(); osc.type = 'sawtooth'; osc.frequency.setValueAtTime(cfg.f[0] * rr(0.9, 1.1), t); osc.frequency.exponentialRampToValueAtTime(cfg.f[1], t + cfg.d);
    const lfo = c.createOscillator(), lg = c.createGain(); lfo.frequency.value = cfg.vib || 1; lg.gain.value = cfg.vib ? cfg.f[0] * 0.07 : 0; lfo.connect(lg); lg.connect(osc.frequency);
    const bp1 = c.createBiquadFilter(); bp1.type = 'bandpass'; bp1.Q.value = 3; bp1.frequency.setValueAtTime(cfg.bp[0], t); bp1.frequency.linearRampToValueAtTime(cfg.bp[1], t + cfg.d);
    const ws = c.createWaveShaper(); const curve = new Float32Array(256); for (let i = 0; i < 256; i++) { const x = i / 128 - 1; curve[i] = Math.tanh(x * 3); } ws.curve = curve;
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(cfg.g, t + 0.06); g.gain.setValueAtTime(cfg.g, t + cfg.d * 0.5); g.gain.exponentialRampToValueAtTime(0.0001, t + cfg.d);
    osc.connect(ws); ws.connect(bp1); bp1.connect(g); g.connect(o.node);
    this._burst(o.node, { type: 'bandpass', f0: cfg.bp[0], f1: cfg.bp[1], q: 1.5, dur: cfg.d, g: cfg.noise * cfg.g * 2, pink: true });
    osc.start(t); lfo.start(t); osc.stop(t + cfg.d + 0.05); lfo.stop(t + cfg.d + 0.05);
    this._reverbSend(o.node, 0.4); this._free(o, cfg.d + 0.4);
  }
  bossStomp(pos) { if (!this.ready) return; const o = this._out(pos, 1.5); this._tone(o.node, { type: 'sine', f0: 60, f1: 20, dur: 0.5, g: 1.5 }); this._burst(o.node, { type: 'lowpass', f0: 500, f1: 60, dur: 0.5, g: 1.2 }); this._reverbSend(o.node, 0.7); this._free(o, 1); }
  whoosh(pos, vol = 0.6) { if (!this.ready) return; const o = this._out(pos, vol); this._burst(o.node, { type: 'bandpass', f0: 400, f1: 1600, q: 1, dur: 0.3, g: 0.8, pink: true, attack: 0.1 }); this._free(o, 0.5); }
  spit(pos) { if (!this.ready) return; const o = this._out(pos, 0.7); this._tone(o.node, { type: 'sawtooth', f0: 300, f1: 900, dur: 0.25, g: 0.18 }); this._burst(o.node, { type: 'bandpass', f0: 1500, f1: 600, dur: 0.3, g: 0.5, pink: true }); this._free(o, 0.5); }
  splat(pos) { if (!this.ready) return; const o = this._out(pos, 0.7); this._burst(o.node, { type: 'lowpass', f0: 900, f1: 120, dur: 0.25, g: 1, pink: true }); this._free(o, 0.5); }
  alarm() { if (!this.ready) return; const o = this._out(null, 0.6); for (let i = 0; i < 6; i++) this._tone(o.node, { type: 'square', f0: 700, f1: 500, dur: 0.35, g: 0.15, when: i * 0.5 }); this._free(o, 3.5); }
  beep(f = 1000, vol = 0.3) { if (!this.ready) return; const o = this._out(null, vol); this._tone(o.node, { type: 'sine', f0: f, dur: 0.12, g: 0.5 }); this._free(o, 0.3); }
  stinger() { if (!this.ready) return; const o = this._out(null, 0.9); this._tone(o.node, { type: 'sawtooth', f0: 55, f1: 50, dur: 2.5, g: 0.35, attack: 0.05 }); this._tone(o.node, { type: 'sawtooth', f0: 77.8, f1: 73, dur: 2.5, g: 0.25, attack: 0.05 }); this._burst(o.node, { type: 'lowpass', f0: 800, f1: 100, dur: 2.5, g: 0.6, pink: true }); this._reverbSend(o.node, 1); this._free(o, 3); }

  /** Radio voice: band-limited syllable babble synchronized to text length. Returns duration (s). */
  radio(text, who = 0) {
    const words = text.split(/\s+/).length, dur = Math.max(1.6, words * 0.32);
    if (!this.ready) return dur;
    const c = this.ctx, o = this._out(null, 0.8), t0 = c.currentTime;
    const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 350; const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3200;
    hp.connect(lp); lp.connect(o.node);
    // static bed
    const ns = c.createBufferSource(); ns.buffer = this.noiseBuf; ns.loop = true; const ng = c.createGain(); ng.gain.setValueAtTime(0.06, t0); ng.gain.setValueAtTime(0.03, t0 + dur); ng.gain.linearRampToValueAtTime(0, t0 + dur + 0.1); ns.connect(ng); ng.connect(hp); ns.start(t0); ns.stop(t0 + dur + 0.2);
    this._tone(hp, { type: 'sine', f0: 1500, dur: 0.07, g: 0.2 }); this._tone(hp, { type: 'sine', f0: 1100, dur: 0.07, g: 0.2, when: dur + 0.05 });
    const base = [105, 150, 125, 175][who % 4];
    const syl = Math.floor(words * 2.6);
    for (let i = 0; i < syl; i++) {
      const st = 0.12 + (i / syl) * (dur - 0.3) + rr(-0.02, 0.02), d = rr(0.07, 0.14);
      const osc = c.createOscillator(); osc.type = 'sawtooth'; osc.frequency.setValueAtTime(base * rr(0.85, 1.25), t0 + st);
      const f1 = c.createBiquadFilter(); f1.type = 'bandpass'; f1.Q.value = 5; f1.frequency.value = rr(450, 900);
      const f2 = c.createBiquadFilter(); f2.type = 'bandpass'; f2.Q.value = 6; f2.frequency.value = rr(1200, 2600);
      const g = c.createGain(); g.gain.setValueAtTime(0.0001, t0 + st); g.gain.linearRampToValueAtTime(0.28, t0 + st + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + st + d);
      osc.connect(f1); osc.connect(f2); f1.connect(g); f2.connect(g); g.connect(hp); osc.start(t0 + st); osc.stop(t0 + st + d + 0.02);
    }
    this._free(o, dur + 0.6); return dur;
  }

  // ---------- ambience ----------
  _loopNoise(buf, type, f, q, gain, bus) {
    const c = this.ctx, s = c.createBufferSource(); s.buffer = buf; s.loop = true;
    const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
    const g = c.createGain(); g.gain.value = gain; s.connect(fl); fl.connect(g); g.connect(bus || this.ambBus); s.start(); return { s, fl, g };
  }
  _lfo(param, rate, depth, center) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain(); o.frequency.value = rate; g.gain.value = depth; o.connect(g); g.connect(param); if (center !== undefined) param.value = center; o.start(); return o;
  }
  _startAmbience() {
    const c = this.ctx;
    this.windN = this._loopNoise(this.pinkBuf, 'bandpass', 450, 0.8, 0.05); this._lfo(this.windN.fl.frequency, 0.07, 220); this._lfo(this.windN.g.gain, 0.11, 0.025);
    this.humN = this._loopNoise(this.pinkBuf, 'lowpass', 140, 0.7, 0.14);
    this.humO = []; for (const [f, d] of [[55, 0], [55.6, 0], [110.3, 0]]) { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 160; const g = c.createGain(); g.gain.value = 0.018; o.connect(lp); lp.connect(g); g.connect(this.ambBus); o.start(); this.humO.push(g); }
    // electrical buzz
    this.buzzG = c.createGain(); this.buzzG.gain.value = 0; this.buzzG.connect(this.ambBus);
    for (const f of [100, 200.5, 301]) { const o = c.createOscillator(); o.type = 'square'; o.frequency.value = f; const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 900; bp.Q.value = 2; const g = c.createGain(); g.gain.value = 0.08 / (f / 100); o.connect(bp); bp.connect(g); g.connect(this.buzzG); o.start(); }
    // breathing (mask)
    this.breath = this._loopNoise(this.pinkBuf, 'bandpass', 700, 1, 0); this._lfo(this.breath.fl.frequency, 0.3, 250); this.breathLfo = c.createOscillator(); this.breathLfo.frequency.value = 0.28; const bg = c.createGain(); bg.gain.value = 0.05; this.breathLfo.connect(bg); bg.connect(this.breath.g.gain); this.breathLfo.start();
    this.breathOn = false;
  }
  setAmbience(a) {
    Object.assign(this.amb, a); if (!this.ready) return; const t = this.ctx.currentTime;
    this.windN.g.gain.setTargetAtTime(0.02 + this.amb.wind * 0.07, t, 1); this.humN.g.gain.setTargetAtTime(0.04 + this.amb.hum * 0.2, t, 1);
    this.humO.forEach((g) => g.gain.setTargetAtTime(0.008 + this.amb.hum * 0.03, t, 1));
  }
  setBuzz(v) { if (!this.ready) return; this.buzzG.gain.setTargetAtTime(v * 0.5, this.ctx.currentTime, 0.1); }
  setMaskBreath(on) { if (!this.ready || on === this.breathOn) return; this.breathOn = on; this.breath.g.gain.setTargetAtTime(on ? 0.06 : 0, this.ctx.currentTime, 0.3); }

  // ---------- music ----------
  _startMusic() {
    const c = this.ctx;
    this.padG = c.createGain(); this.padG.gain.value = 0; this.padG.connect(this.musicBus);
    this.padF = c.createBiquadFilter(); this.padF.type = 'lowpass'; this.padF.frequency.value = 300; this.padF.Q.value = 2; this.padF.connect(this.padG);
    this.padOsc = [];
    for (const [r, d] of [[1, -7], [1, 6], [1.5, 3], [2.0, -4], [1.1892, 2]]) { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = this.root * r; o.detune.value = d * 3; const g = c.createGain(); g.gain.value = r === 1.1892 ? 0.05 : 0.12; o.connect(g); g.connect(this.padF); o.start(); this.padOsc.push({ o, r }); }
    this._lfo(this.padF.frequency, 0.05, 180);
    this._nextStepT = c.currentTime + 0.2;
    this._musicTimer = setInterval(() => this._schedule(), 90);
  }
  setMood(m, root) {
    this.mood = m; if (root) { this.root = root; if (this.ready) this.padOsc.forEach((p) => p.o.frequency.setTargetAtTime(root * p.r, this.ctx.currentTime, 2)); }
    if (!this.ready) return;
    const lvl = { none: 0, menu: 0.5, explore: 0.38, combat: 0.5, boss: 0.62, ending: 0.45, silent: 0 }[m] ?? 0.4;
    this.padG.gain.setTargetAtTime(lvl * 0.5, this.ctx.currentTime, 1.5);
  }
  setTension(t) { this.tensionTarget = clamp(t, 0, 1); }
  _schedule() {
    if (!this.ready || this.ctx.state !== 'running') return;
    const c = this.ctx; this.tension += (this.tensionTarget - this.tension) * 0.08;
    const bpm = 84 + 52 * this.tension + (this.mood === 'boss' ? 14 : 0), step = 60 / bpm / 4;
    this.padF.frequency.setTargetAtTime(220 + this.tension * 900 + (this.mood === 'boss' ? 400 : 0), c.currentTime, 0.4);
    while (this._nextStepT < c.currentTime + 0.25) { this._step(this._musicStep++, this._nextStepT); this._nextStepT += step; }
    // ambience events
    if (c.currentTime > this._nextAmb) {
      this._nextAmb = c.currentTime + rr(3, 9) / (0.5 + this.amb.creak);
      const r = Math.random();
      if (r < 0.26 * this.amb.creak + 0.08) this.creak(this._rndPos(25)); else if (r < 0.45) this.distantBoom(); else if (r < 0.7 && this.amb.drips > 0.2) { this.drip(); setTimeout(() => this.drip(), 600); } else if (r < 0.82) this.clang(this._rndPos(30)); else if (r < 0.9) this.spark(this._rndPos(18));
    }
  }
  _rndPos(r) { const a = Math.random() * 6.283, d = rr(8, r); return { x: this.listener.x + Math.cos(a) * d, y: this.listener.y + rr(0, 3), z: this.listener.z + Math.sin(a) * d }; }
  _step(s, t) {
    if (this.mood === 'none' || this.mood === 'silent' || this.vol.music <= 0.001) return;
    const c = this.ctx, mood = this.mood, tn = this.tension, b = s % 16, root = this.root;
    const kick = (v) => { const o = c.createOscillator(), g = c.createGain(); o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(34, t + 0.14); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22); o.connect(g); g.connect(this.musicBus); o.start(t); o.stop(t + 0.25); };
    const hat = (v) => { const sn = c.createBufferSource(); sn.buffer = this.noiseBuf; const f = c.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 6500; const g = c.createGain(); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05); sn.connect(f); f.connect(g); g.connect(this.musicBus); sn.start(t, Math.random()); sn.stop(t + 0.06); };
    const bass = (n, v, d = 0.18) => { const o = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain(); o.type = 'sawtooth'; o.frequency.value = root * Math.pow(2, n / 12); f.type = 'lowpass'; f.frequency.setValueAtTime(900 + tn * 1200, t); f.frequency.exponentialRampToValueAtTime(120, t + d); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + d); o.connect(f); f.connect(g); g.connect(this.musicBus); o.start(t); o.stop(t + d + 0.02); };
    if (mood === 'menu' || mood === 'ending') { if (b === 0) kick(0.18); if (b === 8 && mood === 'menu') bass(0, 0.25, 1.2); if (b === 0 && mood === 'ending') bass(12, 0.15, 2); return; }
    if (tn < 0.2) { if (b === 0 && (s >> 4) % 2 === 0) kick(0.22); if (b === 3 && (s >> 4) % 2 === 0) kick(0.1); if (b === 0 && (s >> 4) % 4 === 1) bass([0, 3, 7, -2][(s >> 6) % 4], 0.22, 1.5); return; }
    // combat / tension rhythm
    if (b % 4 === 0) kick(0.2 + tn * 0.25);
    if (tn > 0.45 && b % 4 === 2) hat(0.05 + tn * 0.08);
    if (tn > 0.7 && b % 2 === 1) hat(0.03);
    const pat = [0, -1, -1, 0, -1, -1, 3, -1, 0, -1, -1, -1, 5, -1, 3, -1], n = pat[b];
    if (n >= 0 && tn > 0.3) bass(n + (mood === 'boss' && b > 11 ? 1 : 0), 0.11 + tn * 0.14, 0.17);
    if (mood === 'boss' && b === 0) { this._tone(this.musicBus, { type: 'sawtooth', f0: root * 4, f1: root * 3.9, dur: 0.8, g: 0.05 }); }
  }
}
