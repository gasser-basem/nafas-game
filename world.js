import * as THREE from 'three';

// ---------------------------------------------------------------------------
//  إسكندرية الحقيقية — الطرق والمباني من OpenStreetMap (ODbL)
//  البيانات: openstreetmap.org — © OpenStreetMap contributors
// ---------------------------------------------------------------------------

export const CLIP = { x0: -2200, x1: 2300, z0: -2600, z1: 2300 };

const ROAD_Y = {
  motorway: 0.11, trunk: 0.105, primary: 0.10, secondary: 0.09,
  tertiary: 0.08, residential: 0.07, unclassified: 0.065, living_street: 0.06, pedestrian: 0.055,
};

const PALETTE = [
  0xb08a63, 0xa87d5a, 0xc09a72, 0x9e7a5c, 0xb59473, 0xc4a684,
  0xa9a08c, 0x8f7a62, 0xc9b391, 0xb98f68, 0xa17d5e, 0xbd9a74,
  0x96785c, 0xc8a97f, 0xb3a48c, 0xa8855f, 0xcfae86, 0x9c8570,
  0xdcc9a4, 0xe6dcc6,
];

function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0) / 4294967296;
}

// ---------------------------------------------------------------------------
class MeshBuilder {
  constructor() { this.pos = []; this.col = []; this.nrm = []; this.idx = []; this.uv = []; }
  quad(a, b, c, d, color, uvs) {
    const base = this.pos.length / 3;
    for (const p of [a, b, c, d]) this.pos.push(p[0], p[1], p[2]);
    if (uvs) for (const u of uvs) this.uv.push(u[0], u[1]);
    else for (let i = 0; i < 4; i++) this.uv.push(0, 0);
    const col = new THREE.Color(color);
    for (let i = 0; i < 4; i++) this.col.push(col.r, col.g, col.b);
    // normal
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const L = Math.hypot(nx, ny, nz) || 1;
    nx /= L; ny /= L; nz /= L;
    for (let i = 0; i < 4; i++) this.nrm.push(nx, ny, nz);
    this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  tri(a, b, c, color, uvs) {
    const base = this.pos.length / 3;
    for (const p of [a, b, c]) this.pos.push(p[0], p[1], p[2]);
    if (uvs) for (const u of uvs) this.uv.push(u[0], u[1]);
    else for (let i = 0; i < 3; i++) this.uv.push(0, 0);
    const col = new THREE.Color(color);
    for (let i = 0; i < 3; i++) this.col.push(col.r, col.g, col.b);
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const L = Math.hypot(nx, ny, nz) || 1;
    for (let i = 0; i < 3; i++) this.nrm.push(nx / L, ny / L, nz / L);
    this.idx.push(base, base + 1, base + 2);
  }
  build(mat) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    if (this.uv.length) g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.idx);
    const m = new THREE.Mesh(g, mat);
    m.frustumCulled = false;
    return m;
  }
}

// ribbon (strip) along a polyline
function ribbon(mb, pts, width, y, color) {
  const n = pts.length;
  if (n < 2) return;
  const hw = width / 2;
  const left = [], right = [];
  for (let i = 0; i < n; i++) {
    const p = pts[i];
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(n - 1, i + 1)];
    let dx = b[0] - a[0], dz = b[1] - a[1];
    const L = Math.hypot(dx, dz) || 1;
    dx /= L; dz /= L;
    const nx = -dz, nz = dx;
    left.push([p[0] + nx * hw, y, p[1] + nz * hw]);
    right.push([p[0] - nx * hw, y, p[1] - nz * hw]);
  }
  for (let i = 0; i < n - 1; i++) {
    mb.quad(left[i], left[i + 1], right[i + 1], right[i], color);
  }
}

// ---------------------------------------------------------------------------
// a sky worth looking at: deep blue overhead, pale warm horizon, and soft cumulus
// that sit above the rooftops. Painted once at boot into a 1024 x 512 canvas.
function skyTexture() {
  const cv = document.createElement('canvas');
  cv.width = 1024; cv.height = 512;
  const c = cv.getContext('2d');
  // ACES tone mapping lifts and desaturates anything bright, so the dome is painted
  // deeper and more saturated than the sky should look on screen
  const g = c.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0.00, '#0b3a72');
  g.addColorStop(0.26, '#155196');
  g.addColorStop(0.44, '#2d76b4');
  g.addColorStop(0.505, '#6fa2c4');
  g.addColorStop(0.535, '#d9c9a8');
  g.addColorStop(0.58, '#b9a184');
  g.addColorStop(1.00, '#7d7264');
  c.fillStyle = g;
  c.fillRect(0, 0, 1024, 512);
  // cumulus: clusters of soft blobs, brighter on top, greyer underneath
  let seed = 7;
  const rnd = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
  const puff = (x, y, r, a, col) => {
    const rg = c.createRadialGradient(x, y, r * 0.15, x, y, r);
    rg.addColorStop(0, 'rgba(' + col + ',' + a + ')');
    rg.addColorStop(0.55, 'rgba(' + col + ',' + (a * 0.55) + ')');
    rg.addColorStop(1, 'rgba(' + col + ',0)');
    c.fillStyle = rg;
    c.beginPath(); c.arc(x, y, r, 0, 6.2832); c.fill();
  };
  for (let i = 0; i < 15; i++) {
    const cx = rnd() * 1024;
    const cy = 26 + rnd() * 150;
    const scale = 0.55 + rnd() * 1.1;
    const n = 4 + Math.floor(rnd() * 4);
    for (let k = 0; k < n; k++) {
      const dx = (rnd() - 0.5) * 110 * scale;
      const dy = (rnd() - 0.5) * 26 * scale;
      const r = (18 + rnd() * 30) * scale;
      puff(cx + dx, cy + dy + r * 0.3, r, 0.16, '196,204,214');
      puff(cx + dx, cy + dy, r * 0.9, 0.30, '255,255,252');
    }
  }
  // a haze band right on the horizon so the city does not end in a hard line
  const hz = c.createLinearGradient(0, 246, 0, 300);
  hz.addColorStop(0, 'rgba(255,238,204,0)');
  hz.addColorStop(0.5, 'rgba(255,236,198,0.35)');
  hz.addColorStop(1, 'rgba(232,214,186,0)');
  c.fillStyle = hz;
  c.fillRect(0, 246, 1024, 54);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

function worldUVs(geo, tile) {
  const pos = geo.attributes.position;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    uv[i * 2] = pos.getX(i) / tile;
    uv[i * 2 + 1] = pos.getZ(i) / tile;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}

export function buildWorld(scene, map, opts = {}) {
  const skip = opts.skip || null;
  const inSkip = (x, z) => !!skip && Math.hypot(x - skip.x, z - skip.z) < skip.r;
  const root = new THREE.Group();
  scene.add(root);

  // ---- sky: a painted dome with real clouds, cheap enough for a phone
  const skyGeo = new THREE.SphereGeometry(900, 32, 20);
  {
    const pos = skyGeo.attributes.position;
    const cols = new Float32Array(pos.count * 3).fill(1);
    skyGeo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  }
  const sky = new THREE.Mesh(skyGeo, new THREE.MeshBasicMaterial({ vertexColors: true, map: skyTexture(), side: THREE.BackSide, fog: false, depthWrite: false }));
  sky.renderOrder = -1;
  scene.add(sky);

  // ---- ground
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(16000, 16000), new THREE.MeshLambertMaterial({ color: 0x55585c, map: groundTexture(), polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, -0.35, 0);
  ground.receiveShadow = true;
  root.add(ground);

  // ---- land probe: which side of the coast has buildings
  const landCells = new Set();
  for (const b of map.buildings) {
    let cx = 0, cz = 0;
    for (const p of b.p) { cx += p[0]; cz += p[1]; }
    cx /= b.p.length; cz /= b.p.length;
    landCells.add(`${Math.round(cx / 60)}_${Math.round(cz / 60)}`);
  }
  const isLand = (x, z) => {
    const gx = Math.round(x / 60), gz = Math.round(z / 60);
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      if (landCells.has(`${gx + dx}_${gz + dz}`)) return true;
    }
    return false;
  };

  // ---- sea (strip that follows the real coastline)
  const seaMB = new MeshBuilder();
  const coast = map.coast.filter((c) => c.t === 'coastline');
  let minCoastZ = 1e9;
  for (const c of coast) {
    for (const p of c.p) {
      if (p[0] > CLIP.x0 - 200 && p[0] < CLIP.x1 + 200) minCoastZ = Math.min(minCoastZ, p[1]);
    }
  }
  for (const c of coast) {
    const pts = c.p;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      if (Math.max(a[0], b[0]) < CLIP.x0 - 400 || Math.min(a[0], b[0]) > CLIP.x1 + 400) continue;
      let dx = b[0] - a[0], dz = b[1] - a[1];
      const L = Math.hypot(dx, dz) || 1;
      dx /= L; dz /= L;
      let nx = -dz, nz = dx;
      const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
      // pick the side without buildings = the water side
      if (isLand(mx + nx * 55, mz + nz * 55)) { nx = -nx; nz = -nz; }
      const FAR = 900, MID = 160;
      // the strip has to follow the normal of this segment, not a fixed -z
      const aM = [a[0] + nx * MID, 0.02, a[1] + nz * MID];
      const bM = [b[0] + nx * MID, 0.02, b[1] + nz * MID];
      const a2 = [a[0] + nx * FAR, 0.02, a[1] + nz * FAR];
      const b2 = [b[0] + nx * FAR, 0.02, b[1] + nz * FAR];
      seaMB.quad([a[0], 0.02, a[1]], [b[0], 0.02, b[1]], bM, aM, 0x3f9fc0);
      seaMB.quad(aM, bM, b2, a2, 0x1f5f80);
    }
  }
  const seaMat = new THREE.MeshBasicMaterial({ color: 0x3f9fc0, vertexColors: false, side: THREE.DoubleSide });
  const seaMesh = seaMB.build(seaMat);
  seaMesh.visible = false;
  root.add(seaMesh);
  const openSea = new THREE.Mesh(new THREE.PlaneGeometry(14000, 7000), new THREE.MeshLambertMaterial({ color: 0x2478a0 }));
  openSea.rotation.x = -Math.PI / 2;
  openSea.visible = false;
  openSea.position.set(0, 0.003, minCoastZ - 3400);
  root.add(openSea);

  // foam along the coast
  const foamMB = new MeshBuilder();
  for (const c of coast) {
    const pts = c.p;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      if (Math.max(a[0], b[0]) < CLIP.x0 - 200 || Math.min(a[0], b[0]) > CLIP.x1 + 200) continue;
      ribbon(foamMB, [a, b], 5, 0.035, 0xd8f0f5);
    }
  }
  root.add(foamMB.build(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.65 })));

  // ---- roads + sidewalks
  const sideMB = new MeshBuilder();
  const roadMB = new MeshBuilder();
  const visible = map.roads.filter((r) => {
    let inArea = false;
    for (const p of r.p) {
      if (p[0] > CLIP.x0 && p[0] < CLIP.x1 && p[1] > CLIP.z0 && p[1] < CLIP.z1) { inArea = true; break; }
    }
    return inArea;
  });

  const order = ['pedestrian', 'living_street', 'unclassified', 'residential', 'tertiary', 'secondary', 'primary', 'trunk', 'motorway'];
  visible.sort((a, b) => order.indexOf(a.c) - order.indexOf(b.c));
  for (const r of visible) {
    const pts = r.p.filter((p) => p[0] > CLIP.x0 - 60 && p[0] < CLIP.x1 + 60 && p[1] > CLIP.z0 - 60 && p[1] < CLIP.z1 + 60);
    if (pts.length < 2) continue;
    const y = ROAD_Y[r.c] ?? 0.07;
    const shade = 0.92 + hashStr(r.n + r.p.length + pts[0][0]) * 0.16;
    const col = new THREE.Color(0x4a4b52).multiplyScalar(shade).getHex();
    ribbon(sideMB, pts, r.w + 5.5, 0.035, 0xc3bba9);
    ribbon(roadMB, pts, r.w, y, col);
  }
  const mats = opts.mats || {};
  const sideMat = mats.pavement || new THREE.MeshLambertMaterial({ vertexColors: true });
  const roadMat = mats.asphalt || new THREE.MeshLambertMaterial({ vertexColors: true });
  sideMat.vertexColors = true;
  roadMat.vertexColors = true;
  const sideMesh = sideMB.build(sideMat);
  if (mats.pavement) worldUVs(sideMesh.geometry, 3.0);
  sideMesh.receiveShadow = true;
  root.add(sideMesh);
  const roadMesh = roadMB.build(roadMat);
  if (mats.asphalt) worldUVs(roadMesh.geometry, 6.0);
  roadMesh.receiveShadow = true;
  root.add(roadMesh);

  // ---- street lamps along the bigger roads
  {
    const N = 900;
    const poleGeo = new THREE.CylinderGeometry(0.12, 0.16, 8.2, 5);
    const armGeo = new THREE.BoxGeometry(1.8, 0.16, 0.16);
    const headGeo = new THREE.BoxGeometry(0.9, 0.16, 0.42);
    const poleMat = new THREE.MeshLambertMaterial({ color: 0x5f6a72 });
    const headMat = new THREE.MeshBasicMaterial({ color: 0xfff0c0 });
    const poles = new THREE.InstancedMesh(poleGeo, poleMat, N);
    const arms = new THREE.InstancedMesh(armGeo, poleMat, N);
    const heads = new THREE.InstancedMesh(headGeo, headMat, N);
    const o = new THREE.Object3D();
    let n = 0;
    for (const r of visible) {
      if (r.w < 9 || n >= N) continue;
      for (let i = 0; i < r.p.length - 1 && n < N; i++) {
        const a = r.p[i], b = r.p[i + 1];
        const dx = b[0] - a[0], dz = b[1] - a[1];
        const L = Math.hypot(dx, dz);
        if (L < 30) continue;
        const ux = dx / L, uz = dz / L;
        const side = (i % 2 === 0) ? 1 : -1;
        const off = r.w / 2 + 1.1;
        for (let t = 18; t < L - 12 && n < N; t += 44) {
          const x = a[0] + ux * t - uz * off * side;
          const z = a[1] + uz * t + ux * off * side;
          if (x < CLIP.x0 || x > CLIP.x1 || z < CLIP.z0 || z > CLIP.z1) continue;
          const ry = Math.atan2(ux, uz);
          o.position.set(x, 4.1, z); o.rotation.set(0, ry, 0); o.scale.set(1, 1, 1); o.updateMatrix();
          poles.setMatrixAt(n, o.matrix);
          o.position.set(x - uz * -0.9 * side, 8.1, z + ux * -0.9 * side); o.rotation.set(0, ry + Math.PI / 2, 0); o.updateMatrix();
          arms.setMatrixAt(n, o.matrix);
          o.position.set(x - uz * -1.7 * side, 8.0, z + ux * -1.7 * side); o.updateMatrix();
          heads.setMatrixAt(n, o.matrix);
          n++;
        }
      }
    }
    poles.count = n; arms.count = n; heads.count = n;
    for (const m of [poles, arms, heads]) { m.instanceMatrix.needsUpdate = true; m.frustumCulled = false; root.add(m); }
    poles.castShadow = true;
  }

  // ---- lane markings on the bigger streets
  {
    const markMB = new MeshBuilder();
    for (const r of visible) {
      if (r.w < 9) continue;
      const y = (ROAD_Y[r.c] ?? 0.07) + 0.008;
      for (let i = 0; i < r.p.length - 1; i++) {
        const a = r.p[i], b = r.p[i + 1];
        const dx = b[0] - a[0], dz = b[1] - a[1];
        const L = Math.hypot(dx, dz);
        if (L < 4) continue;
        const ux = dx / L, uz = dz / L;
        const nx = -uz, nz = ux;
        const dash = 3.0, gap = 3.2;
        for (let t = 2; t < L - 2; t += dash + gap) {
          const t2 = Math.min(L - 0.5, t + dash);
          const p1 = [a[0] + ux * t + nx * 0.12, y, a[1] + uz * t + nz * 0.12];
          const p2 = [a[0] + ux * t2 + nx * 0.12, y, a[1] + uz * t2 + nz * 0.12];
          const p3 = [a[0] + ux * t2 - nx * 0.12, y, a[1] + uz * t2 - nz * 0.12];
          const p4 = [a[0] + ux * t - nx * 0.12, y, a[1] + uz * t - nz * 0.12];
          markMB.quad(p1, p2, p3, p4, 0xe6e2d4, [[0, 0], [1, 0], [1, 1], [0, 1]]);
        }
      }
    }
    const marks = markMB.build(new THREE.MeshBasicMaterial({ vertexColors: true }));
    root.add(marks);
  }

  // ---- parked cars along the kerb
  {
    const N = 220;
    const geo = new THREE.BoxGeometry(1.75, 1.35, 3.9);
    const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    const inst = new THREE.InstancedMesh(geo, mat, N);
    const o = new THREE.Object3D();
    const c = new THREE.Color();
    const cols = [0xd9d4c8, 0x2f6fb0, 0xa8433f, 0x3a3f45, 0xc9cfd4, 0x4f7a4a, 0xd9a33d];
    let n = 0;
    for (let k = 0; k < N * 4 && n < N; k++) {
      const r = visible[Math.floor(Math.random() * visible.length)];
      if (!r || r.w < 8 || r.p.length < 2) continue;
      const i = Math.floor(Math.random() * (r.p.length - 1));
      const a = r.p[i], b = r.p[i + 1];
      const dx = b[0] - a[0], dz = b[1] - a[1];
      const L = Math.hypot(dx, dz);
      if (L < 8) continue;
      const ux = dx / L, uz = dz / L;
      const side = Math.random() < 0.5 ? 1 : -1;
      const off = r.w / 2 - 1.4;
      const t = Math.random();
      const x = a[0] + dx * t - uz * off * side;
      const z = a[1] + dz * t + ux * off * side;
      if (x < CLIP.x0 || x > CLIP.x1 || z < CLIP.z0 || z > CLIP.z1) continue;
      o.position.set(x, 0.7, z);
      o.rotation.set(0, Math.atan2(ux, uz), 0);
      o.updateMatrix();
      inst.setMatrixAt(n, o.matrix);
      c.set(cols[n % cols.length]);
      inst.setColorAt(n, c);
      n++;
    }
    inst.count = n;
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.castShadow = true;
    inst.frustumCulled = false;
    root.add(inst);
  }

  // ---- buildings
  const bMB = new MeshBuilder();
  const detMB = new MeshBuilder();
  let bCount = 0;
  for (const b of map.buildings) {
    const pts = b.p;
    if (pts.length < 3) continue;
    let cx = 0, cz = 0;
    for (const p of pts) { cx += p[0]; cz += p[1]; }
    cx /= pts.length; cz /= pts.length;
    if (cx < CLIP.x0 || cx > CLIP.x1 || cz < CLIP.z0 || cz > CLIP.z1) continue;
    // skip buildings that fall in the sea
    if (cz < minCoastZ + 25) continue;
    if (inSkip(cx, cz)) continue;
    const base = PALETTE[Math.floor(hashStr(String(b.p[0][0]) + b.p[0][1] + b.h) * PALETTE.length)];
    const dark = new THREE.Color(base).multiplyScalar(0.82).getHex();
    const top = new THREE.Color(base).multiplyScalar(1.06).getHex();
    const y0 = 0.12, y1 = b.h;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], c = pts[(i + 1) % pts.length];
      const len = Math.hypot(c[0] - a[0], c[1] - a[1]);
      if (len < 0.4) continue;
      bMB.quad([a[0], y0, a[1]], [c[0], y0, c[1]], [c[0], y1, c[1]], [a[0], y1, a[1]], dark,
        [[(a[0] + a[1]) / 7.6, y0 / 3.6], [(c[0] + c[1]) / 7.6, y0 / 3.6], [(c[0] + c[1]) / 7.6, y1 / 3.6], [(a[0] + a[1]) / 7.6, y1 / 3.6]]);
    }
    // balconies, AC units and satellite dishes on the facades
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], c = pts[(i + 1) % pts.length];
      const ex = c[0] - a[0], ez = c[1] - a[1];
      const el = Math.hypot(ex, ez);
      if (el < 4 || i % 2 === 1) continue;
      const ux = ex / el, uz = ez / el;
      const outx = uz, outz = -ux;
      const levels = Math.max(1, Math.floor(b.h / 3.2));
      for (let f = 1; f < levels; f++) {
        const y = f * 3.2;
        if (y > b.h - 1) break;
        const t = 0.25 + ((f * 37 + i * 11) % 50) / 100;
        const px = a[0] + ux * el * t, pz = a[1] + uz * el * t;
        if (f % 3 === 0) {
          detMB.quad([px - ux * 1.6, y, pz - uz * 1.6], [px + ux * 1.6, y, pz + uz * 1.6],
            [px + ux * 1.6 + outx * 1.1, y, pz + uz * 1.6 + outz * 1.1],
            [px - ux * 1.6 + outx * 1.1, y, pz - uz * 1.6 + outz * 1.1], 0xf1ece0);
          detMB.quad([px - ux * 1.6 + outx * 1.1, y + 0.85, pz - uz * 1.6 + outz * 1.1],
            [px + ux * 1.6 + outx * 1.1, y + 0.85, pz + uz * 1.6 + outz * 1.1],
            [px + ux * 1.6 + outx * 1.1, y, pz + uz * 1.6 + outz * 1.1],
            [px - ux * 1.6 + outx * 1.1, y, pz - uz * 1.6 + outz * 1.1], 0xd9d2c4);
        } else if ((f + i) % 3 === 0) {
          const ax = px + outx * 0.3, az = pz + outz * 0.3;
          detMB.quad([ax - ux * 0.45, y + 0.15, az - uz * 0.45], [ax + ux * 0.45, y + 0.15, az + uz * 0.45],
            [ax + ux * 0.45, y + 0.75, az + uz * 0.45], [ax - ux * 0.45, y + 0.75, az - uz * 0.45], 0xdadfe2);
        } else if ((f + i) % 5 === 0) {
          detMB.quad([px + outx * 0.35 - ux * 0.35, y + 0.3, pz + outz * 0.35 - uz * 0.35],
            [px + outx * 0.35 + ux * 0.35, y + 0.3, pz + outz * 0.35 + uz * 0.35],
            [px + outx * 0.35 + ux * 0.35, y + 0.95, pz + outz * 0.35 + uz * 0.35],
            [px + outx * 0.35 - ux * 0.35, y + 0.95, pz + outz * 0.35 - uz * 0.35], 0xbfc6c9);
        }
      }
    }

    // roof
    for (let i = 1; i < pts.length - 1; i++) {
      bMB.tri([pts[0][0], y1, pts[0][1]], [pts[i][0], y1, pts[i][1]], [pts[i + 1][0], y1, pts[i + 1][1]], top,
        [[0.5, 0.95], [0.5, 0.95], [0.5, 0.95]]);
    }
    bCount++;
  }
  // ---- filler buildings where OSM has gaps (the map is only partly surveyed)
  {
    const CELL = 25;
    const occ = new Set();
    for (const b of map.buildings) {
      let cx = 0, cz = 0;
      for (const p of b.p) { cx += p[0]; cz += p[1]; }
      cx /= b.p.length; cz /= b.p.length;
      occ.add(`${Math.round(cx / CELL)}_${Math.round(cz / CELL)}`);
    }
    const occupied = (x, z, r = 1) => {
      const gx = Math.round(x / CELL), gz = Math.round(z / CELL);
      for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) if (occ.has(`${gx + dx}_${gz + dz}`)) return true;
      return false;
    };
    let filled = 0;
    for (const r of visible) {
      if (r.c === 'pedestrian' || r.c === 'living_street') continue;
      for (let i = 0; i < r.p.length - 1; i++) {
        const a = r.p[i], b2 = r.p[i + 1];
        const dx = b2[0] - a[0], dz = b2[1] - a[1];
        const L = Math.hypot(dx, dz);
        if (L < 12) continue;
        const ux = dx / L, uz = dz / L;
        const steps = Math.floor(L / 18);
        for (let k = 0; k < steps; k++) {
          const t = (k + 0.5) / steps;
          const px = a[0] + dx * t, pz = a[1] + dz * t;
          for (const side of [-1, 1]) {
            const nx = -uz * side, nz = ux * side;
            const off = r.w / 2 + 13;
            const bx = px + nx * off, bz = pz + nz * off;
            if (bx < CLIP.x0 || bx > CLIP.x1 || bz < CLIP.z0 || bz > CLIP.z1) continue;
            if (bz < minCoastZ + 30) continue;
            if (occupied(bx, bz, 1)) continue;
            if (inSkip(bx, bz)) continue;
            const w = 10 + ((k * 7 + side * 3) % 5) * 1.6;
            const d = 9 + ((k * 5) % 4) * 1.5;
            const h = 8 + ((k * 13 + side * 5) % 9) * 1.4;
            const col = PALETTE[(k * 3 + (side > 0 ? 1 : 0)) % PALETTE.length];
            const dark = new THREE.Color(col).multiplyScalar(0.84).getHex();
            const top = new THREE.Color(col).multiplyScalar(1.05).getHex();
            const hw = w / 2, hd = d / 2;
            const c1 = [bx - ux * hw - nx * hd, bz - uz * hw - nz * hd];
            const c2 = [bx + ux * hw - nx * hd, bz + uz * hw - nz * hd];
            const c3 = [bx + ux * hw + nx * hd, bz + uz * hw + nz * hd];
            const c4 = [bx - ux * hw + nx * hd, bz - uz * hw + nz * hd];
            const y0 = 0.12, y1 = h;
            const uvOf = (p1, p2) => [[(p1[0] + p1[1]) / 7.6, y0 / 3.6], [(p2[0] + p2[1]) / 7.6, y0 / 3.6], [(p2[0] + p2[1]) / 7.6, y1 / 3.6], [(p1[0] + p1[1]) / 7.6, y1 / 3.6]];
            bMB.quad([c1[0], y0, c1[1]], [c2[0], y0, c2[1]], [c2[0], y1, c2[1]], [c1[0], y1, c1[1]], dark, uvOf(c1, c2));
            bMB.quad([c2[0], y0, c2[1]], [c3[0], y0, c3[1]], [c3[0], y1, c3[1]], [c2[0], y1, c2[1]], dark, uvOf(c2, c3));
            bMB.quad([c3[0], y0, c3[1]], [c4[0], y0, c4[1]], [c4[0], y1, c4[1]], [c3[0], y1, c3[1]], dark, uvOf(c3, c4));
            bMB.quad([c4[0], y0, c4[1]], [c1[0], y0, c1[1]], [c1[0], y1, c1[1]], [c4[0], y1, c4[1]], dark, uvOf(c4, c1));
            bMB.quad([c1[0], y1, c1[1]], [c2[0], y1, c2[1]], [c3[0], y1, c3[1]], [c4[0], y1, c4[1]], top,
              [[0.5, 0.95], [0.5, 0.95], [0.5, 0.95], [0.5, 0.95]]);
            occ.add(`${Math.round(bx / CELL)}_${Math.round(bz / CELL)}`);
            filled++;
          }
        }
      }
    }
    console.log('filler buildings', filled);
  }

  const bMat = new THREE.MeshLambertMaterial({ vertexColors: true, map: facadeTexture() });
  if (mats.facadeNormal) {
    bMat.normalMap = mats.facadeNormal;
    bMat.normalScale = new THREE.Vector2(0.8, 0.8);
    if (mats.facadeRough) bMat.roughnessMap = mats.facadeRough;
  }
  const bMesh = bMB.build(bMat);
  root.add(detMB.build(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })));
  bMesh.castShadow = true;
  bMesh.receiveShadow = true;
  root.add(bMesh);
  root.userData.buildingMesh = bMesh;

  // ---- palms along the corniche
  const trunkMB = new MeshBuilder();
  const crownMB = new MeshBuilder();
  const corniche = visible.filter((r) => /كورنيش|الجيش/.test(r.n) && r.c === 'trunk');
  let palmCount = 0;
  for (const r of corniche) {
    for (let i = 0; i < r.p.length - 1; i += 1) {
      const a = r.p[i], b = r.p[i + 1];
      const dx = b[0] - a[0], dz = b[1] - a[1];
      const L = Math.hypot(dx, dz);
      if (L < 4) continue;
      const steps = Math.floor(L / 18);
      for (let s = 0; s < steps; s++) {
        const t = (s + 0.5) / steps;
        const x = a[0] + dx * t, z = a[1] + dz * t;
        const nx = -dz / L, nz = dx / L;
        const px = x + nx * 11, pz = z + nz * 11;
        if (pz < minCoastZ + 8) continue;
        addPalm(trunkMB, crownMB, px, pz, 6 + (s % 3));
        palmCount++;
      }
    }
  }
  root.add(trunkMB.build(new THREE.MeshLambertMaterial({ vertexColors: true })));
  const crowns = crownMB.build(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  root.add(crowns);

  // ---- district labels
  const labelGroup = new THREE.Group();
  const atlas = nameAtlas(map.districts.map((d) => d.n));
  for (let i = 0; i < map.districts.length; i++) {
    const d = map.districts[i];
    if (d.x < CLIP.x0 || d.x > CLIP.x1 || d.z < CLIP.z0 || d.z > CLIP.z1) continue;
    const board = makeBoard(atlas, i, 15, 5.2);
    board.position.set(d.x, 9.5, d.z);
    labelGroup.add(board);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 9.5, 5), new THREE.MeshLambertMaterial({ color: 0x3d4a44 }));
    pole.position.set(d.x - 6, 4.75, d.z);
    const pole2 = pole.clone();
    pole2.position.x = d.x + 6;
    labelGroup.add(pole, pole2);
  }
  root.add(labelGroup);

  // ---- traffic graph from the road network
  const graph = buildGraph(visible);

  // ---- pavement spots for passengers
  const spots = [];
  for (let i = 0; i < 400 && spots.length < 260; i++) {
    const r = visible[Math.floor(Math.random() * visible.length)];
    if (!r || r.p.length < 2) continue;
    const k = Math.floor(Math.random() * (r.p.length - 1));
    const a = r.p[k], b = r.p[k + 1];
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const L = Math.hypot(dx, dz) || 1;
    const t = Math.random();
    const x = a[0] + dx * t, z = a[1] + dz * t;
    const nx = -dz / L, nz = dx / L;
    const off = r.w / 2 + 2.5;
    spots.push({ x: x + nx * off, z: z + nz * off });
  }

  return {
    root, sky, graph, spots, districts: map.districts, pois: map.pois,
    bounds: map.bounds, buildings: bCount, roadCount: visible.length, palms: palmCount, minCoastZ,
  };
}

function addPalm(trunkMB, crownMB, x, z, h) {
  const seg = 5;
  const r0 = 0.34, r1 = 0.2;
  for (let i = 0; i < seg; i++) {
    const y0 = 0.2 + (h * i) / seg, y1 = 0.2 + (h * (i + 1)) / seg;
    const rr0 = r0 + (r1 - r0) * (i / seg), rr1 = r0 + (r1 - r0) * ((i + 1) / seg);
    const a = i * 1.2;
    const cx = Math.cos(a) * rr0, cz = Math.sin(a) * rr0;
    trunkMB.quad([x - rr0, y0, z], [x + rr0, y0, z], [x + rr1, y1, z], [x - rr1, y1, z], 0x8a6a44);
    trunkMB.quad([x, y0, z - rr0], [x, y0, z + rr0], [x, y1, z + rr1], [x, y1, z - rr1], 0x7d5f3c);
    void cx; void cz;
  }
  // crown: 8 fronds
  const N = 8;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2;
    const len = 2.6 + (i % 2) * 0.5;
    const droop = 0.6 + (i % 3) * 0.16;
    const dx = Math.cos(a), dz = Math.sin(a);
    const px = -dz * 0.4, pz = dx * 0.4;
    const tipY = h + 0.2 - droop;
    crownMB.tri([x, h + 0.2, z], [x + dx * len + px, tipY, z + dz * len + pz], [x + dx * len - px, tipY, z + dz * len - pz], 0x3f7a3a);
  }
}

function buildGraph(roads) {
  const nodes = new Map();
  const key = (p) => `${Math.round(p[0] / 3)}_${Math.round(p[1] / 3)}`;
  const edges = [];
  for (const r of roads) {
    if (r.c === 'pedestrian') continue;
    const a = r.p[0], b = r.p[r.p.length - 1];
    const ka = key(a), kb = key(b);
    let len = 0;
    for (let i = 0; i < r.p.length - 1; i++) len += Math.hypot(r.p[i + 1][0] - r.p[i][0], r.p[i + 1][1] - r.p[i][1]);
    const e = { pts: r.p, w: r.w, len, ka, kb, one: r.one };
    edges.push(e);
    if (!nodes.has(ka)) nodes.set(ka, []);
    if (!nodes.has(kb)) nodes.set(kb, []);
    nodes.get(ka).push({ edge: edges.length - 1, dir: 1 });
    nodes.get(kb).push({ edge: edges.length - 1, dir: -1 });
  }
  return { nodes, edges, key };
}

// ملمس أرضية المدينة (تراب/أسمنت خفيف) عشان ميبقاش رملة فاضية
function groundTexture() {
  const S = 256;
  const cv = document.createElement('canvas');
  cv.width = S; cv.height = S;
  const c = cv.getContext('2d');
  c.fillStyle = '#cfc7b8';
  c.fillRect(0, 0, S, S);
  for (let i = 0; i < 900; i++) {
    const x = Math.random() * S, y = Math.random() * S, r = 1 + Math.random() * 7;
    const g = 175 + Math.random() * 55;
    c.fillStyle = `rgba(${g},${g - 6},${g - 18},${0.10 + Math.random() * 0.16})`;
    c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(90, 90);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// واجهة مبنى بسيطة: شبابيك على خلفية بيضاء (بتتلوّن بلون المبنى)
function facadeTexture() {
  const S = 256;
  const cv = document.createElement('canvas');
  cv.width = S; cv.height = S;
  const c = cv.getContext('2d');
  let st = 20260101;
  const R = () => (st = (st * 1664525 + 1013904223) >>> 0) / 4294967296;
  c.fillStyle = '#ffffff';
  c.fillRect(0, 0, S, S);
  // damp blotches and patched render, so the tinted wall is never one flat colour
  for (let i = 0; i < 150; i++) {
    const x = R() * S, y = R() * S, r = 4 + R() * 26;
    c.fillStyle = R() < 0.6 ? `rgba(90,80,64,${0.03 + R() * 0.06})` : `rgba(255,255,255,${0.05 + R() * 0.08})`;
    c.beginPath(); c.ellipse(x, y, r, r * (0.5 + R()), R() * 3, 0, 6.283); c.fill();
  }
  // one floor: two windows with frames, sills, grime running off them, a balcony rail below
  for (const wx of [18, 138]) {
    const w = 100, h = 132, y = 40;
    c.fillStyle = 'rgba(0,0,0,0.30)'; c.fillRect(wx - 4, y - 4, w + 8, h + 8);
    if (R() < 0.3) {
      c.fillStyle = '#6d5b45'; c.fillRect(wx, y, w, h);
      for (let k = 0; k < h; k += 8) { c.fillStyle = 'rgba(0,0,0,0.20)'; c.fillRect(wx, y + k, w, 2); }
    } else {
      c.fillStyle = '#0f1419'; c.fillRect(wx, y, w, h);
      c.fillStyle = 'rgba(160,180,195,0.16)'; c.fillRect(wx, y, w * 0.4, h);
      c.strokeStyle = '#efe9db'; c.lineWidth = 4; c.strokeRect(wx, y, w, h);
      c.beginPath(); c.moveTo(wx + w / 2, y); c.lineTo(wx + w / 2, y + h);
      c.moveTo(wx, y + h * 0.55); c.lineTo(wx + w, y + h * 0.55); c.stroke();
      if (R() < 0.4) {
        c.strokeStyle = 'rgba(28,32,36,0.8)'; c.lineWidth = 2;
        for (let gx = wx + 8; gx < wx + w; gx += 11) { c.beginPath(); c.moveTo(gx, y); c.lineTo(gx, y + h); c.stroke(); }
      }
    }
    c.fillStyle = 'rgba(255,255,255,0.30)'; c.fillRect(wx - 7, y + h, w + 14, 5);
    c.fillStyle = 'rgba(0,0,0,0.26)'; c.fillRect(wx - 7, y + h + 5, w + 14, 3);
    const gr = c.createLinearGradient(0, y + h, 0, y + h + 70);
    gr.addColorStop(0, 'rgba(38,32,24,0.32)'); gr.addColorStop(1, 'rgba(38,32,24,0)');
    c.fillStyle = gr; c.fillRect(wx - 8, y + h, w + 16, 70);
  }
  // balcony slab and iron rail across the bottom of the tile
  c.fillStyle = 'rgba(0,0,0,0.26)'; c.fillRect(0, S - 34, S, 10);
  for (let bx = 3; bx < S; bx += 9) { c.fillStyle = 'rgba(26,29,32,0.8)'; c.fillRect(bx, S - 72, 2.5, 40); }
  c.fillStyle = 'rgba(26,29,32,0.85)'; c.fillRect(0, S - 76, S, 4);
  // a floor line at the very bottom so storeys read at a distance
  c.fillStyle = 'rgba(0,0,0,0.34)'; c.fillRect(0, S - 12, S, 12);
  c.fillStyle = 'rgba(255,255,255,0.10)'; c.fillRect(0, S - 16, S, 4);
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// ---------------------------------------------------------------------------
function nameAtlas(names) {
  const COLS = 5, CW = 256, CH = 110;
  const rows = Math.ceil(names.length / COLS);
  const cv = document.createElement('canvas');
  cv.width = COLS * CW; cv.height = rows * CH;
  const c = cv.getContext('2d');
  for (let i = 0; i < names.length; i++) {
    const cx = (i % COLS) * CW, cy = Math.floor(i / COLS) * CH;
    c.fillStyle = '#0f4c3a';
    c.fillRect(cx + 2, cy + 2, CW - 4, CH - 4);
    c.strokeStyle = 'rgba(255,255,255,.85)';
    c.lineWidth = 4;
    c.strokeRect(cx + 10, cy + 10, CW - 20, CH - 20);
    c.fillStyle = '#fff';
    c.textAlign = 'center';
    c.direction = 'rtl';
    c.font = 'bold 52px CairoAr, Tahoma, sans-serif';
    c.fillText(names[i], cx + CW / 2, cy + CH / 2 + 18);
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return { tex, COLS, CW, CH, cols: COLS, rows, w: cv.width, h: cv.height };
}

function makeBoard(atlas, index, w, h) {
  const cx = (index % atlas.COLS) * atlas.CW;
  const cy = Math.floor(index / atlas.COLS) * atlas.CH;
  const geo = new THREE.PlaneGeometry(w, h);
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    const u = uv.getX(i), v = uv.getY(i);
    uv.setXY(i,
      (cx + u * atlas.CW) / atlas.w,
      1 - (cy + (1 - v) * atlas.CH) / atlas.h);
  }
  uv.needsUpdate = true;
  return new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: atlas.tex, side: THREE.DoubleSide }));
}
