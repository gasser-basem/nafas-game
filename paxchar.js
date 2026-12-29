/**
 * paxchar.js — the one place the game asks for a person.
 * Uses the photoreal billboard pack (alpha PNG cut-outs that turn to face the
 * camera). Gameplay code only sees makeCharacter(kind, pose) and the returned
 * { root, setPose, walk, setFacing, update }.
 */
import * as THREE from 'three';
import { HEIGHTS, blobShadow } from './paxb/loader.js';

const BASE = './paxb/assets/passengers/';
const CANVAS_FILL = 720 / 768;
const KINDS = Object.keys(HEIGHTS);
const POSES = ['idle', 'walk', 'sit'];

const texCache = new Map();
let texLoader = null;
let ready = false;

function tex(kind, pose) {
  const key = `${kind}_${pose}`;
  if (!texCache.has(key)) {
    texLoader ||= new THREE.TextureLoader();
    const t = texLoader.load(`${BASE}${key}.png`);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    texCache.set(key, t);
  }
  return texCache.get(key);
}

const matCache = new Map();
function mat(kind, pose) {
  const key = `${kind}_${pose}`;
  if (!matCache.has(key)) {
    matCache.set(key, new THREE.MeshBasicMaterial({
      map: tex(kind, pose), transparent: true, alphaTest: 0.35,
      side: THREE.DoubleSide, depthWrite: true,
    }));
  }
  return matCache.get(key);
}

export async function initPassengers() {
  if (ready) return true;
  await Promise.all(KINDS.flatMap((k) => POSES.map((p) => new Promise((res) => {
    const t = tex(k, p);
    if (t.image && t.image.width) return res();
    t.onLoad = () => res();
    setTimeout(res, 4000);
  }))));
  ready = true;
  return true;
}
export const passengersReady = () => ready;

export function pickKind(seed = 0) {
  const h = Math.abs(Math.round(seed * 7919)) % 100;
  if (h < 20) return 'youth';
  if (h < 40) return 'woman';
  if (h < 58) return 'elder';
  if (h < 74) return 'student';
  if (h < 90) return 'worker';
  return 'child';
}

export function makeCharacter(kind, pose = 'idle') {
  const k = HEIGHTS[kind] ? kind : 'youth';
  const h = HEIGHTS[k] / CANVAS_FILL;
  const root = new THREE.Group();
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(h, h), mat(k, pose));
  mesh.position.y = h / 2;
  mesh.castShadow = false; mesh.receiveShadow = false;
  root.add(mesh);
  const blob = blobShadow(Math.max(0.55, h * 0.34));
  root.add(blob);
  let facing = 1;
  const setPose = (p) => { if (POSES.includes(p)) mesh.material = mat(k, p); };
  setPose(pose);
  const update = (camera) => {
    if (!camera) return;
    const dx = camera.position.x - root.position.x;
    const dz = camera.position.z - root.position.z;
    mesh.rotation.y = Math.atan2(dx, dz);
    mesh.scale.x = facing;
  };
  const setFacing = (d) => { facing = d < 0 ? -1 : 1; mesh.scale.x = facing; };
  const walk = (seconds) => {
    setPose('walk');
    mesh.scale.x = Math.floor(seconds * 7) % 2 ? -facing : facing;
  };
  return { root, mesh, setPose, walk, update, setFacing, kind: k, height: HEIGHTS[k] };
}

export { KINDS, HEIGHTS };
