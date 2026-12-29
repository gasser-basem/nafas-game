/**
 * Photoreal passenger billboards for the mikrobus game
 * ---------------------------------------------------
 * Six Alexandria characters as alpha-cut PNG cut-outs. Each one is a single
 * upright plane that turns to face the camera, so it reads as a person from
 * every angle without a 3D model. The API is the same as the low-poly pack:
 *
 *   const p = await spawnPassenger('elder', 'idle');
 *   scene.add(p.root);
 *   p.update(camera);          // every frame: turn towards the camera
 *   p.walk(elapsedSeconds);    // walk / mirrored walk at 7 steps a second
 *   p.setPose('sit');          // idle | walk | sit
 *
 * The walk frame is mirrored horizontally to make the second step, which keeps
 * one texture per pose instead of two.
 */

import * as THREE from 'three';

const BASE = new URL('./assets/passengers/', import.meta.url);

/** Real heights in metres, so a billboard lines up with doors and seats. */
export const HEIGHTS = {
  elder: 1.66, youth: 1.78, woman: 1.58, child: 1.12, student: 1.70, worker: 1.74,
};

/** The person fills 720 of the 768 px canvas, so the plane is a little taller. */
const CANVAS_FILL = 720 / 768;

const textures = new Map();
let loader = null;

function texture(kind, pose) {
  const key = `${kind}_${pose}`;
  if (textures.has(key)) return textures.get(key);
  loader ||= new THREE.TextureLoader();
  const tex = loader.load(new URL(`${key}.png`, BASE).href);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  textures.set(key, tex);
  return tex;
}

let blobTex = null;
/** Soft round shadow under a billboard: a plane shadow looks like a smear. */
export function blobShadow(size = 0.8, opacity = 0.42) {
  if (!blobTex) {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const ctx = c.getContext('2d');
    const grd = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
    grd.addColorStop(0, 'rgba(0,0,0,0.85)');
    grd.addColorStop(0.55, 'rgba(0,0,0,0.45)');
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grd;
    ctx.fillRect(0, 0, 128, 128);
    blobTex = new THREE.CanvasTexture(c);
  }
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(size, size * 0.6),
    new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, opacity, depthWrite: false })
  );
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.012;
  m.renderOrder = 1;
  return m;
}

function material(kind, pose) {
  return new THREE.MeshBasicMaterial({
    map: texture(kind, pose),
    transparent: true,
    alphaTest: 0.35,
    side: THREE.DoubleSide,
    depthWrite: true,
    toneMapped: true,
  });
}

/** Preload every cut-out so the first passenger does not pop in. */
export async function loadPassengers() {
  const kinds = Object.keys(HEIGHTS);
  const poses = ['idle', 'walk', 'sit'];
  await Promise.all(kinds.flatMap((k) => poses.map((p) => new Promise((res) => {
    const t = texture(k, p);
    if (t.image && t.image.width) return res();
    t.onLoad = () => res();
    setTimeout(res, 4000);
  }))));
  return textures;
}

/**
 * Put one passenger in the scene.
 * @param {string} kind  elder | youth | woman | child | student | worker
 * @param {string} pose  idle | walk | sit
 */
export async function spawnPassenger(kind = 'youth', pose = 'idle') {
  const k = HEIGHTS[kind] ? kind : 'youth';
  const h = HEIGHTS[k] / CANVAS_FILL;      // plane height in metres
  const mats = {
    idle: material(k, 'idle'),
    walk: material(k, 'walk'),
    sit: material(k, 'sit'),
  };
  const geo = new THREE.PlaneGeometry(h, h);
  const mesh = new THREE.Mesh(geo, mats.idle);
  // a flat cut-out cannot cast a believable shadow: use a blob instead
  mesh.castShadow = false;
  mesh.receiveShadow = false;

  const root = new THREE.Group();
  root.name = `passenger_${k}`;
  mesh.position.y = h / 2;                  // feet at the group origin
  root.add(mesh);
  root.add(blobShadow(Math.max(0.55, h * 0.34)));

  let facing = 1;
  let current = pose;

  const setPose = (p) => {
    if (!mats[p]) return;
    current = p;
    mesh.material = mats[p];
    mesh.visible = true;
  };
  setPose(pose);

  /** Turn the plane towards the camera, keeping the person upright. */
  const update = (camera) => {
    const dx = camera.position.x - root.position.x;
    const dz = camera.position.z - root.position.z;
    mesh.rotation.y = Math.atan2(dx, dz);
    mesh.scale.x = facing;
  };

  /** 1 faces the walk direction to the sprite's right, -1 mirrors it. */
  const setFacing = (dir) => { facing = dir < 0 ? -1 : 1; };

  /** Alternate the walk frame and its mirror at 7 steps a second. */
  const walk = (seconds) => {
    setPose('walk');
    const step = Math.floor(seconds * 7) % 2;
    mesh.scale.x = step ? -facing : facing;
  };

  return { root, mesh, setPose, walk, update, setFacing, kind: k, height: HEIGHTS[k] };
}
