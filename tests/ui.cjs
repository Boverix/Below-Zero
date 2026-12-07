const { chromium } = require('playwright');
const OUT = process.env.OUT;
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
  const pg = await ctx.newPage();
  const errs = [];
  pg.on('console', (m) => { const t = m.text(); if ((m.type() === 'error' || m.type() === 'warning') && !/GPU stall|willReadFrequently/.test(t)) errs.push(m.type() + ': ' + t); });
  pg.on('pageerror', (e) => errs.push('PAGEERROR: ' + e.message + '\n' + (e.stack || '')));
  await pg.goto('http://localhost:8123/index.html'); await pg.waitForTimeout(800);
  const click = async (sel) => { await pg.click(sel); await pg.waitForTimeout(200); };
  // settings
  await pg.click('.menu-left >> text=Settings'); await pg.waitForTimeout(300); await pg.screenshot({ path: OUT + '/settings_gfx.png' });
  await pg.click('.tab[data-t="aud"]'); await pg.waitForTimeout(200); await pg.screenshot({ path: OUT + '/settings_aud.png' });
  const tabs = await pg.$$eval('#set-tabs .tab', (t) => t.map((x) => x.textContent));
  console.log('tabs', tabs);
  for (const t of tabs.slice(2)) { await pg.click(`#set-tabs .tab:has-text("${t}")`); await pg.waitForTimeout(200); }
  await pg.screenshot({ path: OUT + '/settings_last.png' });
  // rebind a key
  const rebindBtn = await pg.$('#set-body button, .keybtn, [data-bind]');
  console.log('rebind btn', !!rebindBtn);
  await pg.click('#screen-settings button[data-a="back"]'); await pg.waitForTimeout(200);
  await pg.click('.menu-left >> text=Controls'); await pg.waitForTimeout(300); await pg.screenshot({ path: OUT + '/controls.png' });
  await pg.click('#screen-controls button[data-a="back"]'); await pg.waitForTimeout(200);
  await pg.click('.menu-left >> text=Credits'); await pg.waitForTimeout(300); await pg.screenshot({ path: OUT + '/credits.png' });
  await pg.click('#screen-credits button[data-a="back"]'); await pg.waitForTimeout(200);
  await pg.click('.menu-left >> text=Load Game'); await pg.waitForTimeout(300); await pg.screenshot({ path: OUT + '/load.png' });
  await pg.click('#screen-load button[data-a="back"]'); await pg.waitForTimeout(200);
  // new game via UI
  await pg.click('.menu-left >> text=New Game'); await pg.waitForTimeout(300); await pg.screenshot({ path: OUT + '/new.png' });
  await pg.check('#skip-intro'); await pg.click('text=Begin Mission');
  await pg.waitForFunction(() => window.__LL.game.state === 'ready', null, { timeout: 60000 });
  await pg.screenshot({ path: OUT + '/brief.png' });
  await pg.click('#screen-briefing >> text=Begin'); await pg.waitForTimeout(1200);
  console.log('state', await pg.evaluate(() => window.__LL.game.state));
  // real keyboard: move with W, jump
  await pg.keyboard.down('KeyW'); await pg.waitForTimeout(1200); await pg.keyboard.up('KeyW');
  console.log('pos after W', await pg.evaluate(() => window.__LL.game.player.pos.toArray()));
  // Tab journal
  await pg.keyboard.press('Tab'); await pg.waitForTimeout(400); console.log('journal state', await pg.evaluate(() => window.__LL.game.state)); await pg.screenshot({ path: OUT + '/journal.png' });
  await pg.keyboard.press('Tab'); await pg.waitForTimeout(400); console.log('after tab', await pg.evaluate(() => window.__LL.game.state));
  // pause with P
  await pg.keyboard.press('KeyP'); await pg.waitForTimeout(400); console.log('pause state', await pg.evaluate(() => window.__LL.game.state));
  await pg.click('#screen-pause >> text=Save Game'); await pg.waitForTimeout(300); await pg.screenshot({ path: OUT + '/save.png' });
  await pg.click('#save-list button[data-slot="slot1"]'); await pg.waitForTimeout(300);
  console.log('slot1 saved', await pg.evaluate(() => !!localStorage.getItem('lastlight.save.slot1') || Object.keys(localStorage)));
  await pg.click('#screen-save button[data-a="back"]'); await pg.waitForTimeout(200);
  await pg.click('#screen-pause >> text=Resume'); await pg.waitForTimeout(400);
  console.log('resumed', await pg.evaluate(() => window.__LL.game.state));
  // settings change applies
  await pg.evaluate(() => { const s = window.__LL.settings; s.set('quality', 'high'); s.set('resScale', 0.75); s.set('fov', 90); });
  await pg.waitForTimeout(1200); await pg.screenshot({ path: OUT + '/high.png' });
  console.log('composer', await pg.evaluate(() => !!window.__LL.game.composer));
  await pg.setViewportSize({ width: 800, height: 450 }); await pg.waitForTimeout(500);
  await pg.setViewportSize({ width: 1920, height: 1080 }); await pg.waitForTimeout(800); await pg.screenshot({ path: OUT + '/big.png' });
  await pg.evaluate(() => window.__LL.settings.set('quality', 'low')); await pg.waitForTimeout(800);
  console.log('composer low', await pg.evaluate(() => !!window.__LL.game.composer));
  // reload page -> Continue enabled
  await pg.reload(); await pg.waitForTimeout(1200); await pg.screenshot({ path: OUT + '/menu2.png' });
  console.log('continue disabled', await pg.$eval('#b-cont', (b) => b.disabled));
  console.log('settings persisted', await pg.evaluate(() => JSON.parse(localStorage.getItem('lastlight.settings.v1')).quality));
  // corrupt save recovery
  await pg.evaluate(() => { localStorage.setItem('lastlight.save.slot1', '{garbage'); });
  await pg.click('.menu-left >> text=Load Game'); await pg.waitForTimeout(300); await pg.screenshot({ path: OUT + '/load2.png' });
  console.log(errs.slice(0, 30).join('\n'));
  await b.close();
})();
