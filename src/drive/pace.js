// How fast to go: one smooth push or squeeze of the pedals at a time.
//
// Each frame a driver says what matters (the limit, a line to stop at, a car
// ahead) and the pacer answers with an acceleration that satisfies all of it,
// changing it gradually. What a passenger notices is less the braking than how
// suddenly it starts and stops, so every slowing is planned as a whole: ease the
// brake on, hold it, ease it off so that it is gone just as the speed is right.

export const FEEL = {
  pull: 1.5,        // m/s², pulling away
  settle: 0.55,     // per second: how the last of the speed is gained
  jerk: 1.5,        // m/s³, how fast the pedals may change what the car does
  plannedJerk: 1.3, // and what slowing is planned with, to leave a little over
  coast: 1.8,       // seconds of holding steady before slowing, not speeding up into it
  touchdown: 0.22,  // m/s² left as the car comes to rest, so that it does come to rest
  gap: 3,           // metres to a car ahead at a standstill, bumper to bumper
  headway: 1.7,     // and seconds more at speed
  follow: 1.2,      // m/s², the braking it plans for behind a slower car
};
const HARDEST = 7.5; // m/s², for emergencies
const SLACK = 0.25;  // metres that are not worth braking harder for

// Metres covered getting from speed v, with acceleration a now, down to `to`,
// braking at no more than `brake` and changing it at `jerk`, ending with no braking.
export function slowingDistance(v, a, to, brake, jerk) {
  const over = v - to;
  if (over <= 0) return 0;
  const peak = Math.sqrt(Math.max(0, jerk * over + a * a / 2)); // if there is no time to hold it
  if (a < 0 && peak <= -a) return over * 2 / -a * (v + a * (2 * over / -a) / 3); // letting go already
  const b = Math.min(brake, peak);
  const way = a > -b ? -1 : 1, t1 = Math.abs(a + b) / jerk;
  const v1 = v + a * t1 + way * jerk * t1 * t1 / 2;
  const d1 = v * t1 + a * t1 * t1 / 2 + way * jerk * t1 ** 3 / 6;
  const v2 = to + b * b / (2 * jerk), t3 = b / jerk;
  return d1 + Math.max(0, (v1 * v1 - v2 * v2) / (2 * b)) + to * t3 + jerk * t3 ** 3 / 6;
}

// The gentlest braking that is down to `to` within d.
function brakingFor(v, a, to, d, jerk) {
  let low = 0.1, high = HARDEST;
  for (let n = 0; n < 12; n++) {
    const mid = (low + high) / 2;
    if (slowingDistance(v, a, to, mid, jerk) > d) low = mid; else high = mid;
  }
  return high;
}

export function createPacer() {
  let v = 0, a = 0, want = 0, jerk = FEEL.jerk, reason = '', frame = 1 / 60;
  const slowing = new Map(); // what is being braked for: {asked: this frame, jerk: planned with}

  function demand(acceleration, why, sharpness = FEEL.jerk) {
    if (acceleration >= want) return;
    want = acceleration;
    reason = why;
    jerk = sharpness;
  }

  return {
    get reason() { return reason; },
    get acceleration() { return a; },
    reset(acceleration = 0) { a = acceleration; slowing.clear(); },

    begin(speed) {
      v = speed;
      want = FEEL.pull;
      reason = '';
      for (const plan of slowing.values()) plan.asked = false;
    },

    // Gain or lose speed towards a limit that already applies.
    cruise(limit, why = '') { demand(Math.max(-1, FEEL.settle * (limit - v)), why); },
    demand,

    // Be down to `to` within d metres, braking at about `brake` if there is room.
    // If there isn't, it brakes harder, unless it is only a wish. Returns how hard
    // that is, or 0 if there's no need to begin yet.
    reach(key, to, d, brake, why, wish = false) {
      if (v <= to && a <= 0 && to > 0) return 0;
      if (to > 0 && d < 2 * v && v < to + 0.3) { demand(1.2 * (to - v), why); return 0; } // as good as there: settle, don't brake
      const calm = FEEL.plannedJerk;
      let plan = slowing.get(key);
      if (!plan) {
        if (slowingDistance(v, a, to, brake, calm) < d) {
          if (slowingDistance(v, Math.max(a, 0), to, brake, calm) + v * FEEL.coast > d) demand(0, why);
          return 0;
        }
        slowing.set(key, plan = { jerk: calm });
      }
      plan.asked = true;
      if (v <= to) { demand(0, why); return 0; }
      if (a < 0 && a * a >= 2 * plan.jerk * (v - to)) { // the last part: let go as the speed gets there
        const softer = a + a * a / (2 * (v - to)) * frame;
        demand(Math.min(softer, to > 0 ? 0 : -FEEL.touchdown), why, plan.jerk * 1.15);
        return -a;
      }
      // Short of room, squeeze sooner before squeezing harder.
      const spare = d - slowingDistance(v, a, to, brake, plan.jerk);
      if (spare > 3 + v / 2) { slowing.delete(key); return 0; } // something else has slowed it
      while (!wish && plan.jerk < 12 && slowingDistance(v, a, to, brake * 1.25, plan.jerk) > d + 3 * SLACK) plan.jerk *= 1.4;
      const gentle = Math.max(-a, to > 0 ? 0 : FEEL.touchdown, brakingFor(v, a, to, d + SLACK, plan.jerk));
      const b = Math.max(to > 0 ? 0 : FEEL.touchdown, Math.min(brakingFor(v, a, to, d, plan.jerk), gentle));
      demand(-(wish ? Math.min(b, 2 * brake) : b), why, Math.max(FEEL.jerk, plan.jerk * 1.15));
      return b;
    },

    // Keep a gap to a car ahead: metres from bumper to bumper, and its speed.
    follow(gap, speed, why) {
      const closing = v - speed;
      const ideal = FEEL.gap + Math.max(0, v * FEEL.headway + v * closing / (2 * Math.sqrt(FEEL.pull * FEEL.follow)));
      const ease = FEEL.pull * (1 - (ideal / Math.max(0.5, gap)) ** 2);
      if (speed < 0.3 && v < 0.6 && gap < FEEL.gap + 1.5) return demand(-0.5, why);
      // Braking that would only just be enough if it goes on slowing or stands still.
      const need = closing > 0 ? closing * closing / (2 * Math.max(0.3, gap - FEEL.gap * 0.6)) : 0;
      const urgent = need > 2 || gap < FEEL.gap * 0.6 && closing > -0.2;
      demand(Math.max(-HARDEST, Math.min(ease, urgent ? -need * 1.15 : Infinity)), why, urgent ? 10 : ease < -1 ? 2.5 : FEEL.jerk);
    },

    // The acceleration for this frame, in m/s².
    step(dt) {
      frame = dt;
      for (const [key, plan] of slowing) if (!plan.asked) slowing.delete(key);
      if (v < 0.005) a = Math.max(a, -FEEL.touchdown); // standing: nothing left to ease off
      a = Math.max(a - jerk * dt, Math.min(a + (want > 0 ? FEEL.jerk : Math.max(FEEL.jerk, jerk)) * dt, want));
      return a;
    },
  };
}
