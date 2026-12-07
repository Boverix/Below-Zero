// Inventory: ammo reserves, unlocked weapons, magazines, keys, documents, consumables.
export const AMMO_CAP = { '9mm': 180, '556': 240, shell: 48, '127': 300 };
export const AMMO_NAME = { '9mm': '9mm', '556': '5.56mm', shell: '12ga Shells', '127': '12.7mm Belt' };

export class Inventory {
  constructor() { this.reset(); }
  reset() {
    this.ammo = { '9mm': 60, '556': 0, shell: 0, '127': 0 };
    this.weapons = ['pistol']; this.mags = { pistol: 15 }; this.current = 'pistol';
    this.keys = new Set(); this.docs = []; this.medkits = 1; this.filters = 1; this.batteries = 1;
  }
  has(w) { return this.weapons.includes(w); }
  addAmmo(type, n) { const before = this.ammo[type] || 0; this.ammo[type] = Math.min(AMMO_CAP[type], before + n); return this.ammo[type] - before; }
  unlock(w, magSize) { if (this.has(w)) return false; this.weapons.push(w); this.mags[w] = magSize; return true; }
  serialize() {
    return { ammo: { ...this.ammo }, weapons: [...this.weapons], mags: { ...this.mags }, keys: [...this.keys], docs: [...this.docs], filters: this.filters, batteries: this.batteries, current: this.current };
  }
  load(o) {
    this.reset();
    if (!o) return;
    for (const k in this.ammo) if (typeof o.ammo?.[k] === 'number') this.ammo[k] = o.ammo[k];
    if (Array.isArray(o.weapons) && o.weapons.length) this.weapons = [...o.weapons];
    for (const w of this.weapons) this.mags[w] = o.mags && o.mags[w] >= 0 ? o.mags[w] : -1;
    this.keys = new Set(o.keys || []); this.docs = [...(o.docs || [])]; this.filters = o.filters ?? 1; this.batteries = o.batteries ?? 1; this.current = o.current || 'pistol';
  }
}
