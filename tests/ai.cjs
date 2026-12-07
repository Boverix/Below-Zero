const { chromium } = require('playwright');
const OUT = process.env.OUT;
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
  const pg = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errs = [];
  pg.on('console', (m) => { const t = m.text(); if ((m.type() === 'error' || m.type() === 'warning') && !/GPU stall|willReadFrequently/.test(t)) errs.push(m.type() + ': ' + t); });
  pg.on('pageerror', (e) => errs.push('PAGEERROR: ' + e.message + '\n' + (e.stack || '')));
  await pg.goto('http://localhost:8123/index.html'); await pg.waitForTimeout(800);
  const ev = (f, a) => pg.evaluate(f, a);
  await ev(() => { const g = window.__LL.game; g.resetCampaignState(1); g.audio.init(); });
  // ---- L3: soldiers + boss
  await ev(() => window.__LL.game.loadLevel(2)); await ev(() => window.__LL.game.beginLevel()); await pg.waitForTimeout(500);
  await ev(() => { const g = window.__LL.game; window.__LL.input.sim('fire', false); g.inv.unlock('rifle', 30); g.inv.addAmmo('556', 200); g.weapons.equip('rifle', true); g.dmgMul = 1; });
  // teleport to hub, let soldiers see us
  await ev(() => { const g = window.__LL.game; g.player.pos.set(27 * 2.5, 0, 14 * 2.5); g.player.yaw = 0; });
  let hpTrack = [];
  for (let i = 0; i < 12; i++) { await pg.waitForTimeout(500); hpTrack.push(await ev(() => { const g = window.__LL.game; const al = g.enemies.list.filter((e) => !e.dead && e.state !== 'dormant'); const states = {}; al.forEach((e) => states[e.state] = (states[e.state] || 0) + 1); return [Math.round(g.player.health), JSON.stringify(states)]; })); }
  console.log('hp/states over time', JSON.stringify(hpTrack));
  await pg.screenshot({ path: OUT + '/ai_hub.png' });
  // CPU cost of update
  const cpu = await ev(() => { const g = window.__LL.game; g.player.god = true; const t0 = performance.now(); for (let i = 0; i < 120; i++) g.updatePlaying(0.016); return (performance.now() - t0) / 120; });
  console.log('update ms/frame (L3 hub, god)', cpu.toFixed(2));
  // boss
  await ev(() => { const g = window.__LL.game; g.player.god = true; const w = g.enemies.list.find((e) => e.type === 'warden'); window.__w = w; g.player.pos.set(w.pos.x - 10, 0, w.pos.z); g.player.yaw = -Math.PI / 2; g.run([{ wake: 'boss' }]); });
  await pg.waitForTimeout(4000); await pg.screenshot({ path: OUT + '/boss.png' });
  console.log('warden', await ev(() => ({ state: window.__w.state, hp: window.__w.hp, boss: !!window.__LL.game.boss })));
  await ev(() => { const g = window.__LL.game; g.enemies.damage(window.__w, 99999, { head: true, x: window.__w.pos.x, y: 2, z: window.__w.pos.z, dx: 1, dy: 0, dz: 0 }, g.aiCtx); });
  await ev(() => { const g = window.__LL.game; for (let i = 0; i < 200; i++) g.updatePlaying(0.02); });
  console.log('after boss kill', await ev(() => { const g = window.__LL.game; return { flags: Object.keys(g.flags), exitLocked: g.level.exits[0].locked, obj: g.objIndex }; }));
  // ---- L5 boss + purge timer
  await ev(() => window.__LL.game.loadLevel(4)); await ev(() => window.__LL.game.beginLevel()); await pg.waitForTimeout(400);
  await ev(() => { const g = window.__LL.game; g.player.god = true; const z = g.enemies.list.find((e) => e.type === 'lazarus'); window.__z = z; g.player.pos.set(z.pos.x - 9, 0, z.pos.z); g.player.yaw = -Math.PI / 2; g.run([{ wake: 'boss' }]); });
  await pg.waitForTimeout(5000); await pg.screenshot({ path: OUT + '/lazarus.png' });
  console.log('lazarus', await ev(() => ({ state: window.__z.state, hp: Math.round(window.__z.hp), n: window.__LL.game.enemies.list.length, phase: window.__z.phase })));
  await ev(() => { const g = window.__LL.game; g.enemies.damage(window.__z, 999999, { head: true, x: window.__z.pos.x, y: 3, z: window.__z.pos.z, dx: 1, dy: 0, dz: 0 }, g.aiCtx); });
  await ev(() => { const g = window.__LL.game; for (let i = 0; i < 200; i++) g.updatePlaying(0.02); }); await pg.waitForTimeout(300); await pg.screenshot({ path: OUT + '/purge.png' });
  console.log('purge', await ev(() => { const g = window.__LL.game; return { timer: g.timer && Math.round(g.timer.t), flags: Object.keys(g.flags), gateOpen: g.level.doors.map((d) => d.door.open) }; }));
  await ev(() => { const g = window.__LL.game; g.timer.t = 0.1; g.player.god = false; for (let i = 0; i < 30; i++) g.updatePlaying(0.02); });
  await pg.waitForTimeout(2500);
  console.log('after timer', await ev(() => ({ s: window.__LL.game.state, msg: window.__LL.game.deathMsg })));
  await pg.screenshot({ path: OUT + '/purge_dead.png' });
  console.log(errs.slice(0, 20).join('\n'));
  await b.close();
})();
