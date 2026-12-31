import { describe, expect, test } from 'vitest';
import { AXLE, LENGTH, createCar } from '../src/drive/car.js';
import { createCityNetwork } from '../src/drive/cityNetwork.js';
import { createCityPlan } from '../src/drive/cityPlan.js';
import { createJunctionWatch } from '../src/drive/lookout.js';
import { createPlanner } from '../src/drive/planner.js';
import { makeRng } from '../src/drive/rng.js';
import { drive, touching, wrap } from './driving.js';
import { expectGoodDrive } from './goodDrive.js';

const DT = 1 / 60;

describe.each(['hongkong', 'newyork', 'tokyo'])('driving itself in %s, streets empty', style => {
  test.each([1, 2])('10 minutes, seed %s', seed => {
    const seen = drive({ style, seed, minutes: 10 });
    expectGoodDrive(seen);
    expect(seen.brake, JSON.stringify(seen.worst)).toBeLessThan(2.5);
    expect(seen.jerk, JSON.stringify(seen.worst)).toBeLessThan(2.6);
    expect(seen.stopped).toBeLessThan(1); // getting off the mark
    expect(seen.plannerMs).toBeLessThan(1); // the goal is 0.2; loose, for a busy machine
  });
});

const city = (seed, style) => {
  const network = createCityNetwork(createCityPlan(seed, style)), asked = [];
  const listening = { ...network, requestGreen: (...args) => { asked.push(args); network.requestGreen(...args); } };
  return { network: listening, asked };
};
// Lights that keep to their usual cycle, whoever asks: the only way to have a red to wait at.
const deafCity = (seed, style) => ({ ...createCityNetwork(createCityPlan(seed, style)), requestGreen() {} });
const begin = (network, pose, seed = 1) => {
  const car = createCar(), planner = createPlanner(network, { seed });
  car.reset(pose);
  planner.engage(car.state);
  return { car, planner };
};

describe('planner', () => {
  test('the same seed drives the same way', () => {
    const run = seed => {
      const { network } = city('same', 'hongkong'), { car, planner } = begin(network, network.segment('lane/0/0/+z/0').points[3], seed);
      for (let n = 0; n < 60 * 240; n++) car.step(planner.update(DT, n * DT, car.state, []), DT);
      return { ...car.state };
    };
    expect(run(4)).toEqual(run(4));
    expect(new Set([1, 2, 3, 4, 5].map(seed => run(seed).x)).size).toBeGreaterThan(1);
  });

  test('asks for every light on its way in good time, and finds it green from then on', () => {
    const { network, asked } = city('ask', 'hongkong');
    const { car, planner } = begin(network, network.segment('lane/0/0/+z/0').points[3]);
    const first = new Map(), passed = new Map(), green = new Map(); // by light, with the time
    let was = null, at = 0;
    for (let n = 0; n < 60 * 240; n++) {
      const count = asked.length;
      at = n * DT;
      car.step(planner.update(DT, at, car.state, []), DT);
      for (const [id, eta, time] of asked.slice(count)) {
        expect(time).toBe(at);
        expect(eta).toBeGreaterThanOrEqual(0);
        expect(eta).toBeLessThan(36);
        if (!first.has(id)) first.set(id, { at, eta });
      }
      for (const { light } of planner.route) if (light) {
        if (network.lightState(light, at) !== 'green') green.delete(light); else if (!green.has(light)) green.set(light, at);
      }
      const { light } = network.segment(network.nearest(car.state.x, car.state.z, car.state.heading).id);
      if (was && was !== light) passed.set(was, at);
      was = light;
    }
    expect(passed.size).toBeGreaterThan(24);
    for (const [id, when] of passed) {
      expect(first.has(id), id).toBe(true);
      if (when < 32) continue; // too near the start to be asked for long before
      expect(when - first.get(id).at, id).toBeGreaterThan(27);
      // It got there when it said, so that nobody across waits for nothing.
      expect(Math.abs(when - first.get(id).at - first.get(id).eta), id).toBeLessThan(5);
      expect(green.has(id) ? when - green.get(id) : Infinity, id).toBeGreaterThan(15);
    }
  });

  test('route runs on from the car, unbroken, and nextTurn is the first turn on it', () => {
    const { network } = city('route', 'newyork');
    const { car, planner } = begin(network, network.segment('lane/0/0/+z/0').points[3]);
    let turns = 0;
    for (let n = 0; n < 60 * 200; n++) {
      car.step(planner.update(DT, n * DT, car.state, []), DT);
      const { route, nextTurn } = planner;
      expect(route.length).toBeGreaterThan(2);
      if (n % 20) continue;
      for (let k = 1; k < route.length; k++) expect(route[k - 1].next).toContain(route[k].id);
      if (nextTurn) {
        turns++;
        expect(['left', 'right']).toContain(nextTurn.turn);
        expect(nextTurn.distance).toBeGreaterThanOrEqual(0);
        const on = route.find(s => s.turn !== 'straight');
        if (on) expect(on.turn).toBe(nextTurn.turn);
      }
      expect(planner.reason).toMatch(/^[A-Z][a-z ]+$/);
    }
    expect(turns).toBeGreaterThan(20);
  });

  // Lights that anyone else could change without warning.
  test.each([[13.5, 0.6], [80 / 3.6, 0.6], [90 / 3.6, 0.7]])('a light that turns against it late at %f m/s: it stops if it can, and otherwise clears on amber, never on red', (speed, more) => {
    const base = createCityNetwork(createCityPlan('late', 'hongkong'));
    let stops = 0, through = 0;
    for (let k = 0; k < 50; k++) {
      let ambers = null;
      const network = { ...base, requestGreen() {}, lightState: (id, t) => (ambers === null || t < ambers ? 'green' : t < ambers + 3 ? 'amber' : 'red') };
      const lane = base.segment('lane/0/0/+z/0'), line = lane.length;
      const { car, planner } = begin(network, { ...lane.points[1], speed });
      let front = 0, before = 0, hardest = 0, needed = 0;
      const when = 10 + k * 2; // metres before the line at which it changes
      for (let n = 0; n < 60 * 12; n++) {
        front = car.state.z - lane.points[0].z + 2.15;
        if (ambers === null && line - front < when) { ambers = n * DT; needed = car.state.speed ** 2 / 2 / (line - front); }
        const was = car.state.speed;
        car.step(planner.update(DT, n * DT, car.state, []), DT);
        hardest = Math.max(hardest, (was - car.state.speed) / DT);
        const after = car.state.z - lane.points[0].z + 2.15;
        if (before <= line && after > line) expect(network.lightState(lane.light, n * DT), `${when}m`).not.toBe('red');
        before = after;
        if (ambers !== null && n * DT > ambers + 9) break;
      }
      if (before > line) through++; else { stops++; expect(line - before).toBeLessThan(6); }
      // From over 60km/h amber is too short to go on in where even 3 m/s² all the way is only just enough.
      expect(hardest, `${when}m`).toBeLessThan(before > line ? 3.1 : Math.max(3.1, needed + more));
    }
    expect(stops).toBeGreaterThan(8);
    expect(through).toBeGreaterThan(8);
  });

  test('waits on green while a car is still crossing, then goes', () => {
    const base = createCityNetwork(createCityPlan('clear', 'hongkong'));
    const network = { ...base, requestGreen() {}, lightState: () => 'green' };
    const lane = base.segment('lane/0/0/+z/0'), over = base.segment('cross/0/0/+x/straight/0');
    const { car, planner } = begin(network, { ...lane.points[3], speed: 10 });
    const p = over.points[Math.floor(over.points.length / 2)];
    const other = { ...car.state, x: p.x, z: p.z, heading: p.heading, speed: 0 };
    const front = () => car.state.z - lane.points[0].z + 2.15;
    for (let n = 0; n < 60 * 20; n++) car.step(planner.update(DT, n * DT, car.state, [other]), DT);
    expect(car.state.speed).toBe(0);
    expect(front()).toBeLessThan(lane.length);
    expect(front()).toBeGreaterThan(lane.length - 5);
    for (let n = 1200; n < 60 * 28; n++) { other.x += 10 * DT; car.step(planner.update(DT, n * DT, car.state, [other]), DT); }
    expect(front()).toBeGreaterThan(lane.length + 10);
  });

  test('keeps behind a slow car, and behind one that stops', () => {
    const base = createCityNetwork(createCityPlan('gap', 'hongkong'));
    const network = { ...base, requestGreen() {}, lightState: () => 'green' };
    const lane = base.segment('lane/0/0/+z/0');
    const { car, planner } = begin(network, { ...lane.points[2], speed: 12 });
    const other = { ...car.state, z: car.state.z + 30, speed: 5 };
    let nearest = Infinity;
    for (let n = 0; n < 60 * 25; n++) {
      if (n > 60 * 15) other.speed = Math.max(0, other.speed - 6 * DT);
      other.z += other.speed * DT;
      car.step(planner.update(DT, n * DT, car.state, [other]), DT);
      if (n > 60 * 12 && n < 60 * 15) { expect(car.state.speed).toBeCloseTo(5, 0); expect(planner.reason).toBe('Keeping a gap'); }
      nearest = Math.min(nearest, other.z - car.state.z - 4.3);
    }
    expect(car.state.speed).toBe(0);
    expect(nearest).toBeGreaterThan(1.5);
    expect(nearest).toBeLessThan(5);
  });

  test('does not follow anyone onto a junction it could not leave', () => {
    const base = createCityNetwork(createCityPlan('gap', 'hongkong'));
    const network = { ...base, requestGreen() {}, lightState: () => 'green' };
    const lane = base.segment('lane/0/0/+z/0'), out = base.segment(base.segment(lane.next[0]).next[0]);
    const { car, planner } = begin(network, { ...lane.points[2], speed: 12 });
    const other = { ...car.state, z: out.points[0].z + 3, speed: 0 };
    for (let n = 0; n < 60 * 25; n++) car.step(planner.update(DT, n * DT, car.state, [other]), DT);
    expect(car.state.speed).toBe(0);
    expect(car.state.z + 2.15).toBeLessThan(lane.points.at(-1).z);
    expect(car.state.z + 2.15).toBeGreaterThan(lane.points.at(-1).z - 5);
  });

  test.each(['hongkong', 'newyork'])('switched on in 200 awkward places in %s, it is back in a lane within 15s', style => {
    const network = createCityNetwork(createCityPlan('awkward', style)), rng = makeRng(`awkward/${style}`);
    const slow = [];
    for (let k = 0; k < 200; k++) {
      const i = Math.floor(rng() * 9) - 4, j = Math.floor(rng() * 9) - 4, { streetX, junction } = createCityPlan('awkward', style);
      const street = streetX(i), a = junction(i, j), b = junction(i, j + 1);
      // Anywhere from one pavement to the other, on the street or its junctions, facing
      // anywhere, up to 60km/h along the street but not flying off it sideways.
      const pose = {
        x: street.centre + (rng() * 2 - 1) * (street.halfWidth + 3), z: a.z + rng() * (b.z - a.z),
        heading: (rng() * 2 - 1) * Math.PI, speed: rng() < 0.4 ? 0 : rng() * 60 / 3.6,
      };
      pose.speed = Math.min(pose.speed, Math.max(4, 5 / Math.abs(Math.sin(pose.heading))));
      const { car, planner } = begin(network, pose, k);
      // Time standing at a red light doesn't count. Back means the whole car is between the lines, and stays so.
      let back = null, clock = 0, last = pose, jumped = false;
      for (let n = 0; n < 60 * 60 && (back === null || clock < back + 3); n++) {
        car.step(planner.update(DT, 100 * k + n * DT, car.state, []), DT);
        const s = car.state, spot = network.nearest(s.x, s.z, s.heading), seg = network.segment(spot.id);
        jumped ||= Math.hypot(s.x - last.x, s.z - last.z) > 0.5;
        last = { x: s.x, z: s.z };
        const p = seg.points[Math.min(seg.points.length - 1, Math.round(spot.s / seg.length * (seg.points.length - 1)))];
        const good = Math.abs(spot.offset) < 0.7 && Math.abs(wrap(s.heading - p.heading)) < 0.15;
        if (planner.reason !== 'Waiting at a light') clock += DT;
        if (!good) back = null; else back ??= clock;
      }
      expect(jumped).toBe(false);
      if (back === null || back > 15) slow.push({ k, back, pose });
    }
    expect(slow).toEqual([]);
  });

  test('switched on in a lane at speed, it simply carries on', () => {
    const network = createCityNetwork(createCityPlan('smooth', 'hongkong'));
    const lane = network.segment('lane/0/1/+z/0'), p = lane.points[5];
    const { car, planner } = begin(network, { x: p.x + 0.7, z: p.z, heading: 0.05, speed: 13 });
    let most = 0, last = car.state.heading;
    for (let n = 0; n < 60 * 3; n++) {
      car.step(planner.update(DT, n * DT, car.state, []), DT);
      most = Math.max(most, Math.abs(wrap(car.state.heading - last)) / DT * car.state.speed);
      last = car.state.heading;
    }
    expect(most).toBeLessThan(2);
  });

  test('says when it is stuck: pushing, but going nowhere for 10 seconds', () => {
    const network = createCityNetwork(createCityPlan('stuck', 'hongkong'));
    const { car, planner } = begin(network, network.segment('lane/0/0/+z/0').points[3]);
    const held = { ...car.state };
    let since = null;
    for (let n = 0; n < 60 * 60 && since === null; n++) { planner.update(DT, n * DT, held, []); if (planner.stuck) since = n * DT; }
    expect(since).toBeGreaterThan(9.5);
    expect(since).toBeLessThan(45); // a red light first, at worst
  });

  // Lets it drive from a pose, and says how hard it braked, whether it backed up,
  // whether its nose crossed the line it started before on red, and how it stands.
  const switchOn = (network, id, toLine, { speed = 0, time = 0, seconds = 12, left = 0, off = 0 } = {}) => {
    const lane = network.segment(id), s = lane.length - LENGTH / 2 - toLine, p = lane.points[0];
    const sin = Math.sin(p.heading), cos = Math.cos(p.heading);
    const { car, planner } = begin(network, { x: p.x + sin * s + cos * left, z: p.z + cos * s - sin * left, heading: p.heading + off, speed });
    let brake = 0, back = 0, red = false, last = speed, nose = -toLine;
    const said = new Set();
    for (let n = 0; n < seconds * 60; n++) {
      car.step(planner.update(DT, time + n * DT, car.state, []), DT);
      const { x, z, speed: v } = car.state, now = (x - p.x) * sin + (z - p.z) * cos + LENGTH / 2 - lane.length;
      if (n > 0) brake = Math.max(brake, (last - v) / DT);
      back = Math.min(back, v);
      if (planner.emergency) said.add(planner.emergency);
      if (nose <= 0 && now > 0 && network.lightState(lane.light, time + n * DT) === 'red') red = true;
      last = v; nose = now;
    }
    return { brake, back, red, nose, said: [...said], planner, car };
  };
  const redFor = (network, light, seconds, from = 0) => {
    for (let t = from; ; t += 0.5) if ([...Array(seconds * 2 + 1).keys()].every(n => network.lightState(light, t + n / 2) === 'red')) return t;
  };

  // Anywhere in a lane, pointing roughly along it: someone has been steering by hand.
  // Only a car that is already on its way over the edge of it, at 30km/h or more,
  // may brake hard, 5.1 at most so far, and then it says that.
  const HANDED_OVER = [0, 1.2, -1.2].flatMap(left => [0, 0.15, -0.15, 0.3, -0.3].map(off => [left, off]));
  const goingOver = (speed, left, off, said) => left * off > 0 && speed * Math.sin(Math.abs(off)) > 2.3
    && said.every(name => name === 'off the road' || name === 'leaving its lane');
  const METRES = [1, 2, 3, 4, 6, 8, 11, 15, 20, 26, 28, 40];

  test.each(['hongkong', 'newyork', 'tokyo', 'chongqing', 'sanfrancisco'])('switched on at a red light in %s, anywhere in the lane, it waits there and never backs up', style => {
    const network = deafCity('red', style), wrong = [];
    let time = 0, count = 0;
    for (const d of METRES) for (const share of [0, 0.5, 1]) for (const [left, off] of HANDED_OVER) {
      const id = ['lane/0/1/+z/0', 'lane/1/1/+x/0'][count++ % 2], { light } = network.segment(id);
      const speed = share * Math.sqrt(2 * 1.8 * Math.max(0, d - 1)); // braking for the light already, or slower
      time = redFor(network, light, 12, time + 20);
      const seen = switchOn(network, id, d, { speed, left, off, time });
      // It may already have been stopping harder than it would itself; no more than a little on top.
      if (seen.back < -0.02 || seen.brake > (goingOver(speed, left, off, seen.said) ? 5.3 : 2.55) || seen.red || seen.nose > 0) wrong.push([id, d, +speed.toFixed(1), left, off, 'brake', +seen.brake.toFixed(2), 'back', +seen.back.toFixed(2), 'red', seen.red, 'nose', +seen.nose.toFixed(2), seen.said].join(' '));
    }
    expect(count).toBeGreaterThan(400);
    expect(wrong.slice(0, 12), `${wrong.length} of ${count}`).toEqual([]);
  });

  // Metres it goes backwards until the light changes, driven by `planner`.
  const backUntilGreen = (network, light, car, planner, time, others = []) => {
    const from = { ...car.state };
    let back = 0;
    for (let n = 0; network.lightState(light, time + n * DT) === 'red'; n++) {
      car.step(planner.update(DT, time + n * DT, car.state, others), DT);
      back = Math.max(back, -(car.state.x - from.x) * Math.sin(from.heading) - (car.state.z - from.z) * Math.cos(from.heading));
    }
    return back;
  };
  const RESTING = { throttle: 0, brake: 0, steer: 0 };

  test.each(['hongkong', 'newyork', 'tokyo', 'chongqing', 'sanfrancisco'])('switched on at a red in %s after a rest with the foot off the brake, it stays where it is', style => {
    const network = deafCity('rest', style), lane = network.segment('lane/0/1/+z/0'), p = lane.points[0], wrong = [];
    let time = 0, count = 0;
    for (const metres of [-2, -1.5, -1, -0.5, 0, 0.3, 0.6, 0.8, 0.95, 1.2, 1.5]) for (const [left, off] of [[0, 0], [1, 0.1], [-1, 0.2], [1.2, -0.3]]) for (const seconds of [0, 0.3, 1]) {
      for (time += 5; network.lightState(lane.light, time) !== 'green'; time += 0.5);
      for (; network.lightState(lane.light, time) !== 'red'; time += 0.1);
      const s = lane.length - LENGTH / 2 - metres, { car, planner } = begin(network, { x: p.x + left, z: p.z + s, heading: off });
      car.reset({ x: p.x + left, z: p.z + s, heading: off });
      car.step(RESTING, seconds);
      const back = backUntilGreen(network, lane.light, car, planner, time);
      count++;
      if (back > 0.001) wrong.push(`${metres}m ${left} ${off}, rested ${seconds}s: ${back.toFixed(2)}m back`);
    }
    expect(wrong.slice(0, 8), `${wrong.length} of ${count}`).toEqual([]);
  });

  test('switched off at a red where it stopped itself, and on again, it stays; behind another car too', () => {
    const network = deafCity('rest', 'newyork'), lane = network.segment('lane/0/1/+z/0'), p = lane.points[0];
    for (const ahead of [null, 5, 20]) {
      let time = 100;
      for (; network.lightState(lane.light, time) !== 'green'; time += 0.5);
      for (; network.lightState(lane.light, time) !== 'red'; time += 0.1);
      const others = ahead === null ? [] : [{ x: p.x, z: p.z + lane.length - LENGTH / 2 - ahead, heading: 0, speed: 0 }];
      const { car, planner } = begin(network, { ...lane.points[0], z: p.z + lane.length - 60, speed: 8 });
      let t = time;
      for (; car.state.speed > 0 || t < time + 2; t += DT) car.step(planner.update(DT, t, car.state, others), DT);
      expect(network.lightState(lane.light, t)).toBe('red');
      car.step(RESTING, 1);
      planner.engage(car.state);
      expect(backUntilGreen(network, lane.light, car, planner, t + 1, others), `car ${ahead}`).toBeLessThan(0.001);
    }
  });

  test.each(['newyork', 'chongqing'])('pulling out of an awkward place in %s, it keeps clear of a car standing beside it', style => {
    const network = deafCity('beside', style), lane = network.segment('lane/0/1/+z/0'), p = lane.points[0], wrong = [];
    const side = lane.beside.left ? 1 : -1, next = network.segment(lane.beside.left ?? lane.beside.right).points[0];
    let time = 0, count = 0, moved = 0;
    for (const metres of [5, 8.3]) for (const left of [0.3, 1.02, 1.2]) for (const off of [0.1, 0.27, 0.35]) for (const ahead of [0, 5, 7]) {
      time = redFor(network, lane.light, 12, time + 20);
      const z = p.z + lane.length - LENGTH / 2 - metres, pose = { x: p.x + side * left, z, heading: side * off };
      const other = { x: next.x, z: z + ahead, heading: 0, speed: 0 };
      if (touching(pose, other)) continue;
      count++;
      const { car, planner } = begin(network, pose);
      let hit = false;
      for (let n = 0; n < 60 * 14; n++) {
        car.step(planner.update(DT, time + n * DT, car.state, [other]), DT);
        hit ||= touching(car.state, other);
      }
      if (hit) wrong.push(`${metres}m left ${left} off ${off}, ${ahead}m ahead`);
      if (car.state.z > z + 1) moved++;
    }
    expect(count).toBeGreaterThan(30);
    expect(wrong.slice(0, 8), `${wrong.length} of ${count}`).toEqual([]);
    expect(moved / count, `${moved} of ${count}`).toBeGreaterThan(0.5); // it isn't scared of its own shadow
  });

  test.each(['hongkong', 'newyork', 'tokyo', 'chongqing', 'sanfrancisco'])('nor as the light changes in %s, and once it is green it lines up', style => {
    const network = deafCity('red', style), wrong = [];
    let time = 0, count = 0;
    for (const [from, to] of [['green', 'amber'], ['amber', 'red'], ['red', 'green']]) {
      for (const d of [1, 3, 6, 11, 20, 40]) for (const share of [0, 0.7]) for (const [left, off] of HANDED_OVER) {
        const id = ['lane/0/1/+z/0', 'lane/1/1/+x/0'][count % 2], lane = network.segment(id), lead = [-1, -0.3, 0, 0.3, 1][count++ % 5];
        const speed = share * Math.sqrt(2 * 1.8 * Math.max(0, d - 1)), colour = t => network.lightState(lane.light, t);
        for (time += 20; colour(time) !== from || colour(time + 0.1) !== to; time += 0.1);
        const seen = switchOn(network, id, d, { speed, left, off, time: time - lead, seconds: 14 });
        const { x, z, heading } = seen.car.state, { offset } = network.nearest(x, z, heading), way = lane.points[0].heading;
        const astray = seen.nose > 25 && (Math.abs(offset) > 0.4 || Math.abs(Math.sin(2 * (heading - way))) > 0.2);
        const late = from === 'red' && seen.nose < 5 && d < 12;
        if (seen.back < -0.02 || seen.brake > 2.95 || seen.red || astray || late) wrong.push([to, lead, id, d, +speed.toFixed(1), left, off, 'brake', +seen.brake.toFixed(2), 'back', +seen.back.toFixed(2), 'red', seen.red, 'nose', +seen.nose.toFixed(2), 'offset', +offset.toFixed(2)].join(' '));
      }
    }
    expect(wrong.slice(0, 12), `${wrong.length} of ${count}`).toEqual([]);
  });

  // Hard braking wherever it is switched on: always with a name, and a true one.
  test.each(['hongkong', 'newyork', 'chongqing'])('taking over a moving car anywhere in %s, it brakes hard only for a reason that is true', style => {
    const plan = createCityPlan('over', style), network = createCityNetwork(plan), rng = makeRng(`over/${style}`), wrong = [];
    let named = 0;
    for (let k = 0; k < 240; k++) {
      const street = plan.streetX(k % 5), a = plan.junction(k % 5, k % 4), b = plan.junction(k % 5, k % 4 + 1);
      const lane = network.segment(`lane/${k % 5}/${k % 4 + 1}/+z/0`), p = lane.points[Math.floor(rng() * (lane.points.length - 5))];
      const pose = k % 3 === 0 ? { x: p.x + (k % 2 ? 1 : -1), z: p.z, heading: 0.05, speed: 5.5 } // a metre off its lane
        : k % 3 === 1 ? { x: p.x, z: p.z, heading: Math.PI, speed: 6 + rng() * 10 }               // against the traffic
          : { x: street.centre + (rng() * 2 - 1) * street.halfWidth, z: a.z + rng() * (b.z - a.z), heading: (rng() * 2 - 1) * Math.PI, speed: 8.3 };
      const { car, planner } = begin(network, pose, k), state = car.state;
      let last = state.speed, unnamed = 0, untrue = null, before = null;
      for (let n = 0; n < 60 * 10; n++) {
        car.step(planner.update(DT, 40 * k + n * DT, state, []), DT);
        const brake = (last - state.speed) / DT, said = planner.emergency;
        last = state.speed;
        if (brake > 2.7 && n > 0 && !said) unnamed = Math.max(unnamed, brake);
        const first = said !== before;
        before = said;
        if (!said || !first) continue; // it keeps its name while it eases off
        named++;
        // A second on, going as it was: has it left the road (or is it by a corner)?
        const beside = Math.min(...[0, 1.5].map(t => {
          const x = state.x + Math.sin(state.heading) * state.speed * t, z = state.z + Math.cos(state.heading) * state.speed * t;
          const i = plan.blockAt(x, z), away = [0, 1].flatMap(m => [plan.streetX(i.i + m), plan.streetZ(i.j + m)].map((st, w) => st.halfWidth - 1 - Math.abs((w ? z : x) - st.centre)));
          return Math.max(...away);
        }));
        // The nearest lane of all, whichever way it goes, and which way that is.
        const [own, other] = [0, Math.PI].map(turned => Math.abs(network.nearest(state.x, state.z, state.heading + turned).offset));
        const along = network.segment(network.nearest(state.x, state.z, state.heading).id).points[0].heading;
        if (said === 'off the road' && beside > 0) untrue = `${said}, but it is on it, ${beside.toFixed(1)}m from the kerb`;
        if (said === 'taking over late' && n > 60 * 8) untrue = said;
        if (said === 'leaving its lane' && other < 1.5 && own > 3.1) untrue = `${said}, but it is in one that goes the other way`;
        if (said === 'facing the wrong way' && own < 1.5 && Math.cos(state.heading - along) > 0.5) untrue = `${said}, but it is in a lane that goes its way`;
      }
      if (unnamed || untrue) wrong.push([k, k % 3, JSON.stringify(pose), 'unnamed', unnamed.toFixed(1), untrue].join(' '));
    }
    expect(named).toBeGreaterThan(60);
    expect(wrong.slice(0, 12), `${wrong.length} of 240`).toEqual([]);
  });

  test("a light that changes long after it took over is not 'taking over late'", () => {
    const base = createCityNetwork(createCityPlan('late', 'newyork')), lane = base.segment('lane/0/1/+z/0'), said = new Set();
    for (let flip = 0.5; flip < 7; flip += 0.5) {
      const network = { ...base, requestGreen() {}, lightState: (id, t) => (t < flip ? 'green' : t < flip + 0.5 ? 'amber' : 'red') };
      const p = lane.points[1], { car, planner } = begin(network, { ...p, speed: 11 });
      for (let n = 0; n < 60 * 14; n++) {
        car.step(planner.update(DT, n * DT, car.state, []), DT);
        if (planner.emergency) said.add(planner.emergency);
      }
    }
    expect(said.size).toBeGreaterThan(0);
    expect([...said].filter(name => name !== 'a light that changed late' && name !== 'a red light')).toEqual([]);
  });

  test('switched on standing just over the line at a red light, it waits there too', () => {
    const network = deafCity('red', 'hongkong'), id = 'lane/0/1/+z/0', time = redFor(network, network.segment(id).light, 12);
    for (const over of [0.3, 1, 1.8]) {
      const { nose, back } = switchOn(network, id, -over, { time, seconds: 10 });
      expect(back).toBeGreaterThan(-0.02);
      expect(nose).toBeLessThan(over + 0.1);
    }
  });

  test('switched on far over the limit it still stops for a red light, if there is room', () => {
    const wrong = [];
    for (const [style, speed] of [['hongkong', 27.8], ['newyork', 27.8], ['newyork', 20]]) {
      for (const id of ['lane/0/1/+z/0', 'lane/1/1/+x/0']) {
        const network = deafCity('fast', style), { length } = network.segment(id);
        for (let time = 5000; time < 5048; time += 3) for (let d = 30; d < length - 4; d += 10) {
          const seen = switchOn(network, id, d, { speed, time, seconds: 8 });
          if (seen.red && d > speed * speed / 12 + speed * 0.4 + 3) wrong.push([style, speed, id, time, d, 'brake', +seen.brake.toFixed(2)].join(' '));
        }
      }
    }
    expect(wrong).toEqual([]);
  });

  test('a car finishing the same turn is ahead, not across', () => {
    // Told by its place alone, a car near the end of a turn might as well be on the way
    // straight over. From an outer lane, 9 to 12m before the end, it was taken for that.
    const phantoms = [];
    let doubtful = 0;
    for (const style of ['hongkong', 'newyork', 'tokyo']) {
      const plan = createCityPlan('watch', style), { network } = city('watch', style), busyFor = createJunctionWatch(network);
      for (const i of [0, 1, 2, 3]) for (const j of [0, 1, 2]) for (const dir of ['+z', '+x']) {
        const { lanes } = dir === '+z' ? plan.streetX(i) : plan.streetZ(j);
        const turns = Array.from({ length: lanes }, (_, k) => network.segment(`lane/${i}/${j}/${dir}/${k}`).next.map(network.segment)).flat().filter(way => way.turn !== 'straight');
        for (const way of turns) for (const p of way.points) {
          const car = { x: p.x + AXLE * Math.sin(p.heading), z: p.z + AXLE * Math.cos(p.heading), heading: p.heading, speed: 5 };
          if (network.nearest(car.x, car.z, car.heading).id !== way.id) doubtful++;
          if (busyFor(way, {}, [car])) phantoms.push(`${style} ${way.id}, ${p.s.toFixed(0)} of ${way.length.toFixed(0)}m`);
        }
      }
    }
    expect(doubtful).toBeGreaterThan(300);
    expect(phantoms).toEqual([]);
  });

  test('someone crossing is in the way for as long as they take', () => {
    const { network } = city('watch', 'hongkong'), busyFor = createJunctionWatch(network);
    const over = network.segment('lane/1/1/+z/0').next.map(network.segment).find(w => w.turn === 'straight'), { points } = network.segment(over.id.replace('+z', '+x'));
    const seconds = speed => busyFor(over, {}, [{ ...points[Math.floor(points.length / 3)], speed }]);
    expect(seconds(10)).toBeGreaterThan(0);
    expect(seconds(5)).toBeCloseTo(seconds(10) * 2, 5);
  });

  test('brakes hard only for an emergency, and names it', () => {
    const base = createCityNetwork(createCityPlan('gap', 'hongkong')), network = { ...base, requestGreen() {}, lightState: () => 'green' };
    const lane = base.segment('lane/0/0/+z/0');
    for (const [ahead, sudden] of [[60, false], [20, true]]) {
      const { car, planner } = begin(network, { ...lane.points[2], speed: 12 });
      const other = { ...car.state, z: car.state.z + ahead, speed: 0 };
      let hardest = 0, last = car.state.speed;
      const said = new Set();
      for (let n = 0; n < 60 * 10; n++) {
        car.step(planner.update(DT, n * DT, car.state, [other]), DT);
        hardest = Math.max(hardest, (last - car.state.speed) / DT);
        last = car.state.speed;
        if (planner.emergency) said.add(planner.emergency);
      }
      expect(car.state.speed).toBeLessThan(0.05);
      expect(other.z - car.state.z).toBeGreaterThan(LENGTH + 0.5);
      expect([...said]).toEqual(sudden ? ['a car in front'] : []);
      if (sudden) expect(hardest).toBeGreaterThan(4); else expect(hardest).toBeLessThan(2.5);
    }
  });

  test('switched off and on while it drives, turns or changes lanes, nothing is felt and the way is kept', () => {
    for (const style of ['hongkong', 'newyork']) {
      const { network } = city(3, style), start = network.start(), at = network.segment(start.id).points[3];
      const { car, planner } = begin(network, at, 3);
      let last = 0, brake = 0, turns = 0, turning = false;
      for (let n = 0; n < 60 * 1200; n++) {
        if (n % (60 * 34) === 0 || (n % 47 === 0 && (/^(Turning (left|right)|Changing lanes)$/.test(planner.reason)))) planner.engage(car.state);
        car.step(planner.update(DT, n * DT, car.state, []), DT);
        brake = Math.max(brake, (last - car.state.speed) / DT);
        last = car.state.speed;
        const now = /^Turning (left|right)$/.test(planner.reason);
        if (now && !turning) turns++;
        turning = now;
      }
      expect(brake, style).toBeLessThan(2.5);
      expect(turns, style).toBeGreaterThan(6);
    }
  });

  test('a new driver takes over in the middle of a turn without a jolt', () => {
    for (const style of ['hongkong', 'newyork']) {
      const { network } = city(4, style), { car, planner } = begin(network, network.segment(network.start().id).points[3], 4);
      let driver = planner, last = 0, brake = 0, taken = 0, since = 0, turning = false;
      for (let n = 0; n < 60 * 600; n++) {
        const now = /^Turning (left|right)$/.test(driver.reason);
        since = now && turning ? since + 1 : 0;
        turning = now;
        if (since === 60 + taken * 25 % 150) { driver = createPlanner(network, { seed: n }); driver.engage(car.state); taken++; }
        car.step(driver.update(DT, n * DT, car.state, []), DT);
        brake = Math.max(brake, (last - car.state.speed) / DT);
        last = car.state.speed;
      }
      expect(taken, style).toBeGreaterThan(5);
      expect(brake, style).toBeLessThan(2.6);
    }
  });

  test.each([1, 0])('held in place while getting back in lane, it says so within 10s (switched on again every second: %s)', again => {
    const plan = createCityPlan('held', 'hongkong'), network = createCityNetwork(plan), street = plan.streetX(0);
    const late = [];
    for (let k = 0; k < 24; k++) {
      const heading = k * Math.PI / 12 + 0.1, held = { ...createCar().state, x: street.centre + street.halfWidth + 2, z: plan.junction(0, 0).z + 40, heading };
      const planner = createPlanner(network, { seed: k });
      planner.engage(held);
      let at = null;
      for (let n = 0; n < 60 * 12 && at === null; n++) {
        if (again && n % 60 === 59) planner.engage(held);
        planner.update(DT, n * DT, held, []);
        if (planner.stuck) at = n * DT;
      }
      if (at === null || at > 10) late.push({ k, at });
      planner.engage({ ...held, x: street.centre }); // moved: a fresh start
      planner.update(DT, 20, { ...held, x: street.centre }, []);
      expect(planner.stuck).toBe(false);
    }
    expect(late).toEqual([]);
  });

  test('slows for bends in a road without junctions or lights, and keeps to its lane', () => {
    // One lane, 1200m, straight and then winding with a radius of about 30m at the tightest.
    const points = [], heading = s => (s < 150 ? 0 : 0.9 * Math.sin((s - 150) / 27) * Math.min(1, (s - 150) / 60));
    let x = 0, z = 0;
    for (let s = 0; s <= 1200; s++) {
      points.push({ x, y: 0, z, heading: heading(s), s });
      x += Math.sin(heading(s + 0.5)); z += Math.cos(heading(s + 0.5));
    }
    const end = points[1200], flat = n => ({ x: end.x + Math.sin(end.heading) * n, y: 0, z: end.z + Math.cos(end.heading) * n, heading: end.heading });
    const straight = (from, length) => Array.from({ length: length + 1 }, (_, n) => ({ ...flat(from + n), s: n }));
    const road = { id: 'road', kind: 'lane', turn: 'straight', length: 1200, limit: 18, beside: { left: null, right: null }, light: null, next: ['gap'], points };
    const gap = { ...road, id: 'gap', kind: 'junction', length: 20, next: ['rest'], points: straight(0, 20) };
    const rest = { ...road, id: 'rest', length: 600, next: ['gap'], points: straight(20, 600) };
    const all = { road, gap, rest };
    const nearest = (px, pz) => {
      let best = Infinity, found;
      for (const seg of [road, gap, rest]) for (const p of seg.points) {
        const dx = px - p.x, dz = pz - p.z, d = dx * dx + dz * dz;
        if (d < best) { best = d; found = { id: seg.id, s: p.s, offset: -(dx * Math.cos(p.heading) - dz * Math.sin(p.heading)) }; }
      }
      return found;
    };
    const network = { segment: id => all[id], nearest, lightState: () => 'green', requestGreen() {}, turnEvery: city('bends', 'hongkong').network.turnEvery };
    const car = createCar(), planner = createPlanner(network, { seed: 1 }), state = car.state;
    car.reset({ ...points[5] });
    planner.engage(state);
    let before = state.heading, was = 0, sideways = 0, brake = 0, offset = 0, slowest = Infinity, fastest = 0, said = false;
    for (let n = 0; n < 60 * 200 && state.z < points[1150].z; n++) {
      car.step(planner.update(DT, n * DT, state, []), DT);
      const spot = nearest(state.x, state.z);
      sideways = Math.max(sideways, Math.abs(state.speed * (state.heading - before) / DT));
      brake = Math.max(brake, (was - state.speed) / DT);
      offset = Math.max(offset, Math.abs(spot.offset));
      if (spot.s < 150) fastest = Math.max(fastest, state.speed); else slowest = Math.min(slowest, state.speed);
      said ||= planner.reason === 'Slowing for a bend';
      before = state.heading; was = state.speed;
    }
    expect(state.z).toBeGreaterThanOrEqual(points[1150].z);
    expect(fastest).toBeGreaterThan(12);
    expect(slowest).toBeGreaterThan(5);
    expect(sideways).toBeLessThan(2.5);
    expect(brake).toBeLessThan(2.5);
    expect(offset).toBeLessThan(0.35);
    expect(said).toBe(true);
  });
});
