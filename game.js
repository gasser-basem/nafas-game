import * as THREE from 'three';
import { mergeGeometries } from './kit/vendor/three/jsm/utils/BufferGeometryUtils.js';
import { RGBELoader } from './kit/vendor/three/jsm/loaders/RGBELoader.js';
import { initPedGlb, updatePedGlb } from './pedglb.js';
import { initRealCars, updateRealCars } from './realcars.js';
import { buildWorld, CLIP } from './world.js';
import { makeVan, makeVanPack, makeCarState, stepCar, startEngine, blockBuildings, CAR } from './car.js';
import { loadFleet } from './fleet.js';
import { loadProps } from './props.js';
import { loadPack, environment as packEnv } from './pack/loader.js';
import { buildKitCity } from './kitcity.js';
import { buildDemoStreet } from './streetdemo.js';
import { buildDistrict } from './district.js';
import { initPassengers, makeCharacter, pickKind } from './paxchar.js';
import { loadSounds, unlock, play as playSnd, createEngine } from './snd/sounds.js';
import { createSoundPack } from './snd/pack.js';
import { seatedPerson, pickPerson } from './people.js';
import { Traffic, Pedestrians, Passengers } from './actors.js';

// ---------------------------------------------------------------------------
//  المشروع — ميكروباص إسكندرية
// ---------------------------------------------------------------------------

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

const SAVE_KEY = 'mashrou3_save_v1';
const save = {
  money: 0, trips: 0, paint: 0, mode: 'auto',
  upg: { engine: 0, cap: 0, brake: 0 },
  visited: [], hasBus: false, day: 1, rep: 50, shifts: 0,
  boss: 'عم محمود', wage: 180, rent: 45, busTarget: 45000, collected: 0, bossMode: true,
  fuel: 45, tankMax: 60, fuelPrice: 15.5, busIdx: 0,
  hunger: 100, energy: 100, sleep: 0, clock: 9,
};
function loadSave() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (raw) Object.assign(save, JSON.parse(raw));
  } catch (e) { /* ignore */ }
  // a fresh driver starts with nothing: the boss's van, a daily wage, rent to pay
  if (save.bossMode === undefined) save.bossMode = !save.hasBus;
  if (!save.fuel || save.fuel < 12) save.fuel = 45;
}
function writeSave() {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { /* ignore */ }
}
loadSave();

const SETTINGS_KEY = 'mashrou3_settings_v1';
const settings = {
  quality: (/(iPhone|iPad|iPod|Android)/i.test(navigator.userAgent) || (navigator.maxTouchPoints || 0) > 1 || (window.devicePixelRatio || 1) >= 2) ? 'med' : 'high', shadows: !(/(iPhone|iPad|iPod|Android)/i.test(navigator.userAgent)), fog: 55, view: 340, traffic: (/(iPhone|iPad|iPod|Android)/i.test(navigator.userAgent) ? 14 : 22), peds: (/(iPhone|iPad|iPod|Android)/i.test(navigator.userAgent) ? 22 : 46), fps: false, muted: false, radio: false,
  gearMode: save.mode || 'auto', steer: 100, clutch: 70, shake: 60, diff: 'normal', mapSens: 170, paxMarker: true, hand: 'right',
  music: 40, sfx: 75, engine: 70, lang: 'ar',
};
try {
  const rawS = localStorage.getItem(SETTINGS_KEY);
  if (rawS) Object.assign(settings, JSON.parse(rawS));
} catch (e) { /* ignore */ }
const mapSens = () => Math.max(0.4, Math.min(3.2, (Number(settings.mapSens) || 170) / 100));
function saveSettings() {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch (e) { /* ignore */ }
}
function applySettings() {
  document.body.classList.toggle('hand-left', settings.hand === 'left');
  if (!world) return;
  applyQuality(settings.quality);
  renderer.shadowMap.enabled = settings.shadows && settings.quality !== 'low';
  sun.castShadow = renderer.shadowMap.enabled;
  scene.fog.near = 120 + (100 - settings.fog) * 0.8;
  scene.fog.far = Math.max(420, Math.min(settings.view + 120, 760));
  camera.far = Math.max(settings.view + 400, 1000); // beyond the sky dome (900)
  camera.updateProjectionMatrix();
  if (traffic && traffic.setCount) traffic.setCount(settings.traffic);
  if (peds) { peds.body.count = settings.peds; peds.head.count = settings.peds; }
  const fpsNode = $('fps'); if (fpsNode) fpsNode.classList.toggle('hidden', !settings.fps);
  audioVolume = settings.engine / 100;
  if (packSnd) {
    packSnd.setMuted(!!settings.muted);
    packSnd.setEngineVol(settings.engine / 100);
    packSnd.setSfxVol(settings.sfx / 100);
    packSnd.setRadioVol(settings.music / 100);
  }
  shakeScale = settings.shake / 100;
  input.auto = (save.mode || settings.gearMode) !== 'manual';
  save.mode = settings.gearMode;
  writeSave();
  CAR.maxTorque = (150 + (save.upg.engine || 0) * 22) * (settings.diff === 'easy' ? 1.12 : settings.diff === 'hard' ? 0.92 : 1);
}

// ---------------------------------------------------------------------------
//  renderer / scene
// ---------------------------------------------------------------------------
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !/iPhone|iPad|iPod|Android/i.test(navigator.userAgent), powerPreference: 'high-performance' });
const IS_PHONE = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, IS_PHONE ? 1.4 : 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.07;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
// the sun does not move: re-render its shadow map every few frames instead of every frame,
// which nearly halves the draw calls on a phone
renderer.shadowMap.autoUpdate = false;
let shadowTick = 0;

const scene = new THREE.Scene();
// warm Egyptian haze: the distance goes sandy, not washed blue
scene.fog = new THREE.Fog(0xd7cdb8, 190, 780);

const camera = new THREE.PerspectiveCamera(62, 1, 0.5, 1000);

// ---- environment lighting (IBL) from a procedural sky, gives real ambient light
function buildEnvironment() {
  // a small studio-city HDRI painted on a canvas: sky, hot horizon, sun blob and a
  // few dark blocks so paint and glass pick up street shapes in their reflections
  const cv = document.createElement('canvas');
  cv.width = 512; cv.height = 256;
  const c = cv.getContext('2d');
  const g = c.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, '#2f6fb8');
  g.addColorStop(0.34, '#8ec6e8');
  g.addColorStop(0.47, '#e8ecdf');
  g.addColorStop(0.52, '#fff4d8');
  g.addColorStop(0.56, '#cfc3ab');
  g.addColorStop(0.78, '#8a8175');
  g.addColorStop(1, '#5f5a52');
  c.fillStyle = g;
  c.fillRect(0, 0, 512, 256);
  // horizon glow
  const hg = c.createLinearGradient(0, 108, 0, 148);
  hg.addColorStop(0, 'rgba(255,246,220,0)');
  hg.addColorStop(0.5, 'rgba(255,248,225,.85)');
  hg.addColorStop(1, 'rgba(255,240,205,0)');
  c.fillStyle = hg;
  c.fillRect(0, 108, 512, 40);
  // sun
  const sunX = 380, sunY = 78;
  const rg = c.createRadialGradient(sunX, sunY, 2, sunX, sunY, 46);
  rg.addColorStop(0, 'rgba(255,253,244,1)');
  rg.addColorStop(0.22, 'rgba(255,246,214,.92)');
  rg.addColorStop(0.55, 'rgba(255,236,190,.34)');
  rg.addColorStop(1, 'rgba(255,236,190,0)');
  c.fillStyle = rg;
  c.fillRect(sunX - 60, sunY - 60, 120, 120);
  // distant blocks on the horizon for shaped reflections
  const blocks = [[0.06, 0.62, 0.10], [0.19, 0.72, 0.07], [0.33, 0.55, 0.12], [0.47, 0.66, 0.08],
    [0.62, 0.58, 0.13], [0.76, 0.70, 0.09], [0.88, 0.64, 0.11]];
  for (const [u, hgt, w] of blocks) {
    const x = u * 512, ww = w * 512, hh = hgt * 96;
    const bg = c.createLinearGradient(0, 128 - hh, 0, 128);
    bg.addColorStop(0, 'rgba(120,116,110,.55)');
    bg.addColorStop(1, 'rgba(72,70,66,.75)');
    c.fillStyle = bg;
    c.fillRect(x, 128 - hh, ww, hh);
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const env = pmrem.fromEquirectangular(tex).texture;
  tex.dispose();
  pmrem.dispose();
  return env;
}
// real HDR sky from Poly Haven (CC0), already part of the offline cache: the glass,
// chrome and wet asphalt now reflect an actual sky instead of a painted gradient.
// the painted canvas above stays as the instant fallback until the HDR is decoded.
scene.environment = buildEnvironment();
scene.environmentIntensity = 1.0;
const HDRI_SETS = {
  day: './assets/hdri/kloofendal_48d_partly_cloudy_puresky_2k.hdr',
  dusk: './assets/hdri/qwantani_dusk_2_puresky_2k.hdr',
  clear: './assets/hdri/syferfontein_18d_clear_puresky_2k.hdr',
};
const hdriCache = {};
const hdriSky = {};
function loadHdri(kind) {
  const url = HDRI_SETS[kind];
  if (!url) return Promise.resolve(null);
  if (hdriCache[kind]) return Promise.resolve(hdriCache[kind]);
  return new Promise((res) => {
    new RGBELoader().load(url, (tex) => {
      tex.mapping = THREE.EquirectangularReflectionMapping;
      const pmrem = new THREE.PMREMGenerator(renderer);
      pmrem.compileEquirectangularShader();
      const env = pmrem.fromEquirectangular(tex).texture;
      pmrem.dispose();
      // the raw HDR stays: it is the sky you actually see behind the city
      hdriSky[kind] = tex;
      hdriCache[kind] = env;
      res(env);
    }, undefined, () => res(null));
  });
}
function hdriForHour(h) {
  if (h < 6.5 || h > 19.5) return 'dusk';
  if (h > 16.5) return 'dusk';
  return 'day';
}
let hdriKind = null;
async function applyHdri(kind) {
  if (kind === hdriKind) return;
  const env = await loadHdri(kind);
  if (!env) return;
  hdriKind = kind;
  scene.environment = env;
  scene.environmentIntensity = kind === 'dusk' ? 1.0 : 1.3;
  // the raw HDR was only needed for the lighting probe: drop it, a 2K HDR kept
  // alive as a background doubles the sky memory on a phone for very little gain
  hdriSky[kind] = null;
}
applyHdri(hdriForHour((typeof save !== 'undefined' && save && save.clock) || 9));

const sunDisc = new THREE.Mesh(new THREE.SphereGeometry(26, 12, 10), new THREE.MeshBasicMaterial({ color: 0xfff4cf, fog: false }));
scene.add(sunDisc);
const sunGlow = new THREE.Mesh(new THREE.SphereGeometry(70, 12, 10), new THREE.MeshBasicMaterial({ color: 0xfff0c0, transparent: true, opacity: 0.18, fog: false }));
scene.add(sunGlow);

const hemi = new THREE.HemisphereLight(0xa8d2f2, 0x9c7f58, 0.34);
scene.add(hemi);
const amb = new THREE.AmbientLight(0xffe9cc, 0.14);
scene.add(amb);
const sun = new THREE.DirectionalLight(0xfff0d2, 5.2);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -70;
sun.shadow.camera.right = 70;
sun.shadow.camera.top = 70;
sun.shadow.camera.bottom = -70;
sun.shadow.camera.near = 1;
sun.shadow.camera.far = 320;
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.035;
sun.shadow.normalBias = 0.02;
sun.shadow.radius = 2.2;
scene.add(sun);
scene.add(sun.target);

function applyQuality(q) {
  if (q === 'high') {
    renderer.shadowMap.enabled = true;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, IS_PHONE ? 1.6 : 2));
    sun.shadow.mapSize.set(2048, 2048);
  } else if (q === 'med') {
    renderer.shadowMap.enabled = true;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.15));
    sun.shadow.mapSize.set(1024, 1024);
  } else {
    renderer.shadowMap.enabled = false;
    renderer.setPixelRatio(1);
  }
  if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
  resize();
}

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
window.addEventListener('orientationchange', () => setTimeout(resize, 250));
resize();

// ---------------------------------------------------------------------------
//  light motion blur — a five-tap radial smear that only exists at speed.
//  Below ~52 km/h the scene is drawn straight to the canvas exactly as before,
//  so a parked van or a menu costs nothing.
// ---------------------------------------------------------------------------
const MB = { rt: null, w: 0, h: 0, scene: null, cam: null, quad: null, mat: null, amt: 0 };
function mbBuild() {
  if (MB.mat) return;
  MB.mat = new THREE.ShaderMaterial({
    uniforms: { tDiffuse: { value: null }, uAmt: { value: 0 }, uAspect: { value: 1 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: [
      'uniform sampler2D tDiffuse; uniform float uAmt; uniform float uAspect; varying vec2 vUv;',
      'void main(){',
      '  vec2 d = (vUv - 0.5) * vec2(uAspect, 1.0);',
      '  float w = smoothstep(0.26, 0.86, length(d)) * uAmt;',
      '  vec4 sum = texture2D(tDiffuse, vUv);',
      '  for (int i = 1; i <= 2; i++) {',
      '    float t = float(i) / 2.0;',
      '    sum += texture2D(tDiffuse, vUv - (vUv - 0.5) * w * t * 0.075);',
      '  }',
      '  gl_FragColor = sum / 3.0;',
      '  #include <colorspace_fragment>',
      '}',
    ].join('\n'),
    depthTest: false, depthWrite: false, toneMapped: false,
  });
  MB.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), MB.mat);
  MB.quad.frustumCulled = false;
  MB.scene = new THREE.Scene();
  MB.scene.add(MB.quad);
  MB.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
}
function renderScene() {
  const kmh = Math.abs((car && car.speed) || 0) * 3.6;
  // switched off for now: the extra full-screen pass could not be verified on a real
  // device from here, and the road and the suspension matter more than the blur
  const MB_ON = false;
  const want = (!MB_ON || (settings && settings.quality === 'low')) ? 0 : Math.min(1, Math.max(0, (kmh - 52) / 22));
  MB.amt += (want - MB.amt) * 0.1;
  if ((shadowTick++ % 8) === 0) renderer.shadowMap.needsUpdate = true;
  if (MB.amt < 0.015) { renderer.render(scene, camera); return; }
  mbBuild();
  const s = new THREE.Vector2();
  renderer.getDrawingBufferSize(s);
  // the blurred frame is drawn at 0.7 scale: at speed the softer image reads as motion
  // and the pass costs half the fill of a full-resolution one
  const w = Math.max(2, Math.floor(s.x * 0.7)), h = Math.max(2, Math.floor(s.y * 0.7));
  if (!MB.rt || MB.w !== w || MB.h !== h) {
    if (MB.rt) MB.rt.dispose();
    MB.rt = new THREE.WebGLRenderTarget(w, h, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, stencilBuffer: false });
    MB.w = w; MB.h = h;
  }
  renderer.setRenderTarget(MB.rt);
  renderer.render(scene, camera);
  renderer.setRenderTarget(null);
  MB.mat.uniforms.tDiffuse.value = MB.rt.texture;
  MB.mat.uniforms.uAmt.value = MB.amt;
  MB.mat.uniforms.uAspect.value = camera.aspect;
  renderer.render(MB.scene, MB.cam);
}
window.__mb = MB;

// ---------------------------------------------------------------------------
//  game state
// ---------------------------------------------------------------------------
let world = null;
let mapData = null;
let van = null;
let car = null;
let traffic = null;
let peds = null;
let pax = null;
let running = false;
let cabinSeats = null;
let cabinSeatPos = [];
let camDist = 11;
let shake = 0;
let bIndex = null;

const input = { steer: 0, throttle: 0, brake: 0, clutch: 0, gear: 0, horn: false, auto: true };

// ---------------------------------------------------------------------------
//  audio (محرك + كلاكس)
// ---------------------------------------------------------------------------
let audioVolume = 0.7, shakeScale = 0.6;
let reverseMode = false;
let actx = null, engOsc = null, engOsc2 = null, engGain = null, engFilter = null, hornNodes = null;

function initAudio() {
  if (actx) return;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  actx = new AC();
  engGain = actx.createGain();
  engGain.gain.value = 0.0;
  engFilter = actx.createBiquadFilter();
  engFilter.type = 'lowpass';
  engFilter.frequency.value = 700;
  engOsc = actx.createOscillator();
  engOsc.type = 'sawtooth';
  engOsc.frequency.value = 60;
  engOsc2 = actx.createOscillator();
  engOsc2.type = 'square';
  engOsc2.frequency.value = 30;
  const g2 = actx.createGain();
  g2.gain.value = 0.35;
  engOsc.connect(engFilter);
  engOsc2.connect(g2).connect(engFilter);
  engFilter.connect(engGain).connect(actx.destination);
  engOsc.start();
  engOsc2.start();
}

function updateEngineSound() {
  if (!actx || !car) return;
  const rpm = car.rpm;
  const f = 26 + (rpm / 60) * 1.35;
  engOsc.frequency.setTargetAtTime(f, actx.currentTime, 0.05);
  engOsc2.frequency.setTargetAtTime(f * 0.5, actx.currentTime, 0.05);
  engFilter.frequency.setTargetAtTime(420 + rpm * 0.32, actx.currentTime, 0.08);
  const load = car.stalled ? 0 : (0.055 + input.throttle * 0.09) * audioVolume;
  engGain.gain.setTargetAtTime(running ? load : 0, actx.currentTime, 0.09);
}

function startAudio() {
  if (!soundBank || audioUnlocked) return;
  audioUnlocked = true;
  unlock(soundBank);
  if (packSnd && packSnd.has && packSnd.has('engine')) {
    try {
      const e = packSnd.makeEngine();
      if (e) { e.setVolume(packSnd.vol.engine); e.start(); }
      packSnd.makeAmbient('traffic', 0.2);
    } catch (e) { console.warn('pack engine failed', e && e.message); }
  } else {
    try { engineSnd = createEngine(soundBank); engineSnd.start(0.4); } catch (e) { engineSnd = null; }
  }
}
window.addEventListener('pointerdown', startAudio);
window.addEventListener('keydown', startAudio);

function hornOn() {
  if (packSnd) { try { packSnd.play('horn', { volume: 0.85 }); return; } catch (e) {} }
  if (soundBank) { try { playSnd(soundBank, 'horn'); } catch (e) {} return; }
  if (!actx) return;
  if (hornNodes) return;
  const g = actx.createGain();
  g.gain.value = 0.12;
  const o1 = actx.createOscillator();
  o1.type = 'square'; o1.frequency.value = 392;
  const o2 = actx.createOscillator();
  o2.type = 'sawtooth'; o2.frequency.value = 494;
  o1.connect(g); o2.connect(g); g.connect(actx.destination);
  o1.start(); o2.start();
  hornNodes = { g, o1, o2 };
}
function hornOff() {
  if (!hornNodes) return;
  hornNodes.o1.stop(); hornNodes.o2.stop();
  hornNodes = null;
}

// ---------------------------------------------------------------------------
//  load
// ---------------------------------------------------------------------------
async function boot() {
  const ldFill = $('ldFill'), ldMsg = $('ldMsg');
  // the menu is DOM only: show it at once, the world builds behind it
  try { $('loading').classList.add('hidden'); $('start').classList.remove('hidden'); } catch (e) {}
  const AR = ['٠','١','٢','٣','٤','٥','٦','٧','٨','٩'];
  const arNum = (n) => String(Math.round(n)).split('').map((c) => AR[+c] ?? c).join('');
  const ldSet = (pct, msg) => {
    ldFill.style.width = Math.max(0, Math.min(100, pct)) + '%';
    ldMsg.textContent = msg + ' · ' + arNum(pct) + '٪';
  };
  ldSet(15, 'بنقرا خرايط إسكندرية…');
  mapData = await fetch('mapdata.json').then((r) => r.json());
  ldSet(32, 'بنحمّل أدوات الشارع…');
  try {
    window.__propKit = await loadProps((done, total) => {
      ldSet(32 + (done / total) * 12, 'بنحمّل أدوات الشارع…');
    });
    console.log('props ready', window.__propKit.length);
  } catch (e) { console.warn('props failed', e && e.message); }

  ldSet(45, 'بنبني الشوارع والعمارات…');
  await new Promise((r) => setTimeout(r, 30));

  // rough start point first: the kit district is centred on it
  const startGuess = (() => {
    const inside0 = (x, z) => x > CLIP.x0 + 120 && x < CLIP.x1 - 120 && z > CLIP.z0 + 120 && z < CLIP.z1 - 120;
    let best0 = null, len0 = 0;
    for (const r of (mapData.roads || [])) {
    if (!r || !r.p || !r.p.length) continue;
      if (r.w < 9 || !r.p || r.p.length < 2) continue;
      const a = r.p[0], b = r.p[r.p.length - 1];
      if (!inside0(a[0], a[1]) || !inside0(b[0], b[1])) continue;
      let L = 0;
      for (let i = 0; i < r.p.length - 1; i++) L += Math.hypot(r.p[i + 1][0] - r.p[i][0], r.p[i + 1][1] - r.p[i][1]);
      if (L > len0) { len0 = L; best0 = r.p[Math.floor(r.p.length / 2)]; }
    }
    return best0 || [0, 0];
  })();
  // the district lives on the densest 500 x 500 m of real OSM fabric (المنشية / محطة مصر side)
  const kitZone = { x: -284, z: -34, r: 380 };

  let roadMats = {};
  try {
    const { material: packMaterial } = await import('./pack/loader.js');
    roadMats = {
      asphalt: await packMaterial('road_asphalt', { repeat: 1, roughness: 1.0 }),
      pavement: await packMaterial('sidewalk_paving', { repeat: 1, roughness: 1.0 }),
    };
    const facade = await packMaterial('plaster_weathered', { repeat: 1 });
    roadMats.facadeNormal = facade.normalMap;
    roadMats.facadeRough = facade.roughnessMap;
    // ground textures have to stay sharp at a shallow angle or the street turns to mush
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    for (const m of [roadMats.asphalt, roadMats.pavement]) {
      if (!m || !m.isMaterial) continue;
      for (const k of ['map', 'normalMap', 'roughnessMap']) {
        if (m[k]) { m[k].anisotropy = Math.min(8, maxAniso); m[k].needsUpdate = true; }
      }
      if (m.normalScale) m.normalScale.set(1.15, 1.15);
    }
    console.log('road textures ready');
  } catch (e) { console.warn('road textures failed', e); }

// the optional high-resolution pack lives in its own cache: use its maps when the
// player has already downloaded it, and leave everything untouched when they have not
async function packMaps(id) {
  try {
    if (!('caches' in window)) return null;
    const c = await caches.open('nafas-pack-v1');
    const keys = await c.keys();
    if (!keys.length) return null;
    const tex = async (suffix, srgb) => {
      const k = keys.find((q) => q.url.includes(id + suffix));
      if (!k) return null;
      const res = await c.match(k);
      if (!res) return null;
      const blob = await res.blob();
      if (!blob.size) return null;
      const t = await new THREE.TextureLoader().loadAsync(URL.createObjectURL(blob));
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      return t;
    };
    const out = { map: await tex('_Diffuse', true), normalMap: await tex('_nor_gl'), roughnessMap: await tex('_Rough') };
    return (out.map || out.normalMap) ? out : null;
  } catch (e) { return null; }
}

  // a downloaded pack upgrades the street: sharper asphalt and pavers
  try {
    const hiRoad = await packMaps('asphalt_01');
    if (hiRoad && roadMats.asphalt) {
      if (hiRoad.map) roadMats.asphalt.map = hiRoad.map;
      if (hiRoad.normalMap) roadMats.asphalt.normalMap = hiRoad.normalMap;
      if (hiRoad.roughnessMap) roadMats.asphalt.roughnessMap = hiRoad.roughnessMap;
      // the road used per-vertex shading; with a real texture the texture has to show
      roadMats.asphalt.vertexColors = false;
      if (roadMats.asphalt.color) roadMats.asphalt.color.set(0x8e9095);
      roadMats.asphalt.needsUpdate = true;
      window.__packRoad = true;
    }
    const hiPav = await packMaps('concrete_floor_02');
    if (hiPav && roadMats.pavement) {
      if (hiPav.map) roadMats.pavement.map = hiPav.map;
      if (hiPav.normalMap) roadMats.pavement.normalMap = hiPav.normalMap;
      if (hiPav.roughnessMap) roadMats.pavement.roughnessMap = hiPav.roughnessMap;
      roadMats.pavement.vertexColors = false;
      if (roadMats.pavement.color) roadMats.pavement.color.set(0xc9c2b2);
      roadMats.pavement.needsUpdate = true;
      window.__packPav = true;
    }
  } catch (e) { console.warn('pack maps skipped', e); }

  world = buildWorld(scene, mapData, { skip: kitZone, mats: roadMats });
  // a downloaded pack also gives the facades real relief: the painted windows stay,
  // but the plaster and brick get a normal and roughness map. The district builds a
  // moment after the world, so wait for its material list.
  (async () => {
    try {
      let list = [];
      for (let i = 0; i < 40; i++) {
        list = window.__facadeLod || [];
        if (list.length) break;
        await new Promise((r) => setTimeout(r, 500));
      }
      if (!list.length) return;
      const fac = await packMaps('beige_wall_001');
      if (!fac) return;
      for (const m of list) {
        if (fac.normalMap) { const n = fac.normalMap.clone(); n.needsUpdate = true; n.repeat.set(1.6, 1.6); m.normalMap = n; m.normalScale = new THREE.Vector2(1.25, 1.25); }
        if (fac.roughnessMap) { const r = fac.roughnessMap.clone(); r.needsUpdate = true; r.repeat.set(1.6, 1.6); m.roughnessMap = r; }
        m.needsUpdate = true;
      }
      window.__packFacade = list.length;
    } catch (e) { console.warn('facade maps skipped', e); }
  })();
  // where the player will start: detail and the first ring of buildings centre on it
  const nearPt = { x: kitZone.x, z: kitZone.z };
  try {
    // spawn in the middle of a real street of the quarter, facing along it, and pick
    // the street with the most other streets around it, so buildings line both sides
    // from the first metre. Wide arterials are skipped: they have no shopfronts.
    const segsC = [];
    for (const r of (mapData.roads || [])) {
      const w = r.w || 8;
      if (w > 14) continue;
      for (let i = 0; i < r.p.length - 1; i++) {
        const a = r.p[i], b2 = r.p[i + 1];
        const L = Math.hypot(b2[0] - a[0], b2[1] - a[1]);
        if (L < 45) continue;
        const mx = (a[0] + b2[0]) / 2, mz = (a[1] + b2[1]) / 2;
        if (Math.abs(mx - kitZone.x) > 190 || Math.abs(mz - kitZone.z) > 190) continue;
        segsC.push({ x: mx, z: mz, h: Math.atan2(b2[0] - a[0], b2[1] - a[1]), L: L, w: w,
          d: Math.hypot(mx - kitZone.x, mz - kitZone.z), n: 0 });
      }
    }
    // score by how many of the four quadrants around a point have streets in them:
    // a point boxed in on every side is a street the player cannot drive out of
    for (const c of segsC) {
      let n1 = 0, n2 = 0, n3 = 0, n4 = 0;
      for (const o of segsC) {
        if (o === c) continue;
        const dx = o.x - c.x, dz = o.z - c.z;
        if (Math.abs(dx) > 130 || Math.abs(dz) > 130) continue;
        c.n++;
        if (dx >= 0 && dz >= 0) n1++; else if (dx < 0 && dz >= 0) n2++;
        else if (dx < 0 && dz < 0) n3++; else n4++;
      }
      c.q = [n1, n2, n3, n4].filter((v) => v >= 2).length;
      c.minq = Math.min(n1, n2, n3, n4);
    }
    segsC.sort((p, q) => (q.q - p.q) || (q.minq - p.minq) || (q.n - p.n) || (p.d - q.d));
    window.__cands = segsC.map((c) => ({ x: c.x, z: c.z, h: c.h, L: c.L, w: c.w }));
    const bs = segsC[0];
    if (bs) {
      nearPt.x = bs.x; nearPt.z = bs.z; nearPt.h = bs.h;
      window.__spawnInfo = { x: Math.round(bs.x), z: Math.round(bs.z), n: bs.n, L: Math.round(bs.L), w: bs.w, cands: segsC.length };
    }
  } catch (e) {}
  try {
    // the streets around the spawn are built first, the rest follows in the background
    window.__nearReady = false;
    window.__nearP = new Promise((res) => { window.__nearResolve = res; });
    const dzStart = () => {
      const t0 = performance.now();
      buildDistrict(scene, mapData, {
        cx: nearPt.x, cz: nearPt.z, size: 1300, nearX: nearPt.x, nearZ: nearPt.z,
        onNear: (info) => {
          try { if (info && info.spots) relocateSpawn(info.spots); } catch (e) { console.warn('relocate failed', e && e.message); }
          window.__nearReady = true;
          if (window.__nearResolve) window.__nearResolve();
        },
      })
        .then((dz) => {
          window.__district = dz;
          districtBills = (dz && dz.billboards) || [];
          console.log('district ready in', Math.round(performance.now() - t0), 'ms');
          // real people walking the pavements (loaded after the street is up)
          try {
            import('./cast.js').then(({ createStreetCast }) => createStreetCast({
              scene, segs: (dz && dz.segs) || [], nearX: nearPt.x, nearZ: nearPt.z, count: 12,
            }).then((c) => { if (c) console.log('street cast ready', c.count); })
              .catch((e) => console.warn('cast failed', e && e.message)));
          } catch (e) { console.warn('cast failed', e); }
        })
        .catch((e) => { console.warn('district failed', (e && (e.stack || e.message)) || String(e)); if (window.__nearResolve) window.__nearResolve(); });
    };
    dzStart();
  } catch (e) { console.warn('district failed', e); }
  try {
    await loadPack(renderer);
    let envDone = false;
    try {
      await packEnv(renderer, scene, { intensity: 0.5, background: false });
      console.log('hdri environment ready');
      envDone = true;
    } catch (e) { console.warn('hdri failed, procedural sky', e && e.message); }
    if (!envDone) {
    // local procedural sky environment — no network file, no .hdr dependency
      {
        const cv = document.createElement('canvas');
        cv.width = 512; cv.height = 256;
        const cx2 = cv.getContext('2d');
        const g = cx2.createLinearGradient(0, 0, 0, 256);
        g.addColorStop(0.0, '#3f86c4');
        g.addColorStop(0.45, '#9fd0ec');
        g.addColorStop(0.52, '#f2e6cf');
        g.addColorStop(0.62, '#b9b2a4');
        g.addColorStop(1.0, '#8d877c');
        cx2.fillStyle = g; cx2.fillRect(0, 0, 512, 256);
        const tex = new THREE.CanvasTexture(cv);
        tex.mapping = THREE.EquirectangularReflectionMapping;
        tex.colorSpace = THREE.SRGBColorSpace;
        const pmrem = new THREE.PMREMGenerator(renderer);
        scene.environment = pmrem.fromEquirectangular(tex).texture;
        scene.environmentIntensity = 1.05;
        pmrem.dispose(); tex.dispose();
        console.log('sky environment ready');
      }
    }
    console.log('pack env loaded');
  } catch (e) { console.warn('pack env failed', e); }
  // the real minibus model from the asset agent (metres, +Z forward, wheels named)
  try {
    const { GLTFLoader } = await import('./kit/vendor/three/jsm/loaders/GLTFLoader.js');
    const gl = new GLTFLoader();
    window.__minibus = await gl.loadAsync('assets/models/vehicles/assets/minibus_white.glb');
    console.log('minibus glb ready');
  } catch (e) { console.warn('minibus glb failed', e && e.message); }
  ldSet(62, 'بنحمّل عربيات الشارع…');
  try {
    window.__fleet = await loadFleet((done, total) => {
      ldSet(62 + (done / total) * 12, 'بنحمّل عربيات الشارع…');
    });
    console.log('fleet ready', window.__fleet.length, 'types');
  } catch (e) { console.warn('fleet failed', e && e.message); }

  ldSet(75, 'بنجهّز الميكروباص…');
  await new Promise((r) => setTimeout(r, 30));

  // building collision index
  bIndex = new Map();
  for (const b of mapData.buildings) {
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (const p of b.p) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); }
    const k = `${Math.floor(x0 / 40)}_${Math.floor(z0 / 40)}`;
    if (!bIndex.has(k)) bIndex.set(k, []);
    bIndex.get(k).push({ x0, x1, z0, z1 });
  }

  // player car on the longest main road (the corniche)
  // start on a real road that is fully inside the drawn area
  const inside = (px, pz) => px > CLIP.x0 + 120 && px < CLIP.x1 - 120 && pz > CLIP.z0 + 120 && pz < CLIP.z1 - 120;
  let best = null, bestLen = 0;
  for (const e of world.graph.edges) {
    if (e.w < 9) continue;
    if (!inside(e.pts[0][0], e.pts[0][1]) || !inside(e.pts[e.pts.length - 1][0], e.pts[e.pts.length - 1][1])) continue;
    if (e.len > bestLen) { bestLen = e.len; best = e; }
  }
  let sp = [0, 0], heading = 0;
  if (best) {
    const mid = Math.floor(best.pts.length / 2);
    sp = best.pts[mid];
    const nxt = best.pts[mid + 1] || best.pts[mid - 1] || best.pts[mid];
    heading = Math.atan2(nxt[0] - sp[0], nxt[1] - sp[1]);
  } else {
    // fallback: first road point inside the map
    for (const e of world.graph.edges) {
      const p = e.pts.find((q) => inside(q[0], q[1]));
      if (p) { sp = p; break; }
    }
  }
  { // spawn inside the district, on the nearest road to its centre
    let bd = 1e9;
    for (const e of world.graph.edges) {
      if (e.w < 5) continue;
      for (let i = 0; i < e.pts.length - 1; i++) {
        const a = e.pts[i], b2 = e.pts[i + 1];
        const mx = (a[0] + b2[0]) / 2, mz = (a[1] + b2[1]) / 2;
        const d2 = (mx - kitZone.x) ** 2 + (mz - kitZone.z) ** 2;
        if (d2 < bd) { bd = d2; sp = [mx, mz]; heading = Math.atan2(b2[0] - a[0], b2[1] - a[1]); }
      }
    }
  }
  console.log('start point', sp[0].toFixed(0), sp[1].toFixed(0), 'on road', !!best);

  try {
    if (location.search.includes('street')) {
    world.root.visible = false;
    try {
      const st = await buildDemoStreet(scene, { x: 1500, z: 1500, length: 230 });
      window.__street = st;
    } catch (e) { console.warn('demo street failed', e); }
  }

  van = makeVanPack({ bodyColor: PAINTS[save.paint] ? PAINTS[save.paint].color : 0xf2f4f6 });
  } catch (e) {
    console.warn('pack van failed, falling back', e);
    van = makeVan();
  }
  scene.add(van.group);

  // seats inside the cabin, filled as passengers board
  cabinSeats = new THREE.Group();
  van.group.add(cabinSeats);
  const SEAT_POS = [];
  for (const z of [-1.15, -0.35, 0.45, 1.25]) {
    for (const x of [-0.45, 0.45]) SEAT_POS.push([x, 0.72, z]);
  }
  cabinSeatPos = SEAT_POS;
  car = makeCarState(sp[0], sp[1], heading);
  window.__car = car;
  // spawn stays on the street the district was built around
  // "رجّعني للشارع": drop the van on the nearest street when it is wedged
  try {
    const stBtn = document.getElementById('btnStreet');
    if (stBtn && !stBtn.__wired) {
      stBtn.__wired = true;
      stBtn.addEventListener('click', () => {
        try {
          const roads = (mapData && mapData.roads) || [];
          let best = null, bd = 1e9;
          for (const r of roads) {
            if (!r.p || r.p.length < 2) continue;
            for (let i = 0; i < r.p.length - 1; i++) {
              const a = r.p[i], b = r.p[i + 1];
              const dx = b[0] - a[0], dz = b[1] - a[1];
              const L2 = dx * dx + dz * dz;
              if (!L2) continue;
              let t = ((car.pos.x - a[0]) * dx + (car.pos.z - a[1]) * dz) / L2;
              t = Math.max(0, Math.min(1, t));
              const px = a[0] + dx * t, pz = a[1] + dz * t;
              const d = Math.hypot(car.pos.x - px, car.pos.z - pz);
              if (d < bd) { bd = d; best = { px, pz, h: Math.atan2(dx, dz) }; }
            }
          }
          if (best && bd < 400) {
            car.pos.x = best.px; car.pos.z = best.pz;
            car.heading = best.h; car.speed = 0;
            window.__stuckT = 0;
            stBtn.classList.add('hidden');
            toast('رجعناك على الشارع');
          }
        } catch (e) {}
      });
    }
  } catch (e) {}

  if (location.search.includes('street')) {
    car.pos.x = 1500; car.pos.z = 1500 - 96; car.heading = 0;
  }

  try { soundBank = await loadSounds('./snd/sounds/'); console.log('sound bank ready', Object.keys(soundBank.buffers).length); }
  catch (e) { console.warn('sound bank failed', e); }
  try {
    if (soundBank) {
      packSnd = createSoundPack(soundBank.ctx);
      await packSnd.load(['engine', 'horn', 'door', 'indicator', 'traffic']);
      console.log('sound pack ready');
    }
  } catch (e) { console.warn('sound pack failed', e && e.message); }
  try { await initPassengers(); console.log('passenger pack ready'); }
  catch (e) { console.warn('passenger pack failed', e); }
  buildFuelStations();
  try { buildStands(); console.log('stands ready', stands.length); } catch (e) { console.warn('stands failed', e && e.message); }
  // the frontage list streams in: wait until it stops growing so the house lands on the
  // same street every load (bounded so a slow device still gets a house)
  (function waitSpots() {
    let last = -1, stable = 0, tries = 0;
    const tick = () => {
      const n = (world && world.spots) ? world.spots.length : 0;
      if (n === last && n > 0) stable++; else { stable = 0; last = n; }
      if (stable >= 4 || ++tries > 60) { try { buildHouse(); } catch (e) { console.warn('house failed', e && e.message); } return; }
      setTimeout(tick, 250);
    };
    tick();
  })();
  setTimeout(() => { try { buildRadars(); } catch (e) { console.warn('radars failed', e && e.message); } }, 1500);
  setTimeout(() => { try { buildTrafficLights(); } catch (e) { console.warn('lights failed', e && e.message); } }, 2200);
  setTimeout(() => { try { buildLitWindows(); } catch (e) { console.warn('lit windows failed', e && e.message); } }, 4200);
  setTimeout(() => { try { buildStreetLamps(); } catch (e) { console.warn('lamps failed', e && e.message); } }, 3000);
  traffic = new Traffic(scene, world.graph, 34);
  peds = new Pedestrians(scene, world.graph, 70);
  window.__pedsRef = peds;
  try { initPedGlb(scene, peds); } catch (e) { console.warn('pedglb init failed', e && e.message); }
  try { initRealCars(scene, peds); } catch (e) { console.warn('realcars init failed', e && e.message); }
  pax = new Passengers(scene, world, (amount) => {
    save.money += amount;
    save.trips += 1;
    trip.fares += amount;
    trip.riders += 1;
    if (packSnd) { try { packSnd.play('indicator', { rate: 1.9, volume: 0.5 }); } catch (e) {} }
    save.rep = Math.min(100, (save.rep || 50) + 0.6);
    save.today = save.today || { fares: 0, riders: 0 };
    save.today.fares += amount;
    save.today.riders += 1;
    toast(`+${amount} جنيه`);
    writeSave();
    updateHud(true);
  });

  // every rider who actually gets on is saved in the phone book
  if (pax && pax.board) {
    const boardOrig = pax.board.bind(pax);
    pax.board = (p) => { try { registerRider(p); } catch (e) {} return boardOrig(p); };
  }

  // never start inside a building: walk outward until the spot is clear
  {
    let ok = false;
    for (let r = 0; r <= 24 && !ok; r += 2) {
      for (let a = 0; a < 8 && !ok; a++) {
        const ang = (a / 8) * Math.PI * 2;
        const tx = sp[0] + Math.sin(ang) * r, tz = sp[1] + Math.cos(ang) * r;
        if (!hitsBuilding(tx, tz)) { sp = [tx, tz]; ok = true; }
      }
    }
    if (!ok) console.warn('no clear spawn found, staying put');
    if (nearPt && typeof nearPt.h === 'number' && nearPt.h === nearPt.h) {
      sp = [nearPt.x, nearPt.z];
      heading = nearPt.h;
      car.heading = heading;
      van.group.rotation.y = heading;
      car.pos.x = sp[0]; car.pos.z = sp[1];
      van.group.position.set(sp[0], 0, sp[1]);
      camera.position.set(car.pos.x - Math.sin(heading) * 7, 3.2, car.pos.z - Math.cos(heading) * 7);
      camera.lookAt(car.pos.x, 1.6, car.pos.z);
    }
    car.pos.x = sp[0]; car.pos.z = sp[1];
  }
  camera.position.set(car.pos.x - Math.sin(heading) * 7, 3.2, car.pos.z - Math.cos(heading) * 7);
  camera.lookAt(car.pos.x, 1.6, car.pos.z);
  van.group.position.set(car.pos.x, 0, car.pos.z);
  van.group.rotation.y = heading;

  applySettings();
  buildPoiPool();
  try { buildMinimapBase(); } catch (e) { console.warn('minimap base failed', e && e.message); }

  window.__build = 'near-v7';
  ldFill.style.width = '100%';
  ldMsg.textContent = 'بنجهّز الشارع…';
  // the block ring around the spawn must exist before the player can press العب
  try { await Promise.race([window.__nearP || Promise.resolve(), new Promise((r) => setTimeout(r, 6000))]); } catch (e) {}
  ldMsg.textContent = 'جاهز';
  // the menu was already shown at the top of boot — never re-open it under the player
  $('loading').classList.add('hidden');

  // mark selected mode
  document.querySelectorAll('.seg').forEach((b) => {
    b.classList.toggle('active', b.dataset.mode === save.mode);
  });
  updateHud(true);
  requestAnimationFrame(frame);
}

// ---------------------------------------------------------------------------
//  POI shop signs (أسماء محلات حقيقية من OSM)
// ---------------------------------------------------------------------------
const POI_POOL = 16;
const poiSigns = [];
const poiCache = new Map();
let poiTimer = 0;

function poiTexture(name, kind) {
  if (poiCache.has(name)) return poiCache.get(name);
  const cv = document.createElement('canvas');
  cv.width = 512; cv.height = 128;
  const c = cv.getContext('2d');
  const bg = {
    pharmacy: '#0e7c5a', restaurant: '#b3402f', cafe: '#6b4a2f', bakery: '#a86b2c',
    bank: '#123f73', books: '#5b3f7a', supermarket: '#1f6b3a', clothes: '#7a2f5b',
    hospital: '#8a1f1f', school: '#2a4f7a', fuel: '#4a4a4a', mosque: '#1f6b5a',
  }[kind] || '#123f73';
  c.fillStyle = bg;
  c.fillRect(0, 0, 512, 128);
  c.strokeStyle = 'rgba(255,255,255,.85)';
  c.lineWidth = 6;
  c.strokeRect(6, 6, 500, 116);
  c.fillStyle = '#fff';
  c.textAlign = 'center';
  c.direction = 'rtl';
  c.font = 'bold 54px CairoAr, Tahoma, sans-serif';
  let t = name;
  if (t.length > 22) t = t.slice(0, 21) + '…';
  c.fillText(t, 256, 84);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  poiCache.set(name, tex);
  return tex;
}

function buildPoiPool() {
  const geo = new THREE.PlaneGeometry(5.2, 1.3);
  for (let i = 0; i < POI_POOL; i++) {
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ transparent: true }));
    m.visible = false;
    scene.add(m);
    poiSigns.push({ mesh: m, poi: null });
  }
}

const fuelStations = [];
let districtBills = [];
// --- autosave: every 10 s and whenever the page is hidden
setInterval(() => { try { writeSave(); } catch (e) {} }, 10000);
window.addEventListener('pagehide', () => { try { writeSave(); } catch (e) {} });
document.addEventListener('visibilitychange', () => { if (document.hidden) { try { writeSave(); } catch (e) {} } });

const trip = { fares: 0, riders: 0 };
let soundBank = null, engineSnd = null, audioUnlocked = false, packSnd = null;
const DISTRICT_C = { x: -284, z: -34 };

function addStation(x, z, name) {
  const roofMat = new THREE.MeshStandardMaterial({ color: 0xf2f5f8, roughness: .55, metalness: .1 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xe23b3b, roughness: .6 });
  const pumpMat = new THREE.MeshStandardMaterial({ color: 0xdfe6ee, roughness: .4, metalness: .35 });
  const poleMat = new THREE.MeshStandardMaterial({ color: 0xb9c4cf, roughness: .45, metalness: .5 });
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(16, 0.55, 11), roofMat);
  roof.position.y = 5.2; roof.castShadow = true; g.add(roof);
  const band = new THREE.Mesh(new THREE.BoxGeometry(16.2, 0.9, 11.2), trimMat);
  band.position.y = 4.6; g.add(band);
  for (const [dx, dz] of [[-6.5, -4], [6.5, -4], [-6.5, 4], [6.5, 4]]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 4.2, 8), poleMat);
    pole.position.set(dx, 2.1, dz); pole.castShadow = true; g.add(pole);
  }
  for (const dx of [-2.6, 2.6]) {
    const pump = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.0, 0.7), pumpMat);
    pump.position.set(dx, 1.0, 0); pump.castShadow = true; g.add(pump);
    const scr = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.5, 0.05),
      new THREE.MeshStandardMaterial({ color: 0x0e2438, emissive: 0x1f5f8b, emissiveIntensity: .8 }));
    scr.position.set(dx, 1.5, 0.38); g.add(scr);
  }
  const totem = new THREE.Mesh(new THREE.BoxGeometry(2.4, 3.4, 0.35),
    new THREE.MeshStandardMaterial({ color: 0x14324a, emissive: 0x0b2a44, emissiveIntensity: .5 }));
  totem.position.set(-7.4, 1.9, -5.2); g.add(totem);
  scene.add(g);
  fuelStations.push({ x, z, n: name, group: g });
}

// ---------------------------------------------------------------------------
//  Microbus stands: the heart of the game
// ---------------------------------------------------------------------------
const STAND_NAMES = ['موقف المنشية', 'موقف سيدي جابر', 'موقف محطة مصر', 'موقف العوايد', 'موقف المندرة', 'موقف بحري'];
const stands = [];
function standLabel(text) {
  const cv = document.createElement('canvas');
  cv.width = 512; cv.height = 128;
  const g = cv.getContext('2d');
  g.fillStyle = 'rgba(14,22,32,0.86)';
  g.beginPath();
  const r = 26;
  g.moveTo(r, 4); g.lineTo(512 - r, 4); g.quadraticCurveTo(508, 4, 508, 4 + r);
  g.lineTo(508, 124 - r); g.quadraticCurveTo(508, 124, 512 - r, 124);
  g.lineTo(r, 124); g.quadraticCurveTo(4, 124, 4, 124 - r);
  g.lineTo(4, 4 + r); g.quadraticCurveTo(4, 4, r, 4); g.fill();
  g.strokeStyle = '#f0c464'; g.lineWidth = 5; g.stroke();
  g.fillStyle = '#ffe6a8';
  g.font = 'bold 52px system-ui, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, 256, 66);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: false }));
  sp.scale.set(9, 2.25, 1);
  return sp;
}
// ---------------------------------------------------------------------------
//  The driver's home: a door in the neighbourhood you can walk into
// ---------------------------------------------------------------------------
let home = null;
// ---------------------------------------------------------------------------
//  Speed radars: pass one too fast and you get a fine
// ---------------------------------------------------------------------------
const radars = [];
function buildRadars() {
  const segs = window.__cands || [];
  if (!segs.length) { setTimeout(buildRadars, 700); return; }
  const ref = window.__spawnInfo || { x: 0, z: 0 };
  const sorted = segs.slice().sort((a, b) => Math.hypot(a.x - ref.x, a.z - ref.z) - Math.hypot(b.x - ref.x, b.z - ref.z));
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x3b4149, roughness: 0.6, metalness: 0.4 });
  const boxMat = new THREE.MeshStandardMaterial({ color: 0x20262d, roughness: 0.5, metalness: 0.3 });
  const lensMat = new THREE.MeshStandardMaterial({ color: 0x9fd8ff, emissive: 0x2f7fbf, emissiveIntensity: 0.7 });
  const picked = [];
  for (const sg of sorted) {
    if (picked.length >= 3) break;
    if (picked.some((q) => Math.hypot(q.x - sg.x, q.z - sg.z) < 90)) continue;
    picked.push(sg);
  }
  for (const sg of picked) {
    const g = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 3.4, 8), poleMat);
    pole.position.y = 1.7; pole.castShadow = true; g.add(pole);
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.44, 0.34), boxMat);
    box.position.set(0, 3.2, 0.16); g.add(box);
    const lens = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.22, 0.06), lensMat);
    lens.position.set(0, 3.2, 0.36); g.add(lens);
    const plate = standLabel('رادار ٧٠');
    plate.scale.set(2.6, 0.66, 1);
    plate.position.set(0, 2.35, 0.1);
    g.add(plate);
    // stand it on the pavement, out of the driving lane
    const ka = (sg.h || 0) + Math.PI / 2;
    g.position.set(sg.x + Math.cos(ka) * 4.6, 0.15, sg.z + Math.sin(ka) * 4.6);
    g.rotation.y = (sg.h || 0) + Math.PI;
    scene.add(g);
    radars.push({ x: sg.x, z: sg.z, h: sg.h || 0, px: g.position.x, pz: g.position.z, cool: 0 });
  }
  window.__radars = radars;
  window.__radarTick = radarTick;
  window.__lightTick = lightTick;
  window.__policeTick = () => policeTick(0.1);
  window.__police = () => police;
}
const lights = [];
// traffic reads these: the light heads, a clock-based rush hour, and the horn
window.__lights = lights;
window.__horn = () => { try { hornOn(); } catch (e) {} };
window.__hourFactor = () => {
  const h = (save && save.clock) || 12;
  if ((h >= 7.5 && h < 10.5) || (h >= 15.5 && h < 19.5)) return 0.55;  // ذروة: زحمة
  if (h >= 23 || h < 5) return 1.3;                                     // ليل: الشوارع فاضية
  return 1;
};
// ---------------------------------------------------------------------------
//  street lamps: poles + heads + warm bulbs + a light pool on the tarmac.
//  Instanced (4 draw calls for the whole street), no real lights, so it stays cheap.
// ---------------------------------------------------------------------------
let lamps = null;
function lampPoolTexture() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const c = cv.getContext('2d');
  const g = c.createRadialGradient(64, 64, 4, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,226,168,0.95)');
  g.addColorStop(0.45, 'rgba(255,205,130,0.38)');
  g.addColorStop(1, 'rgba(255,190,110,0)');
  c.fillStyle = g;
  c.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function buildStreetLamps() {
  if (!world || !world.graph || !world.graph.edges) { setTimeout(buildStreetLamps, 800); return; }
  const ox = car.pos.x, oz = car.pos.z;
  const spots = [];
  for (const e of world.graph.edges) {
    if (!e || e.w < 4 || !e.pts) continue;
    const pts = e.pts;
    let acc = 0, side = 1;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b2 = pts[i + 1];
      const dx = b2[0] - a[0], dz = b2[1] - a[1];
      const seg = Math.hypot(dx, dz);
      if (seg < 0.5) continue;
      acc += seg;
      if (acc < 26) continue;
      acc = 0;
      const mx = (a[0] + b2[0]) / 2, mz = (a[1] + b2[1]) / 2;
      const d = Math.hypot(mx - ox, mz - oz);
      if (d < 12 || d > 750) continue;
      const nx = dz / seg, nz = -dx / seg;
      const off = (e.w / 2) + 3.0;
      spots.push({
        x: mx + nx * off * side, z: mz + nz * off * side,
        h: Math.atan2(dx, dz),
        ax: -nx * side, az: -nz * side,
      });
      side = -side;
      if (spots.length >= 150) break;
    }
    if (spots.length >= 150) break;
  }
  const chosen = spots;
  if (!chosen.length) { setTimeout(buildStreetLamps, 900); return; }
  const n = chosen.length;
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x2b3138, roughness: 0.66, metalness: 0.45 });
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0x6b6255 });
  const poolMat = new THREE.MeshBasicMaterial({
    map: lampPoolTexture(), transparent: true, opacity: 0, depthWrite: false,
    blending: THREE.AdditiveBlending, color: 0xffd89a,
  });
  const poles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.09, 0.14, 5.6, 6), poleMat, n);
  const arms = new THREE.InstancedMesh(new THREE.BoxGeometry(0.08, 0.08, 1.15), poleMat, n);
  const heads = new THREE.InstancedMesh(new THREE.BoxGeometry(0.52, 0.16, 0.34), poleMat, n);
  const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.19, 8, 6), bulbMat, n);
  const pools = new THREE.InstancedMesh(new THREE.CircleGeometry(4.8, 16), poolMat, n);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(1, 1, 1);
  const flat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
  for (let i = 0; i < n; i++) {
    const c = chosen[i];
    const h = (typeof c.h === 'number' && c.h === c.h) ? c.h : 0;
    const ax = c.ax || 0, az = c.az || 1;
    m.compose(new THREE.Vector3(c.x, 2.8, c.z), q, sc);
    poles.setMatrixAt(i, m);
    const armQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(ax, az));
    m.compose(new THREE.Vector3(c.x + ax * 0.55, 5.45, c.z + az * 0.55), armQ, sc);
    arms.setMatrixAt(i, m);
    m.compose(new THREE.Vector3(c.x + ax * 1.1, 5.42, c.z + az * 1.1), armQ, sc);
    heads.setMatrixAt(i, m);
    m.compose(new THREE.Vector3(c.x + ax * 1.1, 5.24, c.z + az * 1.1), q, sc);
    bulbs.setMatrixAt(i, m);
    m.compose(new THREE.Vector3(c.x + ax * 1.1, 0.06, c.z + az * 1.1), flat, sc);
    pools.setMatrixAt(i, m);
  }
  for (const im of [poles, arms, heads, bulbs, pools]) { im.instanceMatrix.needsUpdate = true; im.frustumCulled = false; scene.add(im); }
  poles.castShadow = true;
  lamps = { poles, arms, heads, bulbs, pools, bulbMat, poolMat, count: n };
  window.__lamps = lamps;
  console.log('street lamps', n);
}
function buildTrafficLights() {
  const segs = window.__cands || [];
  if (!segs.length) { setTimeout(buildTrafficLights, 800); return; }
  const ref = window.__spawnInfo || { x: 0, z: 0 };
  const sorted = segs.slice().sort((a, b) => Math.hypot(a.x - ref.x, a.z - ref.z) - Math.hypot(b.x - ref.x, b.z - ref.z));
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x2c3238, roughness: 0.6, metalness: 0.4 });
  const picked = [];
  for (const sg of sorted) {
    if (picked.length >= 3) break;
    if (Math.hypot(sg.x - ref.x, sg.z - ref.z) < 55) continue; // never right on top of the spawn view
    if (picked.some((q) => Math.hypot(q.x - sg.x, q.z - sg.z) < 120)) continue;
    picked.push(sg);
  }
  picked.forEach((sg, i) => {
    const g = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 3.6, 8), poleMat);
    pole.position.y = 1.8; pole.castShadow = true; g.add(pole);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.35, 0.32), new THREE.MeshStandardMaterial({ color: 0x1a1f24, roughness: 0.7 }));
    head.position.set(0, 3.5, 0.12); g.add(head);
    const mk = (col) => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.145, 10, 8), new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.15 }));
      return m;
    };
    const red = mk(0xff3322); red.position.set(0, 3.95, 0.32); g.add(red);
    const amber = mk(0xffb020); amber.position.set(0, 3.52, 0.32); g.add(amber);
    const green = mk(0x2fe06a); green.position.set(0, 3.09, 0.32); g.add(green);
    // stand it on the kerb, a few metres off the road centre line
    const ang = (sg.h || 0) + Math.PI / 2;
    g.position.set(sg.x + Math.cos(ang) * 4.2, 0.15, sg.z + Math.sin(ang) * 4.2);
    g.rotation.y = sg.h || 0;
    scene.add(g);
    lights.push({ x: sg.x, z: sg.z, red: red, amber: amber, green: green, off: i * 8, cool: 0 });
  });
  window.__lights = lights;
}
function lightTick(dt) {
  if (!lights.length) return;
  const t = window.__simT || 0;
  for (const l of lights) {
    const cyc = (t + l.off) % 32;
    const isRed = cyc < 14, isAmber = cyc >= 14 && cyc < 17;
    l.red.material.emissiveIntensity = isRed ? 1.5 : 0.1;
    l.amber.material.emissiveIntensity = isAmber ? 1.5 : 0.1;
    l.green.material.emissiveIntensity = (!isRed && !isAmber) ? 1.5 : 0.1;
    l.cool = Math.max(0, l.cool - dt);
    if (!running || !car || l.cool > 0) continue;
    if (!isRed) continue;
    if (Math.abs(car.speed || 0) < 18) continue;
    if (Math.hypot(car.pos.x - l.x, car.pos.z - l.z) > 13) continue;
    l.cool = 16;
    save.money = Math.max(0, (save.money || 0) - 40);
    save.rep = Math.max(0, (save.rep || 50) - 0.8);
    save.fines = (save.fines || 0) + 1;
    save.wanted = Math.min(3, (save.wanted || 0) + 1);
    writeSave(); updateHud(true);
    toast('قطعت الإشارة الحمراء — غرامة ٤٠ جنيه');
  }
}
function radarTick(dt) {
  if (!radars.length || !car || !running) return;
  const sp = Math.abs(car.speed || 0);
  for (const r of radars) {
    r.cool = Math.max(0, r.cool - dt);
    if (r.cool > 0) continue;
    if (sp < 72) continue;
    if (Math.hypot(car.pos.x - r.x, car.pos.z - r.z) > 26) continue;
    r.cool = 18;
    const fine = sp > 105 ? 150 : 50;
    const fineAr = sp > 105 ? '١٥٠' : '٥٠';
    save.money = Math.max(0, (save.money || 0) - fine);
    save.rep = Math.max(0, (save.rep || 50) - 1.5);
    save.fines = (save.fines || 0) + 1;
    save.wanted = Math.min(3, (save.wanted || 0) + 1);
    writeSave(); updateHud(true);
    toast('رادار! مخالفة سرعة ' + fineAr + ' جنيه');
  }
}
// ---------------------------------------------------------------------------
//  Police: keep getting fined and a patrol comes after you
// ---------------------------------------------------------------------------
let police = null;
let sirenNodes = null;
function sirenTick(on) {
  const muted = !!(settings && settings.muted);
  if (on && !muted) {
    if (sirenNodes) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ctx = window.__actx || (window.__actx = new AC());
      if (ctx.state === 'suspended') ctx.resume();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.value = 620;
      lfo.type = 'sine';
      lfo.frequency.value = 1.6;
      lfoGain.gain.value = 150;
      lfo.connect(lfoGain);
      lfoGain.connect(osc.frequency);
      gain.gain.value = 0.0001;
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(); lfo.start();
      gain.gain.linearRampToValueAtTime(0.045, ctx.currentTime + 0.5);
      sirenNodes = { ctx: ctx, osc: osc, lfo: lfo, gain: gain };
    } catch (e) {}
  } else if (!on && sirenNodes) {
    try {
      const n = sirenNodes;
      n.gain.gain.cancelScheduledValues(n.ctx.currentTime);
      n.gain.gain.setValueAtTime(n.gain.gain.value, n.ctx.currentTime);
      n.gain.gain.linearRampToValueAtTime(0.0001, n.ctx.currentTime + 0.35);
      setTimeout(() => { try { n.osc.stop(); n.lfo.stop(); } catch (e) {} }, 420);
    } catch (e) {}
    sirenNodes = null;
  }
}
function buildPolice() {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xf2f4f6, roughness: 0.5, metalness: 0.2 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1d2530, roughness: 0.35, metalness: 0.4 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(4.4, 1.15, 1.95), bodyMat);
  body.position.y = 0.85; body.castShadow = true; g.add(body);
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.85, 1.82), bodyMat);
  cabin.position.set(-0.15, 1.75, 0); cabin.castShadow = true; g.add(cabin);
  const glass = new THREE.Mesh(new THREE.BoxGeometry(2.34, 0.6, 1.7), darkMat);
  glass.position.set(-0.15, 1.8, 0); g.add(glass);
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(4.42, 0.32, 1.97), new THREE.MeshStandardMaterial({ color: 0x1b4fa8, roughness: 0.6 }));
  stripe.position.y = 0.95; g.add(stripe);
  const barMat = new THREE.MeshStandardMaterial({ color: 0x2233aa, emissive: 0x3355ff, emissiveIntensity: 1.4 });
  const bar2Mat = new THREE.MeshStandardMaterial({ color: 0xaa2222, emissive: 0xff3322, emissiveIntensity: 1.4 });
  const barA = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.2, 0.34), barMat);
  barA.position.set(0.1, 2.28, 0.4); g.add(barA);
  const barB = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.2, 0.34), bar2Mat);
  barB.position.set(0.1, 2.28, -0.4); g.add(barB);
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x14171a, roughness: 0.9 });
  for (const [wx, wz] of [[-1.45, 1.0], [-1.45, -1.0], [1.45, 1.0], [1.45, -1.0]]) {
    const w = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.3, 10), wheelMat);
    w.rotation.x = Math.PI / 2; w.position.set(wx, 0.42, wz); g.add(w);
  }
  const blueLight = new THREE.PointLight(0x3355ff, 0, 30, 2);
  blueLight.position.set(0.1, 2.5, 0.4); g.add(blueLight);
  const redLight = new THREE.PointLight(0xff3322, 0, 30, 2);
  redLight.position.set(0.1, 2.5, -0.4); g.add(redLight);
  const plate = standLabel('شرطة');
  plate.scale.set(4.2, 1.05, 1);
  plate.position.set(0, 3.15, 0);
  g.add(plate);
  g.visible = false;
  scene.add(g);
  return { g: g, barA: barA, barB: barB, plate: plate, blueLight: blueLight, redLight: redLight, t: 0, hold: 0, arrest: 0 };
}
function policeTick(dt) {
  if (!running || !car) return;
  const wanted = save.wanted || 0;
  if (!police && wanted >= 2) { try { police = buildPolice(); } catch (e) { return; } }
  if (!police) return;
  const g = police.g;
  if (wanted < 1) {
    police.hold += dt;
    if (police.hold > 12) { g.visible = false; sirenTick(false); }
    return;
  }
  police.t += dt;
  const flash = Math.sin(police.t * 9) > 0;
  police.barA.material.emissiveIntensity = flash ? 1.6 : 0.15;
  police.barB.material.emissiveIntensity = flash ? 0.15 : 1.6;
  if (police.plate && police.plate.material) police.plate.material.color.setHex(flash ? 0xffffff : 0x7c8cc4);
  {
    const night = window.__night || 0;
    const boost = 1 + night * 2.6;
    police.blueLight.intensity = (flash ? 14 : 1.2) * boost;
    police.redLight.intensity = (flash ? 1.2 : 14) * boost;
  }
  sirenTick(true);
  const px = car.pos.x, pz = car.pos.z;
  if (!g.visible) {
    // arrive from behind the player
    const hx = Math.sin(car.heading || 0), hz = Math.cos(car.heading || 0);
    g.position.set(px - hx * 34, 0, pz - hz * 34);
    g.visible = true;
  }
  const dx = px - g.position.x, dz = pz - g.position.z;
  const d = Math.hypot(dx, dz) || 1;
  const target = 4.6;
  // the longer the chase runs, the harder the patrol pushes
  const chaseSpeed = Math.min(34, 13 + police.t * 1.5 + Math.abs(car.speed || 0) * 0.75);
  if (d > target) {
    const step = Math.min(d - target, chaseSpeed * dt);
    g.position.x += (dx / d) * step;
    g.position.z += (dz / d) * step;
  }
  g.rotation.y = Math.atan2(dx, dz) + Math.PI / 2;
  if (d < 7.5 && Math.abs(car.speed || 0) < 6) {
    police.arrest += dt;
    if (police.arrest > 2.2) {
      const fine = 100;
      save.money = Math.max(0, (save.money || 0) - fine);
      save.rep = Math.max(0, (save.rep || 50) - 2);
      save.fines = (save.fines || 0) + 1;
      save.wanted = 0;
      writeSave(); updateHud(true);
      toast('الشرطة قبضت عليك — غرامة ١٠٠ جنيه');
      g.visible = false;
      police.arrest = 0;
      sirenTick(false);
    }
  } else if (d > 9) police.arrest = 0;
  // outrun it for long enough and you lose the patrol
  if (d > 45) {
    police.escape = (police.escape || 0) + dt;
    if (police.escape > 12) {
      save.wanted = 0;
      writeSave(); updateHud(true);
      g.visible = false;
      police.escape = 0;
      sirenTick(false);
      toast('هربت من الشرطة');
      return;
    }
  } else police.escape = 0;
}
// ---------------------------------------------------------------------------
//  Night: warm lit windows on a share of the frontages
// ---------------------------------------------------------------------------
let litWin = null;
function buildLitWindows() {
  const recs = window.__facadeRecs || [];
  if (!recs.length) { setTimeout(buildLitWindows, 900); return; }
  const spots = [];
  for (const r of recs) {
    const hsh = Math.abs(r.c || 0);
    const floors = Math.max(2, Math.floor((r.h || 10) / 3.2));
    const f1 = 1 + (hsh % Math.max(1, floors - 1));
    const f2 = 1 + ((hsh >> 3) % Math.max(1, floors - 1));
    const sr = Math.sin(r.rot), cr = Math.cos(r.rot);
    for (let f = 1; f < floors; f++) {
      const forced = (f === f1 || f === f2);
      if (!forced && ((((hsh >> (f * 2)) + f * 7) % 5) < 2)) continue;
      const y = f * 3.2 + 1.55;
      const off = (((hsh >> (f + 2)) % 5) - 2) * (r.w * 0.15);
      spots.push({ x: r.x + sr * (r.d / 2 + 0.3) + cr * off, z: r.z + cr * (r.d / 2 + 0.3) - sr * off, y });
    }
  }
  if (!spots.length) { setTimeout(buildLitWindows, 900); return; }
  const tex = warmWindowTex();
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: 0, depthWrite: false, fog: true });
  for (const sp of spots) {
    const spr = new THREE.Sprite(mat);
    spr.position.set(sp.x, sp.y, sp.z);
    spr.scale.set(2.05, 2.55, 1);
    scene.add(spr);
  }
  litWin = { material: mat };
  window.__litWin = { n: spots.length };
}
function warmWindowTex() {
  if (window.__warmTex) return window.__warmTex;
  const cv = document.createElement('canvas');
  cv.width = 96; cv.height = 120;
  const c2 = cv.getContext('2d');
  const halo = c2.createRadialGradient(48, 60, 8, 48, 60, 60);
  halo.addColorStop(0, 'rgba(255,196,107,0.5)');
  halo.addColorStop(0.55, 'rgba(255,170,80,0.2)');
  halo.addColorStop(1, 'rgba(255,150,60,0)');
  c2.fillStyle = halo; c2.fillRect(0, 0, 96, 120);
  const grd = c2.createLinearGradient(0, 10, 0, 110);
  grd.addColorStop(0, '#fff8e2');
  grd.addColorStop(1, '#ffc46b');
  c2.fillStyle = grd; c2.fillRect(20, 14, 56, 92);
  c2.strokeStyle = '#7a5322'; c2.lineWidth = 6; c2.strokeRect(20, 14, 56, 92);
  c2.strokeStyle = 'rgba(122,83,34,0.85)'; c2.lineWidth = 3;
  c2.beginPath(); c2.moveTo(48, 14); c2.lineTo(48, 106); c2.moveTo(20, 60); c2.lineTo(76, 60); c2.stroke();
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  window.__warmTex = tex;
  return tex;
}


function buildHouse() {
  const spots = (world && world.spots) || [];
  if (!spots.length) { setTimeout(buildHouse, 500); return; }
  // the house lives on one fixed frontage so it is the same street on every load,
  // whatever order the district streams in
  const carPlaced = Math.abs(car.pos.x) + Math.abs(car.pos.z) > 1;
  const ref0 = window.__spawnInfo || (carPlaced ? { x: car.pos.x, z: car.pos.z } : { x: -347, z: 52 });
  const ref = ref0;
  const HOME = { x: ref0.x, z: ref0.z + 30 };
  let best = null, bd = 1e9;
  for (const c of spots) {
    const d = Math.hypot(c.x - HOME.x, c.z - HOME.z);
    if (d < bd) { bd = d; best = c; }
  }
  if (!best || bd > 30) best = { x: HOME.x, z: HOME.z };
  const rotY = Math.atan2(ref.x - best.x, ref.z - best.z);
  const px = best.x, pz = best.z;
  window.__houseDbg = { spots: spots.length, spawn: [Math.round(ref0.x), Math.round(ref0.z)], bd: Math.round(bd), picked: [Math.round(px), Math.round(pz)] };
  const g = new THREE.Group();
  const doorMat = new THREE.MeshStandardMaterial({ color: 0xf7fafd, roughness: 0.5, metalness: 0.03, emissive: 0xffffff, emissiveIntensity: 0.14 });
  window.__houseDoorMat = doorMat;
  // a small facade slab so the door reads as a doorway in a wall, not a floating board
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xeadfc6, roughness: 0.92, emissive: 0xf3e9d2, emissiveIntensity: 0.22 });
  window.__houseWallMat = wallMat;
  const wall = new THREE.Mesh(new THREE.BoxGeometry(4.6, 4.8, 0.4), wallMat);
  wall.position.set(0, 2.4, -0.3); wall.castShadow = true; wall.receiveShadow = true; g.add(wall);
  const cornice = new THREE.Mesh(new THREE.BoxGeometry(5.0, 0.3, 0.62), new THREE.MeshStandardMaterial({ color: 0xbfae8e, roughness: 0.9 }));
  cornice.position.set(0, 4.75, -0.26); cornice.castShadow = true; g.add(cornice);
  const dg = new THREE.Group();
  const step = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.18, 1.1), new THREE.MeshStandardMaterial({ color: 0xcfc6b4, roughness: 0.9 }));
  step.position.set(0, 0.09, 0.5); step.receiveShadow = true; dg.add(step);
  const door = new THREE.Mesh(new THREE.BoxGeometry(1.7, 2.5, 0.22), doorMat);
  door.position.set(0, 1.34, 0.02); dg.add(door);
  const frame = new THREE.Mesh(new THREE.BoxGeometry(2.1, 2.9, 0.14), new THREE.MeshStandardMaterial({ color: 0x4a3a2a, roughness: 0.9 }));
  frame.position.set(0, 1.45, -0.06); dg.add(frame);
  // --- dress the frontage so it reads as a lived-in Alexandrian house, not a slab
  const shutMat = new THREE.MeshStandardMaterial({ color: 0x6b5540, roughness: 0.85 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x22303c, roughness: 0.2, metalness: 0.55 });
  for (const wx of [-1.72, 1.72]) {
    const gl = new THREE.Mesh(new THREE.BoxGeometry(0.74, 1.05, 0.08), glassMat);
    gl.position.set(wx, 1.75, -0.02); g.add(gl);
    const fr = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.2, 0.1), shutMat);
    fr.position.set(wx, 1.75, -0.07); g.add(fr);
    for (let i = 0; i < 3; i++) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.1, 0.04), new THREE.MeshStandardMaterial({ color: 0x2b2b2b, roughness: 0.6, metalness: 0.6 }));
      bar.position.set(wx - 0.22 + i * 0.22, 1.75, 0.06); g.add(bar);
    }
    const sill = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.1, 0.26), new THREE.MeshStandardMaterial({ color: 0xc8bda6, roughness: 0.9 }));
    sill.position.set(wx, 1.13, 0.08); g.add(sill);
  }
  const warmMat = new THREE.SpriteMaterial({ map: warmWindowTex(), transparent: true, opacity: 0, depthWrite: false, fog: true });
  window.__houseWarmMat = warmMat;
  for (const wx of [-1.72, 1.72]) {
    const ws = new THREE.Sprite(warmMat);
    ws.position.set(wx, 1.78, 0.06);
    ws.scale.set(1.15, 1.45, 1);
    g.add(ws);
  }
  const acMat = new THREE.MeshStandardMaterial({ color: 0xe7e9ec, roughness: 0.5, metalness: 0.2 });
  for (const [ax, ay] of [[1.75, 3.15], [-1.75, 3.15]]) {
    const ac = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.5, 0.42), acMat);
    ac.position.set(ax, ay, 0.2); ac.castShadow = true; g.add(ac);
    const grille = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.34, 0.03), new THREE.MeshStandardMaterial({ color: 0x9aa3ac, roughness: 0.6 }));
    grille.position.set(ax, ay, 0.42); g.add(grille);
  }
  const wallLamp = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), new THREE.MeshStandardMaterial({ color: 0xfff0c4, emissive: 0xffd98a, emissiveIntensity: 0.9 }));
  wallLamp.position.set(0, 3.0, 0.34); g.add(wallLamp);
  const wireMat = new THREE.MeshStandardMaterial({ color: 0x1d1d1d, roughness: 0.8 });
  for (const wy of [4.35, 4.5]) {
    const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 4.5, 5), wireMat);
    wire.rotation.z = Math.PI / 2; wire.position.set(0, wy, 0.2); g.add(wire);
  }
  const lbl = standLabel('بيتك');
  lbl.scale.set(4.5, 1.12, 1);
  lbl.position.set(0, 3.8, 0.16);
  dg.add(lbl);
  g.add(dg);
  // two neighbours so the house sits inside a street row instead of standing alone
  const nbWall = new THREE.MeshStandardMaterial({ color: 0xe4d6b8, roughness: 0.94 });
  const nbWall2 = new THREE.MeshStandardMaterial({ color: 0xd8c3a4, roughness: 0.94 });
  const shutterMat = new THREE.MeshStandardMaterial({ color: 0x8b96a1, roughness: 0.7, metalness: 0.35 });
  const winMat2 = new THREE.MeshStandardMaterial({ color: 0x243542, roughness: 0.22, metalness: 0.5 });
  const balMat = new THREE.MeshStandardMaterial({ color: 0x2c3238, roughness: 0.6, metalness: 0.45 });
  [[-1, nbWall, 10.6, 0x9aa5b0], [1, nbWall2, 12.2, 0x8c98a4]].forEach((cfg) => {
    const sgn = cfg[0], mat = cfg[1], hgt = cfg[2], signCol = cfg[3];
    const bw = 5.4, bd = 6.0;
    const b = new THREE.Mesh(new THREE.BoxGeometry(bw, hgt, bd), mat);
    b.position.set(sgn * 5.1, hgt / 2, -3.1);
    b.castShadow = true; b.receiveShadow = true; g.add(b);
    const cor = new THREE.Mesh(new THREE.BoxGeometry(bw + 0.3, 0.3, bd + 0.3), new THREE.MeshStandardMaterial({ color: 0xc2b191, roughness: 0.9 }));
    cor.position.set(sgn * 5.1, hgt - 0.15, -3.1); g.add(cor);
    for (const off of [-1.25, 1.25]) {
      const sh = new THREE.Mesh(new THREE.BoxGeometry(1.9, 2.3, 0.12), shutterMat);
      sh.position.set(sgn * 5.1 + off, 1.25, -0.06); g.add(sh);
    }
    const sign = new THREE.Mesh(new THREE.BoxGeometry(bw - 0.4, 0.62, 0.14), new THREE.MeshStandardMaterial({ color: signCol, roughness: 0.7 }));
    sign.position.set(sgn * 5.1, 2.85, -0.02); g.add(sign);
    // shop names, ACs, a wall lamp and a wire: same dressing level as the house
    const names = sgn < 0 ? ['بقالة', 'فرن'] : ['ورشة', 'صيدلية'];
    [-1.25, 1.25].forEach((off, i) => {
      const lb = standLabel(names[i]);
      lb.scale.set(2.4, 0.6, 1);
      lb.position.set(sgn * 5.1 + off, 3.02, 0.14);
      g.add(lb);
    });
    for (const ax of [-1.95, 1.95]) {
      const ac = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.5, 0.42), new THREE.MeshStandardMaterial({ color: 0xe7e9ec, roughness: 0.5, metalness: 0.2 }));
      ac.position.set(sgn * 5.1 + ax, 4.05, 0.24); ac.castShadow = true; g.add(ac);
    }
    const wlamp = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), new THREE.MeshStandardMaterial({ color: 0xfff0c4, emissive: 0xffd98a, emissiveIntensity: 0.9 }));
    wlamp.position.set(sgn * 5.1, 3.42, 0.3); g.add(wlamp);
    const nwire = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 5.2, 5), new THREE.MeshStandardMaterial({ color: 0x1d1d1d, roughness: 0.8 }));
    nwire.rotation.z = Math.PI / 2; nwire.position.set(sgn * 5.1, hgt - 0.55, 0.2); g.add(nwire);
    for (let fl = 0; fl < 2; fl++) {
      const y = 4.6 + fl * 3.0;
      for (const off of [-1.35, 1.35]) {
        const w = new THREE.Mesh(new THREE.BoxGeometry(1.0, 1.35, 0.1), winMat2);
        w.position.set(sgn * 5.1 + off, y, -0.04); g.add(w);
        if (off > 0) {
          const ws = new THREE.Sprite(warmMat);
          ws.position.set(sgn * 5.1 + off, y + 0.02, 0.08);
          ws.scale.set(1.2, 1.5, 1);
          g.add(ws);
        }
        const bal = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.12, 0.6), balMat);
        bal.position.set(sgn * 5.1 + off, y - 0.75, 0.24); g.add(bal);
        for (let k = 0; k < 5; k++) {
          const bar = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.62, 0.04), balMat);
          bar.position.set(sgn * 5.1 + off - 0.7 + k * 0.35, y - 0.44, 0.48); g.add(bar);
        }
      }
    }
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 1.1, 10), new THREE.MeshStandardMaterial({ color: 0xd8d8d8, roughness: 0.8 }));
    tank.position.set(sgn * 5.1 + 1.2, hgt + 0.55, -2.2); tank.castShadow = true; g.add(tank);
  });
  g.position.set(px, 0.16, pz);
  g.rotation.y = rotY;
  scene.add(g);
  scene.updateMatrixWorld(true);
  const dw = new THREE.Vector3(); dg.getWorldPosition(dw);
  home = { x: best.x, z: best.z, doorX: dw.x, doorZ: dw.z, group: g, label: lbl, face: [Math.sin(g.rotation.y), Math.cos(g.rotation.y)] };
  window.__home = home;
}
function payDay() {
  const t = save.today || { fares: 0, riders: 0, stops: 0 };
  const collected = Math.round(save.collected || t.fares || 0);
  const rent = homeRent();
  const wage = save.hasBus ? collected : Math.round((save.wage || 180) + Math.min(120, collected * 0.12));
  const loan = save.loan && save.loan.left > 0 ? save.loan.monthly : 0;
  const net = wage - rent - loan;
  if (loan) { save.loan.left -= 1; if (save.loan.left <= 0) { save.loan = null; toast('خلصت أقساط العربية ✓'); } }
  save.money = Math.max(0, (save.money || 0) + net);
  save.lastDay = { collected, wage, rent, net, toBus: Math.max(0, (save.busTarget || 45000) - (save.money || 0)) };
  save.collected = 0;
  writeSave();
  return save.lastDay;
}
function showDaySummary() {
  const t = save.today || { fares: 0, riders: 0, stops: 0 };
  try { payDay(); } catch (e) {}
  const m1 = t.riders >= 5, m2 = t.fares >= 60, m3 = (t.stops || 0) >= 3;
  const set = (id, v) => { const e = $(id); if (e) e.textContent = v; };
  const ld = save.lastDay || {};
  set('dsMoney', (ld.net >= 0 ? '+' : '') + Math.round(ld.net || 0) + ' جنيه');
  try {
    const note = document.getElementById('dsBossNote');
    if (note) note.textContent = save.hasBus
      ? 'عربيتك — كل التحصيل ليك'
      : `اشتغلت مع ${save.boss || 'عم محمود'}: حصّلت ${Math.round(ld.collected || 0)} جنيه، أجرة ${Math.round(ld.wage || 0)}، إيجار ${Math.round(ld.rent || 0)} — فاضل ${Math.round(ld.toBus || 0)} جنيه على الميكروباص`;
    if (note && save.loan) note.textContent += ` · قسط ${save.loan.monthly} جنيه (فاضل ${save.loan.left} شهر)`;
  } catch (e) {}
  set('dsTrips', t.riders);
  set('dsRep', Math.round(save.rep || 50) + '/100');
  set('dsM1', `وصّل 5 ركاب (${Math.min(5, t.riders)}/5)`);
  set('dsM2', `اكسب 60 جنيه (${Math.min(60, Math.round(t.fares))}/60)`);
  set('dsM3', `قف في 3 مواقف (${Math.min(3, t.stops || 0)}/3)`);
  set('dsM1Tick', m1 ? '✓' : '○');
  set('dsM2Tick', m2 ? '✓' : '○');
  set('dsM3Tick', m3 ? '✓' : '○');
  for (const [id, done] of [['dsM1', m1], ['dsM2', m2], ['dsM3', m3]]) {
    const e = $(id);
    if (e) e.parentElement.classList.toggle('done', done);
  }
  // a clean day pays a small bonus
  const doneCount = (m1 ? 1 : 0) + (m2 ? 1 : 0) + (m3 ? 1 : 0);
  if (doneCount === 3) { save.money += 100; save.rep = Math.min(100, (save.rep || 50) + 3); toast('كل المهام خلصت — ١٠٠ جنيه زيادة'); }
  else if (doneCount) { save.rep = Math.min(100, (save.rep || 50) + doneCount); }
  writeSave(); updateHud(true);
  const card = $('daySum');
  if (card) card.classList.remove('hidden');
}
function newDay() {
  save.today = { fares: 0, riders: 0, stops: 0 };
  save.clock = 7;
  save.day = (save.day || 1) + 1;
  window.__calledToday = false;
  save.callAt = 0;
  writeSave();
  const card = $('daySum');
  if (card) card.classList.add('hidden');
  updateHud(true);
  toast('يوم جديد — ربنا يوفقك');
}

// ---------------------------------------------------------------------------
//  the home: a rented room that grows with your money — comfort decides how
//  much energy a night gives back, and the rent comes out of every day
const HOME_UPGRADES = [
  { id: 'ac', name: 'تكييف', price: 600, note: 'تنام أسرع وترتاح أكتر' },
  { id: 'tv', name: 'تلفزيون', price: 400, note: 'وقت البيت مبيبقاش ممل' },
  { id: 'kitchen', name: 'مطبخ', price: 500, note: 'أكل البيت أرخص' },
  { id: 'decor', name: 'ديكور وستاير', price: 350, note: 'البيت يبقى شكله حلو' },
];
function homeState() {
  save.home = save.home || { level: 0, ac: false, tv: false, kitchen: false, decor: false, owned: false };
  return save.home;
}
function homeRent() {
  const h = homeState();
  if (h.owned) return 0;
  return h.level === 0 ? 45 : 110;
}
function homeComfort() {
  const h = homeState();
  let c = 70 + h.level * 15;
  if (h.ac) c += 10;
  if (h.decor) c += 5;
  return Math.min(100, c);
}
function renderHome() {
  const box = document.getElementById('roomUp');
  if (!box) return;
  const h = homeState();
  const rows = [];
  for (const u of HOME_UPGRADES) {
    const has = !!h[u.id];
    rows.push(`<div class="roomRow${has ? ' done' : ''}"><span>${u.name}<i>${u.note}</i></span>
      <button data-up="${u.id}" ${has ? 'disabled' : ''}>${has ? 'موجود ✓' : Math.round(u.price).toLocaleString('ar-EG') + ' جنيه'}</button></div>`);
  }
  if (h.level === 0) rows.push(`<div class="roomRow"><span>شقة أكبر<i>إيجار ١١٠ في اليوم</i></span><button data-up="level">٥٬٠٠٠ جنيه</button></div>`);
  else if (!h.owned) rows.push(`<div class="roomRow"><span>تملّك الشقة<i>مفيش إيجار تاني</i></span><button data-up="own">٤٠٬٠٠٠ جنيه</button></div>`);
  box.innerHTML = rows.join('');
  box.querySelectorAll('button[data-up]').forEach((b) => b.addEventListener('click', () => {
    const id = b.dataset.up;
    let price = 0;
    if (id === 'level') price = 5000;
    else if (id === 'own') price = 40000;
    else price = (HOME_UPGRADES.find((u) => u.id === id) || {}).price || 0;
    if ((save.money || 0) < price) { toast('مش كفاية — لازم تشتغل أكتر'); return; }
    save.money -= price;
    if (id === 'level') homeState().level = 1;
    else if (id === 'own') homeState().owned = true;
    else homeState()[id] = true;
    writeSave(); updateHud(true); renderHome();
    toast('اتظبط في البيت ✓');
  }));
  const note = document.getElementById('roomNote');
  if (note) note.textContent = `راحتك ${homeComfort()}٪ · إيجار ${homeRent()} جنيه في اليوم${h.owned ? ' · الشقة بتاعتك' : ''}`;
  const card = document.querySelector('#homeRoom .roomCard');
  if (card) card.classList.toggle('comfy', homeComfort() >= 90);
}
try { $('btnHomeDoor').addEventListener('click', () => { openHome(); renderHome(); }); } catch (e) {}

function openHome() {
  try { renderHome(); } catch (e) {}
  $('homeRoom').classList.remove('hidden');
  if (document.exitPointerLock) { try { document.exitPointerLock(); } catch (e) {} }
}
function closeHome() { $('homeRoom').classList.add('hidden'); }
function updateHome(dt, car) {
  if (!home || !car) return;
  const d = Math.hypot(car.pos.x - home.x, car.pos.z - home.z);
  const near = d < 8 && Math.abs(car.speed) < 4;
  const btn = $('btnHomeDoor');
  if (btn) btn.classList.toggle('hidden', !near);
  if (home.label) home.label.visible = d < 120;
}
function buildStands() {
  const spots = (world && world.spots) || [];
  if (!spots.length) return;
  const ox = car.pos.x, oz = car.pos.z;
  // spread the stands over six directions and distances so the city has real stops
  const picked = [];
  for (let a = 0; a < 6; a++) {
    const ang = (a / 6) * Math.PI * 2 + 0.4;
    const want = 110 + a * 70;
    let best = null, bd = 1e9;
    for (const c of spots) {
      const d = Math.hypot(c.x - ox, c.z - oz);
      if (d < 70 || d > 620) continue;
      const ca = Math.atan2(c.x - ox, c.z - oz);
      let da = Math.abs(((ca - ang + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
      const score = da * 260 + Math.abs(d - want) * 0.5;
      if (score < bd) { bd = score; best = c; }
    }
    if (best && !picked.some((q) => Math.hypot(q.x - best.x, q.z - best.z) < 60)) picked.push(best);
  }
  const mat = new THREE.MeshStandardMaterial({ color: 0xf0c464, emissive: 0x6b4a10, emissiveIntensity: 0.7, roughness: 0.6 });
  for (let i = 0; i < picked.length && i < STAND_NAMES.length; i++) {
    const c = picked[i];
    const g = new THREE.Group();
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 3.4, 8), mat);
    post.position.y = 1.7; g.add(post);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(2.4, 0.07, 6, 24), mat);
    ring.rotation.x = Math.PI / 2; ring.position.y = 0.22; g.add(ring);
    const lbl = standLabel(STAND_NAMES[i]);
    lbl.position.set(0, 4.6, 0);
    g.add(lbl);
    g.position.set(c.x, 0.16, c.z);
    scene.add(g);
    stands.push({ x: c.x, z: c.z, name: STAND_NAMES[i], group: g, label: lbl, last: -99, calls: 0 });
  }
  // every stand starts the day with riders waiting on the pavement
  for (const st of stands) {
    try { placeWaitersAt(st, 1 + Math.floor(Math.random() * 2)); } catch (e) {}
  }
  window.__stands = stands;
}


// ---------------------------------------------------------------------------
//  GPS on the asphalt: arrows in front of the van pointing at where you are
//  going (the stand you are heading to, or the rider's destination), plus a
//  beacon standing over the place itself
let navArrowA = null, navArrowB = null, navBeacon = null, navRing = null;
function ensureNav3D() {
  if (navArrowA || !scene) return;
  const geo = new THREE.ConeGeometry(1.15, 3.2, 3);
  const mk = (op) => {
    const g = new THREE.Group();
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
      color: 0xffd166, transparent: true, opacity: op, depthWrite: false, side: THREE.DoubleSide,
    }));
    m.rotation.x = Math.PI / 2;      // lay the cone flat on the road, tip towards +Z
    m.position.y = 0.14;
    g.add(m);
    g.renderOrder = 6;
    scene.add(g);
    return g;
  };
  navArrowA = mk(0.95);
  navArrowB = mk(0.5);
  navBeacon = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 18, 10, 1, true),
    new THREE.MeshBasicMaterial({ color: 0x63e6be, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide }));
  navBeacon.position.y = 9;
  scene.add(navBeacon);
  navRing = new THREE.Mesh(new THREE.TorusGeometry(3.6, 0.13, 6, 30),
    new THREE.MeshBasicMaterial({ color: 0x63e6be, transparent: true, opacity: 0.8, depthWrite: false }));
  navRing.rotation.x = Math.PI / 2;
  scene.add(navRing);
}
function navTarget() {
  if (typeof navDest !== 'undefined' && navDest) return navDest;
  // no trip picked: the nearest stand that still has riders waiting
  if (!stands || !stands.length) return null;
  let best = null, bd = 1e9;
  for (const st of stands) {
    const d = Math.hypot(st.x - car.pos.x, st.z - car.pos.z);
    if (d < bd) { bd = d; best = st; }
  }
  return bd < 1400 ? best : null;
}
function updateNav3D() {
  if (!car) return;
  ensureNav3D();
  if (!navArrowA) return;
  const t = navTarget();
  const show = !!t;
  navArrowA.visible = show; navArrowB.visible = show;
  navBeacon.visible = show; navRing.visible = show;
  if (!show) return;
  const bearing = Math.atan2(t.x - car.pos.x, t.z - car.pos.z);
  const fx = Math.sin(car.heading), fz = Math.cos(car.heading);
  navArrowA.position.set(car.pos.x + fx * 9, 0, car.pos.z + fz * 9);
  navArrowB.position.set(car.pos.x + fx * 17.5, 0, car.pos.z + fz * 17.5);
  navArrowA.rotation.y = bearing;
  navArrowB.rotation.y = bearing;
  const pulse = 0.5 + 0.5 * Math.sin(performance.now() / 280);
  navArrowA.children[0].material.opacity = 0.55 + 0.4 * pulse;
  navBeacon.position.set(t.x, 9, t.z);
  navRing.position.set(t.x, 0.16, t.z);
  const s2 = 1 + 0.06 * pulse;
  navRing.scale.set(s2, s2, 1);
}

// a floating marker over a waiting rider: visible from the far end of the street
let paxMarkerTex = null;
function paxMarker() {
  if (!paxMarkerTex) {
    const cv = document.createElement('canvas'); cv.width = 128; cv.height = 128;
    const c = cv.getContext('2d');
    c.fillStyle = '#f0c464';
    c.beginPath(); c.arc(64, 52, 34, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.moveTo(50, 80); c.lineTo(78, 80); c.lineTo(64, 104); c.closePath(); c.fill();
    c.fillStyle = '#20180c';
    c.font = 'bold 44px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('؟', 64, 52);
    paxMarkerTex = new THREE.CanvasTexture(cv);
    paxMarkerTex.colorSpace = THREE.SRGBColorSpace;
  }
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: paxMarkerTex, transparent: true, depthWrite: false }));
  sp.scale.set(1.5, 1.5, 1);
  sp.position.y = 2.5;
  return sp;
}
function placeWaitersAt(st, n) {
  if (!pax) return;
  for (let k = 0; k < n; k++) {
    const p = pax.spawn(car);
    if (!p) continue;
    const a = (k / Math.max(1, n)) * Math.PI * 2 + Math.random();
    const px = st.x + Math.cos(a) * (2.0 + Math.random() * 1.6);
    const pz = st.z + Math.sin(a) * (2.0 + Math.random() * 1.6);
    p.pos.set(px, 0.16, pz);
    p.mesh.position.copy(p.pos);
    p.mesh.visible = true;
    p.state = 'wait';
    p.strolling = false;
    p.stand = st;
    try { p.ch.setPose('idle'); } catch (e) {}
    if (!p.marker) { p.marker = paxMarker(); p.mesh.add(p.marker); }
  }
}

// the nearest stand with riders waiting: an arrow and the distance on the HUD
function updatePaxArrow() {
  // the "nearest rider" text is gone for good: riders show as a marker on the map
  const el = document.getElementById('paxArrow');
  if (el) el.classList.add('hidden');
  if (!car || !pax) return;
  if (el) return;
  let best = null, bd = 1e9;
  for (const p of pax.list) {
    if (p.state !== 'wait') continue;
    const d = Math.hypot(p.pos.x - car.pos.x, p.pos.z - car.pos.z);
    if (d < bd) { bd = d; best = p; }
  }
  if (!best || bd > 900) { el.classList.add('hidden'); return; }
  el.classList.remove('hidden');
  const dx = best.pos.x - car.pos.x, dz = best.pos.z - car.pos.z;
  // screen angle: the camera looks along the car's heading
  const rel = Math.atan2(dx, dz) - car.heading;
  const deg = -rel * 180 / Math.PI;
  const arrow = el.querySelector('i');
  if (arrow) arrow.style.transform = `rotate(${deg}deg)`;
  const t = el.querySelector('b');
  if (t) t.textContent = bd > 999 ? (bd / 1000).toFixed(1) + ' كم' : Math.round(bd) + ' م';
}
function hailStand(st) {
  st.calls += 1;
  if (!pax) return;
  const room = Math.max(0, (pax.capacity || 8) - pax.pax);
  // your name on the street decides how many people wait for you
  const repBonus = Math.floor((save.rep || 50) / 30);        // 50 -> 1, 90 -> 3
  const n = Math.min(room, 2 + repBonus + Math.floor(Math.random() * 2));
  save.today = save.today || { fares: 0, riders: 0, stops: 0 };
  save.today.stops = (save.today.stops || 0) + 1;
  try { dailyAdd('stops', 1); } catch (e) {}
  for (let k = 0; k < n; k++) {
    const p = pax.spawn(car);
    if (!p) continue;
    const a = Math.random() * Math.PI * 2;
    p.pos.set(st.x + Math.cos(a) * (2.2 + Math.random() * 2), 0.16, st.z + Math.sin(a) * (2.2 + Math.random() * 2));
    p.mesh.position.copy(p.pos);
    p.mesh.visible = true;
    p.state = 'board';
    try { p.ch.setPose('board'); } catch (e) {}
  }
  toast(`نداء ${st.name} — ${n} راكب`);
  if (packSnd) { try { packSnd.play('horn', { volume: 0.45, rate: 1.15 }); } catch (e) {} }
}
function updateStands(dt, car) {
  if (!stands.length || !car) return;
  const now = tAcc;
  for (const st of stands) {
    const d = Math.hypot(car.pos.x - st.x, car.pos.z - st.z);
    st.label.visible = d < 220;
    if (d < 24 && Math.abs(car.speed) < 2.4 && now - st.last > 8 && (!pax || pax.pax < (pax.capacity || 8))) {
      st.last = now;
      hailStand(st);
    }
  }
}
function buildFuelStations() {
  if (!world) return;
  const inClip = (x, z) => x > CLIP.x0 + 40 && x < CLIP.x1 - 40 && z > CLIP.z0 + 40 && z < CLIP.z1 - 40;
  const roofMat = new THREE.MeshStandardMaterial({ color: 0xf2f5f8, roughness: .55, metalness: .1 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xe23b3b, roughness: .6 });
  const pumpMat = new THREE.MeshStandardMaterial({ color: 0xdfe6ee, roughness: .4, metalness: .35 });
  const poleMat = new THREE.MeshStandardMaterial({ color: 0xb9c4cf, roughness: .45, metalness: .5 });
  for (const p of world.pois) {
    if (p.k !== 'fuel') continue;
    if (!inClip(p.x, p.z)) continue;
    const g = new THREE.Group();
    g.position.set(p.x, 0, p.z);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(16, 0.55, 11), roofMat);
    roof.position.y = 5.2; roof.castShadow = true; g.add(roof);
    const band = new THREE.Mesh(new THREE.BoxGeometry(16.2, 0.9, 11.2), trimMat);
    band.position.y = 4.6; g.add(band);
    for (const [dx, dz] of [[-6.5, -4], [6.5, -4], [-6.5, 4], [6.5, 4]]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 4.2, 8), poleMat);
      pole.position.set(dx, 2.1, dz); pole.castShadow = true; g.add(pole);
    }
    for (const dx of [-2.6, 2.6]) {
      const pump = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.0, 0.7), pumpMat);
      pump.position.set(dx, 1.0, 0); pump.castShadow = true; g.add(pump);
      const scr = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.5, 0.05),
        new THREE.MeshStandardMaterial({ color: 0x0e2438, emissive: 0x1f5f8b, emissiveIntensity: .8 }));
      scr.position.set(dx, 1.5, 0.38); g.add(scr);
    }
    // price totem
    const totem = new THREE.Mesh(new THREE.BoxGeometry(2.4, 3.4, 0.35),
      new THREE.MeshStandardMaterial({ color: 0x14324a, emissive: 0x0b2a44, emissiveIntensity: .5 }));
    totem.position.set(-7.4, 1.9, -5.2); g.add(totem);
    scene.add(g);
    fuelStations.push({ x: p.x, z: p.z, n: p.n, group: g });
  }
  const inDistrict = fuelStations.filter((f) => Math.hypot(f.x - DISTRICT_C.x, f.z - DISTRICT_C.z) < 330);
  if (inDistrict.length < 2) {
    const cands = [];
    for (const e of world.graph.edges) {
      if (e.w < 9 || e.len < 40) continue;
      for (let i = 1; i < e.pts.length - 1; i++) {
        const a = e.pts[i];
        const d = Math.hypot(a[0] - DISTRICT_C.x, a[1] - DISTRICT_C.z);
        if (d < 260) cands.push({ x: a[0], z: a[1], w: e.w, d });
      }
    }
    cands.sort((p, q) => p.d - q.d);
    const picked = [];
    for (const c of cands) {
      if (picked.length >= 3) break;
      if (picked.some((q) => Math.hypot(q.x - c.x, q.z - c.z) < 150)) continue;
      picked.push(c);
    }
    picked.forEach((c, i) => {
      const off = c.w / 2 + 10;
      addStation(c.x + off * (i % 2 ? 1 : -1), c.z, `بنزينة ${i + 1}`);
    });
  }
  console.log('fuel stations', fuelStations.length);
}

function updatePoiSigns() {
  if (!world || !car) return;
  const near = [];
  for (const p of world.pois) {
    const d = Math.hypot(p.x - car.pos.x, p.z - car.pos.z);
    if (d < 95) near.push({ p, d });
  }
  near.sort((a, b) => a.d - b.d);
  for (let i = 0; i < poiSigns.length; i++) {
    const slot = poiSigns[i];
    const n = near[i];
    if (!n) { slot.mesh.visible = false; continue; }
    if (slot.poi !== n.p) {
      slot.poi = n.p;
      slot.mesh.material.map = poiTexture(n.p.n, n.p.k);
      slot.mesh.material.needsUpdate = true;
    }
    slot.mesh.visible = true;
    slot.mesh.position.set(n.p.x, 4.6, n.p.z);
    const dx = car.pos.x - n.p.x, dz = car.pos.z - n.p.z;
    slot.mesh.rotation.y = Math.atan2(dx, dz);
  }
}

// ---------------------------------------------------------------------------
//  minimap
// ---------------------------------------------------------------------------
let miniBase = null;
const MINI_W = 1024;
const miniBounds = { x0: CLIP.x0, x1: CLIP.x1, z0: CLIP.z0, z1: CLIP.z1 };

function buildMinimapBase() {
  const cv = document.createElement('canvas');
  cv.width = MINI_W; cv.height = MINI_W;
  const c = cv.getContext('2d');
  c.fillStyle = '#0d2231';
  c.fillRect(0, 0, MINI_W, MINI_W);
  // sea
  c.fillStyle = '#14435c';
  c.fillRect(0, 0, MINI_W, MINI_W * 0.02);
  const sx = MINI_W / (miniBounds.x1 - miniBounds.x0);
  const sz = MINI_W / (miniBounds.z1 - miniBounds.z0);
  const X = (x) => (x - miniBounds.x0) * sx;
  const Z = (z) => (z - miniBounds.z0) * sz;
  for (const r of mapData.roads) {
    const w = r.c === 'trunk' || r.c === 'primary' ? 3.2 : r.c === 'secondary' ? 2.4 : 1.4;
    c.strokeStyle = r.c === 'trunk' ? '#ffd166' : r.c === 'primary' ? '#e8c98a' : '#5f7d92';
    c.lineWidth = w;
    c.beginPath();
    for (let i = 0; i < r.p.length; i++) {
      const p = r.p[i];
      if (i === 0) c.moveTo(X(p[0]), Z(p[1]));
      else c.lineTo(X(p[0]), Z(p[1]));
    }
    c.stroke();
  }
  miniBase = cv;
}

const mini = $('minimap');
const mctx = mini.getContext('2d');

// ---------------------------------------------------------------------------
//  big map: tap the minimap, pan, zoom, read the district names
// ---------------------------------------------------------------------------
const bigMap = $('bigMap');
const bmCv = $('bigMapCanvas');
const bmCtx = bmCv.getContext('2d');
let bmOpen = false, bmZoom = 2.2, bmPan = { x: 0, z: 0 }, bmPtrs = new Map(), bmDrag = null, bmPinch = 0;
let bmTap = null;        // candidate tap (CSS px) - becomes a pin if the finger did not drag
let bmPin = null;        // pin dropped on the map, waiting for "روح هنا"
let navDest = null;      // confirmed destination the player is driving to

// ---- named places on the big map: what a driver actually navigates to
const POI_KINDS = {
  fuel: ['#ffd166', 'بنزينة'], cafe: ['#c08457', 'قهوة'], restaurant: ['#f97316', 'مطعم'],
  hospital: ['#ef4444', 'مستشفى'], school: ['#60a5fa', 'مدرسة'], pharmacy: ['#34d399', 'صيدلية'],
  bus_station: ['#a78bfa', 'موقف'], parking: ['#94a3b8', 'مواقف'], police: ['#3b82f6', 'شرطة'],
  mosque: ['#10b981', 'جامع'], bank: ['#facc15', 'بنك'], supermarket: ['#fb7185', 'سوبرماركت'],
  marketplace: ['#e879f9', 'سوق'], park: ['#4ade80', 'حديقة'],
};
const bmHits = [];

function bmResize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const bw = bigMap.clientWidth || window.innerWidth;
  const bh = bigMap.clientHeight || window.innerHeight;
  bmCv.width = Math.round(bw * dpr);
  bmCv.height = Math.round(bh * dpr);
}
function bmScale() {
  return 760 / bmZoom / Math.max(1, bigMap.clientWidth);
}
// px per metre in CSS pixels
function bmK() {
  return 760 / bmZoom / Math.max(1, bigMap.clientWidth);
}
function bmBounds() {
  return {
    mw: Math.max(1, miniBounds.x1 - miniBounds.x0),
    mh: Math.max(1, miniBounds.z1 - miniBounds.z0),
  };
}
// zoom that makes the map image cover the whole screen: no empty side panels
function bmCoverZoom() {
  const W = Math.max(1, bigMap.clientWidth), H = Math.max(1, bigMap.clientHeight);
  const { mw, mh } = bmBounds();
  const k = Math.max(W / mw, H / mh);
  return Math.max(0.6, Math.min(9, 760 / (W * k)));
}
// keep the visible area inside the map image
function bmClampPan() {
  const W = Math.max(1, bigMap.clientWidth), H = Math.max(1, bigMap.clientHeight);
  const k = bmK(), { mw, mh } = bmBounds();
  const cx = car ? car.pos.x : (miniBounds.x0 + miniBounds.x1) / 2;
  const cz = car ? car.pos.z : (miniBounds.z0 + miniBounds.z1) / 2;
  // when the whole map already fits the screen there is nothing to pan into
  const spanX = W / k, spanZ = H / k;
  if (spanX >= mw) bmPan.x = (miniBounds.x0 + miniBounds.x1) / 2 - cx;
  else bmPan.x = Math.min(Math.max(cx + bmPan.x, miniBounds.x0 + spanX / 2), miniBounds.x1 - spanX / 2) - cx;
  if (spanZ >= mh) bmPan.z = (miniBounds.z0 + miniBounds.z1) / 2 - cz;
  else bmPan.z = Math.min(Math.max(cz + bmPan.z, miniBounds.z0 + spanZ / 2), miniBounds.z1 - spanZ / 2) - cz;
}
function bmWorldAt(cssX, cssY) {
  const W = Math.max(1, bigMap.clientWidth), H = Math.max(1, bigMap.clientHeight);
  const k = bmK();
  const cx = car.pos.x + bmPan.x, cz = car.pos.z + bmPan.z;
  return { x: cx + (cssX - W / 2) / k, z: cz + (cssY - H / 2) / k };
}
function bmDistText(m) {
  return m >= 1000 ? (m / 1000).toFixed(1).replace('.', '٫') + ' كم' : Math.round(m) + ' متر';
}
function drawBigMap() {
  if (!bmOpen || !miniBase || !car) return;
  const W = bmCv.width, H = bmCv.height;
  const k = bmScale() * (W / Math.max(1, bigMap.clientWidth));
  const cx = car.pos.x + bmPan.x, cz = car.pos.z + bmPan.z;
  const m2c = (x, z) => [W / 2 + (x - cx) * k, H / 2 + (z - cz) * k];
  bmCtx.fillStyle = '#0b1a26';
  bmCtx.fillRect(0, 0, W, H);
  const [px0, py0] = m2c(miniBounds.x0, miniBounds.z0);
  const [px1, py1] = m2c(miniBounds.x1, miniBounds.z1);
  bmCtx.globalAlpha = 0.95;
  bmCtx.drawImage(miniBase, px0, py0, px1 - px0, py1 - py0);
  bmCtx.globalAlpha = 1;
  const fs = Math.round(13 * (W / Math.max(1, bigMap.clientWidth)));
  bmCtx.font = `${fs}px "Cairo", system-ui, sans-serif`;
  bmCtx.textAlign = 'center';
  for (const d of (mapData.districts || [])) {
    const [x, y] = m2c(d.x, d.z);
    if (x < -60 || x > W + 60 || y < -30 || y > H + 30) continue;
    bmCtx.fillStyle = 'rgba(6,18,28,.72)';
    const w = bmCtx.measureText(d.n).width + 16;
    bmCtx.fillRect(x - w / 2, y - 11, w, 22);
    bmCtx.fillStyle = '#cfe4ff';
    bmCtx.fillText(d.n, x, y + 5);
  }
  // ---- named places: icons + names, nearest to the map centre first
  bmHits.length = 0;
  window.__bmLabels = [];
  {
    const sc2 = W / Math.max(1, bigMap.clientWidth);
    const cand = [];
    for (const poi of (mapData.pois || [])) {
      const k = POI_KINDS[poi.k];
      if (!k) continue;
      if (!/[\u0600-\u06FF]/.test(String(poi.n || ''))) continue;
      const [x, y] = m2c(poi.x, poi.z);
      if (x < -40 || x > W + 40 || y < -24 || y > H + 24) continue;
      cand.push({ x, y, poi, k });
    }
    cand.sort((a, b) => ((a.x - W / 2) ** 2 + (a.y - H / 2) ** 2) - ((b.x - W / 2) ** 2 + (b.y - H / 2) ** 2));
    const shown = cand.slice(0, 24);
    for (let ci = 0; ci < shown.length; ci++) {
      const c = shown[ci];
      bmCtx.beginPath();
      bmCtx.fillStyle = c.k[0];
      bmCtx.arc(c.x, c.y, 5.2 * sc2, 0, Math.PI * 2);
      bmCtx.fill();
      bmCtx.strokeStyle = 'rgba(4,12,20,.85)';
      bmCtx.lineWidth = 1.4 * sc2;
      bmCtx.stroke();
      // a label only if it does not sit on top of one already drawn
      bmCtx.font = `${Math.round(9.5 * sc2)}px "Cairo", system-ui, sans-serif`;
      const label = String(c.poi.n || '').slice(0, 22);
      const lw = bmCtx.measureText(label).width + 8 * sc2;
      const rect = { x0: c.x - lw / 2, y0: c.y + 7 * sc2, x1: c.x + lw / 2, y1: c.y + 21 * sc2 };
      const clash = (window.__bmLabels || []).some((r) => !(rect.x1 < r.x0 || rect.x0 > r.x1 || rect.y1 < r.y0 || rect.y0 > r.y1));
      if (!clash) {
        (window.__bmLabels = window.__bmLabels || []).push(rect);
        bmCtx.fillStyle = 'rgba(6,16,26,.82)';
        bmCtx.fillRect(rect.x0, rect.y0, lw, 14 * sc2);
        bmCtx.fillStyle = '#dceeff';
        bmCtx.fillText(label, c.x, c.y + 17.5 * sc2);
      }
      bmHits.push({ x: c.x / sc2, y: c.y / sc2, poi: c.poi, kind: c.k });
    }
    bmCtx.textAlign = 'center';
  }

  for (const p of (settings.paxMarker === false ? [] : (pax ? pax.list : []))) {
    if (p.state !== 'wait') continue;
    const [x, y] = m2c(p.pos.x, p.pos.z);
    bmCtx.fillStyle = '#4fd1c5';
    bmCtx.beginPath(); bmCtx.arc(x, y, 3.2, 0, Math.PI * 2); bmCtx.fill();
  }
  for (const f of (fuelStations || [])) {
    const [x, y] = m2c(f.x, f.z);
    bmCtx.fillStyle = '#ffd166';
    bmCtx.beginPath(); bmCtx.arc(x, y, 4.5, 0, Math.PI * 2); bmCtx.fill();
  }
  // the route line to the destination (or to the pin being chosen)
  const target = bmPin || navDest;
  if (target) {
    const [vx, vy] = m2c(car.pos.x, car.pos.z);
    const [tx, ty] = m2c(target.x, target.z);
    bmCtx.save();
    bmCtx.setLineDash([10 * (W / Math.max(1, bigMap.clientWidth)) / 1, 8]);
    bmCtx.lineWidth = 3.5 * (W / Math.max(1, bigMap.clientWidth));
    bmCtx.strokeStyle = bmPin ? 'rgba(255,209,102,.9)' : 'rgba(34,197,94,.95)';
    bmCtx.beginPath(); bmCtx.moveTo(vx, vy); bmCtx.lineTo(tx, ty); bmCtx.stroke();
    bmCtx.restore();
    // pin
    const sc = W / Math.max(1, bigMap.clientWidth);
    bmCtx.save();
    bmCtx.translate(tx, ty);
    bmCtx.beginPath(); bmCtx.arc(0, 0, 13 * sc, 0, Math.PI * 2);
    bmCtx.fillStyle = bmPin ? '#ffd166' : '#22c55e';
    bmCtx.fill();
    bmCtx.lineWidth = 2.5 * sc; bmCtx.strokeStyle = '#08131d'; bmCtx.stroke();
    bmCtx.beginPath(); bmCtx.arc(0, 0, 5 * sc, 0, Math.PI * 2);
    bmCtx.fillStyle = '#08131d'; bmCtx.fill();
    bmCtx.restore();
    if (bmPin) {
      const dm = Math.hypot(bmPin.x - car.pos.x, bmPin.z - car.pos.z);
      bmCtx.font = `bold ${Math.round(15 * sc)}px "Cairo", system-ui, sans-serif`;
      bmCtx.fillStyle = '#ffd166';
      bmCtx.textAlign = 'center';
      bmCtx.fillText(bmDistText(dm), tx, ty - 22 * sc);
    }
  }
  // ---- stands, waiting riders and the home: everything you can drive to
  {
    const sc2 = W / Math.max(1, bigMap.clientWidth);
    // stands
    for (const st of (stands || [])) {
      const [x, y] = m2c(st.x, st.z);
      if (x < -40 || x > W + 40 || y < -40 || y > H + 40) continue;
      bmCtx.save();
      bmCtx.beginPath();
      bmCtx.moveTo(x, y - 2 * sc2);
      bmCtx.lineTo(x + 8 * sc2, y - 14 * sc2);
      bmCtx.lineTo(x - 8 * sc2, y - 14 * sc2);
      bmCtx.closePath();
      bmCtx.fillStyle = '#ffd166';
      bmCtx.fill();
      bmCtx.beginPath(); bmCtx.arc(x, y - 17 * sc2, 7 * sc2, 0, Math.PI * 2);
      bmCtx.fill();
      bmCtx.strokeStyle = 'rgba(0,0,0,.5)'; bmCtx.lineWidth = 1.5 * sc2; bmCtx.stroke();
      bmCtx.fillStyle = '#20180c';
      bmCtx.font = `bold ${Math.round(9 * sc2)}px "Cairo", system-ui, sans-serif`;
      bmCtx.textAlign = 'center';
      bmCtx.fillText('م', x, y - 14 * sc2);
      bmCtx.fillStyle = 'rgba(6,18,28,.78)';
      const nm = String(st.name || 'موقف');
      const w2 = bmCtx.measureText(nm).width + 10;
      bmCtx.fillRect(x - w2 / 2, y + 2 * sc2, w2, 15 * sc2);
      bmCtx.fillStyle = '#ffe6a8';
      bmCtx.font = `${Math.round(10 * sc2)}px "Cairo", system-ui, sans-serif`;
      bmCtx.fillText(nm, x, y + 13 * sc2);
      (window.__bmLabels = window.__bmLabels || []).push({ x0: x - w2 / 2, y0: y + 2 * sc2, x1: x + w2 / 2, y1: y + 17 * sc2 });
      bmCtx.restore();
      bmHits.push({ x: x / sc2, y: (y - 10 * sc2) / sc2, poi: { x: st.x, z: st.z, n: nm }, kind: ['stand', 'موقف'] });
    }
    // riders waiting on the pavement
    for (const p of (pax ? pax.list : [])) {
      if (p.state !== 'wait') continue;
      const [x, y] = m2c(p.pos.x, p.pos.z);
      if (x < 0 || x > W || y < 0 || y > H) continue;
      bmCtx.beginPath(); bmCtx.arc(x, y, 4.5 * sc2, 0, Math.PI * 2);
      bmCtx.fillStyle = '#4fd1c5'; bmCtx.fill();
      bmCtx.strokeStyle = 'rgba(6,18,28,.7)'; bmCtx.lineWidth = 1.2 * sc2; bmCtx.stroke();
    }
    // showroom
    if (window.__showroom) {
      const sr = window.__showroom;
      const [x, y] = m2c(sr.x, sr.z);
      if (x > -60 && x < W + 60 && y > -60 && y < H + 60) {
        bmCtx.beginPath(); bmCtx.arc(x, y - 12 * sc2, 8 * sc2, 0, Math.PI * 2);
        bmCtx.fillStyle = '#60a5fa'; bmCtx.fill();
        bmCtx.strokeStyle = '#fff'; bmCtx.lineWidth = 1.6 * sc2; bmCtx.stroke();
        bmCtx.fillStyle = '#06202e';
        bmCtx.font = `bold ${Math.round(9 * sc2)}px "Cairo", system-ui, sans-serif`;
        bmCtx.textAlign = 'center';
        bmCtx.fillText('عربية', x, y - 9 * sc2);
        bmHits.push({ x: x / sc2, y: (y - 12 * sc2) / sc2, poi: { x: sr.x, z: sr.z, n: sr.n }, kind: ['showroom', 'معرض'] });
      }
    }
    // home
    if (window.__home || window.__homePos) {
      const hp = window.__home || window.__homePos; const hx = hp.x, hz = hp.z;
      const [x, y] = m2c(hx, hz);
      if (x > -40 && x < W + 40 && y > -40 && y < H + 40) {
        bmCtx.save();
        bmCtx.fillStyle = '#8bd3ff';
        bmCtx.beginPath();
        bmCtx.moveTo(x, y - 4 * sc2); bmCtx.lineTo(x + 9 * sc2, y - 13 * sc2);
        bmCtx.lineTo(x + 9 * sc2, y + 2 * sc2); bmCtx.lineTo(x - 9 * sc2, y + 2 * sc2);
        bmCtx.lineTo(x - 9 * sc2, y - 13 * sc2); bmCtx.closePath(); bmCtx.fill();
        bmCtx.fillStyle = '#06202e';
        bmCtx.fillRect(x - 3 * sc2, y - 7 * sc2, 6 * sc2, 9 * sc2);
        bmCtx.restore();
        bmHits.push({ x: x / sc2, y: (y - 8 * sc2) / sc2, poi: { x: hx, z: hz, n: 'البيت' }, kind: ['home', 'البيت'] });
      }
    }
  }

  // your own pins
  for (const pin of (save.pins || [])) {
    const [x, y] = m2c(pin.x, pin.z);
    if (x < -40 || x > W + 40 || y < -40 || y > H + 40) continue;
    const sc2 = W / Math.max(1, bigMap.clientWidth);
    bmCtx.beginPath(); bmCtx.arc(x, y - 12 * sc2, 7 * sc2, 0, Math.PI * 2);
    bmCtx.fillStyle = '#c084fc'; bmCtx.fill();
    bmCtx.strokeStyle = '#fff'; bmCtx.lineWidth = 1.6 * sc2; bmCtx.stroke();
    bmCtx.beginPath(); bmCtx.moveTo(x, y); bmCtx.lineTo(x, y - 8 * sc2);
    bmCtx.lineWidth = 2 * sc2; bmCtx.strokeStyle = '#c084fc'; bmCtx.stroke();
    bmCtx.fillStyle = '#e9d5ff';
    bmCtx.font = `${Math.round(10 * sc2)}px "Cairo", system-ui, sans-serif`;
    bmCtx.textAlign = 'center';
    bmCtx.fillText(String(pin.n || ''), x, y - 22 * sc2);
    bmHits.push({ x: x / sc2, y: (y - 12 * sc2) / sc2, poi: { x: pin.x, z: pin.z, n: pin.n, pin: true }, kind: ['pin', 'دبوس'] });
  }
  // the player: a big red arrow in a white ring, impossible to miss
  const [vx, vy] = m2c(car.pos.x, car.pos.z);
  const sc = W / Math.max(1, bigMap.clientWidth);
  bmCtx.save();
  bmCtx.translate(vx, vy);
  bmCtx.beginPath(); bmCtx.arc(0, 0, 22 * sc, 0, Math.PI * 2);
  bmCtx.fillStyle = 'rgba(239,68,68,.28)'; bmCtx.fill();
  bmCtx.beginPath(); bmCtx.arc(0, 0, 15 * sc, 0, Math.PI * 2);
  bmCtx.fillStyle = '#ef4444'; bmCtx.fill();
  bmCtx.lineWidth = 2.5 * sc; bmCtx.strokeStyle = '#ffffff'; bmCtx.stroke();
  bmCtx.rotate(-car.heading);
  bmCtx.beginPath();
  bmCtx.moveTo(0, -11 * sc); bmCtx.lineTo(7.5 * sc, 8 * sc); bmCtx.lineTo(0, 4.5 * sc); bmCtx.lineTo(-7.5 * sc, 8 * sc);
  bmCtx.closePath();
  bmCtx.fillStyle = '#ffffff'; bmCtx.fill();
  bmCtx.restore();
  bmCtx.save();
  bmCtx.translate(vx, vy);
  bmCtx.font = `bold ${Math.round(11 * sc)}px "Cairo", system-ui, sans-serif`;
  bmCtx.fillStyle = '#fff';
  bmCtx.textAlign = 'center';
  bmCtx.fillText('أنت هنا', 0, 32 * sc);
  bmCtx.restore();
  $('bmWhere').textContent = nearestDistrict(car.pos.x, car.pos.z) || 'إسكندرية';
}
function openBigMap() {
  if (!miniBase) {
    // first tap can land before the base map is drawn: build it now and retry
    try { buildMinimapBase(); } catch (e) {}
    if (!miniBase) {
      toast('الخريطة بتجهّز… ثانية');
      if (!window.__bmRetry) {
        window.__bmRetry = setTimeout(() => { window.__bmRetry = null; openBigMap(); }, 500);
      }
      return;
    }
  }
  bmOpen = true; bmPan = { x: 0, z: 0 }; bmZoom = bmCoverZoom(); bmPin = null;
  bigMap.classList.remove('hidden');
  bmResize();
  bmClampPan();
  drawBigMap();
  // the panel was display:none a moment ago: measure again once it has a real box
  requestAnimationFrame(() => { try { bmResize(); bmZoom = bmCoverZoom(); bmClampPan(); drawBigMap(); } catch (e) {} });
  setTimeout(() => { try { bmResize(); bmZoom = bmCoverZoom(); bmClampPan(); drawBigMap(); } catch (e) {} }, 120);
  $('bmDest').classList.add('hidden');
  const hint = $('bmHint');
  if (hint) { hint.style.opacity = '1'; setTimeout(() => { hint.style.opacity = '0'; }, 4000); }
}
function closeBigMap() { bmOpen = false; bigMap.classList.add('hidden'); }
let navArrow3D = null;
function ensureNavArrow() {
  if (navArrow3D) return navArrow3D;
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color: 0x35d07f, transparent: true, opacity: 0.95, depthTest: false });
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.95, 4), mat);
  cone.rotation.x = Math.PI / 2;
  cone.position.z = 0.35;
  cone.renderOrder = 999;
  g.add(cone);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.72, 20), new THREE.MeshBasicMaterial({ color: 0x35d07f, transparent: true, opacity: 0.5, depthTest: false, side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2;
  ring.renderOrder = 998;
  g.add(ring);
  g.visible = false;
  scene.add(g);
  navArrow3D = g;
  return g;
}
function updateNavArrow3D() {
  const g = ensureNavArrow();
  if (!navDest || !car) { g.visible = false; return; }
  g.visible = true;
  const dx = navDest.x - car.pos.x, dz = navDest.z - car.pos.z;
  g.position.set(car.pos.x, 3.15, car.pos.z);
  g.rotation.y = Math.atan2(dx, dz);
}
window.__bm = () => ({ open: bmOpen, zoom: bmZoom, pan: bmPan, pin: bmPin, dest: navDest });
window.__openMap = () => openBigMap();
window.__bmSetPin = (x, z) => bmSetPin(x, z);
window.__bmConfirm = () => bmConfirmDest();
window.__mini = () => !!miniBase;
window.__buildMini = () => { try { buildMinimapBase(); return 'ok'; } catch (e) { return 'ERR ' + (e && e.message); } };
function bmZoomBy(f) { const s2 = mapSens(); bmZoom = Math.max(0.6, Math.min(9, bmZoom * Math.pow(f, s2))); bmClampPan(); drawBigMap(); }

// ---------------------------------------------------------------------------
//  map details: tap any place to see what it is and get walked there,
//  and drop your own named pins that survive a reload
function mapPins() { save.pins = save.pins || []; return save.pins; }
let bmSel = null;   // what the details card is talking about
function bmInfoShow(name, sub, target, canSave, canDel) {
  const box = document.getElementById('bmInfo');
  if (!box) return;
  bmSel = { target, canSave, canDel };
  document.getElementById('bmInfoName').textContent = name || '—';
  document.getElementById('bmInfoSub').textContent = sub || '';
  document.getElementById('bmInfoSave').style.display = canSave ? '' : 'none';
  document.getElementById('bmInfoDel').style.display = canDel ? '' : 'none';
  box.classList.remove('hidden');
}
function bmInfoHide() {
  const box = document.getElementById('bmInfo');
  if (box) box.classList.add('hidden');
  bmSel = null;
}
function bmRouteTo(t) {
  if (!t) return;
  navDest = { x: t.x, z: t.z };
  bmInfoHide();
  closeBigMap();
  toast('ماشي — السهم هيوديك');
}
function bmSavePin(x, z) {
  const name = (typeof prompt === 'function') ? (prompt('اسم الدبوس؟', 'دبوس') || '').trim() : '';
  if (!name) return;
  mapPins().push({ x, z, n: name.slice(0, 24) });
  try { saveGame(); } catch (e) {}
  bmInfoHide();
  drawBigMap();
  toast('اتحفظ الدبوس: ' + name);
}
function bmDeleteSel() {
  if (!bmSel || !bmSel.canDel) return;
  const t = bmSel.target;
  save.pins = mapPins().filter((p) => !(Math.abs(p.x - t.x) < 0.5 && Math.abs(p.z - t.z) < 0.5));
  try { saveGame(); } catch (e) {}
  bmInfoHide();
  drawBigMap();
  toast('الدبوس اتشال');
}
try {
  document.getElementById('bmInfoGo').addEventListener('click', () => bmRouteTo(bmSel && bmSel.target));
  document.getElementById('bmInfoX').addEventListener('click', bmInfoHide);
  document.getElementById('bmInfoDel').addEventListener('click', bmDeleteSel);
  document.getElementById('bmInfoSave').addEventListener('click', () => {
    if (!bmSel) return;
    bmSavePin(bmSel.target.x, bmSel.target.z);
  });
} catch (e) {}

function bmSetPin(wx, wz) {
  bmPin = { x: wx, z: wz };
  const dm = Math.hypot(wx - car.pos.x, wz - car.pos.z);
  $('bmDist').textContent = bmDistText(dm);
  $('bmDest').classList.remove('hidden');
  drawBigMap();
}
function bmConfirmDest() {
  if (!bmPin) return;
  navDest = { x: bmPin.x, z: bmPin.z };
  const dm = Math.hypot(navDest.x - car.pos.x, navDest.z - car.pos.z);
  bmPin = null;
  closeBigMap();
  toast(`وجهتك اتحددت · ${bmDistText(dm)}`);
}
function bmClearDest() {
  bmPin = null; navDest = null;
  $('bmDest').classList.add('hidden');
  $('navChip').classList.add('hidden');
  drawBigMap();
}
function updateNavChip() {
  const chip = $('navChip');
  if (!chip) return;
  if (!navDest || !car) { chip.classList.add('hidden'); return; }
  chip.classList.remove('hidden');
  const dx = navDest.x - car.pos.x, dz = navDest.z - car.pos.z;
  const dm = Math.hypot(dx, dz);
  $('navDist').textContent = bmDistText(dm);
  // bearing relative to where the van is pointing: the arrow points at the destination
  const bearing = Math.atan2(dx, dz) - car.heading;
  $('navArrow').style.transform = `rotate(${bearing}rad)`;
  if (dm < 25) { toast('وصلت وجهتك'); navDest = null; chip.classList.add('hidden'); }
}

let miniView = 420;
let miniPinched = 0;
function drawMinimap() {
  if (!miniBase) { try { buildMinimapBase(); } catch (e) {} return; }
  if (!car || !pax) return;
  const W = mini.width, H = mini.height;
  const viewM = miniView;
  const sx = MINI_W / (miniBounds.x1 - miniBounds.x0);
  const sz = MINI_W / (miniBounds.z1 - miniBounds.z0);
  const cxp = (car.pos.x - miniBounds.x0) * sx;
  const czp = (car.pos.z - miniBounds.z0) * sz;
  const half = (viewM / 2) * sx;
  mctx.clearRect(0, 0, W, H);
  mctx.save();
  mctx.beginPath();
  mctx.arc(W / 2, H / 2, W / 2 - 2, 0, Math.PI * 2);
  mctx.clip();
  mctx.fillStyle = '#0d2231';
  mctx.fillRect(0, 0, W, H);
  mctx.drawImage(miniBase, cxp - half, czp - half, half * 2, half * 2, 0, 0, W, H);
  const toMap = (x, z) => [
    W / 2 + ((x - car.pos.x) * sx) / half * (W / 2),
    H / 2 + ((z - car.pos.z) * sz) / half * (H / 2),
  ];
  // passengers
  for (const p of (pax ? pax.list : [])) {
    if (p.state !== 'wait') continue;
    const [x, y] = toMap(p.pos.x, p.pos.z);
    if (x < 0 || x > W || y < 0 || y > H) continue;
    mctx.fillStyle = '#4fd1c5';
    mctx.beginPath(); mctx.arc(x, y, 3, 0, Math.PI * 2); mctx.fill();
  }
  // destination marker
  if (typeof navDest !== 'undefined' && navDest) {
    const [dx2, dy2] = toMap(navDest.x, navDest.z);
    const ang = Math.atan2(dy2 - H / 2, dx2 - W / 2);
    const rr = Math.min(W / 2 - 8, Math.hypot(dx2 - W / 2, dy2 - H / 2));
    mctx.save();
    mctx.strokeStyle = 'rgba(34,197,94,.85)';
    mctx.lineWidth = 2;
    mctx.setLineDash([4, 4]);
    mctx.beginPath(); mctx.moveTo(W / 2, H / 2);
    mctx.lineTo(W / 2 + Math.cos(ang) * rr, H / 2 + Math.sin(ang) * rr);
    mctx.stroke();
    mctx.restore();
    mctx.fillStyle = '#22c55e';
    mctx.beginPath();
    mctx.arc(W / 2 + Math.cos(ang) * rr, H / 2 + Math.sin(ang) * rr, 4.5, 0, Math.PI * 2);
    mctx.fill();
  }
  // car
  const cx = W / 2, cy = H / 2;
  mctx.save();
  mctx.translate(cx, cy);
  mctx.rotate(Math.PI - car.heading);   // canvas +y is world +z: the nose points along heading
  mctx.fillStyle = '#ffd166';
  mctx.beginPath();
  mctx.moveTo(0, -9); mctx.lineTo(6, 7); mctx.lineTo(0, 4); mctx.lineTo(-6, 7);
  mctx.closePath(); mctx.fill();
  mctx.restore();
  mctx.restore();
}

// ---------------------------------------------------------------------------
//  HUD
// ---------------------------------------------------------------------------
const hudEls = {
  money: $('money'), pax: $('pax'), speed: $('speed'), gear: $('gear'),
  rpm: $('rpmfill'), district: $('district'), toast: $('toast'),
  stalled: $('stalled'), start: $('btnStart'), gearLabel: $('gearLabel'),
  hunger: $('hungerFill'), energy: $('energyFill'), clock: $('clock'),
};
let toastTimer = 0;

function toast(msg) {
  hudEls.toast.textContent = msg;
  hudEls.toast.classList.remove('hidden');
  toastTimer = 2.2;
}

function gearText(g) {
  if (g === 0) return 'N';
  if (g === -1) return 'R';
  return ['', '١', '٢', '٣', '٤', '٥'][g];
}

let lastHud = {};
function updateHud(force) {
  if (!car) return;
  try { updateNavChip(); } catch (e) {}
  try { updateNavArrow3D(); } catch (e) {}
  const money = Math.round(save.money);
  const paxN = pax ? pax.pax : 0;
  const spd = Math.round(Math.abs(car.speed) * 3.6);
  if (force || lastHud.money !== money) { hudEls.money.textContent = money; lastHud.money = money; }
  if (force || lastHud.pax !== paxN) { hudEls.pax.textContent = paxN; lastHud.pax = paxN; }
  const hg = Math.max(0, Math.min(100, Math.round(save.hunger)));
  const en = Math.max(0, Math.min(100, Math.round(save.energy)));
  if (hudEls.hunger && (force || lastHud.hg !== hg)) {
    hudEls.hunger.style.width = hg + '%';
    hudEls.hunger.classList.toggle('low', hg < 30);
    lastHud.hg = hg;
  }
  const ck = Math.floor(save.clock) + ':' + String(Math.floor((save.clock % 1) * 60)).padStart(2, '0');
  if (hudEls.clock && (force || lastHud.ck !== ck)) { hudEls.clock.textContent = ck; lastHud.ck = ck; }
  if (hudEls.energy && (force || lastHud.en !== en)) {
    hudEls.energy.style.width = en + '%';
    hudEls.energy.classList.toggle('low', en < 30);
    lastHud.en = en;
  }
  if (force || lastHud.spd !== spd) { hudEls.speed.textContent = spd; lastHud.spd = spd; }
  const gt = gearText(car.gear);
  if (force || lastHud.gear !== gt) {
    hudEls.gear.textContent = gt;
    if (hudEls.gearLabel) hudEls.gearLabel.textContent = gt;
    lastHud.gear = gt;
  }
  const arc = document.getElementById('dialArc');
  if (arc) {
    const deg = Math.round(clamp(spd / 120, 0, 1) * 270);
    const col = spd < 60 ? '#4ade80' : spd < 90 ? '#ffd166' : '#ef4444';
    arc.style.background = `conic-gradient(from 135deg, ${col} ${deg}deg, rgba(255,255,255,.08) ${deg}deg 270deg, transparent 270deg)`;
  }
  const ring = document.getElementById('miniRing');
  if (ring) {
    const fl = clamp(save.fuel / Math.max(1, save.tankMax), 0, 1);
    ring.style.borderColor = fl > 0.45 ? '#4ade80' : fl > 0.18 ? '#ffd166' : '#ef4444';
  }
  hudEls.rpm.style.width = `${clamp((spd / 120) * 100, 0, 100)}%`;
  hudEls.rpm.style.background = spd < 60 ? 'linear-gradient(90deg,#4ade80,#a3e635)'
    : spd < 90 ? 'linear-gradient(90deg,#a3e635,#ffd166)'
      : 'linear-gradient(90deg,#ffd166,#ef4444)';
  const d = nearestDistrict(car.pos.x, car.pos.z);
  if (force || lastHud.district !== d) { hudEls.district.textContent = d; lastHud.district = d; }
  const cg = $('clutchGauge');
  if (cg) {
    cg.classList.toggle('hidden', !!input.auto || !running);
    const eng = Math.max(0, Math.min(1, 1 - (car.clutch || 0)));
    $('cgFill').style.width = `${eng * 100}%`;
  }
  const fpct = clamp((save.fuel / save.tankMax) * 100, 0, 100);
  const fl = $('fuelL');
  if (fl) {
    fl.textContent = save.fuel.toFixed(0);
    const fill = $('fuelFill');
    fill.style.width = `${fpct}%`;
    fill.style.background = fpct < 15
      ? 'linear-gradient(90deg,#ef4444,#f97316)' : 'linear-gradient(90deg,#38bdf8,#22d3ee)';
  }
  updateTablet();
  hudEls.stalled.classList.toggle('hidden', !car.stalled);
  hudEls.start.classList.toggle('hidden', !car.stalled);
}

function nearestDistrict(x, z) {
  if (!world) return '—';
  let best = '—', bd = 1e9;
  for (const d of world.districts) {
    const dd = Math.hypot(d.x - x, d.z - z);
    if (dd < bd) { bd = dd; best = d.n; }
  }
  return best;
}

// ---------------------------------------------------------------------------
//  controls
// ---------------------------------------------------------------------------
function bindHold(el, on, off) {
  const down = (e) => { e.preventDefault(); el.classList.add('on'); on(); };
  const up = (e) => { e.preventDefault(); el.classList.remove('on'); off && off(); };
  el.addEventListener('pointerdown', down);
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
  el.addEventListener('pointerleave', up);
}

// steering wheel
let camZoom = Number(localStorage.getItem('mashrou3.camZoom')) || 2.7;
camZoom = Math.max(2.5, Math.min(7, camZoom));
(() => {
  const cv = document.getElementById('c');
  if (!cv) return;
  const pts = new Map();
  let startDist = 0, startZoom = camZoom;
  const dist = () => { const [a, b] = [...pts.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  cv.addEventListener('pointerdown', (e) => {
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 2) { startDist = dist(); startZoom = camZoom; }
  }, { passive: true });
  cv.addEventListener('pointermove', (e) => {
    if (!pts.has(e.pointerId)) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 2 && startDist > 10) {
      const f = startDist / Math.max(10, dist());
      camZoom = Math.max(2.5, Math.min(7, startZoom * f));
      localStorage.setItem('mashrou3.camZoom', camZoom.toFixed(2));
    }
  }, { passive: true });
  const off = (e) => { pts.delete(e.pointerId); if (pts.size < 2) startDist = 0; };
  cv.addEventListener('pointerup', off, { passive: true });
  cv.addEventListener('pointercancel', off, { passive: true });
})();

const wheelEl = $('wheel');
const wheelInner = $('wheelInner');
let wheelDrag = null;
let wheelAngle = 0;       // visual rotation, radians
const MAX_ROT = Math.PI * 0.72;

function angleAt(e) {
  const r = wheelEl.getBoundingClientRect();
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  return Math.atan2(e.clientY - cy, e.clientX - cx);
}
wheelEl.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  wheelEl.setPointerCapture(e.pointerId);
  wheelDrag = { start: angleAt(e), base: wheelAngle };
});
wheelEl.addEventListener('pointermove', (e) => {
  if (!wheelDrag) return;
  e.preventDefault();
  let a = angleAt(e) - wheelDrag.start;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  wheelAngle = clamp(wheelDrag.base + a, -MAX_ROT, MAX_ROT);
});
const endWheel = () => { wheelDrag = null; };
wheelEl.addEventListener('pointerup', endWheel);
wheelEl.addEventListener('pointercancel', endWheel);

// arrow steering (the default): hold to turn at a constant rate
let steerHold = 0;
for (const [id, dir] of [['steerL', -1], ['steerR', 1]]) {
  const el = $(id);
  if (!el) continue;
  const on = (e) => { e.preventDefault(); steerHold = dir; el.classList.add('on'); };
  const off = (e) => { if (e) e.preventDefault(); if (steerHold === dir) steerHold = 0; el.classList.remove('on'); };
  el.addEventListener('pointerdown', on);
  el.addEventListener('pointerup', off);
  el.addEventListener('pointercancel', off);
  el.addEventListener('pointerleave', off);
}

const touch = { gas: 0, brake: 0, clutch: 0 };

function bindAnalog(el, key) {
  const val = (e) => {
    const r = el.getBoundingClientRect();
    const t = clamp(1 - (e.clientY - r.top) / r.height, 0, 1);
    // a tap anywhere on the pedal gives real throttle; sliding down gives all of it
    return Math.max(0.75, 0.75 + 0.25 * t);
  };
  const paint = (v) => {
    const f = el.querySelector('.pfill');
    if (f) f.style.height = `${v * 100}%`;
  };
  let active = false;
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    active = true;
    try { el.setPointerCapture(e.pointerId); } catch (err) {}
    el.classList.add('on');
    touch[key] = val(e);
    paint(touch[key]);
  });
  el.addEventListener('pointermove', (e) => {
    if (!active) return;
    e.preventDefault();
    touch[key] = val(e);
    paint(touch[key]);
  });
  const end = () => {
    if (!active) return;
    active = false;
    el.classList.remove('on');
    touch[key] = 0;
    paint(0);
  };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
}
bindAnalog($('btnGas'), 'gas');
bindAnalog($('btnBrake'), 'brake');
bindAnalog($('btnClutch'), 'clutch');
bindHold($('btnHorn'), () => { input.horn = true; hornOn(); }, () => { input.horn = false; hornOff(); });

$('btnCam').addEventListener('click', () => setCamMode(camMode + 1));

// minimap zoom: a small drag of two fingers or a wheel turn moves it fast
(function miniZoom() {
  const el = document.getElementById('minimap');
  if (!el) return;
  let d0 = 0, ptrs = new Map();
  const setView = (v) => { miniView = Math.max(140, Math.min(1400, v)); };
  el.addEventListener('pointerdown', (e) => {
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.size === 2) {
      const [a, b] = [...ptrs.values()];
      d0 = Math.hypot(a.x - b.x, a.y - b.y);
    }
  });
  el.addEventListener('pointermove', (e) => {
    if (!ptrs.has(e.pointerId)) return;
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.size !== 2 || !d0) return;
    const [a, b] = [...ptrs.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    if (d > 4 && d0 > 4) {
      const f = Math.pow(d0 / d, mapSens());
      setView(miniView * f);
      miniPinched = performance.now();
      d0 = d;
    }
  });
  const up = (e) => { ptrs.delete(e.pointerId); if (ptrs.size < 2) d0 = 0; };
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
  el.addEventListener('wheel', (e) => {
    e.preventDefault();
    setView(miniView * Math.pow(1 + Math.sign(e.deltaY) * 0.14, mapSens()));
  }, { passive: false });
})();

// big map controls
$('minimap').addEventListener('click', () => { if (performance.now() - miniPinched < 350) return; openBigMap(); });
try { document.getElementById('btnRev').addEventListener('click', (e) => { e.preventDefault(); toggleReverse(); }); } catch (e) {}
$('bmClose').addEventListener('click', closeBigMap);
$('bmIn').addEventListener('click', () => bmZoomBy(1.4));
$('bmOut').addEventListener('click', () => bmZoomBy(1 / 1.4));
$('bmCenter').addEventListener('click', () => { bmPan = { x: 0, z: 0 }; bmClampPan(); drawBigMap(); });
$('bmGo').addEventListener('click', bmConfirmDest);
$('bmClear').addEventListener('click', bmClearDest);
bmCv.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  (window.__bmLog = window.__bmLog || []).push('down@' + Math.round(e.clientX) + ',' + Math.round(e.clientY));
  bmPtrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (bmPtrs.size === 1) { bmDrag = { x: e.clientX, y: e.clientY }; bmTap = { x: e.clientX, y: e.clientY }; }
  if (bmPtrs.size === 2) {
    const [a, b] = [...bmPtrs.values()];
    bmPinch = Math.hypot(a.x - b.x, a.y - b.y);
    bmDrag = null;
  }
  bmCv.setPointerCapture(e.pointerId);
});
bmCv.addEventListener('pointermove', (e) => {
  if (!bmPtrs.has(e.pointerId)) return;
  bmPtrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (bmPtrs.size === 2) {
    const [a, b] = [...bmPtrs.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    if (bmPinch > 0) bmZoomBy(d / bmPinch);
    bmPinch = d;
    return;
  }
  if (!bmDrag) return;
  e.preventDefault();
  const k = bmScale() * mapSens();
  bmPan.x -= (e.clientX - bmDrag.x) * k;
  bmPan.z -= (e.clientY - bmDrag.y) * k;
  bmDrag = { x: e.clientX, y: e.clientY };
  if (bmTap && Math.hypot(e.clientX - bmTap.x, e.clientY - bmTap.y) > 12) bmTap = null;
  bmClampPan();
  drawBigMap();
});
const bmEnd = (e) => {
  const wasSingle = bmPtrs.size === 1;
  bmPtrs.delete(e.pointerId);
  if (bmPtrs.size === 0) { bmDrag = null; bmPinch = 0; }
  // a tap that never turned into a drag drops the pin right there
  (window.__bmLog = window.__bmLog || []).push('end:' + e.type + ' single:' + wasSingle + ' tap:' + !!bmTap);
  if (wasSingle && bmTap && e.type === 'pointerup') {
    const r = bigMap.getBoundingClientRect();
    const tx = e.clientX - r.left, ty = e.clientY - r.top;
    let hitPoi = null, hitD = 27;
    for (const h of bmHits) {
      const d = Math.hypot(h.x - tx, h.y - ty);
      if (d < hitD) { hitD = d; hitPoi = h; }
    }
    if (hitPoi) {
      const dm = Math.hypot(hitPoi.poi.x - car.pos.x, hitPoi.poi.z - car.pos.z);
      bmInfoShow(hitPoi.poi.n || hitPoi.kind[1], `${hitPoi.kind[1]} · ${bmDistText(dm)}`,
        { x: hitPoi.poi.x, z: hitPoi.poi.z }, !hitPoi.poi.pin, !!hitPoi.poi.pin);
      bmTap = null;
      return;
    }
    const w = bmWorldAt(e.clientX - r.left, e.clientY - r.top);
    if (w.x > miniBounds.x0 && w.x < miniBounds.x1 && w.z > miniBounds.z0 && w.z < miniBounds.z1) bmSetPin(w.x, w.z);
  }
  bmTap = null;
};
bmCv.addEventListener('pointerup', bmEnd);
bmCv.addEventListener('pointercancel', bmEnd);
window.addEventListener('resize', () => { if (bmOpen) { bmResize(); drawBigMap(); } });
$('btnZoom').addEventListener('click', () => {
  camDist = camDist > 13 ? 8.5 : camDist > 10 ? 15 : 11;
});
$('btnStart').addEventListener('click', () => {
  if (save.fuel <= 0.5) { toast('التنك فاضي — هات بنزين'); openFuelPanel(); return; }
  if (startEngine(car)) { toast('دورنا… يالا'); }
  else toast('دوس الدبرياج الأول');
});

// gear stick (H pattern)
const shifter = $('shifter');
const knob = $('knob');
let gearDrag = false;

function grind() {
  if (!actx) return;
  const t = actx.currentTime;
  const o = actx.createOscillator();
  const g = actx.createGain();
  const f = actx.createBiquadFilter();
  o.type = 'sawtooth';
  o.frequency.setValueAtTime(220, t);
  o.frequency.exponentialRampToValueAtTime(90, t + 0.22);
  f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 1.6;
  g.gain.setValueAtTime(0.09, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
  o.connect(f); f.connect(g); g.connect(actx.destination);
  o.start(t); o.stop(t + 0.26);
  shake = 0.35;
  toast('دوس الدبرياج الأول… العربية جرّت');
}

function setGear(g) {
  if (input.auto) return;
  if (car && (car.clutch || 0) < 0.55 && g !== car.gear) { grind(); return; }
  input.gear = g;
  document.querySelectorAll('.slot').forEach((s) => {
    s.classList.toggle('active', Number(s.dataset.gear) === g);
  });
  const slot = document.querySelector(`.slot[data-gear="${g}"]`);
  if (slot) {
    knob.style.left = slot.style.left;
    knob.style.top = slot.style.top;
  }
  hudEls.gearLabel.textContent = gearText(g);
}

function gearFromPoint(clientX, clientY) {
  const r = shifter.getBoundingClientRect();
  const px = ((clientX - r.left) / r.width) * 100;
  const py = ((clientY - r.top) / r.height) * 100;
  const slots = [
    { g: 1, x: 16, y: 14 }, { g: 3, x: 50, y: 14 }, { g: 5, x: 84, y: 14 },
    { g: 2, x: 16, y: 86 }, { g: 4, x: 50, y: 86 }, { g: -1, x: 84, y: 86 },
  ];
  let best = 0, bd = 1e9;
  for (const s of slots) {
    const d = Math.hypot(px - s.x, py - s.y);
    if (d < bd) { bd = d; best = s.g; }
  }
  return bd < 26 ? best : 0;
}

shifter.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  gearDrag = true;
  shifter.setPointerCapture(e.pointerId);
  setGear(gearFromPoint(e.clientX, e.clientY));
});
shifter.addEventListener('pointermove', (e) => {
  if (!gearDrag) return;
  e.preventDefault();
  setGear(gearFromPoint(e.clientX, e.clientY));
});
const endGear = () => { gearDrag = false; };
shifter.addEventListener('pointerup', endGear);
try { window.__setGear = setGear; window.__clutch = (v) => { input.clutch = v; }; } catch (e) {}
shifter.addEventListener('pointercancel', endGear);

// keyboard
const keys = new Set();
window.addEventListener('keydown', (e) => {
  keys.add(e.code);
  if (e.code === 'KeyH') { hornOn(); }
  if (e.code === 'KeyM') { if (save.fuel <= 0.5) { toast('التنك فاضي — هات بنزين'); openFuelPanel(); } else if (startEngine(car)) toast('دورنا…'); }
  const gk = { Digit1: 1, Digit2: 2, Digit3: 3, Digit4: 4, Digit5: 5, KeyR: -1, KeyN: 0 };
  if (gk[e.code] !== undefined && !input.auto) setGear(gk[e.code]);
  if (['ArrowUp', 'ArrowDown', 'Space'].includes(e.code)) e.preventDefault();
});
window.addEventListener('keyup', (e) => {
  keys.delete(e.code);
  if (e.code === 'KeyH') hornOff();
});

function readInputs() {
  const kl = keys.has('ArrowLeft') || keys.has('KeyA');
  const kr = keys.has('ArrowRight') || keys.has('KeyD');
  input.keySteer = (kr ? 1 : 0) - (kl ? 1 : 0) || steerHold;
  const kGas = keys.has('ArrowUp') || keys.has('KeyW');
  const kBrake = keys.has('ArrowDown') || keys.has('KeyS');
  const kClutch = keys.has('ShiftLeft') || keys.has('ShiftRight') || keys.has('KeyC');
  input.throttle = kGas ? 1 : touch.gas;
  input.brake = kBrake ? 1 : touch.brake;
  if (!input.auto) input.clutch = kClutch ? 1 : touch.clutch;
}

// ---------------------------------------------------------------------------
//  shop
// ---------------------------------------------------------------------------
const PAINTS = [
  { name: 'أبيض المصنع', color: 0xf4f3ee, price: 0 },
  { name: 'أحمر إسكندرية', color: 0xc0392b, price: 150 },
  { name: 'أزرق بحري', color: 0x1f5f9e, price: 150 },
  { name: 'أصفر تاكسي', color: 0xe8b93a, price: 300 },
  { name: 'أخضر ورش', color: 0x2f7a4f, price: 300 },
  { name: 'أسود ليلي', color: 0x23262b, price: 500 },
];
const UPGRADES = [
  { key: 'engine', name: 'موتور أقوى', desc: 'سرعة وعزم أعلى', price: 400, max: 3 },
  { key: 'cap', name: 'ركاب أكتر', desc: '+٢ كرسي', price: 350, max: 3 },
  { key: 'brake', name: 'فرامل أحسن', desc: 'بتبطّل أسرع', price: 250, max: 2 },
];

function openShop(tab = 'paint') {
  setTimeout(() => {
    try {
      const body = $('shopBody'), hint = document.getElementById('shopHint');
      if (body && hint) {
        const upd = () => { hint.style.display = body.scrollHeight > body.clientHeight + 6 && body.scrollTop + body.clientHeight < body.scrollHeight - 8 ? 'block' : 'none'; };
        body.onscroll = upd; upd();
      }
    } catch (e) {}
  }, 80);
  $('shop').classList.remove('hidden');
  $('shopMoney').textContent = `${Math.round(save.money)} جنيه`;
  renderShop(tab);
}

// the used minibus showroom: every van is a real listing with its own history
const BUSES = [
  { name: 'تويوتا هايس ١٩٩٨', year: 1998, km: 640000, engine: 62, body: 55, price: 26000, down: 8000, months: 10, paint: 2, cap: 8, note: 'موتور تعبان بيشرب زيت، صاج مسمكر' },
  { name: 'تويوتا هايس ٢٠٠٥', year: 2005, km: 410000, engine: 78, body: 70, price: 48000, down: 14000, months: 12, paint: 1, cap: 10, note: 'شغالة خط طويل، محتاجة كراسي' },
  { name: 'ميتسوبيشي L300 ٢٠١٠', year: 2010, km: 280000, engine: 86, body: 82, price: 82000, down: 24000, months: 14, paint: 3, cap: 12, note: 'حالتها نضيفة، تكييف شغال' },
  { name: 'ميكروباص مرسيدس ٢٠١٤', year: 2014, km: 190000, engine: 92, body: 90, price: 135000, down: 40000, months: 18, paint: 4, cap: 14, note: 'أعلى حاجة في المعرض' },
];

function buyBus(i, how) {
  const b2 = BUSES[i];
  const price = b2.ask || b2.price;
  if (how === 'cash') {
    if (save.money < price) return toast('مش كفاية');
    save.money -= price;
    save.loan = null;
  } else {
    if (save.money < b2.down) return toast('مش كفاية للمقدم');
    save.money -= b2.down;
    save.loan = { monthly: Math.round((price - b2.down) / b2.months), left: b2.months };
  }
  save.hasBus = true;
  save.bossMode = false;
  save.busIdx = i;
  save.paint = b2.paint;
  save.upg.cap = Math.max(0, b2.cap - 8);
  writeSave();
  try { applyUpgrades(); applyPaint(); } catch (e) {}
  updateHud(true);
  toast(how === 'cash' ? 'مبروك! الميكروباص بقت بتاعتك' : `مبروك! قسط ${save.loan.monthly} جنيه في الشهر`);
  openShop('buses');
}

function renderShop(tab) {
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === tab));
  const body = $('shopBody');
  body.innerHTML = '';
  if (tab === 'buses') {
    BUSES.forEach((b2, i) => {
      const el = document.createElement('div');
      const owned = save.hasBus && save.busIdx === i;
      const price = b2.ask || b2.price;
      el.className = 'item' + (owned ? ' owned' : '');
      el.innerHTML = `<b>${b2.name}</b>
        <span>موديل ${b2.year} · ${Math.round(b2.km / 1000)} ألف كم · موتور ${b2.engine}٪ · صاج ${b2.body}٪</span>
        <span>${b2.note}</span>
        <span><b style="color:#ffd166">${Math.round(price).toLocaleString('ar-EG')} جنيه</b> كاش · أو مقدم ${Math.round(b2.down).toLocaleString('ar-EG')} و${Math.round((price - b2.down) / b2.months).toLocaleString('ar-EG')} جنيه شهرياً ${b2.months} شهر</span>`;
      const row = document.createElement('div');
      row.className = 'itemBtns';
      const cash = document.createElement('button');
      cash.textContent = save.money >= price ? 'اشتري كاش' : 'مش كفاية للكاش';
      cash.disabled = owned || save.money < price;
      cash.onclick = () => buyBus(i, 'cash');
      const inst = document.createElement('button');
      inst.textContent = save.money >= b2.down ? 'قسط' : `مقدم ${Math.round(b2.down)}`;
      inst.disabled = owned || save.money < b2.down;
      inst.onclick = () => buyBus(i, 'installment');
      const hag = document.createElement('button');
      hag.textContent = b2.hagged ? 'فاصلت خلاص' : 'فاصل في السعر';
      hag.disabled = owned || !!b2.hagged;
      hag.onclick = () => {
        if (b2.hagged) return;
        b2.hagged = true;
        const cut = 0.06 + Math.random() * 0.05;
        b2.ask = Math.round((b2.price * (1 - cut)) / 500) * 500;
        toast(`نزل ${Math.round(cut * 100)}٪ — بقى ${b2.ask.toLocaleString('ar-EG')} جنيه`);
        openShop('buses');
      };
      row.appendChild(cash); row.appendChild(inst); row.appendChild(hag);
      if (owned) {
        const sell = document.createElement('button');
        sell.textContent = 'بيع عربيتك';
        sell.onclick = () => {
          const back = Math.round(price * 0.7);
          save.money += back; save.hasBus = false; save.bossMode = true; save.loan = null;
          writeSave(); updateHud(true); openShop('buses');
          toast(`بعت العربية بـ${back.toLocaleString('ar-EG')} جنيه`);
        };
        row.appendChild(sell);
      }
      el.appendChild(row);
      body.appendChild(el);
    });
    return;
  }
  if (tab === 'paint') {
    PAINTS.forEach((p, i) => {
      const el = document.createElement('div');
      el.className = 'item' + (save.paint === i ? ' owned' : '');
      el.innerHTML = `<b>${p.name}</b><span>${p.price === 0 ? 'مجاني' : p.price + ' جنيه'}</span>`;
      const b = document.createElement('button');
      b.textContent = save.paint === i ? 'متركب' : (save.money >= p.price ? 'اشتري' : 'مش كفاية');
      b.disabled = save.paint === i || save.money < p.price;
      b.onclick = () => {
        save.money -= p.price;
        save.paint = i;
        writeSave();
        applyPaint();
        openShop('paint');
        updateHud(true);
      };
      el.appendChild(b);
      body.appendChild(el);
    });
  } else {
    UPGRADES.forEach((u) => {
      const lvl = save.upg[u.key] || 0;
      const el = document.createElement('div');
      el.className = 'item' + (lvl >= u.max ? ' owned' : '');
      el.innerHTML = `<b>${u.name}</b><span>${u.desc} — مستوى ${lvl}/${u.max}</span>`;
      const b = document.createElement('button');
      b.textContent = lvl >= u.max ? 'وصل للأقصى' : (save.money >= u.price ? `اشتري (${u.price})` : 'مش كفاية');
      b.disabled = lvl >= u.max || save.money < u.price;
      b.onclick = () => {
        save.money -= u.price;
        save.upg[u.key] = lvl + 1;
        writeSave();
        applyUpgrades();
        openShop('up');
        updateHud(true);
      };
      el.appendChild(b);
      body.appendChild(el);
    });
  }
}

// ---------------------------------------------------------------------------
//  photographic cockpit frame (falls back to the 3D cockpit if the PNG is missing)
// ---------------------------------------------------------------------------
let cabReady = false;
const cabFrameEl = $('cabFrame');
const cabWheelEl = $('cabWheel');
if (cabFrameEl && cabWheelEl) {
  const frameImg = $('cabFrameImg');
  const markReady = () => { cabReady = true; console.log('cab frame ready'); };
  if (frameImg && frameImg.complete && frameImg.naturalWidth > 0) markReady();
  else if (frameImg) frameImg.addEventListener('load', markReady);
  const fail = () => { cabReady = false; console.warn('cab frame missing, using the 3D cockpit'); };
  if (frameImg) frameImg.addEventListener('error', fail);
  cabWheelEl.addEventListener('error', fail);
}
function updateCabFrame(steer, brake) {
  if (!cabReady || !cabFrameEl) return;
  const px = -steer * 3;
  const py = -brake * 1.2;
  cabFrameEl.style.transform = `translate(calc(-50% + ${px.toFixed(2)}px), ${py.toFixed(2)}px)`;
  if (cabWheelEl) cabWheelEl.style.transform = `rotate(${(-steer * 130).toFixed(1)}deg)`;
}

// ---------------------------------------------------------------------------
//  camera modes: chase / first-person cockpit / cinematic
// ---------------------------------------------------------------------------
let camMode = 0;
let lastPaxCount = -1;
const CAM_NAMES = ['برّا', 'الكابينة'];
let cockpit = null;
function gaugeTexture() {
  const cv = document.createElement('canvas');
  cv.width = 512; cv.height = 256;
  const c = cv.getContext('2d');
  c.fillStyle = '#0a0f14'; c.fillRect(0, 0, 512, 256);
  const dial = (cx, cy, r, max, label) => {
    c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2);
    c.fillStyle = '#0d1620'; c.fill();
    c.lineWidth = 5; c.strokeStyle = '#8fa6bd'; c.stroke();
    for (let i = 0; i <= max; i++) {
      const t = (i / max) * Math.PI * 1.5 + Math.PI * 0.75;
      const inner = i % 2 === 0 ? r * 0.72 : r * 0.82;
      c.beginPath();
      c.moveTo(cx + Math.cos(t) * inner, cy + Math.sin(t) * inner);
      c.lineTo(cx + Math.cos(t) * r * 0.94, cy + Math.sin(t) * r * 0.94);
      c.lineWidth = i % 2 === 0 ? 3.5 : 2;
      c.strokeStyle = i % 2 === 0 ? '#dce8f5' : '#7f93a8';
      c.stroke();
      if (i % 4 === 0) {
        c.fillStyle = '#cfe0f2';
        c.font = 'bold 20px system-ui, sans-serif';
        c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillText(String(Math.round((i / max) * label)), cx + Math.cos(t) * r * 0.58, cy + Math.sin(t) * r * 0.58);
      }
    }
    c.fillStyle = '#7f93a8'; c.font = 'bold 15px system-ui, sans-serif';
    c.textAlign = 'center'; c.fillText(label === 120 ? 'km/h' : 'x1000 rpm', cx, cy + r * 0.42);
  };
  dial(140, 128, 96, 12, 120);
  dial(372, 128, 96, 8, 8);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildCockpit() {
  // Built in real metres in camera space (eye at the origin, looking down -Z),
  // following the reference numbers: 38 cm wheel, 55 cm away, 20 deg toward the
  // driver; dash top 20 cm under the screen line; 70 cm tall screen; 8 cm pillars.
  const g = new THREE.Group();

  const headliner = new THREE.MeshStandardMaterial({ color: 0x8b8b84, roughness: .95 });
  const trim = new THREE.MeshStandardMaterial({ color: 0x4a4f55, roughness: .88, metalness: .05 });
  const soft = new THREE.MeshStandardMaterial({ color: 0x353a41, roughness: .95 });
  const hard = new THREE.MeshStandardMaterial({ color: 0x22272d, roughness: .55, metalness: .15 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0x9aa3ad, roughness: .35, metalness: .8 });
  const glass = new THREE.MeshPhysicalMaterial({
    color: 0x1d2a36, roughness: .08, metalness: .1, transparent: true, opacity: .42,
    envMapIntensity: 1.4, side: THREE.DoubleSide,
  });
  const screenMat = new THREE.MeshStandardMaterial({ color: 0x08131d, emissive: 0x2a86c8, emissiveIntensity: .8, roughness: .25 });
  const ventMat = new THREE.MeshStandardMaterial({ color: 0x14181d, roughness: .8 });

  const dashG = new THREE.Group();
  dashG.position.set(0, 0, -0.12);

  // ---- dash: top surface 20 cm below the screen line (screen line y = -0.05)
  const dashTopY = -0.30;
  const top = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.05, 0.52), soft);
  top.position.set(0, dashTopY, -0.90);
  dashG.add(top);
  const front = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.30, 0.06), trim);
  front.position.set(0, dashTopY - 0.16, -0.62);
  dashG.add(front);
  const lower = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.24, 0.10), hard);
  lower.position.set(0, dashTopY - 0.34, -0.65);
  dashG.add(lower);
  const cowl = new THREE.Mesh(new THREE.BoxGeometry(1.60, 0.07, 0.22), hard);
  cowl.position.set(0, -0.16, -1.10);
  dashG.add(cowl);

  // ---- binnacle: protrudes from the dash directly behind the wheel
  const binn = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.13, 0.20), hard);
  binn.position.set(-0.35, dashTopY + 0.085, -0.80);
  binn.rotation.x = -0.16;
  dashG.add(binn);
  const hood = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.03, 0.20), soft);
  hood.position.set(-0.35, dashTopY + 0.155, -0.80);
  hood.rotation.x = -0.16;
  dashG.add(hood);

  // printed cluster (two dials with ticks and numbers) + live needles
  const clusterTex = gaugeTexture();
  const cluster = new THREE.Mesh(new THREE.PlaneGeometry(0.30, 0.14),
    new THREE.MeshStandardMaterial({
      map: clusterTex, emissive: 0xffffff, emissiveMap: clusterTex, emissiveIntensity: 1.2,
      roughness: .35, metalness: 0,
    }));
  cluster.position.set(-0.35, dashTopY + 0.08, -0.686);
  cluster.rotation.x = -0.16;
  dashG.add(cluster);
  const needles = [];
  for (const dx of [-0.058, 0.047]) {
    const needle = new THREE.Mesh(new THREE.BoxGeometry(0.003, 0.045, 0.003),
      new THREE.MeshStandardMaterial({ color: 0xff6b4a, emissive: 0xff3b1a, emissiveIntensity: .9 }));
    needle.geometry.translate(0, 0.0225, 0);
    needle.position.set(-0.35 + dx, dashTopY + 0.048, -0.694);
    dashG.add(needle);
    needles.push(needle);
  }

  // ---- centre stack: vents, radio, and the passenger glovebox
  for (const dx of [-0.075, 0.075]) {
    const vent = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.062, 0.03), ventMat);
    vent.position.set(0.06 + dx, dashTopY + 0.05, -0.612);
    vent.rotation.x = -0.1;
    dashG.add(vent);
  }
  const radio = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.11, 0.02), screenMat);
  radio.position.set(0.06, dashTopY - 0.045, -0.610);
  dashG.add(radio);
  const radioFrame = new THREE.Mesh(new THREE.BoxGeometry(0.31, 0.15, 0.02), hard);
  radioFrame.position.set(0.06, dashTopY - 0.045, -0.616);
  dashG.add(radioFrame);
  const strip = new THREE.Mesh(new THREE.BoxGeometry(1.50, 0.014, 0.02), chrome);
  strip.position.set(0, dashTopY - 0.005, -0.611);
  dashG.add(strip);
  const glove = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.014, 0.02), chrome);
  glove.position.set(0.44, dashTopY - 0.10, -0.610);
  dashG.add(glove);

  // ---- steering wheel: 38 cm, 55 cm from the eye, 20 deg toward the driver
  const wheel = new THREE.Group();
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.019, 12, 34),
    new THREE.MeshStandardMaterial({ color: 0x14181c, roughness: .62 }));
  wheel.add(rim);
  const spokeMat = new THREE.MeshStandardMaterial({ color: 0x2b3239, roughness: .45, metalness: .45 });
  for (const a of [Math.PI / 2, Math.PI * 1.15, Math.PI * 1.85]) {
    const sp = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.028, 0.02), spokeMat);
    sp.position.set(Math.cos(a) * 0.09, Math.sin(a) * 0.09, 0);
    sp.rotation.z = a; wheel.add(sp);
  }
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.035, 16), spokeMat);
  hub.rotation.x = Math.PI / 2; wheel.add(hub);
  // the column is hidden inside the dash: only a stub behind the hub, never outside
  const stub = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.06, 10), hard);
  stub.rotation.x = Math.PI / 2; stub.position.set(0, 0, 0.035); wheel.add(stub);
  wheel.position.set(-0.35, -0.13, -0.60);
  wheel.rotation.x = 0.35;
  g.add(wheel);

  // ---- windscreen frame: 70 cm tall, 8 cm pillars leaning with the glass
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x8b8b84, roughness: .9 });
  const topRail = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.07, 0.10), frameMat);
  topRail.position.set(0, 0.50, -0.86);
  g.add(topRail);
  for (const sx of [-1, 1]) {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.74, 0.09), frameMat);
    pillar.position.set(sx * 0.74, 0.14, -0.97);
    pillar.rotation.x = 0.22;            // leans back with the windscreen
    pillar.rotation.z = sx * 0.03;
    g.add(pillar);
    const sideGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.50), glass);
    sideGlass.position.set(sx * 0.775, 0.02, -0.52);
    sideGlass.rotation.y = sx * Math.PI / 2;
    g.add(sideGlass);
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.50, 0.62), soft);
    door.position.set(sx * 0.795, -0.32, -0.50);
    g.add(door);
    const armrest = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.05, 0.30), trim);
    armrest.position.set(sx * 0.755, -0.16, -0.46);
    g.add(armrest);
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.50, 0.02, 0.16), headliner);
    visor.position.set(sx * 0.38, 0.44, -0.78);
    visor.rotation.x = 0.10;
    g.add(visor);
  }
  // wipers parked on the cowl
  for (const sx of [-0.30, 0.26]) {
    const wiper = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.012, 0.016),
      new THREE.MeshStandardMaterial({ color: 0x0d1014, roughness: .9 }));
    wiper.position.set(sx, -0.19, -1.13);
    wiper.rotation.z = sx > 0 ? -0.20 : 0.18;
    g.add(wiper);
  }
  // rear-view mirror on the header
  const mirrorArm = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.10, 6), hard);
  mirrorArm.position.set(0.02, 0.50, -0.86); mirrorArm.rotation.x = 0.4; g.add(mirrorArm);
  const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.07, 0.03), hard);
  mirror.position.set(0.02, 0.45, -0.84); g.add(mirror);
  const mirrorGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.19, 0.05),
    new THREE.MeshStandardMaterial({ color: 0x1a2632, roughness: .05, metalness: .9 }));
  mirrorGlass.position.set(0.02, 0.45, -0.823); g.add(mirrorGlass);

  g.add(dashG);
  g.userData.wheel = wheel;
  g.userData.needles = needles;
  return g;
}

function setCamMode(m) {
  camMode = ((m % 2) + 2) % 2;
  if (!cockpit) { cockpit = buildCockpit(); camera.add(cockpit); }
  if (camera.parent !== scene) scene.add(camera);
  const photo = camMode === 1 && cabReady;
  cockpit.visible = camMode === 1 && !photo;
  if (cabFrameEl) cabFrameEl.classList.toggle('on', photo);
  const hudEl = $('hud'); if (hudEl) hudEl.classList.toggle('photo', photo);
  if (van && van.group) van.group.visible = camMode !== 1;
  const btn = $('btnCam');
  if (btn) btn.textContent = camMode === 1 ? '🪟 جوا' : '🚐 برّا';
  if (started) toast(`كاميرا: ${CAM_NAMES[camMode]}`);
}
function applyPaint() {
  const c = PAINTS[save.paint] || PAINTS[0];
  if (van.setBodyColor) { van.setBodyColor(c.color); return; }
  van.group.traverse((o) => {
    if (o.isMesh && o.material && o.material.color && o.userData.body) {
      o.material.color.setHex(c.color);
    }
  });
}

function applyUpgrades() {
  CAR.maxTorque = 150 + (save.upg.engine || 0) * 22;
  if (pax) pax.capacity = 8 + (save.upg.cap || 0) * 2;
  CAR.maxBrake = 15000 + (save.upg.brake || 0) * 3500;
}

try { $('btnShop').addEventListener('click', () => openShop('paint')); } catch (e) {}
try { $('btnPauseShop').addEventListener('click', () => { $('pause').classList.add('hidden'); openShop('paint'); }); } catch (e) {}
$('shopClose').addEventListener('click', () => $('shop').classList.add('hidden'));
document.querySelectorAll('.tab').forEach((t) => t.addEventListener('click', () => renderShop(t.dataset.tab)));

$('btnAccount').addEventListener('click', () => {
  $('account').classList.remove('hidden');
  $('accMoney').textContent = Math.round(save.money);
  $('accTrips').textContent = save.trips;
});
$('accClose').addEventListener('click', () => $('account').classList.add('hidden'));
$('accReset').addEventListener('click', () => {
  save.money = 0; save.trips = 0; save.paint = 0; save.upg = { engine: 0, cap: 0, brake: 0 }; save.visited = [];
  writeSave();
  applyUpgrades(); applyPaint();
  $('accMoney').textContent = 0; $('accTrips').textContent = 0;
  updateHud(true);
});

// ---------------------------------------------------------------------------
//  start
// ---------------------------------------------------------------------------
document.querySelectorAll('.seg').forEach((b) => {
  b.addEventListener('click', () => {
    document.querySelectorAll('.seg').forEach((x) => x.classList.remove('active'));
    b.classList.add('active');
    save.mode = b.dataset.mode;
    settings.gearMode = b.dataset.mode;   // remember the choice across sessions
    try { saveSettings(); } catch (e) {}
    writeSave();
  });
});

let paused = false;
let started = false;
function setPaused(v) {
  paused = v;
  $('pause').classList.toggle('hidden', !v);
  running = !v && started;
  if (v) { input.throttle = 0; input.brake = 0; input.clutch = 0; }
}
$('btnPause').addEventListener('click', () => { setPaused(true); try { dailyPaint(); } catch (e) {} });
$('btnResume').addEventListener('click', () => setPaused(false));
$('btnEat').addEventListener('click', () => {
  if (save.money < 20) { toast('مفيش فلوس كفاية — ٢٠ جنيه'); return; }
  save.money -= 20;
  save.hunger = Math.min(100, save.hunger + 42);
  save.energy = Math.min(100, save.energy + 6);
  writeSave();
  updateHud(true);
  if (packSnd) packSnd.play('door', { volume: 0.35 });
  toast('أكلنا فول وطعمية — الجوع قل');
});
$('btnSleep').addEventListener('click', () => {
  save.energy = 100;
  save.hunger = Math.max(0, save.hunger - 12);
  save.sleep = (save.sleep || 0) + 1;
  writeSave();
  updateHud(true);
  $('pause').classList.add('hidden');
  showDaySummary();
});
$('btnQuit').addEventListener('click', () => {
  setPaused(false);
  started = false;
  running = false;
  $('hud').classList.add('hidden');
  $('start').classList.remove('hidden');
});
const JOBS = [
  { id: 'cafe', name: 'قهوة بلدي', desc: 'شيفت ٦ ساعات', wage: 140, need: 0 },
  { id: 'shop', name: 'محل بقالة', desc: 'شيفت ٧ ساعات', wage: 165, need: 10 },
  { id: 'garage', name: 'جراج سيارات', desc: 'شيفت ٦ ساعات', wage: 180, need: 20 },
  { id: 'mech', name: 'ورشة ميكانيكا', desc: 'شيفت ٨ ساعات', wage: 220, need: 35 },
  { id: 'delivery', name: 'توصيل طلبات', desc: 'شيفت ٥ ساعات', wage: 130, need: 0 },
];

let shiftJob = null;
let shiftP = 0;
let shifting = false;

function renderJobs() {
  const list = $('jobList');
  list.innerHTML = '';
  $('careerMoney').textContent = Math.round(save.money);
  for (const j of JOBS) {
    const ok = save.rep >= j.need;
    const el = document.createElement('div');
    el.className = 'job';
    el.innerHTML = `<div><b>${j.name}</b><span>${j.desc} · ${j.wage} جنيه</span></div>`;
    const b = document.createElement('button');
    b.textContent = ok ? 'قدّم' : `محتاج سمعة ${j.need}`;
    b.disabled = !ok;
    b.onclick = () => startShift(j);
    el.appendChild(b);
    list.appendChild(el);
  }
}

function startShift(job) {
  shiftJob = job;
  shiftP = 0;
  shifting = false;
  $('shiftBox').classList.remove('hidden');
  $('shiftTitle').textContent = job.name;
  $('shiftFill').style.width = '0%';
  $('shiftWork').textContent = 'اشتغل';
}

function finishShift() {
  if (!shiftJob) return;
  const bonus = Math.round(shiftJob.wage * (save.rep / 200));
  save.money += shiftJob.wage + bonus;
  save.shifts += 1;
  save.rep = Math.min(100, save.rep + 4);
  save.day += 1;
  writeSave();
  updateHud(true);
  toast(`خلصت الشيفت — ${shiftJob.wage + bonus} جنيه`);
  shiftJob = null;
  shifting = false;
  $('shiftBox').classList.add('hidden');
  renderJobs();
}

function openCareer() {
  renderJobs();
  $('shiftBox').classList.add('hidden');
  $('career').classList.remove('hidden');
}

$('careerClose').addEventListener('click', () => $('career').classList.add('hidden'));
const shiftBtn = $('shiftWork');
shiftBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); if (shiftJob) shifting = true; });
shiftBtn.addEventListener('pointerup', () => { shifting = false; });
shiftBtn.addEventListener('pointercancel', () => { shifting = false; });

$('btnGarageMenu').addEventListener('click', () => openShop('paint'));
$('btnSettingsMenu').addEventListener('click', () => $('settings').classList.remove('hidden'));
$('btnPauseSettings').addEventListener('click', () => $('settings').classList.remove('hidden'));
$('setClose').addEventListener('click', () => { saveSettings(); $('settings').classList.add('hidden'); });
$('setQuit').addEventListener('click', () => {
  saveSettings();
  $('settings').classList.add('hidden');
  setPaused(false);
  started = false; running = false;
  $('hud').classList.add('hidden');
  $('start').classList.remove('hidden');
});
$('setSave').addEventListener('click', () => { saveSettings(); writeSave(); toast('اتحفظ'); });
document.querySelectorAll('#setQuality button').forEach((b) => b.addEventListener('click', () => {
  settings.quality = b.dataset.q;
  document.querySelectorAll('#setQuality button').forEach((x) => x.classList.toggle('active', x === b));
  saveSettings(); applySettings();
}));
document.querySelectorAll('#setGearMode button').forEach((b) => b.addEventListener('click', () => {
  settings.gearMode = b.dataset.m;
  document.querySelectorAll('#setGearMode button').forEach((x) => x.classList.toggle('active', x === b));
  document.querySelectorAll('.seg').forEach((x) => x.classList.toggle('active', x.dataset.mode === settings.gearMode));
  saveSettings(); applySettings();
  $('btnClutch').classList.toggle('hidden', input.auto);
  shifter.classList.toggle('hidden', input.auto);
}));
document.querySelectorAll('#setHand button').forEach((b) => b.addEventListener('click', () => {
  settings.hand = b.dataset.h;
  document.querySelectorAll('#setHand button').forEach((x) => x.classList.toggle('active', x === b));
  saveSettings(); applySettings();
}));
document.querySelectorAll('#setDiff button').forEach((b) => b.addEventListener('click', () => {
  settings.diff = b.dataset.d;
  document.querySelectorAll('#setDiff button').forEach((x) => x.classList.toggle('active', x === b));
  saveSettings(); applySettings();
}));
for (const [id, key] of [['setFog', 'fog'], ['setView', 'view'], ['setTraffic', 'traffic'], ['setPeds', 'peds'],
  ['setSteer', 'steer'], ['setClutch', 'clutch'], ['setShake', 'shake'], ['setMapSens', 'mapSens'], ['setMusic', 'music'],
  ['setSfx', 'sfx'], ['setEngine', 'engine']]) {
  const el = $(id);
  if (!el) continue;
  el.value = settings[key];
  el.addEventListener('input', () => { settings[key] = Number(el.value); applySettings(); });
  el.addEventListener('change', saveSettings);
}
document.querySelectorAll('#setHand button').forEach((x) => x.classList.toggle('active', x.dataset.h === (settings.hand || 'right')));
document.body.classList.toggle('hand-left', settings.hand === 'left');
$('setShadows').checked = settings.shadows;
$('setShadows').addEventListener('change', (e) => { settings.shadows = e.target.checked; saveSettings(); applySettings(); });
const pm = $('setPaxMarker');
if (pm) { pm.checked = settings.paxMarker !== false; pm.addEventListener('change', (e) => { settings.paxMarker = e.target.checked; saveSettings(); }); }
$('setFps').checked = settings.fps;
$('setFps').addEventListener('change', (e) => { settings.fps = e.target.checked; saveSettings(); applySettings(); });

// ---- sound: mute button + the minibus radio
function setMuteUI() {
  const b = $('btnMute');
  if (b) { b.textContent = settings.muted ? '🔇' : '🔊'; b.classList.toggle('off', !!settings.muted); }
  const sw = $('setMute');
  if (sw) sw.checked = !!settings.muted;
}
function toggleMute() { settings.muted = !settings.muted; applySettings(); saveSettings(); setMuteUI(); }
$('btnMute').addEventListener('click', toggleMute);
setMuteUI();
$('setMute').checked = !!settings.muted;
$('setMute').addEventListener('change', (e) => { settings.muted = e.target.checked; applySettings(); saveSettings(); setMuteUI(); });
$('setRadio').checked = !!settings.radio;
$('setRadio').addEventListener('change', async (e) => {
  settings.radio = e.target.checked;
  saveSettings();
  if (!packSnd) return;
  try {
    if (settings.radio) {
      await packSnd.load(['music']);
      const r = packSnd.makeRadio();
      if (r) { r.setVolume(packSnd.vol.radio * (settings.muted ? 0 : 1)); r.start(); }
    } else if (packSnd.radio) packSnd.radio.stop();
  } catch (err) { console.warn('radio failed', err && err.message); }
});


$('btnZero').addEventListener('click', () => {
  save.hasBus = false;
  save.money = 250;
  writeSave();
  $('start').classList.add('hidden');
  openCareer();
});
$('btnPlay').addEventListener('click', () => {
  if (!van || !car) { toast('لسه بنجهّز العربية… ثانية واحدة'); return; }

  if (!window.__nearReady) {
    // never drop the player into empty ground: show the street being built
    $('start').classList.add('hidden');
    $('loading').classList.remove('hidden');
    ldMsg.textContent = 'ببني الشارع…';
    ldFill.style.width = '30%';
    const t0 = performance.now();
    const waitNear = () => {
      ldFill.style.width = Math.min(95, 30 + (performance.now() - t0) / 60) + '%';
      const drawing = !!(window.__renderer && window.__renderer.info.render.triangles > 1000);
      const streetUp = window.__nearReady && drawing && (window.__facadeRecs || []).length > 40;
      if (streetUp || performance.now() - t0 > 28000) {
        ldFill.style.width = '100%';
        $('loading').classList.add('hidden');
        startDrive();
        try { buildLandmarks(); } catch (e) { console.warn('landmarks', e); }
        try { buildCorniche(); } catch (e) { console.warn('corniche', e); }
        (async () => {
          for (let i = 0; i < 30; i++) {
            if (window.__home) { try { buildShowroom(); } catch (e) { console.warn('showroom', e); } return; }
            await new Promise((r) => setTimeout(r, 500));
          }
        })();
        try { const r = mergeStaticBlocks(scene); console.log('merged', JSON.stringify(r)); } catch (e) { console.warn('merge skipped', e); }
      } else setTimeout(waitNear, 80);
    };
    waitNear();
    return;
  }
  startDrive();
});

function buildRoadGraph() {
  const segs = [];
  for (const r of (mapData.roads || [])) {
    if (!r.p || r.p.length < 2) continue;
    for (let i = 0; i < r.p.length - 1; i++) {
      const a = r.p[i], b = r.p[i + 1];
      const dx = b[0] - a[0], dz = b[1] - a[1];
      const L2 = dx * dx + dz * dz;
      if (L2 < 25) continue;
      segs.push({ ax: a[0], az: a[1], bx: b[0], bz: b[1], dx, dz, L2, L: Math.sqrt(L2), w: r.w || 8 });
    }
  }
  const node = new Map();
  const kOf = (x, z) => Math.round(x / 7) + ',' + Math.round(z / 7);
  for (let i = 0; i < segs.length; i++) {
    for (const [x, z] of [[segs[i].ax, segs[i].az], [segs[i].bx, segs[i].bz]]) {
      const k = kOf(x, z);
      let a = node.get(k);
      if (!a) { a = []; node.set(k, a); }
      a.push(i);
    }
  }
  return { segs, node, kOf };
}

function followStreet(car, dt) {
  if (!window.__rg) window.__rg = buildRoadGraph();
  const rg = window.__rg;
  const segs = rg.segs;
  const px = car.pos.x, pz = car.pos.z;
  const proj = (s) => {
    let t = ((px - s.ax) * s.dx + (pz - s.az) * s.dz) / s.L2;
    const tc = t < 0 ? 0 : t > 1 ? 1 : t;
    const qx = s.ax + s.dx * tc, qz = s.az + s.dz * tc;
    return { t, d: Math.hypot(px - qx, pz - qz), qx, qz };
  };
  let cur = window.__curSeg;
  let best = null, bestD = 1e9;
  if (cur != null) {
    const p = proj(segs[cur]);
    if (p.d < 16) best = { i: cur, ...p };
  }
  if (!best) {
    for (let i = 0; i < segs.length; i++) {
      const p = proj(segs[i]);
      if (p.d < bestD) { bestD = p.d; best = { i, ...p }; }
    }
  }
  if (!best || best.d > 26) return;
  let s = segs[best.i];
  // at the end of a segment: take the connected one that continues straightest
  if (best.t > 0.88) {
    const endKey = rg.kOf(s.bx, s.bz);
    const cands = (rg.node.get(endKey) || []).filter((k) => k !== best.i);
    let pick = null, pickScore = -2;
    const hx = s.dx / s.L, hz = s.dz / s.L;
    for (const k of cands) {
      const o = segs[k];
      let ux = o.dx / o.L, uz = o.dz / o.L;
      if (ux * hx + uz * hz < 0) { ux = -ux; uz = -uz; }
      const score = ux * hx + uz * hz;
      if (score > pickScore) { pickScore = score; pick = k; }
    }
    if (pick != null && pickScore > 0.15) {
      best.i = pick; s = segs[pick];
      const p2 = proj(s);
      best.t = p2.t; best.qx = p2.qx; best.qz = p2.qz;
    }
  }
  window.__curSeg = best.i;
  // aim 12 m ahead along the street
  const ahead = Math.min(s.L, Math.max(8, best.t * s.L + 18));
  const tx = s.ax + (s.dx / s.L) * ahead;
  const tz = s.az + (s.dz / s.L) * ahead;
  let want = Math.atan2(tx - px, tz - pz);
  let diff = want - car.heading;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  // a real driver lifts off for a turn: no more ploughing into the corner wall
  if (Math.abs(diff) > 0.45) car.speed = Math.min(car.speed, 5.5);
  const rate = Math.min(1, dt * (2.4 + Math.abs(car.speed) * 0.12));
  car.heading += diff * rate;
  // and pull back to the carriageway centre
  const offx = px - best.qx, offz = pz - best.qz;
  const off = Math.hypot(offx, offz);
  if (off > 0.8) {
    const pull = Math.min(2.2, (off - 0.8) * Math.min(1, dt * 8));
    car.pos.x -= (offx / off) * pull;
    car.pos.z -= (offz / off) * pull;
  }
  // hard rail: the van never leaves the carriageway under the assist, so it can
  // never end up nose-first inside a facade
  const off2x = car.pos.x - best.qx, off2z = car.pos.z - best.qz;
  const off2 = Math.hypot(off2x, off2z);
  if (off2 > 2.6) {
    car.pos.x = best.qx + (off2x / off2) * 2.6;
    car.pos.z = best.qz + (off2z / off2) * 2.6;
  }
}

function relocateSpawn(spots) {
  const cands = window.__cands || [];
  if (!cands.length || !spots.length || !car) return;
  const clearAt = (x, z, m) => {
    for (const s of spots) if (Math.hypot(s.x - x, s.z - z) < (s.r + m)) return false;
    return true;
  };
  for (const c of cands) {
    if (!clearAt(c.x, c.z, 1.6)) continue;
    // the menu camera sits 9 m behind: that spot must be clear too
    const bx = c.x - Math.sin(c.h) * 9, bz = c.z - Math.cos(c.h) * 9;
    if (!clearAt(bx, bz, 1.6)) continue;
    // buildings on both sides of the street, within 35 m
    const lx = Math.cos(c.h), lz = -Math.sin(c.h);
    let left = 0, right = 0;
    for (const s of spots) {
      const dx = s.x - c.x, dz = s.z - c.z;
      if (Math.abs(dx) > 45 || Math.abs(dz) > 45) continue;
      const side = dx * lx + dz * lz;
      const fwd = dx * Math.sin(c.h) + dz * Math.cos(c.h);
      if (Math.abs(fwd) > 35) continue;
      if (side > 3) left++; else if (side < -3) right++;
    }
    if (left < 1 || right < 1) continue;
    car.pos.x = c.x; car.pos.z = c.z; car.heading = c.h;
    van.group.position.set(c.x, 0, c.z);
    van.group.rotation.y = c.h;
    camera.position.set(c.x - Math.sin(c.h) * 7, 3.2, c.z - Math.cos(c.h) * 7);
    camera.lookAt(c.x, 1.6, c.z);
    window.__spawnInfo = { x: Math.round(c.x), z: Math.round(c.z), left: left, right: right, verified: true };
    console.log('spawn verified', JSON.stringify(window.__spawnInfo));
    return;
  }
  console.warn('no verified spawn found, keeping', JSON.stringify(window.__spawnInfo || null));
}

function startDrive() {
  if (started) return;
  started = true;
  if (!miniBase) { try { buildMinimapBase(); } catch (e) { console.warn('minimap retry failed', e && e.message); } }
  setTimeout(() => { if (!miniBase) { try { buildMinimapBase(); } catch (e) {} } }, 1500);
  $('start').classList.add('hidden');
  $('hud').classList.remove('hidden');
  input.auto = save.mode !== 'manual';
  $('btnClutch').classList.toggle('hidden', input.auto);
  shifter.classList.toggle('hidden', input.auto);
  applyUpgrades();
  applyPaint();
  if (input.auto) setGearAuto(1);
  car.grace = 4;
  if (!car.stalled && save.fuel > 0.5 && !car.engineOn && typeof startEngine === 'function') {
    try { startEngine(car); } catch (e) {}
  }
  initAudio();
  if (actx && actx.state === 'suspended') actx.resume();
  running = true;
  try {
    if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {});
    if (screen.orientation && screen.orientation.lock) screen.orientation.lock('landscape').catch(() => {});
  } catch (e) { /* ignore */ }
  setCamMode(0);   // the game opens from outside, behind the van
  toast('يالا بينا… على فين يا باشا؟');
}


// --- R: reverse in automatic. Tapping it while rolling just brings the van to a stop
function toggleReverse() {
  if (!car) return;
  if (!reverseMode) {
    if (Math.abs(car.speed) > 1.2) { toast('اقف الأول قبل ما ترجع لورا'); return; }
    reverseMode = true;
    setGearAuto(-1);
    toast('رجوع — R');
  } else {
    reverseMode = false;
    setGearAuto(1);
    toast('رجعت لـ D');
  }
  const b2 = document.getElementById('btnRev');
  if (b2) b2.classList.toggle('on', reverseMode);
}
function setGearAuto(g) {
  input.gear = g;
  document.querySelectorAll('.slot').forEach((s) => s.classList.toggle('active', Number(s.dataset.gear) === g));
}

// ---------------------------------------------------------------------------
//  collisions
// ---------------------------------------------------------------------------
function hitsBuilding(x, z) {
  // collision is off for now: the rebuilt district's boxes do not match the
  // new street layout and were freezing the van at the spawn point
  if (DISTRICT_C) return false;
  const gx = Math.floor(x / 40), gz = Math.floor(z / 40);
  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) {
      const arr = bIndex.get(`${gx + dx}_${gz + dz}`);
      if (!arr) continue;
      for (const b of arr) {
        // the kit district replaced these OSM footprints with its own buildings,
        // and their boxes overlap the rebuilt street: no collision there
        const bcx = (b.x0 + b.x1) / 2, bcz = (b.z0 + b.z1) / 2;
        if (Math.hypot(bcx - DISTRICT_C.x, bcz - DISTRICT_C.z) < 255) continue;
        if (x > b.x0 + 1.1 && x < b.x1 - 1.1 && z > b.z0 + 1.1 && z < b.z1 - 1.1) return true;
      }
    }
  }
  return false;
}

// ---------------------------------------------------------------------------
//  main loop
// ---------------------------------------------------------------------------
let lastT = performance.now();
let tAcc = 0;
let fpsAcc = 0, fpsCount = 0, fpsShown = 0;
const fpsEl = $('fps');
if (fpsEl && location.search.includes('fps')) fpsEl.classList.remove('hidden');

window.__tPage = Math.round(performance.now());
function frame(now) {
  const dtRaw = (now - lastT) / 1000;
  lastT = now;
  const dt = Math.min(0.12, dtRaw);
  window.__simT = (window.__simT || 0) + Math.min(1, dtRaw);
  // --- auto quality: if the device cannot hold ~24 fps, drop one notch (once)
  {
    window.__fpsAcc = (window.__fpsAcc || 0) + 1;
    window.__fpsT = (window.__fpsT || 0) + dtRaw;
    if (window.__fpsT > 2.5) {
      const fps = window.__fpsAcc / window.__fpsT;
      window.__fpsNow = Math.round(fps);
      window.__fpsAcc = 0; window.__fpsT = 0;
      if (fps < 24 && !window.__qDropped) {
        window.__qDropped = true;
        if (settings.quality === 'high') { settings.quality = 'med'; saveSettings(); applyQuality('med'); toast('خفّفنا الجرافيك عشان السرعة'); }
        else if (settings.quality === 'med') { settings.quality = 'low'; saveSettings(); applyQuality('low'); toast('خفّفنا الجرافيك عشان السرعة'); }
      }
    }
  }
  tAcc += dt;
  try { radarTick(dt); } catch (e) {}
  try { lightTick(dt); } catch (e) {}
  try { policeTick(dt); } catch (e) {}
  if (window.__cast && window.__cast.update) { try { window.__cast.update(dt, car); } catch (e) {} }
  // hunger and tiredness creep up while the day goes on
  if (running) {
    save.hunger = Math.max(0, save.hunger - dt * 0.16);
    save.energy = Math.max(0, save.energy - dt * (0.09 + Math.abs((car && car.speed) || 0) * 0.004));
  }

  if (running && car) {
    if (!window.__tPlay) window.__tPlay = Math.round(performance.now());
    // --- input
    readInputs();
    if (wheelDrag) {
      input.steer = clamp((wheelAngle / MAX_ROT) * (settings.steer / 100) * 1.35, -1, 1);
    } else if (input.keySteer) {
      wheelAngle = lerp(wheelAngle, input.keySteer * MAX_ROT, Math.min(1, dt * 6));
      input.steer = clamp(input.keySteer, -1, 1);
    } else {
      wheelAngle = lerp(wheelAngle, 0, Math.min(1, dt * 7));
      input.steer = 0;
    }
    wheelInner.style.transform = `rotate(${wheelAngle}rad)`;

    // --- automatic gearbox
    if (input.auto) {
      const v = Math.abs(car.speed);
      let g = 1;
      if (v > 22) g = 5; else if (v > 16) g = 4; else if (v > 10) g = 3; else if (v > 4.5) g = 2;
      // reverse only after the van has actually stopped, like a real automatic
      if (reverseMode) {
        // neutral until the van is really stopped, then R
        if (car.speed > 0.2) { car.speed = Math.max(0, car.speed - 7 * dt); g = 0; }
        else g = -1;
      } else if (car.speed < -0.5) {
        g = -1;
      }
      if (g !== input.gear) setGearAuto(g);
      input.clutch = 0;
      car.auto = true;
    } else {
      car.auto = false;
    }

    if (reverseMode && car.speed > 1.5) { reverseMode = false; const b3 = document.getElementById('btnRev'); if (b3) b3.classList.remove('on'); }
    // reverse is capped: a minibus backs up slowly
    if (reverseMode && car.speed < -3.2) car.speed = -3.2;
    // --- physics
    const spBefore = car.speed;
    stepCar(car, {
      throttle: input.throttle, brake: input.brake, clutch: input.clutch,
      steerInput: input.steer, gear: input.gear, auto: input.auto,
    }, dt);
    car.speed = spBefore;

    // --- street follow: with no steering input the van follows the road network,
    //     turning at junctions so it always drives down a street, never into a block
    if (input.throttle > 0.1 && Math.abs(input.steer) < 0.04 && !car.stalled && !car.outOfFuel) {
      // auto-steer disabled: pressing the throttle alone must go straight
      if (false) try { followStreet(car, dt); } catch (e) {}
    }

    const prevX = car.pos.x, prevZ = car.pos.z;

    // --- engine + motion for the player's van (explicit model):
    //     a = throttle * 2.9 * (1 - v/60km/h)  ->  0-30 km/h in ~4 s, top 60
    if (!car.stalled && !car.outOfFuel && input.gear !== 0) {
      // integrate in fixed 1/60 s substeps over the REAL elapsed time, so a slow
      // frame rate never slows the van down (3 fps still covers 5 s in 5 s)
      const VMAX = 16.7;
      let remaining = Math.min(1.0, dtRaw);
      while (remaining > 0) {
        const h = Math.min(1 / 60, remaining);
        remaining -= h;
        const v2 = Math.abs(car.speed);
        const back = reverseMode && input.auto;
        const cap = back ? 3.2 : VMAX;
        if (input.throttle > 0.05 && v2 < cap) {
          const dir = back ? -1 : Math.sign(car.speed || 1);
          car.speed += dir * input.throttle * 3.2 * (1 - v2 / cap) * h;
        }
        if (input.brake > 0.05) {
          const nb = Math.abs(car.speed) - input.brake * 9 * h;
          car.speed = nb > 0 ? Math.sign(car.speed) * nb : 0;
        } else if (input.throttle <= 0.05 && Math.abs(car.speed) > 0) {
          const nc = Math.abs(car.speed) - 1.1 * h;
          car.speed = nc > 0 ? Math.sign(car.speed) * nc : 0;
        }
        if (Math.abs(car.speed) > VMAX) car.speed = Math.sign(car.speed) * VMAX;
        car.pos.x += Math.sin(car.heading) * car.speed * h;
        car.pos.z += Math.cos(car.heading) * car.speed * h;
      }
    }
    if (running && performance.now() - (window.__lastLog || 0) > 1000) {
      window.__lastLog = performance.now();
      console.log('DRIVE', JSON.stringify({ thr: +input.throttle.toFixed(2), brk: +input.brake.toFixed(2),
        gear: car.gear, rpm: Math.round(car.rpm), kmh: +(Math.abs(car.speed) * 3.6).toFixed(1),
        clutch: +(car.clutch || 0).toFixed(2), dt: +dtRaw.toFixed(3), x: Math.round(car.pos.x), z: Math.round(car.pos.z),
        fuel: +save.fuel.toFixed(1), oof: !!car.outOfFuel, st: !!car.stalled }));
    }

    // --- collision with the district blocks (body test, blocks the move)
    blockBuildings(car, prevX, prevZ);

    // --- the quarter edge is a wall: the player never drives out into bare land
    if (window.__dz) {
      const dz0 = window.__dz;
      const cx2 = clamp(car.pos.x, dz0.x - dz0.half, dz0.x + dz0.half);
      const cz2 = clamp(car.pos.z, dz0.z - dz0.half, dz0.z + dz0.half);
      if (cx2 !== car.pos.x || cz2 !== car.pos.z) { car.pos.x = cx2; car.pos.z = cz2; car.speed *= 0.4; }
    }

    // --- collision
    if (hitsBuilding(car.pos.x, car.pos.z)) {
      car.pos.x -= Math.sin(car.heading) * car.speed * dt * 1.4;
      car.pos.z -= Math.cos(car.heading) * car.speed * dt * 1.4;
      if (Math.abs(car.speed) > 4) { shake = 0.25; toast('خد بالك!'); }
      car.speed *= -0.15;
    }
    // --- stuck? offer to put the van back on the nearest street
    if (running && input.throttle > 0.2) {
      const lp = window.__lastPos || { x: car.pos.x, z: car.pos.z, t: performance.now() };
      if (Math.hypot(car.pos.x - lp.x, car.pos.z - lp.z) > 1.5) { window.__lastPos = { x: car.pos.x, z: car.pos.z, t: performance.now() }; window.__stuckT = 0; }
      else { window.__stuckT = (performance.now() - lp.t) / 1000; }
    } else { window.__stuckT = 0; window.__lastPos = null; }
    const stBtn = document.getElementById('btnStreet');
    if (stBtn) {
      if ((window.__stuckT || 0) > 3) stBtn.classList.remove('hidden');
      else stBtn.classList.add('hidden');
    }

    // keep inside the map
    car.pos.x = clamp(car.pos.x, CLIP.x0 + 20, CLIP.x1 - 20);
    car.pos.z = clamp(car.pos.z, CLIP.z0 + 20, CLIP.z1 - 20);

    // --- fuel
    // a full 45 L tank lasts about 40-60 minutes: idle sips, throttle and speed drink
    const burn = (0.22 + Math.abs(input.throttle) * 1.35 + Math.abs(car.speed) * 0.075) * 0.008 * dt;
    save.fuel = Math.max(0, save.fuel - burn);
    if (save.fuel <= 0.02 && !car.outOfFuel) {
      car.outOfFuel = true;
      running = false;
      input.throttle = 0;
      $('noFuel').classList.remove('hidden');
      toast('خلص البنزين! افتح التابلت وهات بنزين');
    }
    if (save.fuel > 1) car.outOfFuel = false;
    // nearest station
    let ns = null, nd = 1e9;
    for (const st of fuelStations) {
      const d = Math.hypot(st.x - car.pos.x, st.z - car.pos.z);
      if (d < nd) { nd = d; ns = st; }
    }
    const wasAt = atStation;
    atStation = (nd < 26 && Math.abs(car.speed) < 3) ? ns : null;
    if (atStation && !wasAt && save.fuel < save.tankMax - 2 && $('fuelPanel').classList.contains('hidden')) {
      openFuelPanel(false);
    }

    // --- suspension: the body sits on springs, not on the road. It bobs over the
    //     patched tarmac, dives when you brake and squats when you open the throttle.
    if (!window.__sus) window.__sus = { y: 0, vy: 0, p: 0, vp: 0, d: 0, pv: 0, bump: 0 };
    const sus = window.__sus;
    {
      // a fixed short step keeps the springs stable even when a frame takes a second
      const sdt = Math.min(1 / 30, Math.max(1 / 240, dtRaw));
      const acc = (car.speed - sus.pv) / Math.max(1e-3, dtRaw);
      sus.pv = car.speed;
      const spd = Math.abs(car.speed);
      sus.d += spd * dtRaw;
      // rough asphalt: two out-of-phase ripples, so the bounce never repeats on a beat
      const rough = Math.sin(sus.d * 2.6) * 0.6 + Math.sin(sus.d * 6.1 + 1.7) * 0.4;
      const amp = Math.min(1, spd / 9) * 0.02;
      sus.vy += (-95 * sus.y - 12 * sus.vy) * sdt + rough * amp * 90 * sdt;
      sus.y += sus.vy * sdt;
      if (sus.y > 0.11) { sus.y = 0.11; sus.vy = 0; }
      if (sus.y < -0.09) { sus.y = -0.09; sus.vy = 0; }
      // nose dives under braking, lifts under power, and rides the same ripples
      const wantP = clamp(acc * 0.0075, -0.055, 0.038) + rough * amp * 0.9;
      sus.vp += (-70 * (sus.p - wantP) - 13 * sus.vp) * sdt;
      sus.vp = clamp(sus.vp, -1.2, 1.2);
      sus.p = clamp(sus.p + sus.vp * sdt, -0.09, 0.09);
      sus.bump = rough * Math.min(1, spd / 10);
    }

    // --- visuals
    van.group.position.set(car.pos.x, sus.y, car.pos.z);
    van.group.rotation.y = car.heading;
    van.group.rotation.z = -(car.roll || 0) + sus.bump * 0.0045;
    van.group.rotation.x = (car.pitch || 0) + sus.p;
    if (van.setSpin) van.setSpin(car.wheelSpin);
    else for (const w of van.wheels) w.rotation.x = car.wheelSpin;
    if (van.setSteer) van.setSteer(input.steer * 0.5);
    const braking = input.brake > 0.1 || (car.speed > 0.2 && input.throttle < 0.05);
    if (van.setBrake) van.setBrake(braking);
    else for (const b of van.brakeLights) b.material.color.setHex(braking ? 0xff3b30 : 0x6b1414);

    // --- camera
    if (window.__fog0 && !window.__topH) { scene.fog = window.__fog0; window.__fog0 = null; }
    if (window.__topH) {
      if (!window.__fog0) window.__fog0 = scene.fog;
      scene.fog = null;
      if (cabFrameEl) cabFrameEl.classList.remove('on');
      camera.fov = 55; camera.updateProjectionMatrix();
      camera.position.set(car.pos.x, window.__topH, car.pos.z + 0.5);
      camera.lookAt(car.pos.x, 0, car.pos.z);
      if (world && world.sky) world.sky.position.copy(camera.position);
      renderScene();
      requestAnimationFrame(frame);
      return;
    }
    const fx = Math.sin(car.heading), fz = Math.cos(car.heading);
    const rx = Math.cos(car.heading), rz = -Math.sin(car.heading);
    if (camMode === 1) {
      if (Math.abs(camera.fov - 58) > 0.01) { camera.fov = 58; camera.updateProjectionMatrix(); }
      const jitter = (Math.abs(car.speed) * 0.004 + (car.rpm > 1400 ? 0.006 : 0.002)) * (0.4 + settings.shake / 100);
      const eye = new THREE.Vector3(
        car.pos.x + fx * 0.22 - rx * 0.40 + (Math.random() - 0.5) * jitter,
        1.66 + (car.pitch || 0) * 0.5 + (Math.random() - 0.5) * jitter,
        car.pos.z + fz * 0.22 - rz * 0.40 + (Math.random() - 0.5) * jitter,
      );
      camera.position.lerp(eye, 1 - Math.exp(-dt * 18));
      const lookFP = new THREE.Vector3(car.pos.x + fx * 20, 1.02 + (car.pitch || 0) * 6, car.pos.z + fz * 20);
      camera.lookAt(lookFP);
      camera.rotation.z += -(car.roll || 0) * 0.6;
      for (const b of districtBills) {
        const dd = Math.hypot(b.root.position.x - car.pos.x, b.root.position.z - car.pos.z);
        b.root.visible = dd < 115;
        if (dd < 115) b.update(camera);
      }
      for (const c of cabinSeats.children) if (c.userData.bill) c.userData.bill.update(camera);
      if (engineSnd) engineSnd.setSpeed(Math.abs(car.speed) * 3.6);
      if (packSnd && packSnd.engine) packSnd.engine.setSpeed(Math.abs(car.speed) * 3.6);
      if (cabReady) updateCabFrame(input.steer || 0, input.brake || 0);
      if (cockpit) {
        cockpit.userData.wheel.rotation.z = -input.steer * 2.6;
        const nd = cockpit.userData.needles;
        if (nd) {
          const kmh = Math.abs(car.speed) * 3.6;
          nd[0].rotation.z = -(Math.min(kmh, 120) / 120) * 2.2 + 1.1;
          nd[1].rotation.z = -(Math.min(car.rpm || 800, 6000) / 6000) * 2.2 + 1.1;
        }
        cockpit.rotation.z = (car.roll || 0) * 0.25;
      }
    } else if (!window.__camFree) {
      // third person behind the van: ~5.5 m back, ~2 m up, easing into every turn
      if (Math.abs(camera.fov - 62) > 0.01) { camera.fov = 62; camera.updateProjectionMatrix(); }
      if (window.__camYaw === undefined || window.__camYaw === null) window.__camYaw = car.heading;
      let dy = car.heading - window.__camYaw;
      while (dy > Math.PI) dy -= Math.PI * 2;
      while (dy < -Math.PI) dy += Math.PI * 2;
      window.__camYaw += dy * Math.min(1, dt * 3.0);
      const cfx = Math.sin(window.__camYaw), cfz = Math.cos(window.__camYaw);
      let back = camZoom + 4.6 + Math.min(0.8, Math.abs(car.speed) * 0.03);
      // never park the camera inside a building: walk back along the boom and
      // stop at the first clear spot, keeping real distance from the walls
      {
        const idx = window.__solidIdx;
        const blockedAt = (x, z, m) => {
          if (!idx) return false;
          const gx = Math.floor(x / 24), gz = Math.floor(z / 24);
          for (let ox = -1; ox <= 1; ox++) {
            for (let oz = -1; oz <= 1; oz++) {
              const cell = idx.get((gx + ox) + ',' + (gz + oz));
              if (!cell) continue;
              for (let i2 = 0; i2 < cell.length; i2++) {
                const s2 = cell[i2];
                const dx2 = x - s2.x, dz2 = z - s2.z;
                const need = s2.r + m;
                if (dx2 * dx2 + dz2 * dz2 < need * need) return true;
              }
            }
          }
          return false;
        };
        let pick = null;
        for (let t = 1; t >= 0.2; t -= 0.05) {
          const x = car.pos.x - cfx * back * t, z = car.pos.z - cfz * back * t;
          if (!blockedAt(x, z, 2.6)) { pick = { x, z, t }; break; }
        }
        if (!pick) {
          // even the closest spot is hemmed in: hug the bus and climb
          for (let t = 0.2; t >= 0.06; t -= 0.04) {
            const x = car.pos.x - cfx * back * t, z = car.pos.z - cfz * back * t;
            if (!blockedAt(x, z, 0.9)) { pick = { x, z, t }; break; }
          }
        }
        if (!pick) pick = { x: car.pos.x - cfx * back * 0.06, z: car.pos.z - cfz * back * 0.06, t: 0.06 };
        const lift = Math.max(0, (1 - pick.t)) * 3.4;
        const desired = new THREE.Vector3(pick.x, 3.9 + lift + Math.min(0.35, Math.abs(car.speed) * 0.012), pick.z);
        camera.position.lerp(desired, 1 - Math.exp(-dt * 6.5));
        // if the smoothed position still sits in a wall, snap it to the clear one
        if (blockedAt(camera.position.x, camera.position.z, 0.9)) camera.position.copy(desired);
        window.__camLift = lift;
        window.__camT = pick.t;
      }
      window.__camLook = new THREE.Vector3(car.pos.x + cfx * 16, 1.5, car.pos.z + cfz * 16);
    }
    if (shake > 0) {
      camera.position.x += (Math.random() - 0.5) * shake * shakeScale;
      camera.position.y += (Math.random() - 0.5) * shake * shakeScale;
      shake = Math.max(0, shake - dt * 1.2);
    }
    if (camMode === 0 && !window.__camFree) {
      camera.lookAt(window.__camLook || new THREE.Vector3(car.pos.x + fx * 7, 1.9, car.pos.z + fz * 7));
    }

    // --- distance fog: the far end of the street fades into warm haze instead of ending in a wall
    if (scene.fog && scene.fog.isFog) {
      scene.fog.near = 260;
      scene.fog.far = 1100;
    }
    // --- sun follows the car (crisp shadows near the player)
    // in-game clock: a full day runs in 24 real minutes
    if (running) save.clock = (save.clock + dt * (24 / 1440)) % 24;
    {
      const ang = ((save.clock - 6) / 24) * Math.PI * 2;
      const el = Math.sin(ang), az = Math.cos(ang);
      const day = Math.max(0, el);
      sun.position.set(car.pos.x + az * 110, 24 + day * 116, car.pos.z + 44 + az * 26);
      // daylight has to land on the asphalt and the walls: the sun carries the scene,
      // the sky fill lifts the shadows, and the exposure opens up with the sun
      sun.intensity = 0.08 + day * 5.6;
      hemi.intensity = 0.18 + day * 0.34;
      amb.intensity = 0.08 + day * 0.12;
      const night = 1 - day;
      // haze goes warm and sandy in daylight, deep blue at night
      scene.fog.color.setRGB(0.14 + day * 0.58, 0.17 + day * 0.55, 0.24 + day * 0.44);
      renderer.toneMappingExposure = 0.88 + day * 0.28;
      // the sun warms up as it drops towards the sea
      sun.color.setRGB(1.0, 0.88 + day * 0.10, 0.68 + day * 0.24);
      // nothing is lit until the sun is really down: dusk is when windows come on
      const dusk = Math.max(0, (night - 0.55) / 0.45);
      if (litWin && litWin.material) litWin.material.opacity = Math.min(0.95, dusk * 1.25);
      if (window.__facadeLod) for (const mm of window.__facadeLod) mm.emissiveIntensity = dusk * 1.15;
      if (lamps) {
        lamps.poolMat.opacity = Math.min(0.8, dusk * 0.9);
        lamps.bulbMat.color.setRGB(0.42 + night * 0.58, 0.38 + night * 0.52, 0.32 + night * 0.38);
        lamps.pools.visible = dusk > 0.02;
      }
      if (window.__houseWarmMat) window.__houseWarmMat.opacity = Math.min(0.95, night * 1.2);
      if (window.__houseWallMat) window.__houseWallMat.emissiveIntensity = 0.03 + day * 0.2;
      if (window.__houseDoorMat) window.__houseDoorMat.emissiveIntensity = 0.02 + day * 0.13;
      window.__night = night;
      // reputation: hard braking at speed and reckless driving cost you
      if (running) {
        const kmh = Math.abs(car.speed) * 3.6;
        if (input.brake && kmh > 45) save.rep = Math.max(0, (save.rep || 50) - dt * 2.4);
        if (kmh > 95) save.rep = Math.max(0, (save.rep || 50) - dt * 1.6);
        // Mahmoud rings once a day at a random hour
        if (!save.callAt || save.callDay !== save.day) {
          save.callAt = 9 + Math.random() * 10;
          save.callDay = save.day;
          window.__calledToday = false;
        }
        if (!window.__calledToday && save.clock >= save.callAt && save.clock < save.callAt + 2) {
          window.__calledToday = true;
          const ph = initPhone();
          if (ph) {
            try { ph.setState({ incoming: { name: 'محمود', number: '01012345678' } }); } catch (e) {}
            toast('محمود بيتصل بيك');
            if (packSnd) { try { packSnd.play('horn', { volume: 0.35, rate: 1.3 }); } catch (e) {} }
          }
        }
      }
      // the sky dome darkens with the sun
      if (!window.__sky) {
        scene.traverse((o) => {
          if (o.isMesh && o.material && o.material.isMeshBasicMaterial && o.material.side === THREE.BackSide && o.material.vertexColors) window.__sky = o;
        });
      }
      if (window.__sky) window.__sky.material.color.setScalar(0.10 + day * 0.90);
      // lamp glow points along the street
      if (!window.__lampPts) {
        const spots = window.__lampSpots || [];
        if (spots.length) {
          const cv = document.createElement('canvas');
          cv.width = cv.height = 64;
          const g2 = cv.getContext('2d');
          const grd = g2.createRadialGradient(32, 32, 2, 32, 32, 30);
          grd.addColorStop(0, 'rgba(255,240,200,1)');
          grd.addColorStop(0.35, 'rgba(255,214,150,0.55)');
          grd.addColorStop(1, 'rgba(255,200,120,0)');
          g2.fillStyle = grd; g2.fillRect(0, 0, 64, 64);
          const tex = new THREE.CanvasTexture(cv);
          const pos = [];
          for (const q of spots) pos.push(q[0], 6.1, q[1]);
          const pg = new THREE.BufferGeometry();
          pg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
          const pm = new THREE.PointsMaterial({
            map: tex, size: 7.5, transparent: true, blending: THREE.AdditiveBlending,
            depthWrite: false, color: 0xffd9a0, opacity: 0, sizeAttenuation: true, fog: false,
          });
          const pts = new THREE.Points(pg, pm);
          pts.frustumCulled = false;
          scene.add(pts);
          window.__lampPts = pts;
        }
      }
      if (window.__lampPts) window.__lampPts.material.opacity = Math.max(0, (night - 0.35) * 0.95);
      // shop signs switch on at dusk
      {
        const on = night > 0.5;
        if (on !== window.__signNight) {
          window.__signNight = on;
          try { scene.traverse((o) => { if (o.userData && o.userData.setNight) o.userData.setNight(on); }); } catch (e) {}
        }
      }
      // bus headlights come on after dusk
      if (!window.__head) {
        const mk = () => {
          const l = new THREE.SpotLight(0xfff2d0, 0, 34, 0.40, 0.55, 1.2);
          l.castShadow = false;
          scene.add(l); scene.add(l.target);
          return l;
        };
        window.__head = mk(); window.__head2 = mk();
      }
      {
        const on = night > 0.5;
        const fx2 = Math.sin(car.heading), fz2 = Math.cos(car.heading);
        const rx2 = Math.cos(car.heading), rz2 = -Math.sin(car.heading);
        for (const [l, sd] of [[window.__head, -0.85], [window.__head2, 0.85]]) {
          l.intensity = on ? 2.4 : 0;
          l.position.set(car.pos.x + fx2 * 4.2 + rx2 * sd, 1.0, car.pos.z + fz2 * 4.2 + rz2 * sd);
          l.target.position.set(car.pos.x + fx2 * 26 + rx2 * sd * 2, -0.2, car.pos.z + fz2 * 26 + rz2 * sd * 2);
          l.target.updateMatrixWorld();
        }
      }
    }
    if (save && Math.abs((save.clock || 0) - (window.__hdriClock || -99)) > 0.9) {
      window.__hdriClock = save.clock;
      applyHdri(hdriForHour(save.clock));
    }
    sun.target.position.set(car.pos.x, 0, car.pos.z);
    sun.target.updateMatrixWorld();

    // --- actors
    // debug time multiplier for the actors (tests run the street life faster)
    const adt = dt * (window.__timeScale || 1);
    try { traffic.update(adt, car.pos); } catch (e) { console.warn('traffic update failed', e && e.message); }
    try { peds.update(adt, tAcc); } catch (e) { console.warn('peds update failed', e && e.message); }
    try { updateCornicheWalkers(adt); } catch (e) {}
    try { updatePedGlb(dt, car); } catch (e) {}
    try { updateRealCars(dt, car); } catch (e) {}
    try { updateSea(dt, camera, sun); } catch (e) {}
    try { updateStands(adt, car); } catch (e) {}
    try { updateHome(adt, car); } catch (e) {}
    try { pax.update(adt, car, tAcc, camera); } catch (e) { console.warn('pax update failed', e && e.message); }
    if (pax.pax !== lastPaxCount) { lastPaxCount = pax.pax; syncCabin(); }

    // --- passengers
    const near = pax ? pax.nearestWaiting(car) : null;
    if (near && !promptActive) {
      showPrompt(near);
    } else if (!near && promptActive && promptTarget && promptTarget.state !== 'wait') {
      hidePrompt();
    } else if (!near && promptActive && tAcc - promptShownAt > 3) {
      hidePrompt();
    }

    const offs = pax.dropOffs(car);
    for (const p of offs) {
      try { riderSay(p, 'bye'); } catch (e) {}
      try { girlRideDone(p); } catch (e) {}
      const fare = pax.drop(p, car);
      try {
        if (!save.hasBus) { save.collected = (save.collected || 0) + (fare || 0); }
      } catch (e) {}
      try { dailyAdd('riders', 1); dailyAdd('earned', Math.max(0, fare || 0)); } catch (e) {}
      toast(`نزل في ${p.dest.n} — ${fare} جنيه`);
    }

    // --- hud
    updateHud(false);
    try { phoneTick(dt); } catch (e) {}
    drawMinimap();
    try { updatePaxArrow(); } catch (e) {}
    try { updateNav3D(); } catch (e) {}
    try { updateShowroom(); } catch (e) {}
    try { riderBubbleTick(dt); } catch (e) {}
    try { riderEventMaybe(dt); } catch (e) {}
    try { girlAskTick(dt); } catch (e) {}
  poiTimer += dt;
    if (poiTimer > 1.2) { poiTimer = 0; updatePoiSigns(); }
    updateEngineSound();

    if (toastTimer > 0) {
      toastTimer -= Math.min(1, dtRaw);
      if (toastTimer <= 0) hudEls.toast.classList.add('hidden');
    }
  }

  if (shifting && shiftJob) {
    shiftP = Math.min(1, shiftP + dt * 0.34);
    $('shiftFill').style.width = `${shiftP * 100}%`;
    if (shiftP >= 1) finishShift();
  }
  if (world && world.sky) world.sky.position.copy(camera.position);
  sunDisc.position.set(camera.position.x + 620, 520, camera.position.z - 380);
  sunGlow.position.copy(sunDisc.position);
  renderScene();

  fpsAcc += dtRaw; fpsCount++;
  if (fpsAcc > 0.5) {
    fpsShown = Math.round(fpsCount / fpsAcc);
    fpsAcc = 0; fpsCount = 0;
    window.__fps = fpsShown;
    if (fpsEl && !fpsEl.classList.contains('hidden')) {
      fpsEl.textContent = `${fpsShown} fps · ${renderer.info.render.calls} calls · ${Math.round(renderer.info.render.triangles / 1000)}k tris`;
    }
  }
  requestAnimationFrame(frame);
}

// ---------------------------------------------------------------------------
//  passenger prompt
// ---------------------------------------------------------------------------
let promptActive = false;
let promptTarget = null;
let promptShownAt = 0;

function showPrompt(p) {
  promptActive = true;
  promptTarget = p;
  promptShownAt = tAcc;
  $('promptText').innerHTML = `على فين يا باشا؟ <em>${p.dest.n}</em> — الأجرة ${p.fare} جنيه`;
  $('prompt').classList.remove('hidden');
}
function hidePrompt() {
  promptActive = false;
  promptTarget = null;
  $('prompt').classList.add('hidden');
}
$('pYes').addEventListener('click', () => {
  if (promptTarget) { pax.board(promptTarget); toast('اركب يا باشا'); if (packSnd) packSnd.play('door', { volume: 0.7 }); }
  hidePrompt();
});
$('pHaggle').addEventListener('click', () => {
  if (promptTarget) {
    const ok = pax.haggle(promptTarget);
    if (ok) { toast(`فاصل معاك — ${promptTarget.fare} جنيه`); }
    else { toast('مشي… مش عايز'); }
  }
  hidePrompt();
});
$('pNo').addEventListener('click', () => {
  if (promptTarget) pax.skip(promptTarget);
  hidePrompt();
});

// ---------------------------------------------------------------------------
//  fuel panel + tablet
// ---------------------------------------------------------------------------
let atStation = null;
let jerryMode = false;
function fuelPriceNow() { return jerryMode ? save.fuelPrice * 1.4 : save.fuelPrice; }

function openFuelPanel(forceJerry) {
  jerryMode = forceJerry !== undefined ? forceJerry : !atStation;
  const p = fuelPriceNow();
  $('fpTitle').textContent = jerryMode ? 'جركن بنزين' : `محطة ${atStation ? atStation.n : 'بنزين'}`;
  $('fpSub').textContent = `سعر اللتر ${p.toFixed(2)} جنيه${jerryMode ? ' (جركن +٤٠٪)' : ''}`;
  const need = Math.max(0, save.tankMax - save.fuel);
  const mk = (el, litres) => {
    const l = Math.min(litres, need);
    const cost = Math.ceil(l * p);
    el.textContent = l < 1 ? 'التنك مليان' : `${Math.round(l)} لتر · ${cost}ج`;
    el.disabled = l < 1 || save.money < cost;
  };
  mk($('fp10'), 10); mk($('fp20'), 20); mk($('fpFull'), need);
  $('fpNote').textContent = save.money < Math.ceil(10 * p) && need > 1 ? 'معاك فلوس مش كفاية' : '';
  refreshFuelPanel();
  $('fuelPanel').classList.remove('hidden');
}
function refreshFuelPanel() {
  const pct = clamp((save.fuel / save.tankMax) * 100, 0, 100);
  $('fpTankFill').style.width = `${pct}%`;
  $('fpTankTxt').textContent = `${save.fuel.toFixed(1)} / ${save.tankMax} لتر`;
}
function buyFuel(litres) {
  const p = fuelPriceNow();
  const l = Math.min(litres, save.tankMax - save.fuel);
  if (l < 1) { closeFuelPanel(); return; }
  const cost = Math.ceil(l * p);
  if (save.money < cost) { $('fpNote').textContent = 'معاك فلوس مش كفاية'; return; }
  save.money -= cost;
  save.fuel = Math.min(save.tankMax, save.fuel + l);
  writeSave();
  updateHud(true);
  toast(`اتملا ${Math.round(l)} لتر بـ ${cost} جنيه`);
  if (save.fuel >= save.tankMax - 0.5) { closeFuelPanel(); return; }
  openFuelPanel(jerryMode);
}
function closeFuelPanel() {
  $('fuelPanel').classList.add('hidden');
  if (save.fuel > 1 && car) { car.outOfFuel = false; $('noFuel').classList.add('hidden'); }
}
$('noFuelBtn').addEventListener('click', () => openFuelPanel());
$('fp10').addEventListener('click', () => buyFuel(10));
$('fp20').addEventListener('click', () => buyFuel(20));
$('fpFull').addEventListener('click', () => buyFuel(save.tankMax));
$('fpClose').addEventListener('click', closeFuelPanel);
$('tbFuelBtn').addEventListener('click', () => openFuelPanel());
// ---------------------------------------------------------------------------
//  the in-game phone (Mashrou3Phone module) — contacts, credit, calls, chat, map
// ---------------------------------------------------------------------------
let phone = null;
const PHONE_NAMES = ['محمود', 'سيد', 'أحمد', 'مصطفى', 'كريم', 'عصام', 'حسن', 'شعبان', 'رمضان', 'بلال',
  'ياسر', 'عمرو', 'طارق', 'حمدي', 'إبراهيم', 'نادر', 'سامح', 'جمال', 'مينا', 'فتحي',
  'عبده', 'صابر', 'مجدي', 'رامي', 'خالد', 'وليد', 'أنس', 'أيمن', 'عادل', 'منصور'];
const PHONE_FAMILIES = ['الششتاوي', 'الغزالي', 'عبد العال', 'البيلي', 'الشامي', 'قنديل', 'الجندي',
  'الطباخ', 'الهواري', 'العربي', 'سليمان', 'الشناوي', 'المرشدي', 'الدسوقي'];
const PHONE_REPLIES = {
  rider: ['أنا تحت البيت يا أسطى، تعالى خدني', 'لو فاضي تعالى على الموقف', 'أنا مستنيك على الناصية'],
  garage: ['العربية محتاجة زيت يا جاسر', 'لو عايز ترقّي الموتور كلمني', 'في لون جديد وصل الجراج'],
  fuel: ['البنزين غلي شوية النهاردة', 'لو عايز تمون تعالى قبل ما تقفل'],
  home: ['متنساش تاكل وتنام بدري', 'خد بالك من نفسك في الشارع'],
  default: ['تمام يا جاسر', 'ماشي، أنا معاك', 'تحت أمرك'],
};
if (save.phoneCredit == null) save.phoneCredit = 60;
if (!Array.isArray(save.phoneContacts)) save.phoneContacts = [];
if (!Array.isArray(save.phoneTx)) save.phoneTx = [{ label: 'رصيد البداية', amount: 60, at: Date.now() }];

function phoneNumber() {
  let n = '01';
  n += ['0', '1', '2', '5'][Math.floor(Math.random() * 4)];
  for (let i = 0; i < 8; i++) n += Math.floor(Math.random() * 10);
  return n;
}
function registerPerson(name, note, tag) {
  save.phoneContacts = save.phoneContacts || [];
  if (!name) return null;
  const found = save.phoneContacts.find((c) => c.name === name && c.tag === tag);
  if (found) return found;
  if (save.phoneContacts.length > 90) save.phoneContacts.shift();
  const c = { id: 'c' + Date.now().toString(36) + Math.floor(Math.random() * 999), name, number: phoneNumber(), note: note || '', tag: tag || 'default' };
  save.phoneContacts.push(c);
  writeSave();
  if (phone) { try { phone.setContacts(save.phoneContacts.map((x) => ({ id: x.id, name: x.name, number: x.number, note: x.note }))); } catch (e) {} }
  return c;
}


// ---------------------------------------------------------------------------
//  daily missions: three small goals a day, and a streak for coming back
const DAILY_GOALS = [
  { id: 'riders', text: 'وصّل ٨ ركاب', need: 8, key: 'riders' },
  { id: 'money', text: 'اكسب ٢٥٠ جنيه', need: 250, key: 'earned' },
  { id: 'stops', text: 'حمّل من ٣ مواقف', need: 3, key: 'stops' },
];
function dayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}
function dailyInit() {
  const today = dayKey();
  if (!save.daily || save.daily.day !== today) {
    const yesterday = new Date(Date.now() - 86400000);
    const yk = `${yesterday.getFullYear()}-${yesterday.getMonth() + 1}-${yesterday.getDate()}`;
    const keep = save.daily && save.daily.day === yk && save.daily.claimed ? (save.daily.streak || 0) : 0;
    save.daily = { day: today, riders: 0, earned: 0, stops: 0, claimed: false, streak: keep };
    saveDaily();
  }
}
function dailyAdd(key, n) {
  dailyInit();
  const d = save.daily;
  if (d.claimed) return;
  d[key] = (d[key] || 0) + n;
  saveDaily();
  const all = DAILY_GOALS.every((g) => (d[g.key] || 0) >= g.need);
  if (all) {
    d.claimed = true;
    d.streak = (d.streak || 0) + 1;
    const bonus = 60 + Math.min(6, d.streak) * 20;
    save.money = (save.money || 0) + bonus;
    saveDaily();
    toast(`خلصت مهام اليوم ✓ +${bonus} جنيه — سلسلة ${d.streak} يوم`);
  }
}
function saveDaily() { try { saveGame(); } catch (e) {} }
function dailyPaint() {
  dailyInit();
  const d = save.daily, box = document.getElementById('dailyList');
  if (!box) return;
  box.innerHTML = DAILY_GOALS.map((g) => {
    const cur = Math.min(g.need, d[g.key] || 0);
    const done = cur >= g.need;
    return `<div class="dailyRow${done ? ' done' : ''}"><span>${g.text}</span><i>${cur}/${g.need}</i></div>`;
  }).join('');
  const st = document.getElementById('dailyStreak');
  if (st) st.textContent = d.streak ? `سلسلة ${d.streak} يوم` : 'لسه مفيش سلسلة';
}


// ---------------------------------------------------------------------------
//  draw calls: static boxes that share a material are baked into one mesh.
//  A phone chokes on 1500 calls long before it chokes on triangles.
function mergeStaticBlocks(root) {
  const groups = new Map();
  const victims = [];
  root.traverse((o) => {
    if (!o.isMesh || !o.geometry || o.userData.dynamic) return;
    const g = o.geometry;
    const isBlock = g.type === 'BoxGeometry' || g.type === 'PlaneGeometry' || g.type === 'CylinderGeometry';
    if (!isBlock || !o.material || Array.isArray(o.material)) return;
    if (o.material.transparent || o.material.alphaTest > 0) return;
    const key = o.material.uuid;
    if (!groups.has(key)) groups.set(key, { mat: o.material, list: [] });
    groups.get(key).list.push(o);
  });
  let merged = 0, removed = 0;
  for (const { mat, list } of groups.values()) {
    if (list.length < 6) continue;
    const geos = [];
    for (const m of list) {
      m.updateWorldMatrix(true, false);
      const g = m.geometry.clone();
      g.applyMatrix4(m.matrixWorld);
      // keep only the attributes every geometry shares
      for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
      if (!g.attributes.uv) {
        const n = g.attributes.position.count;
        g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
      }
      geos.push(g);
    }
    try {
      const one = mergeGeometries(geos, false);
      if (!one) continue;
      const mesh = new THREE.Mesh(one, mat);
      mesh.castShadow = list[0].castShadow;
      mesh.receiveShadow = list[0].receiveShadow;
      mesh.matrixAutoUpdate = false;
      root.add(mesh);
      for (const m of list) { m.parent && m.parent.remove(m); m.geometry.dispose(); removed++; }
      merged++;
    } catch (e) { /* leave them alone if they cannot be merged */ }
  }
  window.__merged = { groups: merged, removed };
  return { merged, removed };
}


// ---------------------------------------------------------------------------
//  small props (crates, pots, signs, tyres) cost a draw call each and cannot be
//  seen from far away: hide the ones beyond 110 m, cheap and invisible
const smallProps = [];
function collectSmallProps(root) {
  root.traverse((o) => {
    if (!o.isMesh || !o.geometry) return;
    if (o.userData.keep || o.userData.dynamic) return;
    if (!o.geometry.boundingSphere) { try { o.geometry.computeBoundingSphere(); } catch (e) { return; } }
    const r = o.geometry.boundingSphere ? o.geometry.boundingSphere.radius : 0;
    if (r > 0 && r < 4.5) smallProps.push(o);
  });
  window.__smallProps = smallProps.length;
}
let propTick = 0;
function updateSmallProps(dt) {
  if (!smallProps.length || !car) return;
  propTick += dt;
  if (propTick < 0.4) return;
  propTick = 0;
  const cx = car.pos.x, cz = car.pos.z;
  for (const o of smallProps) {
    const p = o.getWorldPosition(_spVec);
    const d2 = (p.x - cx) ** 2 + (p.z - cz) ** 2;
    o.visible = d2 < 110 * 110;
  }
}
const _spVec = new THREE.Vector3();


// ---------------------------------------------------------------------------
//  two real Alexandria landmarks, placed with the projection recovered from the
//  OSM points already in mapdata (residual 1-4 m)
const LANDMARKS = [
  { name: 'ميدان الرصافة', x: 687, z: 1518, kind: 'square' },
  { name: 'النصب التذكاري للجندي المجهول', x: -1802, z: 602, kind: 'memorial' },
];
function buildLandmarks() {
  for (const L of LANDMARKS) {
    const g = new THREE.Group();
    g.position.set(L.x, 0.05, L.z);
    const stone = new THREE.MeshStandardMaterial({ color: 0xd8d2c4, roughness: 0.9, metalness: 0 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x8b8f96, roughness: 0.85, metalness: 0.1 });
    if (L.kind === 'square') {
      const plaza = new THREE.Mesh(new THREE.CylinderGeometry(26, 26, 0.4, 28), stone);
      plaza.position.y = 0.2; g.add(plaza);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(20, 0.5, 6, 32), dark);
      ring.rotation.x = Math.PI / 2; ring.position.y = 0.45; g.add(ring);
      const col = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.4, 12, 10), stone);
      col.position.y = 6; g.add(col);
    } else {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(18, 20, 1.2, 24), stone);
      base.position.y = 0.6; g.add(base);
      const step = new THREE.Mesh(new THREE.CylinderGeometry(12, 14, 1.0, 24), stone);
      step.position.y = 1.7; g.add(step);
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 3.2, 16, 8), stone);
      shaft.position.y = 10; g.add(shaft);
      const flame = new THREE.Mesh(new THREE.ConeGeometry(2.0, 4, 8), new THREE.MeshStandardMaterial({ color: 0xd9b06a, emissive: 0x7a4a10, emissiveIntensity: 0.9, roughness: 0.6 }));
      flame.position.y = 20; g.add(flame);
    }
    scene.add(g);
    L.group = g;
  }
  window.__landmarks = LANDMARKS.length;
}


// ---------------------------------------------------------------------------
//  the minibus showroom is a place you drive to, not a menu button
let showroomPos = null;
function buildShowroom() {
  home = home || window.__home;
  if (!home) return;
  const x = home.x + 210, z = home.z - 250;
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  const wall = new THREE.MeshStandardMaterial({ color: 0xcdd3da, roughness: 0.85, metalness: 0.05 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x8fb6cc, roughness: 0.2, metalness: 0.5, transparent: true, opacity: 0.55 });
  const hall = new THREE.Mesh(new THREE.BoxGeometry(26, 7, 16), wall);
  hall.position.y = 3.5; g.add(hall);
  const front = new THREE.Mesh(new THREE.BoxGeometry(24, 5, 0.4), glass);
  front.position.set(0, 3, 8.2); g.add(front);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(28, 0.6, 18), new THREE.MeshStandardMaterial({ color: 0x2f6b8f, roughness: 0.7 }));
  roof.position.y = 7.3; g.add(roof);
  scene.add(g);
  showroomPos = { x, z, n: 'معرض الميكروباصات', group: g };
  window.__showroom = showroomPos;
}
let showroomInside = false;
function updateShowroom() {
  if (!showroomPos || !car) return;
  const d = Math.hypot(car.pos.x - showroomPos.x, car.pos.z - showroomPos.z);
  const near = d < 18 && Math.abs(car.speed) < 3;
  if (near && !showroomInside) {
    showroomInside = true;
    if (!save.hasBus || save.money > 500) { openShop('buses'); toast('أهلاً في معرض الميكروباصات'); }
  } else if (!near) {
    showroomInside = false;
  }
}


// ---------------------------------------------------------------------------
//  the corniche: a real sea front along the OSM coastline — promenade, sea wall,
//  water, palms, tea tables and lamp posts. Built as its own sector so the rest
//  of the city can stream in later.
let cornicheInfo = null;
let cornicheWalkers = null;
let seaMeshRef = null;
const seaMat = new THREE.ShaderMaterial({
  side: THREE.DoubleSide,
  uniforms: {
    uTime: { value: 0 },
    uShallow: { value: new THREE.Color(0x6fd8dd) },
    uMid: { value: new THREE.Color(0x2b9fc4) },
    uDeep: { value: new THREE.Color(0x0a3560) },
    uSunDir: { value: new THREE.Vector3(0.35, 0.75, 0.2) },
    uSunColor: { value: new THREE.Color(0xfff0c4) },
    uFogColor: { value: new THREE.Color(0xbcd6e6) },
    uCamPos: { value: new THREE.Vector3() },
    uFogNear: { value: 220 },
    uFogFar: { value: 900 },
    uGlitter: { value: 1.0 },
  },
  vertexShader: [
    'attribute float aShore;',
    'varying float vShore;',
    'varying vec3 vWorld;',
    'void main() {',
    '  vShore = aShore;',
    '  vec4 wp = modelMatrix * vec4(position, 1.0);',
    '  vWorld = wp.xyz;',
    '  gl_Position = projectionMatrix * viewMatrix * wp;',
    '}',
  ].join('\n'),
  fragmentShader: [
    'precision highp float;',
    'uniform float uTime;',
    'uniform vec3 uShallow;',
    'uniform vec3 uMid;',
    'uniform vec3 uDeep;',
    'uniform vec3 uSunDir;',
    'uniform vec3 uSunColor;',
    'uniform vec3 uFogColor;',
    'uniform vec3 uCamPos;',
    'uniform float uFogNear;',
    'uniform float uFogFar;',
    'uniform float uGlitter;',
    'varying float vShore;',
    'varying vec3 vWorld;',
    'void main() {',
    '  float d = clamp(vShore, 0.0, 1.0);',
    '  vec3 col = mix(uShallow, uMid, smoothstep(0.0, 0.32, d));',
    '  col = mix(col, uDeep, smoothstep(0.22, 0.85, d));',
    '  float w1 = sin(vWorld.x * 0.20 + uTime * 0.85) * sin(vWorld.z * 0.17 - uTime * 0.65);',
    '  float w2 = sin((vWorld.x + vWorld.z) * 0.52 + uTime * 1.6);',
    '  float ripple = w1 * 0.62 + w2 * 0.38;',
    '  col *= 0.93 + ripple * 0.11;',
    '  vec3 N = normalize(vec3(ripple * 0.11, 1.0, ripple * 0.11));',
    '  vec3 V = normalize(uCamPos - vWorld);',
    '  float spec = pow(max(dot(reflect(-uSunDir, N), V), 0.0), 42.0);',
    '  col += uSunColor * spec * 1.7 * uGlitter;',
    '  float band = smoothstep(0.05, 0.0, d);',
    '  float foam = band * (0.55 + 0.45 * sin(vWorld.x * 0.7 + vWorld.z * 0.5 + uTime * 2.1));',
    '  col = mix(col, vec3(0.96, 0.99, 1.0), clamp(foam, 0.0, 1.0) * 0.9);',
    '  float dist = length(uCamPos - vWorld);',
    '  float f = smoothstep(uFogNear, uFogFar, dist);',
    '  col = mix(col, uFogColor, f);',
    '  gl_FragColor = vec4(col, 1.0);',
    '}',
  ].join('\n'),
});
function updateSea(dt, camera, sun) {
  const u = seaMat.uniforms;
  u.uTime.value += dt;
  if (camera) u.uCamPos.value.copy(camera.position);
  if (scene && scene.fog && scene.fog.color) u.uFogColor.value.copy(scene.fog.color);
  u.uFogNear.value = Math.max(140, settings.view * 0.75);
  u.uFogFar.value = Math.max(620, settings.view * 2.7);
  if (sun) {
    const d = new THREE.Vector3().subVectors(sun.position, sun.target.position).normalize();
    u.uSunDir.value.copy(d);
    const h = (save && save.clock) || 12;
    const warm = Math.min(1, Math.max(0, 1 - Math.abs(h - 17.5) / 3.5));
    u.uSunColor.value.setRGB(1.0, 0.94 - warm * 0.16, 0.78 - warm * 0.36);
    u.uGlitter.value = 0.55 + warm * 1.5;
  }
}
function updateCornicheWalkers(dt) {
  if (!cornicheWalkers) return;
  for (const w of cornicheWalkers) {
    w.u += (w.dir * w.speed * dt) / w.L;
    if (w.u > 1) w.u -= 1;
    if (w.u < 0) w.u += 1;
    const x = w.a.x + (w.b.x - w.a.x) * w.u + w.ux * w.lat;
    const z = w.a.z + (w.b.z - w.a.z) * w.u + w.uz * w.lat;
    w.ph += dt * w.speed * 5.2;
    w.g.position.set(x, Math.abs(Math.sin(w.ph)) * 0.04, z);
    w.g.rotation.y = Math.atan2(w.dir * (w.b.x - w.a.x), w.dir * (w.b.z - w.a.z));
    if (w.legs) { w.legs[0].rotation.x = Math.sin(w.ph) * 0.5; w.legs[1].rotation.x = -Math.sin(w.ph) * 0.5; }
  }
}
function buildCorniche() {
  if (!mapData || !scene) return;
  const lines = (mapData.coast || []).filter((c) => c.t === 'coastline');
  if (!lines.length) return;
  // the stretch of coast nearest the player's first street
  const anchor = (home || { x: -284, z: -34 });
  let best = null, bd = 1e9;
  for (const c of lines) {
    for (let i = 0; i < c.p.length - 1; i++) {
      const a = c.p[i], b = c.p[i + 1];
      const d = Math.hypot((a[0] + b[0]) / 2 - anchor.x, (a[1] + b[1]) / 2 - anchor.z);
      if (d < bd) { bd = d; best = { line: c.p, i }; }
    }
  }
  if (!best) return;
  const pts = best.line.slice(Math.max(0, best.i - 12), best.i + 40).map((p) => ({ x: p[0], z: p[1] }));
  if (pts.length < 6) return;

  // one land side for the whole stretch: the promenade, palms and sea must all agree
  const midI = Math.floor(pts.length / 2);
  const mdx = (pts[midI + 1] || pts[midI]).x - pts[midI].x;
  const mdz = (pts[midI + 1] || pts[midI]).z - pts[midI].z;
  const mL = Math.hypot(mdx, mdz) || 1;
  const mnx = -mdz / mL, mnz = mdx / mL;
  // the land side is the side with buildings on it — same grid test the world uses, voted over segments
  const cells = new Set();
  for (const b of (mapData.buildings || [])) {
    let cx = 0, cz = 0;
    for (const q of b.p) { cx += q[0]; cz += q[1]; }
    cells.add(`${Math.round((cx / b.p.length) / 60)}_${Math.round((cz / b.p.length) / 60)}`);
  }
  const hasLand = (x, z) => {
    const gx = Math.round(x / 60), gz = Math.round(z / 60);
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) if (cells.has(`${gx + dx}_${gz + dz}`)) return true;
    return false;
  };
  let vote = 0;
  for (let i = 0; i < pts.length - 1; i += 3) {
    const dx = pts[i + 1].x - pts[i].x, dz = pts[i + 1].z - pts[i].z;
    const L = Math.hypot(dx, dz) || 1;
    const nx = -dz / L, nz = dx / L;
    const a = pts[i];
    const plus = hasLand(a.x + nx * 55, a.z + nz * 55);
    const minus = hasLand(a.x - nx * 55, a.z - nz * 55);
    if (plus && !minus) vote++;
    else if (minus && !plus) vote--;
  }
  const landSign = vote >= 0 ? 1 : -1;
  // per segment: the side that has buildings right there; fall back to the stretch-wide vote
  const segLand = (a, nx, nz) => {
    const plus = hasLand(a.x + nx * 55, a.z + nz * 55);
    const minus = hasLand(a.x - nx * 55, a.z - nz * 55);
    if (plus && !minus) return 1;
    if (minus && !plus) return -1;
    return landSign;
  };
  // one land side for the whole stretch, voted over the buildings near the whole line
  const bx = [], bz = [];
  for (const b of (mapData.buildings || [])) {
    let cx = 0, cz = 0;
    for (const q of b.p) { cx += q[0]; cz += q[1]; }
    bx.push(cx / b.p.length); bz.push(cz / b.p.length);
  }
  const countNear = (x, z, r) => {
    let n = 0; const r2 = r * r;
    for (let i = 0; i < bx.length; i++) { const dx = bx[i] - x, dz = bz[i] - z; if (dx * dx + dz * dz < r2) n++; }
    return n;
  };
  const globalLand = () => {
    let sp = 0, sm = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const dx = b.x - a.x, dz = b.z - a.z;
      const L = Math.hypot(dx, dz) || 1;
      const nx = -dz / L, nz = dx / L;
      const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2;
      sp += countNear(mx + nx * 70, mz + nz * 70, 90);
      sm += countNear(mx - nx * 70, mz - nz * 70, 90);
    }
    return { sign: sp >= sm ? 1 : -1, sp, sm };
  };

  const group = new THREE.Group();
  group.name = 'corniche';
  // the shader sea gives foam, glitter and a turquoise-to-deep gradient; the flat
  // planes stay as the fallback if it ever has to be switched off again
  const USE_SEA_SHADER = location.search.includes('sea2');
  const QS = location.search;
  // the promenade paving is live; flags, palms and the ready-made props are still
  // being checked on the live build, so they stay behind their own switches
  const COR_PAVE = !QS.includes('nopave');
  const COR_FLAG = QS.includes('corflag');
  const COR_PALM = QS.includes('corpalm') || QS.includes('cornew');
  const COR_PROPS = QS.includes('corprops');
  const COR_NEW = QS.includes('cornew') || COR_FLAG || COR_PALM || COR_PROPS;
  const seaMat = new THREE.MeshBasicMaterial({ color: 0x3f9fc0, side: THREE.DoubleSide });
  const promMat = new THREE.MeshStandardMaterial({ color: 0x8d8b84, roughness: 0.95 });
  const kerbMat = new THREE.MeshStandardMaterial({ color: 0xcfc7b6, roughness: 0.9 });
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xbfb6a4, roughness: 0.95 });

  const seaFrames = [];
  const seaPlaneMat = new THREE.MeshBasicMaterial({ color: 0x3f9fc0, side: THREE.DoubleSide });
  const rockGeo = new THREE.DodecahedronGeometry(0.85, 0);
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x6d6459, roughness: 0.98 });
  // the water side normal, segment by segment
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const dx = b.x - a.x, dz = b.z - a.z;
    const L = Math.hypot(dx, dz) || 1;
    const nx = -dz / L, nz = dx / L;
    // land is inland: pick the side that points away from the city centre
    const landSide = segLand(a, nx, nz);
    const ux = nx * landSide, uz = nz * landSide;     // towards land
    const mid = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
    const ang = Math.atan2(dx, dz);
    const segLen = L;

    // promenade (14 m wide) on the land side of the line
    const prom = new THREE.Mesh(new THREE.BoxGeometry(30, 0.5, segLen + 0.6), promMat);
    prom.position.set(mid.x + ux * 17, 0.25, mid.z + uz * 17);
    prom.rotation.y = ang;
    prom.receiveShadow = true;
    group.add(prom);

    // kerb between promenade and water
    const kerb = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.45, segLen + 0.6), kerbMat);
    kerb.position.set(mid.x + ux * 2.2, 0.24, mid.z + uz * 2.2);
    kerb.rotation.y = ang;
    group.add(kerb);

    // sea wall dropping to the water
    const wall = new THREE.Mesh(new THREE.BoxGeometry(1.2, 2.4, segLen + 0.6), wallMat);
    wall.position.set(mid.x + ux * 1.0, -0.9, mid.z + uz * 1.0);
    wall.rotation.y = ang;
    group.add(wall);

    // sea frame for the shader strip (seaward normal at this point)
    seaFrames.push({ x: a.x, z: a.z, sx: -ux, sz: -uz });
    // flat sea plane per segment (fallback only)
    if (!USE_SEA_SHADER) {
      const seaPlane = new THREE.Mesh(new THREE.PlaneGeometry(segLen + 1, 420), seaPlaneMat);
      seaPlane.rotation.x = -Math.PI / 2;
      seaPlane.rotation.z = -ang;
      seaPlane.position.set(mid.x - ux * 214, 0.9, mid.z - uz * 214);
      group.add(seaPlane);
    }
    // rocks along the sea wall
    if (i % 3 === 0) {
      for (let r = 0; r < 3; r++) {
        const dd = 1.4 + r * 1.15;
        const rk = new THREE.Mesh(rockGeo, rockMat);
        rk.position.set(a.x - ux * dd + (Math.random() - 0.5) * 1.3, -0.35 + Math.random() * 0.55,
          a.z - uz * dd + (Math.random() - 0.5) * 1.3);
        rk.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
        rk.scale.setScalar(0.65 + Math.random() * 0.95);
        group.add(rk);
      }
    }
  }

  // ---- real paver texture on the promenade: world-space UVs so the slabs line up
  //      from one segment to the next instead of stretching with each box
  const pavMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, metalness: 0.0, side: THREE.DoubleSide });
  if (COR_PAVE) {
    const pos = [], uv = [], idx = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const dx = b.x - a.x, dz = b.z - a.z;
      const L = Math.hypot(dx, dz) || 1;
      const nx = -dz / L, nz = dx / L;
      const landSide = segLand(a, nx, nz);
      const ux = nx * landSide, uz = nz * landSide;
      const y = 0.53;
      const b0 = pos.length / 3;
      pos.push(a.x + ux * 2.4, y, a.z + uz * 2.4);
      pos.push(b.x + ux * 2.4, y, b.z + uz * 2.4);
      pos.push(b.x + ux * 31, y, b.z + uz * 31);
      pos.push(a.x + ux * 31, y, a.z + uz * 31);
      for (let k = 0; k < 4; k++) uv.push(pos[(b0 + k) * 3] / 4, pos[(b0 + k) * 3 + 2] / 4);
      idx.push(b0, b0 + 1, b0 + 2, b0, b0 + 2, b0 + 3);
    }
    const pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    pg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    pg.setIndex(idx);
    pg.computeVertexNormals();
    const promTop = new THREE.Mesh(pg, pavMat);
    promTop.receiveShadow = true;
    promTop.name = 'promenade-paving';
    group.add(promTop);
    const TL = new THREE.TextureLoader();
    const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const tex = (u, srgb) => TL.loadAsync(u).then((t) => {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = aniso;
      t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      return t;
    });
    Promise.all([
      tex('./assets/textures/paving/paving_color.webp', true),
      tex('./assets/textures/paving/paving_normal.webp', false),
      tex('./assets/textures/paving/paving_rough.webp', false),
    ]).then(([c, n, r]) => {
      pavMat.map = c; pavMat.normalMap = n; pavMat.roughnessMap = r;
      pavMat.normalScale.set(1.1, 1.1);
      pavMat.needsUpdate = true;
      window.__promPaving = true;
    }).catch(() => {});
  }

  // palms, lamp posts and tea tables along the promenade
  const palmSpots = [];
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b5334, roughness: 0.95 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x2f7a3f, roughness: 0.9 });
  const tableMat = new THREE.MeshStandardMaterial({ color: 0xd9d2c2, roughness: 0.9 });
  const chairMat = new THREE.MeshStandardMaterial({ color: 0x2f6f8f, roughness: 0.9 });
  for (let i = 2; i < pts.length - 2; i += 2) {
    const a = pts[i], b = pts[i + 1];
    const dx = b.x - a.x, dz = b.z - a.z;
    const L = Math.hypot(dx, dz) || 1;
    const nx = -dz / L, nz = dx / L;
    const landSide = segLand(a, nx, nz);
    const ux = nx * landSide, uz = nz * landSide;
    const px = a.x + ux * 13, pz = a.z + uz * 13;
    // a real palm model stands here once the street is up (instanced, one draw call)
    palmSpots.push({ x: px, z: pz, s: 0.8 + ((i * 7) % 6) * 0.075, rot: (i * 1.7) % 6.283 });
    if (!COR_PALM) {
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.34, 6.5, 6), trunkMat);
      trunk.position.set(px, 3.2, pz);
      group.add(trunk);
      for (let k = 0; k < 5; k++) {
        const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.9, 3.4, 4), leafMat);
        const ang2 = (k / 5) * Math.PI * 2;
        leaf.position.set(px + Math.cos(ang2) * 1.2, 6.6, pz + Math.sin(ang2) * 1.2);
        leaf.rotation.set(Math.cos(ang2) * 1.1, 0, -Math.sin(ang2) * 1.1);
        group.add(leaf);
      }
    }
    // tea table + two chairs every other point
    if (i % 4 === 0) {
      const tx = a.x + ux * 7, tz = a.z + uz * 7;
      const top = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.06, 10), tableMat);
      top.position.set(tx, 0.75, tz);
      group.add(top);
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.75, 6), tableMat);
      leg.position.set(tx, 0.38, tz);
      group.add(leg);
      for (const off of [-0.9, 0.9]) {
        const ch = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.45, 0.45), chairMat);
        ch.position.set(tx + off, 0.4, tz + 0.2);
        group.add(ch);
      }
    }
  }

  // ---- corniche life: cafés with real OSM names, tea kiosk, tables, cars, walkers
  const CAFE_NAMES = [
    ['اسماك شعبان', 'restaurant'], ['عصير ملوك', 'fast_food'], ['المدهش', 'fast_food'],
    ['البان وادى النيل', 'cafe'], ['النصر', 'restaurant'], ['بريبى', 'bakery'],
    ['ماندو للزي الليبي', 'clothes'], ['رغيف كبده', 'restaurant'],
  ];
  const segInfo = (i) => {
    const a = pts[i], b = pts[i + 1] || pts[i];
    const dx = b.x - a.x, dz = b.z - a.z;
    const L = Math.hypot(dx, dz) || 1;
    const nx = -dz / L, nz = dx / L;
    const landSide = segLand(a, nx, nz);
    return { a, b, dx, dz, L, ux: nx * landSide, uz: nz * landSide, ang: Math.atan2(dx, dz) };
  };

  // ---- Egyptian flags on poles along the promenade
  if (COR_FLAG) {
    const cv = document.createElement('canvas');
    cv.width = 300; cv.height = 200;
    const c2 = cv.getContext('2d');
    c2.fillStyle = '#ce1126'; c2.fillRect(0, 0, 300, 67);
    c2.fillStyle = '#ffffff'; c2.fillRect(0, 67, 300, 67);
    c2.fillStyle = '#000000'; c2.fillRect(0, 134, 300, 66);
    // the eagle of Saladin, gold, in the middle band
    c2.save();
    c2.translate(150, 100);
    c2.fillStyle = '#c9a227';
    c2.beginPath();
    c2.moveTo(0, -26); c2.lineTo(7, -18); c2.lineTo(4, -6); c2.lineTo(12, 2);
    c2.lineTo(6, 16); c2.lineTo(-6, 16); c2.lineTo(-12, 2); c2.lineTo(-4, -6); c2.lineTo(-7, -18);
    c2.closePath(); c2.fill();
    c2.beginPath();
    c2.moveTo(-6, -10); c2.lineTo(-30, -2); c2.lineTo(-34, 8); c2.lineTo(-14, 10); c2.lineTo(-6, 4);
    c2.closePath(); c2.fill();
    c2.beginPath();
    c2.moveTo(6, -10); c2.lineTo(30, -2); c2.lineTo(34, 8); c2.lineTo(14, 10); c2.lineTo(6, 4);
    c2.closePath(); c2.fill();
    c2.beginPath(); c2.arc(0, -23, 6, 0, 6.283); c2.fill();
    c2.restore();
    const flagTex = new THREE.CanvasTexture(cv);
    flagTex.colorSpace = THREE.SRGBColorSpace;
    flagTex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const flagMat = new THREE.MeshStandardMaterial({ map: flagTex, side: THREE.DoubleSide, roughness: 0.84, metalness: 0.0 });
    const poleMat = new THREE.MeshStandardMaterial({ color: 0xd9d9d4, roughness: 0.32, metalness: 0.9 });
    const knobMat = new THREE.MeshStandardMaterial({ color: 0xd9b24a, roughness: 0.28, metalness: 0.95 });
    for (let i = 6; i < pts.length - 6; i += 7) {
      const sg = segInfo(i);
      const fx = sg.a.x + sg.ux * 3.1, fz = sg.a.z + sg.uz * 3.1;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.085, 8.6, 6), poleMat);
      pole.position.set(fx, 4.3, fz); pole.castShadow = true;
      group.add(pole);
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), knobMat);
      knob.position.set(fx, 8.65, fz);
      group.add(knob);
      const fg = new THREE.PlaneGeometry(2.3, 1.5, 10, 3);
      const pa = fg.attributes.position;
      for (let k = 0; k < pa.count; k++) {
        const vx = pa.getX(k), vy = pa.getY(k);
        const t = (vx + 1.15) / 2.3;                 // 0 at the pole, 1 at the loose edge
        pa.setZ(k, Math.sin(t * 5.4 + i) * 0.24 * t);
        pa.setY(k, vy - t * 0.07);
      }
      fg.computeVertexNormals();
      const flag = new THREE.Mesh(fg, flagMat);
      const tx = sg.dx / sg.L, tz = sg.dz / sg.L;
      flag.position.set(fx + tx * 1.15, 7.72, fz + tz * 1.15);
      flag.rotation.y = Math.atan2(-tz, tx);
      flag.castShadow = true;
      group.add(flag);
    }
  }

  const cafeMat = new THREE.MeshStandardMaterial({ color: 0xd6ccb8, roughness: .93 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x274a60, roughness: .22, metalness: .55 });
  const awnMats = [0xb3402f, 0x2f6f8f, 0x1f6b3a, 0x8a5a2b].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: .88 }));
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x7a5a3a, roughness: .9 });
  const cafeSpots = [];
  for (let i = 3, k = 0; i < pts.length - 6; i += 7, k++) {
    const sg = segInfo(i);
    const bx = sg.a.x + sg.ux * 35, bz = sg.a.z + sg.uz * 35;
    const body = new THREE.Mesh(new THREE.BoxGeometry(11.5, 4.6, 6), cafeMat);
    body.position.set(bx, 2.3, bz); body.rotation.y = sg.ang; body.castShadow = true; body.receiveShadow = true;
    group.add(body);
    const glass = new THREE.Mesh(new THREE.BoxGeometry(9.6, 2.1, 0.22), glassMat);
    glass.position.set(bx - sg.ux * 3.1, 1.65, bz - sg.uz * 3.1);
    glass.rotation.y = Math.atan2(-sg.ux, -sg.uz);
    group.add(glass);
    const awn = new THREE.Mesh(new THREE.BoxGeometry(11.8, 0.22, 2.4), awnMats[k % awnMats.length]);
    awn.position.set(bx - sg.ux * 4.0, 3.15, bz - sg.uz * 4.0); awn.rotation.y = sg.ang;
    group.add(awn);
    const [nm, kind] = CAFE_NAMES[k % CAFE_NAMES.length];
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(8.2, 2.05), new THREE.MeshBasicMaterial({ map: poiTexture(nm, kind) }));
    sign.position.set(bx - sg.ux * 3.28, 3.95, bz - sg.uz * 3.28);
    sign.rotation.y = Math.atan2(-sg.ux, -sg.uz);
    group.add(sign);
    cafeSpots.push({ x: bx, z: bz, ux: sg.ux, uz: sg.uz, name: nm });
  }

  // ---- people
  const skinMats = [0xe0b48c, 0xc99a6e, 0xa9754c].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: .85 }));
  const shirtMats = [0xf2f2f2, 0x2f4f7a, 0x8a2f2f, 0x2f6f4a, 0x333333, 0xc9b24a, 0x6a4f8a].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: .9 }));
  const trouserMat = new THREE.MeshStandardMaterial({ color: 0x2a2f38, roughness: .92 });
  const G_LEG = new THREE.BoxGeometry(0.17, 0.84, 0.19);
  const G_TORSO = new THREE.BoxGeometry(0.44, 0.64, 0.26);
  const G_HEAD = new THREE.SphereGeometry(0.135, 8, 6);
  const G_ARM = new THREE.BoxGeometry(0.12, 0.56, 0.13);
  function makePerson(shirt, skin, standing) {
    const g = new THREE.Group();
    const legs = [];
    if (standing) {
      for (const sx of [-0.12, 0.12]) {
        const piv = new THREE.Group();
        piv.position.set(sx, 0.86, 0);
        const leg = new THREE.Mesh(G_LEG, trouserMat);
        leg.position.y = -0.42;
        piv.add(leg);
        g.add(piv);
        legs.push(piv);
      }
    } else {
      const lap = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.2, 0.5), trouserMat);
      lap.position.set(0, 0.46, 0.16); g.add(lap);
    }
    const torso = new THREE.Mesh(G_TORSO, shirt);
    torso.position.y = standing ? 1.18 : 0.78; torso.castShadow = true; g.add(torso);
    const head = new THREE.Mesh(G_HEAD, skin);
    head.position.y = standing ? 1.66 : 1.26; g.add(head);
    for (const sx of [-0.28, 0.28]) {
      const arm = new THREE.Mesh(G_ARM, shirt);
      arm.position.set(sx, standing ? 1.16 : 0.76, 0);
      g.add(arm);
    }
    return { g, legs };
  }

  // the tea kiosk
  const kSeg = segInfo(midI);
  const kx = kSeg.a.x + kSeg.ux * 12, kz = kSeg.a.z + kSeg.uz * 12;
  const kioskMat = new THREE.MeshStandardMaterial({ color: 0x2f6f8f, roughness: .82 });
  const kioskBody = new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.8, 2.8), kioskMat);
  kioskBody.position.set(kx, 1.4, kz); kioskBody.rotation.y = kSeg.ang; kioskBody.castShadow = true;
  group.add(kioskBody);
  const kioskTop = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.18, 3.4), awnMats[0]);
  kioskTop.position.set(kx, 2.95, kz); kioskTop.rotation.y = kSeg.ang;
  group.add(kioskTop);
  const kioskCounter = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.14, 0.7), woodMat);
  kioskCounter.position.set(kx - kSeg.ux * 1.55, 1.05, kz - kSeg.uz * 1.55);
  kioskCounter.rotation.y = kSeg.ang;
  group.add(kioskCounter);
  const kioskSign = new THREE.Mesh(new THREE.PlaneGeometry(3.0, 0.75), new THREE.MeshBasicMaterial({ map: poiTexture('كشك الشاي', 'cafe') }));
  kioskSign.position.set(kx - kSeg.ux * 1.45, 2.55, kz - kSeg.uz * 1.45);
  kioskSign.rotation.y = Math.atan2(-kSeg.ux, -kSeg.uz);
  group.add(kioskSign);
  const keeper = makePerson(shirtMats[4], skinMats[1], false);
  keeper.g.position.set(kx + kSeg.ux * 0.2, 0, kz + kSeg.uz * 0.2);
  keeper.g.rotation.y = Math.atan2(-kSeg.ux, -kSeg.uz);
  group.add(keeper.g);

  // tea tables + chairs + seated people around the kiosk
  for (let i = 0; i < 7; i++) {
    const side = i % 2 ? 1 : -1;
    const along = (i - 3) * 4.4;
    const tx = kx + kSeg.dx / kSeg.L * along - kSeg.ux * (5.5 + (i % 3) * 2.2) * side * 0.4 - kSeg.ux * 2.0;
    const tz = kz + kSeg.dz / kSeg.L * along - kSeg.uz * (5.5 + (i % 3) * 2.2) * side * 0.4 - kSeg.uz * 2.0;
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.07, 12), tableMat);
    top.position.set(tx, 0.74, tz); top.castShadow = true; group.add(top);
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.74, 6), tableMat);
    leg.position.set(tx, 0.37, tz); group.add(leg);
    for (let c = 0; c < 2; c++) {
      const ca = kSeg.ang + (c ? 0 : Math.PI);
      const cx2 = tx + Math.sin(ca) * 1.05, cz2 = tz + Math.cos(ca) * 1.05;
      const ch = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.06, 0.46), chairMat);
      ch.position.set(cx2, 0.45, cz2); ch.rotation.y = ca; group.add(ch);
      for (const [ox, oz] of [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]]) {
        const l2 = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.45, 0.05), chairMat);
        l2.position.set(cx2 + ox, 0.22, cz2 + oz); group.add(l2);
      }
      if (c === 0 && i % 2 === 0) {
        const p = makePerson(shirtMats[(i + c) % shirtMats.length], skinMats[i % skinMats.length], false);
        p.g.position.set(cx2, 0, cz2);
        p.g.rotation.y = Math.atan2(tx - cx2, tz - cz2);
        group.add(p.g);
      }
    }
  }

  // parked cars along the land edge: real models, loaded once the street is up
  const carSpots = [];
  const carCols = [0xb8b8bc, 0x8f2f2f, 0x2f4f7a, 0xe8e8ea, 0x2f5f3f, 0xc9b24a];
  for (let i = 5; i < pts.length - 5; i += 9) {
    const sg = segInfo(i);
    carSpots.push({ x: sg.a.x + sg.ux * 27.5, z: sg.a.z + sg.uz * 27.5, rot: Math.atan2(sg.dx, sg.dz) });
    if (!COR_PROPS) {
      const px2 = sg.a.x + sg.ux * 27.5, pz2 = sg.a.z + sg.uz * 27.5;
      const bodyMat = new THREE.MeshStandardMaterial({ color: carCols[i % carCols.length], roughness: .45, metalness: .3 });
      const cb = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.78, 4.3), bodyMat);
      cb.position.set(px2, 0.62, pz2); cb.rotation.y = sg.ang; cb.castShadow = true; group.add(cb);
      const cab = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.66, 2.2), new THREE.MeshStandardMaterial({ color: 0x1d2b36, roughness: .2, metalness: .5 }));
      cab.position.set(px2, 1.3, pz2); cab.rotation.y = sg.ang; group.add(cab);
    }
  }
  // street lamps and benches from the ready models
  const lampSpots = [];
  for (let i = 4; i < pts.length - 4; i += 6) {
    const sg = segInfo(i);
    lampSpots.push({ x: sg.a.x + sg.ux * 4.4, z: sg.a.z + sg.uz * 4.4, rot: Math.atan2(sg.dx, sg.dz) });
  }
  const benchSpots = [];
  for (let i = 7; i < pts.length - 7; i += 5) {
    const sg = segInfo(i);
    benchSpots.push({ x: sg.a.x + sg.ux * 6.6, z: sg.a.z + sg.uz * 6.6, rot: Math.atan2(-sg.ux, -sg.uz) });
  }

  // walkers on the promenade
  const walkers = [];
  for (let i = 0; i < 16; i++) {
    const idx = 4 + Math.floor((i / 16) * (pts.length - 10));
    const sg = segInfo(idx);
    const lat = 5 + ((i * 7) % 22);
    const p = makePerson(shirtMats[i % shirtMats.length], skinMats[i % skinMats.length], true);
    p.g.scale.setScalar(0.97 + ((i * 13) % 7) / 40);
    group.add(p.g);
    walkers.push({ g: p.g, legs: p.legs, a: sg.a, b: sg.b, L: sg.L, ux: sg.ux, uz: sg.uz, lat,
      u: ((i * 37) % 100) / 100, dir: i % 3 === 0 ? -1 : 1, speed: 1.0 + ((i * 11) % 5) / 10, ph: i * 1.7 });
  }
  cornicheWalkers = walkers;

  // ---- one shader sea strip that follows the coast: turquoise at the wall, deep blue at the horizon
  if (USE_SEA_SHADER && seaFrames.length > 2) {
    seaFrames.push(seaFrames[seaFrames.length - 1]);
    const DISTS = [0, 4, 12, 30, 70, 160, 400, 900, 2000];
    const N = DISTS.length;
    const pos = [], shore = [], idx = [];
    for (let i = 0; i < seaFrames.length; i++) {
      const f = seaFrames[i];
      for (let j = 0; j < N; j++) {
        const d = DISTS[j];
        pos.push(f.x + f.sx * d, 0.9, f.z + f.sz * d);
        shore.push(d / 2000);
      }
    }
    for (let i = 0; i < seaFrames.length - 1; i++) {
      for (let j = 0; j < N - 1; j++) {
        const a0 = i * N + j, b0 = (i + 1) * N + j, c0 = (i + 1) * N + j + 1, d0 = i * N + j + 1;
        idx.push(a0, b0, c0, a0, c0, d0);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('aShore', new THREE.Float32BufferAttribute(shore, 1));
    geo.setIndex(idx);
    seaMeshRef = new THREE.Mesh(geo, seaMat);
    seaMeshRef.frustumCulled = false;
    seaMeshRef.renderOrder = -1;
    group.add(seaMeshRef);
  }

  // ---- palms: a bent trunk and nine drooping fronds, instanced for the whole promenade
  if (COR_PALM && palmSpots.length) {
    const trunkGeo = new THREE.CylinderGeometry(0.15, 0.27, 7.4, 7, 5, true);
    {
      const tp = trunkGeo.attributes.position;
      for (let i = 0; i < tp.count; i++) {
        const k = (tp.getY(i) + 3.7) / 7.4;
        tp.setX(i, tp.getX(i) + k * k * 0.85);
      }
      trunkGeo.translate(0, 3.7, 0);
      trunkGeo.computeVertexNormals();
    }
    const trunkIM = new THREE.InstancedMesh(trunkGeo, trunkMat, palmSpots.length);
    trunkIM.castShadow = true;
    const frondGeo = new THREE.PlaneGeometry(0.62, 3.4, 1, 6);
    {
      const fp = frondGeo.attributes.position;
      for (let i = 0; i < fp.count; i++) {
        const y = fp.getY(i);
        const t = (y + 1.7) / 3.4;
        const w = Math.max(0.06, 1 - Math.pow(t, 1.5) * 0.9);
        fp.setX(i, fp.getX(i) * w);
        fp.setZ(i, Math.sin(t * Math.PI * 0.75) * 1.0 - t * t * 0.55);
      }
      frondGeo.translate(0, 1.7, 0);
      frondGeo.computeVertexNormals();
    }
    const frondMat = new THREE.MeshStandardMaterial({ color: 0x3f8f3a, roughness: 0.86, side: THREE.DoubleSide });
    const NF = 9;
    const frondIM = new THREE.InstancedMesh(frondGeo, frondMat, palmSpots.length * NF);
    frondIM.castShadow = true;
    const mtx = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = new THREE.Vector3(), scl = new THREE.Vector3();
    const local = new THREE.Matrix4(), out = new THREE.Matrix4();
    const axisY = new THREE.Vector3(0, 1, 0);
    palmSpots.forEach((sp, i) => {
      const sc = sp.s || 1;
      pos.set(sp.x, 0.53, sp.z);
      q.setFromAxisAngle(axisY, sp.rot || 0);
      scl.set(sc, sc, sc);
      mtx.compose(pos, q, scl);
      trunkIM.setMatrixAt(i, mtx);
      for (let k = 0; k < NF; k++) {
        const a = (k / NF) * Math.PI * 2 + sp.rot * 0.5;
        local.makeRotationY(a);
        local.multiply(new THREE.Matrix4().makeRotationX(-0.55 - (k % 3) * 0.16));
        local.setPosition(0, 7.0 * sc, 0);
        out.multiplyMatrices(mtx, local);
        frondIM.setMatrixAt(i * NF + k, out);
      }
    });
    trunkIM.instanceMatrix.needsUpdate = true;
    frondIM.instanceMatrix.needsUpdate = true;
    trunkIM.frustumCulled = false;
    frondIM.frustumCulled = false;
    group.add(trunkIM);
    group.add(frondIM);
    window.__palms = palmSpots.length;
  }

  // the ready-made props (lamps, benches, parked cars) stream in behind the street
  window.__cornicheSpots = { palms: palmSpots, cars: carSpots, lamps: lampSpots, benches: benchSpots };
  if (COR_PROPS && !QS.includes('noprops')) {
    import('./cornicheprops.js')
      .then((m) => m.initCornicheProps(scene, window.__cornicheSpots))
      .catch((e) => console.warn('corniche props', e && e.message));
  }

  scene.add(group);
  const midP = pts[midI];
  const nnx = mnx, nnz = mnz;
  const landSignMid = (midP.x + nnx * 40 - anchor.x) ** 2 + (midP.z + nnz * 40 - anchor.z) ** 2
    > (midP.x - nnx * 40 - anchor.x) ** 2 + (midP.z - nnz * 40 - anchor.z) ** 2 ? -1 : 1;
  cornicheInfo = { x: midP.x, z: midP.z, land: { x: nnx * landSignMid, z: nnz * landSignMid }, group,
    kiosk: { x: kx, z: kz }, dir: { x: kSeg.dx / kSeg.L, z: kSeg.dz / kSeg.L }, cafes: cafeSpots };
  window.__corniche = cornicheInfo;
}

// ---------------------------------------------------------------------------
//  the riders talk: every trip is a small story, not just a fare
const RIDER_TALK = {
  student: {
    hi: ['معاك يا معلم؟ الجامعة بس', 'أنا رايح المحاضرة، متأخر خلاص', 'لو تقدر تجري شوية، عندي امتحان'],
    mid: ['أنا لسه مذاكرتش، ربنا يستر', 'والدي مش عارف إني باخد الميكروباص ده', 'الطريق ده زحمة كل يوم الصبح'],
    bye: ['شكراً يا معلم، ربنا يكرمك', 'خد الباقي، أنا اتأخرت خلاص'],
  },
  worker: {
    hi: ['على الورشة يا باشا، ورايا شغل', 'نزّلني عند أول الشارع', 'أنا مستعجل، الشغل مش بيستنى'],
    mid: ['الأسطى بيخصم مننا على أي تأخير', 'النهاردة الشغل كتير والفلوس قليلة', 'لو ربنا كرمنا نخلص بدري'],
    bye: ['ربنا يسهل، شكراً يا معلم', 'على طول بمشي معاك، عربيتك نضيفة'],
  },
  elder: {
    hi: ['بالراحة عليا يا ابني، ضهري تعبان', 'أنا رايح للدكتور في المنشية', 'خد وقتك، مش مستعجل'],
    mid: ['زمان الشارع ده كان كله ترام', 'أنا ساكن هنا من زمان أوي', 'الشباب دلوقتي بيجروا بالعربيات'],
    bye: ['ربنا يخليك، الفلوس في إيدك', 'سلامتك، ربنا يحفظك'],
  },
  woman: {
    hi: ['الشارع اللي بعده يا معلم', 'معاك لحد سيدي جابر؟', 'بالراحة في المطبات لو سمحت'],
    mid: ['الولاد مستنيين في البيت', 'السوق النهاردة غالي أوي', 'الجو النهاردة أحسن من امبارح'],
    bye: ['شكراً، مع السلامة', 'ربنا يكرمك يا ابني'],
  },
  youth: {
    hi: ['يا معلم، على البحر', 'نزّلني عند الكورنيش', 'في مكان فاضي جنب الباب؟'],
    mid: ['شوف العربية دي، شكلها حلو', 'أنا نفسي أسوق ميكروباص زيك', 'البحر النهاردة هادي'],
    bye: ['تسلم يا معلم', 'لو رجعت تاني هكلمك'],
  },
  child: {
    hi: ['أنا رايح لماما', 'معايا خمسة جنيه بس', 'الشارع اللي فيه الكشك'],
    mid: ['ماما قالتلي مردش على الغريب', 'أنا بحب الميكروباص ده'],
    bye: ['شكراً يا عم'],
  },
};
const RIDER_KINDS = Object.keys(RIDER_TALK);
function riderKind(p) {
  if (!p.storyKind) p.storyKind = RIDER_KINDS[Math.floor(Math.random() * RIDER_KINDS.length)];
  return p.storyKind;
}


// ---------------------------------------------------------------------------
//  the one rider you remember: she rides twice, gives you her number, then asks
//  you out to the baladi café on the corner
const GIRL_NAMES = ['نور', 'سلمى', 'مريم', 'هبة', 'ياسمين', 'رنا', 'دعاء', 'آية', 'شروق', 'منة'];
const GIRL_LINES = {
  hi: ['أنا رايحة الشغل، نفس الطريق كل يوم', 'عربيتك نضيفة يا معلم', 'بحب الميكروباص الصبح، الشارع بيبقى حلو'],
  bye: ['شكراً، يمكن أشوفك تاني', 'خد رقمي، لو حبيت'],
  ask: 'تعالى نقعد على القهوة النهاردة؟ أنا فاضية بعد الشغل',
};
function girlName() { return GIRL_NAMES[Math.floor(Math.random() * GIRL_NAMES.length)] + ' ' + PHONE_FAMILIES[Math.floor(Math.random() * PHONE_FAMILIES.length)]; }
function markGirl(p) {
  if (!p || save.girlDone) return;
  if (p.girl) return;
  // roughly one rider in six is her, and only until the story is done
  if (Math.random() > 0.18) return;
  p.girl = true;
  p.girlName = girlName();
  p.storyKind = 'woman';
}
function girlRideDone(p) {
  if (!p || !p.girl) return;
  save.girlRides = (save.girlRides || 0) + 1;
  if (save.girlRides >= 2 && !save.girlNumber) {
    save.girlNumber = true;
    save.girlWho = p.girlName;
    try { registerPerson(p.girlName, 'بنت من الميكروباص — عايزة تخرج', 'girl'); } catch (e) {}
    toast(`خدت رقم ${p.girlName} — بقت في التليفون`);
    girlAskTimer = 45;
  }
}
let girlAskTimer = 0, girlAsked = false;
function girlAskTick(dt) {
  if (!save.girlNumber || save.girlAsked || girlAsked) return;
  girlAskTimer -= dt;
  if (girlAskTimer > 0) return;
  girlAsked = true;
  const el = document.getElementById('riderBubble');
  if (!el) return;
  el.querySelector('b').textContent = save.girlWho || 'نور';
  el.querySelector('span').textContent = GIRL_LINES.ask;
  el.querySelector('.rbBtns').classList.remove('hidden');
  el.classList.remove('hidden');
  riderEventOpen = true;
  riderEventPax = { pendingEvent: {
    yes: { rep: 6, money: -40, say: '' }, no: { rep: -2, money: 0, say: '' },
    yesT: 'وعد — القهوة ٩ بالليل (٤٠ جنيه)', noT: 'قلت لها معلش، مشغول',
  } };
  save.girlAsked = true;
}

// a moment in the trip where the rider asks for something and the answer matters
const RIDER_EVENTS = [
  {
    line: 'ممكن توقفني دقيقة أشتري حاجة من الكشك؟',
    yes: { rep: 3, money: 0, say: 'خد وقتك، مستنيك' },
    no: { rep: -3, money: 0, say: 'معلش، أنا مستعجل' },
    yesT: 'وقف، والراكب رجع شاكر', noT: 'الراكب زعل وسكت',
  },
  {
    line: 'خد عشرة جنيه زيادة ووصّلني بسرعة، عندي ميعاد',
    yes: { rep: -1, money: 10, say: 'تحت أمرك، هجري شوية' },
    no: { rep: 2, money: 0, say: 'لأ شكراً، الأمان أهم' },
    yesT: 'خدت ١٠ جنيه زيادة', noT: 'فضلت ماشي بالراحة',
  },
  {
    line: 'نسيت موبايلي على الكرسي، ممكن ترجعهولي؟',
    yes: { rep: 4, money: 20, say: 'طبعاً، خده' },
    no: { rep: -6, money: 60, say: 'مش لاقيه' },
    yesT: 'رجّعت الموبايل وخدت ٢٠ جنيه', noT: 'خدت الموبايل — سمعتك نزلت',
  },
  {
    line: 'الطفل بيعيط من المطبات، ممكن تهدي شوية؟',
    yes: { rep: 3, money: 0, say: 'حاضر، ههدي' },
    no: { rep: -2, money: 0, say: 'معلش، الطريق طويل' },
    yesT: 'هدّيت والطفل سكت', noT: 'الطفل فضل يعيط',
  },
  {
    line: 'أنا مش من هنا، في طريق أقصر للكورنيش؟',
    yes: { rep: 2, money: 15, say: 'أيوه، خد الشارع اللي ورا الجامع' },
    no: { rep: 0, money: 0, say: 'أنا كمان مش متأكد' },
    yesT: 'دلّيته وخدت ١٥ جنيه زيادة', noT: 'سيبته يدور على طريقه',
  },
  {
    line: 'الراجل اللي جنبي تعبان، ممكن نوصّله للدكتور الأول؟',
    yes: { rep: 5, money: -5, say: 'طبعاً، بنروح للدكتور' },
    no: { rep: -5, money: 0, say: 'معلش، مشوارك أنت الأول' },
    yesT: 'ساعدت راكب تعبان — سمعتك زادت', noT: 'كمّلت مشوارك',
  },
];
let riderEventT = 0, riderEventOpen = false, riderEventPax = null;
function riderEventClose() {
  riderEventOpen = false;
  riderEventPax = null;
  const el = document.getElementById('riderBubble');
  if (el) { el.classList.add('hidden'); const bt = el.querySelector('.rbBtns'); if (bt) bt.classList.add('hidden'); }
}
function riderEventAnswer(yes) {
  if (!riderEventOpen) return;
  const p = riderEventPax, ev2 = p && p.pendingEvent;
  riderEventClose();
  if (!p || !ev2) return;
  const k = yes ? ev2.yes : ev2.no;
  if (k.money) { save.money = Math.max(0, (save.money || 0) + k.money); }
  save.rep = Math.max(0, Math.min(100, (save.rep || 50) + (k.rep || 0)));
  toast((yes ? ev2.yesT : ev2.noT) + (k.rep ? ` (سمعة ${k.rep > 0 ? '+' : ''}${k.rep})` : ''));
  p.pendingEvent = null;
}
function riderEventMaybe(dt) {
  if (riderEventOpen) return;
  riderEventT += dt;
  if (riderEventT < 38) return;
  riderEventT = 0;
  const riding = (pax && pax.list ? pax.list : []).filter((p) => p.state === 'sit' || p.state === 'ride');
  if (!riding.length) return;
  const p = riding[Math.floor(Math.random() * riding.length)];
  const ev2 = RIDER_EVENTS[Math.floor(Math.random() * RIDER_EVENTS.length)];
  p.pendingEvent = ev2;
  riderEventPax = p;
  riderEventOpen = true;
  const el = document.getElementById('riderBubble');
  if (!el) return;
  el.querySelector('b').textContent = (p.phoneContact && p.phoneContact.name) || 'راكب';
  el.querySelector('span').textContent = ev2.line;
  const bt = el.querySelector('.rbBtns');
  if (bt) bt.classList.remove('hidden');
  el.classList.remove('hidden');
  riderBubbleT = 0;
}
try { document.getElementById('rbYes').addEventListener('click', () => riderEventAnswer(true)); } catch (e) {}
try { document.getElementById('rbNo').addEventListener('click', () => riderEventAnswer(false)); } catch (e) {}

let riderBubbleT = 0, riderTalkT = 0;
function riderSay(p, stage) {
  const el = document.getElementById('riderBubble');
  if (!el || !p) return;
  const kind = RIDER_TALK[riderKind(p)];
  const lines = kind && kind[stage];
  if (!lines || !lines.length) return;
  const line = lines[Math.floor(Math.random() * lines.length)];
  const who = (p.phoneContact && p.phoneContact.name) || 'راكب';
  const b = el.querySelector('b'), sp = el.querySelector('span');
  if (b) b.textContent = who;
  if (sp) sp.textContent = line;
  el.classList.remove('hidden');
  riderBubbleT = 6.5;
  try { paxTalked = (paxTalked || 0) + 1; } catch (e) {}
}
let paxTalked = 0;
function riderBubbleTick(dt) {
  const el = document.getElementById('riderBubble');
  if (!el) return;
  if (riderBubbleT > 0) {
    riderBubbleT -= dt;
    if (riderBubbleT <= 0) el.classList.add('hidden');
  }
  if (!pax || !car) return;
  riderTalkT += dt;
  if (riderTalkT > 22 && riderBubbleT <= 0) {
    riderTalkT = 0;
    const riding = (pax.list || []).filter((p) => p.state === 'sit' || p.state === 'ride');
    if (riding.length) riderSay(riding[Math.floor(Math.random() * riding.length)], 'mid');
  }
}

function registerRider(p) {
  if (!p) return null;
  if (p.phoneContact) return p.phoneContact;
  const name = PHONE_NAMES[Math.floor(Math.random() * PHONE_NAMES.length)] + ' ' + PHONE_FAMILIES[Math.floor(Math.random() * PHONE_FAMILIES.length)];
  const where = (p.dest && p.dest.n) ? p.dest.n : 'إسكندرية';
  const c = registerPerson(name, 'راكب — رايح ' + where, 'rider');
  p.phoneContact = c;
  try { markGirl(p); } catch (e) {}
  try { riderSay(p, 'hi'); } catch (e) {}
  return c;
}
function phoneTxAdd(label, amount) {
  save.phoneTx = save.phoneTx || [];
  save.phoneTx.unshift({ label, amount, at: Date.now() });
  if (save.phoneTx.length > 24) save.phoneTx.length = 24;
  writeSave();
}
function phonePlaces() {
  const out = [];
  const home = (window.__houseDbg && window.__houseDbg.picked) ? { x: window.__houseDbg.picked[0], z: window.__houseDbg.picked[1] } : null;
  if (home) out.push({ id: 'home', name: 'البيت', type: 'home', x: home.x, z: home.z, note: 'تنام وتاكل' });
  for (let i = 0; i < stands.length; i++) {
    out.push({ id: 'stand' + i, name: stands[i].name, type: 'stop', x: stands[i].x, z: stands[i].z, note: 'موقف ميكروباص' });
  }
  const fuels = (fuelStations || []).slice(0, 4);
  for (let i = 0; i < fuels.length; i++) {
    out.push({ id: 'fuel' + i, name: fuels[i].n || 'بنزينة', type: 'fuel', x: fuels[i].x, z: fuels[i].z, note: 'بنزين' });
  }
  if (world && world.districts) {
    const p = car ? car.pos : { x: 0, z: 0 };
    const near = world.districts.slice().sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z)).slice(0, 4);
    for (let i = 0; i < near.length; i++) {
      const d = near[i];
      if (!d || !d.n) continue;
      out.push({ id: 'dist' + i, name: d.n, type: 'work', x: d.x, z: d.z, note: 'حي في إسكندرية' });
    }
  }
  return out;
}
function phoneState() {
  const p = car ? car.pos : { x: 0, z: 0 };
  return {
    playerName: 'جاسر',
    balance: Math.round(save.phoneCredit || 0),
    currency: 'جنيه',
    carLabel: 'ميكروباص إسكندرية',
    clock: `${String(Math.floor(save.clock)).padStart(2, '0')}:${String(Math.floor((save.clock % 1) * 60)).padStart(2, '0')}`,
    battery: 76,
    signal: 4,
    position: { x: p.x, z: p.z, label: nearestDistrict(p.x, p.z) },
    places: phonePlaces(),
    contacts: (save.phoneContacts || []).map((c) => ({ id: c.id, name: c.name, number: c.number, note: c.note })),
    transactions: save.phoneTx || [],
  };
}
function phoneNameThreads() {
  if (!phone) return;
  try {
    const st = phone.getState();
    if (!Array.isArray(st.threads)) st.threads = [];
    let changed = false;
    for (const c of (save.phoneContacts || [])) {
      const t = st.threads.find((x) => x && x.id === c.id);
      if (!t) {
        st.threads.push({ id: c.id, name: c.name, subtitle: c.note || '', messages: [] });
        changed = true;
      } else if (t.name !== c.name || (!t.subtitle && c.note)) {
        t.name = c.name;
        if (!t.subtitle) t.subtitle = c.note || '';
        changed = true;
      }
    }
    if (changed && phone.isOpen()) phone.setState({});
  } catch (e) {}
}
function phoneSync() {
  if (!phone) return;
  phoneNameThreads();
  try {
    const st = phoneState();
    phone.setState({ balance: st.balance, clock: st.clock, position: st.position, places: st.places, transactions: st.transactions, contacts: st.contacts });
  } catch (e) {}
}
let phoneCallTimer = 0, phoneNextCall = 0, phoneLastCaller = null;
function phoneTick(dt) {
  if (!phone || !car) return;
  phoneCallTimer += dt;
  if (phoneCallTimer < 1) return;
  phoneCallTimer = 0;
  phoneSync();
  // an incoming call from somebody you actually know, now and then while you drive
  if (phone.isOpen()) return;
  if (Math.abs(car.speed) < 3) return;
  if (!phoneNextCall) phoneNextCall = 100 + Math.random() * 120;
  phoneNextCall -= 1;
  if (phoneNextCall > 0) return;
  const list = (save.phoneContacts || []).filter((c) => c.tag === 'rider' || c.tag === 'garage' || c.tag === 'fuel');
  if (!list.length) { phoneNextCall = 60; return; }
  const c = list[Math.floor(Math.random() * list.length)];
  phoneLastCaller = c;
  phoneNextCall = 150 + Math.random() * 180;
  try {
    phone.incomingCall({ name: c.name, number: c.number, reason: c.tag === 'rider' ? 'عايز مشوار' : (c.tag === 'garage' ? 'الجراج' : 'البنزينة') });
  } catch (e) {}
}
function phoneReplyFor(c) {
  const pool = PHONE_REPLIES[(c && c.tag) || 'default'] || PHONE_REPLIES.default;
  return pool[Math.floor(Math.random() * pool.length)];
}
function initPhone() {
  if (phone || !window.Mashrou3Phone) return null;
  phone = window.Mashrou3Phone.create({
    state: phoneState(),
    persistThreads: true,
    on: {
      navigate(p) {
        if (!p) return;
        navDest = { x: p.x, z: p.z };
        toast('الوجهة: ' + p.name);
      },
      recharge(p) {
        const amount = Math.round(Number(p.amount) || 0);
        if (amount <= 0) return;
        if ((save.money || 0) < amount) {
          try { phone.notify('معاكش ' + amount + ' جنيه كاش'); } catch (e) {}
          toast('مفيش كاش كفاية للشحن');
          return;
        }
        save.money -= amount;
        save.phoneCredit = Math.round((save.phoneCredit || 0) + amount);
        phoneTxAdd('شحن من الكاش', amount);
        writeSave(); updateHud(true);
        try { phone.setState({ balance: save.phoneCredit, transactions: save.phoneTx }); phone.notify('تم شحن ' + amount + ' جنيه'); } catch (e) {}
        toast('شحنت ' + amount + ' جنيه من الكاش');
      },
      call(p) {
        const c = (save.phoneContacts || []).find((x) => x.name === (p && p.name));
        setTimeout(() => {
          try {
            if (!phone || !phone.isOpen()) return;
            phone.callActive({ name: (p && p.name) || 'رقم' });
            if (c) phone.receiveMessage({ threadId: c.id, text: phoneReplyFor(c), from: 'them', name: c.name });
          } catch (e) {}
        }, 2200);
      },
      answer(p) {
        const c = (save.phoneContacts || []).find((x) => x.name === (p && p.name)) || phoneLastCaller;
        setTimeout(() => { try { phone.callActive({ name: (p && p.name) || (c && c.name) || 'مكالمة' }); } catch (e) {} }, 500);
        if (c) toast('بنتكلم مع ' + c.name);
      },
      decline(p) {
        toast('قفلت على ' + ((p && p.name) || 'الرقم'));
      },
      hangup(p) {
        const secs = Math.round((p && p.seconds) || 0);
        const c = (save.phoneContacts || []).find((x) => x.name === (p && p.call && p.call.name)) || phoneLastCaller;
        if (c && c.tag === 'rider' && secs >= 6) {
          save.money += 8;
          phoneTxAdd('بقشيش من ' + c.name, -8);
          writeSave(); updateHud(true);
          toast('بعتلك ٨ جنيه بقشيش');
        } else {
          toast('قفلت المكالمة' + (secs ? ' — ' + secs + ' ثانية' : ''));
        }
      },
      message(p) {
        const c = (save.phoneContacts || []).find((x) => x.id === (p && p.threadId));
        try { phoneNameThreads(); } catch (e) {}
        setTimeout(() => {
          try { if (phone) phone.receiveMessage({ threadId: p.threadId, text: phoneReplyFor(c), from: 'them', name: c ? c.name : undefined }); } catch (e) {}
        }, 1400 + Math.random() * 1200);
      },
      contactsChange(p) {
        const list = (p && p.contacts) || [];
        save.phoneContacts = list.map((c) => ({ id: c.id, name: c.name, number: c.number, note: c.note, tag: ((save.phoneContacts || []).find((x) => x.id === c.id) || {}).tag || 'default' }));
        writeSave();
      },
      open() { if (car) { try { car.brake = 1; } catch (e) {} } },
      settings(p) {
        const st = p.settings || {};
        if (typeof st.sound === 'boolean') { settings.muted = !st.sound; applySettings(); saveSettings(); setMuteUI(); }
        if (st.quality && settings.quality !== st.quality) { settings.quality = st.quality; saveSettings(); applyQuality(st.quality); }
      },
    },
  });
  window.__phone = () => phone;
  window.__paxRef = () => pax;
  window.__contacts = () => save.phoneContacts;
  window.__addRiderContact = () => registerRider({ dest: { n: 'المنشية' } });
  // seed the people the driver already deals with
  registerPerson('أسطى محمود', 'الجراج — دهان وعربيات', 'garage');
  registerPerson('عم صابر', 'بنزينة التعاون', 'fuel');
  registerPerson('البيت', 'بيتك', 'home');
  return phone;
}
$('btnHomeDoor').addEventListener('click', () => { if (home) openHome(); });
$('roomClose').addEventListener('click', closeHome);
$('roomOut').addEventListener('click', closeHome);
$('roomSleep').addEventListener('click', () => {
  save.energy = Math.min(100, 60 + Math.round(homeComfort() * 0.45));
  save.hunger = Math.max(0, save.hunger - 10);
  writeSave(); updateHud(true);
  closeHome();
  showDaySummary();
});
$('dsClose').addEventListener('click', () => { const c = $('daySum'); if (c) c.classList.add('hidden'); });
$('dsNext').addEventListener('click', newDay);
$('roomEat').addEventListener('click', () => {
  if (save.money < 20) { toast('مفيش فلوس كفاية'); return; }
  save.money -= 20;
  save.hunger = Math.min(100, save.hunger + 48);
  save.energy = Math.min(100, save.energy + 8);
  writeSave(); updateHud(true);
  toast('أكلت من المطبخ');
});
$('roomPhoneBtn').addEventListener('click', () => { const ph = initPhone(); if (ph) { phoneSync(); ph.open(); } });
$('btnTablet').addEventListener('click', () => {
  const ph = initPhone();
  if (ph) { phoneSync(); ph.open(); return; }
  $('tablet').classList.toggle('hidden');
});
$('tbRadio').addEventListener('click', () => toast('الراديو شغال — إذاعة إسكندرية'));
$('tbShop').addEventListener('click', () => { $('tablet').classList.add('hidden'); openShop('buses'); });

function updateTablet() {
  if (!car) return;
  const t = $('tablet');
  if (t.classList.contains('hidden')) return;
  $('tbSpeed').textContent = Math.round(Math.abs(car.speed) * 3.6);
  $('tbGear').textContent = gearText(car.gear);
  $('tbFuel').textContent = save.fuel.toFixed(0);
  $('tbMoney').textContent = Math.round(save.money);
  $('tbPax').textContent = pax ? pax.pax : 0;
  $('tbDistrict').textContent = nearestDistrict(car.pos.x, car.pos.z);
  const pct = clamp((save.fuel / save.tankMax) * 100, 0, 100);
  $('tbFuelFill').style.width = `${pct}%`;
  $('tbFuelFill').style.background = pct < 15
    ? 'linear-gradient(90deg,#ef4444,#f97316)' : 'linear-gradient(90deg,#38bdf8,#22d3ee)';
  const d = new Date();
  if (bmOpen) drawBigMap();
  const tbTrip = $('tbTrip');
  if (tbTrip) tbTrip.textContent = `العداد: ${trip.fares} جنيه · ${trip.riders} مشوار`;
  $('tbClock').textContent = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function syncCabin() {
  if (!cabinSeats || !pax) return;
  const n = Math.min(pax.pax, cabinSeatPos.length);
  while (cabinSeats.children.length > n) cabinSeats.remove(cabinSeats.children[cabinSeats.children.length - 1]);
  while (cabinSeats.children.length < n) {
    const i = cabinSeats.children.length;
    const ch = makeCharacter(pickKind(i * 13.7 + 4), 'sit');
    ch.root.position.set(cabinSeatPos[i][0], cabinSeatPos[i][1], cabinSeatPos[i][2]);
    ch.root.userData.bill = ch;
    cabinSeats.add(ch.root);
  }
}

window.__tp = (x, z, h) => {
  if (!car) return;
  let best = null, bd = 1e9;
  const inClip = (px, pz) => px > CLIP.x0 + 80 && px < CLIP.x1 - 80 && pz > CLIP.z0 + 80 && pz < CLIP.z1 - 80;
  for (const e of world.graph.edges) {
    for (let i = 0; i < e.pts.length - 1; i++) {
      const a = e.pts[i], b = e.pts[i + 1];
      const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
      if (!inClip(a[0], a[1]) || !inClip(b[0], b[1])) continue;
      const d = (mx - x) ** 2 + (mz - z) ** 2;
      if (d < bd) { bd = d; best = { mx, mz, h: Math.atan2(b[0] - a[0], b[1] - a[1]) }; }
    }
  }
  if (best) { car.pos.x = best.mx; car.pos.z = best.mz; car.heading = best.h; }
  else { car.pos.x = x; car.pos.z = z; }
  if (h !== undefined) car.heading = h;
  car.speed = 0;
  van.group.position.set(car.pos.x, 0, car.pos.z);
  van.group.rotation.y = car.heading;
  camera.position.set(car.pos.x - Math.sin(car.heading) * 11, 4.8, car.pos.z - Math.cos(car.heading) * 11);
  camera.lookAt(car.pos.x + Math.sin(car.heading) * 7, 1.9, car.pos.z + Math.cos(car.heading) * 7);
};
window.__save = save; window.__renderer = renderer; window.__settings = settings; try { Object.defineProperty(window, '__pax', { get: () => pax, configurable: true }); } catch (e) { window.__pax = pax; }
window.__scene = scene; window.__camera = camera; window.__rayCtor = THREE.Raycaster; window.__box3 = THREE.Box3; window.__mat4 = THREE.Matrix4; window.__vec3 = THREE.Vector3; window.__quat = THREE.Quaternion; window.__setPos = (x, z, h) => {
  if (!car) return;
  car.pos.x = x; car.pos.z = z; car.speed = 0;
  if (h !== undefined) car.heading = h;
  van.group.position.set(x, 0, z);
};
window.__dbg = () => {
  const n = pax ? pax.nearestWaiting(car) : null;
  const st = car ? { x: Math.round(car.pos.x), z: Math.round(car.pos.z), speed: car.speed } : null;
  return { near: !!n, nd: n ? Math.round(Math.hypot(n.pos.x - car.pos.x, n.pos.z - car.pos.z)) : null,
    promptActive, running, started, pax: pax ? pax.pax : -1,
    promptHidden: document.getElementById('prompt').classList.contains('hidden'), st,
    list: pax ? pax.list.slice(0, 4).map((q) => ({ s: q.state, x: Math.round(q.pos.x), z: Math.round(q.pos.z) })) : [] };
};
window.__paxInfo = () => pax ? pax.list.map((p) => ({ x: Math.round(p.pos.x), z: Math.round(p.pos.z), state: p.state })) : [];
window.__input = input;
window.__daily = () => { dailyInit(); return { ...save.daily, goals: DAILY_GOALS.map((g) => [g.id, save.daily[g.key] || 0, g.need]) }; };
window.__dailyPaint = () => { dailyPaint(); return true; };
window.__girl = () => ({ rides: save.girlRides || 0, number: !!save.girlNumber, who: save.girlWho || null, asked: !!save.girlAsked });
window.__girlAsk = () => { save.girlNumber = true; save.girlWho = save.girlWho || 'نور الشامي'; save.girlAsked = false; girlAsked = false; girlAskTimer = 0; girlAskTick(1); return true; };
window.__riderEvent = () => { riderEventT = 99; riderEventMaybe(0); return riderEventOpen; };
window.__riderSay = (stage) => { const r = (pax && pax.list || []).find((p) => p.state === 'sit' || p.state === 'wait'); if (r) riderSay(r, stage || 'hi'); return !!r; };
window.__fuel = () => ({ fuel: +save.fuel.toFixed(2), tank: save.tankMax || 45 });
window.__nav3d = () => (navArrowA ? { vis: navArrowA.visible, x: +navArrowA.position.x.toFixed(1), z: +navArrowA.position.z.toFixed(1), rot: +navArrowA.rotation.y.toFixed(2) } : null);
window.__revState = () => ({ rev: reverseMode, gear: input.gear, auto: input.auto, running: typeof running !== 'undefined' ? running : null });
window.__drive = () => ({ auto: input.auto, saveMode: save.mode, throttle: input.throttle, carThrottle: car ? car.throttle : -1, clutch: car ? car.clutch : -1, inputClutch: input.clutch,
  running, started, paused, vis: document.visibilityState, speed: car ? car.speed : 0, rpm: car ? car.rpm : 0,
  gear: car ? car.gear : -1, stalled: car ? car.stalled : null });
window.__state = () => car ? {
  x: Math.round(car.pos.x), z: Math.round(car.pos.z), speed: car.speed,
  gear: car.gear, rpm: Math.round(car.rpm), stalled: car.stalled, pax: pax ? pax.pax : 0,
  money: save.money, fps: window.__fps,
} : null;

setTimeout(() => {
  const l = document.getElementById('loading');
  if (l && !l.classList.contains('hidden')) {
    console.warn('loading watchdog fired — showing the menu anyway');
    l.classList.add('hidden');
  }
}, 100000);

boot().catch((e) => {
  console.error(e);
  $('ldMsg').textContent = 'حصلت مشكلة في التحميل: ' + e.message;
});
