// Tiles of relief for land seen from near and far, made once: broken rock, soft ground with
// its lumps and tufts, and gravel. Red and green are the slope each way, blue the height
// and alpha a second, finer height.

import { DataTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, RGBAFormat } from 'three/webgpu';
import { makeRng } from '../../drive/rng.js';

export const TILE = 512;
const fade = t => t * t * t * (t * (t * 6 - 15) + 10), wrap = (v, n) => ((v % n) + n) % n;

// Gradient noise over the whole tile with `across` cells, which repeats at its edges
function layer(rng, across) {
  const gx = new Float32Array(across * across), gz = new Float32Array(across * across), out = new Float32Array(TILE * TILE), size = TILE / across;
  for (let n = 0; n < gx.length; n++) { const a = rng() * 2 * Math.PI; gx[n] = Math.cos(a); gz[n] = Math.sin(a); }
  for (let y = 0; y < TILE; y++) {
    const v = y / size, j = Math.floor(v), t = v - j, ft = fade(t), j1 = (j + 1) % across;
    for (let x = 0; x < TILE; x++) {
      const u = x / size, i = Math.floor(u), s = u - i, fs = fade(s), i1 = (i + 1) % across, a = i + j * across, b = i1 + j * across, c = i + j1 * across, d = i1 + j1 * across;
      const top = (gx[a] * s + gz[a] * t) * (1 - fs) + (gx[b] * (s - 1) + gz[b] * t) * fs, low = (gx[c] * s + gz[c] * (t - 1)) * (1 - fs) + (gx[d] * (s - 1) + gz[d] * (t - 1)) * fs;
      out[y * TILE + x] = (top * (1 - ft) + low * ft) * 1.5;
    }
  }
  return out;
}

// Octaves of it, each shaped before it is added. Later ones only show where the first are high.
function pile(rng, from, count, shape, gain = 0.5, choosy = 0) {
  const sum = new Float32Array(TILE * TILE), kept = new Float32Array(TILE * TILE).fill(1);
  let high = 1;
  for (let o = 0, across = from; o < count && across <= TILE / 2; o++, across *= 2, high *= gain) {
    const n = layer(rng, across);
    for (let k = 0; k < sum.length; k++) { const v = shape(n[k]); sum[k] += v * high * kept[k]; if (choosy) kept[k] = Math.min(1, Math.max(0, v * choosy)); }
  }
  let low = Infinity, top = -Infinity;
  for (const v of sum) { low = Math.min(low, v); top = Math.max(top, v); }
  return sum.map(v => (v - low) / (top - low));
}

function tile(name, height, second, steep) {
  const data = new Uint8Array(TILE * TILE * 4), get = (x, y) => height[wrap(x, TILE) + wrap(y, TILE) * TILE], byte = v => Math.max(0, Math.min(255, Math.round(v * 255)));
  for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
    const n = (x + y * TILE) * 4;
    data[n] = byte(0.5 + (get(x + 1, y) - get(x - 1, y)) * steep);
    data[n + 1] = byte(0.5 + (get(x, y + 1) - get(x, y - 1)) * steep);
    data[n + 2] = byte(get(x, y));
    data[n + 3] = byte(second[x + y * TILE]);
  }
  const texture = new DataTexture(data, TILE, TILE, RGBAFormat);
  return Object.assign(texture, { name, colorSpace: NoColorSpace, wrapS: RepeatWrapping, wrapT: RepeatWrapping, magFilter: LinearFilter, minFilter: LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 8, needsUpdate: true });
}

// Round stones of all sizes on sand: how high, and how pale each is
function stones(rng, across) {
  const high = new Float32Array(TILE * TILE), tone = new Float32Array(TILE * TILE).fill(0.45), size = TILE / across;
  for (let n = 0; n < across * across * 1.5; n++) {
    const x = rng() * TILE, y = rng() * TILE, r = size * (0.22 + 0.42 * rng() ** 2), long = 0.7 + 0.6 * rng(), turn = rng() * Math.PI, sin = Math.sin(turn), cos = Math.cos(turn), pale = rng(), reach = Math.ceil(r * 1.4), up = 0.5 * rng();
    for (let j = -reach; j <= reach; j++) for (let i = -reach; i <= reach; i++) {
      const d = Math.hypot((i * cos + j * sin) / long, (j * cos - i * sin) * long) / r, at = wrap(Math.floor(y) + j, TILE) * TILE + wrap(Math.floor(x) + i, TILE);
      if (d >= 1) continue;
      const h = (Math.sqrt(1 - d * d) * r / size + up) / 1.2;
      if (h > high[at]) { high[at] = Math.min(1, h); tone[at] = pale; }
    }
  }
  return [high, tone];
}

export function createDetail(seed = 'detail') {
  const rng = makeRng(seed), crest = n => (1 - Math.min(1, Math.abs(n) * 1.6)) ** 2, plain = n => n;
  const rock = tile('rock relief', pile(rng, 4, 7, crest, 0.52, 1.7), pile(rng, 32, 4, plain), 3.2);
  const turf = tile('turf relief', pile(rng, 8, 6, plain, 0.68), pile(rng, 64, 3, n => Math.abs(n)), 2.6);
  const gravel = tile('gravel', ...stones(rng, 56), 0.9);
  return { rock, turf, gravel, dispose() { for (const t of [rock, turf, gravel]) t.dispose(); } };
}
