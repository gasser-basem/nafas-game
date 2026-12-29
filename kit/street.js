/**
 * Street furniture for the Alexandria kit: lamps, power poles with sagging
 * wires, trees, corniche railing, a kiosk and a fruit cart.
 * Same conventions as buildings.js: metres, +Y up, base at y = 0.
 */

import * as THREE from 'three';

const G = (n) => { const g = new THREE.Group(); g.name = n; return g; };

/** One shared alpha-cut leaf card material, so every tree still merges. */
const FOLIAGE_URL = new URL('./assets/textures/foliage/leaf_cluster.webp', import.meta.url);
const _leafMats = {};
function leafCardMaterial(which = 'cluster') {
  if (_leafMats[which]) return _leafMats[which];
  const url = which === 'frond'
    ? new URL('./assets/textures/foliage/frond.webp', import.meta.url).href
    : FOLIAGE_URL.href;
  const tex = new THREE.TextureLoader().load(url);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  _leafMats[which] = new THREE.MeshStandardMaterial({
    map: tex, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.92, metalness: 0,
  });
  return _leafMats[which];
}
function mesh(geo, mat, x = 0, y = 0, z = 0, cast = true) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = cast; m.receiveShadow = true;
  return m;
}
const box = (mat, w, h, d, x = 0, y = 0, z = 0, cast = true) => mesh(new THREE.BoxGeometry(w, h, d), mat, x, y, z, cast);

/** Street lamp: tapered pole, curved arm, warm lamp head. */
export function streetLamp(m, { height = 7.2, arm = 1.7, color = 0x3a4147 } = {}) {
  const g = G('streetLamp');
  const poleMat = new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.7 });
  const base = mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.5, 12), poleMat, 0, 0.25, 0);
  g.add(base);
  const pole = mesh(new THREE.CylinderGeometry(0.075, 0.12, height, 12), poleMat, 0, height / 2 + 0.3, 0);
  g.add(pole);
  const arc = new THREE.Mesh(new THREE.TorusGeometry(arm * 0.75, 0.06, 6, 14, Math.PI / 2), poleMat);
  arc.position.set(-arm * 0.75, height + 0.28, 0);
  arc.rotation.z = 0;
  arc.castShadow = true;
  g.add(arc);
  const head = mesh(new THREE.BoxGeometry(0.62, 0.14, 0.3), poleMat, -arm * 1.5, height + 0.3, 0);
  g.add(head);
  const lens = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.05, 0.22), new THREE.MeshStandardMaterial({ color: 0xfff1cf, emissive: 0xffd9a0, emissiveIntensity: 0.55, roughness: 0.4 }));
  lens.position.set(-arm * 1.5, height + 0.22, 0);
  g.add(lens);
  return g;
}

/** Concrete power pole with cross arms, insulators and sagging wires. */
export function powerPole(m, { height = 9 } = {}) {
  const g = G('powerPole');
  const pole = mesh(new THREE.CylinderGeometry(0.13, 0.22, height, 10), m.concrete, 0, height / 2, 0);
  g.add(pole);
  for (const y of [height - 0.6, height - 1.5]) {
    const arm = mesh(new THREE.BoxGeometry(1.7, 0.09, 0.09), m.darkMetal, 0, y, 0);
    g.add(arm);
    for (const x of [-0.7, 0, 0.7]) {
      const ins = mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.16, 8), new THREE.MeshStandardMaterial({ color: 0x9aa2a6, roughness: 0.4 }), x, y + 0.13, 0);
      g.add(ins);
    }
  }
  // transformer box on some poles
  const tr = mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.7, 12), m.darkMetal, 0.32, height - 2.6, 0);
  g.add(tr);
  return g;
}

/**
 * Sagging wire between two points. Returns a THREE.Line, cheap enough to place
 * dozens of them along a street.
 */
export function wire(a, b, { sag = 0.8, color = 0x14161a } = {}) {
  const pts = [];
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    const p = new THREE.Vector3().lerpVectors(a, b, t);
    p.y -= Math.sin(Math.PI * t) * sag;
    pts.push(p);
  }
  const geo = new THREE.BufferGeometry().setFromPoints(pts);
  return new THREE.Line(geo, new THREE.LineBasicMaterial({ color }));
}

/** Broad-leaf street tree (the ficus that lines most Alexandria streets). */
export function tree(m, { height = 4.6, seed = 1, kind = 'ficus' } = {}) {
  const g = G('tree');
  let s2 = seed;
  const rand = () => { s2 = (s2 * 1664525 + 1013904223) >>> 0; return s2 / 4294967296; };
  const trunkH = height * 0.52;
  g.add(mesh(new THREE.CylinderGeometry(0.11, 0.21, trunkH, 9), m.bark, 0, trunkH / 2, 0));
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + rand() * 0.7;
    const br = mesh(new THREE.CylinderGeometry(0.045, 0.1, height * 0.44, 6), m.bark,
      Math.cos(a) * 0.3, height * 0.58, Math.sin(a) * 0.3);
    br.rotation.z = -Math.cos(a) * 0.45;
    br.rotation.x = Math.sin(a) * 0.45;
    g.add(br);
  }
  // 34 small clumps read as a ficus canopy; six big spheres read as a cartoon
  const lemon = kind === 'lemon';
  const leafMats = lemon ? [m.leaf, m.leaf, m.leafDry || m.leaf] : [m.leaf, m.leafDeep || m.leaf, m.leafDry || m.leaf];
  const clumps = 0;
  for (let i = 0; i < clumps; i++) {
    const a = rand() * Math.PI * 2;
    const rad = Math.pow(rand(), 0.55) * (lemon ? 1.3 : 1.9);
    const r = 0.17 + rand() * 0.15;
    const leaf = mesh(new THREE.IcosahedronGeometry(r, 1), leafMats[i % 3],
      Math.cos(a) * rad, height * 0.64 + rand() * 1.55 - rad * 0.22, Math.sin(a) * rad);
    leaf.scale.set(1, 0.6 + rand() * 0.32, 1);
    leaf.rotation.set(rand() * 3, rand() * 3, rand() * 3);
    g.add(leaf);
  }
  // alpha-cut leaf cards break the silhouette, which is what sells foliage
  const cardMat = leafCardMaterial();
  const cards = lemon ? 26 : 44;
  for (let i = 0; i < cards; i++) {
    const a = rand() * Math.PI * 2;
    const rad = 0.45 + rand() * 1.75;
    const size = (lemon ? 0.8 : 1.1) + rand() * (lemon ? 0.5 : 0.9);
    const card = new THREE.Mesh(new THREE.PlaneGeometry(size, size), cardMat);
    card.position.set(Math.cos(a) * rad, height * 0.72 + rand() * 1.6, Math.sin(a) * rad);
    card.rotation.set((rand() - 0.5) * 1.2, rand() * Math.PI, (rand() - 0.5) * 1.2);
    card.castShadow = true;
    card.receiveShadow = true;
    g.add(card);
  }
  return g;
}

/** Date palm: ringed trunk and a crown of fronds. */
export function palm(m, { height = 7, seed = 2 } = {}) {
  const g = G('palm');
  const trunk = mesh(new THREE.CylinderGeometry(0.17, 0.26, height, 10), m.bark, 0, height / 2, 0);
  g.add(trunk);
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    const frond = new THREE.Group();
    const len = 2.6 + (i % 4) * 0.3;
    const leaf = new THREE.Mesh(new THREE.PlaneGeometry(len, len * 0.55), leafCardMaterial('frond'));
    leaf.position.set(len / 2 - 0.1, 0, 0);
    leaf.rotation.z = 0.22 + (i % 5) * 0.1;
    leaf.castShadow = true;
    leaf.rotation.y = 0;
    frond.add(leaf);
    const leaf2 = leaf.clone();
    leaf2.rotation.x = Math.PI / 2;
    frond.add(leaf2);
    frond.position.set(0, height, 0);
    frond.rotation.y = a;
    frond.rotation.z = 0.1 + (i % 5) * 0.14;
    g.add(frond);
  }
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.4;
    const dead = mesh(new THREE.ConeGeometry(0.22, 1.5, 5, 1, true), new THREE.MeshStandardMaterial({ color: 0x8a7a4a, roughness: 0.95 }), Math.cos(a) * 0.4, height - 0.55, Math.sin(a) * 0.4, false);
    dead.rotation.z = -2.35;
    dead.rotation.y = a;
    g.add(dead);
  }
  const crown = mesh(new THREE.SphereGeometry(0.26, 8, 6), m.leafDry, 0, height + 0.05, 0);
  g.add(crown);
  return g;
}

/** Corniche railing: posts, top rail and vertical bars. */
export function cornicheRailing(m, { length = 24, height = 1.05, spacing = 1.8 } = {}) {
  const g = G('railing');
  const railMat = m.railPaint;
  const n = Math.max(1, Math.round(length / spacing));
  for (let i = 0; i <= n; i++) {
    const x = -length / 2 + (length / n) * i;
    g.add(box(railMat, 0.09, height, 0.09, x, height / 2, 0, false));
  }
  g.add(box(railMat, length, 0.07, 0.12, 0, height - 0.03, 0, false));
  g.add(box(railMat, length, 0.05, 0.07, 0, height * 0.55, 0, false));
  const bars = Math.round(length / 0.24);
  for (let i = 1; i < bars; i++) {
    const x = -length / 2 + (length / bars) * i;
    g.add(box(railMat, 0.02, height - 0.16, 0.02, x, (height - 0.16) / 2, 0, false));
  }
  return g;
}

/** Newspaper kiosk with an awning and a lit sign. */
export function kiosk(m, { width = 2.6, depth = 1.9, height = 2.5 } = {}) {
  const g = G('kiosk');
  g.add(box(m.white, width, height, depth, 0, height / 2, 0));
  g.add(box(m.darkMetal, width + 0.12, 0.12, depth + 0.12, 0, height + 0.05, 0));
  // serving window
  g.add(mesh(new THREE.PlaneGeometry(width - 0.7, 0.85), m.glass, 0, height - 0.85, depth / 2 + 0.011, false));
  g.add(box(m.frameLight, width - 0.6, 0.05, 0.06, 0, height - 1.3, depth / 2 + 0.02, false));
  // awning
  const aw = mesh(new THREE.BoxGeometry(0.9, 0.04, width), m.awning, 0, height - 0.28, depth / 2 + 0.45);
  aw.rotation.x = 0.25;
  g.add(aw);
  // goods behind the glass
  for (let i = 0; i < 4; i++) {
    g.add(box(m.wood, 0.5, 0.06, width - 0.9, -0.4 + i * 0.12, 0.9 + i * 0.35, 0, false));
  }
  return g;
}

/** Street fruit cart with crates, a scale and a sun umbrella. */
export function fruitCart(m, { seed = 5 } = {}) {
  const g = G('fruitCart');
  let s = seed;
  const rand = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const cartMat = new THREE.MeshStandardMaterial({ color: 0x8a5a2b, roughness: 0.85 });
  g.add(box(cartMat, 2.0, 0.12, 1.1, 0, 0.78, 0));
  g.add(box(cartMat, 2.0, 0.5, 0.06, 0, 1.05, -0.52, false));
  g.add(box(cartMat, 2.0, 0.5, 0.06, 0, 1.05, 0.52, false));
  for (const s2 of [-1, 1]) {
    const w = mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.08, 14), m.darkMetal, s2 * 0.72, 0.34, 0.5);
    w.rotation.x = Math.PI / 2;
    g.add(w);
  }
  const fruitColors = [0xd8541f, 0xe0b021, 0x8c1c2b, 0x5d8f2a, 0xe07a1f];
  for (let i = 0; i < 5; i++) {
    const crate = box(m.wood, 0.62, 0.22, 0.5, -0.8 + i * 0.4, 0.95, (i % 2) * 0.45 - 0.22, false);
    g.add(crate);
    const col = fruitColors[i % fruitColors.length];
    for (let k = 0; k < 7; k++) {
      const f = mesh(new THREE.SphereGeometry(0.075, 8, 6), new THREE.MeshStandardMaterial({ color: col, roughness: 0.6 }),
        -0.8 + i * 0.4 + (rand() - 0.5) * 0.4, 1.06 + rand() * 0.04, (i % 2) * 0.45 - 0.22 + (rand() - 0.5) * 0.32, false);
      g.add(f);
    }
  }
  // umbrella
  const pole = mesh(new THREE.CylinderGeometry(0.03, 0.03, 2.2, 8), m.metal, 0.9, 1.9, -0.4);
  g.add(pole);
  const shade = mesh(new THREE.ConeGeometry(1.25, 0.45, 12, 1, true), new THREE.MeshStandardMaterial({ color: 0x2f6b8f, roughness: 0.9, side: THREE.DoubleSide }), 0.9, 2.95, -0.4);
  g.add(shade);
  return g;
}

/** Simple bench, bin and bollard trio for pavements. */
export function bench(m) {
  const g = G('bench');
  g.add(box(m.wood, 1.7, 0.08, 0.45, 0, 0.45, 0));
  g.add(box(m.wood, 1.7, 0.35, 0.06, 0, 0.72, -0.2));
  for (const s of [-1, 1]) g.add(box(m.darkMetal, 0.07, 0.45, 0.42, s * 0.75, 0.22, 0, false));
  return g;
}
export function bin(m) {
  const g = G('bin');
  const b = mesh(new THREE.CylinderGeometry(0.3, 0.26, 0.9, 12), new THREE.MeshStandardMaterial({ color: 0x2f6b4f, roughness: 0.7 }), 0, 0.45, 0);
  g.add(b);
  g.add(mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.06, 12), m.darkMetal, 0, 0.93, 0));
  return g;
}
export function bollard(m) {
  const g = G('bollard');
  const b = mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.95, 10), new THREE.MeshStandardMaterial({ color: 0xd9d5c8, roughness: 0.8 }), 0, 0.48, 0);
  g.add(b);
  g.add(mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.06, 10), new THREE.MeshStandardMaterial({ color: 0x2b2f33, roughness: 0.7 }), 0, 0.9, 0));
  return g;
}
