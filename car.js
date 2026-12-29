import * as THREE from 'three';
import { mikrobus } from './pack/loader.js';

// ---------------------------------------------------------------------------
//  الميكروباص: موديل إجرائي بتكستشر مرسوم بالكود + فيزيک سواقة مانيوال
//  كل الأصول هنا من صنعنا (مفيش موديلات خارجية) — رخصة three.js: MIT
// ---------------------------------------------------------------------------

export const CAR = {
  mass: 2350,
  wheelR: 0.36,
  wheelBase: 2.95,
  ratios: { '-1': -3.35, '0': 0, '1': 3.6, '2': 2.05, '3': 1.35, '4': 1.0, '5': 0.78 },
  final: 3.9,
  idle: 820,
  stallRpm: 460,
  redline: 5200,
  maxTorque: 190,
  maxBrake: 15000,
};

function tex(cv) {
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function sideTexture(mirror) {
  const W = 512, H = 160;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const c = cv.getContext('2d');
  // body
  c.fillStyle = '#f2f2ee'; c.fillRect(0, 0, W, H);
  // lower teal stripe
  c.fillStyle = '#0f6f74'; c.fillRect(0, H - 34, W, 34);
  c.fillStyle = '#e8a33d'; c.fillRect(0, H - 38, W, 5);
  // windows: three panes
  const panes = mirror ? [[26, 22, 120, 62], [158, 22, 118, 62], [288, 22, 100, 62]]
    : [[26, 22, 100, 62], [138, 22, 118, 62], [268, 22, 120, 62]];
  for (const [x, y, w, h] of panes) {
    const g = c.createLinearGradient(x, y, x + w, y + h);
    g.addColorStop(0, '#25405a'); g.addColorStop(0.45, '#4a7592'); g.addColorStop(1, '#1b3145');
    c.fillStyle = g;
    c.beginPath();
    c.roundRect(x, y, w, h, 8);
    c.fill();
    c.strokeStyle = 'rgba(255,255,255,.55)'; c.lineWidth = 2; c.stroke();
    // reflection streak
    c.fillStyle = 'rgba(255,255,255,.18)';
    c.beginPath();
    c.moveTo(x + w * 0.55, y); c.lineTo(x + w * 0.78, y); c.lineTo(x + w * 0.45, y + h); c.lineTo(x + w * 0.22, y + h);
    c.closePath(); c.fill();
  }
  // arabic route text on the stripe
  c.save();
  c.scale(1, 1);
  c.fillStyle = '#ffffff';
  c.font = 'bold 20px CairoAr, Tahoma, sans-serif';
  c.textAlign = 'center'; c.direction = 'rtl';
  c.fillText('مشروع إسكندرية', W / 2, H - 11);
  c.restore();
  return tex(cv);
}

function frontSignTexture() {
  const W = 512, H = 128;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const c = cv.getContext('2d');
  c.fillStyle = '#101a22'; c.fillRect(0, 0, W, H);
  c.fillStyle = '#ffd166';
  c.font = 'bold 62px CairoAr, Tahoma, sans-serif';
  c.textAlign = 'center'; c.direction = 'rtl';
  c.fillText('الرمل — السيوف', W / 2, H * 0.72);
  return tex(cv);
}

// ---------------------------------------------------------------------------
export function makeVan() {
  const g = new THREE.Group();

  const bodyMat = new THREE.MeshLambertMaterial({ color: 0xf4f3ee });
  const glassMat = new THREE.MeshLambertMaterial({ color: 0x2c4a63 });
  const darkMat = new THREE.MeshLambertMaterial({ color: 0x22262b });
  const chromeMat = new THREE.MeshLambertMaterial({ color: 0x9aa3ab });

  // ---- lower body
  const lower = new THREE.Mesh(new THREE.BoxGeometry(1.94, 1.02, 4.72), bodyMat);
  lower.userData.body = true;
  lower.position.y = 0.98;
  g.add(lower);

  // ---- cabin (tapered roof for a less boxy silhouette)
  const cabGeo = new THREE.BoxGeometry(1.9, 0.86, 4.5);
  {
    const p = cabGeo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      if (p.getY(i) > 0) { p.setX(i, p.getX(i) * 0.93); p.setZ(i, p.getZ(i) * 0.955); }
      else { p.setX(i, p.getX(i) * 1.01); }
    }
    cabGeo.computeVertexNormals();
  }
  const cabin = new THREE.Mesh(cabGeo, bodyMat);
  cabin.userData.body = true;
  cabin.position.set(0, 1.9, -0.06);
  g.add(cabin);

  // ---- side panels with texture
  const sideL = new THREE.Mesh(new THREE.PlaneGeometry(4.3, 0.94), new THREE.MeshLambertMaterial({ map: sideTexture(false) }));
  sideL.position.set(0.975, 1.85, -0.06);
  sideL.rotation.y = Math.PI / 2;
  const sideR = sideL.clone();
  sideR.material = new THREE.MeshLambertMaterial({ map: sideTexture(true) });
  sideR.position.x = -0.975;
  sideR.rotation.y = -Math.PI / 2;
  g.add(sideL, sideR);

  // ---- windshield (slanted) + rear glass
  const wind = new THREE.Mesh(new THREE.PlaneGeometry(1.72, 0.8), glassMat);
  wind.position.set(0, 1.95, 2.16);
  wind.rotation.x = -0.22;
  g.add(wind);

  const rear = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.62), glassMat);
  rear.position.set(0, 1.98, -2.26);
  rear.rotation.y = Math.PI;
  g.add(rear);

  // ---- route sign above the windshield
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.34), new THREE.MeshBasicMaterial({ map: frontSignTexture() }));
  sign.position.set(0, 2.42, 2.18);
  g.add(sign);

  // ---- bumpers / grille / lights
  const bumperF = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.3, 0.26), darkMat);
  bumperF.position.set(0, 0.58, 2.42);
  const bumperR = bumperF.clone();
  bumperR.position.z = -2.42;
  g.add(bumperF, bumperR);

  const grille = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.26, 0.1), darkMat);
  grille.position.set(0, 1.05, 2.38);
  g.add(grille);

  const lightMat = new THREE.MeshBasicMaterial({ color: 0xfff3c4 });
  for (const sx of [-1, 1]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.22, 0.08), lightMat);
    hl.position.set(sx * 0.66, 1.08, 2.38);
    g.add(hl);
  }
  const brakeMat = new THREE.MeshBasicMaterial({ color: 0x6b1414 });
  const brakeLights = [];
  for (const sx of [-1, 1]) {
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.4, 0.08), brakeMat.clone());
    tl.position.set(sx * 0.78, 1.32, -2.4);
    g.add(tl);
    brakeLights.push(tl);
  }
  const revMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const rev = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.16, 0.08), revMat);
  rev.position.set(0.42, 1.0, -2.4);
  g.add(rev);

  // ---- mirrors
  for (const sx of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.06, 0.06), darkMat);
    arm.position.set(sx * 1.03, 1.72, 1.98);
    const mir = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.22, 0.16), darkMat);
    mir.position.set(sx * 1.18, 1.74, 1.98);
    g.add(arm, mir);
  }

  // ---- roof rack
  const rack = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.08, 2.6), chromeMat);
  rack.position.set(0, 2.36, -0.2);
  g.add(rack);

  // ---- wheels
  const wheels = [];
  const tireGeo = new THREE.CylinderGeometry(CAR.wheelR, CAR.wheelR, 0.26, 16);
  const hubGeo = new THREE.CylinderGeometry(0.19, 0.19, 0.27, 10);
  for (const [x, z] of [[0.93, 1.5], [-0.93, 1.5], [0.93, -1.5], [-0.93, -1.5]]) {
    const wg = new THREE.Group();
    wg.position.set(x, CAR.wheelR, z);
    const tire = new THREE.Mesh(tireGeo, darkMat);
    tire.rotation.z = Math.PI / 2;
    const hub = new THREE.Mesh(hubGeo, chromeMat);
    hub.rotation.z = Math.PI / 2;
    wg.add(tire, hub);
    g.add(wg);
    wheels.push(wg);
  }

  // ---- shadow blob under the car (extra grounding on top of real shadows)
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = false; } });

  return { group: g, wheels, brakeLights, revLight: rev };
}

// ---------------------------------------------------------------------------
export function makeCarState(x, z, heading) {
  return {
    pos: new THREE.Vector3(x, 0, z),
    heading,
    speed: 0,
    steer: 0,
    rpm: CAR.idle,
    gear: 0,
    stalled: false,
    clutch: 1,      // 1 = pedal fully pressed
    throttle: 0,
    brake: 0,
    wheelSpin: 0,
    odo: 0,
  };
}

function torqueAt(rpm) {
  if (rpm < 400) return 0;
  const t = Math.min(1, rpm / CAR.redline);
  return CAR.maxTorque * Math.max(0, Math.sin(Math.PI * Math.min(1, t * 1.06)) * 1.05);
}

export function stepCar(car, input, dt) {
  const { throttle, brake, clutch, steerInput, gear } = input;

  const rate = throttle > (car.throttle || 0) ? 2.6 : 6.0;
  car.throttle = (car.throttle || 0) + Math.max(-rate * dt, Math.min(rate * dt, throttle - (car.throttle || 0)));
  car.brake = brake;
  // clutch pedal is analogue: pressing is quick, letting go is gradual (assist)
  const prevClutch = car.clutch || 0;
  const cRate = clutch > prevClutch ? 7.0 : 1.35;
  car.clutch = prevClutch + Math.max(-cRate * dt, Math.min(cRate * dt, clutch - prevClutch));
  car.clutchReleaseRate = (prevClutch - car.clutch) / Math.max(dt, 0.0001);
  if (car.gear !== gear && gear !== 0 && car.gear !== 0) car.shiftCut = 0.18;
  if (car.shiftCut > 0) car.shiftCut -= dt;
  car.gear = gear;

  const auto = !!input.auto;
  // an automatic has no clutch pedal: it is always engaged, otherwise the van
  // only ever creeps on idle torque
  if (auto) car.clutch = 0;
  // clutch assist: the moment the driver asks for throttle the clutch bites,
  // so the bus always pulls away instead of creeping on idle torque
  const effClutch = auto ? 0 : Math.min(clutch, throttle > 0.08 ? 0.2 : 1);
  const ratio = CAR.ratios[String(gear)] ?? 0;
  const eng = 1 - effClutch;                    // clutch engagement
  const v = car.speed;
  const absV = Math.abs(v);

  // ---- steering (slower at speed)
  const maxSteer = 0.6 * (1 - Math.min(0.62, absV / 34));
  car.steer += (steerInput * maxSteer - car.steer) * Math.min(1, dt * 9);

  // ---- engine rpm
  if (car.stalled) {
    car.rpm = 0;
  } else {
    const wheelRpm = (absV / CAR.wheelR) * Math.abs(ratio) * CAR.final * 9.5493;
    const freeRpm = CAR.idle + car.throttle * 3100;
    if (gear === 0) {
      car.rpm += (freeRpm - car.rpm) * Math.min(1, dt * 7);
    } else {
      const dirOk = (v >= -0.2 && ratio > 0) || (v <= 0.2 && ratio < 0);
      const load = dirOk ? wheelRpm : 0;
      const target = freeRpm * (1 - eng) + load * eng;
      car.rpm += (target - car.rpm) * Math.min(1, dt * 8);
      if (auto) car.rpm = Math.max(car.rpm, CAR.idle);
      // stall only if the clutch is dumped fast, a tall gear is used at crawling speed,
      // or the engine lugs for a while (the clutch assist keeps normal pull-aways alive)
      if (!auto && !(car.grace > 0)) {
        const dumped = (car.clutchReleaseRate || 0) > 2.4;
        const wrongGear = Math.abs(gear) >= 3 && absV < 1.2;
        if (eng > 0.55 && absV < 1.0 && (dumped || wrongGear)) {
          car.stalled = true;
          car.rpm = 0;
        } else if (car.rpm < 330) {
          car.lugTime = (car.lugTime || 0) + dt;
          if (car.lugTime > 1.1) { car.stalled = true; car.rpm = 0; }
        } else {
          car.lugTime = 0;
        }
      }
    }
    if (car.rpm > CAR.redline) car.rpm = CAR.redline;
  }

  // ---- forces
  let force = 0;
  if (!car.stalled && gear !== 0) {
    const cut = car.shiftCut > 0 ? 0.25 : 1;
    // idle torque lets the bus creep forward on its own, like a real diesel
    const idleTorque = car.stalled ? 0 : 26;
    const tq = (torqueAt(car.rpm) * car.throttle + idleTorque) * cut;
    force += (tq * ratio * CAR.final * eng) / CAR.wheelR;
  }
  // engine braking
  if (!car.stalled && gear !== 0 && eng > 0.4 && car.throttle < 0.06 && absV > 0.3) {
    force -= Math.sign(v) * (car.rpm * 0.06 + 260) * eng;
  }
  // rolling resistance + aero drag
  force -= Math.sign(v) * (250 + 0.95 * v * v) * (absV > 0.05 ? 1 : 0);
  // brakes
  if (brake > 0.01) force -= Math.sign(v) * brake * CAR.maxBrake;

  let nv = v + (force / CAR.mass) * dt;
  // don't let brakes / drag push the car backwards
  if (absV > 0.02 && Math.sign(nv) !== Math.sign(v) && throttle < 0.02 && brake > 0.01) nv = 0;
  if (Math.abs(nv) < 0.05 && throttle < 0.02) nv = 0;

  car.speed = nv;
  car.odo += Math.abs(nv) * dt;

  // ---- integrate
  const ds = nv * dt;
  const fx = Math.sin(car.heading), fz = Math.cos(car.heading);
  const prevX = car.pos.x, prevZ = car.pos.z;
  car.pos.x += fx * ds;
  car.pos.z += fz * ds;
  car.heading -= (nv / CAR.wheelBase) * Math.tan(car.steer) * dt;
  car.wheelSpin += (nv / CAR.wheelR) * dt;
  car.roll = (car.roll || 0) * 0.9 + (car.steer * nv * 0.011) * 0.1;
  car.pitch = (car.pitch || 0) * 0.9 + ((force / CAR.mass) * 0.0022) * 0.1;

  return car;
}

export function startEngine(car) {
  if (car.auto || car.clutch > 0.35 || car.gear === 0) {
    car.stalled = false;
    car.rpm = CAR.idle + 300;
    return true;
  }
  return false;
}


// ---------------------------------------------------------------------------
//  pack mikrobus (Hiace-style, 13k tris, PBR paint/glass/chrome)
// ---------------------------------------------------------------------------
export function makeVanPack(opts = {}) {
  const src = (typeof window !== 'undefined') && window.__minibus;
  if (src && src.scene) {
    const bus = src.scene.clone(true);
    const byName = {};
    bus.traverse((o) => {
      if (o.name) byName[o.name] = o;
      if (o.isMesh) {
        o.castShadow = true; o.receiveShadow = true;
        if (o.material) o.material = o.material.clone();
      }
    });
    const paint = new THREE.Color(opts.bodyColor ?? 0xf2f4f6);
    // PBR pass: real paint (clear coat + reflections), glass, chrome, rubber.
    // The pack ships flat standard materials, so we rebuild each one as physical.
    bus.traverse((o) => {
      if (!o.isMesh || !o.material) return;
      const old = o.material;
      if (old.isMeshPhysicalMaterial) return;
      const m = new THREE.MeshPhysicalMaterial();
      ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'alphaMap',
        'emissive', 'color', 'emissiveIntensity', 'transparent', 'opacity', 'side', 'alphaTest',
        'vertexColors', 'depthWrite', 'depthTest'].forEach((k) => { if (old[k] !== undefined) m[k] = old[k]; });
      const oc = old.color || new THREE.Color(0xffffff);
      const isPaint = Math.abs(oc.r - paint.r) < 0.08 && Math.abs(oc.g - paint.g) < 0.08 && Math.abs(oc.b - paint.b) < 0.08;
      const rough = old.roughness === undefined ? 0.5 : old.roughness;
      const metal = old.metalness === undefined ? 0 : old.metalness;
      if (isPaint) {
        m.name = 'paint';
        m.color.copy(paint);
        m.metalness = 0.42; m.roughness = 0.26;
        m.clearcoat = 1; m.clearcoatRoughness = 0.06; m.envMapIntensity = 1.3;
      } else if (rough <= 0.14 && metal >= 0.35) {
        m.name = 'glass';
        m.color.setHex(0x1b2b36);
        m.metalness = 0.15; m.roughness = 0.05;
        m.clearcoat = 1; m.clearcoatRoughness = 0.03; m.envMapIntensity = 1.8;
        m.transparent = true; m.opacity = 0.68;
      } else if (rough >= 0.6) {
        m.name = 'dark';
        m.metalness = 0.06; m.roughness = 0.76; m.envMapIntensity = 0.85;
      } else {
        m.name = old.name || 'trim';
        m.metalness = 0.85; m.roughness = 0.22; m.envMapIntensity = 1.35;
      }
      o.material = m;
    });
    bus.traverse((o) => {
      if (!o.isMesh || !o.material) return;
      const mn = (o.material.name || '').toLowerCase();
      if (mn.indexOf('paint') >= 0 && mn.indexOf('dark') < 0) o.material.color.copy(paint);
    });
    // --- edge trim: real buses are not flat slabs. Thin strips along the roof, the
    // waistline, the glass frames and the wheel arches give the body an edge to catch
    // the light without touching the pack geometry.
    {
      const trimMat = new THREE.MeshPhysicalMaterial({ color: 0x1a1e23, metalness: 0.25, roughness: 0.45, envMapIntensity: 1.0 });
      const chromeMat = new THREE.MeshPhysicalMaterial({ color: 0xb9c2cb, metalness: 1.0, roughness: 0.16, envMapIntensity: 1.6 });
      const add = (geo, mat, x, y, z, rx, ry, rz) => {
        const m = new THREE.Mesh(geo, mat);
        m.position.set(x, y, z);
        if (rx) m.rotation.x = rx;
        if (ry) m.rotation.y = ry;
        if (rz) m.rotation.z = rz;
        m.castShadow = true;
        bus.add(m);
        return m;
      };
      // roof drip rails
      add(new THREE.BoxGeometry(0.07, 0.07, 4.1), trimMat, 0.86, 2.34, -0.1);
      add(new THREE.BoxGeometry(0.07, 0.07, 4.1), trimMat, -0.86, 2.34, -0.1);
      // waistline chrome strips
      add(new THREE.BoxGeometry(0.05, 0.05, 3.9), chromeMat, 0.975, 1.44, -0.05);
      add(new THREE.BoxGeometry(0.05, 0.05, 3.9), chromeMat, -0.975, 1.44, -0.05);
      // glass frames: windshield + rear
      add(new THREE.BoxGeometry(1.82, 0.06, 0.06), trimMat, 0, 2.36, 2.1);
      add(new THREE.BoxGeometry(1.82, 0.06, 0.06), trimMat, 0, 1.56, 2.22);
      add(new THREE.BoxGeometry(1.7, 0.06, 0.06), trimMat, 0, 2.3, -2.24);
      // wheel arches
      for (const z of [1.5, -1.5]) {
        for (const x of [0.93, -0.93]) {
          const arch = add(new THREE.TorusGeometry(0.46, 0.05, 6, 14, Math.PI), trimMat, x, 0.42, z, 0, Math.PI / 2, 0);
          arch.scale.set(1, 1, 1);
        }
      }
      // door seams
      add(new THREE.BoxGeometry(0.03, 1.0, 0.03), trimMat, 0.98, 1.45, 0.55);
      add(new THREE.BoxGeometry(0.03, 1.0, 0.03), trimMat, -0.98, 1.45, 0.55);
    }
    const wheels = ['wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr'].map((n) => byName[n]).filter(Boolean);
    const tailMats = [];
    bus.traverse((o) => { if (o.isMesh && o.material && /tail/i.test(o.material.name || '')) tailMats.push(o.material); });
    const door = byName['door_side'] || null;
    return {
      group: bus, pack: true, wheels, brakeLights: [],
      setSpin: (a) => { for (const w of wheels) w.rotation.x = -a; },
      setSteer: (a) => { for (const w of wheels.slice(0, 2)) w.rotation.y = a; },
      setBrake: (on) => {
        for (const m of tailMats) {
          if (!m.emissive) continue;
          m.emissive.setHex(0xff2a12);
          m.emissiveIntensity = on ? 2.2 : 0.3;
        }
      },
      setBodyColor: (c) => { bus.traverse((o) => { if (o.isMesh && o.material && /paint/i.test(o.material.name || '')) o.material.color.set(c); }); },
      setDoor: (t) => { if (door) door.position.z = t * 1.1; },
    };
  }
  const bus = mikrobus({
    bodyColor: opts.bodyColor ?? 0xf2f4f6,
    stripeColor: opts.stripeColor ?? 0x16679c,
    plate: opts.plate ?? 'إسكندرية ٢١٤٧',
    roofRack: true,
    lowerColor: true,
  });
  bus.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  const tailMats = [];
  bus.traverse((o) => { if (o.isMesh && o.material && /tail/i.test(o.material.name || '')) tailMats.push(o.material); });
  return {
    group: bus, pack: true, wheels: [], brakeLights: [],
    setSpin: (a) => bus.userData.setWheelSpin(a),
    setSteer: (a) => bus.userData.setSteer(a),
    setBrake: (on) => { for (const m of tailMats) m.emissiveIntensity = on ? 2.4 : 0.55; },
    setBodyColor: (c) => bus.userData.setBodyColor(c),
    setDoor: () => {},
  };
}

export function blockBuildings(car, prevX, prevZ) {
  if (typeof window === 'undefined' || !window.__solids || !window.__solids.length) return false;
  let idx = window.__solidIdx;
  if (!idx) {
    idx = new Map();
    for (let i = 0; i < window.__solids.length; i++) {
      const s = window.__solids[i];
      const k = Math.floor(s.x / 24) + ',' + Math.floor(s.z / 24);
      let a = idx.get(k);
      if (!a) { a = []; idx.set(k, a); }
      a.push(s);
    }
    window.__solidIdx = idx;
  }
  const blockedAt = (x, z) => {
    const gx = Math.floor(x / 24), gz = Math.floor(z / 24);
    for (let ox = -1; ox <= 1; ox++) {
      for (let oz = -1; oz <= 1; oz++) {
        const cell = idx.get((gx + ox) + ',' + (gz + oz));
        if (!cell) continue;
        for (let i = 0; i < cell.length; i++) {
          const s = cell[i];
          const dx = x - s.x, dz = z - s.z, rr = s.r + 1.05;
          if (dx * dx + dz * dz < rr * rr) { window.__blkSolid = s; return true; }
        }
      }
    }
    return false;
  };
  const H = 2.7;
  const fx = Math.sin(car.heading), fz = Math.cos(car.heading);
  const carBlocked = (x, z) => blockedAt(x + fx * H, z + fz * H) || blockedAt(x, z) || blockedAt(x - fx * H, z - fz * H);
  if (carBlocked(car.pos.x, car.pos.z)) {
    const okX = !carBlocked(car.pos.x, prevZ);
    const okZ = !carBlocked(prevX, car.pos.z);
    if (okX) { car.pos.z = prevZ; car.speed *= 0.5; }
    else if (okZ) { car.pos.x = prevX; car.speed *= 0.5; }
    else { car.pos.x = prevX; car.pos.z = prevZ; car.speed = 0; }
    window.__lastBlock = { x: +car.pos.x.toFixed(1), z: +car.pos.z.toFixed(1), s: window.__blkSolid ? { x: +window.__blkSolid.x.toFixed(1), z: +window.__blkSolid.z.toFixed(1), r: +window.__blkSolid.r.toFixed(2) } : null, h: +car.heading.toFixed(2) };
  }
  return false;
}
