import { describe, expect, it } from 'vitest';
import { createCityPlan } from '../src/drive/cityPlan.js';
import { wholePiece } from '../src/render/city/block.js';
import { lookOf } from '../src/render/city/looks/index.js';
import { boardsOf } from '../src/render/city/signBoards.js';

const look = lookOf('hongkong'), boards = boardsOf(look);
const APART = 125; // metres before a wording may come again on one street, whichever side

// All signs with words, by the street they are seen from: {board, side, along, over}
function alongStreets(plan, from, to) {
  const streets = new Map();
  for (let i = from; i <= to; i++) for (let j = from; j <= to; j++) {
    const { signs, bounds: b } = wholePiece(plan, i, j, look), here = plan.junction(i, j);
    for (const s of signs) {
      if (typeof s.board !== 'number' || !['up', 'across', 'shop'].includes(boards[s.board].shape) || !boards[s.board].text) continue;
      const gaps = { '-x': s.x - b.x0, '+x': b.x1 - s.x, '-z': s.z - b.z0, '+z': b.z1 - s.z };
      const [side] = Object.entries(gaps).sort((p, q) => p[1] - q[1])[0];
      if (s.cut) continue; // a corner's signs are seen from both streets
      const alongZ = side[1] === 'x', key = `${side[1]}${alongZ ? i + (side === '+x') : j + (side === '+z')}`;
      if (!streets.has(key)) streets.set(key, []);
      streets.get(key).push({ board: s.board, side, along: alongZ ? here.z + s.z : here.x + s.x });
    }
  }
  return streets;
}

describe.each([1, 4])('the words on signs, seed %i', seed => {
  const streets = alongStreets(createCityPlan(seed, 'hongkong'), -3, 3);
  it('do not come again nearby or across the street', () => {
    const faults = [];
    let signs = 0;
    for (const [street, list] of streets) {
      signs += list.length;
      list.forEach((a, n) => list.slice(n + 1).forEach(b => { if (a.board === b.board && Math.abs(a.along - b.along) < APART) faults.push(`${street} ${boards[a.board].text} ${a.side}${Math.round(a.along)} ${b.side}${Math.round(b.along)}`); }));
    }
    expect(signs).toBeGreaterThan(1500);
    expect(faults.length, faults.slice(0, 4).join('; ')).toBe(0);
  });
});

it('has over a hundred different boards, no two alike', () => {
  const words = look.signs.boards.map(b => `${b.shape} ${b.text}`);
  expect(words.length).toBeGreaterThan(100);
  expect(new Set(words).size).toBe(words.length);
  expect(new Set(look.signs.shops.map(s => s.text)).size).toBe(look.signs.shops.length);
});

it('keeps the low streets quiet', () => {
  const plan = createCityPlan(1, 'hongkong'), light = { neon: [], lowrise: [] };
  for (let i = -12; i < 12; i++) for (let j = -12; j < 12; j += 2) {
    const { district } = plan.block(i, j);
    if (light[district] && light[district].length < 8) light[district].push(wholePiece(plan, i, j, look).signs.reduce((s, x) => s + x.w * x.h * x.power, 0));
  }
  const mean = list => list.reduce((a, b) => a + b, 0) / list.length;
  expect(mean(light.lowrise)).toBeLessThan(mean(light.neon) / 12);
});
