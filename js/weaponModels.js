// Procedural low-poly weapon models (barrel points to -Z). Named children: mag, bolt, pump, muzzle, eject.
import * as THREE from 'three';

const M = {};
function mats() {
  if (M.metal) return M;
  M.metal = new THREE.MeshStandardMaterial({ color: 0x4a5055, metalness: 0.7, roughness: 0.4 });
  M.dark = new THREE.MeshStandardMaterial({ color: 0x2a2c2e, metalness: 0.4, roughness: 0.6 });
  M.poly = new THREE.MeshStandardMaterial({ color: 0x303234, metalness: 0.1, roughness: 0.75 });
  M.wood = new THREE.MeshStandardMaterial({ color: 0x4b3020, metalness: 0.0, roughness: 0.75 });
  M.olive = new THREE.MeshStandardMaterial({ color: 0x3a4030, metalness: 0.3, roughness: 0.7 });
  M.brass = new THREE.MeshStandardMaterial({ color: 0x9a7a30, metalness: 0.9, roughness: 0.35 });
  M.red = new THREE.MeshBasicMaterial({ color: 0xff3010 });
  return M;
}
const box = (g, m, sx, sy, sz, x, y, z, rx = 0, parent = null) => { const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), m); mesh.position.set(x, y, z); mesh.rotation.x = rx; (parent || g).add(mesh); return mesh; };
const cyl = (g, m, r, len, x, y, z, parent = null, seg = 8) => { const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, seg), m); mesh.rotation.x = Math.PI / 2; mesh.position.set(x, y, z); (parent || g).add(mesh); return mesh; };
const named = (name, x, y, z, parent) => { const o = new THREE.Group(); o.name = name; o.position.set(x, y, z); parent.add(o); return o; };

export function buildWeaponModel(id) {
  const m = mats(), g = new THREE.Group();
  if (id === 'pistol') {
    const bolt = named('bolt', 0, 0.03, -0.02, g); box(g, m.metal, 0.032, 0.036, 0.2, 0, 0, 0, 0, bolt); box(g, m.dark, 0.006, 0.008, 0.012, 0, 0.022, 0.08, 0, bolt); box(g, m.dark, 0.006, 0.01, 0.01, 0, 0.022, -0.09, 0, bolt);
    box(g, m.poly, 0.03, 0.025, 0.17, 0, 0.0, 0.0); box(g, m.poly, 0.034, 0.09, 0.045, 0, -0.058, 0.07, -0.18);
    const mag = named('mag', 0, -0.075, 0.075, g); box(g, m.metal, 0.024, 0.075, 0.034, 0, -0.01, 0, -0.18, mag);
    box(g, m.dark, 0.006, 0.022, 0.05, 0, -0.025, 0.0); named('muzzle', 0, 0.03, -0.12, g); named('eject', 0.02, 0.04, 0.0, g);
  } else if (id === 'smg') {
    box(g, m.poly, 0.05, 0.06, 0.3, 0, 0, 0); const bolt = named('bolt', 0.03, 0.02, -0.04, g); box(g, m.metal, 0.012, 0.012, 0.045, 0, 0, 0, 0, bolt);
    cyl(g, m.metal, 0.012, 0.16, 0, 0.012, -0.22); cyl(g, m.dark, 0.02, 0.08, 0, 0.012, -0.28);
    box(g, m.poly, 0.036, 0.1, 0.045, 0, -0.075, 0.1, -0.2);
    const mag = named('mag', 0, -0.07, -0.02, g); box(g, m.metal, 0.028, 0.14, 0.04, 0, -0.07, 0, 0.12, mag);
    box(g, m.poly, 0.03, 0.05, 0.1, 0, -0.045, -0.12); box(g, m.dark, 0.012, 0.02, 0.02, 0, 0.04, 0.0); box(g, m.dark, 0.008, 0.018, 0.008, 0, 0.04, -0.28);
    box(g, m.metal, 0.03, 0.03, 0.12, 0, 0.0, 0.2); named('muzzle', 0, 0.012, -0.33, g); named('eject', 0.03, 0.02, -0.02, g);
  } else if (id === 'rifle') {
    box(g, m.dark, 0.05, 0.07, 0.28, 0, 0, 0); box(g, m.poly, 0.048, 0.055, 0.26, 0, 0.0, -0.26); cyl(g, m.metal, 0.011, 0.36, 0, 0.012, -0.5); cyl(g, m.dark, 0.018, 0.07, 0, 0.012, -0.69);
    box(g, m.wood, 0.045, 0.085, 0.24, 0, -0.012, 0.26, -0.08); box(g, m.poly, 0.036, 0.1, 0.045, 0, -0.08, 0.1, -0.2);
    const mag = named('mag', 0, -0.05, -0.05, g); box(g, m.metal, 0.032, 0.15, 0.052, 0, -0.07, 0.02, 0.22, mag);
    const bolt = named('bolt', 0.03, 0.025, -0.02, g); box(g, m.metal, 0.012, 0.012, 0.05, 0, 0, 0, 0, bolt); box(g, m.dark, 0.012, 0.03, 0.14, 0, 0.05, -0.02); box(g, m.dark, 0.008, 0.026, 0.008, 0, 0.055, -0.15); box(g, m.dark, 0.008, 0.026, 0.008, 0, 0.055, 0.1);
    box(g, m.dark, 0.02, 0.02, 0.08, 0, -0.045, -0.36); named('muzzle', 0, 0.012, -0.74, g); named('eject', 0.03, 0.025, -0.03, g);
  } else if (id === 'shotgun') {
    box(g, m.metal, 0.052, 0.07, 0.24, 0, 0, 0.0); cyl(g, m.metal, 0.017, 0.62, 0, 0.018, -0.4, null, 10); cyl(g, m.dark, 0.014, 0.5, 0, -0.022, -0.35);
    const pump = named('pump', 0, -0.025, -0.34, g); box(g, m.wood, 0.05, 0.05, 0.2, 0, 0, 0, 0, pump); box(g, m.dark, 0.054, 0.012, 0.02, 0, -0.01, -0.06, 0, pump); box(g, m.dark, 0.054, 0.012, 0.02, 0, -0.01, 0.06, 0, pump);
    box(g, m.wood, 0.05, 0.1, 0.3, 0, -0.03, 0.27, -0.12); box(g, m.poly, 0.032, 0.05, 0.04, 0, -0.06, 0.07, -0.1); box(g, m.dark, 0.012, 0.014, 0.012, 0, 0.05, -0.68);
    const mag = named('mag', 0, -0.04, 0.0, g); named('bolt', 0, 0, 0, g); named('muzzle', 0, 0.018, -0.72, g); named('eject', 0.03, 0.03, 0.0, g);
  } else { // heavy
    box(g, m.dark, 0.09, 0.11, 0.42, 0, 0, 0); box(g, m.metal, 0.07, 0.08, 0.3, 0, 0.0, -0.3); cyl(g, m.metal, 0.022, 0.5, 0, 0.012, -0.6, null, 10); cyl(g, m.dark, 0.034, 0.3, 0, 0.012, -0.5, null, 10);
    for (let i = 0; i < 4; i++) cyl(g, m.metal, 0.038, 0.012, 0, 0.012, -0.4 - i * 0.065, null, 10);
    cyl(g, m.dark, 0.028, 0.08, 0, 0.012, -0.88); box(g, m.wood, 0.06, 0.12, 0.28, 0, -0.03, 0.34, -0.1); box(g, m.poly, 0.04, 0.1, 0.05, 0, -0.1, 0.12, -0.2); box(g, m.poly, 0.04, 0.08, 0.05, 0, -0.08, -0.2);
    const mag = named('mag', -0.09, -0.05, 0.0, g); box(g, m.olive, 0.07, 0.11, 0.18, 0, 0, 0, 0, mag); box(g, m.brass, 0.02, 0.012, 0.15, 0.04, 0.06, 0, 0, mag);
    const bolt = named('bolt', 0.05, 0.04, 0.05, g); box(g, m.metal, 0.014, 0.014, 0.08, 0, 0, 0, 0, bolt); box(g, m.dark, 0.02, 0.05, 0.2, 0, 0.08, -0.05); box(g, m.dark, 0.012, 0.04, 0.012, 0, 0.11, -0.1);
    named('muzzle', 0, 0.012, -0.94, g); named('eject', 0.05, 0.03, 0.0, g);
  }
  g.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
  return g;
}
