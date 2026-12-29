import * as THREE from 'three';
import { CITY, roadAt } from './world.js';

// ---------------------------------------------------------------------------
//  معالم إسكندرية
// ---------------------------------------------------------------------------

const stone = () => new THREE.MeshLambertMaterial({ color: 0xd9cdb2 });
const stoneDark = () => new THREE.MeshLambertMaterial({ color: 0xb5a68a });
const glassBlue = () => new THREE.MeshLambertMaterial({ color: 0x2d5f7a });

function shadowOn(g) {
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}

// مكتبة الإسكندرية: قرص مايل
export function bibliotheca(x, z) {
  const g = new THREE.Group();
  // plaza
  const plaza = new THREE.Mesh(new THREE.CylinderGeometry(62, 62, 0.5, 40), new THREE.MeshLambertMaterial({ color: 0xc9bfa8 }));
  plaza.position.y = 0.3;
  g.add(plaza);

  // the tilted disc
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(42, 42, 24, 44), glassBlue());
  disc.position.set(0, 2, 0);
  disc.rotation.z = 0.3;
  g.add(disc);

  // stone rim (the wall that rises from the ground)
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(43.5, 44, 6, 44, 1, true), stoneDark());
  rim.position.set(0, 1.5, 0);
  g.add(rim);

  // the sun-roof plate (bright glass top)
  const plate = new THREE.Mesh(new THREE.CircleGeometry(41, 44), new THREE.MeshLambertMaterial({ color: 0x7fb4c9 }));
  plate.position.set(0, 2, 0);
  plate.rotation.z = 0.3;
  plate.rotation.x = -Math.PI / 2;
  plate.position.y = 14.2;
  plate.position.x = -3.6;
  g.add(plate);

  // planetarium sphere
  const plane = new THREE.Mesh(new THREE.SphereGeometry(13, 18, 12), new THREE.MeshLambertMaterial({ color: 0x3d6b7d }));
  plane.position.set(48, 9, 26);
  g.add(plane);

  // small towers around the plaza
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.4;
    const t = new THREE.Mesh(new THREE.BoxGeometry(9, 12, 9), stone());
    t.position.set(Math.cos(a) * 56, 6.5, Math.sin(a) * 56);
    g.add(t);
  }

  g.position.set(x, 0, z);
  return shadowOn(g);
}

// قلعة قايتباي
export function qaitbay(x, z) {
  const g = new THREE.Group();
  const island = new THREE.Mesh(new THREE.CylinderGeometry(46, 50, 3, 26), new THREE.MeshLambertMaterial({ color: 0xc2b393 }));
  island.position.y = 1;
  g.add(island);

  const walls = new THREE.Mesh(new THREE.BoxGeometry(62, 13, 62), stone());
  walls.position.y = 8;
  g.add(walls);

  // corner towers
  for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    const t = new THREE.Mesh(new THREE.CylinderGeometry(8, 9, 18, 12), stoneDark());
    t.position.set(sx * 30, 10, sz * 30);
    const top = new THREE.Mesh(new THREE.CylinderGeometry(8.4, 8.4, 1.2, 12), stone());
    top.position.set(sx * 30, 19.6, sz * 30);
    g.add(t, top);
  }
  // keep
  const keep = new THREE.Mesh(new THREE.BoxGeometry(26, 22, 26), stone());
  keep.position.y = 14;
  const keepTop = new THREE.Mesh(new THREE.BoxGeometry(28, 1.4, 28), stoneDark());
  keepTop.position.y = 25.5;
  const dome = new THREE.Mesh(new THREE.SphereGeometry(6, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x8fae9a }));
  dome.position.y = 26;
  g.add(keep, keepTop, dome);

  // causeway to the shore
  const road = new THREE.Mesh(new THREE.BoxGeometry(14, 1.2, 120), new THREE.MeshLambertMaterial({ color: 0xbfb6a4 }));
  road.position.set(0, 1.2, 88);
  g.add(road);

  g.position.set(x, 0.6, z);
  return shadowOn(g);
}

// كوبري ستانلي
export function stanleyBridge(x, z) {
  const g = new THREE.Group();
  const cream = new THREE.MeshLambertMaterial({ color: 0xefe6d2 });
  const deck = new THREE.Mesh(new THREE.BoxGeometry(150, 1.1, 13), cream);
  deck.position.y = 9;
  g.add(deck);

  // arches
  for (let i = -1; i <= 1; i++) {
    const arch = new THREE.Mesh(new THREE.TorusGeometry(13, 1.15, 8, 22, Math.PI), cream);
    arch.position.set(i * 44, 9, 0);
    arch.rotation.z = Math.PI;
    g.add(arch);
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(2.6, 9, 4), cream);
    pillar.position.set(i * 44 + 22, 4.5, 0);
    g.add(pillar);
  }
  // pillars under the deck ends
  for (const sx of [-72, 72]) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(6, 9, 11), cream);
    p.position.set(sx, 4.5, 0);
    g.add(p);
  }
  // railings
  for (const sz of [-6.4, 6.4]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(150, 0.7, 0.35), cream);
    rail.position.set(0, 10.4, sz);
    g.add(rail);
  }
  g.position.set(x, 0, z);
  return shadowOn(g);
}

// الترام: قضبان + عربيتين
export function tramLine(scene, zRoad, x0, x1) {
  const group = new THREE.Group();
  const railMat = new THREE.MeshLambertMaterial({ color: 0x8d949b });
  const sleeperMat = new THREE.MeshLambertMaterial({ color: 0x6b5c48 });

  const len = x1 - x0;
  const cx = (x0 + x1) / 2;
  for (const off of [-0.75, 0.75]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(len, 0.12, 0.14), railMat);
    rail.position.set(cx, 0.09, zRoad + off);
    group.add(rail);
  }
  const nS = Math.floor(len / 3);
  const sleepers = new THREE.InstancedMesh(new THREE.BoxGeometry(0.5, 0.1, 2.4), sleeperMat, nS);
  const o = new THREE.Object3D();
  for (let i = 0; i < nS; i++) {
    o.position.set(x0 + i * 3 + 1.5, 0.04, zRoad);
    o.updateMatrix();
    sleepers.setMatrixAt(i, o.matrix);
  }
  sleepers.frustumCulled = false;
  group.add(sleepers);
  scene.add(group);

  // tram cars
  const cars = [];
  function makeCar(color, yellow) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(15, 2.6, 2.5), new THREE.MeshLambertMaterial({ color }));
    body.position.y = 1.9;
    const band = new THREE.Mesh(new THREE.BoxGeometry(15.05, 0.5, 2.55), new THREE.MeshLambertMaterial({ color: yellow }));
    band.position.y = 1.35;
    const winMat = new THREE.MeshLambertMaterial({ color: 0x22384a });
    for (let i = -2; i <= 2; i++) {
      const w = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.0, 2.56), winMat);
      w.position.set(i * 2.9, 2.25, 0);
      g.add(w);
    }
    const roof = new THREE.Mesh(new THREE.BoxGeometry(14.6, 0.2, 2.3), new THREE.MeshLambertMaterial({ color: 0xdadfe3 }));
    roof.position.y = 3.25;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.6, 5), new THREE.MeshLambertMaterial({ color: 0x33393f }));
    pole.position.set(0, 4.1, 0);
    pole.rotation.z = 0.35;
    g.add(body, band, roof, pole);
    g.traverse((m) => { if (m.isMesh) { m.castShadow = true; } });
    return g;
  }
  const c1 = makeCar(0x2f6fb0, 0xf2c14e);
  const c2 = makeCar(0x2f6fb0, 0xf2c14e);
  c1.position.set(x0 + 60, 0.2, zRoad);
  c2.position.set(x0 + 190, 0.2, zRoad);
  scene.add(c1, c2);
  cars.push({ mesh: c1, t: 0, speed: 7 }, { mesh: c2, t: 0.45, speed: 7 });

  return {
    update(dt) {
      for (const c of cars) {
        c.t += (dt * c.speed) / len;
        if (c.t > 1.25) c.t -= 1.5;
        const p = x0 + c.t * len;
        c.mesh.position.x = p;
        c.mesh.visible = p > x0 && p < x1;
      }
    },
  };
}

// سور الكورنيش + مقاعد
export function cornicheExtras(scene, zRoad) {
  const wallMat = new THREE.MeshLambertMaterial({ color: 0xded4bd });
  const wall = new THREE.Mesh(new THREE.BoxGeometry(CITY.half * 2 + 40, 1.1, 0.7), wallMat);
  wall.position.set(0, 0.75, zRoad - 14);
  wall.castShadow = true;
  wall.receiveShadow = true;
  scene.add(wall);

  const benchMat = new THREE.MeshLambertMaterial({ color: 0x7a5a3a });
  const n = Math.floor((CITY.half * 2) / 40);
  const benches = new THREE.InstancedMesh(new THREE.BoxGeometry(2.4, 0.45, 0.6), benchMat, n);
  const o = new THREE.Object3D();
  for (let i = 0; i < n; i++) {
    o.position.set(-CITY.half + i * 40 + 20, 0.65, zRoad - 10);
    o.updateMatrix();
    benches.setMatrixAt(i, o.matrix);
  }
  benches.frustumCulled = false;
  scene.add(benches);
}
