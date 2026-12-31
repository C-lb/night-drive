// The roadtrip's counterpart of driving.js: drives through the country and writes down
// everything there is to complain about, from the car's state and the network.

import { createCar, LENGTH } from '../src/drive/car.js';
import { createLand } from '../src/drive/land.js';
import { createPlanner } from '../src/drive/planner.js';
import { createTraffic } from '../src/drive/traffic.js';
import { createTripNetwork } from '../src/drive/tripNetwork.js';
import { createTripPlan } from '../src/drive/tripPlan.js';
import { EMERGENCY, HARD, JOLT, asked, touching, wrap } from './driving.js';

const DT = 1 / 60;
const BEND = 'Slowing for a bend';
const SET_OFF = 20; // seconds to get up to speed in
const FORCED = 3; // m/s²: braking harder than this, right behind us, is our doing

export function tour({ style, seed, minutes, cars = 0, travel = false, each, look = 3 }) {
  const plan = createTripPlan(seed, style, { travel }), network = createTripNetwork(plan), land = createLand(plan);
  const planner = createPlanner(network, { seed }), car = createCar(land.heightAt), { state } = car;
  const from = network.start(), { points } = network.segment(from.id);
  car.reset(points.find(p => p.s >= from.s));
  const traffic = cars ? createTraffic(network, { seed, count: cars }) : null, others = traffic?.cars ?? [];
  planner.engage(state);

  const seen = {
    style, seed, distance: 0, driving: 0, stops: 0, stopped: 0, longestStop: 0, stuck: 0, following: 0, pull: 0, brake: 0, sideways: 0, jerk: 0, sideJerk: 0,
    over: 0, offset: 0, wobble: 0, contacts: 0, strayed: 0, changes: 0, silentChanges: 0, overtaken: 0, forced: 0, turnFast: 0, emptyBlinks: 0, blinkerFlicker: 0,
    lowest: Infinity, turns: [], roads: [], junctions: [], hard: [], jolts: [], plannerMs: 0, slowest: 0, trafficMs: 0, steepest: 0, winding: 0, worst: {},
  };
  const top = (key, value, time) => { if (value > seen[key]) { seen[key] = value; seen.worst[key] = +time.toFixed(1); } };
  const stray = from => { seen.strayed++; seen.worst.strayed ??= `${from.id} to ${seg.id}`; };
  let where = network.nearest(state.x, state.z, state.heading), seg = network.segment(where.id);
  let lastSpeed = 0, lastHeading = state.heading, standing = 0, settled = 0, hard = null, lastTurn = null, over = null;
  let blinker = null, blinkerSince = 0, blinkerOffAt = null, used = false, slowing = null;
  const accel = [], side = [], need = [], speeds = new Map(), ahead = new Set();

  for (let n = 0; n < Math.round(minutes * 60 / DT); n++) {
    const time = n * DT, t0 = performance.now();
    traffic?.update(DT, time, state);
    const t1 = performance.now(), controls = planner.update(DT, time, state, others), took = performance.now() - t1;
    seen.plannerMs += took; seen.trafficMs += t1 - t0; seen.slowest = Math.max(seen.slowest, took);
    const { indicator } = controls, why = planner.reason;
    car.step(controls, DT);
    const now = time + DT, v = state.speed, a = (v - lastSpeed) / DT, turned = wrap(state.heading - lastHeading), s = v * turned / DT;
    lastSpeed = v; lastHeading = state.heading;

    accel.push(a); side.push(s);
    if (accel.length > 13) { accel.shift(); side.shift(); }
    top('pull', a, now); top('brake', -a, now); top('sideways', Math.abs(s), now);
    if (accel.length === 13) {
      const jerk = Math.abs(accel[12] - accel[0]) / 0.2;
      top('jerk', jerk, now);
      if (jerk > JOLT) seen.jolts.push({ t: +now.toFixed(2), jerk });
      top('sideJerk', Math.abs(side[12] - side[0]) / 0.2, now);
    }
    need.push(others.length ? asked(state, others, seg, where, network, now) : { rate: 0 });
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
    if (now > SET_OFF && v < seen.lowest) { seen.lowest = v; seen.worst.lowest = +now.toFixed(1); }
    if (v > 0.3) { seen.driving += DT; if (standing > 0.5) seen.stops++; standing = 0; } else { standing += DT; seen.stopped += DT; top('longestStop', standing, now); }
    if (planner.stuck) seen.stuck++;
    if (why === 'Keeping a gap') seen.following += DT;

    if (indicator !== blinker) {
      if (blinker) { // over: it has to have been for something
        blinkerOffAt = now;
        if (!used) { seen.emptyBlinks++; seen.worst.emptyBlinks ??= +now.toFixed(1); }
        if (lastTurn && lastTurn.off === undefined && lastTurn.turn === blinker) lastTurn.off = Math.max(0, now - lastTurn.end);
      }
      if (indicator && now - (blinkerOffAt ?? -9) < 0.5) seen.blinkerFlicker++;
      blinker = indicator; blinkerSince = now; used = false;
    }

    if (n % look === 0) {
      const before = seg;
      where = network.nearest(state.x, state.z, state.heading);
      seg = network.segment(where.id);
      if (seg.id !== before.id) {
        if (before.kind === 'lane' && seg.kind === 'junction') {
          if (!before.next.includes(seg.id)) stray(before);
          seen.junctions.push(now);
          over = { from: before, start: now, indicator: blinkerSince < now ? indicator : null, fastest: v, notice: slowing ? slowing.on : null, why: slowing?.why };
        } else if (before.kind === 'junction' && seg.kind === 'junction') { // ways over a junction overlap: which it was shows at the end
          if (before.id.split('/').slice(0, 4).join() !== seg.id.split('/').slice(0, 4).join()) stray(before);
        } else if (before.kind === 'junction') {
          const way = over?.from.next.map(network.segment).find(w => w.next[0] === seg.id);
          if (!way) { if (over) stray(before); }
          else {
            top('turnFast', over.fastest - way.limit, now);
            if (way.turn !== 'straight') { used = true; seen.turns.push(lastTurn = { ...over, turn: way.turn, signalled: over.indicator === way.turn, stem: over.from.sign !== null, end: now }); }
          }
          over = null; settled = now + 6;
        } else if (before.next.includes(seg.id)) { // on along the road
        } else if (before.beside.left === seg.id || before.beside.right === seg.id) {
          seen.changes++;
          used = true;
          if (indicator !== (before.beside.left === seg.id ? 'left' : 'right') || now - blinkerSince < 1.9) seen.silentChanges++;
        } else if (before.merges && seg.merges) { // two lanes that have nearly become one
        } else stray(before);
        if (seg.kind === 'lane' && seg.road !== seen.roads.at(-1)?.id) { seen.roads.push({ id: seg.road, t: now }); slowing = null; }
      }
      if (seg.kind === 'lane') {
        if (planner.reason !== 'Changing lanes') { if (now > settled && !seg.merges) top('offset', Math.abs(where.offset), now); } else settled = now + 3;
        top('over', v - Math.max(seg.limit, before.id === seg.id ? 0 : before.limit), now);
        const p = network.segment(where.id).points, i = Math.min(p.length - 1, Math.round(where.s / seg.length * (p.length - 1)));
        // On a straight it runs straight.
        if (now > settled && !seg.merges && i > 6 && i < p.length - 7 && [-6, -3, 3, 6].every(k => Math.abs(wrap(p[i + k].heading - p[i].heading)) < 1e-5)) top('wobble', Math.abs(wrap(state.heading - p[i].heading)) * 180 / Math.PI, now);
        if (seg.limit < plan.road(seg.road).style.limit.straight / 3.6 - 0.1) seen.winding += v * DT * look;
        if (seg.approach && !slowing && where.s > 30 && a < -0.6 && why !== BEND && plannedTurn(planner)) slowing = { on: blinker ? now - blinkerSince : 0, why, at: now };
      } else if (over) over.fastest = Math.max(over.fastest, v);
      if (slowing && now - slowing.at < 0.6 && why !== slowing.why) slowing.why = why;
      if (slowing?.why === BEND) slowing = null; // that was for the road, not for the turn
      const e = 2, tilt = Math.abs(land.heightAt(state.x + e * Math.sin(state.heading), state.z + e * Math.cos(state.heading)) - state.y) / e;
      top('steepest', tilt, now);
      for (const o of others) {
        if (touching(state, o)) { seen.contacts++; seen.worst.contacts ??= +now.toFixed(2); }
        const dx = o.x - state.x, dz = o.z - state.z, along = dx * Math.sin(state.heading) + dz * Math.cos(state.heading), near = dx * dx + dz * dz < 80 * 80;
        const was = speeds.get(o);
        if (near && was !== undefined && (was - o.speed) / (DT * look) > FORCED && (was - o.speed) < 2 && along < 0 && Math.cos(o.heading - state.heading) > 0) { seen.forced++; seen.worst.forced ??= +now.toFixed(1); }
        speeds.set(o, o.speed);
        // Overtaken: ahead of us in our direction, then behind.
        if (near && Math.cos(o.heading - state.heading) > 0.9) {
          if (along > LENGTH) ahead.add(o); else if (along < -LENGTH && ahead.delete(o)) { seen.overtaken++; }
        } else ahead.delete(o);
      }
    }
    each?.({ n, time: now, state, controls, planner, where, seg, a, s, others, network, plan, land, seen });
  }
  const frames = Math.round(minutes * 60 / DT);
  seen.plannerMs /= frames; seen.trafficMs /= frames;
  const noticed = seen.turns.filter(t => t.notice !== null && t.why !== 'Keeping a gap').map(t => t.notice), { turns } = seen;
  Object.assign(seen, {
    leastNotice: Math.min(...noticed), unsignalled: turns.filter(t => !t.signalled).length, slowestOff: Math.max(0, ...turns.map(t => t.off ?? 0)),
    between: seen.junctions.slice(1).map((t, n) => t - seen.junctions[n]), sinceJunction: minutes * 60 - (seen.junctions.at(-1) ?? 0),
    again: seen.roads.filter((r, n) => seen.roads.slice(0, n).some(q => q.id === r.id)).length, kept: { ...land.kept(), segments: network.cached() },
  });
  return seen;
}
const plannedTurn = planner => planner.nextTurn && planner.nextTurn.distance < 380;
