// Street props from the CC0 pack: merged to one geometry each, placed as instances.
import * as THREE from 'three';
import { GLTFLoader } from './kit/vendor/three/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from './kit/vendor/three/jsm/utils/BufferGeometryUtils.js';

const BASE = 'assets/models/props/';
const BASE2 = 'assets/models/props2/';

export const PROPS = [
  ['lamp', BASE + 'street_lamp_01.glb', 1.0],
  ['lamp2', BASE + 'light-curved.glb', 1.0],
  // the hydrant model is 5.5 MB and its fetch kept failing on the live build: dropped
  ['crate', BASE2 + 'plastic_crate_01.glb', 0.6],
  ['wood', BASE2 + 'wooden_crate_01.glb', 0.6],
  ['barrel', BASE2 + 'Barrel_01.glb', 0.6],
  ['bench', BASE + 'bench.glb', 0.55],
  ['tyre', BASE + 'old_tyre.glb', 0.5],
  ['barrier', BASE + 'construction-barrier.glb', 0.5],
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

export async function loadProps(onStep) {
  const loader = new GLTFLoader();
  const out = [];
  for (let i = 0; i < PROPS.length; i++) {
    const [name, url, scale] = PROPS[i];
    try {
      const gltf = await loader.loadAsync(url);
      const geometry = bake(gltf.scene);
      if (geometry) out.push({ name, scale, geometry });
    } catch (e) {
      console.warn('prop failed', name, e && e.message);
    }
    if (onStep) onStep(i + 1, PROPS.length);
  }
  return out;
}
