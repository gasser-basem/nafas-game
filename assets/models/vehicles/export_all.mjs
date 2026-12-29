import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { buildMinibus } from './minibus.js';
import { sedan, hatchback, tuktuk } from './streetcars.js';
import { writeFileSync, mkdirSync } from 'node:fs';

globalThis.FileReader = class {
  readAsArrayBuffer(b) { b.arrayBuffer().then(x => { this.result = x; this.onloadend && this.onloadend(); }); }
};
mkdirSync('assets', { recursive: true });
const jobs = [
  ['minibus_white',    () => buildMinibus({ color: 0xf1eee5 })],
  ['minibus_blue',     () => buildMinibus({ color: 0x2f6f9e })],
  ['minibus_red',      () => buildMinibus({ color: 0xa8281f })],
  ['minibus_striped',  () => buildMinibus({ color: 0xf4f1e8, stripe: 0x2b5d8c, stripe2: 0xc0392b, name: 'minibus_striped' })],
  ['minibus_worn',     () => buildMinibus({ color: 0xbfa87a, stripe: 0x8a6a2e, stripe2: 0x6f2f22, rust: true, rough: 0.78, metal: 0.04, name: 'minibus_worn' })],
  ['minibus_private',  () => buildMinibus({ color: 0x1f2a33, bigWindows: true, rough: 0.3, metal: 0.2, name: 'minibus_private' })],
  ['sedan_white',      () => sedan({ color: 0xd8d5cc })],
  ['sedan_blue',       () => sedan({ color: 0x4a6f8a })],
  ['sedan_red',        () => sedan({ color: 0x9c3a30 })],
  ['hatchback_grey',   () => hatchback({ color: 0xb8bcc0 })],
  ['hatchback_white',  () => hatchback({ color: 0xe8e5dc })],
  ['tuktuk_blue',      () => tuktuk({ color: 0x2f6f9e })],
  ['tuktuk_green',     () => tuktuk({ color: 0x2f7d32 })],
];
for (const [name, make] of jobs) {
  const root = make(); root.updateMatrixWorld(true);
  let tris = 0;
  root.traverse(n => { if (n.isMesh) { const g = n.geometry; tris += (g.index ? g.index.count : g.attributes.position.count) / 3; } });
  await new Promise((res, rej) => new GLTFExporter().parse(root, (buf) => {
    writeFileSync(`assets/${name}.glb`, Buffer.from(buf));
    console.log(name.padEnd(18), String(Math.round(tris)).padStart(5), 'tris', (Buffer.from(buf).length / 1048576).toFixed(2), 'MB');
    res();
  }, rej, { binary: true, onlyVisible: true }));
}
