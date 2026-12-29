import { describe, expect, it } from 'vitest';
import { createCityPlan } from '../src/drive/cityPlan.js';
import { HATCH, PATCH, SLAB, SLABS } from '../src/render/city/groundMaterial.js';
import { PERIOD } from '../src/render/city/lightGrid.js';
import { lookOf } from '../src/render/city/looks/index.js';
import { hasRailway } from '../src/render/city/overhead.js';

describe('patterns on the ground', () => {
  it('fit into the step the origin moves by, so that they stay put when it does', () => {
    for (const size of [SLAB, HATCH, PATCH, 48, 12, 3, 0.75]) expect(Math.abs(PERIOD / size - Math.round(PERIOD / size))).toBeLessThan(1e-9);
    expect(SLABS).toBe(3840); // each slab's shade comes from its number, counted round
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
