import { describe, expect, test } from 'vitest';
import { REACH, createTripPlan } from '../src/drive/tripPlan.js';
import { LANDSCAPES } from '../src/drive/tripStyles.js';

const ALL = LANDSCAPES.map(l => l.id), SEEDS = Array.from({ length: 20 }, (_, n) => n + 1);
const around = (i, j, span) => { // the ids of the roads of a block of cells
  const ids = [];
  for (let a = i; a < i + span; a++) for (let b = j; b < j + span; b++) for (const e of [0, 1, 2]) ids.push(`${a}/${b}/${e}`);
  return ids;
};
const sum = list => list.reduce((a, b) => a + b, 0), share = (list, p) => [...list].sort((a, b) => a - b)[Math.floor((list.length - 1) * p)];
const plain = road => JSON.stringify([road.x, road.y, road.z, road.heading].map(list => Array.from(list, v => +v.toFixed(6))).concat(road.stretches, road.passing, road.lakes, road.places));

// About a hundred kilometres of road from each of twenty seeds.
// Kept, as most of what follows looks at the same ones.
const made = new Map();
const block = (landscape, seeds = SEEDS) => seeds.slice(0, landscape === 'pass' ? 8 : 20).map(seed => {
  const key = `${landscape}/${seed}`;
  if (!made.has(key)) { const plan = createTripPlan(seed, landscape); made.set(key, { plan, roads: around(-1, -1, 3).map(plan.road) }); }
  return made.get(key);
});

describe('the rhythm of the roads', () => {
  test.each(ALL)('%s: straights of 0.6 to 2.5km, winding stretches of 1 to 3km, never the same twice', landscape => {
    const straights = [], winding = [], lengths = [];
    for (const { roads } of block(landscape)) {
      expect(sum(roads.map(r => r.length))).toBeGreaterThan(95e3);
      const own = [];
      for (const { stretches, length } of roads) {
        lengths.push(length);
        for (const { kind, from, to } of stretches) (kind === 'straight' ? straights : winding).push(to - from);
        own.push(...stretches.map(s => s.to - s.from));
      }
      expect(share(own, 0.9) / share(own, 0.1), 'variety within one seed').toBeGreaterThan(1.7);
    }
    expect(Math.min(...straights)).toBeGreaterThanOrEqual(599);
    expect(Math.max(...straights)).toBeLessThanOrEqual(2501);
    expect(Math.min(...winding)).toBeGreaterThanOrEqual(999);
    expect(Math.max(...winding)).toBeLessThanOrEqual(3001);
    // About half and half. Coast, pass and karst wind more on purpose.
    const straight = sum(straights) / sum(lengths);
    expect(straight).toBeGreaterThan({ rockies: 0.42, desert: 0.45 }[landscape] ?? 0.32);
    expect(straight).toBeLessThan(0.56);
  });

  test('no two of a road\'s neighbours sound alike: stretch lengths don\'t follow each other', () => {
    const pairs = [];
    for (const { roads } of block('rockies')) for (const { stretches } of roads) {
      const w = stretches.filter(s => s.kind === 'winding').map(s => s.to - s.from), t = stretches.filter(s => s.kind === 'straight').map(s => s.to - s.from);
      if (w.length && t.length) pairs.push([w[0], t[0]]);
    }
    const spread = n => { const v = pairs.map(p => p[n]), m = sum(v) / v.length; return Math.sqrt(sum(v.map(x => (x - m) ** 2)) / v.length) / m; };
    expect(spread(0)).toBeGreaterThan(0.2);
    expect(spread(1)).toBeGreaterThan(0.2);
  });
});

describe('the line of the roads', () => {
  test.each(ALL)('%s: no kinks: the bend changes smoothly, is never too tight for 85km/h, and the road is smooth over crests', landscape => {
    let sharpest = 0, change = 0, steepest = 0, crest = 0, kinds = new Set();
    for (const { roads } of block(landscape, SEEDS.slice(0, 8))) for (const road of roads) {
      const { curvature: k, y, step, last } = road;
      // The fastest a calm car can be anywhere: the limit, 2 m/s² sideways, braking at 1.2 and pulling away at 1.5.
      const v2 = Array.from(k, c => Math.min((road.style.limit.straight / 3.6) ** 2, 2 / Math.max(1e-9, Math.abs(c))));
      for (let n = 1; n <= last; n++) v2[n] = Math.min(v2[n], v2[n - 1] + 3 * step);
      for (let n = last - 1; n >= 0; n--) v2[n] = Math.min(v2[n], v2[n + 1] + 2.4 * step);
      for (let n = 1; n < last; n++) {
        sharpest = Math.max(sharpest, Math.abs(k[n]));
        change = Math.max(change, Math.abs(k[n + 1] - k[n]) / step * v2[n] ** 1.5); // m/s³ sideways
        steepest = Math.max(steepest, Math.abs(y[n + 1] - y[n]) / step);
        crest = Math.max(crest, Math.abs(y[n + 1] - 2 * y[n] + y[n - 1]) / step ** 2 * 27.8 ** 2);
      }
      for (const b of road.bends) kinds.add(b.radius > 450 ? 'sweeper' : b.radius < 330 ? 'tight' : 'middling');
      for (const n of road.bends.keys()) if (n && Math.sign(road.bends[n].angle) !== Math.sign(road.bends[n - 1].angle)) kinds.add('S-bend');
    }
    expect(1 / sharpest).toBeGreaterThan(264);
    expect(change).toBeLessThan(2.6);
    expect(steepest).toBeLessThan(0.07);
    expect(crest).toBeLessThan(0.6); // m/s² up or down at 100km/h
    expect(kinds.size).toBeGreaterThanOrEqual(3);
  });

  test('roads meet only at junctions: over 100km from each of 20 seeds', () => {
    for (const { roads } of block('rockies')) {
      const grid = new Map(), cell = 40, key = (x, z) => `${Math.floor(x / cell)}/${Math.floor(z / cell)}`;
      roads.forEach((road, r) => {
        for (let n = 0; n <= road.last; n += 4) {
          const s = n * road.step, k = key(road.x[n], road.z[n]);
          if (!grid.has(k)) grid.set(k, []);
          grid.get(k).push({ r, s, x: road.x[n], z: road.z[n] });
        }
      });
      for (const [k, here] of grid) {
        const [a, b] = k.split('/').map(Number);
        const near = [];
        for (const i of [0, 1]) for (const j of [-1, 0, 1]) if (i || j >= 0) near.push(...(grid.get(`${a + i}/${b + j}`) ?? []));
        for (const p of here) for (const q of near) {
          const d = Math.hypot(p.x - q.x, p.z - q.z);
          if (d > 30 || (p.r === q.r && Math.abs(p.s - q.s) < 60)) continue;
          const ends = [p, q].every(o => Math.min(o.s, roads[o.r].length - o.s) < 260);
          if (p.r === q.r || !ends) throw new Error(`${roads[p.r].id} at ${p.s} and ${roads[q.r].id} at ${q.s} are ${d}m apart`);
        }
      }
    }
  });
});

describe('any piece can be built by itself', () => {
  test('in another order, after forgetting everything, or first of all: always the same', () => {
    const ids = around(-2, 3, 2), a = createTripPlan(11, 'rockies'), first = ids.map(id => plain(a.road(id)));
    const b = createTripPlan(11, 'rockies');
    expect([...ids].reverse().map(id => plain(b.road(id))).reverse()).toEqual(first);
    for (const id of around(20, 20, 6)) a.road(id); // pushes the others out
    expect(ids.map(id => plain(a.road(id)))).toEqual(first);
    expect(plain(createTripPlan(12, 'rockies').road(ids[0]))).not.toBe(first[0]);
  });

  test('200km out it is as sound as at the start', () => {
    for (const landscape of ALL) {
      const plan = createTripPlan(3, landscape);
      for (const id of around(33, 33, 2)) {
        const road = plan.road(id);
        expect(Math.hypot(road.x[0], road.z[0])).toBeGreaterThan(150e3);
        expect(road.error).toBeLessThan(0.01);
        for (const end of [road.from, road.to]) expect(plan.junction(end).arms.some(arm => arm.road === id)).toBe(true);
      }
    }
  });
});

describe('landscapes', () => {
  test('a trip through all of them meets each, with the driving side changing only where a road ends', () => {
    const met = new Set();
    let changes = 0;
    for (const seed of [1, 2, 3]) {
      const plan = createTripPlan(seed, 'rockies', { travel: true });
      for (const id of around(-9, -9, 18).filter((_, n) => n % 7 === 0)) {
        const { from } = plan.road(id), junction = plan.junction(from);
        for (const { road } of junction.arms) met.add(plan.road(road).style.id);
        const through = junction.sides.filter((_, n) => n !== junction.stem);
        expect(through[0]).toBe(through[1]);
        if (junction.sides[junction.stem] !== through[0]) changes++;
      }
    }
    expect([...met].sort()).toEqual([...ALL].sort());
    expect(changes).toBeGreaterThan(0);
  });

  test('they blend over some hundreds of metres', () => {
    const plan = createTripPlan(1, 'rockies', { travel: true });
    let before = null, most = 0, mixed = 0;
    for (let x = -30000; x < 30000; x += 20) {
      const mix = Array.from(plan.mixAt(x, 500));
      expect(sum(mix)).toBeCloseTo(1, 9);
      if (before) most = Math.max(most, ...mix.map((v, n) => Math.abs(v - before[n])));
      if (Math.max(...mix) < 0.99) mixed++;
      before = mix;
    }
    expect(most).toBeLessThan(0.11); // in 20 metres
    expect(mixed).toBeGreaterThan(20);
  });

  test('the same seed lays out a different trip in each', () => {
    const turns = ALL.map(id => { const plan = createTripPlan(5, id); return around(0, 0, 3).map(r => plan.junction(plan.road(r).from).stem).join(''); });
    expect(new Set(turns).size).toBe(ALL.length);
  });
});

describe('water', () => {
  const metresTo = (p, q, x, z) => { // to the edge of a piece of river
    const dx = q.x - p.x, dz = q.z - p.z, t = Math.max(0, Math.min(1, ((x - p.x) * dx + (z - p.z) * dz) / (dx * dx + dz * dz)));
    return { out: Math.hypot(x - p.x - dx * t, z - p.z - dz * t) - p.half - (q.half - p.half) * t, level: p.level + (q.level - p.level) * t };
  };

  test('runs under roads only where there is a bridge, well below it', () => {
    let bridges = 0;
    for (const landscape of ['rockies', 'pass', 'karst']) for (const { roads } of block(landscape, SEEDS.slice(0, 3))) for (const road of roads) {
      for (const { points } of road.rivers) for (let m = 1; m < points.length; m++) for (let n = 0; n <= road.last; n += 3) {
        const p = points[m - 1], x = road.x[n], z = road.z[n], s = n * road.step;
        if (Math.abs(x - p.x) > 700 || Math.abs(z - p.z) > 700) continue;
        const { out, level } = metresTo(p, points[m], x, z);
        if (out > 4) continue;
        bridges++;
        expect(road.bridges.some(b => s > b.from - 3 && s < b.to + 3), `${landscape} ${road.id} at ${s}`).toBe(true);
        expect(road.y[n]).toBeGreaterThan(level + 1.5);
      }
    }
    expect(bridges).toBeGreaterThan(20);
  });

  test('rockies: rivers follow whole roads, 20 to 60m wide, never uphill, and lead on along the next or into a lake', () => {
    let rivers = 0, on = 0, ends = 0, along = 0, all = 0;
    const lakes = [], widths = [];
    for (const { plan, roads } of block('rockies', SEEDS.slice(0, 6))) {
      const every = roads.flatMap(r => r.rivers.map(v => ({ road: r, points: v.points })));
      for (const { road, points } of every) {
        rivers++;
        for (let n = 1; n < points.length; n++) expect(points[n].level).toBeLessThanOrEqual(points[n - 1].level + 1e-6);
        const wide = points.filter(p => { // where it isn't a lake
          let best = Infinity, s = 0;
          for (let n = 0; n <= road.last; n += 5) { const d = Math.hypot(road.x[n] - p.x, road.z[n] - p.z); if (d < best) { best = d; s = n * road.step; } }
          return !road.lakes.some(l => s > l.from - 250 && s < l.to + 250);
        }).map(p => 2 * p.half);
        widths.push(...wide);
        const last = points.at(-1), j = plan.junctionsOf(road).find(o => Math.hypot(o.x - last.x, o.z - last.z) < 400);
        if (!j || j.arms.some(arm => !roads.some(r => r.id === arm.road))) continue; // beyond the block
        ends++;
        if (every.some(o => o.points !== points && Math.hypot(o.points[0].x - last.x, o.points[0].z - last.z) < 1 && Math.abs(o.points[0].level - last.level) < 0.01)) on++;
      }
      for (const road of roads) {
        for (const lake of road.lakes) lakes.push(lake.to - lake.from);
        for (let n = 0; n <= road.last; n += 50) { all++; if (road.rivers.some(r => r.points.some(p => Math.hypot(p.x - road.x[n], p.z - road.z[n]) - p.half < 170))) along++; }
      }
    }
    expect(rivers).toBeGreaterThan(60);
    expect(share(widths, 0.25)).toBeGreaterThan(18); // but for brooks from the mountains
    expect(share(widths, 0.95)).toBeLessThan(65);
    expect(along / all).toBeGreaterThan(0.55);
    expect(on / ends).toBeGreaterThan(0.5);
    expect(share(lakes, 0.5)).toBeGreaterThan(1000);
    expect(Math.max(...lakes)).toBeLessThan(3200);
  });
});

describe('what each is for', () => {
  test('the pass climbs 145 to 400m on every road, and stays under 7% in either lane', () => {
    let most = 0;
    const climbs = [];
    for (const { roads } of block('pass')) for (const { y, last, step, curvature: k, style } of roads) {
      climbs.push(Math.abs(y[last] - y[0]));
      for (let n = 1; n < last; n++) most = Math.max(most, Math.abs(y[n + 1] - y[n - 1]) / (2 * step * (1 - style.road.lane / 2 * Math.abs(k[n]))));
    }
    expect(Math.min(...climbs)).toBeGreaterThan(145);
    expect(Math.max(...climbs)).toBeLessThan(400);
    expect(most).toBeLessThan(0.0705);
  });

  test('winding stretches build up to a tight part and let go again', () => {
    for (const landscape of ['rockies', 'desert', 'karst']) {
      let middle = 0, ends = 0, count = 0;
      for (const { roads } of block(landscape, SEEDS.slice(0, 8))) for (const { bends, stretches } of roads) for (const { kind, from, to } of stretches) {
        const inside = kind === 'winding' ? bends.filter(b => b.from >= from && b.from < to) : [];
        if (inside.length < 4) continue;
        const tightest = Math.min(...inside.map(b => b.radius));
        middle += tightest; ends += (inside[0].radius + inside.at(-1).radius) / 2; count++;
      }
      expect(count).toBeGreaterThan(20);
      expect(ends / middle, landscape).toBeGreaterThan(1.5);
    }
  });

  test('junctions: three wide bends between the ends of the roads, joined on without a kink, level and clear of water', () => {
    for (const landscape of ALL) for (const { plan, roads } of block(landscape, SEEDS.slice(0, 4))) for (const road of roads) {
      const junction = plan.junction(road.from), { arms, links } = junction;
      links.forEach((link, e) => {
        const { x, z, heading, curvature, last } = link;
        expect(Math.max(...curvature.map(Math.abs))).toBeLessThan(1 / 264);
        for (const [n, arm, back] of [[0, arms[link.from], Math.PI], [last, arms[link.to], 0]]) {
          expect(e).not.toBe(n ? link.to : link.from);
          expect(Math.hypot(x[n] - junction.x - REACH * Math.sin(arm.heading), z[n] - junction.z - REACH * Math.cos(arm.heading))).toBeLessThan(0.01);
          expect(Math.cos(heading[n] - arm.heading - back)).toBeGreaterThan(0.99999);
        }
        for (const { points } of road.rivers) for (const p of points) if (Math.hypot(p.x - junction.x, p.z - junction.z) < 500) {
          for (let n = 0; n <= last; n += 8) expect(Math.hypot(x[n] - p.x, z[n] - p.z) - p.half).toBeGreaterThan(12);
        }
      });
    }
  });

  test('junctions differ: the main road bends more or less, and nowhere are they evenly spaced', () => {
    const sweeps = [], times = [];
    for (const { plan, roads } of block('rockies')) for (const road of roads) {
      const { arms, stem } = plan.junction(road.from), off = n => arms[(stem + n) % 3].heading - arms[stem].heading, wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
      sweeps.push(Math.PI - Math.abs(wrap(off(1) - off(2))));
      times.push(road.time);
    }
    expect(share(sweeps, 0.95) - share(sweeps, 0.05)).toBeGreaterThan(0.35); // radians
    expect(Math.min(...sweeps)).toBeGreaterThan(0.5); // no main road runs straight over
    expect(share(times, 0.9) - share(times, 0.1)).toBeGreaterThan(45);
    expect(Math.max(...times)).toBeLessThan(271);
  });

  test('the desert has canyons, the coast the sea on one side only', () => {
    const desert = block('desert', SEEDS.slice(0, 6)).flatMap(b => b.roads);
    expect(desert.filter(r => r.canyon).length / desert.length).toBeGreaterThan(0.25);
    let by = 0, all = 0;
    for (const { plan, roads } of block('coast', SEEDS.slice(0, 6))) for (const road of roads) {
      const seas = road.spaces.filter(id => plan.space(id).sea).length;
      expect(seas).toBeLessThan(2);
      by += seas; all++;
    }
    expect(by / all).toBeGreaterThan(0.6);
  });
});
