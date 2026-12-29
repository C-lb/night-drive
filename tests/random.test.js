import { expect, test } from 'vitest';
import { makeRng } from '../src/drive/rng.js';
import { fbm, noise2, ridged } from '../src/drive/noise.js';

test('noise is deterministic and in range', () => {
  const rng = makeRng(1);
  for (let i = 0; i < 2000; i++) {
    const x = rng() * 200 - 100, z = rng() * 200 - 100;
    for (const v of [noise2(x, z, 7), fbm(x, z, 7, 4), ridged(x, z, 7, 4)]) {
      expect(Math.abs(v)).toBeLessThanOrEqual(1);
    }
    expect(noise2(x, z, 7)).toBe(noise2(x, z, 7));
  }
  expect(noise2(1.5, 2.5, 7)).not.toBe(noise2(1.5, 2.5, 8));
  expect(noise2(3 - 1e-6, 2.5, 7)).toBeCloseTo(noise2(3 + 1e-6, 2.5, 7), 4);
});

test('rng repeats per seed and stays in [0, 1)', () => {
  const a = makeRng('abc'), b = makeRng('abc');
  for (let i = 0; i < 1000; i++) {
    const v = a();
    expect(v).toBe(b());
    expect(v).toBeGreaterThanOrEqual(0);
    expect(v).toBeLessThan(1);
  }
  expect(makeRng('a')()).not.toBe(makeRng('b')());
});
