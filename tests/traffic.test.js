import { describe, expect, test } from 'vitest';
import { createCityNetwork } from '../src/drive/cityNetwork.js';
import { createCityPlan } from '../src/drive/cityPlan.js';
import { createTraffic } from '../src/drive/traffic.js';
import { drive, touching, wrap } from './driving.js';
import { expectGoodDrive } from './goodDrive.js';

const DT = 1 / 60;
const far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

// Traffic round a player who stands, or glides along a straight line.
function watch({ style = 'hongkong', seed = 1, count = 20, seconds = 60, player, move = 0, each }) {
  let asked = 0;
  const base = createCityNetwork(createCityPlan(seed, style)), network = { ...base, requestGreen() { asked++; } };
  const p = base.segment('lane/0/0/+z/0').points[6];
  const me = player ?? { x: p.x + 2000, y: 0, z: p.z, heading: 0, speed: 0 };
  const traffic = createTraffic(network, { seed, count });
  for (let n = 0; n < seconds * 60; n++) {
    const time = n * DT;
    me.x += Math.sin(me.heading) * move * DT;
    me.z += Math.cos(me.heading) * move * DT;
    traffic.update(DT, time, me);
    each?.({ traffic, network, me, time: time + DT, n });
  }
  return { traffic, network, asked };
}

describe('traffic', () => {
  test('is the same for the same seed, and not for another', () => {
    const run = seed => watch({ seed, seconds: 20 }).traffic.cars.map(c => [c.x, c.z, c.speed]);
    expect(run(3)).toEqual(run(3));
    expect(run(3)).not.toEqual(run(4));
  });

  test.each(['hongkong', 'newyork'])('in %s it keeps to lanes, limits and lights, and nobody touches', style => {
    const was = new Map();
    let reds = 0, crossings = 0, hits = 0, hardest = 0, turns = 0, unsignalled = 0, stuck = 0;
    const { asked } = watch({ style, seconds: 300, each({ traffic, network, time, n }) {
      if (n % 3) return;
      for (const [k, c] of traffic.cars.entries()) {
        for (const o of traffic.cars.slice(k + 1)) if (touching(c, o)) hits++;
        const spot = network.nearest(c.x, c.z, c.heading), seg = network.segment(spot.id), last = was.get(c);
        // At either end of a turn it may as well be on the way straight on.
        const sure = seg.turn === 'straight' || (spot.s > 5 && spot.s < seg.length - 5);
        // They go up to 5% over it, so as not to hold the player up, but not round corners.
        if (sure) expect(c.speed).toBeLessThanOrEqual(seg.limit * (seg.turn === 'straight' || seg.kind === 'lane' ? 1.05 : 1) + 0.15);
        expect(c.speed).toBeGreaterThanOrEqual(0);
        if (seg.kind === 'lane') expect(Math.abs(spot.offset)).toBeLessThan(0.4);
        const moved = last && far(last, c) < 5;
        if (moved) hardest = Math.max(hardest, Math.abs(c.speed - last.speed) / 0.05);
        const nose = spot.s + 2.15 > seg.length;
        if (moved && seg.kind === 'lane' && nose && !last.nose && last.id === seg.id && c.speed > 0.05) {
          crossings++;
          if (network.lightState(seg.light, time) === 'red') reds++;
        }
        if (moved && last.kind === 'lane' && seg.kind === 'junction') last.before = last.indicator;
        const before = moved ? last.before ?? null : null;
        if (moved && last.kind === 'junction' && seg.kind === 'lane' && before !== undefined && last.from !== undefined) {
          const turn = wrap(c.heading - last.from);
          if (Math.abs(turn) > 1) { turns++; if (before !== (turn > 0 ? 'left' : 'right')) unsignalled++; }
        }
        const since = moved && last.id.split('/').slice(0, 3).join() === spot.id.split('/').slice(0, 3).join() ? last.since : time;
        if (seg.kind === 'junction') stuck = Math.max(stuck, time - since);
        was.set(c, {
          x: c.x, z: c.z, speed: c.speed, id: spot.id, kind: seg.kind, nose: nose && seg.kind === 'lane', since, indicator: c.indicator,
          before: seg.kind === 'junction' ? before : undefined, from: seg.kind === 'lane' ? c.heading : moved ? last.from : undefined,
        });
      }
    } });
    expect(asked).toBe(0); // only the player's car asks for green
    expect(hits).toBe(0);
    expect(crossings).toBeGreaterThan(40);
    expect(reds).toBe(0);
    expect(hardest).toBeLessThan(3.2);
    expect(turns).toBeGreaterThan(8);
    expect(unsignalled).toBe(0);
    expect(stuck).toBeLessThan(30);
  }, 20000);

  test('stays round the player, and comes and goes out of sight', () => {
    const was = new Map();
    let came = 0;
    watch({ seconds: 240, move: 13, each({ traffic, me, n }) {
      expect(traffic.cars.length).toBe(20);
      for (const c of traffic.cars) {
        const last = was.get(c), d = far(c, me);
        expect(d).toBeLessThan(330);
        if (n === 0) expect(d).toBeGreaterThan(30);
        else if (far(last, c) > 2) { // it is another car now
          came++;
          expect(d).toBeGreaterThan(180);
          expect(far(last, me)).toBeGreaterThan(180);
        }
        was.set(c, { x: c.x, z: c.z });
      }
    } });
    expect(came).toBeGreaterThan(10);
  }, 20000);

  test('when the player is moved far away, it is soon round them again', () => {
    const { traffic } = watch({ seconds: 4, each({ me, n }) { if (n === 60) me.x += 5000; if (n === 60) me.z += 3000; } });
    const p = createCityNetwork(createCityPlan(1, 'hongkong')).segment('lane/0/0/+z/0').points[6];
    for (const c of traffic.cars) expect(far(c, { x: p.x + 7000, z: p.z + 3000 })).toBeLessThan(330);
  });

  test('stops behind a car left standing in the road', () => {
    const network = createCityNetwork(createCityPlan(1, 'hongkong'));
    let hits = 0, behind = 0;
    for (const id of ['lane/0/0/+z/0', 'lane/2/1/-z/0', 'lane/1/0/+x/0']) {
      const lane = network.segment(id), p = lane.points[Math.floor(lane.points.length * 0.6)];
      watch({ seed: 1, count: 40, seconds: 100, player: { x: p.x, y: 0, z: p.z, heading: p.heading, speed: 0 }, each({ traffic, me, n }) {
        for (const c of traffic.cars) if (touching(c, me)) hits++;
        if (n % 60 === 0) behind += traffic.cars.filter(c => c.speed < 0.05 && far(c, me) < 12 && Math.cos(c.heading - me.heading) > 0.9).length;
      } });
    }
    expect(hits).toBe(0);
    expect(behind).toBeGreaterThan(20);
  }, 20000);

  test('waits at its line while a car stands across the junction, green or not', () => {
    const network = createCityNetwork(createCityPlan(1, 'hongkong'));
    let hits = 0, patient = 0, onIt = 0;
    for (const id of ['cross/1/1/+z/straight/0', 'cross/2/1/+x/straight/0', 'cross/0/1/-z/straight/0']) {
      const way = network.segment(id), p = way.points[way.points.length >> 1];
      watch({ seed: 1, count: 40, seconds: 80, player: { x: p.x, y: 0, z: p.z, heading: p.heading, speed: 0 }, each({ traffic, me, time, n }) {
        for (const c of traffic.cars) {
          if (touching(c, me)) hits++;
          if (n % 60 || c.speed > 0.05 || far(c, me) > 40) continue;
          const spot = network.nearest(c.x, c.z, c.heading), seg = network.segment(spot.id);
          if (seg.kind === 'junction') onIt++;
          if (seg.kind === 'lane' && seg.length - spot.s < 6 && network.lightState(seg.light, time) === 'green') patient++;
        }
      } });
    }
    expect(hits).toBe(0);
    expect(onIt).toBe(0); // nobody stops half way
    expect(patient).toBeGreaterThan(20);
  }, 60000);

  test('a light that will be green again soon is no reason to run it now', () => {
    // Amber for 3s, red for only 2s: from some distances a car would arrive just as it turns green.
    let hardest = 0, reds = 0, crossings = 0;
    for (let k = 0; k < 24; k++) {
      const base = createCityNetwork(createCityPlan(k, 'newyork')), p = base.segment('lane/0/0/+z/0').points[6];
      const cycle = 11 + k / 4, colour = t => (t % cycle < cycle - 5 ? 'green' : t % cycle < cycle - 2 ? 'amber' : 'red');
      // The streets across stay red, so that nobody is ever in the way.
      const network = { ...base, requestGreen() {}, lightState: (id, t) => (id.endsWith('z') ? colour(t) : 'red') };
      const me = { x: p.x + 2000, y: 0, z: p.z, heading: 0, speed: 0 }, traffic = createTraffic(network, { seed: k, count: 4 }), was = new Map();
      for (let n = 0; n < 60 * 60; n++) {
        const time = n * DT;
        traffic.update(DT, time, me);
        for (const c of traffic.cars) {
          const last = was.get(c), spot = network.nearest(c.x, c.z, c.heading), seg = network.segment(spot.id);
          const over = seg.kind !== 'lane' || spot.s + 2.15 > seg.length;
          if (last && far(last, c) < 1) {
            hardest = Math.max(hardest, (last.speed - c.speed) / DT);
            if (over && !last.over && seg.kind === 'lane') { crossings++; if (colour(time) === 'red') reds++; }
          }
          was.set(c, { x: c.x, z: c.z, speed: c.speed, over });
        }
      }
    }
    expect(crossings).toBeGreaterThan(30);
    expect(reds).toBe(0);
    expect(hardest).toBeLessThan(4);
  });

  test('none asked for is none', () => {
    expect(watch({ count: 0, seconds: 1 }).traffic.cars).toEqual([]);
  });
});

describe.each(['hongkong', 'newyork'])('driving itself in %s, with traffic', style => {
  test.each([1, 2])('10 minutes, seed %s', seed => {
    const seen = drive({ style, seed, minutes: 10, cars: 20, createTraffic });
    expectGoodDrive(seen);
    expect(seen.junctionBlocked, JSON.stringify(seen.worst)).toBeLessThan(30);
    expect(seen.plannerMs).toBeLessThan(1);
    expect(seen.trafficMs).toBeLessThan(5); // the goal is 1; loose, for a busy machine
  }, 60000);
});
