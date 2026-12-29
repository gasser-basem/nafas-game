// Street vehicles for المشروع, same materials and construction as the minibus.
// sedan(opts)  - a 1990s Egyptian saloon, 4.50 x 1.75 x 1.45 m
// tuktuk(opts) - an auto rickshaw, 2.60 x 1.20 x 1.70 m
// Origin on the ground between the wheels, forward +Z.

import * as THREE from 'three';
import { makeMaterials, SPEC as BUS_SPEC } from './minibus.js';

const box = (w, h, d, mat, x, y, z, name) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  if (name) m.name = name;
  return m;
};

function wheel(M, r, width) {
  const g = new THREE.Group();
  const tyre = new THREE.Mesh(new THREE.CylinderGeometry(r, r, width, 16), M.rubber);
  tyre.rotation.z = Math.PI / 2; tyre.name = 'tyre';
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.6, r * 0.6, width * 1.04, 12), M.rim);
  rim.rotation.z = Math.PI / 2; rim.name = 'rim';
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.18, r * 0.18, width * 1.1, 8), M.dark);
  hub.rotation.z = Math.PI / 2;
  g.add(tyre, rim, hub);
  return g;
}

function extrude(prof, width, mat, name) {
  const shape = new THREE.Shape(prof.map(([z, y]) => new THREE.Vector2(z, y)));
  const geo = new THREE.ExtrudeGeometry(shape, { depth: width - 0.08, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 1, curveSegments: 2 });
  geo.translate(0, 0, -(width - 0.08) / 2);
  geo.rotateY(-Math.PI / 2);
  const m = new THREE.Mesh(geo, mat);
  if (name) m.name = name;
  return m;
}

export function sedan(opts = {}) {
  const M = makeMaterials(opts.color ?? 0xd8d5cc);
  const root = new THREE.Group(); root.name = opts.name ?? 'sedan';
  const W = 1.75, HW = W / 2;
  const body = new THREE.Group(); body.name = 'body';

  // lower body
  body.add(extrude([
    [-2.24, 0.36], [-2.26, 0.62], [-2.16, 0.78], [-1.86, 0.82], [1.86, 0.86],
    [2.10, 0.80], [2.24, 0.62], [2.24, 0.38], [1.70, 0.32], [-1.70, 0.32],
  ], W, M.paint, 'shell'));

  // greenhouse
  const cab = [[-1.52, 0.84], [-1.06, 1.44], [0.10, 1.46], [0.72, 0.84]];
  body.add(extrude(cab, W - 0.14, M.paint, 'cabin'));

  // glazing
  const ws = box(W - 0.26, 0.66, 0.03, M.glass, 0, 1.14, 0.46); ws.rotation.x = -0.72; body.add(ws);
  const rw = box(W - 0.26, 0.60, 0.03, M.glass, 0, 1.15, -1.30); rw.rotation.x = 0.50; body.add(rw);
  for (const s of [-1, 1]) {
    body.add(box(0.03, 0.42, 0.92, M.glass, s * (HW - 0.075), 1.10, -0.36, 'glass_side'));
    body.add(box(0.025, 0.03, 0.94, M.dark, s * (HW - 0.065), 0.90, -0.36));
  }

  // trim, bumpers, lights
  body.add(box(W + 0.02, 0.22, 0.14, M.dark, 0, 0.42, 2.26, 'bumper_front'));
  body.add(box(W + 0.02, 0.22, 0.14, M.dark, 0, 0.42, -2.28, 'bumper_rear'));
  for (const s of [-1, 1]) {
    body.add(box(0.05, 0.12, 3.0, M.dark, s * (HW - 0.02), 0.36, -0.1, 'sill'));
    body.add(box(0.03, 0.42, 0.78, M.dark, s * (HW - 0.03), 0.40, 1.38, 'wheel_well'));
    body.add(box(0.03, 0.42, 0.78, M.dark, s * (HW - 0.03), 0.40, -1.38, 'wheel_well'));
    body.add(box(0.08, 0.05, 0.16, M.dark, s * (HW + 0.06), 1.00, 0.72, 'mirror'));
  }
  const lf = new THREE.Group(); lf.name = 'lights_front';
  for (const s of [-1, 1]) {
    lf.add(box(0.36, 0.16, 0.05, M.head, s * 0.58, 0.72, 2.27, 'headlight'));
    lf.add(box(0.12, 0.12, 0.05, M.amber, s * 0.82, 0.70, 2.26, 'indicator'));
  }
  lf.add(box(0.9, 0.10, 0.04, M.dark, 0, 0.86, 2.27, 'grille'));
  body.add(lf);
  const lr = new THREE.Group(); lr.name = 'lights_rear';
  for (const s of [-1, 1]) {
    lr.add(box(0.30, 0.16, 0.05, M.tail, s * 0.62, 0.74, -2.29, 'taillight'));
  }
  body.add(lr);
  body.add(box(0.42, 0.11, 0.03, M.chrome, 0, 0.48, 2.33, 'plate_front'));
  body.add(box(0.42, 0.11, 0.03, M.chrome, 0, 0.48, -2.32, 'plate_rear'));

  // interior
  const interior = new THREE.Group(); interior.name = 'interior';
  interior.add(box(W - 0.20, 0.04, 3.4, M.dark, 0, 0.42, -0.2, 'floor'));
  interior.add(box(W - 0.24, 0.24, 0.26, M.dark, 0, 0.94, 0.66, 'dash'));
  const sw = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.03, 6, 12), M.dark);
  sw.position.set(0.38, 0.98, 0.48); sw.rotation.x = 0.4; interior.add(sw);
  for (const z of [0.05, -0.85]) {
    interior.add(box(0.52, 0.10, 0.44, M.paintDark, 0.34, 0.66, z, 'seat'));
    interior.add(box(0.52, 0.40, 0.09, M.paintDark, 0.34, 0.88, z - 0.24, 'seat_back'));
  }
  body.add(interior);
  root.add(body);

  const R = 0.32;
  const pos = { wheel_fl: [-HW + 0.01, 1.38], wheel_fr: [HW - 0.01, 1.38], wheel_rl: [-HW + 0.01, -1.38], wheel_rr: [HW - 0.01, -1.38] };
  for (const [name, [x, z]] of Object.entries(pos)) {
    const w = wheel(M, R, 0.22); w.position.set(x, R, z); w.name = name; root.add(w);
  }
  root.userData.spec = { length: 4.50, width: 1.75, height: 1.46, wheelRadius: R };
  return root;
}

export function tuktuk(opts = {}) {
  const M = makeMaterials(opts.color ?? 0x2f6f9e);
  const M2 = makeMaterials(0xc0392b);
  const root = new THREE.Group(); root.name = opts.name ?? 'tuktuk';
  const W = 1.20, HW = W / 2;
  const body = new THREE.Group(); body.name = 'body';

  // nose and floor
  body.add(box(W - 0.06, 0.10, 2.30, M.dark, 0, 0.46, -0.05, 'floor'));
  body.add(extrude([[-0.30, 0.44], [-0.30, 0.96], [0.36, 1.02], [0.90, 0.90], [1.06, 0.66], [1.06, 0.48], [0.74, 0.44]], W - 0.06, M.paint, 'nose'));

  // driver cab
  body.add(extrude([[-0.30, 0.94], [-0.30, 1.62], [0.34, 1.62], [0.34, 0.94]], W, M.paint, 'cab'));
  const ws = box(W - 0.16, 0.60, 0.03, M.glass, 0, 1.28, 0.36); ws.rotation.x = -0.3; body.add(ws);
  for (const s of [-1, 1]) body.add(box(0.03, 0.40, 0.42, M.glass, s * (HW - 0.02), 1.28, 0.12, 'glass_side'));

  // passenger box: waist panel, posts, canopy
  body.add(box(W, 0.44, 1.36, M.paint, 0, 0.70, -1.05, 'waist'));
  for (const s of [-1, 1]) for (const z of [-0.42, -1.05, -1.68]) {
    body.add(box(0.05, 0.66, 0.05, M.chrome, s * (HW - 0.04), 1.24, z, 'post'));
  }
  body.add(box(W + 0.06, 0.07, 1.48, M2.paint, 0, 1.60, -1.05, 'canopy'));
  body.add(box(W, 0.34, 0.04, M2.paint, 0, 1.42, -1.74, 'rear_panel'));
  body.add(box(W - 0.10, 0.14, 0.46, M.paintDark, 0, 0.66, -1.34, 'bench'));
  body.add(box(W - 0.10, 0.34, 0.09, M.paintDark, 0, 0.86, -1.62, 'bench_back'));

  // driver seat, bars, lights
  body.add(box(0.50, 0.12, 0.34, M.paintDark, 0, 0.70, 0.04, 'seat'));
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.62, 8), M.chrome);
  bar.rotation.z = Math.PI / 2; bar.position.set(0, 1.06, 0.74); body.add(bar);
  const lf = new THREE.Group(); lf.name = 'lights_front';
  lf.add(box(0.20, 0.16, 0.06, M.head, 0, 0.96, 1.02, 'headlight'));
  body.add(lf);
  const lr = new THREE.Group(); lr.name = 'lights_rear';
  for (const s of [-1, 1]) lr.add(box(0.14, 0.14, 0.05, M.tail, s * 0.36, 0.92, -1.77, 'taillight'));
  body.add(lr);
  root.add(body);

  const R = 0.26;
  const front = wheel(M, R, 0.14); front.position.set(0, R, 0.86); front.name = 'wheel_fl'; root.add(front);
  for (const [name, s] of [['wheel_rl', -1], ['wheel_rr', 1]]) {
    const w = wheel(M, 0.27, 0.16); w.position.set(s * (HW - 0.06), 0.27, -1.08); w.name = name; root.add(w);
  }
  root.userData.spec = { length: 2.80, width: 1.26, height: 1.70, wheelRadius: R };
  return root;
}

export function hatchback(opts = {}) {
  const M = makeMaterials(opts.color ?? 0xb8bcc0);
  const root = new THREE.Group(); root.name = opts.name ?? 'hatchback';
  const W = 1.62, HW = W / 2;
  const body = new THREE.Group(); body.name = 'body';

  body.add(extrude([
    [-1.86, 0.34], [-1.90, 0.72], [-1.80, 0.92], [-1.30, 0.96], [1.52, 0.96],
    [1.78, 0.86], [1.90, 0.62], [1.90, 0.36], [1.44, 0.30], [-1.44, 0.30],
  ], W, M.paint, 'shell'));

  body.add(extrude([[-1.72, 0.94], [-1.60, 1.42], [0.34, 1.44], [0.86, 0.94]], W - 0.12, M.paint, 'cabin'));
  const ws = box(W - 0.22, 0.52, 0.03, M.glass, 0, 1.16, 0.62); ws.rotation.x = -0.62; body.add(ws);
  const rw = box(W - 0.22, 0.40, 0.03, M.glass, 0, 1.20, -1.66); rw.rotation.x = 0.22; body.add(rw);
  for (const s of [-1, 1]) {
    body.add(box(0.03, 0.38, 0.72, M.glass, s * (HW - 0.065), 1.14, -0.18, 'glass_side'));
    body.add(box(0.03, 0.34, 0.34, M.glass, s * (HW - 0.065), 1.12, -1.24, 'glass_rear_side'));
    body.add(box(0.03, 0.40, 0.66, M.dark, s * (HW - 0.03), 0.40, 1.16, 'wheel_well'));
    body.add(box(0.03, 0.40, 0.66, M.dark, s * (HW - 0.03), 0.40, -1.16, 'wheel_well'));
    body.add(box(0.07, 0.05, 0.14, M.dark, s * (HW + 0.05), 1.00, 0.66, 'mirror'));
    body.add(box(0.05, 0.10, 2.6, M.dark, s * (HW - 0.02), 0.34, -0.1, 'sill'));
  }
  body.add(box(W + 0.02, 0.20, 0.13, M.dark, 0, 0.40, 1.92, 'bumper_front'));
  body.add(box(W + 0.02, 0.20, 0.13, M.dark, 0, 0.40, -1.92, 'bumper_rear'));
  const lf = new THREE.Group(); lf.name = 'lights_front';
  for (const s of [-1, 1]) lf.add(box(0.30, 0.15, 0.05, M.head, s * 0.52, 0.74, 1.93, 'headlight'));
  body.add(lf);
  const lr = new THREE.Group(); lr.name = 'lights_rear';
  for (const s of [-1, 1]) lr.add(box(0.16, 0.30, 0.05, M.tail, s * 0.66, 0.92, -1.93, 'taillight'));
  body.add(lr);
  body.add(box(0.40, 0.10, 0.03, M.chrome, 0, 0.46, 1.98, 'plate_front'));
  body.add(box(0.40, 0.10, 0.03, M.chrome, 0, 0.46, -1.98, 'plate_rear'));

  const interior = new THREE.Group(); interior.name = 'interior';
  interior.add(box(W - 0.20, 0.04, 2.9, M.dark, 0, 0.38, -0.2, 'floor'));
  interior.add(box(W - 0.24, 0.22, 0.24, M.dark, 0, 0.92, 0.64, 'dash'));
  const sw = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.03, 6, 12), M.dark);
  sw.position.set(0.36, 0.96, 0.46); sw.rotation.x = 0.4; interior.add(sw);
  for (const z of [0.02, -0.78]) {
    interior.add(box(0.48, 0.10, 0.42, M.paintDark, 0.32, 0.64, z, 'seat'));
    interior.add(box(0.48, 0.38, 0.09, M.paintDark, 0.32, 0.86, z - 0.22, 'seat_back'));
  }
  body.add(interior);
  root.add(body);

  const R = 0.28;
  const pos = { wheel_fl: [-HW + 0.01, 1.16], wheel_fr: [HW - 0.01, 1.16], wheel_rl: [-HW + 0.01, -1.16], wheel_rr: [HW - 0.01, -1.16] };
  for (const [name, [x, z]] of Object.entries(pos)) {
    const w = wheel(M, R, 0.20); w.position.set(x, R, z); w.name = name; root.add(w);
  }
  root.userData.spec = { length: 3.86, width: 1.62, height: 1.44, wheelRadius: R };
  return root;
}

export default { sedan, hatchback, tuktuk };
