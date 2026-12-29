import { describe, expect, it } from 'vitest';
import { createCityPlan } from '../src/drive/cityPlan.js';
import { wholePiece } from '../src/render/city/block.js';
import { lookOf } from '../src/render/city/looks/index.js';
import { boardsOf } from '../src/render/city/signBoards.js';

const look = lookOf('hongkong'), boards = boardsOf(look);
const APART = 125; // metres before the same words may come again on one street, whichever side

// What a sign says that must not be said again nearby: its main line, and a second line in Chinese
const saysOf = ({ text, sub }) => [text, ...(/\p{Script=Han}/u.test(sub ?? '') ? [sub] : [])];

// All signs with words, by the street they are seen from: {says, side, along}. A sign on
// a cut corner is seen from both of its streets.
function alongStreets(plan, from, to) {
  const streets = new Map();
  let missing = 0, corners = 0;
  for (let i = from; i <= to; i++) for (let j = from; j <= to; j++) {
    const { signs, shops, bounds: b } = wholePiece(plan, i, j, look), here = plan.junction(i, j);
    missing += shops.filter(s => s.state === 'open' || s.state === 'shut').length - signs.filter(s => boards[s.board]?.shape === 'shop').length + signs.filter(s => String(s.board).startsWith('drawing')).length;
    for (const s of signs) {
      if (typeof s.board !== 'number' || !['up', 'across', 'shop'].includes(boards[s.board].shape)) continue;
      const gaps = { '-x': s.x - b.x0, '+x': b.x1 - s.x, '-z': s.z - b.z0, '+z': b.z1 - s.z };
      const sides = Object.entries(gaps).sort((p, q) => p[1] - q[1]).map(([side]) => side).slice(0, s.cut ? 2 : 1);
      if (s.cut) { corners++; expect(new Set(sides.map(side => side[1])).size).toBe(2); }
      for (const side of sides) {
        const alongZ = side[1] === 'x', key = `${side[1]}${alongZ ? i + (side === '+x') : j + (side === '+z')}`;
        if (!streets.has(key)) streets.set(key, []);
        streets.get(key).push({ sign: s, says: saysOf(boards[s.board]), side, along: alongZ ? here.z + s.z : here.x + s.x });
      }
    }
  }
  return { streets, missing, corners };
}

describe.each([1, 4, 9, 23, 5, 6])('the words on signs, seed %i', seed => {
  const { streets, missing, corners } = alongStreets(createCityPlan(seed, 'hongkong'), -4, 4);
  it('do not come again nearby, as a main or a second line, on hanging signs, shops or corners, on either side', () => {
    const faults = [];
    let signs = 0;
    for (const [street, list] of streets) {
      signs += list.length;
      list.forEach((a, n) => list.slice(n + 1).forEach(b => { if (a.sign !== b.sign && Math.abs(a.along - b.along) < APART && a.says.some(t => b.says.includes(t))) faults.push(`${street} ${a.says} ${a.side}${Math.round(a.along)} ${b.side}${Math.round(b.along)}`); }));
    }
    expect(signs).toBeGreaterThan(3000);
    expect(corners).toBeGreaterThan(200);
    expect(faults.length, faults.slice(0, 4).join('; ')).toBe(0);
    expect(missing / signs, 'places left without words').toBeLessThan(0.14);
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

it('leaves signs without a back only where they lie flat on a wall or a roof', () => {
  const plan = createCityPlan(1, 'hongkong'), open = [];
  for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) {
    const { signs, bounds: b } = wholePiece(plan, i, j, look);
    for (const s of signs) if (s.tubes && s.frame === 'open' && !s.cut) {
      const alongZ = Math.min(s.x - b.x0, b.x1 - s.x) < Math.min(s.z - b.z0, b.z1 - s.z);
      open.push(Math.abs(alongZ ? Math.sin(s.yaw) : Math.cos(s.yaw))); // 1 if it faces across the street
    }
  }
  expect(open.length).toBeGreaterThan(20);
  expect(Math.min(...open)).toBeGreaterThan(0.9);
});
