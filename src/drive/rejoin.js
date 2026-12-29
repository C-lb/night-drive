// Getting back into a lane from anywhere on the road: how to steer towards it,
// and whether to back up first. It drives each way of doing it in its head and
// takes the quickest one that lines up in the space there is.
//
// Everything is measured from the lane: `left` is how far to its left the rear
// axle is, `off` how far the car points to the left of it.

import { STEER_LAG } from './car.js';

export const CREEP = 5, BACK_UP = 3.4, TIGHTEST = 5; // m/s forwards, m/s backwards, metres of radius
const STEP = 0.4;            // metres
const LONGEST = 60;
const SHIFT = 1.6;           // seconds lost to stopping and changing direction
const BACKING = [0, 2, 3.5, 5, 7, 9, 11.5, 14, 17, 20], WHEEL = [-1, -0.5, 0, 0.5, 1, 'aim'];
const SPARE = 2;             // metres it allows for being less exact than this

const wrap = a => (Math.abs(a) > Math.PI ? Math.atan2(Math.sin(a), Math.cos(a)) : a);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// The curvature that brings it back, driving forwards. Positive bends left.
export function towardsLane(left, off) {
  const aim = -clamp(left / 5, -1, 1) * 0.9;
  return -clamp(wrap(off - aim) * 1.2, -1, 1) / TIGHTEST;
}

// The same while backing up. `wheel` is -1 (right) to 1 (left), or 'aim' to back
// towards the lane and straighten up in it.
export function backing(wheel, left, off) {
  const aim = clamp(left / 5, -1, 1) * 0.7;
  return (wheel === 'aim' ? clamp(wrap(off - aim) * 1.2, -1, 1) : wheel) / TIGHTEST;
}

// Metres it takes to curve neatly into the lane, once it is roughly alongside.
function lastBit(left, off) {
  const b = 3.5 * Math.abs(off), c = 6 * Math.abs(left), k = 0.1;
  return Math.max(7, (b + Math.sqrt(b * b + 4 * k * c)) / (2 * k));
}

function tryOut(left, off, curvature, room, back, wheel) {
  const start = Math.abs(left), lag = STEP / (CREEP * STEER_LAG);
  let along = 0, far = 0, driven = 0;
  const roll = (metres, k) => {
    off += metres * k;
    left += metres * Math.sin(off);
    along += metres * Math.cos(off);
    far = Math.max(far, Math.abs(left) - start);
  };
  for (let d = 0; d < back; d += STEP) roll(-STEP, backing(wheel, left, off));
  let k = back ? 0 : curvature;
  while (driven < LONGEST) {
    if (Math.abs(wrap(off)) < 0.7) {
      const length = lastBit(left, wrap(off));
      if (along + length + SPARE < room) return { seconds: (back ? back / BACK_UP + SHIFT : 0) + (driven + length) / CREEP, far };
    }
    if (along > room) break;
    k += (towardsLane(left, off) - k) * Math.min(1, lag);
    roll(STEP, k);
    driven += STEP;
  }
  return null;
}

// The best way in, or null if there is none: { back, wheel, cost }. `back` is how
// many metres to back up first and `wheel` how to steer meanwhile (see `backing`). `room` is how much lane there is ahead.
export function planRejoin({ left, off, curvature = 0, room }) {
  let best = null;
  for (const back of BACKING) {
    for (const wheel of back ? WHEEL : [0]) {
      const way = tryOut(left, off, curvature, room, back, wheel);
      if (!way) continue;
      const cost = way.seconds + Math.max(0, way.far - 1.5) * 2;
      if (!best || cost < best.cost) best = { back, wheel, cost };
    }
  }
  return best;
}
