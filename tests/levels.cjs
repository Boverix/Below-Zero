const { chromium } = require('playwright');
const OUT = process.env.OUT;
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
  const pg = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errs = [];
  pg.on('console', (m) => { const t = m.text(); if ((m.type() === 'error' || m.type() === 'warning') && !/GPU stall|willReadFrequently/.test(t)) errs.push(m.type() + ': ' + t); });
  pg.on('pageerror', (e) => errs.push('PAGEERROR: ' + e.message + '\n' + (e.stack || '')));
  await pg.goto('http://localhost:8123/index.html'); await pg.waitForTimeout(800);
  await pg.evaluate(() => { const g = window.__LL.game; g.resetCampaignState(1); g.audio.init(); });
  for (let i = 0; i < 5; i++) {
    const t0 = Date.now();
    await pg.evaluate((i) => window.__LL.game.loadLevel(i), i);
    const info = await pg.evaluate(() => {
      const g = window.__LL.game, L = g.level;
      const out = { state: g.state, enemies: g.enemies.list.length, pickups: L.pickups.length, doors: L.doors.length, interacts: L.interacts.length, triggers: L.triggers.length, exits: L.exits.length, cps: L.checkpoints.length, lights: L.lights.length };
      // reachability from start to everything important using nav (ignoring locked doors)
      const nav = L.nav, s = L.start, miss = [];
      const chk = (n, x, z) => { const p = nav.find(s.x, s.z, x, z, []); if (!p) miss.push(n + '@' + Math.round(x / 2.5) + ',' + Math.round(z / 2.5)); };
      for (const p of L.pickups) chk('pickup:' + p.type, p.x, p.z);
      for (const e of L.exits) chk('exit', e.x, e.z);
      for (const sp of L.spawns) chk('spawn:' + sp.type, sp.x, sp.z);
      out.unreachable = miss.slice(0, 12);
      return out;
    });
    console.log('L' + (i + 1), ((Date.now() - t0) / 1000).toFixed(1) + 's', JSON.stringify(info));
    await pg.evaluate(() => { const g = window.__LL.game; g.beginLevel(); });
    await pg.waitForTimeout(1800);
    await pg.screenshot({ path: OUT + '/L' + (i + 1) + '_a.png' });
    // second view: teleport to mid-level (first checkpoint or near exit)
    await pg.evaluate(() => { const g = window.__LL.game, L = g.level, e = L.exits[0]; if (e) { g.player.pos.set(e.x - 3, 0, e.z); g.player.yaw = -Math.PI / 2; } });
    await pg.waitForTimeout(1500);
    await pg.screenshot({ path: OUT + '/L' + (i + 1) + '_b.png' });
  }
  console.log(errs.slice(0, 30).join('\n'));
  await b.close();
})();
