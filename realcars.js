// Real parked cars from Sketchfab (CC-BY) along the street the player is on.
// The instanced traffic stays as it is (cheap, everywhere); these are the cars
// you actually walk past: a modern sedan and a 1971 Oldsmobile.
import * as THREE from 'three';
import { GLTFLoader } from './kit/vendor/three/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from './kit/vendor/three/jsm/utils/BufferGeometryUtils.js';

const MODELS = [
  './assets/models/vehicles/real/sedan.glb',
  './assets/models/vehicles/real/olds.glb',
  './assets/models/vehicles/real/sprinter.glb',
];
const COUNT = 2;
let entries = [];
let ready = false;
let pedsRef = null;
let edge = null;
let edgeLen = 0;

// one mesh per material instead of dozens of small ones: the parked cars are the
// cheapest place to win draw calls on a phone
function mergeByMaterial(src) {
  src.updateWorldMatrix(true, true);
  const byMat = new Map();
  src.traverse((o) => {
    if (!o.isMesh || !o.geometry) return;
    const key = o.material && o.material.uuid ? o.material.uuid : 'default';
    if (!byMat.has(key)) byMat.set(key, { mat: o.material, geos: [] });
    const g = o.geometry.clone();
    g.applyMatrix4(o.matrixWorld);
    if (!g.index) { const n = g.attributes.position.count; g.setIndex(Array.from({ length: n }, (_, k) => k)); }
    byMat.get(key).geos.push(g);
  });
  const out = new THREE.Group();
  for (const { mat, geos } of byMat.values()) {
    let geo = null;
    try { geo = mergeGeometries(geos, false); } catch (e) { geo = geos[0]; }
    if (!geo) continue;
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = true; m.receiveShadow = true;
    out.add(m);
  }
  return out;
}

export function initRealCars(scene, peds) {
  pedsRef = peds;
  const loader = new GLTFLoader();
  const loaded = [];
  let done = 0;
  MODELS.forEach((url, i) => {
    loader.load(url, (g) => {
      const box = new THREE.Box3().setFromObject(g.scene);
      const size = new THREE.Vector3(); box.getSize(size);
      const scale = 4.4 / Math.max(size.x, size.z, 1);
      const merged = mergeByMaterial(g.scene);
      loaded[i] = { src: merged, scale };
      if (++done === MODELS.length) build();
    }, undefined, () => { loaded[i] = null; if (++done === MODELS.length) build(); });
  });
  function build() {
    const usable = loaded.filter(Boolean);
    if (!usable.length) { window.__realcars = { loaded: false }; return; }
    for (let i = 0; i < COUNT; i++) {
      const v = usable[i % usable.length];
      const root = v.src.clone(true);
      root.scale.setScalar(v.scale);
      root.visible = false;
      scene.add(root);
      entries.push({ root, slot: i });
    }
    ready = true;
    window.__realcars = { loaded: true, variants: usable.length, count: COUNT };
  }
}

function pickEdge(car) {
  const g = pedsRef && pedsRef.graph;
  if (!g || !g.edges) return false;
  let best = null, bd = 1e9, bestT = 0;
  for (const e of g.edges) {
    if (!e || !e.pts || e.len < 50) continue;
    const a = e.pts[0], b = e.pts[e.pts.length - 1];
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const L = Math.hypot(dx, dz) || 1;
    const ux = dx / L, uz = dz / L;
    let t = (car.pos.x - a[0]) * ux + (car.pos.z - a[1]) * uz;
    t = Math.max(0, Math.min(e.len, t));
    const px = a[0] + ux * t, pz = a[1] + uz * t;
    const d = Math.hypot(px - car.pos.x, pz - car.pos.z);
    if (d < bd) { bd = d; best = e; bestT = t; }
  }
  if (!best || bd > 70) return false;
  edge = best; edgeLen = best.len;
  edge.userData = edge.userData || {};
  const a = best.pts[0], b = best.pts[best.pts.length - 1];
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const L = Math.hypot(dx, dz) || 1;
  edge.__t = bestT;
  edge.__dir = { x: dx / L, z: dz / L };
  return true;
}

function placeAt(s) {
  const pts = edge.pts;
  let d = Math.max(0, Math.min(edgeLen, s));
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (d <= L || i === pts.length - 2) {
      const k = L ? d / L : 0;
      return { x: a[0] + (b[0] - a[0]) * k, z: a[1] + (b[1] - a[1]) * k };
    }
    d -= L;
  }
  return { x: pts[0][0], z: pts[0][1] };
}

export function updateRealCars(dt, car) {
  if (!ready || !car) return;
  if (!edge || Math.hypot(car.pos.x - placeAt(edge.__t || 0).x, car.pos.z - placeAt(edge.__t || 0).z) > 80) {
    if (!pickEdge(car)) { for (const e of entries) e.root.visible = false; return; }
  }
  const d = edge.__dir;
  for (const e of entries) {
    const s = Math.max(4, Math.min(edgeLen - 4, (edge.__t || 0) + 14 + e.slot * 11));
    const p = placeAt(s);
    e.root.visible = true;
    e.root.position.set(p.x + -d.z * 5.6, 0, p.z + d.x * 5.6);
    e.root.rotation.y = Math.atan2(d.x, d.z);
  }
}
