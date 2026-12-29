/**
 * people.js — one reusable low-poly Alexandrian pedestrian.
 * Capsule torso + head + arms, and two legs on pivots so they can walk.
 * ~700 triangles, merged by the caller when they are static.
 */
import * as THREE from 'three';

const COATS = [0x2f4a6a, 0x6a3f2f, 0x3a4a3a, 0x5a2f4a, 0x2f3a4a, 0x7a6a4a, 0x8d8d84, 0x444a52];
const SKINS = [0xb98a63, 0xa5724a, 0xc79a72, 0x8d5f3d];
const TROUSERS = [0x232a33, 0x2c3138, 0x3a3f46, 0x1d2b3a];

export function pickPerson(seed = 1) {
  const h = Math.abs(Math.floor(seed * 2654435761)) % 9973;
  return {
    coat: COATS[h % COATS.length],
    skin: SKINS[(h >> 3) % SKINS.length],
    trousers: TROUSERS[(h >> 6) % TROUSERS.length],
    height: 1.60 + ((h >> 9) % 22) / 100,
  };
}

/**
 * @returns {THREE.Group} with userData.legs = [left, right] for the walk cycle
 */
export function person(opts = {}) {
  const { coat = 0x2f4a6a, skin = 0xb98a63, trousers = 0x232a33, height = 1.72 } = opts;
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: coat, roughness: .88 });
  const skinMat = new THREE.MeshStandardMaterial({ color: skin, roughness: .78 });
  const trouserMat = new THREE.MeshStandardMaterial({ color: trousers, roughness: .92 });

  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.155, height * 0.30, 3, 8), bodyMat);
  torso.position.y = height * 0.63;
  g.add(torso);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.105, 10, 8), skinMat);
  head.position.y = height * 0.90;
  g.add(head);

  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.108, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.55),
    new THREE.MeshStandardMaterial({ color: 0x1b1b1b, roughness: .95 }));
  hair.position.y = height * 0.915;
  g.add(hair);

  const legs = [];
  for (const s of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(s * 0.075, height * 0.42, 0);
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.062, height * 0.36, 2, 6), trouserMat);
    leg.position.y = -height * 0.19;
    pivot.add(leg);
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.06, 0.20),
      new THREE.MeshStandardMaterial({ color: 0x14161a, roughness: .9 }));
    shoe.position.set(0, -height * 0.375, 0.03);
    pivot.add(shoe);
    g.add(pivot);
    legs.push(pivot);
  }

  for (const s of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.048, height * 0.26, 2, 6), bodyMat);
    arm.position.set(s * 0.205, height * 0.64, 0);
    arm.rotation.z = s * 0.10;
    g.add(arm);
  }

  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  g.userData.legs = legs;
  g.userData.height = height;
  return g;
}

/** swing the legs; call every frame while walking */
export function walkPerson(p, t, speed = 1) {
  const legs = p.userData && p.userData.legs;
  if (!legs) return;
  const a = Math.sin(t * 8 * speed) * 0.55;
  legs[0].rotation.x = a;
  legs[1].rotation.x = -a;
}

/** seated pose for a passenger inside the van */
export function seatedPerson(opts = {}) {
  const p = person(opts);
  const h = p.userData.height;
  const legs = p.userData.legs;
  if (legs) {
    legs[0].rotation.x = -1.35;
    legs[1].rotation.x = -1.35;
    legs[0].position.y = h * 0.30;
    legs[1].position.y = h * 0.30;
  }
  p.position.y = -h * 0.02;
  return p;
}
