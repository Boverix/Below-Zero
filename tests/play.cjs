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
  await ev(() => window.__LL.game.newGame(1, false));
  await pg.waitForTimeout(3000);
  await pg.screenshot({ path: OUT + '/intro.png' });
  await ev(() => window.__LL.game.endIntro()); await pg.waitForTimeout(300);
  await ev(() => window.__LL.game.beginLevel()); await pg.waitForTimeout(500);
  // movement
  const p0 = await ev(() => window.__LL.game.player.pos.toArray());
  await ev(() => window.__LL.input.sim('forward', true)); await pg.waitForTimeout(1500); await ev(() => window.__LL.input.sim('forward', false));
  const p1 = await ev(() => window.__LL.game.player.pos.toArray());
  console.log('moved', p0, p1);
  // spawn crawler in front and shoot
  await ev(() => { const g = window.__LL.game; const p = g.player; const e = g.enemies.spawn('crawler', p.pos.x - Math.sin(p.yaw) * -6 * -1, p.pos.z - Math.cos(p.yaw) * 6, { diff: g.diff }); e.state = 'chase'; e.alert = 1; window.__e = e; });
  await pg.waitForTimeout(600); await pg.screenshot({ path: OUT + '/enemy.png' });
  await ev(() => window.__LL.input.sim('fire', true));
  for (let i = 0; i < 6; i++) { await ev(() => { const g = window.__LL.game, p = g.player, e = window.__e; p.yaw = Math.atan2(-(e.pos.x - p.pos.x), -(e.pos.z - p.pos.z)); const dx = e.pos.x - p.pos.x, dz = e.pos.z - p.pos.z; p.pitch = Math.atan2(1.0 - 1.64, Math.hypot(dx, dz)); }); await pg.waitForTimeout(250); }
  await ev(() => window.__LL.input.sim('fire', false));
  console.log('enemy', JSON.stringify(await ev(() => { const e = window.__e; return { hp: e.hp, dead: e.dead, state: e.state, kills: window.__LL.game.stats.kills, mag: window.__LL.game.inv.mags.pistol }; })));
  await pg.screenshot({ path: OUT + '/fight.png' });
  // reload / weapon give / switch
  await ev(() => { const g = window.__LL.game; g.inv.unlock('rifle', 30); g.inv.addAmmo('556', 90); g.inv.unlock('shotgun', 8); g.inv.addAmmo('shell', 24); g.weapons.switchToWeapon('rifle'); });
  await pg.waitForTimeout(800);
  await ev(() => window.__LL.input.sim('flashlight', true)); await pg.waitForTimeout(100); await ev(() => window.__LL.input.sim('flashlight', false)); await pg.waitForTimeout(300);
  await pg.screenshot({ path: OUT + '/rifle.png' });
  // pause / resume / journal
  await ev(() => window.__LL.game.pause()); await pg.waitForTimeout(200); await pg.screenshot({ path: OUT + '/pause.png' });
  await ev(() => window.__LL.game.resume()); await pg.waitForTimeout(200);
  // save, die, respawn
  console.log('save', await ev(() => window.__LL.game.saveTo('slot1')));
  await ev(() => window.__LL.game.player.damage(500, 0, 0, 'bullet')); await pg.waitForTimeout(2600); await pg.screenshot({ path: OUT + '/dead.png' });
  console.log('state', await ev(() => window.__LL.game.state));
  await ev(() => window.__LL.game.respawn()); await pg.waitForTimeout(6000);
  console.log('after respawn', await ev(() => ({ s: window.__LL.game.state, hp: window.__LL.game.player.health, deaths: window.__LL.game.stats.deaths })));
  // memory/leak check: reload level several times
  const g0 = await ev(() => { const r = window.__LL.game.renderer.info; return { geo: r.memory.geometries, tex: r.memory.textures }; });
  for (let i = 0; i < 3; i++) { await ev(() => window.__LL.game.respawn()); await pg.waitForTimeout(4500); }
  const g1 = await ev(() => { const r = window.__LL.game.renderer.info; return { geo: r.memory.geometries, tex: r.memory.textures, state: window.__LL.game.state }; });
  console.log('mem', g0, g1);
  console.log(errs.slice(0, 30).join('\n'));
  await b.close();
})();
