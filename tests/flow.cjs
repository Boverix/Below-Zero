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
  // helper installed in page
  await ev(() => {
    const L = window.__LL; window.T = {
      face(x, z) { const p = L.game.player; p.yaw = Math.atan2(-(x - p.pos.x), -(z - p.pos.z)); p.pitch = 0; },
      at(x, z, tx, tz) { L.game.player.pos.set(x, 0, z); this.face(tx ?? x, tz ?? z); },
      cell(cx, cz) { return [(cx + 0.5) * 2.5, (cz + 0.5) * 2.5]; },
      async use() { L.input.sim('use', true); await new Promise((r) => setTimeout(r, 120)); L.input.sim('use', false); await new Promise((r) => setTimeout(r, 120)); },
      wait: (ms) => new Promise((r) => setTimeout(r, ms)),
    };
  });
  await ev(() => window.__LL.game.newGame(1, true)); await pg.waitForFunction(() => window.__LL.game.state === 'ready', null, { timeout: 60000 });
  await ev(() => window.__LL.game.beginLevel()); await pg.waitForTimeout(500);
  const st = () => ev(() => { const g = window.__LL.game; return { s: g.state, flags: Object.keys(g.flags).filter((k) => !k.startsWith('_')), obj: g.objIndex, docs: g.inv.docs.length, keys: [...g.inv.keys], prompt: document.querySelector('#hud .prompt, #prompt')?.textContent, hp: g.player.health }; });
  // god mode to focus on flow
  await ev(() => { window.__LL.game.player.god = true; });
  // 1) radio console
  const q = await ev(() => { const L = window.__LL.game.level; return L.interacts.map((i) => [i.id, i.x, i.z]); });
  console.log('interacts', JSON.stringify(q));
  for (const [id, x, z] of q) {
    await ev(([x, z]) => { const g = window.__LL.game; const p = g.player; window.T.at(x, z + 0, x, z); }, [x, z]);
    // step back 1.5 toward center and face
    await ev(([x, z]) => { const p = window.__LL.game.player; p.pos.set(x - 1.2, 0, z); window.T.face(x, z); }, [x, z]).catch(() => {});
    await pg.waitForTimeout(250);
    const u = await ev(() => { const g = window.__LL.game; return g._usable ? g._usable.kind + ':' + (g._usable.it?.id || '') : null; });
    await ev(() => window.T.use());
    console.log(id, 'usable', u, JSON.stringify(await st()));
  }
  // flags gate / door
  console.log('after interacts', JSON.stringify(await st()));
  // exit
  await ev(() => { const g = window.__LL.game, e = g.level.exits[0]; window.T.at(e.x - 1.5, e.z, e.x, e.z); });
  await pg.waitForTimeout(300);
  console.log('exit prompt usable', await ev(() => { const g = window.__LL.game; return g._usable && g._usable.kind; }));
  await ev(() => window.T.use()); await pg.waitForTimeout(300);
  console.log('state after exit', await ev(() => window.__LL.game.state));
  await pg.screenshot({ path: OUT + '/complete.png' });
  await ev(() => window.__LL.game.nextLevel()); await pg.waitForFunction(() => window.__LL.game.state === 'ready', null, { timeout: 60000 });
  console.log('next level', await ev(() => window.__LL.game.levelDef.name));
  await ev(() => window.__LL.game.beginLevel()); await pg.waitForTimeout(500);
  // L2: body search -> key -> blue door
  await ev(() => { window.__LL.game.player.god = true; const L = window.__LL.game.level; const it = L.interacts.find((i) => i.id.includes(':N@')); window.T.at(it.x - 1.5, it.z, it.x, it.z); });
  await pg.waitForTimeout(300); await ev(() => window.T.use()); await pg.waitForTimeout(300);
  console.log('L2 after body', JSON.stringify(await st()));
  await ev(() => { const L = window.__LL.game.level; const d = L.doors.find((d) => d.door.key === 'blue'); window.T.at(d.x - 2, d.z, d.x, d.z); });
  await pg.waitForTimeout(300); await ev(() => window.T.use()); await pg.waitForTimeout(1500);
  console.log('blue door open', await ev(() => { const L = window.__LL.game.level; const d = L.doors.find((d) => d.door.key === 'blue'); return d.door.open; }));
  // override
  await ev(() => { const L = window.__LL.game.level; const it = L.interacts.find((i) => i.id.includes(':M@')); window.T.at(it.x, it.z - 1.4, it.x, it.z); });
  await pg.waitForTimeout(300); await ev(() => window.T.use()); await pg.waitForTimeout(300);
  console.log('L2 after override', JSON.stringify(await st()), await ev(() => window.__LL.game.level.exits[0].locked));
  // save/continue roundtrip
  console.log('save', await ev(() => window.__LL.game.saveTo('slot2')));
  await ev(() => window.__LL.game.toMenu()); await pg.waitForTimeout(500);
  await ev(() => window.__LL.game.loadSave(window.__LL.game.lastSave)); await pg.waitForFunction(() => window.__LL.game.state === 'ready', null, { timeout: 60000 });
  console.log('loaded', JSON.stringify(await st()), await ev(() => window.__LL.game.levelDef.name));
  console.log(errs.slice(0, 30).join('\n'));
  await b.close();
})();
