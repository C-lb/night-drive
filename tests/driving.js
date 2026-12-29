// Drives a simulated city and writes down everything a passenger, a policeman
// or a tester might complain about. It judges from the car's state and the
// network, not from what the planner says it is doing, except where noted.

import { createCar, LENGTH, WIDTH } from '../src/drive/car.js';
import { createCityNetwork } from '../src/drive/cityNetwork.js';
import { createCityPlan } from '../src/drive/cityPlan.js';
import { createPlanner } from '../src/drive/planner.js';

export const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const DT = 1 / 60;

// Whether two cars touch: rectangles, by separating axes.
export function touching(a, b) {
  const dx = b.x - a.x, dz = b.z - a.z;
  if (dx * dx + dz * dz > (LENGTH + 1) ** 2) return false;
  for (const [p, q] of [[a, b], [b, a]]) {
    const s = Math.sin(p.heading), c = Math.cos(p.heading), turn = q.heading - p.heading;
    const cos = Math.abs(Math.cos(turn)), sin = Math.abs(Math.sin(turn));
    if (Math.abs(dx * s + dz * c) > (LENGTH + LENGTH * cos + WIDTH * sin) / 2) return false;
    if (Math.abs(dx * c - dz * s) > (WIDTH + LENGTH * sin + WIDTH * cos) / 2) return false;
  }
  return true;
}

const parse = id => { const [kind, i, j, dir, a, b] = id.split('/'); return { kind, i, j, dir, a, b }; };

export function drive({ style, seed, minutes, cars = 0, createTraffic, each, look = 3 }) {
  const network = createCityNetwork(createCityPlan(seed, style));
  const planner = createPlanner(network, { seed });
  const car = createCar(), state = car.state;
  const from = network.start(), p0 = network.segment(from.id).points[Math.round(from.s / 2)];
  car.reset(p0);
  const traffic = cars ? createTraffic(network, { seed, count: cars }) : null;
  const others = traffic ? traffic.cars : [];
  planner.engage(state);

  const seen = {
    style, seed, frames: 0, distance: 0, stops: 0, stopped: 0, longestStop: 0, stuck: 0,
    pull: 0, brake: 0, sideways: 0, jerk: 0, sideJerk: 0, over: 0, offset: 0, wobble: 0,
    red: 0, contacts: 0, strayed: 0, changes: 0, silentChanges: 0,
    turns: [], turnFast: 0, blinkerFlicker: 0, plannerMs: 0, trafficMs: 0, junctionBlocked: 0, worst: {},
  };
  const top = (key, value, time) => { if (value > seen[key]) { seen[key] = value; seen.worst[key] = +time.toFixed(1); } };
  let where = network.nearest(state.x, state.z, state.heading), seg = network.segment(where.id);
  let lastSpeed = 0, lastHeading = state.heading, standing = 0, driving = 0;
  let accel = [], side = [], settled = 0;
  let blinker = null, blinkerSince = 0, slowingAt = null, over = null, laneAt = 0, blinkerOffAt = null, lastTurn = null;
  let crossed = null;
  const inJunction = new Map();

  const frames = Math.round(minutes * 60 / DT);
  for (let n = 0; n < frames; n++) {
    const time = n * DT;
    let t0 = performance.now();
    if (traffic) traffic.update(DT, time, state);
    let t1 = performance.now();
    const controls = planner.update(DT, time, state, others);
    seen.plannerMs += performance.now() - t1; seen.trafficMs += t1 - t0;
    const { brake, indicator } = controls, why = planner.reason;
    car.step(controls, DT);
    const now = time + DT, v = state.speed;

    // Comfort
    const a = (v - lastSpeed) / DT, turned = wrap(state.heading - lastHeading), s = v * turned / DT;
    accel.push(a); side.push(s);
    if (accel.length > 13) { accel.shift(); side.shift(); }
    top('pull', a, now); top('brake', -a, now); top('sideways', Math.abs(s), now);
    if (accel.length === 13) {
      top('jerk', Math.abs(accel[12] - accel[0]) / 0.2, now);
      top('sideJerk', Math.abs(side[12] - side[0]) / 0.2, now);
    }
    seen.distance += v * DT;
    if (Math.abs(v) > 0.3) {
      driving += DT;
      if (standing > 0.5) seen.stops++;
      standing = 0;
    } else { standing += DT; seen.stopped += DT; top('longestStop', standing, now); }
    if (planner.stuck) seen.stuck++;
    lastSpeed = v; lastHeading = state.heading;

    // The blinker
    if (indicator !== blinker) {
      if (blinker && !indicator) blinkerOffAt = now;
      if (indicator && now - (blinkerOffAt ?? -9) < 0.5) seen.blinkerFlicker++;
      blinker = indicator; blinkerSince = now;
    }

    if (n % look === 0) {
      const before = seg, beforeId = where.id;
      where = network.nearest(state.x, state.z, state.heading);
      if (where.id !== beforeId) {
        seg = network.segment(where.id);
        const was = parse(beforeId), is = parse(where.id);
        if (before.kind === 'lane' && seg.kind === 'lane') { // same street, another lane
          seen.changes++;
          const left = before.beside.left === seg.id, right = before.beside.right === seg.id;
          if (!left && !right) seen.strayed++;
          else if (indicator !== (left ? 'left' : 'right') || now - blinkerSince < 1.9) seen.silentChanges++;
        }
        if (seg.kind === 'junction' && before.kind === 'lane') {
          over = {
            start: now, driveStart: driving, dir: was.dir, indicator, laneAt, fastest: v,
            sinceLast: lastTurn ? driving - lastTurn.driveEnd : null, startToStart: lastTurn ? driving - lastTurn.driveStart : null,
            notice: slowingAt ? slowingAt.on : null, why: slowingAt?.why, id: beforeId,
          };
        }
        if (seg.kind === 'lane' && was.kind === 'cross') {
          laneAt = now; slowingAt = null;
          if (over && over.dir !== is.dir) { // which way it went is only sure now
            const left = seg.points[0].heading - network.segment(over.id).points[0].heading;
            const turn = Math.sin(left) > 0 ? 'left' : 'right';
            const way = network.segment(network.segment(over.id).next.find(id => network.segment(id).turn === turn));
            seen.turns.push(lastTurn = { ...over, turn, signalled: over.indicator === turn, end: now, driveEnd: driving });
            top('turnFast', over.fastest - way.limit, now);
            settled = now + 5;
          }
          over = null;
        }
      }
      // Over the line, by the front bumper and by the middle
      if (seg.kind === 'lane') {
        if (where.s + LENGTH / 2 > seg.length && crossed !== seg.id && v > 0.05) {
          crossed = seg.id;
          if (network.lightState(seg.light, now) === 'red') { seen.red++; seen.worst.red = now; }
        }
        top('over', v - seg.limit, now);
        if (why !== 'Changing lanes') top('offset', Math.abs(where.offset), now);
        else settled = now + 5;
        if (now > settled && where.s > 1 && where.s < seg.length - 1) {
          top('wobble', Math.abs(wrap(state.heading - seg.points[0].heading)) * 180 / Math.PI, now);
        }
      } else if (over) over.fastest = Math.max(over.fastest, v);
      if (traffic) {
        for (const o of others) if (touching(state, o)) { seen.contacts++; seen.worst.contacts ??= +now.toFixed(2); }
        // How long any car, ours included, sits on a junction.
        if (n % 30 === 0) for (const o of [state, ...others]) {
          const spot = network.nearest(o.x, o.z, o.heading), on = network.segment(spot.id).kind === 'junction';
          const since = inJunction.get(o);
          if (!on || since?.id.split('/').slice(1, 3).join() !== spot.id.split('/').slice(1, 3).join()) inJunction.set(o, on ? { id: spot.id, at: now } : undefined);
          else top('junctionBlocked', now - since.at, now);
        }
      }
    }
    // The first real slowing on the way to the next junction, and how long the blinker had been on.
    if (!slowingAt && seg.kind === 'lane' && now > laneAt && (a < -0.6 || brake > 0.03) && v > 1) {
      slowingAt = { on: blinker ? now - blinkerSince : 0, why, at: now };
    }
    if (slowingAt && now - slowingAt.at < 0.6 && why === 'Keeping a gap') slowingAt.why = why; // the display lags a little
    if (lastTurn && lastTurn.off === undefined) {
      if (!blinker || blinker !== lastTurn.turn || blinkerSince > lastTurn.start) lastTurn.off = Math.max(0, (blinkerOffAt ?? now) - lastTurn.end);
      else if (now - lastTurn.end > 5) lastTurn.off = 5;
    }
    seen.frames++;
    each?.({ time: now, state, controls, planner, where, seg, a, s, others, network });
  }
  seen.plannerMs /= seen.frames; seen.trafficMs /= seen.frames;
  seen.driving = driving;
  const gaps = seen.turns.map(t => t.sinceLast).filter(g => g !== null), full = seen.turns.map(t => t.startToStart).filter(g => g !== null);
  Object.assign(seen, {
    shortestGap: Math.min(...gaps), longestGap: Math.max(...gaps), longestCycle: Math.max(...full), sinceTurn: driving - (lastTurn?.driveEnd ?? 0),
    leastNotice: Math.min(...seen.turns.filter(t => t.notice !== null && t.why !== 'Keeping a gap').map(t => t.notice)),
    unsignalled: seen.turns.filter(t => !t.signalled).length,
    slowestOff: Math.max(...seen.turns.map(t => t.off ?? 0)),
  });
  return seen;
}
