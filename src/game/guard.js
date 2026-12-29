// Keeps FSD off what its planner doesn't look out for while it finds its way back into a
// lane: buildings and columns, and other cars that aren't on its way along the lane. Once
// the car is in its lane there is nothing solid in the way, and the planner sees the cars.
//
// The rule: FSD may do what it wants for one more step only if, after it, the car can still
// brake to a stop clear of everything. If it can't, the car does the last stop that was
// clear. So it never brakes early, and never too late.
//
// Having begun to brake it goes on until it stands, or is well past. Asking the same again
// each step won't do: a little slower it can always stop a little shorter, so it would let
// go, need the brake again, and so on all the way.

import { AXLE, LENGTH, WIDTH, createCar, curvatureOf } from '../drive/car.js';
import { boxAt, carBox, overlap } from './hits.js';

const LOOK = 1 / 40;    // seconds between the places looked at on the way to a stop
const MARGINS = [0.4, 0.12, 0.03, 0]; // metres to keep all round the car, or the next if it is closer already
const FROM = 1;         // the first of these is only for cars that go another way
const LET_GO = 0.8;     // seconds FSD must be able to go on for before it sets off again
const PAST = 1.6, SURE = 0.25; // and to get the pedals back while moving, and for how long that must be so
const PATIENCE = 0.7;   // seconds of standing before something that FSD would drive into
const WAITING = 8;      // and for another car to move on
const TRIES = 4;        // or of stops, after which it is getting nowhere either
const GAINING = 1.5, THEIRS = 4; // seconds another car is taken to go on speeding up for, and m/s² it brakes with
const AFTER = 3;        // seconds to look out for other cars after stopping
const SOON = 0.4;       // seconds ahead that a car driving into this one, as it stands, is seen coming
const STANDING = 0.05;  // m/s
const SPACING = 9, FRESH = 2; // metres between the places asked for solids, and to go before asking again
const BRAKING = 7.5;    // m/s², a little less than the car has
const CLOSE = 6;        // metres
const WHEEL = [0, -0.5, 0.5, -1, 1]; // ways to hold the wheel in a stop, after FSD's own

// Where another car will be: it holds the wheel as it is, and brakes on if it brakes. Once
// this one stands in its way, from `seen` on, it will brake as well.
function poseIn(t, { car, gain }, seen) {
  const go = (v, a, time) => { const s = a < 0 ? Math.min(time, v / -a) : time; return [v * s + a * s * s / 2, Math.max(0, v + a * s)]; };
  const pushing = Math.min(t, seen, gain > 0 ? GAINING : Infinity);
  const [first, v] = go(car.speed, gain, pushing), [then, w] = go(v, Math.min(0, gain), Math.min(t, seen) - pushing), [last] = go(w, -THEIRS, Math.max(0, t - seen));
  const far = first + then + last, turned = far * curvatureOf(car), x = car.x - AXLE * Math.sin(car.heading), z = car.z - AXLE * Math.cos(car.heading), heading = car.heading + turned;
  return {
    x: x + far * Math.sin(car.heading + turned / 2) + AXLE * Math.sin(heading),
    z: z + far * Math.cos(car.heading + turned / 2) + AXLE * Math.cos(heading), heading,
  };
}

export function createGuard(car, solidsNear) {
  const { state } = car, ghost = createCar(), speeds = new Map(); // speeds: how fast the others went a step ago
  let armed = false, braking = false, still = 0, sure = 0, tries = 0, wheel = 0, asked = null, solids = [], near = [], moving = [], inWay = false;
  const box = (pose, margin) => boxAt(pose.x, pose.z, pose.heading, WIDTH + 2 * margin, LENGTH + 2 * margin);
  const reach = () => state.speed ** 2 / (2 * BRAKING) + Math.abs(state.speed) * PAST + LENGTH; // metres it could get before it stops

  function gather() {
    if (asked && Math.hypot(state.x - asked.x, state.z - asked.z) < FRESH && Math.abs(state.speed) < asked.speed + 1) return;
    asked = { x: state.x, z: state.z, speed: Math.abs(state.speed) };
    const way = Math.sign(state.speed) || 1, far = reach(), found = new Set();
    for (let d = 0; d < far + SPACING; d += SPACING) for (const s of solidsNear(state.x + Math.sin(state.heading) * d * way, state.z + Math.cos(state.heading) * d * way)) found.add(s);
    solids = [...found];
  }

  // The cars that could be where this one gets to
  function watch(cars, dt) {
    const far = reach() + 2 * LENGTH, time = Math.abs(state.speed) / BRAKING + PAST;
    moving = [];
    for (const c of cars) {
      if (Math.hypot(c.x - state.x, c.z - state.z) < far + c.speed * time) moving.push({ car: c, gain: Math.max(-9, Math.min(3, (c.speed - (speeds.get(c) ?? c.speed)) / dt)) });
    }
    speeds.clear();
    for (const { car: c } of moving) speeds.set(c, c.speed);
  }

  // Drives on with `controls` for `lead` seconds and then stops with the wheel at `steer`.
  // Returns the speed it would hit something at, or 0.
  function crash(controls, lead, steer) {
    const stop = { throttle: 0, brake: 1, steer, reverse: false };
    let stood = Infinity; // when it came to a stop
    ghost.follow(car);
    for (let t = 0; t < 10;) {
      const dt = t < lead - 1e-9 ? Math.min(LOOK, lead - t) : LOOK;
      ghost.step(t < lead - 1e-9 ? controls : stop, dt);
      t += dt;
      const boxes = [], speed = Math.max(0.01, Math.abs(ghost.state.speed));
      const touches = (shape, n, depth) => (overlap(boxes[n] ??= box(ghost.state, MARGINS[n]), shape)?.depth ?? 0) > depth;
      if (stood === Infinity) for (const { solid, n, depth } of near) if (touches(solid, n, depth)) return speed;
      for (const other of moving) {
        const at = poseIn(t, other, stood);
        if (Math.abs(at.x - ghost.state.x) + Math.abs(at.z - ghost.state.z) < 2 * LENGTH && touches(carBox(at), other.n, other.depth)) return speed;
      }
      if (stood === Infinity && t >= lead && Math.abs(ghost.state.speed) < 0.02) stood = t;
      if (t >= stood + (moving.length ? AFTER : 0)) return 0;
    }
    return 0;
  }

  // How close each is now: which margin still holds, and if it touches, how deep
  function measure(margins = MARGINS) {
    const boxes = MARGINS.map(m => (margins.includes(m) ? box(state, m) : null));
    const closeness = (shape, from) => {
      const n = boxes.findIndex((b, m) => m >= from && b && !overlap(b, shape));
      return n < 0 ? { n: MARGINS.length - 1, depth: overlap(boxes.at(-1), shape).depth + 1e-6 } : { n, depth: 0 };
    };
    near = solids.map(solid => ({ solid, ...closeness(solid, FROM) }));
    for (const other of moving) Object.assign(other, closeness(carBox(other.car), Math.cos(other.car.heading - state.heading) > 0.9 ? FROM : 0));
  }

  // The best way to hold the wheel in a stop, and what it comes to
  function bestStop(first, controls, lead) {
    let best = { steer: 0, speed: Infinity };
    for (const steer of [first, ...WHEEL]) {
      const speed = crash(controls, lead, steer);
      if (speed < best.speed) best = { steer, speed };
      if (speed === 0) break;
    }
    return best;
  }

  const stop = (steer, controls) => ({ throttle: 0, brake: 1, steer, indicator: controls.indicator, reverse: false });

  function whileBraking(controls, dt) {
    const standing = Math.abs(state.speed) < STANDING;
    sure = crash(controls, standing ? LET_GO : PAST, controls.steer) === 0 ? sure + dt : 0;
    if (sure > 0 && (standing || sure > SURE)) { braking = false; return controls; }
    if (standing) {
      // Another car will move on, and what is solid won't.
      const others = moving;
      moving = [];
      still += dt * (others.length && crash(controls, LET_GO, controls.steer) === 0 ? PATIENCE / WAITING : 1);
      moving = others;
      return stop(controls.steer, controls); // ready to go
    }
    still = 0;
    let now = bestStop(wheel, controls, 0);
    if (now.speed > 0) { measure([0]); now = bestStop(wheel, controls, 0); } // a graze of the margin is no hit
    wheel = now.steer;
    return stop(wheel, controls);
  }

  return {
    arm() { armed = true; braking = inWay = false; still = sure = tries = 0; asked = null; speeds.clear(); },
    disarm() { armed = braking = inWay = false; },
    get armed() { return armed; },
    get braking() { return braking; },
    // It has come to a stop, and FSD would only push on, or it stands where another car is
    // about to drive into it.
    get blocked() { return inWay || (braking && Math.abs(state.speed) < STANDING && (still > PATIENCE || tries >= TRIES)); },
    // Whether something solid is close ahead of the car, which matters off the road
    closeAhead() {
      asked = null;
      gather();
      for (let d = 0.5; d <= CLOSE; d += 0.5) {
        const at = boxAt(state.x + Math.sin(state.heading) * d, state.z + Math.cos(state.heading) * d, state.heading, WIDTH, LENGTH);
        if (solids.some(s => overlap(at, s))) return true;
      }
      return false;
    },
    // What the car should do, given what FSD wants
    check(controls, dt, cars = []) {
      if (!armed) return controls;
      gather();
      watch(cars, dt);
      const mine = carBox(state), into = o => overlap(mine, carBox(poseIn(SOON, o, Infinity))) && !overlap(mine, carBox(o.car));
      inWay = Math.abs(state.speed) < STANDING && moving.some(o => o.car.speed > 0.1 && into(o));
      if (!solids.length && !moving.length) { braking = false; return controls; }
      measure();
      if (braking) return whileBraking(controls, dt);
      const on = bestStop(controls.steer, controls, dt);
      if (on.speed === 0) { wheel = on.steer; return controls; }
      braking = true;
      still = sure = 0;
      tries++;
      return whileBraking(controls, dt);
    },
  };
}
