// Alexandria minibus (Toyota Hiace flavour) - procedural, low poly, game ready.
// Length 4.70 m, width 1.70 m, height 2.00 m. Origin at the ground between the wheels,
// forward is +Z. Named parts: body, door_side, lights_front, lights_rear,
// wheel_fl, wheel_fr, wheel_rl, wheel_rr.

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const SPEC = { length: 4.70, width: 1.70, height: 2.00, wheelRadius: 0.335 };

export function makeMaterials(paintColor = 0xf1eee5, opts = {}) {
  return {
    paint: new THREE.MeshStandardMaterial({ color: paintColor, roughness: opts.rough ?? 0.38, metalness: opts.metal ?? 0.12 }),
    paintDark: new THREE.MeshStandardMaterial({ color: 0xd9d5cb, roughness: 0.45, metalness: 0.1 }),
    glass: new THREE.MeshStandardMaterial({ color: 0x223038, roughness: 0.06, metalness: 0.55 }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x14161a, roughness: 0.92, metalness: 0.0 }),
    rim: new THREE.MeshStandardMaterial({ color: 0xd3d7db, roughness: 0.32, metalness: 0.7 }),
    chrome: new THREE.MeshStandardMaterial({ color: 0xdadee2, roughness: 0.25, metalness: 0.8 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x2a2d31, roughness: 0.8, metalness: 0.1 }),
    head: new THREE.MeshStandardMaterial({ color: 0xf7f4e8, roughness: 0.2, metalness: 0.1, emissive: 0x3a3520, emissiveIntensity: 0.35 }),
    tail: new THREE.MeshStandardMaterial({ color: 0x8e1b16, roughness: 0.3, metalness: 0.1, emissive: 0x4a0a06, emissiveIntensity: 0.5 }),
    amber: new THREE.MeshStandardMaterial({ color: 0xd8862a, roughness: 0.3, metalness: 0.1 }),
  };
}

const box = (w, h, d, mat, x, y, z, name) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  if (name) m.name = name;
  return m;
};

function wheel(M, r = 0.34, width = 0.22) {
  const g = new THREE.Group();
  const tyre = new THREE.Mesh(new THREE.CylinderGeometry(r, r, width, 16), M.rubber);
  tyre.rotation.z = Math.PI / 2; tyre.name = 'tyre';
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.58, r * 0.58, width * 1.04, 12), M.rim);
  rim.rotation.z = Math.PI / 2; rim.name = 'rim';
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.18, r * 0.18, width * 1.1, 8), M.dark);
  hub.rotation.z = Math.PI / 2;
  g.add(tyre, rim, hub);
  return g;
}

export function buildMinibus(opts = {}) {
  const M = makeMaterials(opts.color ?? 0xf1eee5, { rough: opts.rough, metal: opts.metal });
  if (opts.stripe) {
    M.stripe = new THREE.MeshStandardMaterial({ color: opts.stripe, roughness: opts.rough ?? 0.42, metalness: 0.1 });
    M.stripe2 = new THREE.MeshStandardMaterial({ color: opts.stripe2 ?? 0xa8281f, roughness: opts.rough ?? 0.42, metalness: 0.1 });
  }
  M.rust = new THREE.MeshStandardMaterial({ color: 0x7a4630, roughness: 0.95, metalness: 0.05 });
  const root = new THREE.Group();
  root.name = opts.name ?? 'minibus';

  const W = 1.70, HW = W / 2;
  const body = new THREE.Group(); body.name = 'body';

  // --- main shell: one side silhouette, extruded across the width
  const prof = [
    [-2.34, 0.40], [-2.34, 1.86], [-2.28, 1.96], [1.28, 2.00],
    [1.72, 1.72], [1.96, 1.30], [2.24, 1.24], [2.34, 1.10],
    [2.34, 0.52], [2.20, 0.40], [1.55, 0.36], [-1.55, 0.36],
  ];
  const shape = new THREE.Shape(prof.map(([z, y]) => new THREE.Vector2(z, y)));
  const geo = new THREE.ExtrudeGeometry(shape, { depth: W - 0.10, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 1, curveSegments: 2 });
  geo.translate(0, 0, -(W - 0.10) / 2);
  geo.rotateY(-Math.PI / 2);
  const shell = new THREE.Mesh(geo, M.paint);
  shell.name = 'shell';
  body.add(shell);

  // roof cap and drip rails
  body.add(box(W - 0.06, 0.06, 3.5, M.paint, 0, 1.99, -0.55, 'roof'));
  for (const s of [-1, 1]) body.add(box(0.05, 0.05, 3.3, M.dark, s * (HW - 0.06), 1.95, -0.6));

  // --- glazing: three rows per side plus the cab
  const glassRows = [[-2.12, -1.42], [-1.28, -0.58], [-0.44, 0.26], [0.40, 1.06], [1.16, 1.62]];
  for (const s of [-1, 1]) {
    for (const [z0, z1] of glassRows) {
      const w = z1 - z0;
      const gh = opts.bigWindows ? 0.62 : 0.50;
      body.add(box(0.03, gh, w - 0.06, M.glass, s * (HW + 0.005), 1.56, (z0 + z1) / 2, `glass_${s > 0 ? 'r' : 'l'}_${z0}`));
      // window frame line
      body.add(box(0.025, 0.03, w, M.dark, s * (HW + 0.012), 1.29, (z0 + z1) / 2));
    }
  }
  // windscreen, raked
  const ws = box(W - 0.16, 0.72, 0.04, M.glass, 0, 1.52, 1.78);
  ws.rotation.x = -0.42; body.add(ws);
  // rear window pair
  for (const s of [-1, 1]) body.add(box(W / 2 - 0.12, 0.44, 0.03, M.glass, s * (W / 4 - 0.02), 1.58, -2.38));

  // --- sliding door on the right (passenger side, +X)
  const door = new THREE.Group(); door.name = 'door_side';
  door.add(box(0.05, 1.56, 1.62, M.paint, 0, 0, 0, 'door_panel'));
  for (const [zc, w] of [[-0.43, 0.66], [0.41, 0.66]]) {
    door.add(box(0.02, 0.50, w, M.glass, 0.022, 0.54, zc, 'door_glass'));
    door.add(box(0.025, 0.025, w + 0.04, M.dark, 0.024, 0.80, zc, 'door_glass_top'));
    door.add(box(0.025, 0.025, w + 0.04, M.dark, 0.024, 0.28, zc, 'door_glass_bottom'));
  }
  door.add(box(0.03, 0.02, 1.5, M.dark, 0.026, -0.20, 0, 'door_shut_line'));
  door.add(box(0.05, 0.06, 0.18, M.chrome, 0.03, -0.05, 0.52, 'door_handle'));
  door.position.set(HW - 0.02, 0.98, -0.50);
  body.add(door);

  // --- rear doors: two panels with a centre seam and handles
  for (const s of [-1, 1]) {
    body.add(box(W / 2 - 0.06, 1.36, 0.04, M.paintDark, s * (W / 4 - 0.02), 1.02, -2.35));
    body.add(box(0.16, 0.04, 0.05, M.chrome, s * 0.18, 0.92, -2.37));
  }
  body.add(box(0.03, 1.40, 0.05, M.dark, 0, 1.02, -2.36));

  // --- bumpers, sills, arches
  body.add(box(W + 0.04, 0.26, 0.16, M.dark, 0, 0.42, 2.36, 'bumper_front'));
  body.add(box(W + 0.04, 0.26, 0.16, M.dark, 0, 0.42, -2.40, 'bumper_rear'));
  for (const s of [-1, 1]) {
    body.add(box(0.06, 0.14, 3.3, M.dark, s * (HW - 0.01), 0.40, -0.1, 'sill'));
    // wheel wells: a dark recess so the tyre reads against shadow, not against paint
    for (const z of [1.42, -1.42]) {
      body.add(box(0.03, 0.46, 0.80, M.dark, s * (HW - 0.03), 0.40, z, 'wheel_well'));
    }
  }

  // --- lights
  const lightsFront = new THREE.Group(); lightsFront.name = 'lights_front';
  for (const s of [-1, 1]) {
    lightsFront.add(box(0.34, 0.20, 0.06, M.head, s * 0.56, 1.02, 2.34, 'headlight'));
    lightsFront.add(box(0.14, 0.14, 0.05, M.amber, s * 0.80, 1.00, 2.33, 'indicator'));
  }
  lightsFront.add(box(0.86, 0.12, 0.05, M.dark, 0, 1.16, 2.34, 'grille'));
  body.add(lightsFront);

  const lightsRear = new THREE.Group(); lightsRear.name = 'lights_rear';
  for (const s of [-1, 1]) {
    lightsRear.add(box(0.16, 0.40, 0.05, M.tail, s * 0.72, 1.06, -2.37, 'taillight'));
    lightsRear.add(box(0.12, 0.10, 0.05, M.amber, s * 0.72, 0.82, -2.37, 'indicator_rear'));
  }
  body.add(lightsRear);

  // --- mirrors, wipers, plate, roof rack rails
  for (const s of [-1, 1]) {
    body.add(box(0.10, 0.05, 0.05, M.dark, s * (HW + 0.05), 1.52, 1.66));
    body.add(box(0.06, 0.22, 0.14, M.dark, s * (HW + 0.13), 1.44, 1.64, 'mirror'));
  }
  for (const s of [-1, 1]) {
    const wiper = box(0.60, 0.02, 0.03, M.dark, s * 0.30, 1.20, 1.98);
    wiper.rotation.x = -0.42; wiper.rotation.z = s * 0.18;
    body.add(wiper);
  }
  body.add(box(0.44, 0.12, 0.03, M.chrome, 0, 0.52, 2.44, 'plate_front'));
  body.add(box(0.44, 0.12, 0.03, M.chrome, 0, 0.52, -2.43, 'plate_rear'));

  // --- interior: floor, seats, dash, steering wheel
  const interior = new THREE.Group(); interior.name = 'interior';
  interior.add(box(W - 0.14, 0.05, 3.9, M.dark, 0, 0.48, -0.3, 'floor'));
  interior.add(box(W - 0.16, 0.26, 0.30, M.dark, 0, 1.00, 1.52, 'dash'));
  interior.add(box(W - 0.12, 0.04, 3.6, M.paintDark, 0, 1.90, -0.35, 'headliner'));
  const sw = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.03, 6, 12), M.dark);
  sw.position.set(0.42, 1.06, 1.30); sw.rotation.x = 0.35; interior.add(sw);
  // bench seats, 3 rows
  for (const z of [0.62, -0.42, -1.46]) {
    interior.add(box(W - 0.24, 0.12, 0.46, M.paintDark, 0, 0.78, z, 'seat_base'));
    interior.add(box(W - 0.24, 0.44, 0.10, M.paintDark, 0, 1.04, z - 0.26, 'seat_back'));
  }
  body.add(interior);

  // --- optional side stripes and wear
  if (M.stripe) {
    for (const s of [-1, 1]) {
      body.add(box(0.03, 0.26, 4.34, M.stripe, s * (HW + 0.020), 1.02, -0.25, 'stripe_main'));
      body.add(box(0.03, 0.09, 4.34, M.stripe2, s * (HW + 0.022), 0.82, -0.25, 'stripe_thin'));
    }
    body.add(box(W - 0.02, 0.26, 0.03, M.stripe, 0, 1.02, -2.38, 'stripe_rear'));
  }
  if (opts.rust) {
    const spots = [[-2.10, 0.62, 0.34], [-1.55, 0.52, 0.22], [-0.95, 0.60, 0.28], [-0.20, 0.50, 0.20],
                   [0.60, 0.56, 0.30], [1.30, 0.50, 0.18], [1.95, 0.64, 0.26]];
    for (const s of [-1, 1]) {
      for (const [z, y, w] of spots) {
        body.add(box(0.03, 0.14, w, M.rust, s * (HW + 0.022), y, z, 'rust'));
      }
      // rust eating up from the sills and around the arches
      body.add(box(0.03, 0.22, 0.70, M.rust, s * (HW + 0.022), 0.46, 1.42, 'rust_arch'));
      body.add(box(0.03, 0.22, 0.70, M.rust, s * (HW + 0.022), 0.46, -1.42, 'rust_arch'));
      body.add(box(0.03, 0.10, 1.10, M.rust, s * (HW + 0.022), 0.40, -2.00, 'rust_sill'));
      body.add(box(0.03, 0.12, 0.60, M.rust, s * (HW + 0.022), 0.42, 2.00, 'rust_sill'));
    }
    // a faded, sun-bleached patch on the roof edge, not a sticker
    body.add(box(0.5, 0.015, 1.1, M.paintDark, -0.25, 2.015, -1.2, 'roof_fade'));
  }
  body.position.y = 0.07;
  root.add(body);

  // --- wheels, named for the game
  const wheels = { wheel_fl: [-HW - 0.01, 1.42], wheel_fr: [HW + 0.01, 1.42], wheel_rl: [-HW - 0.01, -1.42], wheel_rr: [HW + 0.01, -1.42] };
  for (const [name, [x, z]] of Object.entries(wheels)) {
    const w = wheel(M, SPEC.wheelRadius, 0.25);
    w.position.set(x, SPEC.wheelRadius, z);
    w.name = name;
    root.add(w);
  }
  root.userData.materials = M;
  return root;
}

export default buildMinibus;
