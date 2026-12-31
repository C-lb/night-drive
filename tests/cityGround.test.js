import { describe, expect, it } from 'vitest';
import { createCityPlan } from '../src/drive/cityPlan.js';
import { MARK } from '../src/render/city/content.js';
import { HATCH, RING, SLAB, SLABS } from '../src/render/city/groundMaterial.js';
import { PERIOD } from '../src/render/city/lightGrid.js';
import { lookOf } from '../src/render/city/looks/index.js';
import { COARSE, FINE, paintRoad } from '../src/render/city/roadTexture.js';
import { liesOf } from '../src/render/city/streets.js';
import { wholePiece } from '../src/render/city/block.js';
import { BOX } from '../src/render/rain.js';
import { hasRailway } from '../src/render/city/overhead.js';

describe('patterns on the ground', () => {
  it('fit into the step the origin moves by, so that they stay put when it does', () => {
    for (const size of [SLAB, HATCH, RING, FINE, COARSE, BOX.across, 48, 12, 3, 0.75]) expect(Math.abs(PERIOD / size - Math.round(PERIOD / size))).toBeLessThan(1e-9);
    expect(SLABS).toBe(3840); // each slab's shade comes from its number, counted round
  });
});

describe('the surface of the road', () => {
  const work = paintRoad();
  let step = work.next();
  while (!step.done) step = work.next();
  const { stones, mendings } = step.value;

  it('leans no way on average, and keeps the squares of its slopes', () => {
    const { data } = stones.image, sums = [0, 0, 0, 0];
    for (let n = 0; n < data.length; n += 4) {
      const [x, z] = [data[n] / 127.5 - 1, data[n + 1] / 127.5 - 1];
      sums[0] += x; sums[1] += z; sums[2] += (x * x + z * z) / 2; sums[3] += data[n + 3] / 255;
    }
    const [x, z, squares, kept] = sums.map(v => v * 4 / data.length);
    expect(Math.abs(x)).toBeLessThan(0.01);
    expect(Math.abs(z)).toBeLessThan(0.01);
    expect(kept).toBeGreaterThan(0.01);
    expect(Math.abs(kept - squares)).toBeLessThan(0.003);
  });

  it('repeats without a seam', () => {
    for (const { image: { data, width, height } } of [stones, mendings]) {
      const across = (a, b) => { let sum = 0; for (let y = 0; y < height; y++) for (let c = 0; c < 3; c++) sum += Math.abs(data[(a + y * width) * 4 + c] - data[(b + y * width) * 4 + c]); return sum; };
      const usual = [100, 300, 500, 700, 900].map(x => across(x, x + 1));
      expect(across(width - 1, 0)).toBeLessThan(Math.max(...usual) * 1.5 + 1);
    }
  });
});

describe('where the ground lies on its street', () => {
  it('is measured from the middle of the street, and only on its road', () => {
    const roads = [{ axis: 'z', street: { halfWidth: 5, lanes: 1, class: 'street' }, from: 10, to: 90 }, { axis: 'x', street: { halfWidth: 12, lanes: 3, class: 'avenue' }, from: 20, to: 80 }];
    const lies = corners => liesOf(corners, roads);
    expect(lies([-3, 0, 40, 3, 0, 40, 3, 0, 50])).toEqual([-3, 0.1, 3, 0.1, 3, 0.1]);
    expect(lies([40, 0, 2, 50, 0, 2, 50, 0, 11])).toEqual([2, 2.3, 2, 2.3, 11, 2.3]);
    expect(lies([8, 0, 40, 9, 0, 40, 9, 0, 50])).toEqual([0, 0, 0, 0, 0, 0]);
  });

  it.each(['tokyo', 'hongkong'])('is known for every corner in %s, and iron covers lie in the lanes', name => {
    const plan = createCityPlan(3, name);
    let covers = 0;
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) {
      const { corners, marks, lies } = wholePiece(plan, i, j, lookOf(name)).ground;
      expect(lies.length).toBe(corners.length / 3 * 2);
      for (let n = 0; n < marks.length; n += 9) if (marks[n] === MARK.cover) { covers++; expect(lies[n / 3 * 2 + 1]).toBeGreaterThan(0); }
    }
    expect(covers).toBeGreaterThan(20);
  });
});

describe('the railway', () => {
  it('runs beside every block of its district', () => {
    const look = lookOf('hongkong');
    for (const seed of [1, 2, 7]) {
      const plan = createCityPlan(seed, 'hongkong');
      let blocks = 0, without = 0;
      for (let i = -30; i < 30; i++) for (let j = -30; j < 30; j++) if (plan.block(i, j).district === 'elevated') {
        blocks++;
        if (!hasRailway(plan, i, j, look) && !hasRailway(plan, i + 1, j, look)) without++;
      }
      expect(blocks).toBeGreaterThan(100);
      expect(without).toBe(0);
    }
  });
});
