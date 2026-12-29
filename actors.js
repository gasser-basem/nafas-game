import * as THREE from 'three';
import { person, walkPerson, pickPerson } from './people.js';
import { makeCharacter, pickKind } from './paxchar.js';

// ---------------------------------------------------------------------------
//  عربيات الشارع — بتمشي على شبكة الطرق الحقيقية
// ---------------------------------------------------------------------------
function sampleEdge(edge, s) {
  const pts = edge.pts;
  let d = Math.max(0, Math.min(edge.len, s));
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (d <= L || i === pts.length - 2) {
      const t = L > 0.01 ? Math.min(1, d / L) : 0;
      return {
        x: a[0] + (b[0] - a[0]) * t,
        z: a[1] + (b[1] - a[1]) * t,
        dx: (b[0] - a[0]) / (L || 1),
        dz: (b[1] - a[1]) / (L || 1),
      };
    }
    d -= L;
  }
  return { x: pts[0][0], z: pts[0][1], dx: 0, dz: 1 };
}

export class Traffic {
  constructor(scene, graph, count = 34) {
    this.graph = graph;
    this.scene = scene;
    this.cars = [];
    this.meshes = [];
    this.slots = [];
    this.fleet = (typeof window !== 'undefined' && window.__fleet) || null;
    this.mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.15, envMapIntensity: 0.8 });
    this.usable = graph.edges.filter((e) => e.len > 30);
    this.totalW = this.fleet ? this.fleet.reduce((a, f) => a + f.weight, 0) : 0;
    for (let i = 0; i < count; i++) this.cars.push(this._spawn());
    this._build();
    this._o = new THREE.Object3D();
  }

  _spawn() {
    const e = this.usable[Math.floor(Math.random() * this.usable.length)];
    let type = -1;
    if (this.fleet && this.fleet.length) {
      let r = Math.random() * this.totalW;
      type = this.fleet.length - 1;
      for (let i = 0; i < this.fleet.length; i++) { r -= this.fleet[i].weight; if (r <= 0) { type = i; break; } }
    }
    return {
      edge: this.graph.edges.indexOf(e),
      dir: Math.random() < 0.5 ? 1 : -1,
      s: Math.random() * e.len,
      speed: 6 + Math.random() * 5,
      cruise: 7 + Math.random() * 7,
      type,
    };
  }

  _build() {
    for (const m of this.meshes) { this.scene.remove(m.mesh); m.mesh.dispose && m.mesh.dispose(); }
    this.meshes = [];
    this.slots = new Array(this.cars.length).fill(null);
    if (!this.fleet || !this.fleet.length) return;
    const groups = this.fleet.map(() => []);
    for (let i = 0; i < this.cars.length; i++) {
      const t = this.cars[i].type;
      if (t >= 0 && groups[t]) groups[t].push(i);
    }
    for (let t = 0; t < this.fleet.length; t++) {
      const idxs = groups[t];
      if (!idxs.length) continue;
      const mesh = new THREE.InstancedMesh(this.fleet[t].geometry, this.mat, idxs.length);
      mesh.castShadow = true;
      mesh.receiveShadow = false;
      mesh.frustumCulled = false;
      this.scene.add(mesh);
      this.meshes.push({ mesh });
      for (let k = 0; k < idxs.length; k++) this.slots[idxs[k]] = { mesh, slot: k };
    }
  }

  setCount(n) {
    n = Math.max(0, Math.min(80, n | 0));
    while (this.cars.length > n) this.cars.pop();
    while (this.cars.length < n) this.cars.push(this._spawn());
    this._build();
  }

  sample(edge, s) { return sampleEdge(edge, s); }

  update(dt, playerPos) {
    this.lights = (typeof window !== 'undefined' && window.__lights) || this.lights || [];
    const g = this.graph;
    const o = this._o;
    for (let i = 0; i < this.cars.length; i++) {
      const car = this.cars[i];
      const edge = g.edges[car.edge];
      if (!edge) continue;
      const p = this.sample(edge, car.s);
      const fx = p.dx * car.dir, fz = p.dz * car.dir;
      let target = car.cruise;
      const dx = playerPos.x - p.x, dz = playerPos.z - p.z;
      const ahead = dx * fx + dz * fz;
      const lateral = Math.abs(dx * -fz + dz * fx);
      if (ahead > 0 && ahead < 16 && lateral < 3.4) target = Math.max(0, (ahead - 7) * 1.4);
      // --- the light at the end of this street: stop on red, ease on amber
      const lts = this.lights || [];
      for (let li = 0; li < lts.length; li++) {
        const L = lts[li];
        const lx = L.x - p.x, lz = L.z - p.z;
        const la = lx * fx + lz * fz;
        const ll = Math.abs(lx * -fz + lz * fx);
        if (la <= 0 || la > 22 || ll > edge.w / 2 + 2.5) continue;
        const cyc = ((window.__simT || 0) + (L.off || 0)) % 32;
        const red = cyc < 14, amber = cyc >= 14 && cyc < 17;
        if (red || amber) target = Math.min(target, Math.max(0, (la - 6.5) * (red ? 0.9 : 1.6)));
      }
      // --- keep a gap to the car in front, so they never drive through each other
      for (let ci = 0; ci < this.cars.length; ci++) {
        if (ci === i) continue;
        const o2 = this.cars[ci];
        if (o2.edge !== car.edge || o2.dir !== car.dir) continue;
        const gap = (o2.s - car.s) * car.dir;
        if (gap > 0 && gap < 9) target = Math.min(target, Math.max(0, (gap - 5.5) * 1.5));
      }
      // --- rush hour: the same street carries more cars and moves slower at 8-10 and 16-19
      const hr = this.hourFactor ? this.hourFactor() : 1;
      target *= hr;
      car.speed += (target - car.speed) * Math.min(1, dt * 2.5);

      car.s += car.speed * dt * car.dir;
      if (car.s > edge.len || car.s < 0) {
        const nodeKey = car.dir > 0 ? edge.kb : edge.ka;
        const list = g.nodes.get(nodeKey) || [];
        const opts = list.filter((x) => !(x.edge === car.edge));
        const pick = opts.length ? opts[Math.floor(Math.random() * opts.length)] : (list[0] || { edge: car.edge, dir: 1 });
        const ne = g.edges[pick.edge];
        if (ne) {
          car.edge = pick.edge;
          car.dir = pick.dir;
          car.s = pick.dir > 0 ? 0.5 : ne.len - 0.5;
        } else {
          car.s = car.dir > 0 ? edge.len : 0;
        }
      }

      // --- if the van is sitting in the lane in front of a car, the driver honks
      if (ahead > 2 && ahead < 12 && lateral < 3.2 && car.speed > 2 && Math.random() < dt * 0.35) {
        if (window.__horn) { try { window.__horn(); } catch (e) {} }
      }
      const slot = this.slots[i];
      if (!slot) continue;
      const rx = -fz, rz = fx;
      o.position.set(p.x + rx * 2.4, 0, p.z + rz * 2.4);
      o.rotation.set(0, Math.atan2(fx, fz), 0);
      o.scale.set(1, 1, 1);
      o.updateMatrix();
      slot.mesh.setMatrixAt(slot.slot, o.matrix);
    }
    for (const m of this.meshes) m.mesh.instanceMatrix.needsUpdate = true;
  }
}


export class Pedestrians {
  constructor(scene, graph, count = 80) {
    this.graph = graph;
    this.list = [];
    this.body = new THREE.InstancedMesh(new THREE.BoxGeometry(0.44, 1.05, 0.34), new THREE.MeshLambertMaterial({ color: 0xffffff }), count);
    this.head = new THREE.InstancedMesh(new THREE.SphereGeometry(0.15, 6, 5), new THREE.MeshLambertMaterial({ color: 0xd8b08a }), count);
    this.body.castShadow = true;
    this.body.frustumCulled = false; this.head.frustumCulled = false;
    scene.add(this.body, this.head);
    const cols = [0x3f6fa8, 0xa8433f, 0x4f7a4a, 0xd9c9a8, 0x5b5b63, 0xb0703f, 0x6f5b8a, 0xcfcfcf];
    const c = new THREE.Color();
    const usable = graph.edges.filter((e) => e.len > 40);
    for (let i = 0; i < count; i++) {
      const e = usable[Math.floor(Math.random() * usable.length)];
      this.list.push({
        edge: graph.edges.indexOf(e),
        dir: Math.random() < 0.5 ? 1 : -1,
        s: Math.random() * e.len,
        speed: 0.7 + Math.random() * 0.8,
        side: Math.random() < 0.5 ? 1 : -1,
        phase: Math.random() * 6.28,
      });
      c.set(cols[i % cols.length]);
      this.body.setColorAt(i, c);
    }
    this.body.instanceColor.needsUpdate = true;
    this._o = new THREE.Object3D();
  }

  update(dt, t) {
    const g = this.graph;
    const o = this._o;
    for (let i = 0; i < this.list.length; i++) {
      const p = this.list[i];
      const edge = g.edges[p.edge];
      if (!edge) continue;
      const smp = sampleEdge(edge, p.s);
      p.s += p.speed * dt * p.dir;
      if (p.s > edge.len || p.s < 0) {
        const nodeKey = p.dir > 0 ? edge.kb : edge.ka;
        const list = g.nodes.get(nodeKey) || [];
        const opts = list.filter((x) => x.edge !== p.edge);
        const pick = opts.length ? opts[Math.floor(Math.random() * opts.length)] : { edge: p.edge, dir: 1 };
        const ne = g.edges[pick.edge];
        if (ne) { p.edge = pick.edge; p.dir = pick.dir; p.s = pick.dir > 0 ? 1 : ne.len - 1; }
        else p.s = p.dir > 0 ? edge.len : 0;
        continue;
      }
      const rx = -smp.dz * p.dir, rz = smp.dx * p.dir;
      const off = edge.w / 2 + 2.0;
      const x = smp.x + rx * off * p.side;
      const z = smp.z + rz * off * p.side;
      const bob = Math.abs(Math.sin(t * 6 + p.phase)) * 0.05;
      o.position.set(x, 0.72 + bob, z);
      o.rotation.set(0, Math.atan2(smp.dx * p.dir, smp.dz * p.dir), 0);
      o.scale.set(1, 1, 1);
      o.updateMatrix();
      this.body.setMatrixAt(i, o.matrix);
      o.position.y = 1.44 + bob;
      o.updateMatrix();
      this.head.setMatrixAt(i, o.matrix);
    }
    this.body.instanceMatrix.needsUpdate = true;
    this.head.instanceMatrix.needsUpdate = true;
  }
}

// ---------------------------------------------------------------------------
//  الركاب
// ---------------------------------------------------------------------------
const FARE_PER_KM = 3.2;

function pick(a) { return a[Math.floor(Math.random() * a.length)]; }

export class Passengers {
  constructor(scene, world, onMoney) {
    this.scene = scene;
    this.world = world;
    this.onMoney = onMoney;
    this.list = [];
    this.pax = 0;
    this.capacity = 8;
    this.spawnTimer = 0;
    this.destinations = world.districts.filter((d) => d.x > -2200 && d.x < 2300);
    for (let i = 0; i < 10; i++) this.spawn(null);
  }

  makeChar(seed) {
    const kind = pickKind(seed);
    const ch = makeCharacter(kind, 'idle');
    ch.root.userData.kind = kind;
    return ch;
  }

  spawn(car) {
    // spawn where the driver can actually find them: a kerb 40-260 m from the van
    let s = null;
    if (car && car.pos && this.world.spots.length) {
      for (let k = 0; k < 80; k++) {
        const c = pick(this.world.spots);
        const d = Math.hypot(c.x - car.pos.x, c.z - car.pos.z);
        if (d > 40 && d < 260) { s = c; break; }
      }
      if (!s) {
        let bd = 1e9;
        for (const c of this.world.spots) {
          const d = Math.hypot(c.x - car.pos.x, c.z - car.pos.z);
          if (d > 25 && d < bd) { bd = d; s = c; }
        }
      }
    }
    if (!s) s = pick(this.world.spots);
    // destination must be a real trip inside the quarter, not 3 km off the map
    let dest = pick(this.destinations);
    for (let k = 0; k < 40; k++) {
      const d = pick(this.destinations);
      const dd = Math.hypot(d.x - s.x, d.z - s.z);
      if (dd > 220 && dd < 800) { dest = d; break; }
    }
    const dist = Math.hypot(dest.x - s.x, dest.z - s.z);
    const fare = Math.max(8, Math.round((dist / 1000) * FARE_PER_KM * 2.4));
    const ch = this.makeChar(Math.random() * 100);
    const mesh = ch.root;
    mesh.position.set(s.x, 0.16, s.z);
    this.scene.add(mesh);
    // stroll along the kerb until the driver slows down next to them
    const a = Math.random() * Math.PI * 2;
    const p = {
      mesh, ch, pos: new THREE.Vector3(s.x, 0.16, s.z), dest, fare, state: 'wait',
      t: Math.random() * 6, dir: { x: Math.sin(a), z: Math.cos(a) }, strolling: true, paid: false,
    };
    mesh.rotation.y = a;
    this.list.push(p);
    if (car && car.pos.distanceTo(p.pos) < 70) { this.scene.remove(mesh); this.list.pop(); }
    return p;
  }

  update(dt, car, t, camera) {
    const waiting = this.list.filter((p) => p.state === 'wait').length;
    this.spawnTimer += dt;
    if (waiting < 12 && this.spawnTimer > 1.2) { this.spawnTimer = 0; this.spawn(car); }

    for (const p of this.list) {
      p.t += dt;
      try { if (p.ch && p.ch.update) p.ch.update(camera); } catch (e) { /* one broken character must not freeze the rest */ }
      try {
      if (p.state === 'wait') {
        const dx = car.pos.x - p.pos.x, dz = car.pos.z - p.pos.z;
        const d = Math.hypot(dx, dz);
        const hailed = d < 16 && Math.abs(car.speed) < 6;
        if (hailed) {
          // stop and turn to the driver
          p.strolling = false;
          p.ch.setPose('idle');
          p.mesh.rotation.y = 0;
        } else {
          // walk along the pavement, then turn round at the kerb
          p.strolling = true;
          p.pos.x += p.dir.x * dt * 0.62;
          p.pos.z += p.dir.z * dt * 0.62;
          if (Math.random() < 0.004) { p.dir.x = -p.dir.x; p.dir.z = -p.dir.z; }
          p.mesh.position.set(p.pos.x, 0.16, p.pos.z);
          p.ch.walk(p.t);
          p.ch.setFacing(p.dir.x >= 0 ? 1 : -1);
        }
      } else if (p.state === 'board') {
        const tx = car.pos.x, tz = car.pos.z;
        const dx = tx - p.pos.x, dz = tz - p.pos.z;
        const d = Math.hypot(dx, dz);
        if (d < 2.2) {
          p.state = 'in';
          p.mesh.visible = false;
          this.pax = Math.min(this.capacity, this.pax + 1);
        } else {
          p.pos.x += (dx / d) * Math.min(d, dt * 3.4);
          p.pos.z += (dz / d) * Math.min(d, dt * 3.4);
          p.mesh.position.set(p.pos.x, 0.16, p.pos.z);
          p.ch.walk(p.t * 1.4);
        }
      } else if (p.state === 'off') {
        p.pos.x += p.ex.x * dt * 1.4;
        p.pos.z += p.ex.z * dt * 1.4;
        p.mesh.position.set(p.pos.x, 0.16, p.pos.z);
        p.ch.walk(p.t * 1.2);
        p.tOff = (p.tOff || 0) + dt;
        if (p.tOff > 6) { p.state = 'gone'; p.mesh.visible = false; }
      }
      } catch (e) { /* skip a passenger that cannot update */ }
    }
    this.list = this.list.filter((p) => p.state !== 'gone');
  }

  nearestWaiting(car) {
    let best = null, bd = 1e9;
    for (const p of this.list) {
      if (p.state !== 'wait') continue;
      const d = Math.hypot(p.pos.x - car.pos.x, p.pos.z - car.pos.z);
      if (d < 10 && Math.abs(car.speed) < 2.5 && d < bd) { bd = d; best = p; }
    }
    return best;
  }

  board(p) { p.state = 'board'; p.ch.setPose('board'); }

  skip(p) { p.state = 'gone'; p.mesh.visible = false; }

  haggle(p) {
    if (Math.random() < 0.55) { p.fare = Math.round(p.fare * 1.35); return true; }
    this.skip(p);
    return false;
  }

  dropOffs(car) {
    const out = [];
    for (const p of this.list) {
      if (p.state !== 'in') continue;
      const dd = Math.hypot(p.dest.x - car.pos.x, p.dest.z - car.pos.z);
      if (dd < 45 && Math.abs(car.speed) < 1.2) out.push(p);
    }
    return out;
  }

  drop(p, car) {
    p.state = 'off';
    p.ch.setPose('walk_a');
    p.mesh.visible = true;
    const side = Math.random() < 0.5 ? 1 : -1;
    p.pos.set(car.pos.x + Math.cos(car.heading) * side * 2.0, 0.16, car.pos.z - Math.sin(car.heading) * side * 2.0);
    p.mesh.position.copy(p.pos);
    p.ex = { x: Math.cos(car.heading) * side, z: -Math.sin(car.heading) * side };
    this.pax = Math.max(0, this.pax - 1);
    this.onMoney(p.fare);
    return p.fare;
  }
}
