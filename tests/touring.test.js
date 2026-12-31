import { describe, expect, test } from 'vitest';
import { createCar } from '../src/drive/car.js';
import { createGiveWay } from '../src/drive/giveWay.js';
import { createPlanner } from '../src/drive/planner.js';
import { createTraffic } from '../src/drive/traffic.js';
import { createTripNetwork } from '../src/drive/tripNetwork.js';
import { createTripPlan } from '../src/drive/tripPlan.js';
import { LANDSCAPES } from '../src/drive/tripStyles.js';
import { expectGoodTour } from './goodDrive.js';
import { tour } from './touring.js';

const ALL = LANDSCAPES.map(l => l.id), DT = 1 / 60;

describe('half an hour through the country', () => {
  test.each([...ALL.flatMap(id => [[id, 1, false], [id, 2, false]]), ['rockies', 3, true]])('%s %i (through all: %s), empty roads', (style, seed, travel) => {
    const seen = tour({ style, seed, minutes: 30, travel });
    expectGoodTour(seen);
    // Straight and winding, about as much of each.
    expect(seen.winding / seen.distance).toBeGreaterThan(0.35);
    expect(seen.winding / seen.distance).toBeLessThan(0.75);
    expect(seen.plannerMs).toBeLessThan(0.1);
  }, 60e3);

  // As many cars as the network suggests, and in the last two as many as a session brings. All of it was
  // driven for 24 hours with each while this was made.
  test.each([['rockies', 4, 12, 30], ['coast', 1, 12, 10], ['desert', 2, 12, 10], ['pass', 4, 12, 10], ['karst', 4, 12, 10], ['rockies', 13, 24, 10], ['coast', 413, 24, 10]])('%s %i among %i other cars, %i minutes', (style, seed, cars, minutes) => {
    const seen = tour({ style, seed, minutes, cars });
    expectGoodTour(seen);
    if (minutes < 30) return;
    expect(seen.overtaken).toBeGreaterThan(0);
    expect(seen.following / (minutes * 60)).toBeLessThan(0.3);
  }, 90e3);

  test('the same seed drives the same way', () => {
    const run = () => { const { distance, turns } = tour({ style: 'rockies', seed: 6, minutes: 5, cars: 4 }); return [distance, turns.map(t => t.turn)]; };
    expect(run()).toEqual(run());
  });
});

// A straight road over hills as steep as they come, and a car that drives itself along it.
test('holds its speed up and down a slope of 7%', () => {
  const plan = createTripPlan(1, 'rockies'), network = createTripNetwork(plan), from = network.start();
  const p0 = network.segment(from.id).points[20], along = (x, z) => (x - p0.x) * Math.sin(p0.heading) + (z - p0.z) * Math.cos(p0.heading);
  const planner = createPlanner(network, { seed: 1 }), car = createCar((x, z) => 0.07 * 200 * Math.sin(along(x, z) / 200));
  car.reset(p0);
  let steepest = 0, lowest = Infinity, highest = 0;
  for (let n = 0; n < 40 / DT; n++) {
    car.step(planner.update(DT, n * DT, car.state), DT);
    if (n < 22 / DT || network.segment(network.nearest(car.state.x, car.state.z, car.state.heading).id).limit < 27) continue;
    steepest = Math.max(steepest, Math.abs(car.state.pitch));
    lowest = Math.min(lowest, car.state.speed); highest = Math.max(highest, car.state.speed);
  }
  expect(steepest).toBeGreaterThan(0.065);
  expect(highest - lowest).toBeLessThan(1);
  expect(lowest).toBeGreaterThan(26);
});

describe('giving way', () => {
  const plan = createTripPlan(2, 'rockies'), network = createTripNetwork(plan), id = '0/0/0', { isTaken } = createGiveWay(network), V = 24;
  const way = (a, b) => network.segment(`turn/${id}/${a}/${b}`), pairs = [0, 1, 2].flatMap(a => [1, 2].map(n => way(a, (a + n) % 3)));
  const lane = seg => { const { road, start } = plan.junction(id).arms[seg.id.split('/')[4]]; let last; for (let n = 0; ; n++) try { last = network.segment(`road/${road}/${start ? '-' : '+'}/${n}/0`); } catch { return last; } };
  const before = (seg, metres, speed = V) => { const { points, length } = lane(seg), p = points.findLast(q => q.s <= length - metres); return { x: p.x, z: p.z, heading: p.heading, speed, indicator: seg.turn === 'straight' ? null : seg.turn }; };
  const on = (seg, s, speed = V) => { const p = seg.points.findLast(q => q.s <= s); return { x: p.x, z: p.z, heading: p.heading, speed, indicator: seg.turn === 'straight' ? null : seg.turn }; };
  const apart = (p, q) => Math.min(...p.points.map(a => Math.min(...q.points.map(b => Math.hypot(a.x - b.x, a.z - b.z)))));
  const all = () => true, others = pairs.flatMap(p => pairs.filter(q => q.id[q.id.length - 3] !== p.id[p.id.length - 3]).map(q => [p, q]));

  const crossing = others.filter(o => apart(...o) < 1);
  const AWAY = [10, 50, 90, 130, 170, 210, 250, 290, 330, 370];

  test('lets someone go first who would be there at the same time, but nobody who stays clear of it', () => {
    expect(crossing.length).toBeGreaterThan(4);
    for (const [mine, theirs] of others) {
      expect(isTaken(mine, 60, V, V, {}, [], all)).toBe(false);
      const taken = AWAY.map(d => isTaken(mine, 60, V, V, {}, [before(theirs, d)], all));
      if (apart(mine, theirs) < 1) { expect([60, 200, 340].some(room => isTaken(mine, room, V, V, {}, [before(theirs, 10)], all)) || taken.some(Boolean), `${mine.id} and ${theirs.id}`).toBe(true); expect(isTaken(mine, 900, V, V, {}, [before(theirs, 10)], all)).toBe(false); }
      if (apart(mine, theirs) > 6) expect(taken.some(Boolean), `${mine.id} and ${theirs.id}`).toBe(false);
      expect(isTaken(mine, 60, V, V, {}, [before(theirs, 60)], () => false)).toBe(false); // it goes before them
    }
  });
  test('and whoever is already on the junction and in the way', () => {
    for (const [mine, theirs] of crossing) {
      const taken = []; for (let s = 5; s < theirs.length; s += 10) taken.push(isTaken(mine, 60, V, V, {}, [on(theirs, s, 4)], () => false));
      expect(taken.some(Boolean), `${mine.id} and ${theirs.id}`).toBe(true);
    }
  });
});

// The player's car never has to brake for anyone at a junction, because the others wait for it, even where the
// network would have it wait for them. So one goes over here that can't brake, always just when somebody else
// would be there who otherwise goes first, and that one has to keep clear.
test('the others let the player go first at a junction, also where they would go before it', () => {
  let met = 0;
  for (const style of ['coast', 'pass']) for (const seed of [31, 33]) for (const [a, b] of [[0, 1], [0, 2], [1, 0], [1, 2], [2, 0], [2, 1]]) {
    const plan = createTripPlan(seed, style), network = createTripNetwork(plan), { isBlocked, placeOf } = createGiveWay(network), way = network.segment(`turn/0/0/0/${a}/${b}`), V = 24;
    if (!way.yields.length) continue;
    const { road, start } = plan.junction('0/0/0').arms[a], parts = [], theirs = way.yields.map(id => network.segment(id).approach);
    for (let seg = network.segment(`road/${road}/${start ? '-' : '+'}/0/0`); seg.kind === 'lane'; seg = network.segment(seg.next[0])) parts.push(seg);
    const player = { speed: V, indicator: null }, put = room => {
      let left = room, n = parts.length - 1;
      for (; left > parts[n].length; n--) left -= parts[n].length;
      const { x, y, z, heading } = parts[n].points.findLast(p => p.s <= parts[n].length - left);
      Object.assign(player, { x, y, z, heading });
    };
    put(300);
    const traffic = createTraffic(network, { seed, count: 24 });
    let room = 300, other = null, blocked = 0;
    for (let n = 0; n < 60 / DT && room > 0; n++) {
      if (other) room -= V * DT;
      else if (n > 60 && n % 6 === 0) {
        other = traffic.cars.find(o => { const p = placeOf(o); return !p.on && p.room > 280 && p.room < 420 && theirs.includes(p.line); });
        if (other) { met++; room = placeOf(other).room * V / Math.max(20, other.speed); }
      }
      put(Math.max(0, room));
      player.indicator = other && room < 250 && way.turn !== 'straight' ? way.turn : null;
      traffic.update(DT, n * DT, player);
      if (other && room < 150 && n % 6 === 0 && isBlocked(way, room, V, way.limit, player, traffic.cars)) blocked++;
    }
    expect(blocked, `${style} ${seed}, ${way.id}`).toBe(0);
  }
  expect(met).toBeGreaterThan(4);
});

test('if someone stops at a line by hand, the others go on without them in the end', () => {
  for (const [style, seed] of [['rockies', 21], ['karst', 22]]) {
    const plan = createTripPlan(seed, style), network = createTripNetwork(plan), junction = plan.junction('0/0/0');
    const line = network.segment('turn/0/0/0/0/1').points[0], player = { x: line.x - 6 * Math.sin(line.heading), y: line.y, z: line.z - 6 * Math.cos(line.heading), heading: line.heading, speed: 0, indicator: null };
    const traffic = createTraffic(network, { seed, count: 16 });
    let over = 0, was = new Set();
    for (let n = 0; n < 240 / DT; n++) {
      traffic.update(DT, n * DT, player);
      if (n % 30) continue;
      const now = new Set(traffic.cars.filter(c => Math.hypot(c.x - junction.x, c.z - junction.z) < 230));
      for (const c of was) if (!now.has(c)) over++;
      was = now;
    }
    expect(over, style).toBeGreaterThan(3);
  }
});

test('nose to nose with a queue that waits for it, it backs off and drives on', () => {
  for (const [style, seed] of [['coast', 70], ['pass', 71]]) {
    const plan = createTripPlan(seed, style), network = createTripNetwork(plan), planner = createPlanner(network, { seed }), car = createCar(), { state } = car, { id, s } = network.start();
    const p = network.segment(id).points.find(q => q.s >= s + 60), o = network.nearest(p.x, p.z, p.heading + Math.PI), points = network.segment(o.id).points, m = points.findIndex(q => q.s >= o.s);
    // Half in the oncoming lane, with three standing there, who only go when the way is free.
    const queue = [6, 13, 20].map(d => { const q = points[Math.max(0, m - Math.round(d / 1.8))]; return { x: q.x, z: q.z, heading: q.heading, speed: 0, indicator: null }; });
    const q = points[m + 1];
    car.reset({ ...q, heading: q.heading + Math.PI - 0.5 });
    let out = null;
    for (let n = 0; n < 60 / DT && out === null; n++) {
      car.step(planner.update(DT, n * DT, state, queue), DT);
      const spot = network.nearest(state.x, state.z, state.heading);
      if (Math.abs(spot.offset) < 0.5 && state.speed > 3) out = n * DT;
    }
    expect(out, style).not.toBe(null);
  }
});

test('traffic keeps out of the overtaking lane, appears far off, and is still there after half an hour of being left', () => {
  const plan = createTripPlan(3, 'rockies'), network = createTripNetwork(plan), traffic = createTraffic(network, { seed: 3, count: 8 });
  const from = network.start(), points = network.segment(from.id).points, player = { ...points[40], speed: 0 };
  let before = null, moving = 0;
  for (let n = 0; n < 5 * 60 / DT; n++) {
    traffic.update(DT, n * DT, player);
    if (n % 20) continue;
    for (const [k, car] of traffic.cars.entries()) {
      const d = Math.hypot(car.x - player.x, car.z - player.z);
      if (before && Math.hypot(car.x - before[k].x, car.z - before[k].z) > 40) expect(Math.min(d, 1e4)).toBeGreaterThan(330); // a new one
      if (n % 200 === 0 && d < 1200) { const seg = network.segment(network.nearest(car.x, car.z, car.heading).id); expect(seg.passing && !seg.merges).toBe(false); }
      if (car.speed > 5) moving++;
    }
    before = traffic.cars.map(c => ({ x: c.x, z: c.z }));
  }
  expect(moving).toBeGreaterThan(500);
});

test('steered off its lane by hand now and then, it finds its way back and is never stuck', () => {
  for (const style of ALL) {
    const plan = createTripPlan(5, style), network = createTripNetwork(plan), planner = createPlanner(network, { seed: 5 }), car = createCar(), { state } = car;
    const from = network.start();
    car.reset(network.segment(from.id).points[20]);
    let away = 0, worst = 0, stuck = 0;
    for (let n = 0; n < 8 * 60 / DT; n++) {
      const phase = n % 2400, byHand = phase > 2250;
      if (phase === 0 && n) planner.engage(state);
      const own = planner.update(DT, n * DT, state);
      car.step(byHand ? { throttle: 0.2, brake: 0, steer: Math.floor(n / 2400) % 2 ? 0.1 : -0.1, indicator: null, reverse: false } : own, DT);
      if (planner.stuck) stuck++;
      const { offset } = network.nearest(state.x, state.z, state.heading);
      away = !byHand && Math.abs(offset) > 0.6 ? away + DT : 0;
      worst = Math.max(worst, away);
    }
    expect(stuck, style).toBe(0);
    expect(worst, style).toBeLessThan(30);
  }
});
