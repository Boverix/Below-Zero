// Headless smoke test: node tests/smoke.cjs  (needs playwright + a static server on :8123)
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
  const pg = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errs = [];
  pg.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.type() + ': ' + m.text()); });
  pg.on('pageerror', (e) => errs.push('PAGEERROR: ' + e.message + '\n' + (e.stack || '')));
  await pg.goto('http://localhost:8123/index.html');
  await pg.waitForTimeout(1500);
  await pg.screenshot({ path: process.env.OUT + '/menu.png' });
  await pg.evaluate(() => window.__LL.game.newGame(1, true));
  await pg.waitForFunction(() => window.__LL.game.state === 'ready', null, { timeout: 120000 }).catch(() => {});
  console.log('state', await pg.evaluate(() => window.__LL.game.state));
  await pg.screenshot({ path: process.env.OUT + '/briefing.png' });
  await pg.evaluate(() => window.__LL.game.beginLevel());
  await pg.waitForTimeout(2500);
  await pg.screenshot({ path: process.env.OUT + '/play1.png' });
  console.log(JSON.stringify(await pg.evaluate(() => { const g = window.__LL.game; return { state: g.state, pos: g.player.pos.toArray(), fps: g.perf.fps, enemies: g.enemies.list.length, calls: g.renderer.info.render.calls }; })));
  console.log(errs.slice(0, 30).join('\n'));
  await b.close();
})();
