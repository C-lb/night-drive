// The surface of asphalt, made once while loading. Two pictures, both repeating:
//
//   stones    FINE metres wide. How the surface tilts to each side, how high it is, and the
//             square of the tilt. Averaged over many stones the tilts cancel out but their
//             squares don't, so further off the road turns from single glints to a sheen.
//   mendings  COARSE metres wide: cracks, squares of newer asphalt with their tarred
//             edges, how the road sinks, and stains.

import { DataTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, RGBAFormat } from 'three/webgpu';
import { makeRng } from '../../drive/rng.js';

export const FINE = 3, COARSE = 24; // metres; each fits into PERIOD a whole number of times
export const TILT = 0.8;            // the steepest slope kept
const SIZE = 1024, STONES = 230;    // pixels, and stones side by side: 13 mm each

const byte = v => Math.max(0, Math.min(255, Math.round(v * 255)));

function picture(name, data) {
  const texture = new DataTexture(data, SIZE, SIZE, RGBAFormat);
  Object.assign(texture, {
    name, colorSpace: NoColorSpace, wrapS: RepeatWrapping, wrapT: RepeatWrapping, magFilter: LinearFilter, minFilter: LinearMipmapLinearFilter,
    generateMipmaps: true, anisotropy: 8, needsUpdate: true,
  });
  return texture;
}

// Rounded stones of many sizes, tipped this way and that, bedded in tar
function* stoneHeights(rng) {
  const count = STONES * STONES, of = () => Float32Array.from({ length: count }, () => rng());
  const [px, pz, top, wide, tipX, tipZ] = [of(), of(), of(), of(), of(), of()], heights = new Float32Array(SIZE * SIZE), cell = STONES / SIZE;
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const u = (x + 0.5) * cell, v = (y + 0.5) * cell, i = Math.floor(u), j = Math.floor(v);
      let high = 0.12;
      for (let b = j - 1; b <= j + 1; b++) for (let a = i - 1; a <= i + 1; a++) {
        const n = (a + STONES) % STONES + ((b + STONES) % STONES) * STONES, dx = u - a - px[n], dz = v - b - pz[n], r = 0.42 + wide[n] * 0.5, d = (dx * dx + dz * dz) / (r * r);
        if (d < 1) high = Math.max(high, 0.35 + top[n] * 0.65 - d * d * 0.55 + (tipX[n] - 0.5) * dx * 0.7 + (tipZ[n] - 0.5) * dz * 0.7);
      }
      heights[x + y * SIZE] = high;
    }
    if (y % 128 === 127) yield;
  }
  return heights;
}

function* paintStones() {
  const heights = yield* stoneHeights(makeRng('asphalt')), data = new Uint8Array(SIZE * SIZE * 4), at = (x, y) => heights[(x + SIZE) % SIZE + (y + SIZE) % SIZE * SIZE];
  const steep = 0.0036 / (2 * FINE / SIZE); // a stone stands about 3.6 mm proud
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const n = (x + y * SIZE) * 4, clip = v => Math.max(-TILT, Math.min(TILT, v)), dx = clip((at(x + 1, y) - at(x - 1, y)) * steep), dz = clip((at(x, y + 1) - at(x, y - 1)) * steep);
    data[n] = byte(dx / TILT / 2 + 0.5);
    data[n + 1] = byte(dz / TILT / 2 + 0.5);
    data[n + 2] = byte(at(x, y));
    data[n + 3] = byte((dx * dx + dz * dz) / (2 * TILT * TILT));
  }
  return picture('asphalt', data);
}

function* paintMendings() {
  const rng = makeRng('mendings'), layers = Array.from({ length: 4 }, () => new Float32Array(SIZE * SIZE)), [cracks, patches, sunk, stains] = layers, metre = SIZE / COARSE;
  const dot = (layer, x, y, r, much) => {
    for (let b = Math.floor(y - r - 1); b <= y + r + 1; b++) for (let a = Math.floor(x - r - 1); a <= x + r + 1; a++) {
      const n = (a + SIZE * 4) % SIZE + (b + SIZE * 4) % SIZE * SIZE, v = much * Math.max(0, Math.min(1, r + 0.5 - Math.hypot(a - x, b - y)));
      if (v > layer[n]) layer[n] = v;
    }
  };
  // A crack wanders, forks, and runs out.
  function crack(x, y, way, long, wide) {
    let turn = 0;
    for (let s = 0; s < long; s++) {
      turn = turn * 0.86 + (rng() - 0.5) * 0.36;
      way += turn * 0.4;
      x += Math.cos(way);
      y += Math.sin(way);
      const left = 1 - s / long;
      dot(cracks, x, y, wide * (0.35 + 0.65 * left) * (0.6 + rng() * 0.6), 0.45 + 0.55 * left);
      if (long > 60 && rng() < 0.016) crack(x, y, way + (rng() < 0.5 ? 1 : -1) * (0.5 + rng() * 0.8), long * left * 0.5, wide * 0.7);
    }
  }
  for (let n = 0; n < 16; n++) crack(rng() * SIZE, rng() * SIZE, Math.round(rng() * 3) * Math.PI / 2 + (rng() - 0.5), 90 + rng() * 260, 0.55 + rng() * 0.5);
  yield;
  // Where the road has been dug up: squares along and across it, each sunk a little
  for (let n = 0; n < 9; n++) {
    const along = rng() < 0.5, w = (along ? 0.7 + rng() * 0.8 : 2 + rng() * 5) * metre, h = (along ? 2 + rng() * 5 : 0.7 + rng() * 0.8) * metre, x0 = Math.floor(rng() * SIZE), y0 = Math.floor(rng() * SIZE), tone = 0.35 + rng() * 0.65;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const at = (x0 + x) % SIZE + (y0 + y) % SIZE * SIZE, edge = Math.min(x, y, w - x, h - y) + (rng() - 0.5);
      patches[at] = tone;
      cracks[at] = edge < 2.2 ? 0.6 : cracks[at] * 0.2;
      sunk[at] = Math.max(sunk[at], Math.min(1, edge / 14) * tone);
    }
  }
  yield;
  // Oil, and what drips from parked lorries
  for (let n = 0; n < 130; n++) { const x = rng() * SIZE, y = rng() * SIZE, r = 1.5 + rng() ** 3 * 13; for (let k = 0; k < 5; k++) dot(stains, x + (rng() - 0.5) * r * 2, y + (rng() - 0.5) * r * 2, r * (0.3 + rng() * 0.7), 0.25 + rng() * 0.5); }
  const data = new Uint8Array(SIZE * SIZE * 4);
  layers.forEach((layer, c) => layer.forEach((v, n) => { data[n * 4 + c] = byte(v); }));
  return picture('mendings', data);
}

// Yields now and then, as it takes a while.
export function* paintRoad() {
  return { stones: yield* paintStones(), mendings: yield* paintMendings() };
}
