import { describe, expect, it } from 'vitest';
import { createCar } from '../src/drive/car.js';
import { createCityPlan } from '../src/drive/cityPlan.js';
import { makeRng } from '../src/drive/rng.js';
import { boxAt, isClear, solidOf } from '../src/game/hits.js';
import { createSession } from '../src/game/session.js';
import { wholePiece } from '../src/render/city/block.js';
import { lookOf } from '../src/render/city/looks/index.js';
import { createSolids } from '../src/render/solids.js';

const DT = 1 / 120, plan = createCityPlan('1', 'hongkong'), look = lookOf('hongkong');

// What really stands in the streets, built as the car gets there
function realSolids() {
  const shown = new Map(), pieces = new Map(), near = createSolids(plan, look, shown);
  let at = '';
  return (x, z) => {
    const { i, j } = plan.blockAt(x, z);
    if (at !== `${i},${j}`) {
      at = `${i},${j}`;
      shown.clear();
      for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) {
        const key = `${a},${b}`;
        if (!pieces.has(key)) { const { posts, cars } = wholePiece(plan, a, b, look); pieces.set(key, { made: { ...plan.junction(a, b), posts, cars } }); }
        shown.set(key, pieces.get(key));
      }
    }
    return near(x, z);
  };
}
const solids = realSolids();
const run = (session, seconds, input) => { for (let t = 0; t < seconds; t += DT) session.step(DT, input); };
// Hands the car to FSD in that place, and returns what that added to the counts.
function handOver(session, place, seconds) {
  session.setFsd(false);
  session.put(place);
  const before = { ...session.counts };
  session.setFsd(true);
  run(session, seconds);
  return Object.fromEntries(Object.entries(session.counts).map(([k, v]) => [k, v - before[k]]));
}

describe('FSD with something solid about', () => {
  it('at 60 km/h and off its lane, hits nothing that full braking could stop short of', () => {
    const session = createSession({ plan, seed: '1', solidsNear: solids }), rng = makeRng('ahead');
    // Braking with the wheel straight
    const stops = place => {
      const car = createCar();
      car.reset(place);
      while (car.state.speed > 0) { car.step({ throttle: 0, brake: 1, steer: 0, reverse: false }, DT); if (!isClear(car.state, solids(car.state.x, car.state.z))) return false; }
      return true;
    };
    let tried = 0, braked = 0;
    for (let k = 0; k < 400 && tried < 30; k++) {
      const spot = session.network.nearest((rng() - 0.5) * 400, (rng() - 0.5) * 400, Math.floor(rng() * 4) * Math.PI / 2), seg = session.network.segment(spot.id);
      if (seg.kind !== 'lane') continue;
      const p = seg.points[Math.floor(seg.points.length * (0.2 + 0.4 * rng()))], heading = p.heading + (rng() < 0.5 ? -1 : 1) * (0.08 + 0.25 * rng());
      const at = m => ({ x: p.x + Math.sin(heading) * m, z: p.z + Math.cos(heading) * m, heading, speed: 16.7 });
      let free = 0;
      while (free < 60 && isClear(at(free), solids(at(free).x, at(free).z))) free += 0.5;
      const place = at(free - 20 - 5 * rng());
      if (free < 25 || free === 60 || !isClear(place, solids(place.x, place.z)) || !stops(place)) continue;
      tried++;
      const { fsdHits, guarded } = handOver(session, place, 10);
      expect(fsdHits, JSON.stringify(place)).toBe(0);
      braked += guarded > 0;
    }
    expect(tried).toBe(30);
    expect(braked).toBeGreaterThan(3); // or this tried nothing
  });
  it('from a pavement drives off, or is put in the lane, without touching anything', () => {
    const session = createSession({ plan, seed: '1', solidsNear: solids }), rng = makeRng('pavement');
    let tried = 0, puts = 0;
    for (let k = 0; k < 300 && tried < 40; k++) {
      const b = plan.block(Math.floor(rng() * 3) - 1, Math.floor(rng() * 3) - 1), place = { x: b.x0 - 3 + rng() * 4, z: b.z0 + (b.z1 - b.z0) * rng(), heading: rng() * 2 * Math.PI };
      if (!isClear(place, solids(place.x, place.z))) continue;
      tried++;
      const made = handOver(session, place, 25);
      expect(made.fsdHits, JSON.stringify(place)).toBe(0);
      expect(made.metres, JSON.stringify(place)).toBeGreaterThan(5);
      puts += made.puts;
    }
    expect(tried).toBe(40);
    expect(puts).toBeGreaterThan(3);
  });
  it('on a pavement right before a wall, is in the lane at once', () => {
    const wall = [], session = createSession({ plan, seed: '1', solidsNear: () => wall }), { state } = session, place = { x: state.x + 6, z: state.z + 20, heading: Math.PI / 2 };
    wall.push(solidOf([[place.x + 5, place.z - 30], [place.x + 40, place.z - 30], [place.x + 40, place.z + 30], [place.x + 5, place.z + 30]]));
    session.setFsd(false);
    session.put(place);
    session.setFsd(true);
    expect(session.counts.puts).toBe(1);
    expect(Math.abs(session.network.nearest(state.x, state.z, state.heading).offset)).toBeLessThan(0.05);
  });
  it('never brakes for nothing in normal driving, or when it is handed the car there', () => {
    const session = createSession({ plan, seed: '1', solidsNear: solids });
    for (let n = 0; n < 40; n++) {
      run(session, 5);
      session.setFsd(false);
      run(session, 0.5, { throttle: 0.3, brake: 0, steer: session.controls.steer });
      session.setFsd(true);
    }
    expect(session.counts).toMatchObject({ guarded: 0, puts: 0, fsdHits: 0 });
    expect(session.counts.metres).toBeGreaterThan(1000);
  });
});

describe('once it brakes for something', () => {
  it('goes on until it stands or is past, and counts that as one try', () => {
    const session = createSession({ plan, seed: '1', solidsNear: solids }), rng = makeRng('once'), { state } = session;
    let stops = 0;
    for (let k = 0; k < 600 && stops < 25; k++) {
      const spot = session.network.nearest((rng() - 0.5) * 400, (rng() - 0.5) * 400, Math.floor(rng() * 4) * Math.PI / 2), seg = session.network.segment(spot.id);
      if (seg.kind !== 'lane') continue;
      const p = seg.points[Math.floor(seg.points.length * (0.2 + 0.4 * rng()))], place = { x: p.x, z: p.z, heading: p.heading + (rng() < 0.5 ? -1 : 1) * (0.1 + 0.3 * rng()), speed: 10 + 18 * rng() };
      if (!isClear(place, solids(place.x, place.z))) continue;
      session.setFsd(false); session.put(place); session.setFsd(true);
      let from = null, puts = session.counts.puts;
      for (let t = 0; t < 8 && session.counts.puts === puts; t += DT) {
        const was = session.reason;
        session.step(DT);
        if (session.reason === was || session.counts.puts !== puts) continue;
        if (session.reason === 'Stopping for something in the way') { from = session.time; stops++; }
        else if (was === 'Stopping for something in the way') { expect(Math.abs(state.speed) < 0.1 || session.time - from > 0.24, `${k}: ${session.time - from} s, ${state.speed} m/s`).toBe(true); from = null; }
      }
    }
    expect(stops).toBeGreaterThanOrEqual(25);
  });
});

describe('FSD on its way back to a lane, with another car about', () => {
  // Out of the lane, or pointing across it, with a car that keeps its speed whatever happens
  function meeting(speed, { ahead, left, turn, off = 0.35, out = 0 }) {
    const session = createSession({ plan, seed: '1', makeTraffic: () => ({ cars: [other], update(dt) { other.x += Math.sin(other.heading) * other.speed * dt; other.z += Math.cos(other.heading) * other.speed * dt; } }) }), { state } = session;
    const other = { x: 1e4, z: 1e4, heading: 0, speed, steer: 0 };
    session.setStreets('light');
    session.setFsd(false);
    session.put({ x: state.x + Math.cos(state.heading) * out, z: state.z - Math.sin(state.heading) * out, heading: state.heading + off, speed: 14 });
    const sin = Math.sin(state.heading), cos = Math.cos(state.heading);
    Object.assign(other, { x: state.x + sin * ahead + cos * left, z: state.z + cos * ahead - sin * left, heading: state.heading + turn });
    session.setFsd(true);
    return session;
  }
  it.each([
    ['one that stands across its way', 0, { ahead: 20, left: 0, turn: Math.PI / 2 }],
    ['one that crosses', 5, { ahead: 22, left: 12, turn: -Math.PI / 2 }],
    ['one that comes towards it', 5, { ahead: 30, left: -1, turn: Math.PI, off: 0, out: 4 }],
  ])('doesn’t run into %s', (_, speed, how) => {
    const session = meeting(speed, how);
    for (let t = 0; t < 5; t += DT) { session.step(DT); expect(session.counts.fsdHits, `after ${t} s at ${session.state.speed} m/s`).toBe(0); }
    expect(session.counts.guarded + session.counts.puts).toBeGreaterThan(0);
  });
});

describe('FSD that closes in fast on a car in front', () => {
  it.each([[5.5, 2, 68], [3, 1, 71]])('stops behind it: it goes at %s m/s, brakes with %s m/s² and is %s m ahead', (speed, rate, ahead) => {
    const other = { x: 1e4, z: 1e4, heading: 0, speed, steer: 0 };
    const session = createSession({ plan, seed: '1', makeTraffic: () => ({ cars: [other], update(dt) {
      other.speed = Math.max(0, other.speed - rate * dt);
      other.x += Math.sin(other.heading) * other.speed * dt;
      other.z += Math.cos(other.heading) * other.speed * dt;
    } }) }), { x, z, heading } = session.state;
    session.setStreets('light');
    session.setFsd(false);
    session.put({ x, z, heading, speed: 100 / 3.6 });
    Object.assign(other, { x: x + Math.sin(heading) * ahead, z: z + Math.cos(heading) * ahead, heading });
    session.setFsd(true);
    run(session, 12);
    expect(session.counts.fsdHits).toBe(0);
    expect(session.counts.puts).toBe(0);
  });
});

describe('another car that drives into this one', () => {
  function rammed(speed) {
    const session = createSession({ plan, seed: '1', makeTraffic: () => ({ cars: [other], update(dt) { other.x += other.speed * dt; } }) }), { state } = session;
    const other = { x: state.x - 8, z: state.z, heading: Math.PI / 2, speed };
    session.setFsd(false);
    session.setStreets('light');
    return session;
  }
  it.each([8, 1])('at %s m/s is one hit, and doesn’t push it along', speed => {
    const session = rammed(speed), { x } = session.state;
    run(session, 6 / speed);
    expect(session.counts.handHits).toBe(1);
    expect(session.state.x).toBe(x);
  });
  it('is none when it stops short', () => {
    const session = rammed(1);
    run(session, 2);
    expect(session.counts.handHits).toBe(0);
  });
  it('is not what something is that was there all along', () => {
    const { x, z } = createSession({ plan, seed: '1' }).state, session = createSession({ plan, seed: '1', solidsNear: () => [boxAt(x, z + 2, 0, 1, 1)] });
    session.setFsd(false);
    run(session, 1);
    expect(session.counts.handHits).toBe(0);
  });
});
