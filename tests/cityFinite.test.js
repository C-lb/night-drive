// A number that isn't finite can't be drawn, and in the sort by range (pack.js) it also spoils
// the order of everything around it.

import { expect, it } from 'vitest';
import { createCityPlan } from '../src/drive/cityPlan.js';
import { wholePiece } from '../src/render/city/block.js';
import { KIND } from '../src/render/city/content.js';
import { lookOf } from '../src/render/city/looks/index.js';
import { createPacked, pack, rangeOf, STEPS } from '../src/render/city/pack.js';

const LISTS = ['boxes', 'walls', 'shops', 'signs', 'lights', 'signals', 'cars', 'trees', 'steam', 'posts'];
const name = kind => Object.keys(KIND).find(k => KIND[k] === kind);

it.each(['hongkong', 'tokyo'])('every number that is drawn in %s is finite, in every district', { timeout: 60_000 }, style => {
  const look = lookOf(style), to = createPacked(look), faults = [], districts = new Set();
  // Any number in an item, however deep. A box has no optional parts, so none may be missing.
  const check = (value, where) => {
    if (typeof value === 'number' ? !Number.isFinite(value) : value === undefined) faults.push(where);
    else if (value && typeof value === 'object') for (const [key, v] of Object.entries(value)) if (v !== undefined || where.includes('boxes')) check(v, `${where}.${key}`);
  };
  for (const seed of [1, 31]) {
    const plan = createCityPlan(seed, style);
    for (let i = -5; i <= 5; i++) for (let j = -5; j <= 5; j++) {
      const content = wholePiece(plan, i, j, look), at = `seed ${seed} ${i}/${j}`;
      districts.add(content.bounds.district);
      for (const list of LISTS) {
        expect(Array.isArray(content[list]), list).toBe(true);
        for (const item of content[list]) check(item, `${at} ${list} ${list === 'boxes' ? name(item.kind) : ''}`);
      }
      for (const part of ['corners', 'marks']) if (!content.ground[part].every(Number.isFinite)) faults.push(`${at} ground.${part}`);

      // And as it is sent to the graphics card, where a missing part shows as well
      const work = pack(content, to, () => ({ layer: 0, u0: 0, v0: 0, u1: 1, v1: 1 }), look);
      let step; do step = work.next(); while (!step.done);
      const { steps, ...count } = step.value;
      for (const list of ['boxes', 'walls', 'shops', 'signs']) for (const [part, array] of Object.entries(to[list])) {
        if (!array.subarray(0, count[list] * 4).every(Number.isFinite)) faults.push(`${at} packed ${list}.${part}`);
      }
      const ranges = content.boxes.map(rangeOf);
      STEPS.forEach((_, s) => { const from = s ? STEPS[s - 1] : 0; if (steps[s] !== ranges.filter(r => r >= from).length) faults.push(`${at} draws ${steps[s]} boxes in step ${s}`); });
    }
  }
  expect([...districts].sort()).toEqual(Object.keys(look.districts).sort());
  expect(faults.length, faults.slice(0, 6).join('; ')).toBe(0);
});
