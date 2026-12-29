/**
 * Alexandria building kit for three.js
 * ------------------------------------
 * Modular, geometry-first buildings: real window openings (extruded walls with
 * holes, so windows are recessed, not painted on), balconies, shopfronts, roof
 * clutter, and street furniture. Pair with loader.js for the PBR textures.
 *
 * Axes: metres, +Y up. Every builder returns a THREE.Group whose front face
 * looks towards +Z, with its base at y = 0 and its footprint centred on x = 0.
 */

import * as THREE from 'three';

/* ------------------------------------------------------------------ */
/* materials                                                           */
/* ------------------------------------------------------------------ */

/**
 * Build every material the kit needs.
 * @param {(name:string, opts:object)=>Promise<THREE.Material>} material  loader.material
 */
export async function createMaterials(material) {
  const m = {
    facade: {
      old:     await material('facade_cracked', { repeat: 1 }),
      plaster: await material('facade_plaster_brick', { repeat: 1 }),
      tile:    await material('facade_concrete_panel', { repeat: 1 }),
      panel:   await material('facade_concrete_panel', { repeat: 1 }),
      brick:   await material('brick_red', { repeat: 1 }),
      paint:   await material('facade_plaster_brick', { repeat: 1, color: 0x9db6c9 }),
      grey:    await material('plaster_grey', { repeat: 1 }),
      weathered: await material('plaster_weathered', { repeat: 1 }),
      beige:   await material('plaster_beige', { repeat: 1 }),
    },
    stone:    await material('stone_granite', { repeat: 1 }),
    concrete: await material('concrete_worn', { metersWide: 4, metersHigh: 4 }),
    pavement: await material('sidewalk_paving', { metersWide: 3, metersHigh: 3 }),
    shutter:  await material('metal_shutter', { metersWide: 3, metersHigh: 2.6, roughness: 0.85 }),
    awning:   await material('awning_stripes', { repeat: 1 }),
  };
  m.awning.side = THREE.DoubleSide;
  // every shop's canvas has faded a different way
  m.awningTints = [0xffffff, 0xd6c6b0, 0xc4cfc6, 0xe2d2bc, 0xcfc9bd].map((c) => {
    const a = m.awning.clone();
    a.color = new THREE.Color(c);
    return a;
  });

  m.glass = new THREE.MeshPhysicalMaterial({
    color: 0x76888f, metalness: 0.3, roughness: 0.11, envMapIntensity: 2.4,
    clearcoat: 1, clearcoatRoughness: 0.04, transparent: true, opacity: 0.94,
  });
  m.glassLit = new THREE.MeshStandardMaterial({ color: 0x2a2018, roughness: 0.55, emissive: 0xffb257, emissiveIntensity: 0.35 });
  m.frame = new THREE.MeshStandardMaterial({ color: 0x3a4046, roughness: 0.6, metalness: 0.35 });
  m.frameLight = new THREE.MeshStandardMaterial({ color: 0xb9bdc0, roughness: 0.5, metalness: 0.3 });
  m.sill = new THREE.MeshStandardMaterial({ color: 0xb3a892, roughness: 0.92 });
  // balcony slabs, parapets and cornices are bare stained concrete, never white
  m.balcony = await material('facade_cracked', { metersWide: 2.6, metersHigh: 2.6, color: 0xb8b1a1, roughness: 0.97 });
  m.railing = new THREE.MeshStandardMaterial({ color: 0x4b5257, roughness: 0.5, metalness: 0.55 });
  m.railPaint = new THREE.MeshStandardMaterial({ color: 0x2f5d4a, roughness: 0.65, metalness: 0.2 });
  m.metal = new THREE.MeshStandardMaterial({ color: 0x8d9499, roughness: 0.45, metalness: 0.8 });
  m.darkMetal = new THREE.MeshStandardMaterial({ color: 0x2c3237, roughness: 0.55, metalness: 0.6 });
  m.white = new THREE.MeshStandardMaterial({ color: 0xdad6cc, roughness: 0.8 });
  m.ac = new THREE.MeshStandardMaterial({ color: 0xd9dbd8, roughness: 0.62, metalness: 0.2 });
  m.wood = new THREE.MeshStandardMaterial({ color: 0x6b4a2f, roughness: 0.85 });
  m.leaf = new THREE.MeshStandardMaterial({ color: 0x3f6b3a, roughness: 0.9 });
  m.leafDeep = new THREE.MeshStandardMaterial({ color: 0x2b4a2c, roughness: 0.95 });
  m.cloth = [0xe6e3da, 0x3f5d63, 0x9a9a94, 0xc9bfa8, 0x35404a, 0xdcd6c6, 0x8a5148].map(
    (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.95, side: THREE.DoubleSide })
  );
  m.leafDry = new THREE.MeshStandardMaterial({ color: 0x6d7a3e, roughness: 0.9 });
  m.bark = new THREE.MeshStandardMaterial({ color: 0x6a5643, roughness: 0.95 });
  m.inside = new THREE.MeshStandardMaterial({ color: 0x2b3034, roughness: 0.95 });
  // faded Mediterranean palette: nothing here is white
  m.tints = [0xf4eeda, 0xe9e0c8, 0xf7f2e2, 0xe4d9bf, 0xefe6cf, 0xf1e8d6, 0xe6dcc4, 0xf8f3e6].map(
    (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 1, metalness: 0 })
  );
  m.curtains = [0x7c5c4c, 0x4a5c68, 0x6f6854, 0x8e897b, 0x4f5c48, 0x5d4b52].map(
    (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.95 })
  );
  m.tankPlastic = [0x2b6f8f, 0x1d1f22, 0xd8d3c6].map(
    (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.45, metalness: 0.1 })
  );
  return m;
}

/** Extruded walls carry UVs in metres, so the map repeat becomes 1 / tile. */
const _uvCache = new Map();
export function worldUV(mat, tile = 3) {
  const key = mat.uuid + '|' + tile;
  const hit = _uvCache.get(key);
  if (hit) return hit;
  const c = mat.clone();
  for (const k of ['map', 'normalMap', 'roughnessMap']) {
    if (c[k]) { c[k] = c[k].clone(); c[k].needsUpdate = true; c[k].repeat.set(1 / tile, 1 / tile); }
  }
  _uvCache.set(key, c);
  return c;
}

/* ------------------------------------------------------------------ */
/* small helpers                                                       */
/* ------------------------------------------------------------------ */

const G = (name) => { const g = new THREE.Group(); g.name = name || 'part'; return g; };

function mesh(geo, mat, x = 0, y = 0, z = 0, cast = true) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = cast; m.receiveShadow = true;
  return m;
}
function box(mat, w, h, d, x = 0, y = 0, z = 0, cast = true) {
  return mesh(new THREE.BoxGeometry(w, h, d), mat, x, y, z, cast);
}

/* ------------------------------------------------------------------ */
/* window + balcony + fittings                                         */
/* ------------------------------------------------------------------ */

/**
 * A window that sits inside a wall opening. Origin is the centre of the
 * opening, the pane faces +Z, the wall surface is at z = 0 and the reveal goes
 * back to z = -depth.
 */
export function windowUnit(m, { w = 1.2, h = 1.5, depth = 0.22, lit = false, bars = false, shutters = false, curtain = null } = {}) {
  const g = G('window');
  if (curtain !== null && m.curtains) {
    const cm = m.curtains[curtain % m.curtains.length];
    const cw = (w - 0.1) * (0.55 + (curtain % 3) * 0.15);
    const cp = new THREE.Mesh(new THREE.PlaneGeometry(cw, h - 0.12), cm);
    cp.position.set((curtain % 2 ? -1 : 1) * (w / 2 - cw / 2 - 0.03), 0, -depth + 0.14);
    g.add(cp);
  }
  const glassMat = lit ? m.glassLit : m.glass;
  const pane = mesh(new THREE.PlaneGeometry(w - 0.08, h - 0.08), glassMat, 0, 0, -depth + 0.05, false);
  g.add(pane);
  // reveal: four inner faces so the opening reads as a real hole
  const rev = 0.09;
  g.add(box(m.sill, w, rev, depth, 0, h / 2 - rev / 2, -depth / 2, false));
  g.add(box(m.sill, w, rev, depth, 0, -h / 2 + rev / 2, -depth / 2, false));
  g.add(box(m.sill, rev, h, depth, -w / 2 + rev / 2, 0, -depth / 2, false));
  g.add(box(m.sill, rev, h, depth, w / 2 - rev / 2, 0, -depth / 2, false));
  // frame bars
  const fw = 0.055;
  g.add(box(m.frame, w, fw, 0.06, 0, h / 2 - fw / 2, -0.03, false));
  g.add(box(m.frame, w, fw, 0.06, 0, -h / 2 + fw / 2, -0.03, false));
  g.add(box(m.frame, fw, h, 0.06, -w / 2 + fw / 2, 0, -0.03, false));
  g.add(box(m.frame, fw, h, 0.06, w / 2 - fw / 2, 0, -0.03, false));
  g.add(box(m.frame, fw * 0.8, h, 0.05, 0, 0, -0.04, false));
  // sill sticking out of the wall
  g.add(box(m.sill, w + 0.16, 0.07, 0.14, 0, -h / 2 - 0.035, 0.03));
  if (bars) {
    for (let i = 1; i < 6; i++) {
      g.add(box(m.railing, 0.022, h - 0.1, 0.022, -w / 2 + (w / 6) * i, 0, 0.02, false));
    }
    g.add(box(m.railing, w - 0.04, 0.03, 0.03, 0, h / 2 - 0.09, 0.02, false));
  }
  if (shutters) {
    const sw = w / 2 - 0.03;
    g.add(box(m.darkMetal, sw, h - 0.06, 0.05, -w / 4, 0, 0.05, false));
    g.add(box(m.darkMetal, sw, h - 0.06, 0.05, w / 4, 0, 0.05, false));
  }
  return g;
}

/** Concrete balcony slab with a solid parapet and a metal top rail. */
export function balcony(m, { w = 2.6, d = 1.1, rail = 'solid' } = {}) {
  const g = G('balcony');
  const sm = m.balcony || m.sill;
  g.add(box(sm, w, 0.14, d, 0, 0, d / 2 - 0.02));
  if (rail === 'bars') {
    g.add(box(m.railing, w, 0.05, 0.05, 0, 0.95, d - 0.05, false));
    g.add(box(m.railing, 0.05, 0.05, d, -w / 2 + 0.03, 0.95, d / 2, false));
    g.add(box(m.railing, 0.05, 0.05, d, w / 2 - 0.03, 0.95, d / 2, false));
    for (let i = 0; i <= Math.round(w / 0.26); i++) {
      g.add(box(m.railing, 0.024, 0.9, 0.024, -w / 2 + 0.06 + i * 0.26, 0.52, d - 0.05, false));
    }
    for (let i = 0; i < Math.round(d / 0.26); i++) {
      g.add(box(m.railing, 0.024, 0.9, 0.024, -w / 2 + 0.03, 0.52, 0.12 + i * 0.26, false));
      g.add(box(m.railing, 0.024, 0.9, 0.024, w / 2 - 0.03, 0.52, 0.12 + i * 0.26, false));
    }
  } else if (rail === 'glass') {
    g.add(box(sm, w, 0.08, 0.09, 0, 0.98, d - 0.05, false));
    const gp = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.1, 0.85), m.glass);
    gp.position.set(0, 0.52, d - 0.06);
    g.add(gp);
    g.add(box(sm, 0.1, 0.95, d, -w / 2 + 0.05, 0.5, d / 2));
    g.add(box(sm, 0.1, 0.95, d, w / 2 - 0.05, 0.5, d / 2));
  } else {
    g.add(box(sm, w, 0.86, 0.1, 0, 0.5, d - 0.05));
    g.add(box(sm, 0.1, 0.86, d, -w / 2 + 0.05, 0.5, d / 2));
    g.add(box(sm, 0.1, 0.86, d, w / 2 - 0.05, 0.5, d / 2));
    g.add(box(m.railing, w, 0.04, 0.08, 0, 0.95, d - 0.05, false));
  }
  return g;
}

/** Split air-conditioner hanging on a wall. */
export function acUnit(m) {
  const g = G('ac');
  g.add(box(m.ac, 0.78, 0.52, 0.34, 0, 0, 0.17));
  g.add(box(m.darkMetal, 0.62, 0.34, 0.03, 0, 0, 0.345, false));
  g.add(box(m.metal, 0.72, 0.05, 0.36, 0, -0.29, 0.18, false));
  return g;
}

/** Satellite dish on a short bracket. */
export function satelliteDish(m) {
  const g = G('dish');
  const dish = new THREE.Mesh(new THREE.SphereGeometry(0.52, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2.8), m.white);
  dish.rotation.set(1.15, 0.5, 0);
  dish.position.set(0, 0.5, 0.15);
  dish.castShadow = true;
  g.add(dish);
  g.add(box(m.darkMetal, 0.06, 0.5, 0.06, 0, 0.22, 0));
  return g;
}

/** Painted shop sign board with Arabic or Latin text. */
const _signCache = new Map();
export function signBoard(m, text, { width = 4.4, height = 0.8, bg = '#f4f1e8', fg = '#1b2a3a', emissive = 0.05 } = {}) {
  const sk = `${text}|${bg}|${fg}|${width}|${height}`;
  const cached = _signCache.get(sk);
  if (cached) return cached;
  const cv = document.createElement('canvas');
  cv.width = 1024; cv.height = Math.round(1024 * height / width);
  const ctx = cv.getContext('2d');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.strokeStyle = fg; ctx.lineWidth = Math.max(6, cv.height * 0.05);
  ctx.strokeRect(ctx.lineWidth / 2, ctx.lineWidth / 2, cv.width - ctx.lineWidth, cv.height - ctx.lineWidth);
  ctx.fillStyle = fg;
  ctx.font = `bold ${Math.round(cv.height * 0.5)}px "Noto Sans Arabic", system-ui, sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.direction = 'rtl';
  ctx.fillText(text, cv.width / 2, cv.height / 2 + cv.height * 0.03);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.55, metalness: 0.05, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: emissive });
  const g = G('sign');
  g.add(mesh(new THREE.BoxGeometry(width, height, 0.1), [mat, mat, mat, mat, mat, mat], 0, 0, 0));
  _signCache.set(sk, g);
  return g;
}

/** Sloped canvas awning with a valance. Hangs off the +Z face of a shop. */
export function awning(m, { width = 4.6, drop = 1.7, tilt = 0.32, mat = null } = {}) {
  const g = G('awning');
  const am = mat || m.awning;
  const len = drop / Math.cos(tilt);
  const zc = Math.cos(tilt) * drop / 2;
  const yc = -Math.sin(tilt) * drop / 2;
  const aw = mesh(new THREE.BoxGeometry(width, 0.045, len), am, 0, yc, zc);
  aw.rotation.x = tilt;
  g.add(aw);
  const val = mesh(new THREE.BoxGeometry(width, 0.34, 0.04), am, 0, yc * 2 - 0.16, zc * 2);
  g.add(val);
  for (const s of [-1, 1]) {
    g.add(box(m.darkMetal, 0.05, 0.05, len, s * (width / 2 - 0.05), yc, zc, false));
  }
  return g;
}

/** Rooftop water tank on a stand. */
export function waterTank(m, { plastic = null } = {}) {
  const g = G('tank');
  if (plastic !== null && m.tankPlastic) {
    const t = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 1.1, 14), m.tankPlastic[plastic % m.tankPlastic.length]);
    t.position.y = 0.75; t.castShadow = true; g.add(t);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.64, 0.64, 0.07, 14), m.tankPlastic[plastic % m.tankPlastic.length]);
    cap.position.y = 1.33; g.add(cap);
    return g;
  }
  const t = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.72, 1.25, 14), m.darkMetal);
  t.position.y = 0.95; t.castShadow = true;
  g.add(t);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.74, 0.74, 0.08, 14), m.metal);
  cap.position.y = 1.6; g.add(cap);
  for (const [x, z] of [[-0.45, -0.45], [0.45, -0.45], [-0.45, 0.45], [0.45, 0.45]]) {
    g.add(box(m.darkMetal, 0.07, 0.35, 0.07, x, 0.17, z, false));
  }
  return g;
}

/** Flat clothing silhouettes: a towel is a rectangle, a shirt is not. */
export function clothGeometry(kind, w, h) {
  const s = new THREE.Shape();
  const hw = w / 2, hh = h / 2;
  if (kind === 'shirt') {
    s.moveTo(-hw * 0.34, -hh);
    s.lineTo(hw * 0.34, -hh);
    s.lineTo(hw * 0.34, hh * 0.28);
    s.lineTo(hw, hh * 0.52);
    s.lineTo(hw * 0.82, hh);
    s.lineTo(hw * 0.34, hh * 0.74);
    s.lineTo(hw * 0.34, hh);
    s.lineTo(-hw * 0.34, hh);
    s.lineTo(-hw * 0.34, hh * 0.74);
    s.lineTo(-hw * 0.82, hh);
    s.lineTo(-hw, hh * 0.52);
    s.lineTo(-hw * 0.34, hh * 0.28);
  } else if (kind === 'trousers') {
    s.moveTo(-hw * 0.6, hh);
    s.lineTo(hw * 0.6, hh);
    s.lineTo(hw * 0.62, -hh * 0.2);
    s.lineTo(hw * 0.16, -hh);
    s.lineTo(hw * 0.04, -hh * 0.1);
    s.lineTo(-hw * 0.04, -hh * 0.1);
    s.lineTo(-hw * 0.16, -hh);
    s.lineTo(-hw * 0.62, -hh * 0.2);
  } else if (kind === 'dress') {
    s.moveTo(-hw * 0.5, hh);
    s.lineTo(hw * 0.5, hh);
    s.lineTo(hw * 0.2, hh * 0.1);
    s.lineTo(hw, -hh);
    s.lineTo(-hw, -hh);
    s.lineTo(-hw * 0.2, hh * 0.1);
  } else {
    s.moveTo(-hw, -hh); s.lineTo(hw, -hh); s.lineTo(hw, hh); s.lineTo(-hw, hh);
  }
  s.closePath();
  return new THREE.ShapeGeometry(s);
}

/** Washing line strung with laundry, very common on Alexandria roofs. */
export function laundryLine(m, { length = 3.4, colors = [0xd8d2c4, 0x4f6f8a, 0xa8452f, 0xdedad2] } = {}) {
  const g = G('laundry');
  for (const s of [-1, 1]) g.add(box(m.metal, 0.05, 1.1, 0.05, s * length / 2, 0.55, 0, false));
  const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, length, 4), m.metal);
  rope.rotation.z = Math.PI / 2; rope.position.y = 1.05;
  g.add(rope);
  let x = -length / 2 + 0.35;
  let i = 0;
  while (x < length / 2 - 0.3) {
    const w = 0.42 + (i % 3) * 0.12;
    const cm = (m.cloth && m.cloth[i % m.cloth.length]) || new THREE.MeshStandardMaterial({ color: colors[i % colors.length], roughness: 0.95, side: THREE.DoubleSide });
    const kinds = ['shirt', 'towel', 'trousers', 'towel', 'dress', 'towel'];
    const cloth = new THREE.Mesh(clothGeometry(kinds[i % kinds.length], w, 0.5 + (i % 2) * 0.18), cm);
    cloth.position.set(x + w / 2, 0.78, 0.01);
    cloth.castShadow = true;
    g.add(cloth);
    x += w + 0.18; i++;
  }
  return g;
}

/** Roof parapet wall around a rectangle. */
export function parapet(m, { width, depth, height = 0.9, thickness = 0.22 }) {
  const g = G('parapet');
  const sm = m.balcony || m.sill;
  g.add(box(sm, width, height, thickness, 0, height / 2, depth / 2 - thickness / 2));
  g.add(box(sm, width, height, thickness, 0, height / 2, -depth / 2 + thickness / 2));
  g.add(box(sm, thickness, height, depth - thickness * 2, -width / 2 + thickness / 2, height / 2, 0));
  g.add(box(sm, thickness, height, depth - thickness * 2, width / 2 - thickness / 2, height / 2, 0));
  return g;
}

/* ------------------------------------------------------------------ */
/* walls with real openings                                            */
/* ------------------------------------------------------------------ */

function seeded(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

/**
 * A wall slab of `width` x `height` with rectangular holes, plus the window
 * units that fill them. The visible surface is at z = 0, the slab runs back to
 * z = -thickness.
 */
export function wallWithWindows(m, {
  width, height, cols = 3, winW = 1.2, winH = 1.6, sillY = 0.9,
  mat, tile = 3, thickness = 0.3, litChance = 0, barsChance = 0, shuttersChance = 0, seed = 1, arch = false,
} = {}) {
  const g = G('wall');
  const rand = seeded(seed);
  const shape = new THREE.Shape();
  shape.moveTo(-width / 2, 0);
  shape.lineTo(width / 2, 0);
  shape.lineTo(width / 2, height);
  shape.lineTo(-width / 2, height);
  shape.closePath();

  const spacing = width / cols;
  const holes = [];
  for (let i = 0; i < cols; i++) {
    const cx = -width / 2 + spacing * (i + 0.5);
    const w = Math.min(winW, spacing - 0.55);
    const y0 = sillY, y1 = sillY + winH;
    const p = new THREE.Path();
    if (arch) {
      const r = w / 2;
      p.moveTo(cx - r, y0);
      p.lineTo(cx + r, y0);
      p.lineTo(cx + r, y1 - r);
      p.absarc(cx, y1 - r, r, 0, Math.PI, false);
      p.lineTo(cx - r, y0);
      p.closePath();
    } else {
      p.moveTo(cx - w / 2, y0);
      p.lineTo(cx + w / 2, y0);
      p.lineTo(cx + w / 2, y1);
      p.lineTo(cx - w / 2, y1);
      p.closePath();
    }
    shape.holes.push(p);
    holes.push({ cx, w, y0, y1, arch });
  }

  const geo = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false, curveSegments: 1, steps: 1 });
  geo.translate(0, 0, -thickness);
  const wall = new THREE.Mesh(geo, worldUV(mat, tile));
  wall.castShadow = true; wall.receiveShadow = true;
  g.add(wall);

  for (const h of holes) {
    const u = windowUnit(m, {
      w: h.w, h: winH, depth: thickness,
      lit: rand() < litChance,
      bars: rand() < barsChance,
      shutters: rand() < shuttersChance,
      curtain: rand() < 0.8 ? Math.floor(rand() * 6) : null,
    });
    u.position.set(h.cx, (h.y0 + h.y1) / 2, 0);
    g.add(u);
  }
  g.userData.holes = holes;
  return g;
}

/** A ground floor with a shop opening (glass front, sign, awning) or a doorway. */
export function groundFloor(m, {
  width, height = 4.2, mat, tile = 3, thickness = 0.3,
  shop = null, door = true, seed = 3, garage = null,
} = {}) {
  const g = G('ground');
  const rand = seeded(seed);
  const shape = new THREE.Shape();
  shape.moveTo(-width / 2, 0);
  shape.lineTo(width / 2, 0);
  shape.lineTo(width / 2, height);
  shape.lineTo(-width / 2, height);
  shape.closePath();

  let opening = null;
  if (shop) {
    const w = Math.min(shop.w ?? 4.0, width - 1.6);
    const h = shop.h ?? 2.9;
    const cx = shop.offset ?? 0;
    const p = new THREE.Path();
    p.moveTo(cx - w / 2, 0.02);
    p.lineTo(cx + w / 2, 0.02);
    p.lineTo(cx + w / 2, h);
    p.lineTo(cx - w / 2, h);
    p.closePath();
    shape.holes.push(p);
    opening = { cx, w, h };
  } else if (door || garage) {
    const w = garage ? garage.w : 1.15, h = garage ? garage.h : 2.3;
    const cx = garage ? garage.offset : -width / 2 + 1.4;
    const p = new THREE.Path();
    p.moveTo(cx - w / 2, 0.02);
    p.lineTo(cx + w / 2, 0.02);
    p.lineTo(cx + w / 2, h);
    p.lineTo(cx - w / 2, h);
    p.closePath();
    shape.holes.push(p);
    opening = { cx, w, h, isDoor: true };
  }

  const geo = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false, curveSegments: 1, steps: 1 });
  geo.translate(0, 0, -thickness);
  const wall = new THREE.Mesh(geo, worldUV(mat, tile));
  wall.castShadow = true; wall.receiveShadow = true;
  g.add(wall);

  if (opening && opening.isDoor) {
    const d = box(m.wood, opening.w - 0.06, opening.h - 0.04, 0.08, opening.cx, opening.h / 2, -0.12);
    g.add(d);
    g.add(box(m.darkMetal, 0.05, 0.05, 0.06, opening.cx + opening.w / 2 - 0.2, opening.h * 0.5, -0.05, false));
  }

  if (opening && opening.isDoor && shop === null && garage) {
    const g2 = garage;
    g.add(mesh(new THREE.PlaneGeometry(g2.w, g2.h), m.shutter, g2.offset, g2.h / 2, -0.1, false));
    g.add(box(m.darkMetal, g2.w + 0.2, 0.18, 0.16, g2.offset, g2.h + 0.05, -0.05, false));
    for (const s of [-1, 1]) g.add(box(m.darkMetal, 0.14, g2.h + 0.2, 0.16, g2.offset + s * (g2.w / 2 + 0.07), g2.h / 2, -0.05, false));
  }

  if (opening && !opening.isDoor) {
    // glass shopfront: mullions, a door leaf, a base panel
    const { cx, w, h } = opening;
    g.add(mesh(new THREE.PlaneGeometry(w - 0.12, h - 0.35), m.glass, cx, h / 2 + 0.1, -0.24, false));
    g.add(box(m.darkMetal, w, 0.3, 0.16, cx, 0.16, -0.16, false));
    const bars = 4;
    for (let i = 0; i <= bars; i++) {
      g.add(box(m.frameLight, 0.05, h, 0.1, cx - w / 2 + (w / bars) * i, h / 2, -0.18, false));
    }
    g.add(box(m.frameLight, w, 0.06, 0.1, cx, h - 0.03, -0.18, false));
    g.add(box(m.frameLight, w, 0.06, 0.1, cx, 0.34, -0.18, false));
    // door leaf inside the front
    g.add(box(m.frameLight, 0.05, h - 0.4, 0.06, cx + w * 0.25, h / 2 - 0.1, -0.14, false));
    if (shop.sign) {
      const s = signBoard(m, shop.sign, { width: Math.min(w + 1.0, width - 0.6), height: 0.78, bg: shop.signBg ?? '#f4f1e8', fg: shop.signFg ?? '#1b2a3a' });
      s.position.set(cx, h + 0.62, 0.02);
      g.add(s);
    }
    if (shop.awning !== false) {
      const awMat = m.awningTints ? m.awningTints[Math.abs(seed ?? 1) % m.awningTints.length] : m.awning;
      const a = awning(m, { width: Math.min(w + 0.9, width - 0.5), drop: shop.drop ?? 1.6, mat: awMat });
      a.position.set(cx, h + 0.12, 0.05);
      g.add(a);
    }
    if (shop.shutter) {
      const sh = mesh(new THREE.PlaneGeometry(w - 0.08, h - 0.12), m.shutter, cx, h / 2, -0.10, false);
      g.add(sh);
    }
  }
  return g;
}

/* ------------------------------------------------------------------ */
/* whole buildings                                                     */
/* ------------------------------------------------------------------ */

export const STYLES = {
  old:     { tile: 4.2, mat: 'old',     winW: 1.15, winH: 1.85, floorHeight: 3.35, groundHeight: 4.6, balcony: 'bars',  barsChance: 0.55, shutterChance: 0.25, litChance: 0.12, arch: true, cornice: true, iron: true },
  plaster: { tile: 4.0, mat: 'plaster', winW: 1.20, winH: 1.60, floorHeight: 3.10, groundHeight: 4.2, balcony: 'solid', barsChance: 0.2,  shutterChance: 0.15, litChance: 0.1 },
  modern:  { tile: 3.2, mat: 'tile',    winW: 1.60, winH: 1.70, floorHeight: 3.00, groundHeight: 3.9, balcony: 'solid', barsChance: 0.05, shutterChance: 0,    litChance: 0.15, glassRail: true },
  brick:   { tile: 2.8, mat: 'brick',   winW: 0.95, winH: 1.35, floorHeight: 3.00, groundHeight: 3.6, balcony: 'none',  barsChance: 0.3,  shutterChance: 0.2,  litChance: 0.1, cornice: true, garage: true },
  office:  { tile: 4.2, mat: 'panel',   winW: 2.30, winH: 1.35, floorHeight: 3.60, groundHeight: 4.4, balcony: 'none',  barsChance: 0,    shutterChance: 0,    litChance: 0.3 },
  weathered: { tile: 3.6, mat: 'weathered', winW: 1.1, winH: 1.7, floorHeight: 3.2, groundHeight: 4.1, balcony: 'bars', barsChance: 0.4, shutterChance: 0.3, litChance: 0.1, cornice: true },
  paint:   { tile: 6.0, mat: 'paint',   winW: 1.25, winH: 1.65, floorHeight: 3.15, groundHeight: 4.3, balcony: 'solid', barsChance: 0.25, shutterChance: 0.1,  litChance: 0.12 },
};

/**
 * Build one building.
 * @param {object} m  materials from createMaterials()
 * @param {object} o
 * @param {number} o.width   street frontage (m)
 * @param {number} o.depth   depth into the block (m)
 * @param {number} o.floors  upper floors above the ground floor
 * @param {string} o.style   key of STYLES
 * @param {object|null} o.shop  { sign, w, h, offset, shutter, awning } on the +Z face
 * @param {number} o.seed
 */
export function building(m, o = {}) {
  const st = STYLES[o.style ?? 'old'];
  const width = o.width ?? 12;
  const depth = o.depth ?? 11;
  const floors = o.floors ?? 4;
  const fh = o.floorHeight ?? st.floorHeight;
  const gh = o.groundHeight ?? st.groundHeight;
  const baseMat = o.mat ?? m.facade[st.mat];
  // every building gets its own faded tint so neighbours never match
  const tint = (m.tints ?? [])[(o.seed ?? 7) % Math.max(1, (m.tints ?? []).length)];
  const mat = tint ? (() => { const c = baseMat.clone(); c.color = tint.color.clone(); return c; })() : baseMat;
  const tile = o.tile ?? st.tile ?? 3.4;
  const rand = seeded(o.seed ?? 7);
  const g = G('building');

  const balconyX = [];
  const cols = o.cols ?? Math.max(2, Math.round((width - 1.2) / 3.1));
  const colsSide = Math.max(1, Math.round((depth - 1.4) / 3.4));
  const sillY = Math.max(0.55, (fh - st.winH) * 0.45);

  // ground floor, front face carries the shop
  const garage = (o.garage ?? st.garage) ? { w: 3.0 + rand() * 0.8, h: 2.6, offset: -width / 2 + 2.2 } : null;
  const gf = groundFloor(m, { width, height: gh, mat, tile, shop: o.shop ?? null, door: o.door !== false, seed: (o.seed ?? 7) + 1, garage });
  g.add(gf);

  // upper floors: front + two sides + back
  for (let i = 0; i < floors; i++) {
    const y = gh + i * fh;
    const lit = st.litChance + (i > 1 ? 0.05 : 0);
    const jitter = (rand() - 0.5) * 0.12;
    const front = wallWithWindows(m, {
      width, height: fh, cols, winW: st.winW * (0.94 + rand() * 0.12), winH: st.winH, sillY: sillY + jitter,
      mat, tile, litChance: lit, barsChance: st.barsChance, shuttersChance: st.shutterChance, arch: st.arch,
      seed: (o.seed ?? 7) * 31 + i * 7 + 1,
    });
    front.position.set(0, y, 0);
    g.add(front);

    const back = wallWithWindows(m, {
      width, height: fh, cols: Math.max(2, cols - 1), winW: st.winW, winH: st.winH, sillY,
      mat, tile, litChance: lit, seed: (o.seed ?? 7) * 17 + i * 5 + 2,
    });
    back.position.set(0, y, -depth);
    back.rotation.y = Math.PI;
    g.add(back);

    for (const s of [-1, 1]) {
      const side = wallWithWindows(m, {
        width: depth, height: fh, cols: colsSide, winW: st.winW, winH: st.winH, sillY,
        mat, tile, litChance: lit * 0.6, seed: (o.seed ?? 7) * 13 + i * 3 + (s > 0 ? 3 : 4),
      });
      side.position.set(s * width / 2, y, 0);
      side.rotation.y = s > 0 ? Math.PI / 2 : -Math.PI / 2;
      side.position.z = -depth / 2;
      g.add(side);
    }

    // floor band
    g.add(box(m.balcony || m.sill, width + 0.1, 0.09, 0.08, 0, y + 0.01, 0.05, false));

    // balconies on the street face
    if (st.balcony !== 'none' && (o.balcony === 'all' || rand() < (o.balconyChance ?? 0.55))) {
      const holes = front.userData.holes;
      for (const h of holes) {
        if (rand() > 0.62) continue;
        const b = balcony(m, { w: Math.min(2.7, h.w + 1.5), d: 1.05, rail: st.glassRail ? 'glass' : (st.balcony === 'solid' && rand() < 0.4 ? 'bars' : st.balcony) });
        b.position.set(h.cx, y + sillY - 0.16, 0.02);
        b.rotation.z = (rand() - 0.5) * 0.012;
        g.add(b);
        balconyX.push(h.cx);
        if (rand() < 0.5) {
          const n = 2 + Math.floor(rand() * 3);
          for (let k = 0; k < n; k++) {
            const cw = 0.3 + rand() * 0.32;
            const cm = m.cloth ? m.cloth[Math.floor(rand() * m.cloth.length)] : m.white;
            const kinds2 = ['shirt', 'towel', 'dress', 'trousers'];
            const cloth = new THREE.Mesh(clothGeometry(kinds2[k % kinds2.length], cw, 0.38 + rand() * 0.34), cm);
            cloth.position.set(h.cx - Math.min(2.7, h.w + 1.5) / 2 + 0.45 + k * 0.62 + rand() * 0.1, y + sillY + 0.72, 1.02);
            cloth.rotation.z = (rand() - 0.5) * 0.12;
            g.add(cloth);
          }
        }
        const u = acUnit(m);
        u.position.set(h.cx + h.w / 2 + 0.62, y + sillY + st.winH * 0.72, 0.02);
        u.rotation.z = (rand() - 0.5) * 0.16;
        u.rotation.y = (rand() - 0.5) * 0.12;
        u.scale.setScalar(0.82 + rand() * 0.42);
        if (rand() < 0.6) g.add(u);
        if (rand() < 0.35) {
          const d = satelliteDish(m);
          d.position.set(h.cx - h.w / 2 - 0.5, y + sillY + 0.4, 0.05);
          g.add(d);
        }
      }
    } else {
      const holes = front.userData.holes;
      for (const h of holes) {
        if (rand() < 0.5) {
          const u = acUnit(m);
          u.position.set(h.cx + h.w / 2 + 0.55, y + sillY + 0.35, 0.02);
          u.rotation.z = (rand() - 0.5) * 0.2;
          u.scale.setScalar(0.8 + rand() * 0.45);
          g.add(u);
        }
      }
    }
  }

  // roof
  const top = gh + floors * fh;
  if (st.cornice) {
    g.add(box(m.balcony || m.sill, width + 0.42, 0.30, 0.34, 0, top - 0.18, 0.10));
    g.add(box(m.balcony || m.sill, width + 0.24, 0.16, 0.22, 0, top - 0.42, 0.06, false));
  }
  g.add(box(m.concrete, width, 0.24, depth, 0, top + 0.12, -depth / 2));
  const par = parapet(m, { width, depth, height: 0.85 });
  par.position.set(0, top + 0.24, -depth / 2);
  g.add(par);
  if (o.roofProps !== false) {
    // roofs in Alexandria are a junkyard: several dishes, tanks of different
    // plastics, laundry, a shed and a stray water barrel
    const tank = waterTank(m, { plastic: rand() < 0.6 ? Math.floor(rand() * 3) : null });
    tank.position.set(-width / 2 + 1.6 + rand() * 1.5, top + 0.24, -depth + 2.2 - rand());
    tank.rotation.y = rand() * 3;
    g.add(tank);
    if (rand() < 0.7) {
      const tank2 = waterTank(m, { plastic: Math.floor(rand() * 3) });
      tank2.position.set(width / 2 - 2.0 - rand() * 1.6, top + 0.24, -depth + 1.8 + rand() * 2);
      g.add(tank2);
    }
    const dishes = 2 + Math.floor(rand() * 3);
    for (let i = 0; i < dishes; i++) {
      const dish = satelliteDish(m);
      dish.position.set(-width / 2 + 1.2 + rand() * (width - 2.4), top + 0.3, -depth + 1.2 + rand() * (depth - 2.4));
      dish.rotation.y = rand() * Math.PI * 2;
      dish.scale.setScalar(0.75 + rand() * 0.6);
      g.add(dish);
    }
    if (rand() < 0.75) {
      const line = laundryLine(m, { length: Math.min(3.8, width - 3) });
      line.position.set(0, top + 0.3, -depth / 2 - 1.0 + rand() * 2);
      g.add(line);
    }
    if (rand() < 0.5) {
      const shed = box(m.concrete, 2.2 + rand() * 1.4, 2.1, 1.8 + rand(), 0, top + 1.3, -depth + 3.2);
      g.add(shed);
    }
  }

  // grime: streaks, damp, peeling paint, cracks, rust, splash-back
  if (m.decals) {
    const lines = [];
    for (let i = 0; i < floors; i++) lines.push(gh + i * fh + fh * 0.02);
    const w = weatherFacade(m.decals, {
      width, height: top, floorLines: lines, balconyX,
      seed: (o.seed ?? 7) * 3 + 1, scale: o.grime ?? 1,
    });
    g.add(w);
    for (const s of [-1, 1]) {
      const ws = weatherFacade(m.decals, {
        width: depth, height: top, floorLines: lines, seed: (o.seed ?? 7) * 11 + (s > 0 ? 5 : 9), scale: 0.85,
      });
      ws.rotation.y = s > 0 ? Math.PI / 2 : -Math.PI / 2;
      ws.position.set(s * (width / 2 + 0.02), 0, -depth / 2);
      g.add(ws);
    }
  }

  g.userData = { width, depth, height: top + 0.24, style: o.style ?? 'old' };
  return g;
}

/* ------------------------------------------------------------------ */
/* performance: collapse a built group into one mesh per material      */
/* ------------------------------------------------------------------ */

import { mergeGeometries } from './vendor/three/jsm/utils/BufferGeometryUtils.js';

/**
 * Merge every plain mesh in `root` into one mesh per material. A finished
 * building drops from ~1,500 draw calls to a handful. Call it on a group that
 * still sits at the origin, then position the result.
 *
 * Meshes whose material is an array (sign boards) and lines are left alone.
 */
export function mergeByMaterial(root) {
  root.updateMatrixWorld(true);
  const buckets = new Map();
  const drop = [];
  root.traverse((n) => {
    if (!n.isMesh || Array.isArray(n.material) || !n.geometry || !n.geometry.attributes.position) return;
    if (n.material.transparent && n.material.opacity < 1) { /* keep glass separate but mergeable */ }
    const key = n.material.uuid;
    let b = buckets.get(key);
    if (!b) { b = { mat: n.material, geos: [], cast: false, receive: false }; buckets.set(key, b); }
    const g = n.geometry.clone();
    for (const name of Object.keys(g.attributes)) {
      if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
    }
    if (!g.attributes.uv) {
      const count = g.attributes.position.count;
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    }
    if (!g.index) {
      const count = g.attributes.position.count;
      const idx = new Uint32Array(count);
      for (let i = 0; i < count; i++) idx[i] = i;
      g.setIndex(new THREE.BufferAttribute(idx, 1));
    }
    g.applyMatrix4(n.matrixWorld);
    b.geos.push(g);
    b.cast = b.cast || n.castShadow;
    b.receive = b.receive || n.receiveShadow;
    drop.push(n);
  });
  for (const n of drop) n.parent && n.parent.remove(n);

  const out = new THREE.Group();
  out.name = (root.name || 'merged') + '_merged';
  for (const b of buckets.values()) {
    let geo;
    try { geo = mergeGeometries(b.geos, false); } catch (e) { geo = null; }
    if (!geo) { for (const g of b.geos) out.add(new THREE.Mesh(g, b.mat)); continue; }
    const mesh2 = new THREE.Mesh(geo, b.mat);
    mesh2.castShadow = b.cast;
    mesh2.receiveShadow = b.receive;
    out.add(mesh2);
  }
  out.userData = root.userData;
  return out;
}

/* ------------------------------------------------------------------ */
/* weathering: grime decals that kill the "clean CG" look              */
/* ------------------------------------------------------------------ */

const DECAL_BASE = new URL('./assets/textures/decals/', import.meta.url);

/** Load one decal sheet (RGBA WebP) and wrap it in a decal material. */
export function decalMaterial(name, { opacity = 1, color = 0xffffff, roughness = 1 } = {}) {
  const tex = new THREE.TextureLoader().load(new URL(name + '.webp', DECAL_BASE).href);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  return new THREE.MeshStandardMaterial({
    map: tex, color, opacity, transparent: true, depthWrite: false,
    roughness, metalness: 0, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  });
}

/** All the decal materials, loaded once. */
export async function createDecals() {
  const names = ['streak_a', 'streak_b', 'damp', 'peel', 'crack', 'rust', 'dust', 'patch', 'oil', 'pothole'];
  const out = {};
  await Promise.all(names.map((n) => new Promise((res) => {
    const tex = new THREE.TextureLoader().load(new URL(n + '.webp', DECAL_BASE).href, (t) => {
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 4;
      t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
      out[n] = new THREE.MeshStandardMaterial({
        map: t, transparent: true, depthWrite: false, roughness: 1, metalness: 0,
        polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
      });
      res();
    }, undefined, () => res());
  })));
  return out;
}

function decal(d, name, w, h, x, y, z = 0.014, rot = 0, opacity = 1) {
  const mat = d[name];
  if (!mat) return null;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  m.position.set(x, y, z);
  m.rotation.z = rot;
  m.receiveShadow = true;
  if (opacity !== 1) { m.material = mat.clone(); m.material.opacity = opacity; }
  return m;
}

/**
 * Dress a street facade with the dirt of twenty summers: splash-back at the
 * base, water streaks running down from every floor line and balcony, damp
 * patches, peeling paint, cracks and rust bleeds.
 * @param {object} d      decal materials from createDecals()
 * @param {object} o      { width, height, floorLines, seed, facing }
 */
export function weatherFacade(d, { width, height, floorLines = [], seed = 1, balconyX = [], scale = 1 } = {}) {
  const g = G('weather');
  const rand = seeded(seed);
  const half = width / 2;

  // splash-back along the bottom
  const dust = decal(d, 'dust', width, 2.4, 0, 1.15, 0.012);
  if (dust) g.add(dust);
  const dust2 = decal(d, 'dust', width, 1.6, 0, 0.6, 0.0122);
  if (dust2) g.add(dust2);

  // streaks hanging under each floor line and under balconies
  for (const y of floorLines) {
    // a grimy band right under the slab, then streaks hanging out of it
    const band = decal(d, 'damp', width, 0.55 + rand() * 0.5, 0, y - 0.3, 0.0135);
    if (band) { band.material = band.material.clone(); band.material.opacity = 0.75; g.add(band); }
    const n = 3 + Math.floor(rand() * 4);
    for (let i = 0; i < n; i++) {
      const w = (0.5 + rand() * 0.9) * scale;
      const h = (1.4 + rand() * 2.6) * scale;
      const x = -half + 0.6 + rand() * (width - 1.2);
      const s = decal(d, rand() < 0.5 ? 'streak_a' : 'streak_b', w, h, x, y - h / 2 + 0.05, 0.013);
      if (s) g.add(s);
    }
  }
  for (const x of balconyX) {
    const h = (1.6 + rand() * 2.2) * scale;
    const s = decal(d, 'streak_b', 0.9 + rand() * 0.6, h, x + (rand() - 0.5) * 1.2, (floorLines[0] ?? height) - h / 2, 0.013);
    if (s) g.add(s);
  }

  // damp patches, peeling paint, cracks, rust
  const damp = 5 + Math.floor(rand() * 4);
  for (let i = 0; i < damp; i++) {
    const w = (1.0 + rand() * 1.7) * scale;
    const y = rand() < 0.45 ? 0.6 + rand() * 2.2 : 1.0 + rand() * (height - 2);
    const m2 = decal(d, 'damp', w, w * (0.7 + rand() * 0.5), -half + rand() * width, y, 0.012, 0, 0.55);
    if (m2) g.add(m2);
  }
  for (let i = 0; i < 1 + Math.floor(rand() * 3); i++) {
    const w = (1.2 + rand() * 2.2) * scale;
    const m2 = decal(d, 'peel', w, w * 0.75, -half + rand() * width, 0.8 + rand() * (height - 1.6), 0.015, rand() * 0.4);
    if (m2) g.add(m2);
  }
  for (let i = 0; i < 1 + Math.floor(rand() * 3); i++) {
    const h = (2.5 + rand() * 4) * scale;
    const m2 = decal(d, 'crack', h * 0.7, h, -half + rand() * width, rand() * (height - h * 0.5), 0.016, (rand() - 0.5) * 0.3);
    if (m2) g.add(m2);
  }
  for (let i = 0; i < 1 + Math.floor(rand() * 2); i++) {
    const h = (1.2 + rand() * 2) * scale;
    const m2 = decal(d, 'rust', 0.8, h, -half + 0.5 + rand() * (width - 1), height * (0.35 + rand() * 0.5), 0.015);
    if (m2) g.add(m2);
  }
  return g;
}
