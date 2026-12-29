/**
 * props_alex3d.js — Alexandria balconies, water tanks, dishes, AC units,
 * window grilles and clotheslines stuck onto the building fronts.
 * Everything is instanced, so the whole city costs six draw calls.
 */
import * as THREE from 'three';
import { mergeGeometries } from './kit/vendor/three/jsm/utils/BufferGeometryUtils.js';

const FILES = ['balcony', 'ac_unit', 'window_ac', 'dish', 'water_tank', 'clothesline', 'window_grille', 'fire_escape', 'sign_clinic', 'sign_lawyer', 'sign_estate', 'sign_xray'];
const CAP = { balcony: 260, ac_unit: 150, window_ac: 120, dish: 110, water_tank: 130, clothesline: 90, window_grille: 140, fire_escape: 60, sign_clinic: 40, sign_lawyer: 40, sign_estate: 40, sign_xray: 40 };

function bake(root) {
  root.updateMatrixWorld(true);
  const geos = [];
  let mat = null;
  root.traverse((n) => {
    if (!n.isMesh || !n.geometry) return;
    const g = n.geometry.clone();
    for (const k of Object.keys(g.attributes)) {
      if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    }
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    if (!g.index) {
      const c = g.attributes.position.count;
      const idx = new Uint32Array(c);
      for (let i = 0; i < c; i++) idx[i] = i;
      g.setIndex(new THREE.BufferAttribute(idx, 1));
    }
    g.applyMatrix4(n.matrixWorld);
    geos.push(g);
    if (!mat && n.material) mat = n.material;
  });
  if (!geos.length) return null;
  for (const g of geos) { if (!g.attributes.normal) g.computeVertexNormals(); }
  let merged = null;
  try { merged = mergeGeometries(geos, false); } catch (e) { merged = null; }
  if (!merged) {
    try { merged = mergeGeometries(geos.map((g) => g.toNonIndexed()), false); } catch (e) { merged = null; }
  }
  if (!merged) { console.warn('bake merge failed for', geos.length, 'parts'); merged = geos[0]; }
  return merged ? { geo: merged, mat: mat || new THREE.MeshStandardMaterial({ color: 0xbfb6a6 }) } : null;
}

const w2 = (rot, cx, cz, dx, dz) => [cx + dx * Math.cos(rot) + dz * Math.sin(rot), cz - dx * Math.sin(rot) + dz * Math.cos(rot)];

export async function dressAlexandria(scene, items, near) {
  if (!items || !items.length) return null;
  const { GLTFLoader } = await import('./kit/vendor/three/jsm/loaders/GLTFLoader.js');
  const gl = new GLTFLoader();
  const parts = {};
  for (const f of FILES) {
    try {
      const g = await gl.loadAsync('./assets/alexprops/' + f + '.glb');
      const b = bake(g.scene);
      if (b) parts[f] = b;
    } catch (e) { /* a missing model must not stop the rest */ }
  }
  const keys = Object.keys(parts);
  if (!keys.length) return null;

  const spots = {};
  for (const k of FILES) spots[k] = [];
  const rnd = (n) => Math.abs(Math.sin(n * 12.9898) * 43758.5453) % 1;

  const ordered = near ? items.slice().sort((a, b) => near(a.x, a.z) - near(b.x, b.z)) : items;
  for (let i = 0; i < ordered.length; i++) {
    const it = ordered[i];
    if (near && near(it.x, it.z) > 190) continue;
    const floors = Math.max(2, Math.round(it.h / 3.2));
    const seed = it.c || i;
    // local +Z points away from the street, so the street face is at -d/2
    const sx = Math.sin(it.rot), cz = Math.cos(it.rot);      // +Z (away from the street)
    const fx = Math.cos(it.rot), fz = -Math.sin(it.rot);     // +X (along the frontage)
    const faceOut = it.d / 2 + 0.42;
    const place = (dx, dy, out) => [it.x - sx * (faceOut + out) + fx * dx, dy, it.z - cz * (faceOut + out) + fz * dx];
    const faceRot = it.rot + Math.PI;                        // prop front looks at the street

    for (let f = 1; f < floors; f++) {
      const y = f * 3.2;
      const bays = Math.max(1, Math.round(it.w / 3.4));
      for (let bi = 0; bi < bays; bi++) {
        const dx = (bi - (bays - 1) / 2) * 3.4;
        const r = rnd(seed + f * 7 + bi * 3);
        if (r < 0.55 && spots.balcony.length < CAP.balcony) {
          const [bx, by, bz] = place(dx, y, 0.5);
          spots.balcony.push({ x: bx, y: by, z: bz, rot: faceRot, s: 0.94 + rnd(seed + f + bi) * 0.14 });
          if (r < 0.12 && spots.clothesline.length < CAP.clothesline) {
            const [cx2, cy2, cz2] = place(dx, y + 1.05, 0.62);
            spots.clothesline.push({ x: cx2, y: cy2, z: cz2, rot: faceRot, s: 1 });
          }
          if (r < 0.08 && spots.sign_clinic.length + spots.sign_lawyer.length + spots.sign_estate.length + spots.sign_xray.length < 160) {
            const nm = ['sign_clinic', 'sign_lawyer', 'sign_estate', 'sign_xray'][(Math.abs(seed) + f + bi) % 4];
            if (spots[nm].length < CAP[nm]) {
              const [gx, gy, gz] = place(dx, y + 1.12, 0.62);
              spots[nm].push({ x: gx, y: gy, z: gz, rot: faceRot, s: 1.47 });
            }
          }
          if (r < 0.2 && spots.window_ac.length < CAP.window_ac) {
            const [wx, wy, wz] = place(dx + 1.7, y + 1.5, 0.16);
            spots.window_ac.push({ x: wx, y: wy, z: wz, rot: faceRot, s: 1 });
          }
        } else if (r < 0.72 && spots.ac_unit.length < CAP.ac_unit) {
          const [ax, ay, az] = place(dx + 1.5, y + 1.4, 0.18);
          spots.ac_unit.push({ x: ax, y: ay, z: az, rot: faceRot, s: 0.95 + rnd(seed + f * 5 + bi) * 0.2 });
        } else if (r < 0.84 && spots.window_grille.length < CAP.window_grille && f <= 2) {
          const [gx, gy, gz] = place(dx, y + 1.4, 0.08);
          spots.window_grille.push({ x: gx, y: gy, z: gz, rot: faceRot, s: 1 });
        }
      }
    }
    if (rnd(seed + 3) < 0.5 && spots.fire_escape.length < CAP.fire_escape) {
      const [ex, ey, ez] = place((it.w / 2) - 0.9, 3.2, 0.62);
      spots.fire_escape.push({ x: ex, y: ey, z: ez, rot: faceRot, s: 1 });
    }
    if (rnd(seed + 4) < 0.85 && spots.water_tank.length < CAP.water_tank) {
      const [tx, ty, tz] = place((rnd(seed) - 0.5) * (it.w - 2), it.h, -(it.d / 2) + 0.9);
      spots.water_tank.push({ x: tx, y: ty, z: tz, rot: it.rot + rnd(seed + 2) * 1.2, s: 0.9 + rnd(seed + 4) * 0.3 });
    }
    if (rnd(seed + 5) < 0.7 && spots.dish.length < CAP.dish) {
      const [dx2, dy2, dz2] = place((rnd(seed + 6) - 0.5) * (it.w - 2), it.h + 0.1, -(it.d / 2) + 1.4);
      spots.dish.push({ x: dx2, y: dy2, z: dz2, rot: rnd(seed + 8) * 6.28, s: 0.9 + rnd(seed + 12) * 0.25 });
    }
  }

  let total = 0;
  const d = new THREE.Object3D();
  for (const k of keys) {
    const arr = spots[k];
    if (!arr || !arr.length) continue;
    const { geo, mat } = parts[k];
    const mm = mat.clone();
    mm.roughness = Math.min(1, (mm.roughness ?? 0.8) + 0.1);
    const im = new THREE.InstancedMesh(geo, mm, arr.length);
    for (let i = 0; i < arr.length; i++) {
      const p = arr[i];
      d.position.set(p.x, p.y, p.z);
      d.rotation.set(0, p.rot, 0);
      d.scale.setScalar(p.s);
      d.updateMatrix();
      im.setMatrixAt(i, d.matrix);
    }
    im.instanceMatrix.needsUpdate = true;
    im.castShadow = false;
    im.receiveShadow = false;
    im.frustumCulled = false;
    if (im.computeBoundingSphere) im.computeBoundingSphere();
    scene.add(im);
    total += arr.length;
  }
  console.log('alexandria props', JSON.stringify(Object.fromEntries(keys.map((k) => [k, spots[k].length]))), 'total', total);
  return total;
}
