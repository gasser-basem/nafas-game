// Ready-made props for the corniche: palms, street lamps, benches and parked cars.
// All models are CC-BY from Sketchfab (credited on the start page). Everything is
// either instanced or merged by material, so the whole promenade costs a handful of
// draw calls instead of one per object.
import * as THREE from 'three';
import { GLTFLoader } from './kit/vendor/three/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from './kit/vendor/three/jsm/utils/BufferGeometryUtils.js';

const PALM = './assets/models/street/palm.glb';
const LAMP = './assets/models/street/lamp.glb';
const BENCH = './assets/models/street/bench.glb';
const CARS = [
  './assets/models/vehicles/real/sedan.glb',
  './assets/models/vehicles/real/olds.glb',
  './assets/models/vehicles/real/sprinter.glb',
];
const Y = 0.53;              // top of the promenade paving

function normalize(g) {
  // merging only works when every geometry carries the same attributes
  for (const k of Object.keys(g.attributes)) {
    if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
  }
  const n = g.attributes.position.count;
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n * 2), 2));
  if (!g.index) g.setIndex(Array.from({ length: n }, (_, k) => k));
  return g;
}

function mergeByMaterial(src) {
  src.updateWorldMatrix(true, true);
  const byMat = new Map();
  src.traverse((o) => {
    if (!o.isMesh || !o.geometry) return;
    const key = o.material && o.material.uuid ? o.material.uuid : 'default';
    if (!byMat.has(key)) byMat.set(key, { mat: o.material, geos: [] });
    const g = o.geometry.clone();
    g.applyMatrix4(o.matrixWorld);
    byMat.get(key).geos.push(normalize(g));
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

// load one glb, merge it, and drop its base onto y = 0 with the centre at the origin
function loadModel(url) {
  return new Promise((res) => {
    new GLTFLoader().load(url, (g) => {
      const box = new THREE.Box3().setFromObject(g.scene);
      const size = new THREE.Vector3(); box.getSize(size);
      const c = new THREE.Vector3(); box.getCenter(c);
      const merged = mergeByMaterial(g.scene);
      for (const m of merged.children) {
        if (m.geometry) {
          m.geometry.translate(-c.x, -box.min.y, -c.z);
          m.geometry.computeBoundingSphere();
        }
      }
      res({ merged, size });
    }, undefined, () => res(null));
  });
}

function placeInstanced(scene, model, spots, targetH, y) {
  if (!model || !spots || !spots.length) return 0;
  const scale = targetH ? targetH / Math.max(model.size.y, 0.001) : 1;
  const mtx = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const axis = new THREE.Vector3(0, 1, 0);
  const p = new THREE.Vector3();
  const s = new THREE.Vector3();
  let n = 0;
  for (const src of model.merged.children) {
    const im = new THREE.InstancedMesh(src.geometry, src.material, spots.length);
    im.castShadow = true;
    im.receiveShadow = true;
    spots.forEach((sp, i) => {
      p.set(sp.x, y, sp.z);
      q.setFromAxisAngle(axis, sp.rot || 0);
      const sc = scale * (sp.s || 1);
      s.set(sc, sc, sc);
      mtx.compose(p, q, s);
      im.setMatrixAt(i, mtx);
    });
    im.instanceMatrix.needsUpdate = true;
    im.frustumCulled = false;
    scene.add(im);
    n++;
  }
  return n;
}

export async function initCornicheProps(scene, spots) {
  if (!scene || !spots) return;
  const state = { palms: 0, lamps: 0, benches: 0, cars: 0 };
  try {
    const [palm, lamp, bench] = await Promise.all([loadModel(PALM), loadModel(LAMP), loadModel(BENCH)]);
    state.palms = placeInstanced(scene, palm, spots.palms, 8.2, Y);
    state.lamps = placeInstanced(scene, lamp, spots.lamps, 6.4, Y);
    state.benches = placeInstanced(scene, bench, spots.benches, 0.95, Y);
  } catch (e) { /* a missing prop must never stop the street */ }

  // parked cars: real models, each merged to one mesh per material
  try {
    const models = (await Promise.all(CARS.map(loadModel))).filter(Boolean);
    const carSpots = (spots.cars || []).slice(0, 2);
    carSpots.forEach((sp, i) => {
      const v = models[i % models.length];
      if (!v) return;
      const root = v.merged.clone(true);
      const scale = 4.5 / Math.max(v.size.x, v.size.z, 0.001);
      root.scale.setScalar(scale);
      root.position.set(sp.x, Y, sp.z);
      root.rotation.y = sp.rot || 0;
      root.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      scene.add(root);
      state.cars++;
    });
  } catch (e) { /* same here */ }

  window.__cornicheProps = state;
  return state;
}
