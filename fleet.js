// Street fleet: the asset agent's GLB cars, merged to one geometry per model so a
// whole street of traffic costs one draw call per car type instead of 88.
import * as THREE from 'three';
import { GLTFLoader } from './kit/vendor/three/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from './kit/vendor/three/jsm/utils/BufferGeometryUtils.js';

const BASE = 'assets/models/vehicles/assets/';

// weight = how often this shape shows up. Alexandria is mostly minibuses.
export const FLEET = [
  ['minibus_striped', 30],
  ['minibus_worn', 18],
  ['minibus_private', 12],
  ['minibus_blue', 8],
  ['minibus_red', 6],
  ['hatchback_white', 8],
  ['hatchback_grey', 6],
  ['sedan_white', 6],
  ['sedan_blue', 3],
  ['sedan_red', 2],
  ['tuktuk_blue', 1],
  ['tuktuk_green', 1],
];

function bake(root) {
  root.updateMatrixWorld(true);
  const geos = [];
  root.traverse((o) => {
    if (!o.isMesh || !o.geometry) return;
    let g = o.geometry.clone();
    if (g.index) g = g.toNonIndexed();
    for (const k of Object.keys(g.attributes)) {
      if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    }
    if (!g.attributes.normal) g.computeVertexNormals();
    g.applyMatrix4(o.matrixWorld);
    const c = (o.material && o.material.color) ? o.material.color : new THREE.Color(0xffffff);
    const n = g.attributes.position.count;
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geos.push(g);
  });
  if (!geos.length) return null;
  const merged = mergeGeometries(geos, false);
  for (const g of geos) g.dispose();
  merged.computeBoundingSphere();
  return merged;
}

export async function loadFleet(onStep) {
  const loader = new GLTFLoader();
  const out = [];
  for (let i = 0; i < FLEET.length; i++) {
    const [name, weight] = FLEET[i];
    try {
      const gltf = await loader.loadAsync(BASE + name + '.glb');
      const geometry = bake(gltf.scene);
      if (geometry) out.push({ name, weight, geometry });
    } catch (e) {
      console.warn('fleet: could not load', name, e && e.message);
    }
    if (onStep) onStep(i + 1, FLEET.length);
  }
  return out;
}
