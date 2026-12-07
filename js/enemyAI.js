// Enemy behaviour: senses, patrol, investigate, chase, melee/leap, cover-and-peek shooting, brute patterns, bosses.
import { rr, clamp, angleDiff, lerp, TAU } from './utils.js';

const yawTo = (dx, dz) => Math.atan2(-dx, -dz);
function turn(e, target, rate, dt) { const d = angleDiff(e.yaw, target); const s = clamp(d, -rate * dt, rate * dt); e.yaw += s; return Math.abs(d); }

// ---------- senses ----------
function senses(e, dt, ctx) {
  const p = ctx.player, def = e.def, dx = p.pos.x - e.pos.x, dz = p.pos.z - e.pos.z, d = Math.hypot(dx, dz);
  e.dP = d; let seen = false;
  const range = def.sight * p.vis;
  if (d < range && !p.dead) {
    const fx = -Math.sin(e.yaw), fz = -Math.cos(e.yaw), dot = (fx * dx + fz * dz) / (d + 1e-6);
    const inFov = dot > Math.cos(def.fov / 2) || d < 3 || e.alert > 0.5 || e.state === 'chase' || e.state === 'engage';
    if (inFov) seen = ctx.world.los(e.pos.x, def.headY * 0.9, e.pos.z, p.pos.x, p.pos.y + p.chestY, p.pos.z);
  }
  if (seen) {
    e.last.x = p.pos.x; e.last.z = p.pos.z; e.last.t = ctx.time; e.last.seen = true;
    e.alert = Math.min(1.2, e.alert + dt * clamp(1.8 - d / range, 0.5, 2.5) / 0.45);
  } else { e.last.seen = false; e.alert = Math.max(0, e.alert - dt * 0.35); }
  return seen;
}

// ---------- movement ----------
function doorAhead(e, dx, dz, ctx, m) {
  const lvl = ctx.level, cs = ctx.nav.cs, l = Math.hypot(dx, dz) || 1;
  const ax = e.pos.x + dx / l * (e.def.r + 0.9), az = e.pos.z + dz / l * (e.def.r + 0.9);
  const dd = lvl.doorMap.get(Math.floor(az / cs) * lvl.w + Math.floor(ax / cs));
  if (!dd) return 1;
  const d = dd.door;
  if (d.locked || d.style === 'secret') return 1;
  if (d.target === 0) { d.target = 1; ctx.audio.door({ x: dd.x, y: 1.5, z: dd.z }); }
  d.hold = 3.5;
  return d.open < 0.72 ? 0 : 1;
}

function steer(e, dt, gx, gz, speed, ctx, m, turnRate = 7) {
  const nav = ctx.nav, def = e.def, cs = nav.cs;
  let tx = gx, tz = gz;
  const dg = Math.hypot(gx - e.pos.x, gz - e.pos.z);
  if (dg > 0.35) {
    const direct = dg < cs * 3 && nav.lineClear(e.pos.x, e.pos.z, gx, gz, def.r * 0.85);
    if (!direct) {
      e.repath -= dt; const gc = nav.cellIndex(gx, gz);
      if (!e.path || e.repath <= 0 || e.pathGoal !== gc) {
        if (ctx.pathBudget > 0 || !e.path) {
          ctx.pathBudget--; const p = nav.find(e.pos.x, e.pos.z, gx, gz, []); e.path = p; e.pathI = 1; e.pathGoal = gc; e.repath = 0.7 + Math.random() * 0.6; e.pathFail = !p;
        }
      }
      if (e.path && e.path.length > 1) {
        while (e.pathI < e.path.length) { const c = e.path[e.pathI]; if (Math.hypot(nav.centerX(c) - e.pos.x, nav.centerZ(c) - e.pos.z) < 0.55 + def.r * 0.3) e.pathI++; else break; }
        if (e.pathI < e.path.length) {
          let c = e.path[e.pathI]; tx = nav.centerX(c); tz = nav.centerZ(c);
          if (e.pathI + 1 < e.path.length) { const c2 = e.path[e.pathI + 1], x2 = nav.centerX(c2), z2 = nav.centerZ(c2); if (nav.lineClear(e.pos.x, e.pos.z, x2, z2, def.r * 0.95)) { e.pathI++; tx = x2; tz = z2; } }
        }
      } else if (e.pathFail) { tx = gx; tz = gz; }
    }
  }
  let dx = tx - e.pos.x, dz = tz - e.pos.z; const d = Math.hypot(dx, dz);
  if (d < 0.02) { e.speedNow = lerp(e.speedNow, 0, 0.3); return d; }
  dx /= d; dz /= d;
  const mul = doorAhead(e, dx, dz, ctx, m);
  const ang = turn(e, yawTo(dx, dz), turnRate, dt);
  let sp = speed * mul * (ang > 1.2 ? 0.25 : 1) * e.spd;
  // separation
  let sx = 0, sz = 0;
  for (const o of m.list) { if (o === e || o.dead || o.state === 'dormant') continue; const ox = e.pos.x - o.pos.x, oz = e.pos.z - o.pos.z, r = def.r + o.def.r + 0.25, d2 = ox * ox + oz * oz; if (d2 < r * r && d2 > 1e-4) { const dd = Math.sqrt(d2); sx += ox / dd * (r - dd); sz += oz / dd * (r - dd); } }
  const vx = dx * sp + sx * 2.5, vz = dz * sp + sz * 2.5;
  e.speedNow = lerp(e.speedNow, sp, Math.min(1, dt * 10));
  const blocked = ctx.world.moveCircle(e.pos, def.r, def.h, vx * dt, vz * dt);
  // stuck detection
  e.stuckT += dt;
  if (e.stuckT > 0.6) { const moved = Math.hypot(e.pos.x - e.stuckX, e.pos.z - e.stuckZ); if (moved < sp * 0.6 * 0.25 && sp > 0.5) { e.path = null; e.repath = 0; e.stuckN = (e.stuckN || 0) + 1; if (e.stuckN > 2) { ctx.world.moveCircle(e.pos, def.r, def.h, rr(-0.6, 0.6), rr(-0.6, 0.6)); e.stuckN = 0; } } else e.stuckN = 0; e.stuckT = 0; e.stuckX = e.pos.x; e.stuckZ = e.pos.z; }
  return d;
}

function pickPatrol(e, ctx) {
  const nav = ctx.nav, cs = nav.cs;
  for (let k = 0; k < 8; k++) {
    const a = Math.random() * TAU, r = (2 + Math.random() * 5) * cs, x = e.home.x + Math.cos(a) * r, z = e.home.z + Math.sin(a) * r;
    if (nav.walkable(Math.floor(x / cs), Math.floor(z / cs))) { e.goal.x = x; e.goal.z = z; e.path = null; return true; }
  }
  e.goal.x = e.home.x; e.goal.z = e.home.z; return false;
}

// shared passive states. returns true if handled (not engaged)
function passive(e, dt, ctx, m, seen) {
  const def = e.def, walk = def.walk;
  switch (e.state) {
    case 'idle': e.t += dt; e.root && 0; m.animate(e, dt, 0, 'idle'); e.yaw += Math.sin(e.anim * 0.4) * dt * 0.3;
      if (e.t > 2 + (e.uid % 4) && e.patrol) { e.state = 'patrol'; e.t = 0; pickPatrol(e, ctx); } break;
    case 'patrol': { const d = steer(e, dt, e.goal.x, e.goal.z, walk, ctx, m, 3); m.animate(e, dt, e.speedNow, 'walk'); e.t += dt; if (d < 0.8 || e.t > 14) { e.state = 'idle'; e.t = -Math.random() * 2; } break; }
    case 'investigate': { const d = steer(e, dt, e.goal.x, e.goal.z, walk * 1.7, ctx, m, 5); m.animate(e, dt, e.speedNow, 'walk'); e.t += dt; if (d < 1.0) { e.t += dt; m.animate(e, dt, 0, 'idle'); e.yaw += dt * 1.2; if (e.t > 3.5) { e.state = 'search'; e.t = 0; e.goal.x = e.goal.x; } } else if (e.t > 12) { e.state = 'idle'; e.t = 0; } break; }
    case 'search': { e.t += dt; e.hearT -= dt; if (!e.searchPt || e.t < 0.05) { e.searchPt = null; } if (e.t > 7) { e.state = 'idle'; e.t = 0; e.home.x = e.pos.x; e.home.z = e.pos.z; break; } const d = steer(e, dt, e.goal.x, e.goal.z, walk * 1.4, ctx, m, 5); m.animate(e, dt, e.speedNow, 'walk'); if (d < 1.0) { e.yaw += dt * 1.6; if (Math.random() < dt * 0.6) { e.goal.x = e.last.x + rr(-6, 6); e.goal.z = e.last.z + rr(-6, 6); e.path = null; } } break; }
    default: return false;
  }
  return true;
}

function notice(e, ctx, m) {
  e.state = 'alerted'; e.t = 0; e.path = null;
  if (!e.screamed || Math.random() < 0.3) { ctx.audio.growl(e.def.ai === 'ranged' ? 'soldier' : e.type === 'crawler' ? 'screech' : 'brute', e.pos); e.screamed = true; }
  m.alertNear(e, ctx, e.def.ai === 'ranged' ? 30 : 16);
  ctx.onAlert && ctx.onAlert(e);
}

// ---------- entry ----------
export function think(e, dt, ctx, m) {
  const seen = senses(e, dt, ctx);
  if (e.state === 'alerted') { // brief reaction before engaging
    e.t += dt; turn(e, yawTo(ctx.player.pos.x - e.pos.x, ctx.player.pos.z - e.pos.z), 10, dt); m.animate(e, dt, 0, e.type === 'crawler' ? 'scream' : 'aim');
    if (e.t > (e.type === 'crawler' ? 0.7 : 0.4)) { e.state = e.def.ai === 'ranged' ? 'engage' : 'chase'; e.t = 0; e.engT = 0; }
    return;
  }
  if (passive(e, dt, ctx, m, seen)) { if (e.alert >= 1 && seen) notice(e, ctx, m); return; }
  if (e.def.ai === 'melee') meleeAI(e, dt, ctx, m, seen);
  else if (e.def.ai === 'ranged') rangedAI(e, dt, ctx, m, seen);
  else bruteAI(e, dt, ctx, m, seen);
}

// ---------- crawler ----------
function meleeAI(e, dt, ctx, m, seen) {
  const def = e.def, p = ctx.player, dx = p.pos.x - e.pos.x, dz = p.pos.z - e.pos.z, d = Math.hypot(dx, dz);
  e.atkCD -= dt; e.leapCD -= dt;
  if (e.state === 'chase') {
    if (seen) { e.goal.x = p.pos.x; e.goal.z = p.pos.z; } else { e.goal.x = e.last.x; e.goal.z = e.last.z; }
    // leap
    if (seen && e.leapCD <= 0 && d > def.leap.minD && d < def.leap.maxD && ctx.world.los(e.pos.x, 0.8, e.pos.z, p.pos.x, p.pos.y + 0.9, p.pos.z)) {
      e.state = 'leap'; e.t = 0; e.leapDir = { x: dx / d, z: dz / d }; e.leapHit = false; e.leapCD = def.leap.cd + Math.random() * 2; ctx.audio.growl('crawler', e.pos); return;
    }
    if (seen && d < def.melee.range && e.atkCD <= 0 && Math.abs(p.pos.y - e.pos.y) < 1.4) { e.state = 'attack'; e.t = 0; e.hitDone = false; return; }
    if (d > def.melee.range * 0.8 || !seen) steer(e, dt, e.goal.x, e.goal.z, def.run, ctx, m, 12); else turn(e, yawTo(dx, dz), 12, dt);
    m.animate(e, dt, e.speedNow, 'run');
    if (!seen && ctx.time - e.last.t > 3 && Math.hypot(e.pos.x - e.last.x, e.pos.z - e.last.z) < 1.5) { e.state = 'search'; e.t = 0; e.goal.x = e.last.x; e.goal.z = e.last.z; }
    if (Math.random() < dt * 0.15) ctx.audio.growl('crawler', e.pos);
  } else if (e.state === 'attack') {
    e.t += dt; turn(e, yawTo(dx, dz), 8, dt); e.attackK = clamp(e.t / def.melee.wind, 0, 1); m.animate(e, dt, 0, 'attack');
    if (!e.hitDone && e.t >= def.melee.wind) { e.hitDone = true; if (d < def.melee.range + 0.5 && !p.dead) { ctx.damagePlayer(def.melee.dmg * e.dmgMul, e.pos.x, e.pos.z, 'claw'); } ctx.audio.whoosh(e.pos, 0.5); }
    if (e.t > def.melee.wind + 0.25) { e.state = 'chase'; e.atkCD = def.melee.cd; }
  } else if (e.state === 'leap') {
    e.t += dt; const k = e.t / def.leap.dur; const sp = def.leap.maxD / def.leap.dur * 0.95;
    ctx.world.moveCircle(e.pos, def.r, def.h, e.leapDir.x * sp * dt, e.leapDir.z * sp * dt); e.yaw = yawTo(e.leapDir.x, e.leapDir.z);
    e.root.position.y = Math.sin(clamp(k, 0, 1) * Math.PI) * 1.1; m.animate(e, dt, 0, 'leap');
    if (!e.leapHit && d < 1.25 && Math.abs(p.pos.y - e.pos.y) < 1.4 && !p.dead) { e.leapHit = true; ctx.damagePlayer(def.leap.dmg * e.dmgMul, e.pos.x, e.pos.z, 'claw'); }
    if (e.t >= def.leap.dur) { e.state = 'chase'; e.root.position.y = 0; e.atkCD = 0.4; }
  }
  if (e.state === 'chase' || e.state === 'attack') ctx.combat = true;
}

// ---------- soldier ----------
function fireShot(e, ctx, m) {
  const def = e.def, p = ctx.player, sh = def.shoot, fx = -Math.sin(e.yaw), fz = -Math.cos(e.yaw);
  const ox = e.pos.x + fx * 0.65 - fz * 0.18, oy = 1.38 - e.crouch * 0.4, oz = e.pos.z + fz * 0.65 + fx * 0.18;
  const tx = p.pos.x, ty = p.pos.y + p.chestY - 0.1, tz = p.pos.z;
  let dx = tx - ox, dy = ty - oy, dz = tz - oz; const d = Math.hypot(dx, dy, dz); dx /= d; dy /= d; dz /= d;
  const spr = sh.spread * (1 + d * 0.035) * (p.moving ? 1.45 : 1) * (p.crouching ? 0.8 : 1) * (ctx.diff.acc || 1);
  dx += (Math.random() - 0.5) * 2 * spr; dy += (Math.random() - 0.5) * 2 * spr; dz += (Math.random() - 0.5) * 2 * spr;
  const l = Math.hypot(dx, dy, dz); dx /= l; dy /= l; dz /= l;
  const hit = ctx.world.raycast(ox, oy, oz, dx, dy, dz, sh.range);
  const tw = hit.kind ? hit.t : sh.range, hk = hit.kind, hx = hit.x, hy = hit.y, hz = hit.z, hnx = hit.nx, hny = hit.ny, hnz = hit.nz;
  // closest approach to player's body
  const cx = p.pos.x - ox, cy = p.pos.y + 0.9 - oy, cz = p.pos.z - oz, t = cx * dx + cy * dy + cz * dz;
  let hitP = false;
  if (t > 0 && t < tw) { const px = ox + dx * t - p.pos.x, py = oy + dy * t - (p.pos.y + 0.9), pz = oz + dz * t - p.pos.z; if (px * px + pz * pz < 0.42 * 0.42 && Math.abs(py) < (p.crouching ? 0.6 : 0.95)) hitP = true; }
  const endT = hitP ? t : tw;
  ctx.fx.tracer(ox, oy, oz, ox + dx * endT, oy + dy * endT, oz + dz * endT, 1, 0.7, 0.35);
  ctx.fx.add.spawn(ox, oy, oz, 0, 0, 0, 0.5, 0.1, 0.06, 1, 0.8, 0.4, 1, 0, 0);
  ctx.fx.flashLight(ox, oy, oz, 0xffaa55, 14, 0.07, 9);
  ctx.audio.gun('enemy', { x: ox, y: oy, z: oz });
  if (hitP) ctx.damagePlayer(sh.dmg * e.dmgMul, e.pos.x, e.pos.z, 'bullet');
  else if (hk) { ctx.fx.impact(hx, hy, hz, hnx, hny, hnz, true); if (Math.random() < 0.3) ctx.audio.ricochet({ x: hx, y: hy, z: hz }); if (hk !== 4 || true) ctx.fx.decal('hole', hx, hy, hz, hnx, hny, hnz, 0.14); }
  e.mag--; e.shotKick = 1;
}

function pickCover(e, ctx, m) {
  if (ctx.coverBudget <= 0) return false; ctx.coverBudget--;
  const nav = ctx.nav, world = ctx.world, p = ctx.player, cs = nav.cs, ecx = Math.floor(e.pos.x / cs), ecz = Math.floor(e.pos.z / cs);
  const ey = p.pos.y + p.eyeH; let best = -1, bs = 1e9; m.reserved.forEach((v, k) => { if (v === e.uid) m.reserved.delete(k); });
  for (let dz = -7; dz <= 7; dz++) for (let dx = -7; dx <= 7; dx++) {
    const cx = ecx + dx, cz = ecz + dz; if (!nav.walkable(cx, cz)) continue;
    const i = cz * nav.w + cx; if (m.reserved.has(i)) continue;
    const x = nav.centerX(i), z = nav.centerZ(i), dpx = x - p.pos.x, dpz = z - p.pos.z, dp = Math.hypot(dpx, dpz);
    if (dp < 4.5 || dp > e.def.shoot.range - 4) continue;
    if (world.los(x, 1.25, z, p.pos.x, ey, p.pos.z)) continue; // must be hidden
    let near = 0; if (world.isSolid(cx + 1, cz)) near++; if (world.isSolid(cx - 1, cz)) near++; if (world.isSolid(cx, cz + 1)) near++; if (world.isSolid(cx, cz - 1)) near++;
    const s = Math.hypot(dx, dz) * 1.0 + Math.abs(dp - 14) * 0.35 - near * 0.8 + Math.random() * 2.5;
    if (s < bs) { bs = s; best = i; }
  }
  if (best < 0) return false;
  e.cover = best; m.reserved.set(best, e.uid); return true;
}

function findPeek(e, ctx) {
  const nav = ctx.nav, world = ctx.world, p = ctx.player, c = e.cover; if (c == null) return false;
  const ccx = c % nav.w, ccz = (c / nav.w) | 0, ey = p.pos.y + p.eyeH; let best = null, bd = 1e9;
  for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
    if (!nav.walkable(ccx + dx, ccz + dz)) continue; const i = (ccz + dz) * nav.w + ccx + dx, x = nav.centerX(i), z = nav.centerZ(i);
    if (!world.los(x, 1.5, z, p.pos.x, ey, p.pos.z)) continue; const d = Math.hypot(x - e.pos.x, z - e.pos.z); if (d < bd) { bd = d; best = { x, z }; }
  }
  if (best) { e.goal.x = best.x; e.goal.z = best.z; e.path = null; return true; } return false;
}

function rangedAI(e, dt, ctx, m, seen) {
  const def = e.def, sh = def.shoot, p = ctx.player, dx = p.pos.x - e.pos.x, dz = p.pos.z - e.pos.z, d = Math.hypot(dx, dz);
  e.shotKick = Math.max(0, (e.shotKick || 0) - dt * 8); e.shotT -= dt;
  ctx.combat = true;
  e.crouch = lerp(e.crouch, (e.state === 'inCover' || e.state === 'reload' && e.cover != null) ? 1 : 0, Math.min(1, dt * 8));
  const faceP = () => turn(e, yawTo(dx, dz), 9, dt);
  const shootBurst = () => { // returns true while still shooting
    if (e.mag <= 0) return false;
    if (e.shotT <= 0 && e.burst > 0 && seen) { fireShot(e, ctx, m); e.burst--; e.shotT = 1 / sh.rate; }
    return e.burst > 0;
  };
  switch (e.state) {
    case 'engage': {
      e.engT = (e.engT || 0) + dt;
      if (e.hp < e.maxHp * 0.3 && !e.retreated) { e.retreated = true; if (pickCover(e, ctx, m)) { e.state = 'toCover'; e.t = 0; break; } }
      if (seen && d < sh.range) {
        const ang = faceP(); m.animate(e, dt, 0, 'shoot');
        if (e.burst <= 0 && e.shotT <= 0 && ang < 0.3) { if (e.mag <= 0) { e.state = 'reload'; e.t = 0; break; } e.burst = 3 + Math.floor(Math.random() * 3); e.shotT = 0.25 + Math.random() * 0.2; }
        shootBurst();
        // keep distance: back off if too close, advance if far
        if (d < 5) steer(e, dt, e.pos.x - dx, e.pos.z - dz, def.walk, ctx, m, 4); else if (d > 22 && e.burst <= 0) steer(e, dt, p.pos.x, p.pos.z, def.walk * 1.2, ctx, m, 5);
        if (e.engT > 2.2 + (e.uid % 3) * 0.6 && e.burst <= 0) { if (pickCover(e, ctx, m)) { e.state = 'toCover'; e.t = 0; e.engT = 0; } else e.engT = 0; }
      } else { // advance to last known position
        steer(e, dt, e.last.x, e.last.z, def.run, ctx, m, 7); m.animate(e, dt, e.speedNow, 'walk');
        if (!seen && ctx.time - e.last.t > 5 && Math.hypot(e.pos.x - e.last.x, e.pos.z - e.last.z) < 2) { e.state = 'search'; e.t = 0; e.goal.x = e.last.x; e.goal.z = e.last.z; }
      }
      break;
    }
    case 'toCover': {
      if (e.cover == null) { e.state = 'engage'; break; }
      const cx = ctx.nav.centerX(e.cover), cz = ctx.nav.centerZ(e.cover), dd = steer(e, dt, cx, cz, def.run, ctx, m, 8); m.animate(e, dt, e.speedNow, 'walk'); e.t += dt;
      if (dd < 0.6 || e.t > 7) { e.state = 'inCover'; e.t = 0; e.coverWait = 1.1 + Math.random() * 1.8; e.burst = 0; }
      break;
    }
    case 'inCover': {
      e.t += dt; m.animate(e, dt, 0, 'aim'); if (seen) faceP();
      if (e.mag < 8 && e.t > 0.3) { e.state = 'reload'; e.t = 0; break; }
      if (e.t > e.coverWait) { if (findPeek(e, ctx)) { e.state = 'peek'; e.t = 0; } else { e.state = 'engage'; e.engT = 0; e.cover = null; } }
      break;
    }
    case 'peek': {
      e.t += dt; const dd = steer(e, dt, e.goal.x, e.goal.z, def.run, ctx, m, 8);
      if (seen && (dd < 0.7 || e.t > 1.5)) { faceP(); m.animate(e, dt, 0, 'shoot'); if (e.burst <= 0 && !e.peekFired) { e.burst = 4 + Math.floor(Math.random() * 3); e.peekFired = true; e.shotT = 0.2; } shootBurst(); if (e.burst <= 0 && e.peekFired && e.shotT < -0.25) { e.peekFired = false; if (e.cover != null) { e.state = 'toCover'; e.t = 0; } else e.state = 'engage'; } }
      else { m.animate(e, dt, e.speedNow, 'walk'); if (e.t > 4) { e.peekFired = false; e.state = 'engage'; e.engT = 0; } }
      break;
    }
    case 'reload': {
      e.t += dt; m.animate(e, dt, 0, 'reload'); if (seen) faceP();
      if (e.t > sh.reload) { e.mag = sh.mag; e.state = e.cover != null && Math.random() < 0.7 ? 'inCover' : 'engage'; e.t = 0; e.coverWait = 0.4; }
      break;
    }
    case 'chase': e.state = 'engage'; break;
  }
}

// ---------- brute / bosses ----------
function startAttack(e, kind, dur) { e.state = 'attack'; e.attack = { kind, t: 0, dur, done: false, shots: 0 }; e.attackK = 0; }

function bruteAI(e, dt, ctx, m, seen) {
  const def = e.def, p = ctx.player, dx = p.pos.x - e.pos.x, dz = p.pos.z - e.pos.z, d = Math.hypot(dx, dz), sc = def.scale || 1;
  for (const k in e.cd) e.cd[k] -= dt;
  const hpf = e.hp / e.maxHp, rage = def.boss && hpf < 0.33 ? 1.3 : 1;
  ctx.combat = true;
  if (def.boss) { const ph = hpf < 0.33 ? 3 : hpf < 0.66 ? 2 : 1; e.phase = ph; if (!e.announced) { e.announced = true; ctx.onBoss && ctx.onBoss(e); } }
  if (e.state === 'chase') {
    if (seen) { e.goal.x = p.pos.x; e.goal.z = p.pos.z; } else { e.goal.x = e.last.x; e.goal.z = e.last.z; }
    // choose attack
    if (def.summon && ((hpf < 0.66 && e.sumDone < 1) || (hpf < 0.33 && e.sumDone < 2))) { e.sumDone++; startAttack(e, 'roar', 1.5); ctx.audio.growl('boss', e.pos); return; }
    if (seen) {
      if (def.slam && d < def.slam.radius * 0.8 && e.cd.slam <= 0) { startAttack(e, 'slam', def.slam.wind + 0.3); e.cd.slam = def.slam.cd / rage; return; }
      if (def.melee && d < def.melee.range && e.cd.melee <= 0) { startAttack(e, 'swing', def.melee.wind + 0.35); e.cd.melee = def.melee.cd / rage; return; }
      if (def.charge && d > 7 && d < 18 && e.cd.charge <= 0 && ctx.world.los(e.pos.x, 1.2, e.pos.z, p.pos.x, p.pos.y + 1, p.pos.z)) { startAttack(e, 'chargeWind', 0.9); e.cd.charge = def.charge.cd / rage; return; }
      if (def.spitter && d > 6 && e.cd.spit <= 0) { startAttack(e, 'spit', 1.0); e.cd.spit = def.spit.cd / rage; return; }
    }
    steer(e, dt, e.goal.x, e.goal.z, def.run * rage * (hpf < 0.5 && def.boss ? 1.1 : 1), ctx, m, 3.2);
    m.animate(e, dt, e.speedNow, 'walk');
    if (Math.random() < dt * 0.1) ctx.audio.growl(def.boss ? 'boss' : 'brute', e.pos);
    if (!seen && ctx.time - e.last.t > 5 && Math.hypot(e.pos.x - e.last.x, e.pos.z - e.last.z) < 2.5) { e.state = 'search'; e.t = 0; e.goal.x = e.last.x; e.goal.z = e.last.z; }
  } else if (e.state === 'attack') {
    const a = e.attack; a.t += dt; e.attackK = clamp(a.t / a.dur, 0, 1);
    if (a.kind !== 'charge') turn(e, yawTo(dx, dz), a.kind === 'swing' ? 4 : 2.2, dt);
    if (a.kind === 'swing') {
      m.animate(e, dt, 0, 'swing');
      if (!a.done && a.t >= def.melee.wind) { a.done = true; ctx.audio.whoosh(e.pos, 1); const fx = -Math.sin(e.yaw), fz = -Math.cos(e.yaw); if (d < def.melee.range + 0.8 && (fx * dx + fz * dz) / (d + 1e-6) > 0.2 && !p.dead) { ctx.damagePlayer(def.melee.dmg * e.dmgMul, e.pos.x, e.pos.z, 'smash'); ctx.knock && ctx.knock(dx / d, dz / d, 7); } }
      if (a.t >= a.dur) { e.state = 'chase'; }
    } else if (a.kind === 'slam') {
      m.animate(e, dt, 0, 'slam'); const hitT = a.dur * 0.62;
      if (!a.done && a.t >= hitT) { a.done = true; const fx = -Math.sin(e.yaw), fz = -Math.cos(e.yaw), ix = e.pos.x + fx * 2.2 * sc, iz = e.pos.z + fz * 2.2 * sc; ctx.fx.ring(ix, 0.1, iz, def.slam.radius, 0.55); ctx.fx.puff(ix, 0.2, iz, 1.5, 0.45, 0.42, 0.38, 0.5, 5); ctx.fx.sparks(ix, 0.2, iz, 0, 1, 0, 10); ctx.audio.bossStomp({ x: ix, y: 0.5, z: iz }); ctx.shake(0.8); ctx.noise(ix, iz, 40);
        const pd = Math.hypot(p.pos.x - ix, p.pos.z - iz); if (pd < def.slam.radius && p.pos.y < 0.7 && !p.dead) { ctx.damagePlayer(def.slam.dmg * e.dmgMul * (1 - pd / def.slam.radius * 0.5), ix, iz, 'smash'); ctx.knock && ctx.knock((p.pos.x - ix) / (pd + 0.1), (p.pos.z - iz) / (pd + 0.1), 9); } }
      if (a.t >= a.dur) e.state = 'chase';
    } else if (a.kind === 'chargeWind') {
      m.animate(e, dt, 0, 'roar'); if (a.t === dt) ctx.audio.growl('brute', e.pos);
      e.chargeDir.x = dx / (d + 1e-6); e.chargeDir.z = dz / (d + 1e-6);
      if (a.t >= a.dur) { e.state = 'charge'; e.t = 0; e.attack = null; e.chargeHit = false; ctx.audio.whoosh(e.pos, 1); }
    } else if (a.kind === 'roar') {
      m.animate(e, dt, 0, 'roar'); if (!a.done && a.t > 0.6) { a.done = true; ctx.shake(0.5); ctx.fx.ring(e.pos.x, 0.1, e.pos.z, 8, 0.6, 0xff4030); ctx.summon && ctx.summon(e); }
      if (a.t >= a.dur) e.state = 'chase';
    } else if (a.kind === 'spit') {
      m.animate(e, dt, 0, 'spit');
      if (!a.done && a.t > 0.5) { a.done = true; const n = e.phase === 1 ? 1 : e.phase === 2 ? 3 : 5; const fx = -Math.sin(e.yaw), fz = -Math.cos(e.yaw); for (let i = 0; i < n; i++) { const off = (i - (n - 1) / 2) * 1.6; ctx.projectiles.fire(e.pos.x + fx * 1.2, 3.3 * sc / 1.55, e.pos.z + fz * 1.2, p.pos.x - fz * off, p.pos.y + 0.8, p.pos.z + fx * off, 15, def.spit.dmg * e.dmgMul); } }
      if (a.t >= a.dur) e.state = 'chase';
    }
  } else if (e.state === 'charge') {
    e.t += dt; m.animate(e, dt, 8, 'charge'); e.root.rotation.z = 0;
    const sp = def.charge.speed * rage; const blocked = ctx.world.moveCircle(e.pos, def.r, def.h, e.chargeDir.x * sp * dt, e.chargeDir.z * sp * dt);
    e.yaw = yawTo(e.chargeDir.x, e.chargeDir.z);
    if (Math.random() < dt * 20) ctx.fx.puff(e.pos.x, 0.1, e.pos.z, 0.8, 0.4, 0.38, 0.35, 0.3, 1);
    if (!e.chargeHit && d < def.r + 0.7 && Math.abs(p.pos.y - e.pos.y) < 2 && !p.dead) { e.chargeHit = true; ctx.damagePlayer(def.charge.dmg * e.dmgMul, e.pos.x, e.pos.z, 'smash'); ctx.knock && ctx.knock(e.chargeDir.x, e.chargeDir.z, 12); }
    if (blocked) { e.state = 'stunned'; e.t = 0; ctx.shake(0.7); ctx.audio.bossStomp(e.pos); ctx.fx.puff(e.pos.x, 1.2, e.pos.z, 1.5, 0.45, 0.42, 0.4, 0.5, 6); ctx.fx.sparks(e.pos.x + e.chargeDir.x, 1.2, e.pos.z + e.chargeDir.z, 0, 0, 0, 12); }
    else if (e.t > 1.3) { e.state = 'chase'; e.atkCD = 0; }
  } else if (e.state === 'stunned') {
    e.t += dt; m.animate(e, dt, 0, 'stagger'); e.stagger = Math.max(e.stagger, 0.0); if (e.t > 1.6) e.state = 'chase';
  } else if (e.state === 'search') {
    e.t += dt; steer(e, dt, e.goal.x, e.goal.z, def.walk * 1.4, ctx, m, 3); m.animate(e, dt, e.speedNow, 'walk'); if (e.t > 6) { e.state = 'idle'; e.t = 0; }
    if (seen) { e.state = 'chase'; }
  }
}
