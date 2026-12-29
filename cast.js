/**
 * cast.js — real people on the pavements (Rocketbox street cast, MIT).
 * Each person walks their pavement run, turns at the ends, and stops to wave
 * when the minibus pulls up next to them.
 */
import * as THREE from 'three';

const CAST = [
  { f: 'Male_Adult_19', h: 1.74 },
  { f: 'Female_Adult_06', h: 1.62 },
  { f: 'Male_Adult_08', h: 1.75 },
  { f: 'Female_Adult_16', h: 1.63 },
  { f: 'Male_Adult_21', h: 1.70 },
  { f: 'Male_Adult_09', h: 1.73 },
  { f: 'Construction_Male_02', h: 1.72 },
  { f: 'Female_Adult_05', h: 1.66 },
  { f: 'Male_Adult_12', h: 1.76 },
  { f: 'Male_Child_01', h: 1.22 },
  { f: 'Male_Child_02', h: 1.18 },
  { f: 'Construction_Male_05', h: 1.72 },
];

export async function createStreetCast({ scene, segs, nearX, nearZ, count = 10 }) {
  if (!segs || !segs.length) return null;
  const { GLTFLoader } = await import('./kit/vendor/three/jsm/loaders/GLTFLoader.js');
  const gl = new GLTFLoader();
  const BASE = './assets/cast/';
  let anim = null;
  try { anim = await gl.loadAsync(BASE + 'animations_bip01.glb'); } catch (e) { console.warn('cast anims failed', e && e.message); return null; }
  const clips = anim.animations || [];
  const clipOf = (n) => clips.find((c) => c.name === n) || null;
  const walkClip = clipOf('walk'), idleClip = clipOf('idle'), waveClip = clipOf('wave');

  // pavement runs near the player
  const runs = [];
  for (const s of segs) {
    const A = s._a2, B = s._b2;
    if (!A || !B) continue;
    const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
    if (L < 28) continue;
    const d = Math.hypot((A[0] + B[0]) / 2 - nearX, (A[1] + B[1]) / 2 - nearZ);
    if (d > 300) continue;
    runs.push({ s, A, B, L, d });
  }
  if (!runs.length) return null;
  runs.sort((a, b) => a.d - b.d);
  runs.length = Math.min(runs.length, 18);

  const people = [];
  const list = CAST.slice(0, Math.max(1, count));
  for (let i = 0; i < list.length; i++) {
    const sp = runs[i % runs.length];
    let g = null;
    try { g = await gl.loadAsync(BASE + list[i].f + '.glb'); } catch (e) { continue; }
    const root = g.scene;
    root.traverse((n) => {
      if (n.isMesh || n.isSkinnedMesh) { n.frustumCulled = false; n.castShadow = false; n.receiveShadow = false; }
    });
    let box = new THREE.Box3().setFromObject(root);
    const hh = Math.max(0.4, box.max.y - box.min.y);
    root.scale.setScalar(list[i].h / hh);
    box = new THREE.Box3().setFromObject(root);
    root.position.y = -box.min.y;
    const holder = new THREE.Group();
    holder.add(root);
    scene.add(holder);

    const mixer = new THREE.AnimationMixer(root);
    const act = {};
    const mk = (k, c) => { if (!c) return; const a = mixer.clipAction(c); a.play(); a.setEffectiveWeight(k === 'walk' ? 1 : 0); act[k] = a; };
    mk('walk', walkClip); mk('idle', idleClip); mk('wave', waveClip);

    const ux = (sp.B[0] - sp.A[0]) / sp.L, uz = (sp.B[1] - sp.A[1]) / sp.L;
    const side = i % 2 ? 1 : -1;
    const off = side * (sp.s.w / 2 + 1.5 + (i % 3) * 0.4);
    people.push({
      holder, mixer, act, state: 'walk', w: { walk: 1, idle: 0, wave: 0 },
      run: sp, ux, uz, px: -uz, pz: ux, off,
      t: 8 + Math.random() * Math.max(4, sp.L - 16),
      dir: Math.random() < 0.5 ? 1 : -1,
      speed: 1.0 + Math.random() * 0.4,
      waveT: 0,
    });
  }
  if (!people.length) return null;

  const api = {
    count: people.length,
    update(dt, car) {
      const d2 = Math.min(0.06, dt);
      for (const p of people) {
        const R = p.run;
        // does the minibus want this person?
        if (car && car.pos) {
          const dx = car.pos.x - p.holder.position.x, dz = car.pos.z - p.holder.position.z;
          const d = Math.hypot(dx, dz);
          if (d < 15 && Math.abs(car.speed || 0) < 9) { p.waveT = 3.2; p.faceX = dx; p.faceZ = dz; }
        }
        let want = 'walk';
        if (p.waveT > 0) { p.waveT -= d2; want = 'wave'; }
        p.state = want;

        if (p.state === 'walk') {
          p.t += p.dir * p.speed * d2;
          if (p.t > R.L - 5) { p.t = R.L - 5; p.dir = -1; }
          if (p.t < 5) { p.t = 5; p.dir = 1; }
        }
        const x = R.A[0] + p.ux * p.t + p.px * p.off;
        const z = R.A[1] + p.uz * p.t + p.pz * p.off;
        p.holder.position.set(x, 0.26, z);
        if (p.state === 'wave' && p.faceX !== undefined) {
          p.holder.rotation.y = Math.atan2(p.faceX, p.faceZ);
        } else {
          p.holder.rotation.y = Math.atan2(p.ux * p.dir, p.uz * p.dir);
        }

        // blend the three clips
        for (const k of ['walk', 'idle', 'wave']) {
          const target = k === p.state ? 1 : 0;
          p.w[k] += (target - p.w[k]) * Math.min(1, d2 * 7);
          if (p.act[k]) p.act[k].setEffectiveWeight(p.w[k]);
        }
        p.mixer.update(d2 * (p.state === 'walk' ? p.speed / 1.2 : 1));
      }
    },
  };
  window.__cast = api;
  return api;
}
