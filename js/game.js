// Central game controller: renderer, main loop, state machine, level flow, saves, wiring of all systems.
import * as THREE from 'three';
import { EffectComposer } from './vendor/postprocessing/EffectComposer.js';
import { RenderPass } from './vendor/postprocessing/RenderPass.js';
import { UnrealBloomPass } from './vendor/postprocessing/UnrealBloomPass.js';
import { OutputPass } from './vendor/postprocessing/OutputPass.js';
import { clamp, lerp, nextFrame } from './utils.js';
import { settings } from './settings.js';
import { saveSystem } from './saveSystem.js';
import { Input } from './input.js';
import { Materials, makeFxTextures } from './textures.js';
import { Effects, sharedUniforms } from './effects.js';
import { Level } from './levels.js';
import { LEVELS, levelCount } from './levelData.js';
import { EnemyManager } from './enemies.js';
import { Inventory } from './inventory.js';
import { Player } from './player.js';
import { WeaponSystem, WEAPONS } from './weapons.js';
import { LightPool, Flashlight } from './lighting.js';
import { INTRO, ENDING, BRIEFINGS, DOCS } from './story.js';
import { mixinGameplay } from './gameplay.js';
import { TouchControls, isTouchDevice } from './touch.js';
import { viewportSize, computeStage, applyStage, setFullscreen, fullscreenToggle, isFullscreen } from './display.js';

export { fullscreenToggle };

const DIFFS = [
  { name: 'Scout', hp: 0.75, dmg: 0.6, speed: 0.92, acc: 0.8 },
  { name: 'Veteran', hp: 1, dmg: 1, speed: 1, acc: 1 },
  { name: 'Survivor', hp: 1.35, dmg: 1.45, speed: 1.08, acc: 1.2 },
];

export class Game {
  constructor(canvas, ui, audio) {
    this.canvas = canvas; this.ui = ui; this.audio = audio; ui.g = this;
    this.state = 'boot'; this.prevState = null; this.time = 0; this.frame = 0; this.dmgMul = 1;
    this.levelIndex = 0; this.level = null; this.world = null; this.nav = null; this.levelDef = null;
    this.difficulty = 1; this.diff = DIFFS[1]; this.flags = {}; this.done = new Set(); this.objIndex = 0;
    this.stats = { kills: 0, time: 0, deaths: 0, secrets: 0 }; this.lookDelta = { x: 0, y: 0 };
    this.radioQ = []; this.radioT = 0; this.timer = null; this.boss = null; this.lastSave = null; this.checkpointId = null;
    this.mats = null; this.matsKey = ''; this.delayed = []; this.shakeAmt = 0; this.perf = { acc: 0, n: 0, fps: 60, bad: 0, good: 0, t: 0 };
    this.autoScale = 1; this.combatT = 0; this.mood = 'explore'; this.loading = false; this.hz = { rad: 0, tick: 0, geiger: 0 };
    this.prompt = null; this.cine = null; this.endT = null; this.disposed = false; this.loadId = 0;

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', alpha: false, stencil: false });
    this.renderer.autoClear = false; this.renderer.toneMapping = THREE.ACESFilmicToneMapping; this.renderer.toneMappingExposure = 1.15;
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.scene = new THREE.Scene(); this.scene.background = new THREE.Color(0x030405); this.scene.fog = new THREE.FogExp2(0x090b0e, 0.034);
    this.camera = new THREE.PerspectiveCamera(settings.v.fov, 1, 0.05, 140); this.scene.add(this.camera);
    this.hemi = new THREE.HemisphereLight(0x8aa0b8, 0x20180f, 0.2); this.scene.add(this.hemi);

    this.fxTex = makeFxTextures();
    this.quality = settings.q;
    this.fx = new Effects(this.scene, this.fxTex, this.quality);
    this.input = new Input(canvas);
    this.inv = new Inventory();
    this.player = new Player(this.camera); this.player.eye = this.camera.position;
    this.weapons = new WeaponSystem(this);
    this.weapons.scene.environment = this._makeEnv();
    this.lightPool = new LightPool(this.scene, this.quality.lights);
    this.flashlight = new Flashlight(this.camera, this.quality);
    this.enemies = null;   // created after materials exist
    this.aiCtx = this._makeAiCtx();
    this.composer = null; this._composerKey = '';

    this.touch = isTouchDevice() ? new TouchControls(this.input, this) : null; this.isTouch = !!this.touch; this.input.touchMode = this.isTouch; if (this.isTouch) document.body.classList.add('touch');
    this._wire();
    this.applyQuality(); this.resize();
    const rs = () => { this.resize(); clearTimeout(this._rsT); this._rsT = setTimeout(() => this.resize(), 300); };
    window.addEventListener('resize', rs); window.addEventListener('orientationchange', rs);
    if (window.visualViewport) window.visualViewport.addEventListener('resize', rs);
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.state === 'playing') this.pause(); });
    document.addEventListener('fullscreenchange', rs); document.addEventListener('webkitfullscreenchange', rs);
    settings.on('change', () => { this.applyQuality(); this.resize(); });
    this.clock = performance.now();
    requestAnimationFrame((t) => this.loop(t));
  }

  _makeEnv() {
    // tiny procedural studio environment so metallic viewmodels reflect something
    const sc = new THREE.Scene(), g = new THREE.SphereGeometry(5, 16, 12);
    const top = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0x3a4048, side: THREE.BackSide })); sc.add(top);
    const add = (c, x, y, z, w, h) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); sc.add(m); };
    add(0xfff0d8, 2, 3.5, 1, 3, 1.5); add(0x90a8c8, -3, 1, -2, 1.5, 3); add(0x806040, 0, -3, 0, 4, 4); add(0xffffff, 0, 3, -3, 2, 1);
    const pm = new THREE.PMREMGenerator(this.renderer), rt = pm.fromScene(sc, 0.04); pm.dispose(); g.dispose();
    return rt.texture;
  }

  // ------------------------------------------------------------------ setup
  _wire() {
    const { ui, input, player, weapons } = this;
    input.onPauseRequest = () => this._pauseKey();
    input.onRebind = () => ui.emit('rebound');
    player.onStep = (k, sp) => { this.audio.step(this.level ? this.level.zoneAt(player.pos.x, player.pos.z).step || 'concrete' : 'concrete', k * 0.8); this.noise(player.pos.x, player.pos.z, 3 + k * 9); };
    player.onDamage = (amt, ang, type, dead) => {
      ui.hurt(ang, amt); if (type !== 'rad' && type !== 'toxic') { this.audio.hurt(amt > 22); this.shake(clamp(amt / 40, 0.1, 0.8)); }
      if (type === 'fall') this.audio.land(1);
    };
    player.onDeath = (type) => this._onDeath(type);
    weapons.onHit = (kill, head) => { ui.hitMarker(kill, head); if (head || kill) this.audio.headshot(); else this.audio.hitMarker(); };
    this.canvas.addEventListener('click', () => { if (this.state === 'playing' && !input.locked && !this.isTouch) { input.fallback = false; input.requestLock(); } });
    ui.on('action', (a, d) => this._uiAction(a, d || {}));
    ui.on('uisound', (k) => this.audio.ui(k));
    ui.on('rebind', (a) => { input.rebinding = a; });
    window.addEventListener('keydown', (e) => {
      const st = this.state;
      if (st === 'journal' && (e.code === 'Tab' || e.code === 'Escape')) { e.preventDefault(); this.closeJournal(); }
      else if (st === 'reading' && ['Escape', 'Enter', 'Space', 'KeyE'].includes(e.code)) { e.preventDefault(); this.closeDoc(); }
      else if (st === 'paused' && e.code === 'Escape' && !input.rebinding && performance.now() - (this._pausedAt || 0) > 350 && ui.visible === 'pause') this.resume();
      else if (st === 'cinematic' && this.cine && this.cine.kind === 'intro' && (e.code === 'Space' || e.code === 'Escape')) this.endIntro();
    });
  }

  _makeAiCtx() {
    const g = this;
    return {
      player: this.player, world: null, nav: null, level: null, time: 0, diff: this.diff, audio: this.audio, fx: this.fx, projectiles: null,
      pathBudget: 3, coverBudget: 2, viewDist: 60, combat: false,
      damagePlayer: (a, x, z, type) => g.player.damage(a, x, z, type),
      shake: (n) => g.shake(n),
      noise: (x, z, r) => g.noise(x, z, r),
      knock: (dx, dz, f) => { g.player.vel.x += dx * f; g.player.vel.z += dz * f; g.player.vel.y = Math.max(g.player.vel.y, 3.5 * Math.min(1, f / 8)); g.player.body.onGround = false; },
      summon: (e) => g.summon(e), onBoss: (e) => g.onBoss(e), onAlert: (e) => g.onAlert(e),
    };
  }

  applyQuality() {
    const q = settings.q; this.quality = q;
    this.fx.setQuality(q); this.lightPool.setCount(q.lights); this.flashlight.apply(q);
    this.camera.fov = settings.v.fov; this.camera.updateProjectionMatrix();
  }

  resize() {
    const vp = viewportSize(), q = settings.q, st = computeStage(vp.w, vp.h, settings.v.displayMode), w = st.w, h = st.h;
    applyStage(st, this.isTouch); this.stage = st;
    let pr = Math.min(window.devicePixelRatio || 1, q.pixelCap) * settings.v.resScale * this.autoScale;
    const budget = q.pixels || 2.1e6; if (w * h * pr * pr > budget) pr = Math.sqrt(budget / (w * h));
    this.renderer.setPixelRatio(Math.max(0.3, pr)); this.renderer.setSize(w, h, false);
    this.canvas.style.width = w + 'px'; this.canvas.style.height = h + 'px';
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.weapons.resize(w / h);
    sharedUniforms.uScale.value = h * this.renderer.getPixelRatio() * 0.9;
    this._buildComposer(w, h);
  }

  _buildComposer(w, h) {
    const want = settings.q.bloom;
    if (!want) { if (this.composer) { this.composer.dispose && this.composer.dispose(); this.composer = null; } return; }
    if (!this.composer) {
      const c = new EffectComposer(this.renderer);
      this.rp1 = new RenderPass(this.scene, this.camera);
      this.rp2 = new RenderPass(this.weapons.scene, this.weapons.camera); this.rp2.clear = false; this.rp2.clearDepth = true;
      this.bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.55, 0.6, 0.82);
      c.addPass(this.rp1); c.addPass(this.rp2); c.addPass(this.bloom); c.addPass(new OutputPass());
      this.composer = c;
    }
    const pr = this.renderer.getPixelRatio(); this.composer.setPixelRatio(pr); this.composer.setSize(w, h);
  }

  // ------------------------------------------------------------------ main loop
  loop(t) {
    if (this.disposed) return;
    requestAnimationFrame((tt) => this.loop(tt));
    let dt = (t - this.clock) / 1000; this.clock = t; if (!(dt > 0)) dt = 0.016; dt = Math.min(dt, 0.05);
    this.frame++;
    try { this.tick(dt); } catch (e) { this._crash(e); }
  }

  _crash(e) {
    console.error(e);
    if (!this._crashed) { this._crashed = 0; }
    if (++this._crashed > 30) { const f = document.getElementById('fatal'); if (f) { f.style.display = 'block'; f.textContent = 'Runtime error:\n' + (e && e.stack || e); } this.disposed = true; }
  }

  tick(dt) {
    this._perf(dt);
    const st = this.state;
    if (st === 'playing') this.updatePlaying(dt);
    else if (st === 'cinematic') this.updateCinematic(dt);
    else if (st === 'dead') { this.updateDead(dt); }
    else if (st === 'paused' || st === 'reading' || st === 'journal' || st === 'complete') { /* frozen */ }
    if (st === 'playing' || st === 'cinematic' || st === 'dead' || st === 'paused' || st === 'reading' || st === 'journal' || st === 'complete' || st === 'ready') this.render();
    else { this.renderer.setRenderTarget(null); this.renderer.setClearColor(0x050607, 1); this.renderer.clear(); }
    this.input.endFrame();
  }

  render() {
    const r = this.renderer;
    if (this.composer && this.state !== 'cinematic') { this.composer.render(); return; }
    r.setRenderTarget(null); r.clear();
    r.render(this.scene, this.camera);
    if (this.state !== 'cinematic' && this.state !== 'ready') { r.clearDepth(); r.render(this.weapons.scene, this.weapons.camera); }
  }

  _perf(dt) {
    const p = this.perf; p.acc += dt; p.n++; p.t += dt;
    if (p.t < 1) return; const avg = p.acc / p.n; p.fps = 1 / avg; p.acc = 0; p.n = 0; p.t = 0;
    if (settings.v.showFps) this.ui.setPerf(`${Math.round(p.fps)} FPS · ${this.renderer.info.render.calls} calls · ${(this.renderer.info.render.triangles / 1000).toFixed(0)}k tris · ${this.enemies ? this.enemies.alive().length : 0} AI · res ${this.autoScale.toFixed(2)}`); else this.ui.setPerf(null);
    if (this.state !== 'playing' || !settings.v.adaptive) { p.bad = p.good = 0; return; }
    if (p.fps < 34) { p.bad++; p.good = 0; } else if (p.fps > 56) { p.good++; p.bad = 0; } else { p.bad = p.good = 0; }
    if (p.bad >= 2 && this.autoScale > 0.56) { this.autoScale = Math.max(0.55, this.autoScale - 0.15); p.bad = 0; this.resize(); }
    else if (p.bad >= 3 && this.autoScale <= 0.56 && settings.v.quality !== 'low') { settings.set('quality', settings.v.quality === 'high' ? 'medium' : 'low'); this.autoScale = 0.8; p.bad = 0; this.ui.toast('Quality lowered automatically', 'info', 2000); }
    else if (p.good >= 8 && this.autoScale < 1) { this.autoScale = Math.min(1, this.autoScale + 0.1); p.good = 0; this.resize(); }
  }

  // ------------------------------------------------------------------ states
  setState(s) { this.prevState = this.state; this.state = s; this.input.enabled = s === 'playing' || s === 'cinematic' || s === 'dead'; if (this.touch) this.touch.show(s === 'playing'); document.body.dataset.state = s; }

  _pauseKey() {
    if (this.state === 'playing') this.pause();
    else if (this.state === 'journal') this.closeJournal(true);
    else if (this.state === 'reading') this.closeDoc();
    else if (this.state === 'cinematic') { /* skip handled elsewhere */ }
  }
  pause() {
    if (this.state !== 'playing') return;
    this._pausedAt = performance.now(); this.setState('paused'); this.input.exitLock(); this.audio.suspendWorld(true); this.ui.show('pause');
  }
  resume() {
    if (this.state !== 'paused') return;
    this.ui.hideAll(); this.setState('playing'); this.audio.suspendWorld(false); this.input.fallback = false; this.input.requestLock(); this.canvas.focus();
  }
  openJournal() { if (this.state !== 'playing') return; this.setState('journal'); this.input.exitLock(); this.ui.show('journal'); this.audio.paper(); }
  closeJournal(fromEsc) { if (this.state !== 'journal') return; this.ui.hide('journal'); this.setState('playing'); this.input.fallback = false; this.input.requestLock(); }
  openDoc(id) { if (!DOCS[id]) return; this.setState('reading'); this.input.exitLock(); this.ui.show('doc', { id }); this.audio.paper(); }
  closeDoc() { if (this.state !== 'reading') return; this.ui.hide('doc'); this.setState('playing'); this.input.fallback = false; this.input.requestLock(); }

  // ------------------------------------------------------------------ UI actions
  _uiAction(a, d) {
    switch (a) {
      case 'continue': { const l = saveSystem.latest(levelCount() - 1); if (l) this.loadSave(l.save); break; }
      case 'startnew': this.newGame(d.difficulty ?? 1, !!d.skipIntro); break;
      case 'loadslot': { const r = saveSystem.read(d.slot, levelCount() - 1); if (r.save) this.loadSave(r.save); else this.ui.toast('Save unavailable', 'warn'); break; }
      case 'saveslot': if (this.level) { if (this.saveTo(d.slot)) { this.ui.toast('Game saved'); this.ui.show('save'); } else this.ui.toast('Could not save (storage full or blocked)', 'warn'); } break;
      case 'delslot': saveSystem.remove(d.slot); this.ui.visible === 'save' ? this.ui.show('save') : this.ui.show('load'); break;
      case 'resume': this.resume(); break;
      case 'restartcp': case 'respawn': this.respawn(); break;
      case 'tomenu': this.toMenu(); break;
      case 'begin': this.beginLevel(); break;
      case 'nextlevel': this.nextLevel(); break;
      case 'closejournal': this.closeJournal(); break;
      case 'closedoc': if (this.state === 'journal') this.ui.back(); else this.closeDoc(); break;
      case 'fullscreen': fullscreenToggle(); break;
      case 'testsound': this.audio.init(); this.audio.gun('rifle'); this.audio.radio('Test, one two.', 0); break;
      case 'resetkeys': settings.resetBindings(); this.ui.emit('rebound'); break;
      case 'closeAll': break;
      default: break;
    }
  }

  toMenu() {
    this.setState('menu'); this.input.exitLock(); this.audio.suspendWorld(false); this.audio.setMood('none', 55); this.audio.setMaskBreath(false);
    this._clearLevel(); this.ui.showHud(false); this.ui.hideAll(); this.ui.setBoss(null); this.ui.setTimer(null); this.ui.show('main');
    this.state = 'menu';
  }

  // ------------------------------------------------------------------ level loading
  _clearLevel() {
    this.loadId++;
    if (this.enemies) this.enemies.clear();
    if (this.level) { this.scene.remove(this.level.group); this.level.dispose(); this.level = null; }
    this.fx.reset(); this.lightPool.clear(); this.world = null; this.nav = null; this.radioQ.length = 0; this.radioT = 0; this.ui.hideSubtitle(); this.ui.setTimer(null); this.timer = null; this._subHide = 0; this.baseMood = null; this.cpPos = null; this.boss = null; this.delayed.length = 0;
    this.flashlight.k = 0; this.flashlight.spot.intensity = 0; this.player.flashlight = false; this.player.mask = false; this.audio.setMaskBreath(false); this.audio.setBuzz(0);
  }

  async ensureMaterials() {
    const q = settings.q, key = q.texSize + '|' + q.normalMaps;
    if (this.mats && this.matsKey === key) return;
    const m = new Materials(); await m.build(q.texSize, q.normalMaps, (p) => this.ui.loading(0.02 + p * 0.5, 'Forging surfaces…'));
    this.mats = m; this.matsKey = key;
    if (this.enemies) { this.enemies.clear(); }
    this.enemies = new EnemyManager(this.scene, this.mats, this.audio, this.fx);
    this.enemies.on('death', (e, info) => this._onEnemyDeath(e, info));
    this.aiCtx.projectiles = this.enemies.projectiles;
  }

  /** Load a level; opts: {save, fresh:{inventory carry}}; leaves state 'ready' (awaiting begin click). */
  async loadLevel(index, opts = {}) {
    const my = ++this.loadId; this.loading = true; this.setState('loading'); this.input.exitLock();
    this.ui.hideAll(); this.ui.showHud(false); this.ui.show('loading'); this.ui.loadTip(); this.ui.loading(0, 'Preparing…');
    this._clearLevel(); this.loadId = my;
    try {
      await nextFrame(); await this.ensureMaterials();
      const def = LEVELS[index]; if (!def) throw new Error('No such level ' + index);
      this.levelIndex = index; this.levelDef = def;
      const level = new Level(def, { mats: this.mats, quality: settings.q, done: this.done, fxTex: this.fxTex });
      await level.build((p, s) => this.ui.loading(0.55 + p * 0.45, s || 'Building level…'));
      if (my !== this.loadId) { level.dispose(); return false; }
      this.level = level; this.world = level.world; this.nav = level.nav; this.scene.add(level.group);
      this.scene.fog.color.setHex(def.fog.color); this.scene.fog.density = def.fog.density; this.scene.background.setHex(def.fog.color);
      sharedUniforms.uFogColor.value.setHex(def.fog.color); sharedUniforms.uFogDensity.value = def.fog.density;
      const c = this.scene.fog.color; this.hemi.intensity = 0.2;
      this.aiCtx.world = this.world; this.aiCtx.nav = this.nav; this.aiCtx.level = level; this.aiCtx.projectiles = this.enemies.projectiles;
      this.audio.setAmbience(def.ambience || {}); this.audio.setMood(def.music?.mood || 'explore', def.music?.root || 55); this.mood = def.music?.mood || 'explore';
      this._spawnEnemies(); this._applyObjectiveText(false);
      // player placement
      const s = opts.save, cp = s && s.checkpoint;
      const st = level.start; let x = st.x, z = st.z, yaw = def.startYaw ?? st.yaw ?? 0;
      if (cp && (cp.x || cp.z)) { x = cp.x; z = cp.z; yaw = cp.yaw; }
      this.player.reset(x, z, yaw, s ? Math.max(s.player.health, 60) : 100, s ? s.player.armor : (opts.armor || 0));
      this.player.filter = s ? s.player.filter : 100; this.player.battery = s ? s.player.battery : 100;
      this.player.speedMul = 1; this.player.god = false;
      this.weapons.equip(this.inv.has(this.inv.current) ? this.inv.current : 'pistol', true); this.ui.refreshAmmo();
      this.ui.loading(1, 'Ready');
      await nextFrame(); await nextFrame();
      this.world.update && this.world.update();
      this.loading = false; this.setState('ready');
      return true;
    } catch (e) {
      console.error(e); this.loading = false; this.state = 'menu'; this.ui.hideAll(); this.ui.show('main'); this.ui.toast('Failed to load level: ' + (e && e.message), 'warn', 6000); return false;
    }
  }

  _spawnEnemies() {
    for (const s of this.level.spawns) {
      if (s.id && this.done.has(s.id)) continue;
      this.enemies.spawn(s.type, s.x, s.z, { diff: this.diff, id: s.id, dormant: s.dormant, yaw: s.yaw, squad: s.squad, patrol: s.patrol });
    }
  }

  // ------------------------------------------------------------------ campaign flow
  resetCampaignState(difficulty) {
    this.difficulty = difficulty; this.diff = DIFFS[difficulty] || DIFFS[1]; this.aiCtx.diff = this.diff;
    this.inv.reset(); this.flags = {}; this.done = new Set(); this.objIndex = 0; this.stats = { kills: 0, time: 0, deaths: 0, secrets: 0 };
    this.checkpointId = null; this.lastSave = null;
  }

  async newGame(difficulty, skipIntro) {
    this.audio.init(); settings.set('difficulty', difficulty);
    this.resetCampaignState(difficulty);
    const ok = await this.loadLevel(0); if (!ok) return;
    this.lastSave = this.makeSave(true);
    if (skipIntro) this.showBriefing(); else this.startIntro();
  }

  async loadSave(s) {
    this.audio.init();
    this.difficulty = s.difficulty; this.diff = DIFFS[s.difficulty] || DIFFS[1]; this.aiCtx.diff = this.diff;
    this.inv.load(s.inventory); this.inv.medkits = s.player.medkits; this.flags = { ...s.flags }; this.done = new Set(s.done); this.objIndex = s.objective;
    this.stats = { ...s.stats }; this.checkpointId = s.checkpoint.id; this.lastSave = s;
    const ok = await this.loadLevel(s.level, { save: s }); if (!ok) return;
    this._applyFlagsToWorld(); this._applyObjectiveText(false);
    this.showBriefing(true);
  }

  showBriefing(resume = false) {
    const b = BRIEFINGS[this.levelIndex] || { title: this.levelDef.name, sub: '', text: '' };
    this.ui.hideAll(); this.ui.briefing(this.levelIndex, resume ? { ...b, text: b.text } : b); this.ui.show('briefing'); this.setState('ready');
  }

  beginLevel() {
    if (this.state !== 'ready') return;
    if (settings.v.autoFullscreen && !isFullscreen()) setFullscreen(true);
    this.ui.hideAll(); this.ui.showHud(true); this.setState('playing'); this.audio.suspendWorld(false); this.input.fallback = false; this.input.requestLock(); this.canvas.focus();
    this.ui.refreshAmmo(); this._announceObjective();
    if (!this._started || this._startedLevel !== this.levelIndex || this._freshStart) {
      this._started = true; this._startedLevel = this.levelIndex; this._freshStart = false;
      if (!this.flags['_started_' + this.levelIndex]) { this.flags['_started_' + this.levelIndex] = true; this.run(this.levelDef.onStart || []); }
    }
    this.saveCheckpoint(this.player.pos.x, this.player.pos.z, this.player.yaw, 'start', true);
  }

  async nextLevel() {
    const next = this.levelIndex + 1;
    if (next >= levelCount()) { this.startEnding(); return; }
    const carry = { armor: this.player.armor };
    this.inv.keys.clear(); // keys do not carry across missions
    this.objIndex = 0; this.flags = {}; this.done = new Set([...this.done].filter((d) => !d.startsWith(LEVELS[this.levelIndex].id + ':')));
    const ok = await this.loadLevel(next, carry); if (!ok) return;
    this._freshStart = true; this.lastSave = this.makeSave(true); this.saveTo('auto'); this.showBriefing();
  }

  completeLevel() {
    if (this.state !== 'playing') return;
    this.setState('complete'); this.input.exitLock(); this.ui.showHud(false); this.audio.stinger(); this.audio.setMood('calm', 55);
    const s = this.stats, total = this.level.secretsTotal;
    this.ui.complete(this.levelDef.name, [['Time', fmt(s.time)], ['Enemies killed', s.kills], ['Secrets', `${s.secrets} / ${total}`], ['Deaths', s.deaths], ['Documents', this.inv.docs.length]]);
    this.ui.show('complete');
  }

  // ------------------------------------------------------------------ intro / ending
  startIntro() {
    this.ui.hideAll(); this.ui.show('intro'); this.setState('cinematic'); this.audio.setMood('calm', 48);
    this.cine = { t: 0, line: -1, lineT: 0, total: INTRO.lines.reduce((a, l) => a + l.d, 0), kind: 'intro' }; this.input.enabled = true; this.ui.introText('', false);
  }
  updateCinematic(dt) {
    const c = this.cine; if (!c) return;
    this.time += dt; this.level.update(dt, this.time, this.player.pos, settings.q); this.fx.update(dt, this.camera.position, this.camera);
    if (c.kind === 'intro') {
      c.t += dt; c.lineT -= dt;
      if (c.lineT <= 0) { c.line++; if (c.line >= INTRO.lines.length) return this.endIntro(); const l = INTRO.lines[c.line]; c.lineT = l.d; this.ui.introText(l.t, !!l.big); }
      const P = INTRO.camPath, u = clamp(c.t / c.total, 0, 1) * (P.length - 1), i = Math.min(P.length - 2, Math.floor(u)), f = u - i, a = P[i], b = P[i + 1], k = f * f * (3 - 2 * f);
      this.camera.position.set(lerp(a[0], b[0], k) * this.level.cs, lerp(a[1], b[1], k), lerp(a[2], b[2], k) * this.level.cs);
      this.camera.rotation.set(lerp(a[4], b[4], k), lerp(a[3], b[3], k), 0, 'YXZ');
      if (this.input.pressed('jump') || this.input.mousePressed[0]) this.endIntro();
    } else if (c.kind === 'end') this._updateEnding(dt);
    this.lightPool.update(dt, this.level, this.camera.position, this.world);
  }
  endIntro() { this.cine = null; this.ui.hide('intro'); this.showBriefing(); }

  startEnding() {
    this.setState('cinematic'); this.input.exitLock(); this.ui.showHud(false); this.ui.hideAll(); this.ui.show('end'); this.audio.setMood('calm', 52);
    this.cine = { kind: 'end', line: -1, lineT: 0, phase: 0, t: 0 }; this.endT = 0;
    if (!this.level) return;
  }
  _updateEnding(dt) {
    const c = this.cine, el = document.getElementById('end-text');
    c.lineT -= dt;
    if (c.phase === 0 && c.lineT <= 0) {
      c.line++; if (c.line >= ENDING.length) { c.phase = 1; document.getElementById('end-credits').classList.remove('hidden'); document.getElementById('end-btns').classList.remove('hidden'); el.textContent = 'LAST LIGHT: BELOW ZERO'; return; }
      const l = ENDING[c.line]; c.lineT = l.d; el.style.opacity = 0; setTimeout(() => { el.textContent = l.t; el.style.opacity = 1; }, 400);
    }
  }
  updateDead(dt) { this.time += dt; this.player.update(dt, this.input, this.world, this); this.fx.update(dt, this.camera.position, this.camera); this.enemies.update(dt, this._ctx(dt)); this.level.update(dt, this.time, this.player.pos, settings.q); this.deadT += dt; if (this.deadT > 1.8 && !this.ui.isOpen('dead')) { this.input.exitLock(); this.ui.show('dead', { msg: this.deathMsg }); } }

  // ------------------------------------------------------------------ saves
  makeSave(atStart = false) {
    const p = this.player, cp = this.cpPos || { x: this.level.start.x, y: 0, z: this.level.start.z, yaw: this.levelDef.startYaw || 0 };
    return {
      v: 1, ts: Date.now(), level: this.levelIndex, difficulty: this.difficulty,
      checkpoint: { x: atStart ? 0 : cp.x, y: 0, z: atStart ? 0 : cp.z, yaw: cp.yaw || 0, id: atStart ? 'start' : (this.checkpointId || 'cp') },
      player: { health: Math.max(1, p.health), armor: p.armor, filter: p.filter, battery: p.battery, medkits: this.inv.medkits },
      inventory: this.inv.serialize(), flags: this._cleanFlags(), done: [...this.done], stats: { ...this.stats }, objective: this.objIndex,
    };
  }
  _cleanFlags() { const o = {}; for (const k in this.flags) if (typeof this.flags[k] === 'boolean') o[k] = this.flags[k]; return o; }
  saveTo(slot) {
    if (!this.level) return false;
    // manual save stores the exact position; autosave stores the checkpoint
    const s = this.makeSave(false);
    if (slot !== 'auto') { s.checkpoint = { x: this.player.pos.x, y: this.player.pos.y, z: this.player.pos.z, yaw: this.player.yaw, id: 'manual' }; }
    return saveSystem.write(slot, s);
  }
  saveCheckpoint(x, z, yaw, id, quiet) {
    this.cpPos = { x, y: 0, z, yaw }; this.checkpointId = id;
    this.lastSave = this.makeSave(false); saveSystem.write('auto', this.lastSave);
    if (!quiet) { this.ui.toast('Checkpoint reached', 'info', 1800); this.audio.ui('click'); }
  }

  // ------------------------------------------------------------------ death & respawn
  _onDeath(type) {
    this.stats.deaths++; this.deadT = 0; this.setState('dead'); this.ui.setBoss(null); this.ui.showHud(true);
    const msgs = { rad: 'The radiation took you slowly.', toxic: 'The sludge eats through everything.', fall: 'A long way down.', claw: 'Torn apart in the dark.', bullet: 'Shot down by the Directorate garrison.', acid: 'Dissolved.', smash: 'Crushed.', explosion: 'Blown apart.' };
    this.deathMsg = msgs[type] || 'The dark takes another scout.'; this.audio.setMood('dead', 40); this.audio.setMaskBreath(false);
    this.weapons.flashT = 0;
  }
  async respawn() {
    this.ui.hideAll(); const s = this.lastSave; if (!s) { this.toMenu(); return; }
    this.inv.load(s.inventory); this.inv.medkits = s.player.medkits; this.flags = { ...s.flags }; this.done = new Set(s.done); this.objIndex = s.objective; const deaths = this.stats.deaths; this.stats = { ...s.stats, deaths };
    const ok = await this.loadLevel(s.level, { save: s }); if (!ok) return;
    this._applyFlagsToWorld(); this._applyObjectiveText(false);
    this.ui.hideAll(); this.ui.showHud(true); this.setState('playing'); this.input.fallback = false; this.input.requestLock(); this.audio.suspendWorld(false); this.canvas.focus(); this.ui.refreshAmmo();
  }
}

const fmt = (s) => { s = Math.floor(s); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

mixinGameplay(Game);
export { DIFFS, LEVELS, WEAPONS };
