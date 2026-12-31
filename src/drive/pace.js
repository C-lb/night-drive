// How fast to go: one smooth push or squeeze of the pedals at a time.
//
// Each frame a driver says what matters (the limit, a line to stop at, a car
// ahead) and the pacer answers with an acceleration that satisfies all of it,
// changing it gradually. What a passenger notices is less the braking than how
// suddenly it starts and stops, so every slowing is planned as a whole: ease the
// brake on, hold it, ease it off so that it is gone just as the speed is right.

export const FEEL = {
  pull: 1.85,       // m/s², pulling away
  settle: 0.9,      // per second: how the last of the speed is gained
  eases: true,      // whether what it still gains counts when it is nearly as slow as it should be
  jerk: 1.5,        // m/s³, how fast the pedals may change what the car does
  plannedJerk: 1.3, // and what slowing is planned with, to leave a little over
  coast: 1.8,       // seconds of holding steady before slowing, not speeding up into it
  touchdown: 0.22,  // m/s² left as the car comes to rest, so that it does come to rest
  gap: 3,           // metres to a car ahead at a standstill, bumper to bumper
  headway: 1.7,     // and seconds more at speed
  follow: 1.2,      // m/s², the braking it plans for behind a slower car
};
// On open roads the speeds are higher and nothing is near, so it takes its time.
export const UNHURRIED = { ...FEEL, pull: 1.5, settle: 0.55, eases: false };
const HARDEST = 7.5; // m/s², for emergencies
export const FIRM = 2.4; // m/s²: the most it brakes without one. An emergency always has a cause, given by name
const LET_GO = 2;    // m/s³, the most the brake is let go with, however late it was put on, short of an emergency
const SLACK = 0.25;  // metres that are not worth braking harder for

// Metres covered getting from speed v, with acceleration a now, down to `to`,
// braking at no more than `brake`, putting it on at `jerk` and letting it go at
// `soft`, ending with no braking.
export function slowingDistance(v, a, to, brake, jerk, soft = jerk) {
  const over = v - to;
  if (over <= 0) return 0;
  const peak = Math.sqrt(Math.max(0, (2 * over + a * a / jerk) / (1 / jerk + 1 / soft))); // if there is no time to hold it
  if (a < 0 && peak <= -a) return over * 2 / -a * (v + a * (2 * over / -a) / 3); // letting go already
  const b = Math.min(brake, peak);
  const way = a > -b ? -1 : 1, rate = a > -b ? jerk : soft, t1 = Math.abs(a + b) / rate;
  const v1 = v + a * t1 + way * rate * t1 * t1 / 2;
  const d1 = v * t1 + a * t1 * t1 / 2 + way * rate * t1 ** 3 / 6;
  const v2 = to + b * b / (2 * soft), t3 = b / soft;
  return d1 + Math.max(0, (v1 * v1 - v2 * v2) / (2 * b)) + to * t3 + soft * t3 ** 3 / 6;
}

// The gentlest braking that is down to `to` within d.
function brakingFor(v, a, to, d, jerk, soft) {
  let low = 0.1, high = HARDEST;
  for (let n = 0; n < 12; n++) {
    const mid = (low + high) / 2;
    if (slowingDistance(v, a, to, mid, jerk, soft) > d) low = mid; else high = mid;
  }
  return high;
}

export function createPacer(feel = FEEL) {
  let v = 0, a = 0, want = 0, jerk = feel.jerk, reason = '', cause = null, hardFor = null, frame = 1 / 60;
  const slowing = new Map(); // what is being braked for: {asked: this frame, jerk: planned with}
  let before = null, theirs = 0; // the speed of the car ahead last frame, and how hard it is braking
  let close = false; // it stands too near to stop with the usual gap

  // `emergency` names what makes braking harder than FIRM right. Without it, it won't.
  function demand(acceleration, why, sharpness = feel.jerk, emergency = null) {
    if (!emergency) acceleration = Math.max(acceleration, -FIRM);
    if (acceleration >= want) return;
    cause = acceleration < -FIRM ? emergency : null;
    want = acceleration;
    reason = why;
    jerk = sharpness;
  }

  return {
    get reason() { return reason; },
    get acceleration() { return a; },
    // What it is braking hard for, if it is.
    get emergency() { return hardFor; },
    reset(acceleration = 0) { a = acceleration; slowing.clear(); before = null; },

    begin(speed) {
      v = speed;
      want = feel.pull;
      reason = ''; cause = null;
      for (const plan of slowing.values()) plan.asked = false;
    },

    // Gain or lose speed towards a limit that already applies.
    cruise(limit, why = '', most = 1) { demand(Math.max(-most, feel.settle * (limit - v)), why); },
    demand,

    // Be down to `to` within d metres, braking at about `brake` if there is room.
    // If there isn't, it brakes harder: up to FIRM, or as hard as it takes for an
    // emergency, but not at all for a wish. Returns how hard that is, or 0 if
    // there's no need to begin yet. `sharp`: rather brake suddenly than any harder.
    reach(key, to, d, brake, why, { wish = false, emergency = null, sharp = false } = {}) {
      if (v <= to && a <= 0 && to > 0) return 0;
      // As good as there: settle, don't brake. While it gains speed, that takes longer, and ends at a higher speed than now.
      const pull = feel.eases ? Math.max(0, a) : 0, easing = pull / feel.jerk;
      if (to > 0 && d < (2 + easing) * v && v < to + 0.3) { demand(1.2 * (to - v - pull * easing / 2), why); return 0; }
      const calm = feel.plannedJerk;
      let plan = slowing.get(key);
      if (!plan) {
        if (slowingDistance(v, a, to, brake, calm) < d) {
          if (slowingDistance(v, Math.max(a, 0), to, brake, calm) + v * feel.coast > d) demand(0, why);
          return 0;
        }
        slowing.set(key, plan = { jerk: calm, soft: calm });
      }
      plan.asked = true;
      if (v <= to) { demand(0, why); return 0; }
      if (a < 0 && a * a >= 2 * plan.soft * (v - to)) { // the last part: let go as the speed gets there
        const softer = a + a * a / (2 * (v - to)) * frame;
        demand(Math.min(softer, to > 0 ? 0 : -feel.touchdown), why, plan.soft * 1.15, emergency);
        return -a;
      }
      // Short of room, squeeze sooner before squeezing harder, but suddenly only if
      // it would be hard otherwise.
      const spare = d - slowingDistance(v, a, to, brake, plan.jerk, plan.soft);
      if (spare > 3 + v / 2) { slowing.delete(key); return 0; } // something else has slowed it
      while (!wish && plan.jerk < 12 && slowingDistance(v, a, to, Math.max(brake * 1.25, plan.jerk < 3 ? 0 : plan.jerk < 4.9 || sharp ? FIRM : 3.5), plan.jerk, plan.soft) > d + 3 * SLACK) {
        plan.jerk *= sharp ? 1.6 : 1.4;
        plan.soft = Math.min(LET_GO, plan.jerk);
      }
      // A real emergency: then never mind how it feels at the end either.
      if (emergency && plan.jerk >= 12 && slowingDistance(v, a, to, 3.5, plan.jerk, plan.soft) > d + 3 * SLACK) plan.soft = plan.jerk;
      const gentle = Math.max(-a, to > 0 ? 0 : feel.touchdown, brakingFor(v, a, to, d + SLACK, plan.jerk, plan.soft));
      const b = Math.max(to > 0 ? 0 : feel.touchdown, Math.min(brakingFor(v, a, to, d, plan.jerk, plan.soft), gentle));
      demand(-(wish ? Math.min(b, 2 * brake) : b), why, Math.max(feel.jerk, plan.jerk * 1.15), emergency);
      return b;
    },

    // Keep a gap to a car ahead: metres from bumper to bumper, and its speed.
    // Behind one that stands it stops as it would at a line.
    follow(gap, speed, why, emergency = null) {
      const slowed = before === null || Math.abs(before - speed) > 1 ? null : (before - speed) / frame;
      theirs = slowed === null ? 0 : theirs + (slowed - theirs) * Math.min(1, 4 * frame);
      before = speed;
      const room = gap - feel.gap;
      if (speed < 0.3 && v < 0.6 && room < 1.5) return demand(-0.5, why, LET_GO);
      close = speed < 0.3 && (close || v * v > 7 * Math.max(0.3, room));
      if (speed < 0.3) { this.reach('lead', 0, close ? gap - 1.5 : room, feel.follow + 0.4, why, { emergency }); return; }
      const closing = v - speed;
      const ideal = feel.gap + Math.max(0, v * feel.headway + v * closing / (2 * Math.sqrt(feel.pull * feel.follow)));
      const ease = feel.pull * (1 - (ideal / Math.max(0.5, gap)) ** 2);
      // The steady braking that is just enough if it goes on as it is, or on slowing.
      const near = Math.max(0.3, gap * 0.4 - 1, gap - feel.gap * 0.7 - speed);
      let need = closing > 0 ? closing * closing / (2 * near) : 0;
      // Rather than brake hard to keep its distance, it comes closer for a while.
      if (need * 1.1 > FIRM) need = Math.max(FIRM / 1.1, closing * closing / (2 * Math.max(0.3, gap - feel.gap * 0.7)));
      if (theirs > 0.5) need = Math.max(need, v * v / (2 * (near + speed * speed / (2 * theirs))));
      demand(-Math.min(HARDEST, Math.max(1.3, need * 1.1), -ease), why, Math.max(feel.jerk, Math.min(10, need * 1.8)), emergency);
    },

    // Nobody ahead: how the last one braked says nothing about the next.
    alone() { before = null; theirs = 0; },

    // The acceleration for this frame, in m/s². `eager` is how fast it may pick up.
    step(dt, eager = feel.jerk) {
      frame = dt;
      for (const [key, plan] of slowing) if (!plan.asked) slowing.delete(key);
      if (v < 0.005) a = Math.max(a, -feel.touchdown); // standing: nothing left to ease off
      const was = a;
      a = Math.max(a - jerk * dt, Math.min(a + (want > 0 ? eager : Math.max(feel.jerk, jerk)) * dt, want));
      // The car is a moment ahead of this as the brake comes on, and behind as it
      // eases off. All that while it is for the same.
      if (cause && a < -FIRM + 0.4) hardFor = cause;
      else if (a > -FIRM - 0.05 && !(a > was && a < -FIRM + 0.15)) hardFor = null;
      return a;
    },
  };
}
