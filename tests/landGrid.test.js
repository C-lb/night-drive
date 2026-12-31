import { describe, expect, it } from 'vitest';
import { CELLS, choose, growPiece, LEVELS, PIECES, ROW, VALUES } from '../src/render/trip/landGrid.js';

function settle(x, z) {
  const made = new Set();
  for (;;) {
    const { draw, want } = choose(x, z, key => made.has(key));
    if (!want.length) return { draw, made };
    for (const p of want) made.add(p.key);
  }
}

describe('the pieces of land', () => {
  it('has room for all that any place needs', () => {
    let most = 0;
    for (let n = 0; n < 300; n++) most = Math.max(most, settle((n * 397) % 4096, (n * 911) % 4096).made.size);
    expect(most).toBeLessThan(PIECES - 40);
  });
  it('covers every place near the eye once', () => {
    const { draw } = settle(700, -1300);
    for (let n = 0; n < 200; n++) {
      const x = 700 + Math.cos(n) * n * 40, z = -1300 + Math.sin(n) * n * 40;
      expect(draw.filter(p => x >= p.x && x < p.x + p.size && z >= p.z && z < p.z + p.size)).toHaveLength(1);
    }
  });
  it('grows a slope with the right heights and slants', () => {
    const slope = (x, z) => x * 0.2 - z * 0.1, steps = growPiece({ level: 1, x: 256, z: 512, size: LEVELS[1].size }, { ground: slope, far: slope, trees: () => 0, water: () => 9 });
    let step;
    do step = steps.next(); while (!step.done);
    const { points } = step.value, n = (5 * ROW + 7) * VALUES, cell = LEVELS[1].size / CELLS;
    expect(points[n]).toBeCloseTo(slope(256 + 7 * cell, 512 + 5 * cell), 3);
    expect(points[n + 1]).toBeCloseTo(points[n], 3);
    expect([points[n + 4], points[n + 5]].map(v => Number(v.toFixed(3)))).toEqual([0.2, -0.1]);
  });
});
