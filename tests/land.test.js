import { describe, expect, test } from 'vitest';
import { createLand } from '../src/drive/land.js';
import { makeRng } from '../src/drive/rng.js';
import { REACH, createTripPlan } from '../src/drive/tripPlan.js';
import { LANDSCAPES } from '../src/drive/tripStyles.js';
import { at, beside, halfWidth } from '../src/drive/tripPlaces.js';

const ALL = LANDSCAPES.map(l => l.id);
const make = (seed, landscape, options) => { const plan = createTripPlan(seed, landscape, options); return { plan, land: createLand(plan) }; };
const roadsNear = (plan, x, z, reach) => plan.plotsNear(x, z, reach).map(({ id }) => plan.road(id));

describe('the land', () => {
  test.each(ALL)('%s: no steps anywhere, also not between tiles, and the same however it is asked', landscape => {
    const { plan, land } = make(4, landscape), rng = makeRng('land'), places = [];
    let most = 0;
    for (let n = 0; n < 12000; n++) {
      let x = (rng() - 0.5) * 9000, z = (rng() - 0.5) * 9000;
      if (n % 3 === 0) x = Math.round(x / 256) * 256; else if (n % 3 === 1) z = Math.round(z / 256) * 256; // on the edges of tiles
      if (n % 4 === 0) { const c = plan.closest(x, z), p = at(c.road, c.s); x = p.x; z = p.z; } // in the middle of a road, over tunnels too
      for (const f of [land.heightAt, land.groundAt]) most = Math.max(most, Math.abs(f(x + 5e-4, z + 5e-4) - f(x - 5e-4, z - 5e-4)));
      if (n % 60 === 0) places.push([x, z, land.heightAt(x, z), land.treesAt(x, z)]);
    }
    expect(most).toBeLessThan(0.03); // over a millimetre and a half
    const { land: again } = make(4, landscape);
    for (const [x, z, y, trees] of places.reverse()) { expect(again.heightAt(x, z)).toBe(y); expect(again.treesAt(x, z)).toBe(trees); }
  });

  test('a height takes less than 0.02ms', () => {
    for (const landscape of ALL) {
      const { land } = make(2, landscape), places = Array.from({ length: 8000 }, (_, n) => [(n * 7919) % 2500, (n * 104729) % 2500]);
      for (const [x, z] of places) land.heightAt(x, z);
      const before = performance.now();
      for (const [x, z] of places) land.heightAt(x, z);
      expect((performance.now() - before) / places.length).toBeLessThan(0.02);
    }
  });

  test.each(ALL)('%s: meets the road from edge to edge, bridges and tunnels too', landscape => {
    for (const seed of [1, 2]) {
      const { plan, land } = make(seed, landscape);
      let under = 0, over = 0;
      for (const road of roadsNear(plan, 0, 0, 3000)) {
        for (let s = REACH; s <= road.length - REACH; s += 11) {
          const p = at(road, s);
          for (const side of [1, 0, -1]) {
            const left = side * (halfWidth(road, s, side || 1) - 0.1), y = land.heightAt(p.x + left * Math.cos(p.heading), p.z - left * Math.sin(p.heading));
            expect(Math.abs(y - p.y)).toBeLessThan(0.06);
          }
          const ground = land.groundAt(p.x, p.z), inside = ({ from, to }) => s > from + 12 && s < to - 12;
          if (road.bridges.some(inside)) under = Math.max(under, p.y - ground);
          else if (road.tunnels.some(inside)) { over = Math.max(over, ground - p.y); expect(ground - p.y).toBeGreaterThan(6); }
          else if (![...road.bridges, ...road.tunnels].some(b => s > b.from - 1 && s < b.to + 1)) expect(Math.abs(ground - p.y)).toBeLessThan(0.06);
        }
      }
      if (landscape === 'pass') expect(over).toBeGreaterThan(8);
      if (landscape === 'rockies') expect(under).toBeGreaterThan(2);
    }
  });

  test('water lies below every road, with the land coming down to it', () => {
    for (const landscape of ALL) {
      const { plan, land } = make(9, landscape), roads = roadsNear(plan, 0, 0, 3500);
      let wet = 0, middles = 0;
      for (const road of roads) for (const { points } of road.rivers) for (let n = 1; n < points.length - 1; n += 2) {
        const p = points[n], q = points[n + 1], d = Math.hypot(q.x - p.x, q.z - p.z), level = land.waterAt(p.x, p.z);
        if (level !== null) { middles++; expect(Math.abs(level - p.level)).toBeLessThan(1.5); expect(land.groundAt(p.x, p.z)).toBeLessThan(level); }
        for (const side of [1, -1]) { // beyond the bank nothing lies lower than the water
          const out = side * (p.half + 9), x = p.x + out * (q.z - p.z) / d, z = p.z - out * (q.x - p.x) / d;
          if (land.waterAt(x, z) === null) expect(land.groundAt(x, z), `${landscape} ${road.id}`).toBeGreaterThan(p.level - 0.6);
        }
      }
      for (const road of roads) for (let s = 0; s < road.length; s += 9) {
        const p = at(road, s), level = land.waterAt(p.x, p.z);
        if (level === null) continue;
        wet++;
        expect(p.y - level).toBeGreaterThan(1);
        expect(road.bridges.some(b => s > b.from && s < b.to)).toBe(true);
      }
      if (landscape === 'rockies') { expect(wet).toBeGreaterThan(0); expect(middles).toBeGreaterThan(30); }
    }
  });

  // From a driver's eye, left and right of dead ahead: whether water can be seen, over whatever stands before it.
  function seesWater(plan, land, road, s) {
    const p = at(road, s);
    for (const way of [0, Math.PI]) for (const a of [-0.45, -0.25, -0.1, 0.1, 0.25, 0.45]) {
      let top = -9;
      for (let d = 10; d < 5000; d *= 1.05) {
        const x = p.x + Math.sin(p.heading + way + a) * d, z = p.z + Math.cos(p.heading + way + a) * d, level = land.waterAt(x, z), up = ((level ?? land.heightAt(x, z)) - p.y - 1.4) / d;
        if (up <= top) continue;
        if (level !== null) return true;
        top = up;
      }
    }
    return false;
  }
  test('rockies and coast: water is in view from much of the road, and the coast\'s lies 30m and more below it', () => {
    for (const [landscape, least] of [['rockies', 0.4], ['coast', 0.4]]) {
      let seen = 0, all = 0;
      const drops = [];
      for (const seed of [21, 22]) {
        const { plan, land } = make(seed, landscape);
        for (const road of roadsNear(plan, 0, 0, 3000)) for (let s = 100; s < road.length; s += 250) {
          all++;
          if (seesWater(plan, land, road, s)) seen++;
          const side = [1, -1].find(k => plan.space(road.spaces[k > 0 ? 0 : 1]).sea);
          if (landscape === 'coast' && side && s > 400 && s < road.length - 400) { const b = beside(road, s, side * 60); drops.push(at(road, s).y - land.groundAt(b.x, b.z)); }
        }
      }
      expect(seen / all, landscape).toBeGreaterThan(least);
      if (landscape === 'coast') expect(drops.sort((a, b) => a - b)[drops.length >> 1]).toBeGreaterThan(30);
    }
  });

  test('rockies: massifs of 1500 to 2500m, broad and not needles, and most straights look at one', () => {
    let straights = 0, looking = 0;
    const tops = [], slopes = [], rng = makeRng('slopes');
    for (const seed of [1, 2, 3, 4]) {
      const { plan, land } = make(seed, 'rockies');
      for (const id of plan.spacesNear(0, 0, 2500)) {
        const [top] = plan.space(id).peaks.map(p => [land.groundAt(p.x, p.z) - land.valleyAt(p.x, p.z), plan.closest(p.x, p.z).distance]).sort((a, b) => b[0] - a[0]);
        tops.push(top[0]);
        expect(top[1]).toBeGreaterThan(900);
      }
      for (const { id } of plan.plotsNear(0, 0, 2500)) for (const view of land.viewsAlong(id)) {
        straights++;
        if (view.peak && view.up > 0.07) looking++;
      }
      for (let n = 0; n < 1200; n++) {
        const x = (rng() - 0.5) * 6000, z = (rng() - 0.5) * 6000;
        if (plan.closest(x, z).distance < 500) continue;
        slopes.push(Math.atan(Math.hypot(land.groundAt(x + 5, z) - land.groundAt(x - 5, z), land.groundAt(x, z + 5) - land.groundAt(x, z - 5)) / 10) * 180 / Math.PI);
      }
    }
    expect(Math.min(...tops)).toBeGreaterThan(1500);
    expect(Math.max(...tops)).toBeLessThan(2500);
    expect(looking / straights).toBeGreaterThan(0.7);
    slopes.sort((a, b) => a - b);
    expect(slopes[slopes.length >> 1]).toBeGreaterThan(33);
    expect(slopes[slopes.length >> 1]).toBeLessThan(46);
    const cliffs = slopes.filter(s => s > 60).length / slopes.length;
    expect(cliffs).toBeGreaterThan(0.005);
    expect(cliffs).toBeLessThan(0.12);
  });

  test('from far off it is the same land, more or less, and quick to ask for', () => {
    const { plan, land } = make(5, 'rockies'), rng = makeRng('far'), off = [];
    const places = Array.from({ length: 3000 }, () => [(rng() - 0.5) * 9000, (rng() - 0.5) * 9000]);
    for (const [x, z] of places) off.push(Math.abs(land.farHeightAt(x, z) - land.groundAt(x, z)));
    off.sort((a, b) => a - b);
    expect(off[off.length >> 1]).toBeLessThan(16);
    expect(off[Math.floor(off.length * 0.95)]).toBeLessThan(70); // 2 degrees, 2km away
    const before = performance.now();
    for (let row = 0; row < 100; row++) for (let n = 0; n < 300; n++) land.farHeightAt(-4500 + n * 30, -4500 + row * 90);
    expect((performance.now() - before) / 30000).toBeLessThan(0.004);
    expect(plan.kept().spaces).toBeLessThanOrEqual(110);
  });

  test('prepared ahead in small pieces it is the same, and nothing is left to make on the spot', () => {
    // The coast and a trip through all have spaces without a massif: their coarse grids need the spaces next door.
    for (const [landscape, travel] of [['rockies', false], ['pass', false], ['coast', false], ['rockies', true]]) {
      const { land } = make(12, landscape, { travel }), { land: other } = make(12, landscape, { travel }), times = [];
      for (let frames = 0; ; frames++) {
        const t = performance.now(), done = land.prepare(0, 0, { reach: 6000, close: 700 });
        times.push(performance.now() - t);
        if (done) break;
        expect(frames).toBeLessThan(2000000);
      }
      expect(land.rushed(), `${landscape} made in one go`).toBe(0);
      times.sort((a, b) => a - b);
      expect(times[Math.floor(times.length * 0.99)]).toBeLessThan(2);
      expect(times.at(-1), `${landscape} longest piece`).toBeLessThan(15); // a few ms, and room for a busy machine
      let slowest = 0;
      for (let n = 0; n < 400; n++) {
        const a = n * 2.4, r = 690 * Math.sqrt(n / 400), x = r * Math.sin(a), z = r * Math.cos(a), t = performance.now(), y = land.heightAt(x, z);
        land.farHeightAt(x * 8, z * 8);
        slowest = Math.max(slowest, performance.now() - t);
        expect(y).toBe(other.heightAt(x, z));
      }
      expect(land.rushed(), `${landscape} left to make`).toBe(0);
      expect(slowest).toBeLessThan(5);
    }
  });

  test.each(ALL)('%s: the bends of a junction lie on level ground without trees', landscape => {
    const { plan, land } = make(6, landscape);
    for (const { id } of plan.plotsNear(0, 0, 2500)) for (const junction of plan.junctionsOf(plan.road(id))) for (const link of junction.links) for (let n = 0; n <= link.last; n += 9) {
      for (const left of [-5, 0, 5]) {
        const x = link.x[n] + left * Math.cos(link.heading[n]), z = link.z[n] - left * Math.sin(link.heading[n]);
        expect(Math.abs(land.heightAt(x, z) - junction.y)).toBeLessThan(0.06);
        expect(land.treesAt(x, z)).toBe(0);
      }
    }
  });

  test('where landscapes meet it is as smooth as anywhere, and memory stays flat over 1000km', () => {
    const { plan, land } = make(2, 'rockies', { travel: true });
    let most = 0;
    for (let n = 0; n < 50000; n++) {
      const x = n * 20, z = 300 * Math.sin(n / 90);
      most = Math.max(most, Math.abs(land.heightAt(x + 5e-4, z) - land.heightAt(x - 5e-4, z)));
    }
    expect(most).toBeLessThan(0.03);
    for (const kept of Object.values(land.kept())) expect(kept).toBeLessThanOrEqual(2048);
    expect(plan.kept().roads).toBeLessThanOrEqual(420);
  });
});
