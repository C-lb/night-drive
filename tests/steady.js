// Drives a while and says how steadily: speed on the straights, speed in the corners, and
// whether it ever stopped. A straight is all of the road but what a comfortable car needs to
// slow down for a corner and to get its speed back after it, or after the start.

import { drive } from './driving.js';

const BEFORE = 200, AFTER = 230; // metres from a corner, in which speed may be other than the limit's
const KMH = 3.6;

export function driveSteadily(options) {
  const trail = []; // {at: metres driven, v, limit, turning, gap}
  let metres = 0, stopped = 0, stops = 0, standing = true;
  const seen = drive({ ...options, each({ time, state, seg, controls, others }) {
    metres += state.speed / 60;
    const slow = state.speed < 1;
    if (slow && !standing) stops++;
    if (slow && metres > 50) stopped += 1 / 60;
    standing = slow;
    trail.push({ at: metres, v: state.speed, limit: seg.limit, turning: seg.kind === 'junction' && seg.turn !== 'straight', time });
    options.each?.({ time, state, seg, controls, others });
  } });
  // Corners first: from the bend's beginning to its end
  const corners = [];
  for (const p of trail) {
    if (!p.turning) continue;
    const last = corners.at(-1);
    if (last && p.at - last.to < 5) { last.to = p.at; last.slowest = Math.min(last.slowest, p.v); } else corners.push({ from: p.at, to: p.at, slowest: p.v, time: p.time });
  }
  const real = corners.filter(c => c.to - c.from > 8); // else it only looked like one, passing over a junction
  const straight = { frames: 0, over80: 0, over75: 0, slowest: Infinity, when: 0 };
  let k = 0;
  for (const p of trail) {
    while (k < real.length && p.at > real[k].to + AFTER) k++;
    if (p.at < AFTER || p.at > metres - BEFORE || (real[k] && p.at > real[k].from - BEFORE)) continue;
    straight.frames++;
    const kmh = p.v * KMH;
    if (kmh >= 80 - 0.05) straight.over80++;
    if (kmh >= 75) straight.over75++;
    if (kmh < straight.slowest) { straight.slowest = kmh; straight.when = +p.time.toFixed(1); }
  }
  return {
    ...seen, stops, stopped,
    straight: { ...straight, over80: straight.over80 / straight.frames, over75: straight.over75 / straight.frames, share: straight.frames / trail.length },
    corners: real.map(c => ({ slowest: c.slowest * KMH, time: +c.time.toFixed(1) })),
    slowestCorner: Math.min(...real.map(c => c.slowest)) * KMH,
    mean: metres / trail.length * 60 * KMH,
  };
}
