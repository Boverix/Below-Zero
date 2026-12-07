// Persistent saves with validation, checksum and backup recovery.
const PREFIX = 'lastlight.save.v1.';
export const SLOTS = ['auto', 'slot1', 'slot2', 'slot3'];

function checksum(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(16);
}

const isNum = (v, a = -1e9, b = 1e9) => typeof v === 'number' && isFinite(v) && v >= a && v <= b;

/** Returns a sanitized save or null if unusable. */
export function validateSave(s, maxLevel = 99) {
  if (!s || typeof s !== 'object' || s.v !== 1) return null;
  if (!Number.isInteger(s.level) || s.level < 0 || s.level > maxLevel) return null;
  const p = s.player || {};
  const out = {
    v: 1, ts: isNum(s.ts) ? s.ts : Date.now(), level: s.level, difficulty: [0, 1, 2].includes(s.difficulty) ? s.difficulty : 1,
    checkpoint: { x: 0, y: 0, z: 0, yaw: 0, id: 'start' },
    player: { health: 100, armor: 0, filter: 100, battery: 100, medkits: 0 },
    inventory: { ammo: {}, weapons: ['pistol'], mags: {}, keys: [], docs: [], filters: 0, batteries: 0, current: 'pistol' },
    flags: {}, done: [], stats: { kills: 0, time: 0, deaths: 0, secrets: 0 }, objective: 0,
  };
  const c = s.checkpoint;
  if (c && isNum(c.x) && isNum(c.y) && isNum(c.z)) out.checkpoint = { x: c.x, y: c.y, z: c.z, yaw: isNum(c.yaw) ? c.yaw : 0, id: String(c.id || 'cp') };
  else if (c !== undefined && c !== null) return null;
  out.player.health = isNum(p.health, 1, 300) ? p.health : 100;
  out.player.armor = isNum(p.armor, 0, 200) ? p.armor : 0;
  out.player.filter = isNum(p.filter, 0, 100) ? p.filter : 100;
  out.player.battery = isNum(p.battery, 0, 100) ? p.battery : 100;
  out.player.medkits = Number.isInteger(p.medkits) ? Math.max(0, Math.min(9, p.medkits)) : 0;
  const inv = s.inventory || {};
  const W = ['pistol', 'smg', 'shotgun', 'rifle', 'heavy'];
  const ws = Array.isArray(inv.weapons) ? inv.weapons.filter((w) => W.includes(w)) : [];
  out.inventory.weapons = ws.includes('pistol') ? ws : ['pistol', ...ws];
  for (const k of ['9mm', '556', 'shell', '127']) {
    out.inventory.ammo[k] = inv.ammo && isNum(inv.ammo[k], 0, 9999) ? Math.floor(inv.ammo[k]) : 0;
  }
  for (const w of W) out.inventory.mags[w] = inv.mags && isNum(inv.mags[w], 0, 999) ? Math.floor(inv.mags[w]) : -1;
  out.inventory.keys = Array.isArray(inv.keys) ? inv.keys.filter((k) => typeof k === 'string').slice(0, 20) : [];
  out.inventory.docs = Array.isArray(inv.docs) ? inv.docs.filter((k) => typeof k === 'string').slice(0, 200) : [];
  out.inventory.filters = Number.isInteger(inv.filters) ? Math.max(0, Math.min(9, inv.filters)) : 0;
  out.inventory.batteries = Number.isInteger(inv.batteries) ? Math.max(0, Math.min(9, inv.batteries)) : 0;
  out.inventory.current = W.includes(inv.current) && out.inventory.weapons.includes(inv.current) ? inv.current : 'pistol';
  if (s.flags && typeof s.flags === 'object') for (const k of Object.keys(s.flags).slice(0, 100)) if (typeof s.flags[k] === 'boolean') out.flags[k] = s.flags[k];
  out.done = Array.isArray(s.done) ? s.done.filter((d) => typeof d === 'string').slice(0, 2000) : [];
  const st = s.stats || {};
  for (const k of ['kills', 'time', 'deaths', 'secrets']) out.stats[k] = isNum(st[k], 0, 1e7) ? st[k] : 0;
  out.objective = Number.isInteger(s.objective) ? Math.max(0, s.objective) : 0;
  return out;
}

export const saveSystem = {
  lastError: null,
  write(slot, data) {
    try {
      const body = JSON.stringify(data);
      const key = PREFIX + slot;
      const prev = localStorage.getItem(key);
      if (prev) localStorage.setItem(key + '.bak', prev);
      localStorage.setItem(key, JSON.stringify({ c: checksum(body), d: body }));
      return true;
    } catch (e) { this.lastError = e; return false; }
  },
  _read(raw, maxLevel) {
    const w = JSON.parse(raw);
    if (!w || typeof w.d !== 'string' || checksum(w.d) !== w.c) throw new Error('checksum');
    const s = validateSave(JSON.parse(w.d), maxLevel);
    if (!s) throw new Error('invalid');
    return s;
  },
  /** Returns {save, recovered, corrupted} */
  read(slot, maxLevel = 99) {
    const key = PREFIX + slot;
    let raw = null;
    try { raw = localStorage.getItem(key); } catch (e) { return { save: null }; }
    if (!raw) return { save: null };
    try { return { save: this._read(raw, maxLevel) }; } catch (e) {
      try {
        const bak = localStorage.getItem(key + '.bak');
        if (bak) { const s = this._read(bak, maxLevel); return { save: s, recovered: true }; }
      } catch (_) {}
      try { localStorage.removeItem(key); localStorage.removeItem(key + '.bak'); } catch (_) {}
      return { save: null, corrupted: true };
    }
  },
  list(maxLevel) { return SLOTS.map((slot) => ({ slot, ...this.read(slot, maxLevel) })); },
  latest(maxLevel) {
    let best = null;
    for (const r of this.list(maxLevel)) if (r.save && (!best || r.save.ts > best.save.ts)) best = r;
    return best;
  },
  remove(slot) { try { localStorage.removeItem(PREFIX + slot); localStorage.removeItem(PREFIX + slot + '.bak'); } catch (_) {} },
  wipeAll() { SLOTS.forEach((s) => this.remove(s)); },
};
