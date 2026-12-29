import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { buildMinibus } from './minibus.js';
import { writeFileSync, mkdirSync } from 'node:fs';

globalThis.FileReader = class {
  readAsArrayBuffer(blob) { blob.arrayBuffer().then((b) => { this.result = b; this.onloadend && this.onloadend(); }); }
};

mkdirSync('assets', { recursive: true });
const variants = [['minibus_white', 0xf1eee5], ['minibus_blue', 0x2f6f9e], ['minibus_red', 0xa8281f]];
for (const [name, color] of variants) {
  const root = buildMinibus({ color, name });
  root.updateMatrixWorld(true);
  let tris = 0;
  root.traverse((n) => { if (n.isMesh) { const g = n.geometry; tris += (g.index ? g.index.count : g.attributes.position.count) / 3; } });
  await new Promise((res, rej) => new GLTFExporter().parse(root, (buf) => {
    writeFileSync(`assets/${name}.glb`, Buffer.from(buf));
    console.log(name, Math.round(tris), 'tris', (Buffer.from(buf).length / 1048576).toFixed(2), 'MB');
    res();
  }, rej, { binary: true, onlyVisible: true }));
}
