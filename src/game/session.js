// One drive: the car, who is driving it, the other cars, the lights and the clock.
//
//   step(dt, input)   input: {throttle, brake, steer} from a person
//   onEvent(name)     'fsd', 'hand', 'hit' and 'moved', which is being put somewhere else
//
// A person takes over by steering or braking, or with setFsd(false).

import { createCar, LENGTH } from '../drive/car.js';
import { createCityNetwork } from '../drive/cityNetwork.js';
import { spaceBetween } from '../drive/lookout.js';
import { createPlanner } from '../drive/planner.js';
import { createTraffic } from '../drive/traffic.js';
import { carBox, isClear, meet } from './hits.js';
import { createStalk } from './stalk.js';

export const LIGHT_TRAFFIC = 24; // cars
const NONE = Object.freeze({ throttle: 0, brake: 0, steer: 0 });
const PRESSING = 2;             // seconds FSD may push at the same thing. It can't see walls
const NEAR = 9;                 // metres within which another car can be touched before the next step
const AGAIN = 0.6;              // seconds without touching anything before the next hit counts
const ROOM = 2;                 // metres to other cars where the car is put back
const START_OF_LANE = 6, END_OF_LANE = 16; // metres to keep from a lane's ends then

// solidsNear(x, z): what stands still there and can be hit, as in hits.js
export function createSession({ plan, seed, solidsNear = () => [], onEvent = () => {}, makeTraffic = createTraffic }) {
  const car = createCar(), { state } = car, old = {}, stalk = createStalk();
  let network, planner, traffic = null, streets = 'empty', time = 0;
  let fsd = true, holding = false, limit = 0, sinceLook = 0, inLane = true, reversing = false;
  let stale = false;            // what was held when FSD was switched on hasn't been let go of yet
  let sinceHit = Infinity, controls = NONE, against = null; // against: where and when FSD ran into something
  const counts = { fsdHits: 0, handHits: 0, stuck: 0, puts: 0, metres: 0, turns: 0 };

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
    if ((sinceLook += dt) < 0.25) return;
    sinceLook = 0;
    const spot = network.nearest(state.x, state.z, state.heading), seg = network.segment(spot.id);
    inLane = Math.abs(spot.offset) < 0.4;
    if (seg.kind === 'lane') limit = seg.limit; // over a junction the last one still holds
  }

  function put(place) {
    car.reset(place);
    Object.assign(old, state);
    holding = reversing = false;
    against = null;
    sinceLook = Infinity;
    lookAtRoad(0);
    if (fsd) planner.engage(state);
    onEvent('moved');
  }

  // Back to the nearest lane, standing where nothing is in the way. `onwards`: at least
  // that far along, for when it was this very place that it couldn't leave.
  function toLane(onwards = 0) {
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
    put(free ?? at(from));
  }

  function setFsd(on, input = NONE) {
    if (on === fsd) return;
    fsd = on;
    if (on) {
      holding = reversing = false;
      stale = input.brake > 0.01 || Math.abs(input.steer) > 0.01;
      planner.engage(state);
    } else {
      // Backing up, it would roll on, and the brake would push it further back.
      holding = reversing || state.speed < -0.01;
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

  function lookForHits(dt) {
    sinceHit += dt;
    let solids = solidsNear(state.x, state.z);
    for (const c of cars()) if (Math.abs(c.x - state.x) < NEAR && Math.abs(c.z - state.z) < NEAR) solids = [...solids, carBox(c)];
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
    planner.engage(state);
    if (!against || Math.hypot(state.x - against.x, state.z - against.z) > 1.5) against = { x: state.x, z: state.z, time };
    else if (time - against.time > PRESSING) { counts.stuck++; toLane(); }
  }

  function step(dt, input = NONE) {
    if (dt <= 0) return;
    time += dt;
    traffic?.update(dt, time, state);
    if (fsd) {
      const wants = input.brake > 0.01 || Math.abs(input.steer) > 0.01;
      if (!wants) stale = false;
      else if (!stale) setFsd(false);
    }
    if (fsd) {
      const turning = planner.nextTurn?.distance === 0;
      controls = planner.update(dt, time, state, cars());
      if (!turning && planner.nextTurn?.distance === 0) counts.turns++;
      reversing = controls.reverse;
    } else controls = byHand(input);
    Object.assign(old, state);
    car.step(controls, dt);
    lookForHits(dt);
    counts.metres += Math.hypot(state.x - old.x, state.z - old.z);
    lookAtRoad(dt);
    if (fsd && planner.stuck) { counts.stuck++; toLane(LENGTH); }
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
    get reason() { return planner.reason === 'Getting back in lane' && inLane ? 'Driving' : planner.reason; },
    get nextTurn() { return planner.nextTurn; },
    get time() { return time; },
    set time(value) {
      const back = value < time;
      time = value;
      if (back) { begin(); if (fsd) planner.engage(state); }
    },
    // A press on the stalk: the same way again switches it off. FSD works its own.
    indicate(way) { if (!fsd) stalk.press(way, state.heading); },
    get streets() { return streets; },
    setStreets(value) { if (value !== streets) { streets = value; bringTraffic(); } },
  };
}
