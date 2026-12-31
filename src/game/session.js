// One drive: the car, who is driving it, the other cars, the lights and the clock.
//
//   step(dt, input)   input: {throttle, brake, steer, presses?} from a person, as in input.js
//   onEvent(name)     'fsd', 'hand', 'hit' and 'moved', which is being put somewhere else.
//                     Its value is true if that was not asked for
//
// A person takes over by steering or braking, or with setFsd(false). The lights turn green for
// them too, so that FSD needn't wait at one when it gets the car back.

import { createCar, LENGTH } from '../drive/car.js';
import { createCityNetwork } from '../drive/cityNetwork.js';
import { spaceBetween } from '../drive/lookout.js';
import { ASK_EVERY, askByHand, SLOW } from '../drive/greenWave.js';
import { createPlanner } from '../drive/planner.js';
import { createTraffic } from '../drive/traffic.js';
import { createGuard } from './guard.js';
import { carBox, isClear, meet } from './hits.js';
import { createStalk } from './stalk.js';
import { createTakeover } from './takeover.js';

export const LIGHT_TRAFFIC = 24; // cars
const NONE = Object.freeze({ throttle: 0, brake: 0, steer: 0 });
const PRESSING = 2;             // seconds FSD may push at the same thing. It can't see walls
const NEAR = 9;                 // metres within which another car can be touched before the next step
const AGAIN = 0.6;              // seconds without touching anything before the next hit counts
const ROOM = 2;                 // metres to other cars where the car is put back
const OFF_ROAD = 2.5;           // metres from the middle of the nearest lane, whichever way that goes
const LOOK = 0.25, SETTLED = 1; // seconds between looks at the road, and in its lane before it is back in it
const HARD = 0.4;               // brake: while FSD needs more than this, it isn't settled yet
const TIGHT = 1;                // metres: nor with another car nearer than this. FSD keeps 3 to one in front
const ALONG = Math.cos(0.055);   // and it goes the way the lane does, and not slowly across it
const START_OF_LANE = 6, END_OF_LANE = 16; // metres to keep from a lane's ends then

// solidsNear(x, z): what stands still there and can be hit, as in hits.js
export function createSession({ plan, seed, solidsNear = () => [], onEvent = () => {}, makeTraffic = createTraffic }) {
  const car = createCar(), { state } = car, old = {}, stalk = createStalk();
  let network, planner, traffic = null, streets = 'empty', time = 0;
  let fsd = true, holding = false, limit = 0, sinceLook = 0, inLane = true, reversing = false;
  const takeover = createTakeover();
  let sinceHit = Infinity, controls = NONE, against = null; // against: where and when FSD ran into something
  const guard = createGuard(car, solidsNear), before = new Map(); // before: how the other cars were
  let settled = 0;                              // seconds in its lane, more or less
  let sinceAsked = Infinity;                    // seconds since a person's lights were asked for
  const counts = { guarded: 0, fsdHits: 0, handHits: 0, stuck: 0, puts: 0, metres: 0, turns: 0 };

  const cars = () => traffic?.cars ?? [];
  const bringTraffic = () => { traffic = streets === 'light' ? makeTraffic(network, { seed, count: LIGHT_TRAFFIC }) : null; };
  // Signals are only known a little way back, so a clock that goes back needs all of it anew.
  function begin() {
    network = createCityNetwork(plan);
    planner = createPlanner(network, { seed });
    bringTraffic();
  }

  // The limit, and whether the car is as good as in its lane
  function lookAtRoad(dt) {
    if ((sinceLook += dt) < LOOK) return;
    sinceLook = 0;
    const spot = network.nearest(state.x, state.z, state.heading), seg = network.segment(spot.id);
    inLane = Math.abs(spot.offset) < 0.4;
    if (seg.kind === 'lane') limit = seg.limit; // over a junction the last one still holds
    if (!fsd) return;
    const p = seg.points.findLast(q => q.s <= spot.s) ?? seg.points[0];
    settled = inLane && Math.cos(state.heading - p.heading) > ALONG ? settled + LOOK : 0;
    // On a junction others may still be crossing, and it may still be closing in on one in front.
    if (settled > SETTLED && seg.kind === 'lane' && planner.reason !== 'Keeping a gap' && !guard.braking && controls.brake < HARD && cars().every(c => spaceBetween(state, c) > TIGHT)) guard.disarm();
    else if (!inLane && !guard.armed && planner.reason === 'Getting back in lane') guard.arm();
  }

  function engage() {
    planner.engage(state);
    settled = 0;
    guard.arm();
  }

  function put(place, unasked = false) {
    car.reset(place);
    Object.assign(old, state);
    holding = reversing = false;
    against = null;
    sinceLook = Infinity;
    lookAtRoad(0);
    if (fsd) engage();
    onEvent('moved', unasked);
  }

  // Back to the nearest lane, standing where nothing is in the way. `onwards`: at least
  // that far along, for when it was this very place that it couldn't leave.
  function toLane(onwards = 0, unasked = false) {
    const spot = network.nearest(state.x, state.z, state.heading);
    let seg = network.segment(spot.id), from = spot.s + onwards;
    if (seg.kind !== 'lane') { seg = network.segment(seg.next[0]); from = 0; }
    const solids = solidsNear(state.x, state.z), first = START_OF_LANE, last = seg.length - END_OF_LANE;
    const at = s => {
      const p = seg.points.findLast(q => q.s <= s) ?? seg.points[0], far = s - p.s;
      return { x: p.x + Math.sin(p.heading) * far, z: p.z + Math.cos(p.heading) * far, heading: p.heading };
    };
    from = Math.min(last, Math.max(first, from));
    const places = [];
    for (let s = from; s <= last; s += 2) places.push(at(s));
    for (let s = from - 2; s >= first; s -= 2) places.push(at(s));
    const free = places.find(p => isClear(p, solids) && cars().every(c => spaceBetween(p, c) > ROOM));
    counts.puts++;
    put(free ?? at(from), unasked);
  }

  // If it was in its lane already, that very place is no good.
  const putBack = () => toLane(inLane ? LENGTH : 0, true);
  const offRoad = () => [0, 1, 2, 3].every(n => Math.abs(network.nearest(state.x, state.z, state.heading + n * Math.PI / 2).offset) > OFF_ROAD);

  // input: what is held just now, which doesn't take the wheel back.
  function setFsd(on, input) {
    if (on === fsd) return;
    fsd = on;
    if (on) {
      holding = reversing = false;
      takeover.begin(input);
      engage();
      if (offRoad() && guard.closeAhead()) toLane(0, true);
    } else {
      // Backing up, it would roll on, and the brake would push it further back.
      holding = reversing || state.speed < -0.01;
      guard.disarm();
      stalk.set(state.indicator, state.heading);
    }
    onEvent(on ? 'fsd' : 'hand');
  }

  function byHand(input) {
    const pressed = input.brake > 0.01 || input.throttle > 0.01;
    if (holding && !pressed && Math.abs(state.speed) < 0.01) holding = false;
    const indicator = stalk.follow(state);
    if (holding) return { throttle: 0, brake: 1, steer: input.steer, indicator, reverse: false };
    return { throttle: input.throttle, brake: input.brake, steer: input.steer, indicator };
  }

  // FSD asks for its own. A slow car may be about to turn round, and a light takes seconds to
  // change, so then the one behind is asked for too.
  function askForGreen(dt) {
    if ((sinceAsked += dt) < ASK_EVERY) return;
    sinceAsked = 0;
    for (const heading of state.speed < SLOW ? [state.heading, state.heading + Math.PI] : [state.heading]) {
      const spot = network.nearest(state.x, state.z, heading), seg = network.segment(spot.id), left = seg.length - spot.s;
      const lane = seg.kind === 'lane' ? seg : network.segment(seg.next[0]), metres = lane === seg ? left : left + lane.length;
      askByHand(network, lane, metres, state.speed, time);
    }
  }

  const isNear = (c, far) => Math.abs(c.x - state.x) < far && Math.abs(c.z - state.z) < far;

  function lookForHits(dt) {
    sinceHit += dt;
    let solids = solidsNear(state.x, state.z);
    for (const c of cars()) {
      if (!isNear(c, NEAR)) continue;
      const box = carBox(c), old = before.get(c);
      if (old && (old.x !== c.x || old.z !== c.z || old.heading !== c.heading)) box.was = carBox(old);
      solids = [...solids, box];
    }
    if (!solids.length) return;
    const met = meet(old, state, solids);
    if (!met) return;
    if (!met.hit) { state.x += met.x; state.z += met.z; return; }
    if (sinceHit > AGAIN) { counts[fsd ? 'fsdHits' : 'handHits']++; onEvent('hit', Math.abs(state.speed)); }
    sinceHit = 0;
    const { steer, wheelSpin, indicator } = state;
    car.reset({ x: old.x, z: old.z, heading: old.heading });
    Object.assign(state, { steer, wheelSpin, indicator });
    // A step is far less than the 0.5 m that would make the planner forget it is stuck.
    if (!fsd) return;
    engage();
    if (!against || Math.hypot(state.x - against.x, state.z - against.z) > 1.5) against = { x: state.x, z: state.z, time };
    else if (time - against.time > PRESSING) { counts.stuck++; putBack(); }
  }

  function step(dt, input = NONE) {
    if (dt <= 0) return;
    time += dt;
    before.clear();
    for (const c of cars()) before.set(c, { x: c.x, z: c.z, heading: c.heading, speed: c.speed });
    traffic?.update(dt, time, state);
    if (!fsd) takeover.follow(input);
    else if (takeover.wanted(input)) setFsd(false);
    if (fsd) {
      const turning = planner.nextTurn?.distance === 0;
      controls = planner.update(dt, time, state, cars());
      if (!turning && planner.nextTurn?.distance === 0) counts.turns++;
      const braked = guard.braking;
      controls = guard.check(controls, dt, cars(), before);
      if (guard.braking && !braked) counts.guarded++;
      reversing = controls.reverse;
    } else { controls = byHand(input); askForGreen(dt); }
    Object.assign(old, state);
    car.step(controls, dt);
    lookForHits(dt);
    counts.metres += Math.hypot(state.x - old.x, state.z - old.z);
    lookAtRoad(dt);
    if (fsd && guard.blocked) putBack();
    if (fsd && planner.stuck) { counts.stuck++; toLane(LENGTH, true); }
  }

  begin();
  const first = network.start(), lane = network.segment(first.id), p = lane.points[0];
  put({ x: p.x + Math.sin(p.heading) * first.s, z: p.z + Math.cos(p.heading) * first.s, heading: p.heading });

  return {
    state, counts, step, setFsd, toLane, put,
    get network() { return network; },
    get planner() { return planner; },
    get cars() { return cars(); },
    get fsd() { return fsd; },
    get holding() { return holding; },
    get limit() { return limit; },
    get controls() { return controls; }, // what the car was last told
    // It says that for a while after taking over, even if it never was out of the lane.
    get reason() { return guard.braking ? 'Stopping for something in the way' : planner.reason === 'Getting back in lane' && inLane ? 'Driving' : planner.reason; },
    get nextTurn() { return planner.nextTurn; },
    get time() { return time; },
    set time(value) {
      const back = value < time;
      time = value;
      if (back) { begin(); if (fsd) engage(); }
    },
    // A press on the stalk: the same way again switches it off. FSD works its own.
    indicate(way) { if (!fsd) stalk.press(way, state.heading); },
    get streets() { return streets; },
    setStreets(value) { if (value !== streets) { streets = value; bringTraffic(); } },
  };
}
