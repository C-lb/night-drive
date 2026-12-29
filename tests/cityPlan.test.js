import { describe, expect, test } from 'vitest';
import { createCityPlan } from '../src/drive/cityPlan.js';
import { DISTRICTS, STYLES } from '../src/drive/cityStyles.js';

const range = (from, to) => Array.from({ length: to - from + 1 }, (_, k) => from + k);
// Around the origin, and 100km out on both sides.
const PLACES = [range(-20, 20), range(620, 640), range(-640, -620)];

// Everything a plan says about a patch of city.
const describePatch = (p, at) => at.flatMap(i => [
  p.streetX(i), p.streetZ(i), ...at.map(j => [p.block(i, j), p.junction(i, j)]),
]);

test('styles are whole and use known districts', () => {
  expect(STYLES.map(s => s.id)).toEqual(['hongkong', 'tokyo', 'chongqing', 'newyork', 'sanfrancisco']);
  expect(STYLES.map(s => s.side)).toEqual(['left', 'left', 'right', 'right', 'right']);
  for (const style of STYLES) {
    expect(style.districts.mix).toHaveLength(5);
    for (const d of style.districts.mix) expect(DISTRICTS).toContain(d);
  }
  expect(() => createCityPlan('x', 'atlantis')).toThrow(/atlantis/);
  expect(() => createCityPlan('x')).toThrow();
});

test('New York is a strict grid of avenues and cross streets; Hong Kong is not', () => {
  const ny = createCityPlan('a', 'newyork'), hk = createCityPlan('a', 'hongkong');
  for (const i of PLACES[0]) {
    expect(ny.streetX(i).class).toBe('avenue');
    expect(Math.abs(ny.streetZ(i).centre - 122 * i)).toBeLessThanOrEqual(2);
  }
  expect(PLACES[0].some(i => Math.abs(hk.streetZ(i).centre - 142 * i) > 10)).toBe(true);
});

describe.each(STYLES)('$name', style => {
  const plan = createCityPlan('plan test', style.id);

  test('the same seed gives the same city, whatever order it is asked in', () => {
    const at = range(-6, 6);
    const there = describePatch(createCityPlan('one', style.id), at);
    const other = createCityPlan('one', style.id);
    describePatch(other, [...at].reverse());
    expect(describePatch(other, at)).toEqual(there);
    expect(describePatch(createCityPlan('two', style.id), at)).not.toEqual(there);
  });

  for (const [name, axis] of [['streetX', 'x'], ['streetZ', 'z']]) {
    test(`${name}: sizes, spacing and classes`, () => {
      const { pitch, shift, avenueEvery } = style.grid[axis];
      for (const at of PLACES) {
        const gaps = at.map(i => plan[name](i + 1).centre - plan[name](i).centre);
        expect(Math.min(...gaps)).toBeGreaterThanOrEqual(100); // room to signal and slow down
        expect(Math.max(...gaps) - Math.min(...gaps)).toBeGreaterThan(shift);
        expect(Math.abs(gaps.reduce((a, b) => a + b) / gaps.length - pitch)).toBeLessThan(shift);
        for (const i of at) {
          const a = plan[name](i), like = style[a.class];
          expect(['street', 'avenue']).toContain(a.class);
          expect(like.lanes).toContain(a.lanes);
          expect(a.limit * 3.6).toBeCloseTo(like.limit, 9);
          expect(a.halfWidth).toBeCloseTo(like.median + a.lanes * like.laneWidth + like.shoulder, 9);
        }
        const avenues = at.filter(i => plan[name](i).class === 'avenue');
        expect(Math.abs(avenues.length - at.length / avenueEvery)).toBeLessThanOrEqual(2);
        if (avenueEvery > 1) for (const i of avenues) expect(plan[name](i + 1).class).toBe('street');
      }
    });
  }

  test('streets along x and along z are not copies of each other', () => {
    const shifts = axis => range(0, 9).map(i => plan[`street${axis.toUpperCase()}`](i).centre / style.grid[axis].pitch - i);
    expect(shifts('x')).not.toEqual(shifts('z'));
  });

  test('blocks run from kerb to kerb and have their own seeds', () => {
    const seeds = new Set();
    for (const at of PLACES) {
      for (const i of at) for (const j of at) {
        const b = plan.block(i, j);
        const west = plan.streetX(i), east = plan.streetX(i + 1), south = plan.streetZ(j), north = plan.streetZ(j + 1);
        expect(b.x0).toBe(west.centre + west.halfWidth);
        expect(b.x1).toBe(east.centre - east.halfWidth);
        expect(b.z0).toBe(south.centre + south.halfWidth);
        expect(b.z1).toBe(north.centre - north.halfWidth);
        expect(b.district).toBe(plan.district((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2));
        expect(b.seed).toBe(b.seed | 0);
        seeds.add(b.seed);
      }
    }
    const count = PLACES.reduce((n, at) => n + at.length ** 2, 0);
    expect(seeds.size).toBeGreaterThan(count - 3);
  });

  describe('districts', () => {
    test('a whole block is one district', () => {
      for (const at of PLACES) for (const i of at.slice(0, 8)) for (const j of at.slice(0, 8)) {
        const b = plan.block(i, j);
        for (const u of [0, 0.5, 1]) for (const v of [0, 0.5, 1]) {
          expect(plan.district(b.x0 + (b.x1 - b.x0) * u, b.z0 + (b.z1 - b.z0) * v)).toBe(b.district);
        }
      }
    });

    test('the mood changes every kilometre or so, and all in the mix turn up', () => {
      for (const far of [0, 1e5, -1e5]) {
        const seen = new Set(), runs = [];
        for (let line = 0; line < 12; line++) {
          for (const at of [t => plan.district(far + t, far + line * 400), t => plan.district(far + line * 400, far + t)]) {
            let since = 0, last = at(0);
            for (let t = 0; t <= 12000; t += 20) {
              const d = at(t);
              seen.add(d);
              if (d !== last) { runs.push(t - since); since = t; last = d; }
            }
            runs.push(12000 - since);
          }
        }
        expect(seen).toEqual(new Set(style.districts.mix));
        expect(Math.max(...runs)).toBeLessThan(3300);
        const mean = runs.reduce((a, b) => a + b) / runs.length;
        expect(mean).toBeGreaterThan(500);
        expect(mean).toBeLessThan(1600);
      }
    });
  });

  test('turns across oncoming traffic are allowed at every third junction along any street', () => {
    for (const at of PLACES) for (const i of at) {
      for (const line of [k => plan.junction(i, k), k => plan.junction(k, i)]) {
        const allowed = at.filter(k => line(k).crossTurns);
        expect(allowed.length).toBeGreaterThanOrEqual(Math.floor(at.length / 3));
        for (let k = 1; k < allowed.length; k++) expect(allowed[k] - allowed[k - 1]).toBe(3);
      }
    }
  });

  test('hours of driving do not grow what the plan keeps', () => {
    const p = createCityPlan('long', style.id);
    const first = p.block(0, 0);
    for (let i = 1; i < 6000; i++) p.block(i, i);
    expect(p.cached()).toBeLessThan(3000);
    expect(p.block(0, 0)).toEqual(first);
  });
});
