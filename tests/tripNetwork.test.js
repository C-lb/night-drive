import { describe, expect, test } from 'vitest';
import { curvaturesOf } from '../src/drive/path.js';
import { makeRng } from '../src/drive/rng.js';
import { createTripNetwork } from '../src/drive/tripNetwork.js';
import { createTripPlan } from '../src/drive/tripPlan.js';
import { LANDSCAPES } from '../src/drive/tripStyles.js';

const ALL = LANDSCAPES.map(l => l.id), TRIPS = [...ALL.map(id => [id, false]), ['rockies', true]];
const make = (seed, landscape = 'rockies', travel = false) => { const plan = createTripPlan(seed, landscape, { travel }); return { plan, network: createTripNetwork(plan) }; };
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const plain = seg => JSON.stringify({ ...seg, points: seg.points });

// Every segment that can be reached from a place, up to so many.
function reachable(network, from, count) {
  const seen = new Set([from]);
  for (const id of seen) {
    if (seen.size >= count) break;
    const { next, beside } = network.segment(id);
    for (const other of [...next, beside.left, beside.right]) if (other) seen.add(other);
  }
  return [...seen];
}

describe('the roadtrip as a network', () => {
  test('the same seed makes the same roads, in any order and after being forgotten; another seed does not', () => {
    const a = make(5).network, b = make(5).network, ids = reachable(a, a.start().id, 300), first = ids.map(id => plain(a.segment(id)));
    expect(b.start()).toEqual(a.start());
    expect([...ids].reverse().map(id => plain(b.segment(id))).reverse()).toEqual(first);
    reachable(a, 'road/40/40/0/+/0/0', 900);
    expect(ids.map(id => plain(a.segment(id)))).toEqual(first);
    expect(plain(make(6).network.segment(ids[0]))).not.toBe(first[0]);
    for (const id of ['road/0/0/3/+/0/0', 'road/0/0/0/+/99/0', 'road/0/0/0/+/0/1', 'turn/0/0/0/1/1', 'road/-0/0/0/+/0/0', 'x']) expect(() => a.segment(id)).toThrow();
  });

  test.each(TRIPS)('%s (through all: %s): every next begins where it ends, within 1cm and 1 degree, and points are close', (landscape, travel) => {
    const { network } = make(3, landscape, travel);
    for (const id of reachable(network, network.start().id, 1200)) {
      const seg = network.segment(id), { points } = seg, end = points.at(-1);
      expect(seg.next.length).toBeGreaterThan(0);
      expect(Object.isFrozen(seg) && Object.isFrozen(points) && Object.isFrozen(points[0])).toBe(true);
      expect(Math.abs(end.s - seg.length)).toBeLessThan(1e-6);
      for (const next of seg.next) {
        const [p] = network.segment(next).points;
        expect(Math.hypot(p.x - end.x, p.y - end.y, p.z - end.z), `${id} to ${next}`).toBeLessThan(0.01);
        expect(Math.abs(wrap(p.heading - end.heading)), `${id} to ${next}`).toBeLessThan(Math.PI / 180);
      }
      for (let n = 1; n < points.length; n++) {
        const a = points[n - 1], b = points[n], d = Math.hypot(b.x - a.x, b.z - a.z);
        expect(d).toBeLessThanOrEqual(2);
        expect(Math.abs(b.s - a.s - d)).toBeLessThan(0.005);
      }
    }
  });

  test('200km out it is just as exact', () => {
    const { network } = make(7), from = network.nearest(200e3, 200e3).id;
    for (const id of reachable(network, from, 200)) {
      const seg = network.segment(id), end = seg.points.at(-1);
      expect(Math.hypot(end.x, end.z)).toBeGreaterThan(200e3);
      for (const next of seg.next) { const [p] = network.segment(next).points; expect(Math.hypot(p.x - end.x, p.z - end.z)).toBeLessThan(0.01); }
    }
  });

  test('cars keep to the right side, lanes beside each other run beside each other, and an overtaking lane is the inner one', () => {
    for (const landscape of ALL) {
      const { plan, network } = make(2, landscape), side = plan.road('0/0/0').side;
      let pairs = 0;
      for (const id of reachable(network, network.start().id, 700)) {
        const seg = network.segment(id);
        if (seg.kind !== 'lane') continue;
        const p = seg.points[seg.points.length >> 1], near = plan.closest(p.x, p.z), along = Math.cos(p.heading - near.road.heading[Math.round(near.u)]) > 0;
        expect((near.left > 0) === along).toBe(side === 'left'); // on its own side of the middle
        for (const [way, sign] of [['left', 1], ['right', -1]]) {
          const other = seg.beside[way] && network.segment(seg.beside[way]);
          if (!other) continue;
          pairs++;
          expect(other.beside[way === 'left' ? 'right' : 'left']).toBe(id);
          expect(other.length).toBeCloseTo(seg.length, 6);
          expect((way === 'left') === (side === 'right')).toBe(other.passing);
          const q = other.points[seg.points.length >> 1], left = (q.x - p.x) * Math.cos(p.heading) - (q.z - p.z) * Math.sin(p.heading);
          expect(left * sign).toBeGreaterThan(3);
          expect(left * sign).toBeLessThan(4);
        }
      }
      expect(pairs, landscape).toBeGreaterThan(0);
    }
  });

  test('limits are comfortable: 80km/h and more on every way over a junction, at under 2.5 m/s² sideways', () => {
    for (const [landscape, travel] of TRIPS) {
      const { network } = make(4, landscape, travel), turns = new Set();
      for (const id of reachable(network, network.start().id, 900)) {
        const seg = network.segment(id);
        if (seg.kind !== 'junction') continue;
        turns.add(seg.turn);
        const sharpest = Math.max(...curvaturesOf(seg).map(Math.abs));
        expect(seg.limit ** 2 * sharpest, id).toBeLessThan(2.5);
        expect(seg.limit * 3.6, id).toBeGreaterThan(82);
      }
      expect(turns.size).toBe(3);
    }
  });

  test('no dead ends: 300km of turning at random, with a junction every 3 to 6km', () => {
    for (const [landscape, travel] of TRIPS) {
      const { network } = make(9, landscape, travel), rng = makeRng('walk');
      let { id } = network.start(), metres = 0, since = 0;
      while (metres < 300e3) {
        const seg = network.segment(id);
        metres += seg.length; since += seg.length;
        if (seg.kind === 'junction') { if (metres > 8000) { expect(since).toBeGreaterThan(2900); expect(since).toBeLessThan(6300); } since = 0; }
        id = seg.next[Math.floor(rng() * seg.next.length)];
      }
    }
  });

  test('the last part of a road leaves room to signal and slow down, and only it ends at a line', () => {
    const { network } = make(1);
    for (const id of reachable(network, network.start().id, 700)) {
      const seg = network.segment(id), ends = seg.kind === 'lane' && network.segment(seg.next[0]).kind === 'junction';
      expect(seg.light).toBe(null);
      expect(seg.approach !== null).toBe(ends);
      if (ends) expect(seg.length).toBeGreaterThan(360);
      if (seg.sign) expect(seg.next.every(next => network.segment(next).turn !== 'straight')).toBe(true);
    }
  });

  test('of two ways that meet on a junction one always gives way, and never both', () => {
    for (const [landscape, travel] of TRIPS) {
      const { plan, network } = make(8, landscape, travel);
      for (const id of ['0/0/0', '0/0/1', '3/-2/0', '-4/1/1', '5/5/0']) {
        const ways = [0, 1, 2].flatMap(a => [0, 1, 2].filter(b => b !== a).map(b => ({ a, seg: network.segment(`turn/${id}/${a}/${b}`) })));
        const lane = a => { const { road, start } = plan.junction(id).arms[a]; return `road/${road}/${start ? '-' : '+'}/`; };
        const gives = (p, q) => p.seg.yields.some(y => y.startsWith(lane(q.a)));
        for (const p of ways) for (const q of ways) {
          if (p.a >= q.a) continue;
          const apart = Math.min(...p.seg.points.map(m => Math.min(...q.seg.points.map(n => Math.hypot(m.x - n.x, m.z - n.z)))));
          if (apart < 2.2) expect(gives(p, q) || gives(q, p), `${p.seg.id} and ${q.seg.id}`).toBe(true);
        }
        for (const p of ways) if (p.seg.turn === 'straight') expect(p.seg.yields).toEqual([]);
      }
    }
  });
});

describe('nearest', () => {
  // The slow way: every point of every segment around.
  function slowly(network, ids, x, z, heading) {
    let best = Infinity;
    for (const id of ids) {
      const { points } = network.segment(id);
      for (let n = 1; n < points.length; n++) {
        const a = points[n - 1], b = points[n], dx = b.x - a.x, dz = b.z - a.z, t = Math.min(1, Math.max(0, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz)));
        const cost = Math.hypot(x - a.x - dx * t, z - a.z - dz * t) + (heading === undefined ? 0 : 8 * (1 - Math.cos(a.heading - heading)));
        if (cost < best) best = cost;
      }
    }
    return best;
  }
  test('is right on 1000 places on and beside the road, with and without a heading', () => {
    const { plan, network } = make(3), rng = makeRng('places'), ids = [];
    for (const { id } of plan.plotsNear(0, 0, 3000)) for (const way of ['+', '-']) {
      for (let n = 0; ; n++) { try { network.segment(`road/${id}/${way}/${n}/0`); } catch { break; } ids.push(`road/${id}/${way}/${n}/0`); try { network.segment(`road/${id}/${way}/${n}/1`); ids.push(`road/${id}/${way}/${n}/1`); } catch { /* one lane */ } }
    }
    for (const { id } of plan.plotsNear(0, 0, 3000)) for (const j of plan.junctionsOf(plan.road(id))) for (const a of [0, 1, 2]) for (const b of [0, 1, 2]) if (a !== b) ids.push(`turn/${j.id}/${a}/${b}`);
    const all = [...new Set(ids)].map(id => { const { points } = network.segment(id), m = points[points.length >> 1]; return { id, x: m.x, z: m.z, r: network.segment(id).length / 2 + 40 }; });
    const inner = all.filter(o => Math.hypot(o.x, o.z) < 2600);
    for (let n = 0; n < 1000; n++) {
      const { points } = network.segment(inner[Math.floor(rng() * inner.length)].id), p = points[Math.floor(rng() * points.length)];
      const x = p.x + (rng() - 0.5) * 16, z = p.z + (rng() - 0.5) * 16, heading = n % 2 ? p.heading + (rng() - 0.5) * 3 : undefined;
      const found = network.nearest(x, z, heading), near = all.filter(o => Math.hypot(o.x - x, o.z - z) < o.r).map(o => o.id);
      const seg = network.segment(found.id), cost = slowly(network, [found.id], x, z, heading);
      expect(cost, `${found.id} at ${x} ${z}`).toBeLessThan(slowly(network, near, x, z, heading) + 0.12);
      expect(found.s).toBeGreaterThanOrEqual(-1e-6);
      expect(found.s).toBeLessThanOrEqual(seg.length + 1e-6);
    }
  }, 60e3);

  test('gives back the place itself: where along it, and how far to the right', () => {
    const { network } = make(5);
    for (const id of reachable(network, network.start().id, 300)) {
      const seg = network.segment(id);
      if (seg.kind !== 'lane' || seg.merges) continue;
      const p = seg.points[Math.floor(seg.points.length / 3)], x = p.x - 0.8 * Math.cos(p.heading), z = p.z + 0.8 * Math.sin(p.heading), spot = network.nearest(x, z, p.heading);
      expect(spot.id).toBe(id);
      expect(spot.s).toBeCloseTo(p.s, 1);
      expect(spot.offset).toBeCloseTo(0.8, 1);
    }
  });

  test('takes under 0.1ms, and memory stays flat over 500km', () => {
    const { plan, network } = make(4), rng = makeRng('fast'), places = Array.from({ length: 5000 }, () => [(rng() - 0.5) * 3000, (rng() - 0.5) * 3000, rng() * 6]);
    for (const p of places) network.nearest(...p);
    const before = performance.now();
    for (const p of places) network.nearest(...p);
    expect((performance.now() - before) / places.length).toBeLessThan(0.1);

    let { id } = network.start(), metres = 0;
    const sizes = [];
    const walk = makeRng('far');
    while (metres < 500e3) {
      const seg = network.segment(id), p = seg.points[0];
      network.nearest(p.x + 3, p.z, p.heading);
      metres += seg.length;
      if (metres > (sizes.length + 1) * 100e3) sizes.push(network.cached() + Object.values(plan.kept()).reduce((a, b) => a + b, 0));
      id = seg.next[Math.floor(walk() * seg.next.length)];
    }
    expect(network.cached()).toBeLessThanOrEqual(512);
    expect(Object.values(plan.kept()).every(n => n <= 2048)).toBe(true);
    expect(plan.kept().roads).toBeLessThanOrEqual(420);
  });
});
