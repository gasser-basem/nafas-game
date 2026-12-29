/**
 * district.js — a whole Alexandrian quarter built in the new street language.
 * Real OSM street network inside a box, real junctions, one unbroken row of
 * buildings on every frontage, pavements, shops, lamps, wires, parked cars and
 * people. Near buildings get the full kit; far ones drop to cheap boxes (LOD).
 */
import * as THREE from 'three';
import { material } from './kit/loader.js';
import { createMaterials, building, mergeByMaterial } from './kit/buildings.js';
import { streetLamp, powerPole, wire, tree, palm, kiosk, fruitCart, bench, bin } from './kit/street.js';
import { mergeAll } from './kitcity.js';
import { person, parkedCar } from './streetdemo.js';
import { makeCharacter, pickKind } from './paxchar.js';
import { loadSigns, spawnSign } from './signs/loader.js';
import { buildKiosk, buildCafeSet, buildGasCylinder } from './kit/props_alex.js';

const SIGNS = [
  'بقالة الأسطى محمود', 'كافيه إسكندرية', 'مخبز الفطير المشلتت', 'صيدلية النور',
  'حلاق الأسطى سمير', 'ورشة أحمد للكهربا', 'سوبر ماركت النصر', 'كشري التحرير',
  'عصير القصب', 'فول وطعمية', 'جزارة الحاج سيد', 'مكتبة الأمل', 'بوفيه الشعب',
  'ملابس رجالي', 'مطعم أبو طارق', 'توك توك وموتوسيكلات', 'جزم وأحذية', 'كوافير نورا',
  'محل أدوات منزلية', 'عطارة الحاج رمضان', 'مشويات الشرق', 'بطاطس بالفرن',
];
const STYLES = ['old', 'plaster', 'modern', 'brick', 'office', 'paint'];
const SIGN_BG = ['#f4f1e8', '#1d3a5c', '#7a1f1f', '#1f4d3a'];

function h32(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/** flat ribbon between a and b, `w` wide, offset `off` to the left of a->b */
function ribbon(a, b, w, y, tile, off = 0) {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const L = Math.hypot(dx, dz) || 1;
  const ux = dx / L, uz = dz / L, nx = -uz, nz = ux;
  const hw = w / 2;
  const c = (t, s) => [a[0] + ux * t + nx * (off + s), y, a[1] + uz * t + nz * (off + s)];
  const p = [c(0, hw), c(L, hw), c(L, -hw), c(0, -hw)];
  const uv = [[0, 0], [L / tile, 0], [L / tile, w / tile], [0, w / tile]];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p.flat(), 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv.flat(), 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
}

function distToSeg(px, pz, a, b) {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const L2 = dx * dx + dz * dz || 1;
  let t = ((px - a[0]) * dx + (pz - a[1]) * dz) / L2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (a[0] + dx * t), pz - (a[1] + dz * t));
}

export async function buildDistrict(scene, map, opts = {}) {
  const cx = opts.cx ?? 0, cz = opts.cz ?? 0;
  const S = opts.size ?? 500;
  const half = S / 2;
  const WALK = 3.0;
  const inBox = (x, z, m = 0) => Math.abs(x - cx) < half + m && Math.abs(z - cz) < half + m;
  const nearX = opts.nearX ?? cx, nearZ = opts.nearZ ?? cz; // detail is centred on the spawn, not the box centre
  const near = (x, z) => Math.hypot(x - nearX, z - nearZ);

  window.__tDistStart = Math.round(performance.now());
  const m = await createMaterials(material);
  window.__tMat = Math.round(performance.now());
  let signTex = null;
  try { signTex = await loadSigns('./signs/'); } catch (e) { console.warn('shop signs failed', e); }
  const SIGN_KINDS = ['koshary', 'baqala', 'pharmacy', 'library', 'barber', 'juice', 'ful'];
  let signCount = 0;
  const asphaltMat = await material('road_asphalt_worn', { metersWide: 7, metersHigh: 7 });
  const pavingMat = await material('sidewalk_pavers', { metersWide: 3, metersHigh: 3 });
  const facadeMats = [];
  for (const nm of ['bld_white', 'bld_beige', 'bld_blue', 'bld_tile', 'bld_white', 'bld_beige', 'bld_brick', 'bld_blue']) {
    try {
      const mm = await material(nm, { repeat: 1 });
      for (const k of ['map', 'normalMap', 'roughnessMap']) {
        if (mm[k]) { mm[k] = mm[k].clone(); mm[k].wrapS = mm[k].wrapT = THREE.RepeatWrapping; mm[k].repeat.set(5, 7); mm[k].needsUpdate = true; }
      }
      mm.color = new THREE.Color(0xffffff);
      facadeMats.push(mm);
    } catch (e) { console.warn('facade texture skipped', nm); }
  }
  asphaltMat.color = new THREE.Color(0x8a8a8a);
  pavingMat.color = new THREE.Color(0xd8cdb4);
  // --- asphalt that is not one flat grey: three mixes of the same worn tarmac, so
  //     repaved stretches sit darker and old ones read lighter, like a real quarter
  asphaltMat.roughness = 0.95;
  asphaltMat.metalness = 0.04;
  asphaltMat.envMapIntensity = 0.45;
  const asphaltVar = [asphaltMat];
  for (const c of [0x76746f, 0x9a9791]) {
    const v = asphaltMat.clone();
    v.color = new THREE.Color(c);
    asphaltVar.push(v);
  }
  // wet patches: the low spots that hold water and mirror the sky and the lamps
  const wetMat = new THREE.MeshStandardMaterial({
    color: 0x24262a, roughness: 0.07, metalness: 0.75, envMapIntensity: 1.25,
    transparent: true, opacity: 0.62, depthWrite: false,
  });
  // --- a drawn Alexandria facade: two floors of real openings per tile, so a block
  //     that is not close enough for the full kit still reads as a lived-in frontage
  //     instead of a painted box. Faded wall colours, patched plaster, shutters,
  //     grills, balcony railings, AC units with their drip stains, lit windows.
  const alexFacade = (seed, base, accent) => {
    const S = 512;
    const c = document.createElement('canvas'); c.width = c.height = S;
    const g = c.getContext('2d');
    const e = document.createElement('canvas'); e.width = e.height = S;
    const ge = e.getContext('2d');
    ge.fillStyle = '#000'; ge.fillRect(0, 0, S, S);
    let st = (seed >>> 0) || 1;
    const R = () => (st = (st * 1664525 + 1013904223) >>> 0) / 4294967296;
    g.fillStyle = base; g.fillRect(0, 0, S, S);
    for (let i = 0; i < 260; i++) {
      const x = R() * S, y = R() * S, r = 6 + R() * 46;
      g.fillStyle = R() < 0.55 ? `rgba(60,50,38,${0.02 + R() * 0.07})` : `rgba(255,248,230,${0.02 + R() * 0.06})`;
      g.beginPath(); g.ellipse(x, y, r, r * (0.5 + R() * 0.8), R() * 3.14, 0, 6.283); g.fill();
    }
    for (let i = 0; i < 7; i++) {
      const x = R() * S, y = R() * S, w = 30 + R() * 70, h = 16 + R() * 40;
      g.fillStyle = accent; g.globalAlpha = 0.30 + R() * 0.3; g.fillRect(x, y, w, h); g.globalAlpha = 1;
      for (let yy = y; yy < y + h; yy += 7) { g.fillStyle = 'rgba(0,0,0,0.10)'; g.fillRect(x, yy, w, 1.6); }
    }
    const floorH = S / 2;
    for (let f = 0; f < 2; f++) {
      const y0 = f * floorH;
      g.fillStyle = 'rgba(255,255,255,0.16)'; g.fillRect(0, y0 + floorH - 12, S, 3);
      g.fillStyle = 'rgba(0,0,0,0.20)'; g.fillRect(0, y0 + floorH - 9, S, 7);
      for (let b = 0; b < 3; b++) {
        const cx = (b + 0.5) * (S / 3);
        const ww = 66, wh = 104;
        const x = cx - ww / 2, y = y0 + 46;
        g.fillStyle = 'rgba(0,0,0,0.28)'; g.fillRect(x - 4, y - 4, ww + 8, wh + 8);
        if (R() < 0.28) {
          g.fillStyle = '#6d5b45'; g.fillRect(x, y, ww, wh);
          for (let k = 0; k < wh; k += 7) { g.fillStyle = 'rgba(0,0,0,0.22)'; g.fillRect(x, y + k, ww, 2); }
          g.fillStyle = 'rgba(255,255,255,0.10)'; g.fillRect(x + ww / 2 - 1, y, 2, wh);
        } else {
          g.fillStyle = '#151a20'; g.fillRect(x, y, ww, wh);
          g.fillStyle = 'rgba(150,170,185,0.16)'; g.fillRect(x, y, ww * 0.45, wh);
          g.strokeStyle = '#ece7d9'; g.lineWidth = 3; g.strokeRect(x, y, ww, wh);
          g.beginPath(); g.moveTo(cx, y); g.lineTo(cx, y + wh);
          g.moveTo(x, y + wh * 0.55); g.lineTo(x + ww, y + wh * 0.55); g.stroke();
          if (R() < 0.35) {
            g.strokeStyle = 'rgba(30,34,38,0.85)'; g.lineWidth = 2;
            for (let gx = x + 6; gx < x + ww; gx += 9) { g.beginPath(); g.moveTo(gx, y); g.lineTo(gx, y + wh); g.stroke(); }
          }
          if (R() < 0.5) { ge.fillStyle = R() < 0.5 ? '#ffcf8a' : '#ffe2b4'; ge.fillRect(x + 3, y + 3, ww - 6, wh - 6); }
        }
        g.fillStyle = 'rgba(255,255,255,0.26)'; g.fillRect(x - 6, y + wh, ww + 12, 5);
        g.fillStyle = 'rgba(0,0,0,0.24)'; g.fillRect(x - 6, y + wh + 5, ww + 12, 3);
        const gr = g.createLinearGradient(0, y + wh, 0, y + wh + 76);
        gr.addColorStop(0, 'rgba(38,32,24,0.34)'); gr.addColorStop(1, 'rgba(38,32,24,0)');
        g.fillStyle = gr; g.fillRect(x - 7, y + wh, ww + 14, 76);
        if (R() < 0.3) {
          const ax = x + ww - 4, ay = y + wh - 20;
          g.fillStyle = '#cfd2cf'; g.fillRect(ax, ay, 26, 19);
          g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(ax + 3, ay + 4, 20, 3);
          const dg = g.createLinearGradient(0, ay + 19, 0, ay + 70);
          dg.addColorStop(0, 'rgba(30,40,35,0.30)'); dg.addColorStop(1, 'rgba(30,40,35,0)');
          g.fillStyle = dg; g.fillRect(ax + 20, ay + 19, 4, 51);
        }
      }
      if (f === 1 || R() < 0.55) {
        const by = y0 + floorH - 14;
        g.fillStyle = 'rgba(0,0,0,0.26)'; g.fillRect(0, by, S, 9);
        for (let bx = 2; bx < S; bx += 8) { g.fillStyle = 'rgba(26,29,32,0.8)'; g.fillRect(bx, by - 40, 2.4, 34); }
        g.fillStyle = 'rgba(26,29,32,0.85)'; g.fillRect(0, by - 43, S, 4);
        g.fillStyle = 'rgba(255,255,255,0.10)'; g.fillRect(0, by + 9, S, 2);
      }
    }
    for (let i = 0; i < 18; i++) {
      const x = R() * S, w = 3 + R() * 16, h = 60 + R() * 240, y = R() * (S - h);
      const lg = g.createLinearGradient(0, y, 0, y + h);
      lg.addColorStop(0, 'rgba(30,26,20,0.16)'); lg.addColorStop(1, 'rgba(30,26,20,0)');
      g.fillStyle = lg; g.fillRect(x, y, w, h);
    }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
    const te = new THREE.CanvasTexture(e); te.colorSpace = THREE.SRGBColorSpace;
    te.wrapS = te.wrapT = THREE.RepeatWrapping; te.anisotropy = 4;
    return { map: t, lit: te };
  };
  const lodTexMats = [];
  const facadePalette = [
    [0xe4d9bb, 0x9c5f47], [0xd8c39a, 0xa8684c], [0xcfb892, 0x8f5a44],
    [0xc6c3ac, 0x9a6a4f], [0xe8e0c8, 0xa4634a], [0xd2b99b, 0x8a5b46],
  ];
  const facadeCanvases = [];
  for (let i = 0; i < facadePalette.length; i++) {
    const hex = (n) => '#' + n.toString(16).padStart(6, '0');
    const f = alexFacade(97 + i * 811, hex(facadePalette[i][0]), hex(facadePalette[i][1]));
    facadeCanvases.push(f);
    lodTexMats.push(new THREE.MeshStandardMaterial({
      map: f.map, emissiveMap: f.lit, emissive: 0xffffff, emissiveIntensity: 0,
      roughness: 1.0, metalness: 0, envMapIntensity: 0.18, vertexColors: false,
    }));
  }
  // the background mass blocks are one shared unit box, so their facades are tiled
  // by texture repeat rather than by UV: about four bays and four floors per block
  const massMats = [];
  for (let i = 0; i < facadeCanvases.length; i++) {
    const f = facadeCanvases[i];
    const map = f.map.clone(); map.needsUpdate = true; map.repeat.set(1.6, 2.0);
    const lit = f.lit.clone(); lit.needsUpdate = true; lit.repeat.set(1.6, 2.0);
    massMats.push(new THREE.MeshStandardMaterial({
      map, emissiveMap: lit, emissive: 0xffffff, emissiveIntensity: 0,
      roughness: 1.0, metalness: 0, envMapIntensity: 0.18, vertexColors: false,
    }));
  }
  window.__facadeLod = lodTexMats.concat(massMats);
  const groundMats = [];
  const shopSignTex = [];
  {
    const TYPES = ['plaster_beige', 'brick_red', 'render_cracked', 'tile_facade', 'blue_washed', 'concrete_grey'];
    const tl = new THREE.TextureLoader();
    for (const id of TYPES) {
      const t = tl.load('./assets/ground/' + id + '_shop.webp');
      t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping;
      groundMats.push(new THREE.MeshStandardMaterial({ map: t, roughness: 0.95, metalness: 0 }));
    }
    for (const nm of ['bakery', 'pharmacy', 'cafe', 'grocery', 'spares']) {
      const t = tl.load('./assets/shops/' + nm + '.png');
      t.colorSpace = THREE.SRGBColorSpace;
      shopSignTex.push(t);
    }
  }
  const lodMats = facadeMats.map((src) => {
    const mm = src.clone();
    for (const k of ['map', 'normalMap', 'roughnessMap']) {
      if (mm[k]) { mm[k] = mm[k].clone(); mm[k].wrapS = mm[k].wrapT = THREE.RepeatWrapping; mm[k].repeat.set(1, 1); mm[k].needsUpdate = true; }
    }
    return mm;
  });
  const kerbMat = await material('concrete_worn', { metersWide: 1, metersHigh: 1, color: 0xd8d3c6 });
  for (const mm of [asphaltMat, pavingMat, kerbMat]) {
    for (const k of ['map', 'normalMap', 'roughnessMap']) {
      const t = mm[k];
      if (t) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1, 1); }
    }
  }

  // ---------------------------------------------------------------- road network
  const segs = [];
  for (const r of (map.roads || [])) {
    if (!r.p || r.p.length < 2) continue;
    const lanes = Math.max(2, Math.min(3, Math.round((r.w || 8) / 3.6)));
    const w = lanes * 3.2;   // 3.2 m per lane, like a real Alexandria street
    for (let i = 0; i < r.p.length - 1; i++) {
      const a = r.p[i], b = r.p[i + 1];
      if (!inBox(a[0], a[1], 60) && !inBox(b[0], b[1], 60)) continue;
      if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 3) continue;
      segs.push({ a, b, w, name: r.n || '', kind: r.c || 'residential', len: Math.hypot(b[0] - a[0], b[1] - a[1]) });
    }
  }

  const tStart = performance.now();
  window.__tSegs = Math.round(performance.now());
  window.__segCount = segs.length;
  let parts = [];
  const street = [];
  const props = [];
  const groundY = 0.085;   // above the world's OSM road mesh, so the quarter's own asphalt and paint win

  // ---- paved ground under the whole quarter: no bare dirt between buildings
  {
    const pv = asphaltMat.clone();
    for (const k of ['map', 'normalMap', 'roughnessMap']) {
      if (pv[k]) { pv[k] = pv[k].clone(); pv[k].wrapS = pv[k].wrapT = THREE.RepeatWrapping; pv[k].repeat.set(S / 3, S / 3); pv[k].needsUpdate = true; }
    }
    pv.color = new THREE.Color(0x5c5a56);
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(S * 1.02, S * 1.02), pv);
    plane.rotation.x = -Math.PI / 2;
    plane.position.set(cx, groundY - 0.004, cz);
    plane.receiveShadow = true;
    plane.name = 'dzPlane';
    street.push(plane);
  }

  // carriageway + pavements + kerbs
  const dashes = [], edges = [], stripes = [], wets = [];
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    const y = groundY + (i % 3) * 0.0008;
    const road = new THREE.Mesh(ribbon(s.a, s.b, s.w, y, 6), asphaltVar[h32((s.a[0] | 0) + ':' + (s.a[1] | 0)) % asphaltVar.length]);
    road.receiveShadow = true;
    street.push(road);
    // lane markings: a dashed centre line plus the two edge lines every real street has
    {
      const sdx = s.b[0] - s.a[0], sdz = s.b[1] - s.a[1];
      const L = Math.hypot(sdx, sdz) || 1;
      const ux = sdx / L, uz = sdz / L;
      const rot = Math.atan2(ux, uz);
      for (let d = 3; d < L - 3; d += 7) {
        dashes.push([s.a[0] + ux * d, s.a[1] + uz * d, rot]);
      }
      for (const side of [-1, 1]) {
        const ex = -uz * side * (s.w / 2 - 0.45), ez = ux * side * (s.w / 2 - 0.45);
        edges.push([s.a[0] + ex, s.a[1] + ez, s.b[0] + ex, s.b[1] + ez]);
      }
    }

    if (Math.hypot(s.b[0]-s.a[0], s.b[1]-s.a[1]) < 14) continue;
    // how far the pavements must stop short of the junction at each end
    const clr = (pt) => {
      let w = 0;
      for (const o of segs) {
        if (o === s) continue;
        if (distToSeg(pt[0], pt[1], o.a, o.b) < 6.5) w = Math.max(w, o.w);
      }
      return w ? w / 2 + 4.6 : 0;
    };
    const ca = clr(s.a), cb = clr(s.b);
    const dx = s.b[0] - s.a[0], dz = s.b[1] - s.a[1];
    const L = Math.hypot(dx, dz) || 1;
    const ux = dx / L, uz = dz / L;
    if (L - ca - cb > 4) {
      const a2 = [s.a[0] + ux * ca, s.a[1] + uz * ca];
      const b2 = [s.b[0] - ux * cb, s.b[1] - uz * cb];
      // --- zebra crossings and the stop line in front of them, at every junction
      if (s.w >= 6.4) {
        const nx = -uz, nz = ux;
        const rotC = Math.atan2(ux, uz);
        for (const [endPt, dir] of [[a2, 1], [b2, -1]]) {
          const bx = endPt[0] + ux * 1.9 * dir, bz = endPt[1] + uz * 1.9 * dir;
          for (let o = -s.w / 2 + 0.75; o <= s.w / 2 - 0.55; o += 1.12) {
            stripes.push([bx + nx * o, bz + nz * o, 0.52, 2.5, rotC]);
          }
          const sx = endPt[0] + ux * 0.35 * dir, sz = endPt[1] + uz * 0.35 * dir;
          stripes.push([sx, sz, s.w - 1.5, 0.34, rotC]);
        }
      }
      // --- a puddle or two on the carriageway, near the kerb where water drains
      if (s.w >= 6.0) {
        const n1 = 1 + (h32(s.name + s.a[0]) % 2);
        for (let k = 0; k < n1; k++) {
          const t = 0.18 + 0.62 * ((h32('w' + k + s.a[1]) % 100) / 100);
          const off = (s.w / 2 - 1.1) * (((h32('o' + k + s.b[0]) % 2) ? 1 : -1));
          wets.push([
            a2[0] + (b2[0] - a2[0]) * t - uz * off,
            a2[1] + (b2[1] - a2[1]) * t + ux * off,
            1.6 + (h32('s' + k) % 12) / 10,
            2.4 + (h32('l' + k) % 20) / 10,
            Math.atan2(ux, uz),
          ]);
        }
      }
      const segLen = Math.hypot(b2[0] - a2[0], b2[1] - a2[1]);
      const px2 = -uz, pz2 = ux;
      for (const side of [-1, 1]) {
        const off = side * (s.w / 2 + WALK / 2);
        // the pavement is cut wherever another street crosses it, so no beige strip
        // is ever laid across a carriageway
        const n = Math.max(2, Math.round(segLen / 2));
        const runs = [];
        let k0 = -1;
        for (let k = 0; k <= n; k++) {
          const d = (k / n) * segLen;
          const qx = a2[0] + ux * d + px2 * off, qz = a2[1] + uz * d + pz2 * off;
          let blocked = false;
          for (const o of segs) {
            if (o === s) continue;
            if (distToSeg(qx, qz, o.a, o.b) < o.w / 2 + WALK * 0.5 + 0.8) { blocked = true; break; }
          }
          if (!blocked && k0 < 0) k0 = k;
          if ((blocked || k === n) && k0 >= 0) { runs.push([k0, blocked ? k - 1 : k]); k0 = -1; }
        }
        for (const [r0, r1] of runs) {
          const d0 = (r0 / n) * segLen, d1 = (r1 / n) * segLen;
          if (d1 - d0 < 3) continue;
          const A = [a2[0] + ux * d0, a2[1] + uz * d0];
          const B = [a2[0] + ux * d1, a2[1] + uz * d1];
          const walk = new THREE.Mesh(ribbon(A, B, WALK, groundY + 0.17, 3, off), pavingMat);
          walk.receiveShadow = true;
          street.push(walk);
          street.push(new THREE.Mesh(ribbon(A, B, 0.26, groundY + 0.19, 1, side * (s.w / 2 + 0.13)), kerbMat));
        }
      }
    }
    s._a2 = [s.a[0] + ux * ca, s.a[1] + uz * ca];
    s._b2 = [s.b[0] - ux * cb, s.b[1] - uz * cb];
    s._ux = ux; s._uz = uz;
  }

  // ---- street surfaces get their own meshes, straight on the scene: the merged chunk
  // was losing the ground at low camera angles and leaving the street as a flat void
  if (street.length) {
    const sm = mergeAll(street);
    sm.group.traverse((o) => { if (o.isMesh) o.frustumCulled = false; });
    scene.add(sm.group);
    street.length = 0;
  }

  // ---- painted road markings: flat quads, one merged mesh, ~2 tris per mark
  try {
    const marks = [];
    // paint that has been driven over: worn, chipped, never pure white
    const paintTex = (() => {
      const c = document.createElement('canvas'); c.width = c.height = 64;
      const g = c.getContext('2d');
      g.fillStyle = '#d9d7c9'; g.fillRect(0, 0, 64, 64);
      for (let i = 0; i < 900; i++) {
        const v = 90 + Math.random() * 120;
        g.fillStyle = `rgba(${v | 0},${v | 0},${(v * 0.95) | 0},${0.10 + Math.random() * 0.45})`;
        g.fillRect(Math.random() * 64, Math.random() * 64, 1 + Math.random() * 3, 1 + Math.random() * 2);
      }
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      return t;
    })();
    const paintMat = new THREE.MeshStandardMaterial({
      map: paintTex, color: 0xf2f0e4, roughness: 0.82, metalness: 0.0, envMapIntensity: 0.35,
    });
    const quad = (cx, cz, w, l, rot) => {
      const g2 = new THREE.BufferGeometry();
      const hw = w / 2, hl = l / 2;
      const cs = Math.cos(rot), sn = Math.sin(rot);
      const pt = (ox, oz) => [cx + ox * cs + oz * sn, groundY + 0.035, cz - ox * sn + oz * cs];
      const a2 = pt(-hw, -hl), b2 = pt(hw, -hl), c2 = pt(hw, hl), d2 = pt(-hw, hl);
      g2.setAttribute('position', new THREE.Float32BufferAttribute([...a2, ...b2, ...c2, ...a2, ...c2, ...d2], 3));
      g2.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
      g2.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1], 2));
      const mm = new THREE.Mesh(g2, paintMat);
      marks.push(mm);
    };
    for (let i = 0; i < dashes.length; i++) { const [dx2, dz2, rot2] = dashes[i]; quad(dx2, dz2, 0.16, 3.0, rot2); }
    for (let i = 0; i < stripes.length; i++) { const [sx2, sz2, sw2, sl2, sr2] = stripes[i]; quad(sx2, sz2, sw2, sl2, sr2); }
    for (let i = 0; i < edges.length; i++) {
      const [ax2, az2, bx2, bz2] = edges[i];
      const L = Math.hypot(bx2 - ax2, bz2 - az2) || 1;
      quad((ax2 + bx2) / 2, (az2 + bz2) / 2, 0.12, L, Math.atan2(bx2 - ax2, bz2 - az2));
    }
    if (marks.length) {
      const mp = mergeAll(marks);
      mp.group.traverse((o) => { if (o.isMesh) { o.frustumCulled = false; o.name = 'roadPaint'; } });
      scene.add(mp.group);
      window.__dzDash = dashes.length; window.__dzEdge = edges.length;
      window.__dzStripe = stripes.length;
    }
    // --- wet patches, one merged mesh, laid just over the tarmac
    if (wets.length) {
      const wm = [];
      for (const [x, z, w, l, rot] of wets) {
        const g3 = new THREE.BufferGeometry();
        const hw = w / 2, hl = l / 2;
        const cs = Math.cos(rot), sn = Math.sin(rot);
        const y = groundY + 0.045;
        const pt = (ox, oz) => [x + ox * cs + oz * sn, y, z - ox * sn + oz * cs];
        const a3 = pt(-hw, -hl), b3 = pt(hw, -hl), c3 = pt(hw, hl), d3 = pt(-hw, hl);
        g3.setAttribute('position', new THREE.Float32BufferAttribute([...a3, ...b3, ...c3, ...a3, ...c3, ...d3], 3));
        g3.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
        g3.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1], 2));
        wm.push(new THREE.Mesh(g3, wetMat));
      }
      const wp = mergeAll(wm);
      wp.group.traverse((o) => { if (o.isMesh) { o.frustumCulled = false; o.name = 'roadWet'; o.renderOrder = 1; } });
      scene.add(wp.group);
      window.__dzWet = wets.length;
    }
  } catch (e) { console.warn('road paint failed', e && e.message); }

  // ---------------------------------------------------------------- buildings
  const placed = [];
  const solids = [];
  window.__solids = solids;
  window.__solidIdx = null;
  const clash = (x, z, r) => placed.some((p) => Math.hypot(p.x - x, p.z - z) < (p.r + r) * 0.8);
  const blockedByRoad = (x, z, own) => {
    for (const o of segs) {
      if (o === own) continue;
      if (distToSeg(x, z, o.a, o.b) < o.w / 2 + WALK + 1.0) return true;
    }
    return false;
  };

  // A solid's collision radius must never reach into the carriageway: the van has
  // to be stopped by the wall it can see, not by an invisible circle in the road.
  const fitSolid = (rec) => {
    let clear = 1e9;
    for (const o of segs) {
      const d = distToSeg(rec.x, rec.z, o.a, o.b) - o.w / 2;
      if (d < clear) clear = d;
    }
    const maxR = Math.max(0.9, clear - 1.25);
    if (rec.r > maxR) rec.r = maxR;
    return rec;
  };
  let full = 0, mid = 0, lod = 0;
  let work = 0;
  let quiet = false;
  let chunks = 0;
  // ---------------------------------------------------------------- mass pass
  // The whole quarter must exist from the first frame: one InstancedMesh holds
  // thousands of cheap blocks in a single draw call, built in milliseconds.
  // Detailed frontages replace the near ones afterwards.
  {
    // road proximity check through a segment grid: fast even for thousands of blocks
    const GC = 40;
    const segGrid = new Map();
    for (const s of segs) {
      const x0 = Math.min(s.a[0], s.b[0]), x1 = Math.max(s.a[0], s.b[0]);
      const z0 = Math.min(s.a[1], s.b[1]), z1 = Math.max(s.a[1], s.b[1]);
      for (let gx = Math.floor(x0 / GC); gx <= Math.floor(x1 / GC); gx++) {
        for (let gz = Math.floor(z0 / GC); gz <= Math.floor(z1 / GC); gz++) {
          const k = gx + ',' + gz;
          let a = segGrid.get(k);
          if (!a) { a = []; segGrid.set(k, a); }
          a.push(s);
        }
      }
    }
    const nearRoad = (x, z) => {
      const gx = Math.floor(x / GC), gz = Math.floor(z / GC);
      for (let ox = -1; ox <= 1; ox++) {
        for (let oz = -1; oz <= 1; oz++) {
          const a = segGrid.get((gx + ox) + ',' + (gz + oz));
          if (!a) continue;
          for (let i = 0; i < a.length; i++) {
            const s = a[i];
            if (distToSeg(x, z, s.a, s.b) < s.w / 2 + 9) return true;
          }
        }
      }
      return false;
    };
    const tMass0 = performance.now();
    const STEP = 15;
    const items = [];
    for (let gx = -half + 6; gx <= half - 6; gx += STEP) {
      for (let gz = -half + 6; gz <= half - 6; gz += STEP) {
        const x = cx + gx + ((h32(gx + 'a' + gz) % 5) - 2) * 0.8;
        const z = cz + gz + ((h32(gz + 'b' + gx) % 5) - 2) * 0.8;
        if (nearRoad(x, z)) continue;
        const hh = h32(`${Math.round(gx)},${Math.round(gz)},mass`);
        const w = 12 + (hh % 6), dd = 11 + ((hh >> 3) % 6);
        items.push({ x, z, w, d: dd, h: (3 + (hh % 3)) * 3.2, rot: ((hh % 4) * Math.PI) / 2, c: hh });
      }
    }
    // ---- continuous frontages: every street gets its wall of buildings from
    // the first frame, so no street ever reads as a bare strip of ground
    const greens = [], awnings = [];
    {
      const WALK = 2.6;
      for (const s of segs) {
        const sdx = s.b[0] - s.a[0], sdz = s.b[1] - s.a[1];
        const L = Math.hypot(sdx, sdz) || 1;
        const ux = sdx / L, uz = sdz / L, nx = -uz, nz = ux;
        for (let t = 7; t < L - 7; t += 11) {
          const px2 = s.a[0] + ux * t, pz2 = s.a[1] + uz * t;
          for (const side of [-1, 1]) {
            const off = s.w / 2 + WALK + 6.2;
            const bx = px2 + nx * off * side, bz = pz2 + nz * off * side;
            let clear = true;
            const gx2 = Math.floor(bx / GC), gz2 = Math.floor(bz / GC);
            for (let ox = -1; ox <= 1 && clear; ox++) {
              for (let oz = -1; oz <= 1 && clear; oz++) {
                const a2 = segGrid.get((gx2 + ox) + ',' + (gz2 + oz));
                if (!a2) continue;
                for (let i2 = 0; i2 < a2.length; i2++) {
                  const o = a2[i2];
                  if (o === s) continue;
                  if (distToSeg(bx, bz, o.a, o.b) < o.w / 2 + WALK + 8.5) { clear = false; break; }
                }
              }
            }
            if (!clear) continue;
            const hh = h32(Math.round(bx * 7) + ':' + Math.round(bz * 7));
            items.push({ x: bx, z: bz, w: 12, d: 9 + (hh % 3), h: (4 + (hh % 4)) * 3.2, rot: Math.atan2(ux, uz), c: hh });
            // street furniture along the kerb: trees, palms and shop awnings
            const kx = px2 + nx * (s.w / 2 + WALK * 0.55) * side;
            const kz = pz2 + nz * (s.w / 2 + WALK * 0.55) * side;
            if (Math.hypot(kx - cx, kz - cz) < 430 && (Math.round(t) % 22) < 11) {
              greens.push([kx, kz, hh]);
            }
            const ax = px2 + nx * (s.w / 2 + WALK + 1.1) * side;
            const az = pz2 + nz * (s.w / 2 + WALK + 1.1) * side;
            if (Math.hypot(ax - cx, az - cz) < 430 && (Math.round(t) % 33) < 11) {
              awnings.push([ax, az, Math.atan2(ux, uz), hh]);
            }
          }
        }
      }
    }
    if (items.length) {
      // mass blocks: eight real facade textures instead of eight flat colours
      const geo = new THREE.BoxGeometry(1, 1, 1);
      const mats = massMats.length ? massMats
        : (facadeMats.length ? facadeMats : [m.facade && (m.facade.weathered || m.facade.plaster)].filter(Boolean));
      for (const it of items) {
        const rec = fitSolid({ x: it.x, z: it.z, r: Math.max(it.w, it.d) * 0.5 });
        placed.push(rec); solids.push(rec);
      }
      const dummy = new THREE.Object3D();
      const col = new THREE.Color();
      for (let bi = 0; bi < mats.length; bi++) {
        const arr = [];
        for (let n2 = bi; n2 < items.length; n2 += mats.length) arr.push(items[n2]);
        if (!arr.length) continue;
        const inst = new THREE.InstancedMesh(geo, mats[bi], arr.length);
        for (let n2 = 0; n2 < arr.length; n2++) {
          const it = arr[n2];
          dummy.position.set(it.x, it.h / 2, it.z);
          dummy.scale.set(it.w, it.h, it.d);
          dummy.rotation.y = it.rot;
          dummy.updateMatrix();
          inst.setMatrixAt(n2, dummy.matrix);
          const warm = [0xc9a97c, 0xb08a63, 0xa87d5a, 0xc4a684, 0xb59473, 0x9e7a5c, 0xcfae86, 0x96785c];
          col.setHex(warm[(it.c >>> 7) % warm.length]).multiplyScalar(0.86 + ((it.c >>> 3) % 4) * 0.04);
          inst.setColorAt(n2, col);
        }
        inst.instanceMatrix.needsUpdate = true;
        if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
        inst.castShadow = true; inst.receiveShadow = true;
        inst.frustumCulled = false;
        scene.add(inst);
      }
      window.__solidIdx = null;
    }
    // ---- trees, palms and awnings: the small stuff that makes a street feel lived in
    try {
      for (let i3 = 0; i3 < greens.length; i3++) {
        const [gx3, gz3, k3] = greens[i3];
        const g = (k3 % 5 === 0) ? palm(m, { height: 6.5 + (k3 % 3) }) : tree(m, { height: 4.4 + (k3 % 3) * 0.6, seed: k3 % 97 });
        if (!g) continue;
        g.position.set(gx3, 0.14, gz3);
        // merge the tree's ~50 parts into a couple of meshes: 25k draw calls killed the phone
        try { const mg = mergeAll([g]); scene.add(mg.group); } catch (e) { scene.add(g); }
      }
      const AWN = [0xc0392b, 0x1f6f8b, 0x2d6a4f, 0xb8860b, 0x6d4c41, 0x8e44ad];
      const awnGeo = new THREE.BoxGeometry(1, 1, 1);
      const awnMats = AWN.map((c) => new THREE.MeshLambertMaterial({ color: c }));
      const awnGroups = AWN.map(() => []);
      for (let i4 = 0; i4 < (window.__noAwning ? 0 : awnings.length); i4++) {
        const [ax2, az2, rot2, k4] = awnings[i4];
        const aw = new THREE.Mesh(awnGeo, awnMats[k4 % AWN.length]);
        aw.scale.set(1.1, 0.1, 4.4);
        aw.position.set(ax2, 2.9, az2);
        aw.rotation.y = rot2;
        aw.castShadow = true;
        awnGroups[k4 % AWN.length].push(aw);
      }
      for (const grp of awnGroups) {
        if (!grp.length) continue;
        try { const mg = mergeAll(grp); scene.add(mg.group); } catch (e) { for (const a of grp) scene.add(a); }
      }
      // ---- real street props from the asset pack: lamps along the kerb, junk by the shops
      try {
        const kit = window.__propKit;
        if (kit && kit.length) {
          const pick = (n) => { const e = kit.find((k) => k.name === n); return e ? e.geometry : null; };
          const lamp = pick('lamp') || pick('lamp2');
          const lamp2 = pick('lamp2');
          const junk = [pick('crate'), pick('wood'), pick('barrel'), pick('tyre')].filter(Boolean);
          const bench = pick('bench');
          const hydrant = pick('hydrant');
          const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0.1 });
          const put = (geo, spots, sc, rotJitter) => {
            if (!geo || !spots.length) return 0;
            const im = new THREE.InstancedMesh(geo, mat, spots.length);
            const d = new THREE.Object3D();
            for (let i = 0; i < spots.length; i++) {
              const sp = spots[i];
              d.position.set(sp[0], sp[2] ?? 0.14, sp[1]);
              d.rotation.set(0, (sp[3] || 0) + (rotJitter ? (Math.sin(i * 12.9898) * 0.5) : 0), 0);
              d.scale.setScalar(sc);
              d.updateMatrix();
              im.setMatrixAt(i, d.matrix);
            }
            im.instanceMatrix.needsUpdate = true;
            im.castShadow = false; im.receiveShadow = false;
            im.frustumCulled = true;
            scene.add(im);
            return spots.length;
          };
          const lampSpots = [], junkSpots = [], benchSpots = [], hydSpots = [];
          for (let i5 = 0; i5 < greens.length; i5++) {
            const g5 = greens[i5];
            if (i5 % 3 === 0) lampSpots.push([g5[0], g5[1], 0.14, 0]);
            else if (i5 % 7 === 1) junkSpots.push([g5[0] + 0.9, g5[1] + 0.9, 0.16, 0]);
            else if (i5 % 11 === 2 && bench) benchSpots.push([g5[0], g5[1], 0.14, 0]);
            else if (i5 % 17 === 3 && hydrant) hydSpots.push([g5[0] + 0.6, g5[1], 0.14, 0]);
          }
          // shop fronts get the rest: lamps and junk right where people walk
          for (let i6 = 0; i6 < awnings.length; i6++) {
            const a6 = awnings[i6];
            if (i6 % 2 === 0) lampSpots.push([a6[0] - 0.6, a6[1] - 0.6, 0.14, 0]);
            else if (i6 % 3 === 0) junkSpots.push([a6[0] + 0.5, a6[1] + 0.5, 0.16, 0]);
            else if (i6 % 5 === 0 && hydrant) hydSpots.push([a6[0] + 0.4, a6[1], 0.14, 0]);
            else if (i6 % 7 === 0 && bench) benchSpots.push([a6[0], a6[1], 0.14, 0]);
          }
          let n = 0;
          n += put(lamp, lampSpots.filter((_, i) => i % 6 === 0), 1.0, 0);
          n += put(lamp2, lampSpots.filter((_, i) => i % 6 === 3), 1.0, 0);
          n += put(junk[0], junkSpots.filter((_, i) => i % 3 === 0), 0.7, 1);
          n += put(junk[1], junkSpots.filter((_, i) => i % 4 === 1), 0.7, 1);
          n += put(junk[2], junkSpots.filter((_, i) => i % 5 === 2), 0.7, 1);
          n += put(junk[3], junkSpots.filter((_, i) => i % 6 === 3), 0.8, 1);
          n += put(bench, benchSpots.filter((_, i) => i % 2 === 0), 1.0, 0);
          n += put(hydrant, hydSpots.filter((_, i) => i % 2 === 0), 0.9, 0);
          console.log('street props placed', n);
          try { window.__lampSpots = lampSpots.map((q) => [q[0], q[1]]); } catch (e) {}
          // ---- kiosks, cafe sets and gas cylinders right on the pavement
          try {
            const kio = [], caf = [], gas = [];
            for (let i7 = 0; i7 < greens.length; i7++) {
              const g7 = greens[i7];
              if (near(g7[0], g7[1]) > 220) continue;
              const h7 = g7[2] || 0;
              if (h7 % 7 === 0 && kio.length < 30) {
                const k = buildKiosk([0x2f6b4f, 0x3a5f8a, 0x8a5a2b][h7 % 3]);
                k.position.set(g7[0], 0.17, g7[1]); k.rotation.y = (h7 % 8) * 0.78;
                kio.push(k);
              } else if (h7 % 5 === 1 && caf.length < 30) {
                const c = buildCafeSet(2 + (h7 % 3));
                c.position.set(g7[0], 0.17, g7[1]);
                caf.push(c);
              } else if (h7 % 4 === 2 && gas.length < 36) {
                const cy = buildGasCylinder([0xd6a13a, 0xc25b3a, 0x6a8f9a][h7 % 3]);
                cy.position.set(g7[0] + 0.55, 0.17, g7[1] + 0.45);
                gas.push(cy);
              }
            }
            let extra = 0;
            for (const arr of [kio, caf, gas]) {
              if (!arr.length) continue;
              try { const mg = mergeAll(arr); scene.add(mg.group); extra += mg.meshes; }
              catch (e) { for (const a of arr) scene.add(a); }
            }
            console.log('alex props', kio.length, caf.length, gas.length, 'meshes', extra);
          } catch (e) { console.warn('alex props failed', e && e.message); }
        }
      } catch (e) { console.warn('props placement failed', e && e.message); }
    } catch (e) { console.warn('street dressing failed', e && e.message); }
    window.__tMass = { ms: Math.round(performance.now() - tMass0), blocks: items.length, solids: solids.length, greens: greens.length, awnings: awnings.length };
    console.log('mass build ms', window.__tMass.ms, 'blocks', items.length, 'solids', solids.length);
    window.__massReady = true;
    try {
      setTimeout(() => {
        import('./props_alex3d.js')
          .then(({ dressAlexandria }) => dressAlexandria(scene, facadeRecs, near))
          .catch((e) => console.warn('facade props failed', e && e.message));
      }, 2200);
    } catch (e) { console.warn('facade props failed', e); }
  }

  let nearFired = false;
  const NEAR_READY = opts.nearReady ?? 120;
  const breathe = async () => { if (quiet) return; if (++work % 24 === 0) await new Promise((r) => setTimeout(r, 0)); };

  // nearest frontages first: the street the player spawns on is built before anything else
  const segDist = (s) => {
    let d = 1e9;
    for (let t = 0; t <= 1.0001; t += 0.25) {
      const px = s.a[0] + (s.b[0] - s.a[0]) * t, pz = s.a[1] + (s.b[1] - s.a[1]) * t;
      d = Math.min(d, near(px, pz));
    }
    return d;
  };
  segs.sort((a, b) => segDist(a) - segDist(b));

  const NEAR_R = opts.nearR ?? 150;   // placeholder ring: no empty street inside this
  const DETAIL_R = opts.detailR ?? 110; // detailed frontages built right after the ring
  let lodOnly = false;
  const facadeRecs = [];
  window.__facadeRecs = facadeRecs;

  // ---- roof clutter: a parapet, a water tank and an aerial on every block, so the
  //      skyline is a broken Alexandrian roofscape instead of a row of clean cubes
  const roofClutter = (w, d, bh, seed, mat) => {
    const out = [];
    const push = (gx, gy, gz, sx, sy, sz, rot) => {
      const g2 = new THREE.BoxGeometry(sx, sy, sz);
      const m2 = new THREE.Mesh(g2, mat);
      m2.position.set(gx, gy, gz);
      if (rot) m2.rotation.y = rot;
      out.push(m2);
    };
    const pw = 0.28, ph = 0.55 + ((seed >> 3) % 4) * 0.12;
    push(0, bh + ph / 2, d / 2 - pw / 2, w, ph, pw, 0);
    push(0, bh + ph / 2, -d / 2 + pw / 2, w, ph, pw, 0);
    push(w / 2 - pw / 2, bh + ph / 2, 0, pw, ph, d, 0);
    push(-w / 2 + pw / 2, bh + ph / 2, 0, pw, ph, d, 0);
    // water tanks: the round black ones on every roof in the city
    const nt = 1 + (seed % 3);
    for (let t = 0; t < nt; t++) {
      const tx = ((seed >> (4 + t * 3)) % 100) / 100 * (w * 0.5) - w * 0.25;
      const tz = ((seed >> (6 + t * 2)) % 100) / 100 * (d * 0.5) - d * 0.25;
      const th = 1.0 + ((seed >> t) % 3) * 0.25;
      const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, th, 10), mat);
      tank.position.set(tx, bh + ph + th / 2, tz);
      out.push(tank);
    }
    // an aerial and its mast
    if (seed % 2 === 0) {
      const mx = (seed % 7) / 7 * (w * 0.4) - w * 0.2;
      push(mx, bh + ph + 1.1, 0, 0.06, 2.2, 0.06, 0);
      push(mx, bh + ph + 2.0, 0, 0.9, 0.05, 0.05, 0);
    }
    return out;
  };


  // per-building tint through vertex colours: one shared material, every wall different
  const tintBox = (geo, seed) => {
    const pal = [0xe8d9b0, 0xd9b98c, 0xc99a74, 0xbfae94, 0xe3d3ae, 0xcfa982, 0xb9b39a, 0xb98a6a, 0xa9b5a5, 0xdcc9a4];
    const c = new THREE.Color(pal[seed % pal.length]);
    const n = geo.attributes.position.count;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
    geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    return geo;
  };

  // ---- real balconies for the blocks that are too far for the full kit:
  //      a concrete slab, an iron railing and the shadow it throws, all instanced
  const balc = [];
  const balconyRailTexture = (() => {
    const W = 128, H = 64;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const c = cv.getContext('2d');
    c.clearRect(0, 0, W, H);
    c.fillStyle = '#2a2e32';
    c.fillRect(0, 0, W, 5);            // top rail
    c.fillRect(0, H - 6, W, 5);        // bottom rail
    for (let x = 4; x < W; x += 9) c.fillRect(x, 0, 3, H);   // bars
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  const balcSlabMat = new THREE.MeshStandardMaterial({ color: 0xb0a898, roughness: 0.97, metalness: 0 });
  const balcRailMat = new THREE.MeshStandardMaterial({
    map: balconyRailTexture, transparent: true, alphaTest: 0.35, side: THREE.DoubleSide,
    color: 0x3a3f43, roughness: 0.55, metalness: 0.45,
  });
  const balcShadowMat = new THREE.MeshBasicMaterial({ color: 0x1a1712, transparent: true, opacity: 0.28, depthWrite: false });
  const buildBalconies = () => {
    if (!balc.length) return;
    const n = balc.length;
    const slab = new THREE.InstancedMesh(new THREE.BoxGeometry(2.7, 0.14, 1.05), balcSlabMat, n);
    const rail = new THREE.InstancedMesh(new THREE.PlaneGeometry(2.7, 1.0), balcRailMat, n);
    const shade = new THREE.InstancedMesh(new THREE.PlaneGeometry(2.7, 1.3), balcShadowMat, n);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    for (let i = 0; i < n; i++) {
      const b = balc[i];
      const nx = Math.sin(b.rot), nz = Math.cos(b.rot);
      const off = b.out || 0.5;
      e.set(0, b.rot, 0); q.setFromEuler(e);
      m.compose(new THREE.Vector3(b.x + nx * off * 0.4, b.y, b.z + nz * off * 0.4), q, new THREE.Vector3(1, 1, 1));
      slab.setMatrixAt(i, m);
      m.compose(new THREE.Vector3(b.x + nx * (off * 0.4 + 0.5), b.y + 0.57, b.z + nz * (off * 0.4 + 0.5)), q, new THREE.Vector3(1, 1, 1));
      rail.setMatrixAt(i, m);
      e.set(-Math.PI / 2, 0, b.rot); q.setFromEuler(e);
      m.compose(new THREE.Vector3(b.x + nx * (off * 0.4 + 0.55), b.y - 0.55, b.z + nz * (off * 0.4 + 0.55)), q, new THREE.Vector3(1, 1, 1));
      shade.setMatrixAt(i, m);
    }
    for (const im of [slab, rail, shade]) { im.instanceMatrix.needsUpdate = true; im.frustumCulled = false; scene.add(im); }
    window.__balc = { n };
  };

  // ---- what makes a street read as Alexandria and not anywhere else:
  //      a neighbourhood mosque, a baladi coffee shop, and a tram on its rails
  const buildAlexandria = () => {
    const sand = new THREE.MeshStandardMaterial({ color: 0xd9caa8, roughness: 0.96 });
    const sandDark = new THREE.MeshStandardMaterial({ color: 0xb8a684, roughness: 0.96 });
    const greenMat = new THREE.MeshStandardMaterial({ color: 0x2f5d4a, roughness: 0.7 });
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x6b4a2f, roughness: 0.9 });
    const metalMat = new THREE.MeshStandardMaterial({ color: 0x8d9499, roughness: 0.5, metalness: 0.6 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x2c3237, roughness: 0.6, metalness: 0.4 });
    const nearSeg = (pred) => {
      let best = null, bd = 1e9;
      for (const s of segs) {
        if (pred && !pred(s)) continue;
        const mx = (s.a[0] + s.b[0]) / 2, mz = (s.a[1] + s.b[1]) / 2;
        const d = Math.hypot(mx - nearX, mz - nearZ);
        if (d < bd) { bd = d; best = s; }
      }
      return best;
    };
    const onSeg = (s, t, off) => {
      const dx = s.b[0] - s.a[0], dz = s.b[1] - s.a[1];
      const L = Math.hypot(dx, dz) || 1;
      const ux = dx / L, uz = dz / L;
      return { x: s.a[0] + dx * t - uz * off, z: s.a[1] + dz * t + ux * off, rot: Math.atan2(ux, uz) };
    };

    // --- mosque: prayer hall, dome, minaret with its balcony
    const ms = nearSeg((s) => s.w >= 7 && s.len > 40);
    if (ms) {
      const p = onSeg(ms, 0.34, -(ms.w / 2 + 13));
      const g = new THREE.Group();
      const hall = new THREE.Mesh(new THREE.BoxGeometry(16, 9, 12), sand);
      hall.position.y = 4.5; g.add(hall);
      const base = new THREE.Mesh(new THREE.BoxGeometry(16.6, 1.1, 12.6), sandDark);
      base.position.y = 9.4; g.add(base);
      const dome = new THREE.Mesh(new THREE.SphereGeometry(5.6, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2), greenMat);
      dome.position.y = 9.9; g.add(dome);
      const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 1.6, 6), metalMat);
      knob.position.y = 15.2; g.add(knob);
      const minaret = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.45, 17, 10), sand);
      minaret.position.set(8.6, 8.5, 4.4); g.add(minaret);
      const balc = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.75, 0.5, 10), sandDark);
      balc.position.set(8.6, 14.4, 4.4); g.add(balc);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(1.3, 3.2, 10), greenMat);
      cap.position.set(8.6, 18.6, 4.4); g.add(cap);
      for (let i = 0; i < 3; i++) {
        const w = new THREE.Mesh(new THREE.BoxGeometry(1.9, 3.0, 0.2), darkMat);
        w.position.set(-5 + i * 5, 4.2, 6.05); g.add(w);
      }
      g.position.set(p.x, 0, p.z);
      g.rotation.y = p.rot;
      g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      scene.add(g);
      window.__mosque = { x: p.x, z: p.z };
    }

    // --- baladi coffee shop: plastic chairs, a table, a shisha, a «قهوة» sign
    const cs = nearSeg((s) => s.w >= 6);
    if (cs) {
      const p = onSeg(cs, 0.62, cs.w / 2 + 3.2);
      const g = new THREE.Group();
      for (let i = 0; i < 4; i++) {
        const t2 = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.06, 12), metalMat);
        t2.position.set((i % 2) * 2.4 - 1.2, 0.72, Math.floor(i / 2) * 2.2 - 1.1);
        g.add(t2);
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.72, 6), metalMat);
        leg.position.set(t2.position.x, 0.36, t2.position.z); g.add(leg);
        for (const [cx2, cz2] of [[-0.75, 0], [0.75, 0]]) {
          const ch = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.06, 0.42), woodMat);
          ch.position.set(t2.position.x + cx2, 0.46, t2.position.z + cz2); g.add(ch);
          const back = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.5, 0.05), woodMat);
          back.position.set(ch.position.x, 0.7, ch.position.z + cz2 * 0.12); g.add(back);
        }
      }
      const sh = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 0.7, 8), metalMat);
      sh.position.set(2.2, 0.35, 1.2); g.add(sh);
      const bowl = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), darkMat);
      bowl.position.set(2.2, 0.76, 1.2); g.add(bowl);
      const cv = document.createElement('canvas'); cv.width = 256; cv.height = 64;
      const cx2 = cv.getContext('2d');
      cx2.fillStyle = '#1d3a5c'; cx2.fillRect(0, 0, 256, 64);
      cx2.fillStyle = '#f4f1e8'; cx2.font = 'bold 40px sans-serif'; cx2.textAlign = 'center'; cx2.textBaseline = 'middle';
      cx2.fillText('قهوة', 128, 34);
      const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(3.0, 0.75), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 }));
      sign.position.set(0, 2.5, -1.4); g.add(sign);
      g.position.set(p.x, 0, p.z);
      g.rotation.y = p.rot + Math.PI;
      g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      scene.add(g);
      window.__cafe = { x: p.x, z: p.z };
    }

    // --- tram: two rails sunk in the asphalt and an old blue tram car waiting
    const ts = nearSeg((s) => s.w >= 9 && s.len > 70);
    if (ts) {
      const dx = ts.b[0] - ts.a[0], dz = ts.b[1] - ts.a[1];
      const L = Math.hypot(dx, dz) || 1;
      const ux = dx / L, uz = dz / L;
      const rot = Math.atan2(ux, uz);
      for (const side of [-0.75, 0.75]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.05, L * 0.8), metalMat);
        rail.position.set((ts.a[0] + ts.b[0]) / 2 - uz * side, groundY + 0.055, (ts.a[1] + ts.b[1]) / 2 + ux * side);
        rail.rotation.y = rot;
        scene.add(rail);
      }
      const car = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(2.5, 2.5, 11), new THREE.MeshStandardMaterial({ color: 0x2f5f8a, roughness: 0.6, metalness: 0.2 }));
      body.position.y = 1.55; car.add(body);
      const roof = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.25, 11), new THREE.MeshStandardMaterial({ color: 0xd9d4c8, roughness: 0.7 }));
      roof.position.y = 2.9; car.add(roof);
      for (let i = -4; i <= 4; i += 1.6) {
        for (const sx of [-1.28, 1.28]) {
          const win = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.9), new THREE.MeshStandardMaterial({ color: 0x11161b, roughness: 0.3, metalness: 0.4 }));
          win.position.set(sx, 2.05, i);
          win.rotation.y = sx > 0 ? Math.PI / 2 : -Math.PI / 2;
          car.add(win);
        }
      }
      const p = onSeg(ts, 0.5, 0);
      car.position.set(p.x, groundY, p.z);
      car.rotation.y = rot;
      car.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      scene.add(car);
      window.__tram = { x: p.x, z: p.z };
    }
  };

  const buildSlots = async (lo, hi) => {
  for (let si = 0; si < segs.length; si++) {
    const s = segs[si];
    const L = s.len;
    const nx = -s._uz, nz = s._ux;
    const setback = s.w / 2 + WALK + 2.2;   // keep the frontage off the camera's back
    for (const side of [-1, 1]) {
      let cursor = 1.0;
      while (cursor < L - 6) {
        const t = cursor / L;
        const px = s.a[0] + (s.b[0] - s.a[0]) * t;
        const pz = s.a[1] + (s.b[1] - s.a[1]) * t;
        const hh = h32(`${Math.round(px)},${Math.round(pz)},${side}`);
        const w = 8.4 + (hh % 5) * 1.15;
        const d = 9.5 + ((hh >> 4) % 4) * 1.5;
        cursor += w + 0.18;
        // two rows deep: the frontage on the kerb, then the block behind it
        for (let row = 0; row < 2; row++) {
        const back = setback + d / 2 + row * (d + 2.4);
        const fx = px + nx * back * side;
        const fz = pz + nz * back * side;
        if (!inBox(fx, fz, -2)) continue;
        if (clash(fx, fz, Math.max(w, d) * 0.45)) continue;
        if (blockedByRoad(fx, fz, s)) continue;

        const dist = near(fx, fz);
        if (dist < lo || dist >= hi) continue;
        if (row === 1 && dist > 220) continue;
        const floors = 3 + (hh % 3);
        const rot = Math.atan2(nx * side, nz * side);
        facadeRecs.push({ x: fx, z: fz, w, d, h: (3 + (hh % 3)) * 3.2, rot, c: hh });
        const shop = (near(fx, fz) < 140 && (hh % 10) < 9)
          ? { sign: SIGNS[(hh >> 3) % SIGNS.length], w: Math.min(4.8, w * 0.56), offset: 0, signBg: SIGN_BG[hh % 4] }
          : null;

        if (lodOnly) {
          // cheap coloured block: stands in until the detailed pass reaches it
          const bh = floors * 3.2;
          const geo = new THREE.BoxGeometry(w, bh, d);
          { const uv0 = geo.attributes.uv; for (let i = 0; i < uv0.count; i++) uv0.setXY(i, uv0.getX(i) * Math.max(1, w / 7.5), uv0.getY(i) * Math.max(1, bh / 5.8)); }
          const mesh = new THREE.Mesh(geo, lodTexMats[hh % lodTexMats.length] || m.facade.weathered);
          mesh.position.set(fx, bh / 2, fz); mesh.rotation.y = rot;
          mesh.castShadow = true; mesh.receiveShadow = true;
          scene.add(mesh); lod++;
          continue;
        }
        if (dist < 85) {
          const g = mergeByMaterial(building(m, {
            width: w, depth: d, floors,
            cols: Math.max(2, Math.min(3, Math.round(w / 4))),
            style: STYLES[hh % STYLES.length], seed: 21 + (hh % 800),
            shop, roofProps: (hh % 3) !== 0,
          }));
          g.position.set(fx, 0, fz); g.rotation.y = rot;
          // balconies that hang off the street face of the close buildings too
          if (balc.length < 2600 && w > 7.0) {
            for (let fl = 1; fl < floors; fl++) balc.push({ x: fx, y: fl * 3.2 + 0.1, z: fz, rot, out: 0.62 });
          }
          { const bb = new THREE.Box3().setFromObject(g); if (bb.min.y > 0.4) g.position.y -= bb.min.y; }
          scene.add(g); full++;
          // ground floor shopfront strip + sign on the street face
          try {
            const gp = new THREE.Mesh(new THREE.PlaneGeometry(w, 3.6), groundMats[hh % groundMats.length]);
            const gu = gp.geometry.attributes.uv;
            for (let i = 0; i < gu.count; i++) gu.setXY(i, gu.getX(i) * Math.max(1, w / 6), gu.getY(i));
            gp.position.set(fx + Math.sin(rot) * (d / 2 + 0.45), 1.8, fz + Math.cos(rot) * (d / 2 + 0.45));
            gp.rotation.y = rot;
            scene.add(gp);
            if (shopSignTex.length && (hh % 2) === 0) {
              const st = shopSignTex[hh % shopSignTex.length];
              const sm = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 0.8), new THREE.MeshStandardMaterial({ map: st, transparent: true, alphaTest: 0.35, roughness: 0.9 }));
              sm.position.set(fx + Math.sin(rot) * (d / 2 + 0.5), 3.25, fz + Math.cos(rot) * (d / 2 + 0.5));
              sm.rotation.y = rot;
              scene.add(sm);
            }
          } catch (e) {}
        } else if (dist < 210) {
          // mid distance: a windowed block (the detailed builder is only worth it up close)
          const bh = floors * 3.2;
          const geo = new THREE.BoxGeometry(w, bh, d);
          { const uv0 = geo.attributes.uv; for (let i = 0; i < uv0.count; i++) uv0.setXY(i, uv0.getX(i) * Math.max(1, w / 7.5), uv0.getY(i) * Math.max(1, bh / 5.8)); }
          // balconies on every floor but the ground one, hanging off the street face
          if (balc.length < 2600 && w > 7.5) {
            for (let fl = 1; fl < floors; fl++) {
              balc.push({ x: fx, y: fl * 3.2 + 0.1, z: fz, rot });
            }
          }
          const midMat = lodTexMats[hh % lodTexMats.length];
          const mesh = new THREE.Mesh(geo, midMat);
          mesh.position.set(fx, bh / 2, fz);
          const roofParts = roofClutter(w, d, bh, hh, midMat);
          for (const rp of roofParts) { rp.castShadow = true; }
          const grp = mergeAll([mesh, ...roofParts]);
          grp.group.position.set(fx, 0, fz); grp.group.rotation.y = rot;
          grp.group.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
          scene.add(grp.group);
          // ground floor: shop shutters, doors, a sign
          try {
            const ggeo = new THREE.BoxGeometry(w + 0.06, 3.6, d + 0.06);
            const guv = ggeo.attributes.uv;
            for (let i = 0; i < guv.count; i++) guv.setXY(i, guv.getX(i) * Math.max(1, w / 6), guv.getY(i));
            const gm = new THREE.Mesh(ggeo, groundMats[hh % groundMats.length]);
            gm.position.set(fx, 1.8, fz); gm.rotation.y = rot; gm.receiveShadow = true;
            scene.add(gm);
            if (shopSignTex.length && (hh % 3) === 0) {
              const st = shopSignTex[hh % shopSignTex.length];
              const sm = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 0.8), new THREE.MeshStandardMaterial({ map: st, transparent: true, alphaTest: 0.35, roughness: 0.9 }));
              sm.position.set(fx + Math.sin(rot) * (d / 2 + 0.09), 3.15, fz + Math.cos(rot) * (d / 2 + 0.09));
              sm.rotation.y = rot;
              scene.add(sm);
            }
          } catch (e) {}
          mid++;
        } else {
          // cheap LOD block: one box with the facade texture, no trim
          const bh = floors * 3.2;
          const geo = new THREE.BoxGeometry(w, bh, d);
          const uv = geo.attributes.uv;
          for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * Math.max(1, w / 7.5), uv.getY(i) * Math.max(1, bh / 5.8));
          const mat = (lodTexMats[hh % lodTexMats.length] || m.facade.weathered);
          const mesh = new THREE.Mesh(geo, mat || new THREE.MeshStandardMaterial({ color: 0xcbb99b }));
          mesh.position.set(fx, bh / 2, fz);
          const roofParts2 = roofClutter(w, d, bh, hh + 17, mat);
          const grp2 = mergeAll([mesh, ...roofParts2]);
          grp2.group.position.set(fx, 0, fz); grp2.group.rotation.y = rot;
          grp2.group.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
          scene.add(grp2.group); lod++;
        }
        if (signTex && row === 0 && dist < 140 && signCount < 40) {
          try {
            const kind = SIGN_KINDS[(hh >> 6) % SIGN_KINDS.length];
            if (!signTex[kind]) throw new Error('no such sign');
            const sw = Math.min(3.6, w * 0.62);
            const sign = spawnSign(signTex, kind, { width: sw, night: true });
            sign.position.set(fx + Math.sin(rot) * (d / 2 + 0.06), 3.15, fz + Math.cos(rot) * (d / 2 + 0.06));
            sign.rotation.y = rot;
            scene.add(sign);
            signCount++;
          } catch (e) { }
        }
        { const rec = fitSolid({ x: fx, z: fz, r: Math.max(w, d) * 0.45 }); placed.push(rec); solids.push(rec); window.__solidIdx = null; }
        await breathe();
        }
      }
    }
    // merge what we have so far and show it at once: nearest frontages first
    if (parts.length) {
      const mc = mergeAll(parts);
      mc.group.traverse((o) => { if (o.isMesh) o.frustumCulled = false; });
      const gc = new THREE.Group();
      gc.name = 'dzChunk';
      gc.add(mc.group);
      scene.add(gc);
      parts = [];
      chunks++;
      // the near ring is done once the next segment is further than NEAR_READY metres
      if (!nearFired && (si === segs.length - 1 || segDist(segs[si + 1]) > NEAR_READY)) {
        nearFired = true;
        window.__tNear = Math.round(performance.now());
        if (opts.onNear) { try { opts.onNear({ chunks: chunks, spots: placed.slice() }); } catch (e) {} }
      }
      await new Promise((r) => setTimeout(r, 0));
    }
  }
  };

  // the whole quarter, nearest frontages first, merged and shown in chunks
  await buildSlots(0, Infinity);
  try { buildBalconies(); } catch (e) { console.warn('balconies failed', e && e.message); }
  try { buildAlexandria(); } catch (e) { console.warn('alexandria props failed', e && e.message); }
  if (opts.onNear && !window.__nearReady) { try { opts.onNear({ chunks, spots: placed.slice() }); } catch (e) {} }
  // solid obstacles for the car (buildings block, so the player never drives through a wall)


  let nearGroup = null;

  // ---------------------------------------------------------------- perimeter
  {
    const edge = half + 4;
    for (let t = -edge; t <= edge; t += 11) {
    if (t % 110 === 0) await new Promise((r) => setTimeout(r, 0));
      const hh = h32('per' + Math.round(t));
      for (const [x, z, rot] of [
        [cx + t, cz - edge, 0], [cx + t, cz + edge, Math.PI],
        [cx - edge, cz + t, Math.PI / 2], [cx + edge, cz + t, -Math.PI / 2],
      ]) {
        const w = 9 + (hh % 4) * 1.2, d = 12, bh = (4 + (hh % 3)) * 3.2;
        const geo = new THREE.BoxGeometry(w, bh, d);
        { const uv0 = geo.attributes.uv; for (let i = 0; i < uv0.count; i++) uv0.setXY(i, uv0.getX(i) * Math.max(1, w / 7.5), uv0.getY(i) * Math.max(1, bh / 5.8)); }
        const mesh = new THREE.Mesh(geo, lodTexMats[hh % lodTexMats.length] || m.facade.weathered);
        mesh.position.set(x, bh / 2, z); mesh.rotation.y = rot;
        mesh.castShadow = true; mesh.receiveShadow = true;
        parts.push(mesh);
      }
    }
  }

  // ---------------------------------------------------------------- street life
  const group0 = [];
  const poleTops = [];
  for (const s of segs) {
    const L = s.len;
    const nx = -s._uz, nz = s._ux;
    const step = 34;
    for (let t = 6; t < L - 6; t += step) {
      const p = [s.a[0] + (s.b[0] - s.a[0]) * (t / L), s.a[1] + (s.b[1] - s.a[1]) * (t / L)];
      if (!inBox(p[0], p[1], -4)) continue;
      const side = ((t / step) | 0) % 2 ? 1 : -1;
      const off = s.w / 2 + 1.1;
      const px = p[0] + nx * off * side, pz = p[1] + nz * off * side;
      const hh = h32(`p${Math.round(px)},${Math.round(pz)}`);
      const rot = Math.atan2(nx * side, nz * side);
      const kind = hh % 7;
      if (kind < 3) {
        const o = streetLamp(m); o.position.set(px, 0, pz); o.rotation.y = rot; props.push(o);
      } else if (kind === 3) {
        const o = powerPole(m); o.position.set(px, 0, pz); props.push(o);
        poleTops.push(new THREE.Vector3(px, 8.4, pz));
      } else if (kind === 4) {
        const o = tree(m, { height: 4.2 + (hh % 12) / 10, seed: hh % 40 });
        o.position.set(px, 0, pz); props.push(o);
      } else if (kind === 5 && hh % 3 === 0) {
        const o = kiosk(m); o.position.set(px, 0, pz); o.rotation.y = rot; props.push(o);
      }
    }
  }
  for (let i = 0; i < poleTops.length - 1; i++) {
    const a = poleTops[i], b = poleTops[i + 1];
    if (a.distanceTo(b) > 40) continue;
    for (const dy of [0, -0.3, -0.6]) props.push(wire(new THREE.Vector3(a.x, a.y + dy, a.z), new THREE.Vector3(b.x, b.y + dy, b.z), { sag: 0.85 }));
  }

  // parked cars + people on the pavements
  const CAR_COLORS = [0xb9bec4, 0x2f3b47, 0x8a2b2b, 0xd8d2c4, 0x2f6f9f, 0x3d5a3a, 0x6b6f74];
  const COATS = [0x2f4a6a, 0x6a3f2f, 0x3a4a3a, 0x5a2f4a, 0x2f3a4a, 0x7a6a4a];
  const SKINS = [0xb98a63, 0xa5724a, 0xc79a72, 0x8d5f3d];
  const billboards = [];
  let cars = 0, people = 0;
  for (const s of segs) {
    const L = s.len;
    const nx = -s._uz, nz = s._ux;
    for (let t = 8; t < L - 8; t += 24) {
      const p = [s.a[0] + (s.b[0] - s.a[0]) * (t / L), s.a[1] + (s.b[1] - s.a[1]) * (t / L)];
      if (!inBox(p[0], p[1], -4)) continue;
      const hh = h32(`c${Math.round(p[0])},${Math.round(p[1])}`);
      if (hh % 2 === 0) {
        const side = hh % 2 ? 1 : -1;
        const car = parkedCar(m, CAR_COLORS[hh % CAR_COLORS.length]);
        car.position.set(p[0] + nx * (s.w / 2 - 1.15) * side, 0, p[1] + nz * (s.w / 2 - 1.15) * side);
        car.rotation.y = Math.atan2(s._ux, s._uz);
        props.push(car); cars++;
      }
      if (hh % 3 !== 1 && billboards.length < 120) {
        const side = hh % 4 < 2 ? 1 : -1;
        const px2 = p[0] + nx * (s.w / 2 + 0.6 + ((hh >> 5) % 14) / 10) * side;
        const pz2 = p[1] + nz * (s.w / 2 + 0.6 + ((hh >> 5) % 14) / 10) * side;
        if (near(px2, pz2) < 240) {
          const ch = makeCharacter(pickKind(hh), 'idle');
          ch.root.position.set(px2, 0.14, pz2);
          ch.setFacing(((hh >> 7) % 2) ? 1 : -1);
          group0.push(ch.root);
          billboards.push(ch);
          people++;
        }
      }
    }
  }

  const mergedB = mergeAll(parts);
  const mergedP = mergeAll(props);
  const group = new THREE.Group();
  group.add(mergedB.group);
  group.add(mergedP.group);
  for (const b of group0) group.add(b);
  scene.add(group);

  const stats = {
    segments: segs.length, buildings: placed.length, full, mid, lod,
    props: props.length, cars, people,
    meshes: mergedB.meshes + mergedP.meshes,
    tris: Math.round(mergedB.tris + mergedP.tris),
    box: S,
  };
  console.log('district', JSON.stringify(stats));
  return { group, stats, billboards, nearGroup, segs };
}
