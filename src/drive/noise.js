// Seeded 2D value noise. Seeds are 32-bit integers.

function lattice(ix, iz, seed) {
  let h = Math.imul(ix, 0x27d4eb2d) ^ Math.imul(iz, 0x165667b1) ^ Math.imul(seed, 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 2147483647.5 - 1;
}

const fade = t => t * t * t * (t * (t * 6 - 15) + 10);
const lerp = (a, b, t) => a + (b - a) * t;

// Range [-1, 1].
export function noise2(x, z, seed) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const u = fade(x - ix), v = fade(z - iz);
  return lerp(
    lerp(lattice(ix, iz, seed), lattice(ix + 1, iz, seed), u),
    lerp(lattice(ix, iz + 1, seed), lattice(ix + 1, iz + 1, seed), u),
    v,
  );
}

function octaveSum(x, z, seed, octaves, shape) {
  let sum = 0, total = 0, amp = 1, freq = 1;
  for (let o = 0; o < octaves; o++) {
    sum += amp * shape(noise2(x * freq, z * freq, seed + o));
    total += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / total;
}

// Range [-1, 1].
export const fbm = (x, z, seed, octaves) => octaveSum(x, z, seed, octaves, n => n);

// Sharp crests where the noise crosses zero. Range [0, 1].
export const ridged = (x, z, seed, octaves) =>
  octaveSum(x, z, seed, octaves, n => (1 - Math.abs(n)) ** 2);

// Like noise2, but made of slopes instead of heights, so that crests run every way and not
// mostly along the grid: for anything big enough to be seen from afar. Range about [-1, 1].
const WAYS = 64, SIN = Float64Array.from({ length: WAYS }, (_, n) => Math.sin(n / WAYS * 2 * Math.PI)), COS = Float64Array.from({ length: WAYS }, (_, n) => Math.cos(n / WAYS * 2 * Math.PI));
const slope = (ix, iz, seed, dx, dz) => { const n = Math.floor((lattice(ix, iz, seed) + 1) * WAYS / 2) & (WAYS - 1); return SIN[n] * dx + COS[n] * dz; };
export function slopes2(x, z, seed) {
  const ix = Math.floor(x), iz = Math.floor(z), dx = x - ix, dz = z - iz, u = fade(dx), v = fade(dz);
  return 1.7 * lerp(
    lerp(slope(ix, iz, seed, dx, dz), slope(ix + 1, iz, seed, dx - 1, dz), u),
    lerp(slope(ix, iz + 1, seed, dx, dz - 1), slope(ix + 1, iz + 1, seed, dx - 1, dz - 1), u),
    v,
  );
}
