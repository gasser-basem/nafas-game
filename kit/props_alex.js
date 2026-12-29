// Alexandria street props, built procedurally for three.js (no external files, no textures).
// Each builder returns a THREE.Group with origin at ground level, facing +Z.
import * as THREE from 'three';

const _mc = new Map();
const mat = (c, r = 0.8, m = 0) => {
  const k = c + '|' + r + '|' + m;
  let mm = _mc.get(k);
  if (!mm) { mm = new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m }); _mc.set(k, mm); }
  return mm;
};

export function buildKiosk(color = 0x2f6b4f) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(2.0, 2.2, 1.3), mat(color, 0.7));
  body.position.y = 1.1; g.add(body);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.1, 1.6), mat(0xb8b0a0, 0.85));
  roof.position.y = 2.26; g.add(roof);
  const win = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.9), mat(0x9fb6bd, 0.25, 0.5));
  win.position.set(0, 1.55, 0.66); g.add(win);
  const awn = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.06, 0.7), mat(0xc8a24a, 0.8));
  awn.position.set(0, 2.12, 0.95); awn.rotation.x = -0.18; g.add(awn);
  return g;
}

export function buildCafeSet(chairs = 3) {
  const g = new THREE.Group();
  const top = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.05, 18), mat(0xd8d2c4, 0.7));
  top.position.y = 0.72; g.add(top);
  const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.06, 0.72, 10), mat(0x4a4a4a, 0.6, 0.4));
  leg.position.y = 0.36; g.add(leg);
  for (let i = 0; i < chairs; i++) {
    const a = (i / chairs) * Math.PI * 2, c = new THREE.Group();
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.04, 0.36), mat(0x8a5a2b, 0.75));
    seat.position.y = 0.44; c.add(seat);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.34, 0.04), mat(0x8a5a2b, 0.75));
    back.position.set(0, 0.6, -0.17); c.add(back);
    for (const [dx, dz] of [[-.15, -.15], [.15, -.15], [-.15, .15], [.15, .15]]) {
      const l = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.44, 0.03), mat(0x5b3a1c, 0.8));
      l.position.set(dx, 0.22, dz); c.add(l);
    }
    c.position.set(Math.cos(a) * 0.72, 0, Math.sin(a) * 0.72);
    c.rotation.y = -a + Math.PI / 2; g.add(c);
  }
  return g;
}

export function buildGasCylinder(color = 0xd6a13a) {
  const g = new THREE.Group();
  const b = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.82, 16), mat(color, 0.55, 0.35));
  b.position.y = 0.41; g.add(b);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.16, 10), mat(0x8d8d8d, 0.5, 0.6));
  neck.position.y = 0.9; g.add(neck);
  return g;
}

export function buildAwning(width = 4, color = 0xa8352c) {
  const a = new THREE.Mesh(new THREE.BoxGeometry(width, 0.06, 1.5), mat(color, 0.8));
  a.rotation.x = -0.22;
  return a;
}
