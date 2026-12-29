/**
 * Mikrobus Visual Asset Pack — loader API (ES module)
 * ---------------------------------------------------
 * Everything the game needs to pull this pack in: PBR texture sets, the
 * HDRI environment, and the Toyota-Hiace-style mikrobus.
 *
 * Requirements: three.js r171+ and an import map so that "three" resolves,
 * e.g. in your page:
 *
 *   <script type="importmap">
 *   { "imports": { "three": "./vendor/three/three.module.js" } }
 *   </script>
 *
 * Quick start:
 *
 *   import * as THREE from 'three';
 *   import { loadPack, environment, material, mikrobus } from './loader.js';
 *
 *   const renderer = new THREE.WebGLRenderer({ antialias: true });
 *   renderer.toneMapping = THREE.ACESFilmicToneMapping;
 *   renderer.toneMappingExposure = 1.0;
 *   renderer.shadowMap.enabled = true;
 *   renderer.shadowMap.type = THREE.PCFSoftShadowMap;
 *
 *   const scene = new THREE.Scene();
 *   await loadPack(renderer);                 // warms the texture cache
 *   await environment(renderer, scene);       // HDRI sky + image based light
 *
 *   const road = new THREE.Mesh(
 *     new THREE.PlaneGeometry(11, 200),
 *     await material('road_asphalt', { metersWide: 11, metersHigh: 200 })
 *   );
 *   road.rotation.x = -Math.PI / 2;
 *   scene.add(road);
 *
 *   const bus = mikrobus({ bodyColor: 0xf4f6f7, stripeColor: 0x1b6fa8 });
 *   scene.add(bus);
 *
 * Axes: metres, +Y up, +Z forward (the nose of the bus points to +Z).
 */

import * as THREE from 'three';
import { RGBELoader } from './vendor/three/jsm/loaders/RGBELoader.js';
import { GLTFLoader } from './vendor/three/jsm/loaders/GLTFLoader.js';
import { RoundedBoxGeometry } from './vendor/three/jsm/geometries/RoundedBoxGeometry.js';

const ASSET_BASE = new URL('./assets/', import.meta.url);

/* ------------------------------------------------------------------ */
/* Texture sets                                                        */
/* ------------------------------------------------------------------ */

/**
 * Every set is a folder assets/textures/<name>/ holding
 *   <name>_albedo.webp   (sRGB)
 *   <name>_normal.webp   (linear, OpenGL +Y)
 *   <name>_rough.webp    (linear, grey)   — not present for flat sets
 *
 * `tile` is the size in metres that one repeat covers when the texture is
 * used at real-world scale; pass it to material() as metersWide/metersHigh.
 */
export const TEXTURE_SETS = {
  road_asphalt:        { tile: 6.0,  label: 'Asphalt road (worn)' },
  sidewalk_paving:     { tile: 3.0,  label: 'Concrete pavement slabs' },
  paver_brick:         { tile: 2.2,  label: 'Interlocking brick paving' },
  brick_red:           { tile: 2.4,  label: 'Red brick wall' },
  plaster_beige:       { tile: 3.0,  label: 'Beige plaster / stucco' },
  plaster_weathered:   { tile: 3.0,  label: 'Weathered plaster, exposed brick' },
  plaster_grey:        { tile: 3.0,  label: 'Grey plaster, dirty' },
  plaster_clay:        { tile: 3.0,  label: 'Clay plaster' },
  paint_blue_weathered:{ tile: 3.0,  label: 'Blue painted wall, weathered' },
  concrete_worn:       { tile: 3.5,  label: 'Worn concrete floor' },
  metal_shutter:       { tile: 2.4,  label: 'Corrugated metal (shop shutter)' },
  awning_stripes:      { tile: 1.6,  label: 'Awning canvas, red / cream', rough: false },
  // building kit additions
  facade_cracked:      { tile: 4.0,  label: 'Old cracked plaster facade' },
  facade_plaster_brick:{ tile: 4.0,  label: 'Plaster over brick, weathered' },
  facade_tile_modern:  { tile: 3.2,  label: 'Modern tile-clad facade' },
  facade_concrete_panel:{ tile: 4.0, label: 'Precast concrete panels' },
  brick_clean:         { tile: 2.6,  label: 'Clean red brick' },
  stone_granite:       { tile: 2.4,  label: 'Granite / stone cladding' },
  // ---- Poly Haven CC0 batch (2048 webp)
  bld_brick:            { tile: 2.6 },
  bld_beige:            { tile: 3.0 },
  bld_blue:             { tile: 3.0 },
  bld_white:            { tile: 3.0 },
  bld_chipped:          { tile: 4.0 },
  bld_concrete:         { tile: 4.0 },
  bld_tile:             { tile: 3.2 },
  bld_roof:             { tile: 2.4 },
  road_asphalt_worn:    { tile: 6.0 },
  road_asphalt_new:     { tile: 6.0 },
  sidewalk_brick:       { tile: 2.2 },
  sidewalk_pavers:      { tile: 3.0 },
  sidewalk_concrete:    { tile: 3.0 },
  shutter_painted:      { tile: 2.4 },
  metal_corrugated:     { tile: 2.4 },
  metal_grate:          { tile: 1.6 },

};

const _loader = new THREE.TextureLoader();
let _renderer = null;
const _cache = new Map();

/** Call once with your renderer so textures get the right anisotropy. */
export function loadPack(renderer) {
  _renderer = renderer;
  return Promise.resolve(true);
}

function _maxAniso() {
  return _renderer ? Math.min(8, _renderer.capabilities.getMaxAnisotropy()) : 1;
}

let _fbTex = null;
/** A 1x1 stand-in so a missing texture can never stop the world from loading. */
export function fallbackTexture() {
  if (_fbTex) return _fbTex;
  const c = document.createElement('canvas');
  c.width = c.height = 4;
  const x = c.getContext('2d');
  x.fillStyle = '#b6ada0';
  x.fillRect(0, 0, 4, 4);
  x.fillStyle = '#a89f92';
  x.fillRect(0, 0, 2, 2);
  x.fillRect(2, 2, 2, 2);
  _fbTex = new THREE.CanvasTexture(c);
  _fbTex.wrapS = _fbTex.wrapT = THREE.RepeatWrapping;
  _fbTex.colorSpace = THREE.SRGBColorSpace;
  return _fbTex;
}

function _loadTexture(url, srgb, soft = false) {
  const ok = (tex) => {
    tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = _maxAniso();
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    return tex;
  };
  return new Promise((resolve) => {
    _loader.load(url, (tex) => resolve(ok(tex)), undefined, () => {
      const alt = String(url).replace('/kit/assets/textures/', '/pack/assets/textures/');
      const give = () => {
        if (soft) { resolve(null); return; }
        console.warn('texture missing, using a plain colour:', String(url));
        const fb = fallbackTexture().clone();
        fb.needsUpdate = true;
        resolve(ok(fb));
      };
      if (alt === String(url)) { give(); return; }
      _loader.load(alt, (tex) => resolve(ok(tex)), undefined, give);
    });
  });
}

/**
 * Load (and cache) one texture set.
 * @param {string} name  key of TEXTURE_SETS
 * @returns {Promise<{map, normalMap?, roughnessMap?, tile:number, dispose():void}>}
 */
export async function textureSet(name) {
  if (_cache.has(name)) return _cache.get(name);
  try { return await _textureSet(name); }
  catch (e) {
    console.warn('texture set failed, using a plain colour:', name, e && e.message);
    const fb = fallbackTexture();
    const set = { name, map: fb, normalMap: null, roughnessMap: null, tile: 3, label: name };
    _cache.set(name, set);
    return set;
  }
}

async function _textureSet(name) {
  const def = TEXTURE_SETS[name];
  if (!def) throw new Error('unknown texture set: ' + name);
  const dir = new URL(`textures/${name}/`, ASSET_BASE);
  const hasRough = def.rough !== false;
  const [map, normalMap, roughnessMap] = await Promise.all([
    _loadTexture(new URL(`${name}_albedo.webp`, dir), true),
    _loadTexture(new URL(`${name}_normal.webp`, dir), false, true),
    hasRough ? _loadTexture(new URL(`${name}_rough.webp`, dir), false, true) : Promise.resolve(null),
  ]);
  const set = { name, map, normalMap, roughnessMap, tile: def.tile, label: def.label };
  _cache.set(name, set);
  return set;
}

/**
 * Build a ready MeshStandardMaterial from a texture set.
 * @param {string} name
 * @param {object} o
 * @param {number} [o.repeat]        uniform repeat count
 * @param {number} [o.metersWide]    real-world width the surface covers -> sets repeat.x
 * @param {number} [o.metersHigh]    real-world height -> sets repeat.y
 * @param {number} [o.roughness]     multiplier on the roughness map (default 1)
 * @param {number} [o.metalness]
 * @param {number} [o.normalScale]
 * @param {number|string} [o.color]  tint
 */
export async function material(name, o = {}) {
  const set = await textureSet(name);
  const rx = o.metersWide ? o.metersWide / set.tile : (o.repeat ?? 1);
  const ry = o.metersHigh ? o.metersHigh / set.tile : (o.repeat ?? 1);
  // clones keep the cache intact while letting each surface pick its own repeat
  const map = set.map.clone();
  map.needsUpdate = true;
  map.repeat.set(rx, ry);
  let normalMap = null, roughnessMap = null;
  if (set.normalMap) { normalMap = set.normalMap.clone(); normalMap.needsUpdate = true; normalMap.repeat.set(rx, ry); }
  if (set.roughnessMap) { roughnessMap = set.roughnessMap.clone(); roughnessMap.needsUpdate = true; roughnessMap.repeat.set(rx, ry); }
  const m = new THREE.MeshStandardMaterial({
    map, normalMap, roughnessMap,
    color: o.color !== undefined ? new THREE.Color(o.color) : 0xffffff,
    roughness: o.roughness ?? 1,
    metalness: o.metalness ?? 0.0,
    envMapIntensity: o.envMapIntensity ?? 1.0,
  });
  if (normalMap) m.normalScale.set(o.normalScale ?? 1, o.normalScale ?? 1);
  m.userData.textureSet = name;
  return m;
}

/* ------------------------------------------------------------------ */
/* Environment                                                         */
/* ------------------------------------------------------------------ */

/**
 * Load the CC0 sky HDRI and set it up as image based lighting.
 * @param {THREE.WebGLRenderer} renderer
 * @param {THREE.Scene} scene
 * @param {object} [o]
 * @param {boolean} [o.background=true]   use the sky as scene.background
 * @param {number}  [o.intensity=1]       scene.environmentIntensity
 * @param {number}  [o.backgroundIntensity=1]
 * @returns {Promise<{envMap:THREE.Texture, sky:THREE.Texture}>}
 */
export async function environment(renderer, scene, o = {}) {
  const url = new URL('env/sky_alex_day_1k.hdr', ASSET_BASE).href;
  const sky = await new Promise((res, rej) => new RGBELoader().load(url, res, undefined, rej));
  sky.mapping = THREE.EquirectangularReflectionMapping;
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const envMap = pmrem.fromEquirectangular(sky).texture;
  pmrem.dispose();
  scene.environment = envMap;
  scene.environmentIntensity = o.intensity ?? 1;
  if (o.background !== false) {
    scene.background = sky;
    scene.backgroundIntensity = o.backgroundIntensity ?? 1;
    scene.backgroundBlurriness = o.backgroundBlurriness ?? 0;
  }
  return { envMap, sky };
}

/** A single sun that matches the HDRI (soft shadows, tight frustum). */
export function sun(scene, o = {}) {
  const light = new THREE.DirectionalLight(o.color ?? 0xfff4e2, o.intensity ?? 2.6);
  light.position.set(o.x ?? -16, o.y ?? 22, o.z ?? 10);
  light.castShadow = true;
  const s = o.size ?? 24;
  const c = light.shadow.camera;
  c.left = -s; c.right = s; c.top = s; c.bottom = -s; c.near = 1; c.far = 90;
  light.shadow.mapSize.set(o.mapSize ?? 2048, o.mapSize ?? 2048);
  light.shadow.bias = -0.0006;
  light.shadow.normalBias = 0.02;
  light.shadow.radius = 3;
  scene.add(light);
  return light;
}

/* ------------------------------------------------------------------ */
/* Canvas text (shop signs, number plates, stickers)                    */
/* ------------------------------------------------------------------ */

/**
 * Draw text (Arabic or Latin) onto a canvas and return a texture.
 * Arabic shaping is done by the browser, so any installed Arabic font works.
 * @param {string} text
 * @param {object} [o]
 * @param {number} [o.width=512] @param {number} [o.height=128]
 * @param {string} [o.bg='#ffffff'] @param {string} [o.fg='#111111']
 * @param {string} [o.font='bold 72px "Noto Sans Arabic", system-ui, sans-serif']
 * @param {string} [o.border]  css colour for a frame, omit for none
 */
export function textTexture(text, o = {}) {
  if (typeof document === 'undefined') return null;   // headless / Node: no canvas
  const w = o.width ?? 512, h = o.height ?? 128;
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = o.bg ?? '#ffffff';
  ctx.fillRect(0, 0, w, h);
  if (o.border) {
    ctx.strokeStyle = o.border; ctx.lineWidth = Math.max(4, h * 0.06);
    ctx.strokeRect(ctx.lineWidth / 2, ctx.lineWidth / 2, w - ctx.lineWidth, h - ctx.lineWidth);
  }
  ctx.fillStyle = o.fg ?? '#111111';
  ctx.font = o.font ?? `bold ${Math.round(h * 0.55)}px "Noto Sans Arabic", system-ui, sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.direction = 'rtl';
  ctx.fillText(text, w / 2, h / 2 + h * 0.02);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = _maxAniso();
  return tex;
}

/** Free every cached GPU texture. */
export function disposePack() {
  for (const set of _cache.values()) {
    set.map.dispose();
    set.normalMap?.dispose();
    set.roughnessMap?.dispose();
  }
  _cache.clear();
}

/* ------------------------------------------------------------------ */
/* Mikrobus (Toyota Hiace style, generic — no badges or trademarks)     */
/* ------------------------------------------------------------------ */

/** Real-world dimensions in metres. */
export const MIKROBUS_SPEC = {
  length: 4.84,
  width: 1.88,
  height: 2.26,
  wheelbase: 3.21,
  wheelRadius: 0.365,
  wheelWidth: 0.215,
  track: 1.68,
  frontAxle: 1.60,   // z of the front axle
  rearAxle: -1.61,   // z of the rear axle
  seats: 14,         // microbus seating layout
};

function roundedBox(w, h, d, r = 0.04, seg = 3) {
  return new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001));
}

function vehicleMaterials(o) {
  const body = new THREE.Color(o.bodyColor ?? 0xf2f4f6);
  return {
    paint: new THREE.MeshPhysicalMaterial({
      color: body, metalness: 0.3, roughness: 0.3,
      clearcoat: 1.0, clearcoatRoughness: 0.12, envMapIntensity: 1.15,
    }),
    paintDark: new THREE.MeshPhysicalMaterial({
      color: body.clone().multiplyScalar(0.62), metalness: 0.4, roughness: 0.35,
      clearcoat: 0.8, clearcoatRoughness: 0.2, envMapIntensity: 1.0,
    }),
    stripe: new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(o.stripeColor ?? 0x16679c), metalness: 0.3, roughness: 0.35,
      clearcoat: 1.0, clearcoatRoughness: 0.15,
    }),
    glass: new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(o.glassColor ?? 0x16212a), metalness: 0.05, roughness: 0.09,
      transparent: true, opacity: 0.95, envMapIntensity: 2.2,
      clearcoat: 1.0, clearcoatRoughness: 0.04,
    }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x25272b, roughness: 0.86, metalness: 0.0, envMapIntensity: 1.1 }),
    plastic: new THREE.MeshStandardMaterial({ color: 0x2b2f33, roughness: 0.72, metalness: 0.05 }),
    chrome: new THREE.MeshStandardMaterial({ color: 0xc9ced4, roughness: 0.22, metalness: 1.0, envMapIntensity: 1.4 }),
    rim: new THREE.MeshStandardMaterial({ color: 0xa8aeb4, roughness: 0.34, metalness: 0.95, envMapIntensity: 1.3 }),
    head: new THREE.MeshPhysicalMaterial({
      color: 0xfff7e6, emissive: 0xffe9c0, emissiveIntensity: 0.25,
      roughness: 0.12, metalness: 0.0, clearcoat: 1.0, transparent: true, opacity: 0.96,
    }),
    tail: new THREE.MeshStandardMaterial({ color: 0x6d1013, emissive: 0xb01a1a, emissiveIntensity: 0.22, roughness: 0.28 }),
    amber: new THREE.MeshStandardMaterial({ color: 0xc2761a, emissive: 0xff8c1a, emissiveIntensity: 0.3, roughness: 0.3 }),
    interior: new THREE.MeshStandardMaterial({ color: 0x14171b, roughness: 0.9, metalness: 0.0 }),
  };
}

function bodyProfile() {
  // side silhouette in (length, height): rear bottom -> nose -> roof -> back
  const pts = [
    [-2.375, 0.90], [2.315, 0.90], [2.300, 1.24], [2.120, 1.31],
    [1.620, 2.095], [1.470, 2.185], [-2.300, 2.185], [-2.375, 2.045],
  ];
  const s = new THREE.Shape();
  s.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) s.lineTo(pts[i][0], pts[i][1]);
  s.closePath();
  return s;
}

/**
 * Build the mikrobus.
 * @param {object} [o]
 * @param {number|string} [o.bodyColor=0xf2f4f6]
 * @param {number|string} [o.stripeColor=0x16679c]
 * @param {string} [o.plate='ALX 2147']
 * @param {boolean} [o.roofRack=true]
 * @returns {THREE.Group} group at ground level, nose pointing +Z
 */
export function mikrobus(o = {}) {
  const g = new THREE.Group();
  g.name = 'mikrobus';
  const mats = vehicleMaterials(o);
  const spec = MIKROBUS_SPEC;

  /* ---- main body: one extruded side silhouette, bevelled ---- */
  const W = spec.width - 0.10;              // depth before bevel
  const geo = new THREE.ExtrudeGeometry(bodyProfile(), {
    depth: W, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.045,
    bevelSegments: 3, curveSegments: 4, steps: 1,
  });
  geo.translate(0, 0, -W / 2);
  geo.rotateY(-Math.PI / 2);                // length axis -> +Z
  geo.computeVertexNormals();
  const body = new THREE.Mesh(geo, mats.paint);
  body.castShadow = true; body.receiveShadow = true;
  g.add(body);

  /* ---- lower body: one extruded slab with proper wheel arches ---- */
  const halfW = spec.width / 2;
  {
    const yb = 0.54, yt = 0.94, ar = 0.445;
    const a = Math.asin((yb - spec.wheelRadius) / ar);
    const shape = new THREE.Shape();
    shape.moveTo(-2.375, yb);
    const arch = (z) => {
      shape.lineTo(z - ar * Math.cos(a), yb);
      shape.absarc(z, spec.wheelRadius, ar, Math.PI - a, a, true);
    };
    arch(spec.rearAxle);
    arch(spec.frontAxle);
    shape.lineTo(2.315, yb);
    shape.lineTo(2.315, yt);
    shape.lineTo(-2.375, yt);
    shape.closePath();
    const lw = spec.width - 0.06;
    const lg = new THREE.ExtrudeGeometry(shape, {
      depth: lw, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.028,
      bevelSegments: 2, curveSegments: 10, steps: 1,
    });
    lg.translate(0, 0, -lw / 2);
    lg.rotateY(-Math.PI / 2);
    lg.computeVertexNormals();
    const lower = new THREE.Mesh(lg, o.lowerColor === false ? mats.paint : mats.stripe);
    lower.castShadow = true; lower.receiveShadow = true;
    g.add(lower);
  }

  /* ---- windows ---- */
  const glassAt = (x, y, z, len, h, thick = 0.03) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(thick, h, len), mats.glass);
    m.position.set(x, y, z);
    g.add(m);
    return m;
  };
  const windowBand = (l0, l1, y0 = 1.34, y1 = 2.03) => {
    const len = l1 - l0, h = y1 - y0, yc = (y0 + y1) / 2, zc = (l0 + l1) / 2;
    for (const s of [-1, 1]) {
      // black seal slightly larger, just behind the glass
      const seal = new THREE.Mesh(roundedBox(0.03, h + 0.05, len + 0.05, 0.012, 2), mats.plastic);
      seal.position.set(s * (halfW - 0.012), yc, zc);
      g.add(seal);
      glassAt(s * (halfW + 0.004), yc, zc, len, h, 0.026);
    }
  };
  windowBand(0.78, 1.44);     // driver door
  windowBand(-0.02, 0.70);    // sliding door
  windowBand(-1.16, -0.10);   // middle
  windowBand(-2.20, -1.24);   // rear quarter

  /* ---- windscreen ---- */
  const wsDZ = 2.120 - 1.620, wsDY = 2.095 - 1.310;
  const wsLen = Math.hypot(wsDZ, wsDY);
  const wsAngle = Math.atan2(wsDZ, wsDY);
  const wsSeal = new THREE.Mesh(new THREE.BoxGeometry(spec.width - 0.16, wsLen + 0.08, 0.03), mats.plastic);
  wsSeal.position.set(0, (2.095 + 1.310) / 2, (1.620 + 2.120) / 2 + 0.01);
  wsSeal.rotation.x = -wsAngle;
  g.add(wsSeal);
  const ws = new THREE.Mesh(new THREE.BoxGeometry(spec.width - 0.24, wsLen, 0.03), mats.glass);
  ws.position.set(0, (2.095 + 1.310) / 2, (1.620 + 2.120) / 2 + 0.035);
  ws.rotation.x = -wsAngle;
  g.add(ws);
  // tinted sun band across the top of the glass
  const band = new THREE.Mesh(new THREE.BoxGeometry(spec.width - 0.24, 0.17, 0.028),
    new THREE.MeshPhysicalMaterial({ color: 0x0a1016, roughness: 0.1, metalness: 0.0, transparent: true, opacity: 0.72, envMapIntensity: 2.4 }));
  band.position.set(0, 2.095 - 0.30, 2.120 - 0.19 + 0.05);
  band.rotation.x = -wsAngle;
  g.add(band);

  // wipers
  for (const x of [-0.42, 0.34]) {
    const wiper = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.016, 0.022), mats.rubber);
    wiper.position.set(x, 1.42, 2.09);
    wiper.rotation.set(-wsAngle, 0, 0.16 * Math.sign(x));
    g.add(wiper);
  }

  /* ---- rear window + rear door seams ---- */
  const rw = new THREE.Mesh(roundedBox(1.52, 0.66, 0.03, 0.02, 2), mats.glass);
  rw.position.set(0, 1.68, -2.435);
  g.add(rw);
  const rwSeal = new THREE.Mesh(roundedBox(1.58, 0.72, 0.03, 0.02, 2), mats.plastic);
  rwSeal.position.set(0, 1.68, -2.425);
  g.add(rwSeal);
  const seam = new THREE.Mesh(new THREE.BoxGeometry(0.02, 1.28, 0.02), mats.plastic);
  seam.position.set(0, 1.30, -2.44);
  g.add(seam);

  /* ---- dark cabin shell so tinted glass never looks hollow ---- */
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(spec.width - 0.18, 1.34, 4.30), mats.interior);
  cabin.position.set(0, 1.44, -0.12);
  g.add(cabin);

  /* ---- wheels, arches ---- */
  const wheels = [];
  const frontPivots = [];
  const makeWheel = (side, z, steerable, label) => {
    const pivot = new THREE.Group();
    pivot.name = 'wheelPivot_' + label;
    pivot.position.set(side * (spec.track / 2), spec.wheelRadius, z);
    const spin = new THREE.Group();
    spin.name = 'wheelSpin_' + label;
    pivot.add(spin);

    const tire = new THREE.Mesh(new THREE.CylinderGeometry(spec.wheelRadius, spec.wheelRadius, spec.wheelWidth, 28, 1), mats.rubber);
    tire.rotation.z = Math.PI / 2;
    tire.castShadow = true;
    spin.add(tire);

    // alloy rim sitting just proud of the tyre face
    const rimW = spec.wheelWidth * 1.04;
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.212, 0.212, rimW, 24, 1), mats.rim);
    rim.rotation.z = Math.PI / 2;
    spin.add(rim);

    const face = new THREE.Mesh(new THREE.CylinderGeometry(0.152, 0.152, rimW * 0.92, 24, 1), mats.plastic);
    face.rotation.z = Math.PI / 2;
    spin.add(face);

    for (let i = 0; i < 6; i++) {
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(rimW * 0.55, 0.155, 0.05), mats.rim);
      spoke.position.set(side * 0.005, 0.098, 0);
      const holder = new THREE.Group();
      holder.rotation.x = (i / 6) * Math.PI * 2;
      holder.add(spoke);
      spin.add(holder);
    }

    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.062, rimW * 1.06, 14, 1), mats.chrome);
    hub.rotation.z = Math.PI / 2;
    spin.add(hub);

    g.add(pivot);
    wheels.push(spin);
    if (steerable) frontPivots.push(pivot);

    // fender lip along the arch edge
    const arch = new THREE.TorusGeometry(0.455, 0.032, 6, 26, Math.PI * 0.92);
    arch.rotateY(Math.PI / 2);
    arch.rotateX(-Math.PI * 0.03);
    const archMesh = new THREE.Mesh(arch, o.lowerColor === false ? mats.paintDark : mats.stripe);
    archMesh.position.set(side * (halfW - 0.008), spec.wheelRadius, z);
    archMesh.castShadow = true;
    g.add(archMesh);

    // dark interior of the wheel well
    const wellMesh = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.52, 0.92),
      new THREE.MeshStandardMaterial({ color: 0x0b0d0f, roughness: 0.96 }));
    wellMesh.position.set(side * (spec.track / 2 - 0.30), 0.50, z);
    g.add(wellMesh);
  };
  makeWheel(-1, spec.frontAxle, true, 'FL');
  makeWheel(1, spec.frontAxle, true, 'FR');
  makeWheel(-1, spec.rearAxle, false, 'RL');
  makeWheel(1, spec.rearAxle, false, 'RR');

  /* ---- bumpers, grille, lights ---- */
  const frontBumper = new THREE.Mesh(roundedBox(spec.width - 0.04, 0.34, 0.26, 0.07, 3), mats.plastic);
  frontBumper.position.set(0, 0.64, 2.35);
  frontBumper.castShadow = true;
  g.add(frontBumper);

  const rearBumper = new THREE.Mesh(roundedBox(spec.width - 0.08, 0.28, 0.22, 0.06, 3), mats.plastic);
  rearBumper.position.set(0, 0.66, -2.40);
  rearBumper.castShadow = true;
  g.add(rearBumper);

  const grille = new THREE.Mesh(roundedBox(1.52, 0.26, 0.07, 0.025, 2), mats.plastic);
  grille.position.set(0, 1.03, 2.355);
  g.add(grille);
  for (let i = 0; i < 3; i++) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(1.44, 0.022, 0.03), mats.chrome);
    slat.position.set(0, 0.96 + i * 0.07, 2.385);
    g.add(slat);
  }
  // lower air intake
  const intake = new THREE.Mesh(roundedBox(1.18, 0.16, 0.06, 0.02, 2), mats.plastic);
  intake.position.set(0, 0.79, 2.375);
  g.add(intake);

  const headlights = [];
  for (const s of [-1, 1]) {
    const hl = new THREE.Mesh(roundedBox(0.44, 0.23, 0.10, 0.035, 3), mats.head);
    hl.position.set(s * 0.60, 1.10, 2.345);
    g.add(hl);
    headlights.push(hl);
    const ind = new THREE.Mesh(roundedBox(0.16, 0.07, 0.06, 0.02, 2), mats.amber);
    ind.position.set(s * 0.60, 0.96, 2.37);
    g.add(ind);
    const tl = new THREE.Mesh(roundedBox(0.12, 0.40, 0.06, 0.025, 2), mats.tail);
    tl.position.set(s * 0.76, 1.30, -2.435);
    g.add(tl);
  }

  /* ---- mirrors, handles, side stripe, plate ---- */
  for (const s of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.05, 0.05), mats.plastic);
    arm.position.set(s * (halfW + 0.03), 1.74, 1.36);
    g.add(arm);
    const housing = new THREE.Mesh(roundedBox(0.07, 0.21, 0.14, 0.02, 2), mats.plastic);
    housing.position.set(s * (halfW + 0.11), 1.74, 1.36);
    g.add(housing);
    const mirror = new THREE.Mesh(new THREE.PlaneGeometry(0.11, 0.17), mats.chrome);
    mirror.position.set(s * (halfW + 0.145), 1.74, 1.36);
    mirror.rotation.y = s > 0 ? Math.PI / 2 : -Math.PI / 2;
    g.add(mirror);

    for (const z of [0.98, -0.30]) {
      const handle = new THREE.Mesh(roundedBox(0.03, 0.05, 0.17, 0.015, 2), mats.chrome);
      handle.position.set(s * (halfW - 0.01), 1.24, z);
      g.add(handle);
    }

    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.11, 4.46), mats.chrome);
    stripe.position.set(s * (halfW - 0.015), 1.14, -0.03);
    g.add(stripe);

    // sliding door track
    const track = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.025, 0.98), mats.plastic);
    track.position.set(s * (halfW - 0.008), 1.02, -0.60);
    g.add(track);
  }

  const plateTex = textTexture(o.plate ?? 'ALX 2147', {
    width: 384, height: 112, bg: '#f2f2ee', fg: '#141414', border: '#141414',
    font: 'bold 62px "Noto Sans Arabic", system-ui, sans-serif',
  });
  const plateMat = plateTex
    ? new THREE.MeshStandardMaterial({ map: plateTex, roughness: 0.5, metalness: 0.1 })
    : new THREE.MeshStandardMaterial({ color: 0xe9e7df, roughness: 0.5, metalness: 0.1 });
  const plateGeo = new THREE.PlaneGeometry(0.44, 0.128);
  const frontPlate = new THREE.Mesh(plateGeo, plateMat);
  frontPlate.position.set(0, 0.70, 2.465);
  g.add(frontPlate);
  const rearPlate = new THREE.Mesh(plateGeo, plateMat);
  rearPlate.position.set(0, 0.99, -2.515);
  rearPlate.rotation.y = Math.PI;
  g.add(rearPlate);

  /* ---- optional roof rack (very common on Egyptian microbuses) ---- */
  if (o.roofRack !== false) {
    for (const s of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.055, 3.30), mats.chrome);
      rail.position.set(s * 0.62, 2.325, -0.35);
      g.add(rail);
      for (const z of [-1.9, 1.2]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.10, 0.05), mats.chrome);
        leg.position.set(s * 0.62, 2.265, z);
        g.add(leg);
      }
    }
    for (const z of [-1.75, -0.35, 1.05]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(1.30, 0.04, 0.05), mats.chrome);
      bar.position.set(0, 2.325, z);
      g.add(bar);
    }
  }

  /* ---- public handles for the game ---- */
  g.userData = {
    spec,
    materials: mats,
    wheels,
    frontWheels: frontPivots,
    headlights,
    /** roll all four wheels; pass the accumulated wheel angle in radians */
    setWheelSpin(angle) { for (const w of wheels) w.rotation.x = angle; },
    /** steer the front pair; angle in radians (positive = left) */
    setSteer(angle) { for (const p of frontPivots) p.rotation.y = angle; },
    /** headlights + tail lights on/off */
    setLights(on) {
      mats.head.emissiveIntensity = on ? 1.6 : 0.2;
      mats.tail.emissiveIntensity = on ? 1.1 : 0.3;
    },
    /** live paint change without rebuilding */
    setBodyColor(c) { mats.paint.color.set(c); mats.paintDark.color.set(new THREE.Color(c).multiplyScalar(0.62)); },
  };
  return g;
}

/**
 * Load the pre-baked GLB version of the mikrobus (assets/models/mikrobus.glb).
 * Same handles as mikrobus(): wheels, frontWheels, setWheelSpin, setSteer.
 * The GLB carries flat PBR materials only — the number plate is a plain panel,
 * because canvas text cannot be baked into the file.
 */
export async function loadMikrobusGLB() {
  const url = new URL('models/mikrobus.glb', ASSET_BASE).href;
  const gltf = await new Promise((res, rej) => new GLTFLoader().load(url, res, undefined, rej));
  const root = gltf.scene;
  root.name = 'mikrobus';
  const wheels = [], fronts = [];
  root.traverse((n) => {
    if (n.isMesh) { n.castShadow = true; n.receiveShadow = true; }
    if (n.name.startsWith('wheelSpin_')) wheels.push(n);
    if (n.name.startsWith('wheelPivot_') && /_F/.test(n.name)) fronts.push(n);
  });
  root.userData = {
    ...root.userData,
    wheels,
    frontWheels: fronts,
    setWheelSpin(angle) { for (const w of wheels) w.rotation.x = angle; },
    setSteer(angle) { for (const p of fronts) p.rotation.y = angle; },
  };
  return root;
}

/** Count triangles in a built object (handy for the mobile budget). */
export function triangleCount(object) {
  let tris = 0;
  object.traverse((n) => {
    if (!n.isMesh || !n.geometry) return;
    const g = n.geometry;
    const count = g.index ? g.index.count : (g.attributes.position ? g.attributes.position.count : 0);
    tris += count / 3;
  });
  return Math.round(tris);
}
