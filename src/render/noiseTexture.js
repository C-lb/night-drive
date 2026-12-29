// One picture of noise for everything that needs some, repeating without a seam:
//   red   soft, large shapes    green  finer ones
//   blue  grit                  alpha  drips and scratches running down

import { DataTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, RGBAFormat } from 'three/webgpu';
import { makeRng } from '../drive/rng.js';

const SIZE = 256;

function layer(rng, across, up) {
  const grid = Float32Array.from({ length: across * up }, () => rng()), ease = t => t * t * (3 - 2 * t);
  return (x, y) => {
    const u = x / SIZE * across, v = y / SIZE * up, i = Math.floor(u), j = Math.floor(v), s = ease(u - i), t = ease(v - j);
    const at = (a, b) => grid[(a % across) + (b % up) * across];
    return (at(i, j) * (1 - s) + at(i + 1, j) * s) * (1 - t) + (at(i, j + 1) * (1 - s) + at(i + 1, j + 1) * s) * t;
  };
}

function octaves(rng, across, up, count) {
  const layers = Array.from({ length: count }, (_, n) => layer(rng, across << n, up << n)), whole = 2 - 2 ** (1 - count);
  return (x, y) => layers.reduce((sum, f, n) => sum + f(x, y) / 2 ** n, 0) / whole;
}

export function createNoiseTexture() {
  const rng = makeRng('noise'), data = new Uint8Array(SIZE * SIZE * 4);
  const channels = [octaves(rng, 4, 4, 5), octaves(rng, 16, 16, 4), octaves(rng, 128, 128, 2), octaves(rng, 32, 4, 3)];
  channels.forEach((f, c) => {
    const values = Float32Array.from({ length: SIZE * SIZE }, (_, n) => f(n % SIZE, Math.floor(n / SIZE)));
    let low = Infinity, high = -Infinity;
    for (const v of values) { low = Math.min(low, v); high = Math.max(high, v); }
    values.forEach((v, n) => { data[n * 4 + c] = Math.round((v - low) / (high - low) * 255); });
  });
  const texture = new DataTexture(data, SIZE, SIZE, RGBAFormat);
  Object.assign(texture, {
    name: 'noise', colorSpace: NoColorSpace, wrapS: RepeatWrapping, wrapT: RepeatWrapping, magFilter: LinearFilter, minFilter: LinearMipmapLinearFilter,
    generateMipmaps: true, anisotropy: 4, needsUpdate: true,
  });
  return texture;
}
