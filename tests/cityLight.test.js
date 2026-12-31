// What colour the signs throw on the street (citySigns.test.js has how bright they are)

import { describe, expect, it } from 'vitest';
import { createCityPlan } from '../src/drive/cityPlan.js';
import { wholePiece } from '../src/render/city/block.js';
import { linear } from '../src/render/city/lightGrid.js';
import { lookOf } from '../src/render/city/looks/index.js';
import { thrown } from '../src/render/city/signs.js';

describe('signs as lights', () => {
  it.each(['tokyo', 'hongkong'])('all throw some light of a real colour in %s', name => {
    const plan = createCityPlan(1, name), look = lookOf(name);
    for (let i = -3; i <= 3; i++) for (const { colour, power } of wholePiece(plan, i, 0, look).lights) {
      expect(power).toBeGreaterThan(0);
      expect(colour).toBeGreaterThan(0);
    }
  });

  it('throw a paler light of the same hue and strength', () => {
    const pale = linear(thrown(0xff2010, 0.5)), full = linear(0xff2010);
    expect(pale[0]).toBeCloseTo(full[0], 1);
    expect(pale[1]).toBeGreaterThan(full[1] + 0.3);
    expect(pale[1]).toBeGreaterThan(pale[2] - 0.01);
    linear(thrown(0x3080e0, 0)).forEach((v, n) => expect(v).toBeCloseTo(linear(0x3080e0)[n], 1));
  });
});
