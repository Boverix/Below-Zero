// First-person controller: movement, crouch, jump, head bob, damage, survival stats.
import * as THREE from 'three';
import { clamp, lerp, damp } from './utils.js';
import { settings } from './settings.js';

const G = 19, WALK = 4.3, SPRINT = 7.2, CROUCH_SPD = 2.2, JUMP = 6.5;
const STAND_H = 1.78, CROUCH_H = 1.05, STAND_EYE = 1.64, CROUCH_EYE = 0.94;

export class Player {
  constructor(camera) {
    this.camera = camera;
    this.body = { pos: new THREE.Vector3(), vel: new THREE.Vector3(), radius: 0.34, height: STAND_H, onGround: true, impact: 0 };
    this.pos = this.body.pos; this.vel = this.body.vel;
    this.yaw = 0; this.pitch = 0; this.kickPitch = 0; this.kickYaw = 0; this.roll = 0;
    this.crouchK = 0; this.eyeH = STAND_EYE; this.chestY = 1.3; this.sprinting = false; this.moving = false; this.crouching = false; this.aiming = false;
    this.health = 100; this.maxHealth = 100; this.armor = 0; this.filter = 100; this.battery = 100; this.flashlight = false; this.mask = false;
    this.dead = false; this.vis = 1; this.bobPhase = 0; this.bobAmt = 0; this.landDip = 0; this.stepAcc = 0; this.lastFire = -9; this.coyote = 0; this.jumpBuf = 0;
    this.god = false; this.speedMul = 1; this.hurtT = 0; this.shake = 0; this.medCD = 0; this.healQueue = 0;
    this.onDamage = null; this.onDeath = null; this.onStep = null; this.onLand = null;
    this._ax = { x: 0, z: 0 }; this._look = { x: 0, y: 0 };
  }

  reset(x, z, yaw, health = 100, armor = 0) {
    this.pos.set(x, 0, z); this.vel.set(0, 0, 0); this.yaw = yaw; this.pitch = 0; this.kickPitch = this.kickYaw = this.roll = 0;
    this.health = health; this.armor = armor; this.dead = false; this.crouchK = 0; this.body.height = STAND_H; this.body.onGround = true; this.hurtT = 0; this.healQueue = 0;
    this.updateCamera(0, 0);
  }

  update(dt, input, world, game) {
    const b = this.body, ax = input.moveAxis(this._ax), lk = input.consumeLook(dt, this._look);
    if (this.dead) { this._deadCam(dt); return; }
    // look
    this.yaw -= lk.x * (this.aiming ? 0.7 : 1);
    this.pitch = clamp(this.pitch - lk.y * (settings.v.invertY ? -1 : 1) * (this.aiming ? 0.7 : 1), -1.5, 1.5);
    // crouch
    const wantCrouch = input.down('crouch');
    if (wantCrouch) this.crouchK = Math.min(1, this.crouchK + dt * 6);
    else if (this.crouchK > 0) { if (world.fits(this.pos.x, this.pos.y, this.pos.z, b.radius, STAND_H)) this.crouchK = Math.max(0, this.crouchK - dt * 6); }
    this.crouching = this.crouchK > 0.5;
    b.height = lerp(STAND_H, CROUCH_H, this.crouchK); this.eyeH = lerp(STAND_EYE, CROUCH_EYE, this.crouchK); this.chestY = lerp(1.3, 0.75, this.crouchK);
    // speed
    this.aiming = input.aim && !this.sprinting;
    const forwardish = ax.z > 0.3;
    this.sprinting = input.down('sprint') && forwardish && !this.crouching && b.onGround && !this.aiming && game.canSprint();
    let speed = this.sprinting ? SPRINT : this.crouching ? CROUCH_SPD : WALK;
    if (this.aiming) speed *= 0.62; speed *= game.weaponMoveMul() * this.speedMul;
    const sn = Math.sin(this.yaw), cs = Math.cos(this.yaw);
    // forward = (-sin, -cos), right = (cos, -sin)
    const wx = (-sn * ax.z + cs * ax.x) * speed, wz = (-cs * ax.z - sn * ax.x) * speed;
    const acc = b.onGround ? 13 : 2.2;
    const k = Math.min(1, acc * dt);
    this.vel.x += (wx - this.vel.x) * k; this.vel.z += (wz - this.vel.z) * k;
    // jump
    this.jumpBuf -= dt; this.coyote -= dt; if (b.onGround) this.coyote = 0.09;
    if (input.pressed('jump')) this.jumpBuf = 0.12;
    if (this.jumpBuf > 0 && this.coyote > 0 && !this.crouching) { this.vel.y = JUMP; b.onGround = false; this.coyote = 0; this.jumpBuf = 0; game.audio.step('concrete', 0.5); }
    // physics
    this.vel.y -= G * dt;
    b.impact = 0; const wasGround = b.onGround;
    world.moveBody(b, dt);
    if (b.impact > 0 && !wasGround) {
      const imp = b.impact; this.landDip = Math.min(0.2, imp * 0.012);
      if (imp > 4) { game.audio.land(clamp(imp / 12, 0.3, 1)); game.noise(this.pos.x, this.pos.z, 8 + imp); }
      if (imp > 12.5) this.damage((imp - 12.5) * 7, this.pos.x, this.pos.z, 'fall');
    }
    // footsteps / bob
    const hs = Math.hypot(this.vel.x, this.vel.z); this.moving = hs > 0.6 && b.onGround;
    if (this.moving) {
      this.stepAcc += hs * dt; const stride = this.sprinting ? 3.1 : this.crouching ? 1.6 : 2.2;
      this.bobPhase += hs * dt * (this.sprinting ? 1.05 : 1.2);
      if (this.stepAcc > stride) { this.stepAcc = 0; this.onStep && this.onStep(this.sprinting ? 1 : this.crouching ? 0.25 : 0.6, hs); }
    }
    this.bobAmt = damp(this.bobAmt, this.moving ? hs / WALK : 0, 8, dt);
    this.landDip = damp(this.landDip, 0, 7, dt);
    // recoil spring-back
    this.kickPitch = damp(this.kickPitch, 0, 9, dt); this.kickYaw = damp(this.kickYaw, 0, 9, dt);
    this.roll = damp(this.roll, -ax.x * 0.018 * (this.sprinting ? 1.4 : 1), 8, dt);
    if (this.hurtT > 0) this.hurtT -= dt;
    if (this.medCD > 0) this.medCD -= dt;
    if (this.healQueue > 0) { const h = Math.min(this.healQueue, 38 * dt); this.healQueue -= h; this.health = Math.min(this.maxHealth, this.health + h); }
    this.updateCamera(dt, game.fxShake());
  }

  updateCamera(dt, shake = 0) {
    const cam = this.camera, bob = settings.v.headBob ? 1 : 0, ph = this.bobPhase;
    const by = Math.sin(ph * 2) * 0.034 * this.bobAmt * bob, bx = Math.cos(ph) * 0.022 * this.bobAmt * bob;
    const sx = shake ? (Math.random() - 0.5) * shake * 0.1 : 0, sy = shake ? (Math.random() - 0.5) * shake * 0.1 : 0;
    cam.position.set(this.pos.x + Math.cos(this.yaw) * bx, this.pos.y + this.eyeH + by - this.landDip, this.pos.z - Math.sin(this.yaw) * bx);
    cam.rotation.order = 'YXZ'; cam.rotation.set(this.pitch + this.kickPitch + sy, this.yaw + this.kickYaw + sx, this.roll + (shake ? (Math.random() - 0.5) * shake * 0.03 : 0));
  }

  _deadCam(dt) {
    this.camera.rotation.z = lerp(this.camera.rotation.z, 0.9, dt * 3);
    this.camera.position.y = lerp(this.camera.position.y, this.pos.y + 0.25, dt * 4);
    this.camera.rotation.x = lerp(this.camera.rotation.x, -0.3, dt * 2);
  }

  addRecoil(up, side) { this.kickPitch += up * 0.5; this.pitch += up * 0.5; this.kickYaw += side; this.yaw += side * 0.4; }

  damage(amount, sx, sz, type = 'generic') {
    if (this.dead || this.god || amount <= 0) return 0;
    let a = amount;
    if (type !== 'fall' && type !== 'rad' && type !== 'toxic' && this.armor > 0) { const ab = Math.min(this.armor, a * 0.6); this.armor -= ab; a -= ab; }
    this.health -= a; this.hurtT = 0.4;
    const ang = Math.atan2(-(sx - this.pos.x), -(sz - this.pos.z)) - this.yaw; // angle of source relative to view
    this.onDamage && this.onDamage(amount, ang, type, this.health <= 0);
    if (this.health <= 0) { this.health = 0; this.dead = true; this.vel.set(0, 0, 0); this.onDeath && this.onDeath(type); }
    return a;
  }
  heal(n) { const before = this.health; this.health = Math.min(this.maxHealth, this.health + n); return this.health - before; }
  get eyePos() { return this.camera.position; }
}
