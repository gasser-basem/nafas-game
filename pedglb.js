// Real animated pedestrians close to the camera.
// The instanced box crowd still fills the whole city cheaply; this layer puts
// proper rigged humans (CC-BY, Sketchfab: Nilda / Ankit / Jane + grab3d man)
// on the sidewalks around the player, where you can actually see them.
import * as THREE from 'three';
import { GLTFLoader } from './kit/vendor/three/jsm/loaders/GLTFLoader.js';
import { clone as skClone } from './kit/vendor/three/jsm/utils/SkeletonUtils.js';

const MAX = 4;
const VARIANTS = [
  './assets/models/people/nilda.glb',
  './assets/models/people/ankit.glb',
  './assets/models/people/jane.glb',
  './assets/models/people/man-lite.glb',
];

let entries = [];
let ready = false;
let pedsRef = null;
let edge = null;
let edgeLen = 0;
let edgeDir = { x: 0, z: 1 };
let baseS = 0;

export function initPedGlb(scene, peds) {
  pedsRef = peds;
  const loader = new GLTFLoader();
  const loaded = [];
  let done = 0;
  VARIANTS.forEach((url, vi) => {
    loader.load(url, (g) => {
      const box = new THREE.Box3().setFromObject(g.scene);
      const h = (box.max.y - box.min.y) || 1.8;
      const clip = g.animations.find((c) => /walk/i.test(c.name)) || g.animations.find((c) => /idle/i.test(c.name)) || g.animations[0];
      loaded[vi] = { src: g.scene, scale: 1.75 / h, clip };
      if (++done === VARIANTS.length) build();
    }, undefined, () => { loaded[vi] = null; if (++done === VARIANTS.length) build(); });
  });

  function build() {
    const usable = loaded.filter(Boolean);
    if (!usable.length) { window.__pedglb = { loaded: false }; return; }
    for (let i = 0; i < MAX; i++) {
      const v = usable[i % usable.length];
      const root = skClone(v.src);
      root.scale.setScalar(v.scale);
      root.visible = false;
      root.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; } });
      scene.add(root);
      const mixer = new THREE.AnimationMixer(root);
      if (v.clip) mixer.clipAction(v.clip).play();
      entries.push({ root, mixer, s: i * 6.5, side: i % 2 ? 1 : -1, speed: 1.0 + (i % 3) * 0.25 });
    }
    ready = true;
    window.__pedglb = { loaded: true, variants: usable.length, max: MAX };
  }
}

function pickEdge(car) {
  const g = pedsRef && pedsRef.graph;
  if (!g || !g.edges) return false;
  let best = null, bd = 1e9, bestT = 0;
  for (const e of g.edges) {
    if (!e || !e.pts || e.len < 40) continue;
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
  if (!best || bd > 90) return false;
  edge = best; edgeLen = best.len; baseS = bestT;
  const a = best.pts[0], b = best.pts[best.pts.length - 1];
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const L = Math.hypot(dx, dz) || 1;
  edgeDir = { x: dx / L, z: dz / L };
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

export function updatePedGlb(dt, car) {
  if (!ready || !car) return;
  if (!edge || Math.hypot(car.pos.x - placeAt(baseS).x, car.pos.z - placeAt(baseS).z) > 70) {
    if (!pickEdge(car)) { for (const e of entries) e.root.visible = false; return; }
  }
  for (const e of entries) {
    e.s += e.speed * dt;
    if (e.s > edgeLen - 2) e.s = 2;
    const p = placeAt(e.s);
    e.root.visible = true;
    e.root.position.set(p.x + -edgeDir.z * e.side * 4.2, 0, p.z + edgeDir.x * e.side * 4.2);
    e.root.rotation.y = Math.atan2(edgeDir.x, edgeDir.z) + (e.side > 0 ? 0 : Math.PI);
    e.mixer.update(dt);
  }
  if (window.__pedglb) window.__pedglb.shown = entries.length;
}
