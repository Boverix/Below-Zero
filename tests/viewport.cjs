const { chromium } = require('playwright');
const OUT = process.env.OUT;
const sizes = [[1920, 1080, false], [1366, 768, false], [1024, 600, false], [2560, 1080, false], [844, 390, true], [667, 375, true], [360, 640, true], [800, 1200, false]];
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
  const errs = [];
  for (const [w, h, touch] of sizes) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, hasTouch: touch, isMobile: touch, deviceScaleFactor: touch ? 2 : 1 });
    const pg = await ctx.newPage(); pg.on('pageerror', (e) => errs.push(`${w}x${h} ${e.message}`)); pg.on('console', (m) => { if (m.type() === 'error') errs.push(`${w}x${h} ${m.text()}`); });
    await pg.goto('http://localhost:8123/index.html'); await pg.waitForTimeout(900);
    const fit = async (label) => pg.evaluate((label) => {
      const app = document.getElementById('app').getBoundingClientRect(), bad = [];
      document.querySelectorAll('#screens .screen:not(.hidden) .panel, #screens .screen:not(.hidden) .menu-left, #screens .screen:not(.hidden) .btns, #hud > :not(.hidden):not(#crosshair):not(#dmg-arrows):not(#toasts), #touch:not(.hidden) .tb').forEach((el) => {
        const r = el.getBoundingClientRect(); if (r.width === 0) return;
        if (r.left < app.left - 1 || r.top < app.top - 1 || r.right > app.right + 1 || r.bottom > app.bottom + 1) bad.push((el.id || el.className).toString().slice(0, 24) + ` [${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.right)},${Math.round(r.bottom)}]`);
      });
      return { label, app: [Math.round(app.width), Math.round(app.height)], canvas: [document.getElementById('gl').width, document.getElementById('gl').height], overflow: bad };
    }, label);
    console.log(`${w}x${h}`, JSON.stringify(await fit('menu')));
    await pg.screenshot({ path: `${OUT}/vp_${w}x${h}_menu.png` });
    await pg.evaluate(() => window.__LL.ui.push('settings')); await pg.waitForTimeout(300);
    console.log('   settings', JSON.stringify(await fit('settings'))); await pg.screenshot({ path: `${OUT}/vp_${w}x${h}_set.png` });
    await pg.evaluate(() => { window.__LL.ui.hideAll(); window.__LL.game.resetCampaignState(1); return window.__LL.game.loadLevel(0); });
    await pg.evaluate(() => window.__LL.game.beginLevel()); await pg.waitForTimeout(1200);
    console.log('   play', JSON.stringify(await fit('play'))); await pg.screenshot({ path: `${OUT}/vp_${w}x${h}_play.png` });
    if (w === 1920 || w === 2560) {
      for (const m of ['16:9', '4:3', '21:9']) { await pg.evaluate((m) => window.__LL.settings.set('displayMode', m), m); await pg.waitForTimeout(500); console.log('   mode', m, JSON.stringify(await fit(m))); if (m === '4:3') await pg.screenshot({ path: `${OUT}/vp_${w}_43.png` }); }
      await pg.setViewportSize({ width: 900, height: 500 }); await pg.waitForTimeout(600); console.log('   live resize', JSON.stringify(await fit('resized')));
    }
    await ctx.close();
  }
  console.log('errors', errs);
  await b.close();
})();
