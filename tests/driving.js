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

export const HARD = 2.5;      // m/s²: braking a passenger minds
export const EMERGENCY = 1.6; // m/s²: steady braking asked for from outside that can end in more than HARD, late as it always starts
const CRAWL = 3;       // m/s
export const JOLT = 3.5;      // m/s³: a change of speed sudden enough to be felt

// Metres to the bumper of the nearest car in front, in the lane or just about.
export function aheadOf(state, others) {
  const sin = Math.sin(state.heading), cos = Math.cos(state.heading);
  let gap = Infinity;
  for (const o of others) {
    const dx = o.x - state.x, dz = o.z - state.z, along = dx * sin + dz * cos;
    if (along > 0 && along < 90 && Math.abs(dx * cos - dz * sin) < 1.6) gap = Math.min(gap, along - LENGTH);
  }
  return gap;
}

// The steady braking the world asks for now, and what for: a car in front that is
// slower, or a light that has just changed. A light that has long been red doesn't
// count, nor does one that could be seen coming.
export function asked(state, others, seg, where, network, now) {
  const sin = Math.sin(state.heading), cos = Math.cos(state.heading), v = state.speed;
  let most = { rate: 0, cause: null };
  for (const o of others) {
    const dx = o.x - state.x, dz = o.z - state.z, along = dx * sin + dz * cos, left = dx * cos - dz * sin;
    const turn = Math.cos(o.heading - state.heading), side = Math.abs(Math.sin(o.heading - state.heading));
    if (along < 0 || along > 60 || Math.abs(left) > (WIDTH + WIDTH * Math.abs(turn) + LENGTH * side) / 2 + 0.3) continue;
    const theirs = Math.max(0, o.speed * turn), gap = along - (LENGTH + LENGTH * Math.abs(turn) + WIDTH * side) / 2;
    const rate = v > theirs ? (v - theirs) ** 2 / (2 * Math.max(0.5, gap - 1.5)) : 0;
    if (rate > most.rate) most = { rate, cause: side > 0.5 ? 'a car across the way' : 'a car in front' };
  }
  const room = seg.length - where.s - LENGTH / 2;
  if (seg.light && room > 0 && network.lightState(seg.light, now) !== 'green' && network.lightState(seg.light, now - 1) === 'green') {
    const rate = v * v / (2 * Math.max(0.5, room));
    if (rate > most.rate) most = { rate, cause: 'a light that has just changed' };
  }
  return most;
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
    turns: [], turnFast: 0, blinkerFlicker: 0, emptyBlinks: 0, plannerMs: 0, trafficMs: 0, junctionBlocked: 0, sameWay: 0, lost: 0, hard: [], jolts: [], worst: {},
  };
  const top = (key, value, time) => { if (value > seen[key]) { seen[key] = value; seen.worst[key] = +time.toFixed(1); } };
  let where = network.nearest(state.x, state.z, state.heading), seg = network.segment(where.id);
  let lastSpeed = 0, lastHeading = state.heading, standing = 0, driving = 0;
  let accel = [], side = [], settled = 0;
  let blinker = null, blinkerSince = 0, slowingAt = null, over = null, laneAt = 0, blinkerOffAt = null, lastTurn = null;
  let crossed = null;
  const inJunction = new Map();
  let blinkerFrom = null;
  const visits = [];              // the stretches of street driven, one way each: {t, key}
  let onStretch = null, sameWay = 0;
  let top10 = [], blinkerOn = null; // speeds while nothing but a turn could be the reason to slow; the last blinker
  let need = [], hard = null;     // braking the world asked for lately; the hard braking going on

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
      const jerk = Math.abs(accel[12] - accel[0]) / 0.2;
      top('jerk', jerk, now);
      if (jerk > JOLT) seen.jolts.push({ t: +now.toFixed(2), jerk });
      top('sideJerk', Math.abs(side[12] - side[0]) / 0.2, now);
    }
    // Hard braking, and whether anything outside the car called for it.
    need.push(others.length || seg.light ? asked(state, others, seg, where, network, now) : { rate: 0 });
    if (need.length > 90) need.shift();
    if (-a > HARD) {
      if (!hard) seen.hard.push(hard = { t: +now.toFixed(2), brake: 0, needed: 0, cause: null, said: null });
      hard.brake = Math.max(hard.brake, -a);
      const worst = need.reduce((x, y) => (y.rate > x.rate ? y : x));
      if (worst.rate > EMERGENCY && worst.rate > hard.needed) { hard.cause = worst.cause; hard.needed = worst.rate; }
      hard.said ??= planner.emergency;
    } else if (a > -0.2) hard = null;
    if (hard) hard.end = +now.toFixed(2);
    seen.distance += v * DT;
    if (Math.abs(v) > 0.3) {
      if (!(v < CRAWL && aheadOf(state, others) < 12)) driving += DT; // creeping in a queue is waiting
      if (standing > 0.5) seen.stops++;
      standing = 0;
    } else { standing += DT; seen.stopped += DT; top('longestStop', standing, now); }
    if (planner.stuck) seen.stuck++;
    lastSpeed = v; lastHeading = state.heading;

    // The blinker
    if (indicator !== blinker) {
      if (blinker && !indicator) blinkerOffAt = now;
      // It has to be followed by a turn or a change of lanes.
      const lane = seg.id.split('/').at(-1), way = Math.round(state.heading / (Math.PI / 2));
      if (blinker && blinkerFrom.lane === lane && Math.abs(Math.sin((blinkerFrom.way - way) * Math.PI / 2)) < 0.5) { seen.emptyBlinks++; seen.worst.emptyBlinks ??= +now.toFixed(1); }
      if (indicator) blinkerFrom = { lane, way };
      if (indicator && now - (blinkerOffAt ?? -9) < 0.5) seen.blinkerFlicker++;
      blinker = indicator; blinkerSince = now;
      if (indicator) blinkerOn = { side: indicator, t: now, lost: top10.length ? Math.max(...top10) - v : 0 };
    }
    // Speed lost for no reason that shows, before a blinker explains it. The words lag
    // the pedals a little, so whatever else slowed it wipes the slate.
    if (/light|gap|lanes|bend|clear|^Turning (left|right)$/.test(why) || (others.length && aheadOf(state, others) < 40)) top10 = [];
    else { top10.push(v); if (top10.length > 600) top10.shift(); }

    if (n % look === 0) {
      const before = seg, beforeId = where.id;
      where = network.nearest(state.x, state.z, state.heading);
      if (seg.kind === 'junction' || where.id !== beforeId) {
        const key = where.id.split('/').slice(1, 4).join('/');
        if (network.segment(where.id).kind === 'lane' && key !== onStretch) visits.push({ t: now, key: onStretch = key });
      }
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
            seen.turns.push(lastTurn = { ...over, turn, signalled: over.indicator === turn, lost: blinkerOn?.side === turn ? blinkerOn.lost : 0, end: now, driveEnd: driving });
            top('turnFast', over.fastest - way.limit, now);
            settled = now + 5;
            sameWay = turn === seen.turns.at(-2)?.turn ? sameWay + 1 : 1;
            top('sameWay', sameWay, now);
            top('lost', lastTurn.lost, now);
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
  seen.stretches = visits.length;
  seen.repeats = visits.filter((v, n) => visits.some((w, m) => m < n && w.key === v.key && v.t - w.t < 600)).length;
  const gaps = seen.turns.map(t => t.sinceLast).filter(g => g !== null), full = seen.turns.map(t => t.startToStart).filter(g => g !== null);
  Object.assign(seen, {
    shortestGap: Math.min(...gaps), longestGap: Math.max(...gaps), longestCycle: Math.max(...full), sinceTurn: driving - (lastTurn?.driveEnd ?? 0),
    leastNotice: Math.min(...seen.turns.filter(t => t.notice !== null && t.why !== 'Keeping a gap').map(t => t.notice)),
    unsignalled: seen.turns.filter(t => !t.signalled).length,
    slowestOff: Math.max(...seen.turns.map(t => t.off ?? 0)),
  });
  return seen;
}
