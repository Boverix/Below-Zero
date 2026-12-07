const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
  const pg = await b.newPage({ viewport: { width: 960, height: 540 } });
  pg.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  await pg.goto('http://localhost:8123/index.html'); await pg.waitForTimeout(800);
  const ev = (f, a) => pg.evaluate(f, a);
  await ev(() => { const g = window.__LL.game; g.resetCampaignState(1); g.audio.init(); });
  for (let i = 0; i < 6; i++) {
    await ev((i) => window.__LL.game.loadLevel(0), i); await ev(() => window.__LL.game.beginLevel()); await pg.waitForTimeout(700);
    console.log(i, JSON.stringify(await ev(() => { const g = window.__LL.game, r = g.renderer.info; return { geo: r.memory.geometries, tex: r.memory.textures, progs: r.programs.length, scene: g.scene.children.length, heap: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1e6) : 0 }; })));
  }
  await b.close();
})();
