/**
 * kitcity.js — Alexandria building kit dropped into the OSM world.
 * Replaces the procedural boxes near the player with real kit buildings
 * (recessed windows, balconies, shopfronts, roof clutter) and dresses the
 * kerbs with the kit's street furniture. Everything is merged by material
 * before it is added, so the whole district is a few dozen draw calls.
 */
import * as THREE from 'three';
import { mergeGeometries } from './kit/vendor/three/jsm/utils/BufferGeometryUtils.js';
import { material } from './kit/loader.js';
import { createMaterials, building, mergeByMaterial } from './kit/buildings.js';
import { streetLamp, powerPole, wire, tree, palm, kiosk, fruitCart, bench, bin, bollard } from './kit/street.js';

const SIGNS = [
  'بقالة الأسطى محمود', 'كافيه إسكندرية', 'مخبز الفطير', 'صيدلية النور', 'حلاق الأسطى سمير',
  'ورشة أحمد', 'سوبر ماركت النصر', 'كشري التحرير', 'عصير القصب', 'ملابس رجالي',
  'جزارة الحاج سيد', 'مكتبة الأمل', 'فول وطعمية', 'بوفيه الشعب', 'توك توك وموتوسيكلات',
];

function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/** merge every mesh of every placed group into one mesh per material */
export function mergeAll(groups) {
  const buckets = new Map();
  for (const g of groups) {
    g.updateMatrixWorld(true);
    g.traverse((n) => {
      if (!n.isMesh || Array.isArray(n.material) || !n.geometry || !n.geometry.attributes.position) return;
      const key = n.material.uuid;
      let b = buckets.get(key);
      if (!b) { b = { mat: n.material, geos: [], cast: false, receive: false }; buckets.set(key, b); }
      const geo = n.geometry.clone();
      for (const name of Object.keys(geo.attributes)) {
        if (!['position', 'normal', 'uv'].includes(name)) geo.deleteAttribute(name);
      }
      if (!geo.attributes.uv) {
        geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 2), 2));
      }
      if (!geo.index) {
        const c = geo.attributes.position.count;
        const idx = new Uint32Array(c);
        for (let i = 0; i < c; i++) idx[i] = i;
        geo.setIndex(new THREE.BufferAttribute(idx, 1));
      }
      geo.applyMatrix4(n.matrixWorld);
      b.geos.push(geo);
      b.cast = b.cast || n.castShadow;
      b.receive = b.receive || n.receiveShadow;
    });
  }
  const out = new THREE.Group();
  let meshes = 0, tris = 0;
  for (const b of buckets.values()) {
    let geo = null;
    try { geo = mergeGeometries(b.geos, false); } catch (e) { geo = null; }
    if (!geo) {
      for (const g of b.geos) { const m = new THREE.Mesh(g, b.mat); out.add(m); meshes++; }
      continue;
    }
    const m = new THREE.Mesh(geo, b.mat);
    m.castShadow = b.cast; m.receiveShadow = b.receive;
    out.add(m); meshes++;
    tris += geo.index ? geo.index.count / 3 : geo.attributes.position.count / 3;
  }
  return { group: out, meshes, tris };
}

/** footprint of an OSM polygon -> {cx, cz, w, d, rot} */
function footprint(pts) {
  let cx = 0, cz = 0;
  for (const p of pts) { cx += p[0]; cz += p[1]; }
  cx /= pts.length; cz /= pts.length;
  let bestLen = 0, rot = 0, area = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const len = Math.hypot(dx, dz);
    if (len > bestLen) { bestLen = len; rot = Math.atan2(dx, dz); }
    area += a[0] * b[1] - b[0] * a[1];
  }
  area = Math.abs(area) / 2;
  const w = Math.max(4, Math.min(26, bestLen));
  const d = Math.max(4, Math.min(24, area / Math.max(w, 1) || w * 0.8));
  return { cx, cz, w, d, rot };
}

export async function buildKitCity(scene, map, opts = {}) {
  const cx = opts.cx ?? 0, cz = opts.cz ?? 0;
  const R = opts.radius ?? 320;
  const maxBuildings = opts.maxBuildings ?? 20;
  const m = await createMaterials(material);

  // ---- pick the OSM buildings closest to the player
  const cands = [];
  for (const b of map.buildings) {
    if (!b.p || b.p.length < 3) continue;
    const f = footprint(b.p);
    const dist = Math.hypot(f.cx - cx, f.cz - cz);
    if (dist > R) continue;
    cands.push({ b, f, dist });
  }
  cands.sort((a, b) => a.dist - b.dist);
  const chosen = cands.slice(0, maxBuildings);

  const placed = [];
  const STYLE_KEYS = ['old', 'plaster', 'modern', 'brick', 'office', 'paint'];
  for (let i = 0; i < chosen.length; i++) {
    const { b, f } = chosen[i];
    const h = hash(String(b.p[0][0]) + ',' + b.p[0][1] + (b.h || ''));
    const style = STYLE_KEYS[h % STYLE_KEYS.length];
    const floors = Math.max(2, Math.min(6, Math.round(((b.h || 12) - 4) / 3.2)));
    const hasShop = (h % 100) < 55;
    const g = building(m, {
      width: f.w, depth: f.d, floors, style, seed: 7 + (h % 900),
      cols: Math.max(2, Math.min(4, Math.round(f.w / 3.6))),
      shop: hasShop ? {
        sign: SIGNS[h % SIGNS.length],
        w: Math.min(5.4, f.w * 0.5),
        offset: 0,
        signBg: (h % 3 === 0) ? '#f4f1e8' : (h % 3 === 1 ? '#1d3a5c' : '#7a1f1f'),
      } : null,
      roofProps: true,
    });
    const merged = mergeByMaterial(g);
    merged.position.set(f.cx, 0, f.cz);
    merged.rotation.y = f.rot;
    placed.push(merged);
  }

  // ---- continuous frontage: a real Alexandrian street is one unbroken row of
  //      buildings standing shoulder to shoulder on the pavement, not scattered blocks
  {
    const mains0 = (map.roads || []).filter((r) => r.w >= 9 && r.p && r.p.length > 1);
    const taken = placed.map((p) => ({ x: p.position.x, z: p.position.z, r: 7 }));
    const clash = (x, z, r) => taken.some((t) => Math.hypot(t.x - x, t.z - z) < (t.r + r) * 0.85);
    let rows = 0;
    const ROW_CAP = 55;
    for (const r of mains0) {
      if (rows >= ROW_CAP) break;
      for (let i = 0; i < r.p.length - 1 && rows < ROW_CAP; i++) {
        const a = r.p[i], b = r.p[i + 1];
        const dx = b[0] - a[0], dz = b[1] - a[1];
        const L = Math.hypot(dx, dz);
        if (L < 20) continue;
        const ux = dx / L, uz = dz / L;
        const nx = -uz, nz = ux;
        const setback = r.w / 2 + 1.2;
        for (const side of [-1, 1]) {
          let cursor = 0.5;
          while (cursor < L - 4) {
            const hh = hash(`${Math.round(a[0] + ux * cursor)},${Math.round(a[1] + uz * cursor)},${side}`);
            const w = 8.5 + (hh % 5) * 1.1;
            const d = 9 + ((hh >> 4) % 4) * 1.4;
            const px = a[0] + ux * (cursor + w / 2), pz = a[1] + uz * (cursor + w / 2);
            const bx = px + nx * (setback + d / 2) * side;
            const bz = pz + nz * (setback + d / 2) * side;
            cursor += w + 0.35;
            if (Math.hypot(bx - cx, bz - cz) > R * 0.95) continue;
            if (clash(bx, bz, w * 0.5)) continue;
            const floors = 3 + (hh % 3);
            const g2 = building(m, {
              width: w, depth: d, floors,
              cols: Math.max(2, Math.min(3, Math.round(w / 4))),
              style: STYLE_KEYS[hh % STYLE_KEYS.length],
              seed: 11 + (hh % 700),
              shop: (hh % 10) < 8 ? { sign: SIGNS[(hh >> 5) % SIGNS.length], w: Math.min(4.8, w * 0.55), offset: 0 } : null,
              roofProps: (hh % 2) === 0,
            });
            const mg = mergeByMaterial(g2);
            mg.position.set(bx, 0, bz);
            mg.rotation.y = Math.atan2(nx * side, nz * side);
            placed.push(mg);
            taken.push({ x: bx, z: bz, r: Math.max(w, d) * 0.5 });
            rows++;
          }
        }
      }
    }
    console.log('kit row buildings', rows);
  }

  // ---- gap fill: the quarter must read as ONE connected mass, not scattered blocks.
  //      Simple no-detail blocks fill every hole between the detailed frontages.
  {
    const occ = placed.map((p) => ({ x: p.position.x, z: p.position.z, r: 7.5 }));
    const roads = (map.roads || []).filter((r) => r.p && r.p.length > 1);
    const nearRoad = (x, z) => {
      for (const r of roads) {
        const rad = r.w / 2 + 8.5;
        const rr = rad * rad;
        for (let i = 0; i < r.p.length - 1; i++) {
          const a = r.p[i], b = r.p[i + 1];
          const dx = b[0] - a[0], dz = b[1] - a[1];
          const L2 = dx * dx + dz * dz;
          if (!L2) continue;
          let t = ((x - a[0]) * dx + (z - a[1]) * dz) / L2;
          t = t < 0 ? 0 : t > 1 ? 1 : t;
          const px = a[0] + dx * t, pz = a[1] + dz * t;
          if ((x - px) * (x - px) + (z - pz) * (z - pz) < rr) return true;
        }
      }
      return false;
    };
    const blocked = (x, z, r) => occ.some((o) => Math.hypot(o.x - x, o.z - z) < (o.r + r) * 0.82);
    const mat = (m.facade && (m.facade.weathered || m.facade.plaster)) || new THREE.MeshLambertMaterial({ color: 0xc4b49a });
    let filled = 0;
    const STEP = 19;
    const LIM = R * 0.93;
    for (let gx = -LIM; gx <= LIM; gx += STEP) {
      for (let gz = -LIM; gz <= LIM; gz += STEP) {
        if (filled >= 320) break;
        if (Math.hypot(gx, gz) > LIM) continue;
        const x = cx + gx + ((hash(`${Math.round(gx)},${Math.round(gz)}f`) % 7) - 3) * 0.9;
        const z = cz + gz + ((hash(`${Math.round(gz)},${Math.round(gx)}g`) % 7) - 3) * 0.9;
        const hh = hash(`${Math.round(x)},${Math.round(z)},fill`);
        const w = 11 + (hh % 6), d = 10 + ((hh >> 3) % 5);
        const r = Math.max(w, d) * 0.5;
        if (blocked(x, z, r)) continue;
        if (nearRoad(x, z)) continue;
        const floors = 3 + (hh % 3);
        const bh = floors * 3.2;
        const geo = new THREE.BoxGeometry(w, bh, d);
        const uv = geo.attributes.uv;
        for (let i = 0; i < uv.count; i++) {
          uv.setXY(i, uv.getX(i) * Math.max(1, Math.round(w / 3.5)), uv.getY(i) * Math.max(1, Math.round(bh / 3.2)));
        }
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(x, bh / 2, z);
        mesh.rotation.y = ((hh % 4) * Math.PI) / 2 + ((hh % 9) - 4) * 0.01;
        mesh.castShadow = true; mesh.receiveShadow = true;
        placed.push(mesh);
        occ.push({ x, z, r });
        filled++;
      }
    }
    console.log('gap fill blocks', filled);
  }

  // ---- street furniture along the main roads near the player
  const props = [];
  const mains = (map.roads || []).filter((r) => r.w >= 9 && r.p && r.p.length > 1);
  const poleTops = [];
  let lampCount = 0, poleCount = 0, treeCount = 0;
  for (const r of mains) {
    for (let i = 0; i < r.p.length - 1; i++) {
      const a = r.p[i], b = r.p[i + 1];
      const dx = b[0] - a[0], dz = b[1] - a[1];
      const L = Math.hypot(dx, dz);
      if (L < 24) continue;
      const ux = dx / L, uz = dz / L;
      const nx = -uz, nz = ux;
      const off = r.w / 2 + 3.2;
      const steps = Math.floor(L / 34);
      for (let k = 0; k < steps; k++) {
        const t = (k + 0.5) / steps;
        const px = a[0] + dx * t, pz = a[1] + dz * t;
        if (Math.hypot(px - cx, pz - cz) > R) continue;
        const side = (k % 2) ? 1 : -1;
        const sx = px + nx * off * side, sz = pz + nz * off * side;
        const hh = hash(`${Math.round(sx)},${Math.round(sz)}`);
        const kind = hh % 5;
        let o = null;
        if (kind === 0 && lampCount < 60) { o = streetLamp(m); lampCount++; }
        else if (kind === 1 && poleCount < 40) { o = powerPole(m); poleTops.push(new THREE.Vector3(sx, 8.4, sz)); poleCount++; }
        else if (kind === 2 && treeCount < 70) { o = tree(m, { height: 4 + (hh % 30) / 10, seed: hh % 97 }); treeCount++; }
        else if (kind === 3 && treeCount < 70) { o = palm(m, { height: 6 + (hh % 40) / 10, seed: hh % 89 }); treeCount++; }
        else if (kind === 4 && hh % 11 === 0) { o = kiosk(m); }
        if (!o) continue;
        o.position.set(sx, 0, sz);
        o.rotation.y = Math.atan2(nx * side, nz * side);
        props.push(o);
      }
    }
  }
  // power lines between consecutive poles
  const lineGroup = new THREE.Group();
  for (let i = 0; i < poleTops.length - 1; i++) {
    const a = poleTops[i], b = poleTops[i + 1];
    if (a.distanceTo(b) > 46) continue;
    for (const dy of [0, -0.35, -0.7]) {
      const l = wire(new THREE.Vector3(a.x, a.y + dy, a.z), new THREE.Vector3(b.x, b.y + dy, b.z), { sag: 0.9 });
      lineGroup.add(l);
    }
  }

  const mergedProps = mergeAll(props);
  const mergedBld = mergeAll(placed);
  const group = new THREE.Group();
  group.add(mergedBld.group);
  group.add(mergedProps.group);
  group.add(lineGroup);
  scene.add(group);

  const stats = {
    buildings: placed.length, candidates: cands.length,
    buildingMeshes: mergedBld.meshes, buildingTris: Math.round(mergedBld.tris),
    propMeshes: mergedProps.meshes, props: props.length,
    lamps: lampCount, poles: poleCount, trees: treeCount,
  };
  console.log('kit city', JSON.stringify(stats));
  return { group, stats, materials: m };
}
