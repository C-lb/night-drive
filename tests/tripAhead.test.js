import { describe, expect, it } from 'vitest';
import { createLand } from '../src/drive/land.js';
import { createTripPlan } from '../src/drive/tripPlan.js';
import { choose, growPiece, REACH } from '../src/render/trip/landGrid.js';
import { createLandSource } from '../src/render/trip/landSource.js';

describe('land that comes into view', () => {
  it('is never made on the spot', () => {
    const plan = createTripPlan('1', 'rockies'), land = createLand(plan), source = createLandSource(plan, land), made = new Set(), road = plan.road('1/-1/0');
    let before = 0;
    for (let m = 0; m <= 3000; m += 300) {
      const x = road.x[0] + m * 0.8, z = road.z[0] + m * 0.6;
      while (!land.prepare(x, z, { reach: REACH, close: 1000, enough: () => false }));
      if (m === 0) before = land.rushed();
      for (;;) {
        const { want } = choose(x, z, key => made.has(key));
        if (!want.length) break;
        for (const piece of want) {
          made.add(piece.key);
          if (piece.level < 4) continue; // the near ones are made from finer land, which costs little
          for (const steps = growPiece(piece, source); !steps.next().done;);
        }
      }
    }
    expect(land.rushed()).toBe(before);
  }, 60000);
});
