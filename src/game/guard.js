// Keeps FSD off what its planner can't see, buildings and columns, while it finds its way
// back into a lane. Once the car is in its lane there is nothing solid in the way.
//
// The rule: FSD may do what it wants for one more step only if, after it, the car can still
// brake to a stop clear of everything solid. If it can't, the car does the last stop that
// was clear. So it never brakes early, and never too late.

import { LENGTH, WIDTH, createCar } from '../drive/car.js';
import { boxAt, overlap } from './hits.js';

const LOOK = 1 / 40;    // seconds between the places looked at on the way to a stop
const MARGINS = [0.12, 0.03, 0]; // metres to keep all round the car, or the next if it is closer already
const LET_GO = 0.8;     // seconds FSD must be able to go on for before it gets the pedals back
const PATIENCE = 0.7;   // seconds of standing before something that FSD would drive into
const TRIES = 3, WALKING = 2; // or of stops, and m/s, after which it is getting nowhere either
const SPACING = 9, FRESH = 2; // metres between the places asked for solids, and to go before asking again
const BRAKING = 7.5;    // m/s², a little less than the car has
const CLOSE = 6;        // metres
const WHEEL = [0, -0.5, 0.5, -1, 1]; // ways to hold the wheel in a stop, after FSD's own

export function createGuard(car, solidsNear) {
  const { state } = car, ghost = createCar();
  let armed = false, braking = false, still = 0, tries = 0, wheel = 0, asked = null, solids = [], near = [];
  const box = (pose, margin) => boxAt(pose.x, pose.z, pose.heading, WIDTH + 2 * margin, LENGTH + 2 * margin);

  // Everything solid as far as the car could get before it stops
  function gather() {
    if (asked && Math.hypot(state.x - asked.x, state.z - asked.z) < FRESH && Math.abs(state.speed) < asked.speed + 1) return;
    asked = { x: state.x, z: state.z, speed: Math.abs(state.speed) };
    const way = Math.sign(state.speed) || 1, far = state.speed ** 2 / (2 * BRAKING) + Math.abs(state.speed) * LET_GO + LENGTH, found = new Set();
    for (let d = 0; d < far + SPACING; d += SPACING) for (const s of solidsNear(state.x + Math.sin(state.heading) * d * way, state.z + Math.cos(state.heading) * d * way)) found.add(s);
    solids = [...found];
  }

  // Drives on with `controls` for `lead` seconds and then stops with the wheel at `steer`.
  // Returns the speed it would hit something at, or 0.
  function crash(controls, lead, steer) {
    const stop = { throttle: 0, brake: 1, steer, reverse: false };
    ghost.follow(car);
    for (let t = 0; t < 6;) {
      const dt = t < lead - 1e-9 ? Math.min(LOOK, lead - t) : LOOK;
      ghost.step(t < lead - 1e-9 ? controls : stop, dt);
      t += dt;
      const boxes = [];
      for (const { solid, n, depth } of near) {
        boxes[n] ??= box(ghost.state, MARGINS[n]);
        if ((overlap(boxes[n], solid)?.depth ?? 0) > depth) return Math.max(0.01, Math.abs(ghost.state.speed));
      }
      if (t >= lead && Math.abs(ghost.state.speed) < 0.02) return 0;
    }
    return 0;
  }

  // How close each solid is now: which margin still holds, and if it touches, how deep
  function measure(margins = MARGINS) {
    const boxes = MARGINS.map(m => (margins.includes(m) ? box(state, m) : null));
    near = solids.map(solid => {
      const n = boxes.findIndex(b => b && !overlap(b, solid));
      return n < 0 ? { solid, n: MARGINS.length - 1, depth: overlap(boxes.at(-1), solid).depth + 1e-6 } : { solid, n, depth: 0 };
    });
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

  return {
    arm() { armed = true; braking = false; still = tries = 0; asked = null; },
    disarm() { armed = braking = false; },
    get armed() { return armed; },
    get braking() { return braking; },
    // It has come to a stop, and FSD would only push on.
    get blocked() { return still > PATIENCE || (tries >= TRIES && Math.abs(state.speed) < WALKING); },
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
    check(controls, dt) {
      if (!armed) return controls;
      gather();
      if (solids.length) {
        measure();
        const on = bestStop(braking ? wheel : controls.steer, controls, braking ? LET_GO : dt);
        if (on.speed === 0) { wheel = on.steer; braking = false; }
        else {
          if (!braking) { braking = true; still = 0; tries++; }
          let now = bestStop(wheel, controls, 0);
          if (now.speed > 0) { measure([0]); now = bestStop(wheel, controls, 0); } // a graze of the margin is no hit
          wheel = now.steer;
        }
      } else braking = false;
      still = braking && Math.abs(state.speed) < 0.05 ? still + dt : 0;
      return braking ? { throttle: 0, brake: 1, steer: wheel, indicator: controls.indicator, reverse: false } : controls;
    },
  };
}
