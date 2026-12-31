// The neon has to last at 80 km/h, and still stop now and then.

import { describe, expect, it } from 'vitest';
import { createCityPlan } from '../src/drive/cityPlan.js';
import { wholePiece } from '../src/render/city/block.js';
import { lookOf } from '../src/render/city/looks/index.js';
import { inPocket, pocketMood } from '../src/render/city/pockets.js';
import { neonOnDrive, PLENTY } from './neonAhead.js';

const SEEDS = ['1', '2', '3', '4', '5', 'kestrel', '77', '4242'];

describe.each(['tokyo', 'hongkong'])('neon along the way in %s', style => {
  it('is plentiful three quarters of the time and never gone for 15 s', { timeout: 240000 }, () => {
    const drives = SEEDS.map(seed => ({ seed, ...neonOnDrive({ seed, style }) }));
    for (const { seed, share, longest } of drives) expect({ seed, enough: share >= 0.75, longest: longest <= 15 }, `${share.toFixed(2)}, ${longest} s`).toEqual({ seed, enough: true, longest: true });
    // Dark places are still there: some of the way has next to nothing.
    const counts = drives.flatMap(d => d.counts.map(c => c.count)), quiet = counts.filter(n => n <= PLENTY / 2).length / counts.length;
    expect(quiet).toBeGreaterThan(0.04);
  });

  it('comes in runs of its own length, with dark between them', () => {
    const plan = createCityPlan('4', style), look = lookOf(style), runs = [], gaps = [];
    let run = 0, gap = 0, last = null;
    for (let z = 0; z < 6000; z += 5) {
      const { i, j } = plan.blockAt(plan.streetX(0).c + 25, z), inside = inPocket(plan, i, j, look, '-x', [0, 0, z - plan.junction(i, j).z]);
      if (last !== null && inside !== last) { (last ? runs : gaps).push(last ? run : gap); run = gap = 0; }
      if (inside) run += 5; else gap += 5;
      last = inside;
    }
    const spread = list => { const mean = list.reduce((a, b) => a + b) / list.length; return Math.sqrt(list.reduce((s, v) => s + (v - mean) ** 2, 0) / list.length) / mean; };
    expect(runs.length).toBeGreaterThan(15);
    expect(spread(runs)).toBeGreaterThan(0.25);
    expect(spread(gaps)).toBeGreaterThan(0.4);
  });

  it('leaves the neon districts as they were', () => {
    const look = lookOf(style);
    expect(pocketMood(look.districts.neon)).toBe(look.districts.neon);
    for (const kind of ['lowrise', 'offices', 'elevated']) expect(pocketMood(look.districts[kind]).signs.strength ?? 1).toBeLessThanOrEqual(look.districts.neon.signs.strength ?? 1.2);
  });
});

it.each(['hongkong', 'tokyo'])('leaves the low streets and the offices of %s darker than the neon districts, pockets and all', name => {
  // Every other block both ways, as pockets come in runs. The elevated district is as bright as the neon one.
  const plan = createCityPlan(1, name), look = lookOf(name), light = { neon: [], lowrise: [], offices: [] };
  for (let i = -14; i < 14; i += 2) for (let j = -14; j < 14; j += 2) light[plan.block(i, j).district]?.push(wholePiece(plan, i, j, look).signs.reduce((s, x) => s + x.w * x.h * x.power, 0));
  const mean = list => list.reduce((a, b) => a + b, 0) / list.length;
  expect(mean(light.lowrise)).toBeLessThan(mean(light.neon) * 0.75);
  expect(mean(light.offices)).toBeLessThan(mean(light.neon) * 0.95);
}, 30000);
