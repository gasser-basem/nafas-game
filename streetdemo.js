/**
 * streetdemo.js — one real Alexandrian street, built to be judged on its own.
 * 8 m carriageway, two 2.4 m pavements, buildings standing shoulder to shoulder
 * right on the kerb, ground-floor shops with Arabic signs, lamps, power lines,
 * parked cars and people on the pavement.
 */
import * as THREE from 'three';
import { material } from './kit/loader.js';
import { createMaterials, building, mergeByMaterial } from './kit/buildings.js';
import { streetLamp, powerPole, wire, tree, kiosk, fruitCart, bench, bin } from './kit/street.js';
import { mergeAll } from './kitcity.js';

const SIGNS = [
  'بقالة الأسطى محمود', 'كافيه إسكندرية', 'مخبز الفطير المشلتت', 'صيدلية النور',
  'حلاق الأسطى سمير', 'ورشة أحمد للكهربا', 'سوبر ماركت النصر', 'كشري التحرير',
  'عصير القصب', 'فول وطعمية', 'جزارة الحاج سيد', 'مكتبة الأمل', 'بوفيه الشعب',
];

function h32(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}


// shared materials so every person/car merges into the same draw calls
const _matCache = new Map();
function cachedMat(color, opts = {}) {
  const k = color + '|' + JSON.stringify(opts);
  let m = _matCache.get(k);
  if (!m) { m = new THREE.MeshStandardMaterial({ color, ...opts }); _matCache.set(k, m); }
  return m;
}

export function person(m, { coat = 0x2f4a6a, skin = 0xb98a63, height = 1.72 } = {}) {
  const g = new THREE.Group();
  const bodyMat = cachedMat(coat, { roughness: .85 });
  const skinMat = cachedMat(skin, { roughness: .75 });
  const trouserMat = cachedMat(0x232a33, { roughness: .9 });
  const legs = new THREE.Mesh(new THREE.CapsuleGeometry(0.115, height * 0.42, 3, 7), trouserMat);
  legs.position.y = height * 0.24; g.add(legs);
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, height * 0.3, 3, 8), bodyMat);
  torso.position.y = height * 0.62; g.add(torso);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.105, 10, 8), skinMat);
  head.position.y = height * 0.88; g.add(head);
  for (const s of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, height * 0.26, 2, 6), bodyMat);
    arm.position.set(s * 0.21, height * 0.62, 0);
    arm.rotation.z = s * 0.12;
    g.add(arm);
  }
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}

export function parkedCar(m, color = 0x9aa3ab) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.62, 4.1),
    cachedMat(color, { roughness: .35, metalness: .55 }));
  body.position.y = 0.62; g.add(body);
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.52, 2.1),
    cachedMat(0x1b2733, { roughness: .2, metalness: .4 }));
  cabin.position.set(0, 1.14, -0.15); g.add(cabin);
  const wheelGeo = new THREE.CylinderGeometry(0.31, 0.31, 0.2, 12);
  const wheelMat = cachedMat(0x15181c, { roughness: .9 });
  for (const [x, z] of [[-0.8, 1.35], [0.8, 1.35], [-0.8, -1.35], [0.8, -1.35]]) {
    const w = new THREE.Mesh(wheelGeo, wheelMat);
    w.rotation.z = Math.PI / 2; w.position.set(x, 0.31, z); g.add(w);
  }
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}

export async function buildDemoStreet(scene, opts = {}) {
  const OX = opts.x ?? 0, OZ = opts.z ?? 0;
  const LEN = opts.length ?? 230;
  const ROAD_W = 9.6;   // v3 street width
  const WALK_W = 2.2;
  const m = await createMaterials(material);
  const group = new THREE.Group();
  group.position.set(OX, 0, OZ);
  const parts = [];

  // ---- ground, carriageway, kerbs, pavements
  const asphalt = await material('road_asphalt', { metersWide: 6, metersHigh: 6, color: 0x8d8d8f });
  asphalt.map.repeat.set(ROAD_W / 6, LEN / 6);
  if (asphalt.normalMap) asphalt.normalMap.repeat.set(ROAD_W / 6, LEN / 6);
  if (asphalt.roughnessMap) asphalt.roughnessMap.repeat.set(ROAD_W / 6, LEN / 6);
  const paving = await material('sidewalk_paving', { metersWide: WALK_W, metersHigh: LEN });
  const kerbMat = await material('concrete_worn', { metersWide: 1, metersHigh: LEN, color: 0xd8d3c6 });

  const base = new THREE.Mesh(new THREE.PlaneGeometry(LEN * 2.4, LEN * 2.4),
    await material('concrete_worn', { metersWide: 40, metersHigh: 40, color: 0xb9b6ae }));
  base.rotation.x = -Math.PI / 2; base.position.y = -0.02; base.receiveShadow = true;
  group.add(base);

  const road = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_W, LEN), asphalt);
  road.rotation.x = -Math.PI / 2; road.position.y = 0.01; road.receiveShadow = true;
  group.add(road);

  // faint dashed centre line
  {
    const lineMat2 = new THREE.MeshStandardMaterial({ color: 0xd6d2c2, roughness: .85, transparent: true, opacity: .45 });
    for (let z = -LEN / 2 + 5; z < LEN / 2 - 5; z += 9) {
      const seg = new THREE.Mesh(new THREE.PlaneGeometry(0.13, 2.8), lineMat2);
      seg.rotation.x = -Math.PI / 2;
      seg.position.set(0, 0.018, z);
      group.add(seg);
    }
  }

  // worn asphalt: repair patches, potholes and tyre marks (no painted lane lines)
  const patchMat = new THREE.MeshStandardMaterial({ color: 0x3b3b3d, roughness: .95 });
  const holeMat = new THREE.MeshStandardMaterial({ color: 0x14161a, roughness: 1 });
  const tyreMat = new THREE.MeshStandardMaterial({ color: 0x2b2b2d, roughness: .9, transparent: true, opacity: .55 });
  for (let i = 0; i < 46; i++) {
    const hh = h32('patch' + i);
    const w = 1.4 + (hh % 30) / 10;
    const d2 = 1.3 + ((hh >> 4) % 26) / 10;
    const x = ((hh % 100) / 100 - 0.5) * (ROAD_W - 1.6);
    const z = -LEN / 2 + 6 + ((hh >> 7) % 1000) / 1000 * (LEN - 12);
    const patch = new THREE.Mesh(new THREE.PlaneGeometry(w, d2), patchMat);
    patch.rotation.x = -Math.PI / 2; patch.rotation.z = ((hh >> 3) % 60) / 100;
    patch.position.set(x, 0.016, z);
    group.add(patch);
    if (i % 7 === 0) {
      const hole = new THREE.Mesh(new THREE.CircleGeometry(0.28 + (hh % 20) / 100, 10), holeMat);
      hole.rotation.x = -Math.PI / 2;
      hole.position.set(x + 0.5, 0.017, z + 0.6);
      group.add(hole);
    }
  }
  for (const side of [-1, 1]) {
    for (const dx of [1.0, 2.6]) {
      const track = new THREE.Mesh(new THREE.PlaneGeometry(0.36, LEN * 0.9), tyreMat);
      track.rotation.x = -Math.PI / 2;
      track.position.set(side * (dx - ROAD_W / 4), 0.015, 0);
      group.add(track);
    }
  }
  for (const side of [-1, 1]) {
    const walk = new THREE.Mesh(new THREE.PlaneGeometry(WALK_W, LEN), paving);
    walk.rotation.x = -Math.PI / 2;
    walk.position.set(side * (ROAD_W / 2 + WALK_W / 2), 0.14, 0);
    walk.receiveShadow = true;
    group.add(walk);
    const kerb = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.16, LEN), kerbMat);
    kerb.position.set(side * (ROAD_W / 2 + 0.11), 0.08, 0);
    kerb.castShadow = true; kerb.receiveShadow = true;
    group.add(kerb);
  }

  // ---- buildings: one unbroken row on each pavement edge
  const STYLES = ['old', 'plaster', 'modern', 'brick', 'office', 'paint'];
  for (const side of [-1, 1]) {
    let z = -LEN / 2 + 1;
    let i = 0;
    while (z < LEN / 2 - 6) {
      const hh = h32(`demo-${side}-${i}`);
      const w = 8.2 + (hh % 5) * 1.15;
      const d = 10 + ((hh >> 4) % 4) * 1.6;
      const floors = 3 + (hh % 3);
      const b = building(m, {
        width: w, depth: d, floors,
        cols: Math.max(2, Math.min(3, Math.round(w / 4))),
        style: STYLES[hh % STYLES.length],
        seed: 21 + (hh % 500),
        shop: (hh % 10) < 9 ? {
          sign: SIGNS[(hh >> 3) % SIGNS.length],
          w: Math.min(4.8, w * 0.56),
          offset: 0,
          signBg: ['#f4f1e8', '#1d3a5c', '#7a1f1f', '#1f4d3a'][hh % 4],
        } : null,
        roofProps: true,
      });
      const merged = mergeByMaterial(b);
      merged.position.set(side * (ROAD_W / 2 + WALK_W + d / 2 + 0.1), 0, z + w / 2);
      merged.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2;
      parts.push(merged);
      z += w + 0.15;                     // shoulder to shoulder, no gaps
      i++;
    }
  }

  // ---- a closed block at the far end so the street does not run into nothing
  {
    const endB = building(m, {
      width: 30, depth: 13, floors: 5, cols: 7, style: 'plaster', seed: 41,
      shop: { sign: 'مطعم أبو طارق', w: 5.2, offset: 0, signBg: '#1d3a5c' }, roofProps: true,
    });
    const em = mergeByMaterial(endB);
    em.position.set(0, 0, LEN / 2 + 6.5);
    parts.push(em);
  }

  // ---- street furniture, parked cars, people
  const props = [];
  const poleTops = [];
  for (let z = -LEN / 2 + 6; z < LEN / 2 - 6; z += 26) {
    const side = (Math.round(z) % 52 === 0) ? -1 : 1;
    const x = side * (ROAD_W / 2 + 0.7);
    const lamp = streetLamp(m);
    lamp.position.set(x, 0, z);
    lamp.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2;
    props.push(lamp);
    if (Math.round(z) % 52 === 0) {
      const p = powerPole(m);
      const px = -side * (ROAD_W / 2 + 0.5);
      p.position.set(px, 0, z);
      props.push(p);
      poleTops.push(new THREE.Vector3(px, 8.4, z));
    }
    if (Math.round(z) % 39 === 0) {
      const t = tree(m, { height: 4.4 + ((Math.abs(z) * 7) % 10) / 10, seed: Math.abs(z) % 40 });
      t.position.set(-side * (ROAD_W / 2 + 1.4), 0, z + 5);
      props.push(t);
    }
  }
  for (let i = 0; i < poleTops.length - 1; i++) {
    const a = poleTops[i], b = poleTops[i + 1];
    for (const dy of [0, -0.3, -0.6]) {
      props.push(wire(new THREE.Vector3(a.x, a.y + dy, a.z), new THREE.Vector3(b.x, b.y + dy, b.z), { sag: 0.85 }));
    }
  }
  const k = kiosk(m); k.position.set(-(ROAD_W / 2 + 1.5), 0, -18); props.push(k);
  const fc = fruitCart(m, { seed: 3 }); fc.position.set(ROAD_W / 2 + 1.3, 0, 12); props.push(fc);
  for (const z of [-40, 4, 46]) { const bn = bin(m); bn.position.set(ROAD_W / 2 + 1.9, 0, z); props.push(bn); }
  for (const z of [-8, 30]) { const be = bench(m); be.position.set(-(ROAD_W / 2 + 1.8), 0, z); be.rotation.y = Math.PI / 2; props.push(be); }

  // parked cars along the kerb
  const CAR_COLORS = [0xb9bec4, 0x2f3b47, 0x8a2b2b, 0xd8d2c4, 0x2f6f9f, 0x3d5a3a];
  let ci = 0;
  for (let z = -LEN / 2 + 14; z < LEN / 2 - 10; z += 17) {
    const side = (ci % 2) ? 1 : -1;
    const car = parkedCar(m, CAR_COLORS[ci % CAR_COLORS.length]);
    car.position.set(side * (ROAD_W / 2 - 1.15), 0, z + (ci % 3) * 1.4);
    car.rotation.y = 0.02 * ((ci % 5) - 2);
    props.push(car);
    ci++;
  }

  // people standing and walking on both pavements
  const COATS = [0x2f4a6a, 0x6a3f2f, 0x3a4a3a, 0x5a2f4a, 0x2f3a4a, 0x7a6a4a];
  const SKINS = [0xb98a63, 0xa5724a, 0xc79a72, 0x8d5f3d];
  let pi = 0;
  for (let z = -LEN / 2 + 8; z < LEN / 2 - 8; z += 9) {
    for (const side of [-1, 1]) {
      const hh = h32(`p-${z}-${side}`);
      if ((hh % 10) < 4) continue;
      const count = 1 + (hh % 2);
      for (let n = 0; n < count; n++) {
        const p = person(m, {
          coat: COATS[(hh + n) % COATS.length],
          skin: SKINS[(hh + n) % SKINS.length],
          height: 1.6 + ((hh >> 3) % 22) / 100,
        });
        p.position.set(side * (ROAD_W / 2 + 0.5 + ((hh + n * 3) % 17) / 10), 0.14, z + n * 1.1);
        p.rotation.y = ((hh + n) % 360) * 0.017;
        props.push(p);
        pi++;
      }
    }
  }

  const mergedProps = mergeAll(props);
  const mergedB = mergeAll(parts);
  group.add(mergedB.group);
  group.add(mergedProps.group);
  scene.add(group);
  const stats = {
    buildings: parts.length, people: pi, props: props.length,
    meshes: mergedB.meshes + mergedProps.meshes,
    tris: Math.round(mergedB.tris + mergedProps.tris),
  };
  console.log('demo street', JSON.stringify(stats));
  return { group, stats };
}
