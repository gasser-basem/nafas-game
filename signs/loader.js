// Alexandria shop signs - loader for the game.
//
//   import { loadSigns, spawnSign, SIGN_ASPECT } from './loader.js';
//   const signs = await loadSigns('./signs/');
//   const shop = spawnSign(signs, 'koshary', { width: 3.4 });
//   shop.position.set(-4, 3.1, 6.2);   // mount it on a shopfront
//   scene.add(shop);
//
// Every sign is a flat plane facing +Z with its origin in the middle, so you can
// drop it straight onto a wall. A day/night switch is just the emissive intensity.

import * as THREE from 'three';

export const KINDS = ['baqala', 'koshary', 'pharmacy', 'library', 'barber', 'juice', 'ful'];
export const SIGN_ASPECT = 1024 / 256;   // width / height

export async function loadSigns(dir = './signs/') {
  const loader = new THREE.TextureLoader();
  const out = {};
  const bases = [dir, '/signs/', 'signs/'];
  await Promise.all(KINDS.map(async (kind) => {
    for (const base of bases) {
      try {
        const tex = await loader.loadAsync(`${base}${kind}.png`);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = 8;
        tex.generateMipmaps = true;
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        out[kind] = tex;
        return;
      } catch (e) { }
    }
    console.warn('shop sign missing, skipping it:', kind);
  }));
  return out;
}

// width in metres. The height follows the sign's 4:1 aspect.
export function spawnSign(textures, kind, opts = {}) {
  const tex = textures[kind];
  if (!tex) throw new Error('spawnSign: unknown kind ' + kind);
  const width = opts.width ?? 3.2;
  const height = width / SIGN_ASPECT;
  const geo = new THREE.PlaneGeometry(width, height);
  const mat = new THREE.MeshStandardMaterial({
    map: tex,
    transparent: true,
    alphaTest: 0.35,          // keeps the rounded corners clean and sorts well
    roughness: 0.72,
    metalness: 0.05,
    emissiveMap: tex,          // lit signs at night: raise this at dusk
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: opts.night ? 0.55 : 0.0,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'sign-' + kind;
  mesh.userData.setNight = (on) => { mat.emissiveIntensity = on ? (opts.nightIntensity ?? 0.55) : 0; };
  return mesh;
}

export default { KINDS, SIGN_ASPECT, loadSigns, spawnSign };
