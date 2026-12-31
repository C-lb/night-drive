import { describe, expect, it } from 'vitest';
import { createCityPlan } from '../src/drive/cityPlan.js';
import { wholePiece } from '../src/render/city/block.js';
import { lookOf } from '../src/render/city/looks/index.js';
import { hasRailway } from '../src/render/city/overhead.js';
import { createLampChoice } from '../src/render/lampChoice.js';

describe.each(['hongkong', 'tokyo'])('lamps at a junction under the railway of %s', name => {
  const look = lookOf(name), plan = createCityPlan(1, name);
  it('hang below the deck or clear of it', () => {
    const { deck, width } = look.overhead.railway, faults = [];
    let under = 0, other = 0;
    for (let i = -7; i <= 7; i++) for (let j = -7; j <= 6; j++) {
      const lamps = wholePiece(plan, i, j, look).lights.filter(l => l.lamp && Math.abs(l.z) < plan.streetZ(j).halfWidth + 4 && Math.abs(l.x) < plan.streetX(i).halfWidth + 4);
      if (!hasRailway(plan, i, j, look) && !hasRailway(plan, i, j - 1, look)) { other += lamps.length; continue; }
      under += lamps.length;
      for (const l of lamps) if (l.y > deck - 0.6 && Math.abs(l.x) < width / 2 + 4) faults.push([i, j, l.x, l.y]);
      for (const l of lamps) expect(l.y).toBeGreaterThan(4.5); // over the tallest bus
    }
    expect(under).toBeGreaterThan(20);
    expect(other).toBeGreaterThan(20);
    expect(faults).toEqual([]);
  });
});

describe('the lamp that casts the shadows', () => {
  const row = Array.from({ length: 8 }, (_, n) => ({ x: n % 2 ? 4 : -4, y: 8, z: n * 27, colour: 0xffffff, power: 46 }));
  const car = z => ({ x: 0, z, sin: 0, cos: 1 }), dt = 1 / 60;
  const drive = (choice, from, to, speed = 16) => {
    const seen = [];
    for (let z = from; z < to; z += speed * dt) { const { lamp, shadow, bright, last, lastBright } = choice.aim(row, car(z), dt); seen.push({ z, lamp, shadow, bright, last, lastBright }); }
    return seen;
  };
  it('has its shadow at once after a jump', () => {
    const choice = createLampChoice();
    expect(choice.aim(row, car(0), dt)).toMatchObject({ lamp: row[0], shadow: 1, bright: 1 });
    choice.cut();
    expect(choice.aim(row, car(108), dt)).toMatchObject({ lamp: row[4], shadow: 1, bright: 1 });
  });
  it('changes only while there is no shadow to see', () => {
    const seen = drive(createLampChoice(), 0, 180), changes = seen.filter((s, n) => n && s.lamp !== seen[n - 1].lamp);
    expect(changes.length).toBeGreaterThan(4);
    for (const s of changes) expect(s.shadow).toBeLessThan(0.05);
    seen.forEach((s, n) => { if (n) expect(Math.abs(s.shadow - seen[n - 1].shadow)).toBeLessThan(0.15); });
  });
  it('still does so if the same lamp was the nearest after a jump', () => {
    const choice = createLampChoice();
    choice.aim(row, car(0), dt);
    choice.cut();
    const seen = drive(choice, 1, 60);
    const changes = seen.filter((s, n) => n && s.lamp !== seen[n - 1].lamp);
    expect(changes.length).toBeGreaterThan(1);
    for (const s of changes) expect(s.shadow).toBeLessThan(0.05);
  });
  it('hands the light on without a dip', () => {
    for (const s of drive(createLampChoice(), 0, 180)) expect(s.bright + s.lastBright).toBeCloseTo(1, 5);
    const seen = drive(createLampChoice(), 0, 180);
    seen.forEach((s, n) => { if (n && s.lamp !== seen[n - 1].lamp) expect(s).toMatchObject({ last: seen[n - 1].lamp }); });
    seen.forEach((s, n) => { if (n && s.lamp === seen[n - 1].lamp) expect(Math.abs(s.bright - seen[n - 1].bright)).toBeLessThan(0.05); });
  });
  it('moves with the origin and copes with no lamps', () => {
    const choice = createLampChoice();
    choice.aim(row, car(0), dt);
    choice.shift({ x: 0, z: 27 });
    expect(choice.aim(row.map(l => ({ ...l, z: l.z - 27 })), car(-27), dt)).toMatchObject({ shadow: 1 });
    expect(choice.aim([], car(0), dt).shadow).toBe(0);
  });
});
