// Rain that stands in beads on paint and glass, as a picture that repeats: red and green say
// how the water slopes, across and up, blue where there is any, and alpha tells drops apart.
// Its small copies average the slopes away, so from afar beads turn into a faint sheen and
// never into glitter.

import { DataTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, RGBAFormat } from 'three/webgpu';
import { makeRng } from '../drive/rng.js';

const SIZE = 512;
export const BEADS = 0.3;       // metres that it covers
const STEEP = 1.1;              // the slope that a full red or green stands for
const SORTS = [[60, 0.0044, 0.0062], [330, 0.0024, 0.004], [1500, 0.0009, 0.0021]]; // how many, and their radii in metres

export function beads(size = SIZE) {
  const rng = makeRng('beads'), data = new Uint8Array(size * size * 4), one = size / BEADS, taken = [];
  for (let n = 0; n < data.length; n += 4) data.set([128, 128, 0, 0], n);
  const wrap = v => ((v % size) + size) % size, near = (a, b) => { const d = Math.abs(a - b); return Math.min(d, size - d); };
  for (const [count, least, most] of SORTS) for (let n = 0; n < count; n++) {
    const x = rng() * size, y = rng() * size, r = (least + (most - least) * rng() ** 2) * one, squash = 0.82 + rng() * 0.36, lobe = rng() * 6.28, id = 40 + Math.floor(rng() * 215);
    if (taken.some(t => Math.hypot(near(t[0], x), near(t[1], y)) < t[2] + r)) continue; // drops that touch run together
    taken.push([x, y, r]);
    const wide = Math.ceil(r * 1.4);
    for (let j = -wide; j <= wide; j++) for (let i = -wide; i <= wide; i++) {
      const dx = (Math.floor(x) + i + 0.5 - x) / squash, dy = (Math.floor(y) + j + 0.5 - y) * squash, d = Math.hypot(dx, dy) / (r * (1 + 0.1 * Math.cos(2 * Math.atan2(dy, dx) + lobe)));
      if (d >= 1.12) continue;
      const cover = Math.min(1, (1.12 - d) / 0.24), slope = d < 1 ? d ** 1.4 * 0.95 : 0.95, at = (wrap(Math.floor(x) + i) + wrap(Math.floor(y) + j) * size) * 4, size1 = Math.hypot(dx, dy) || 1;
      data.set([128 + 127 * slope * cover * dx / size1 / STEEP, 128 + 127 * slope * cover * dy / size1 / STEEP, 255 * cover, id], at);
    }
  }
  return data;
}

export function createBeads() {
  const texture = new DataTexture(beads(), SIZE, SIZE, RGBAFormat);
  Object.assign(texture, { name: 'beads', colorSpace: NoColorSpace, wrapS: RepeatWrapping, wrapT: RepeatWrapping, magFilter: LinearFilter, minFilter: LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 4, needsUpdate: true });
  return texture;
}
export const slopeOf = sample => sample.rg.mul(2).sub(256 / 255).mul(STEEP);
