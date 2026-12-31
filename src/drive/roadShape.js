// The shape of a road seen from above: straights joined by bends that ease in and
// out, so that neither the wheel nor the car ever has to jump.
//
// A road is first a chain of corners, then each corner is rounded off by a bend
// that touches both its sides. So it ends exactly where it should, and it never
// leaves the space inside its corners.

export const wrap = a => (Math.abs(a) > Math.PI ? Math.atan2(Math.sin(a), Math.cos(a)) : a);
export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const smooth = t => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
export const smoother = t => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * t * (t * (t * 6 - 15) + 10));

export const SIDEWAYS = 2;    // m/s², what bends are driven at (see bendsOf in path.js)
const EASE_IN = 2.8;          // seconds to turn the wheel into a bend
const SHORTEST_EASE = 13;     // metres
const SHARPEST = 2.3;         // radians: a corner that turns further can't be rounded off

// A bend of length 1. Its curvature rises over a share `ramp` as a smoothstep, holds
// and falls again; this is the share of the whole turn made by u.
const risen = t => t * t * t * (1 - t / 2); // the area under a smoothstep up to t
export function turned(u, ramp) {
  if (u <= 0) return 0;
  if (u >= 1) return 1;
  const most = 1 / (1 - ramp);
  if (u < ramp) return most * ramp * risen(u / ramp);
  if (u > 1 - ramp) return 1 - most * ramp * risen((1 - u) / ramp);
  return most * (u - ramp / 2);
}
// And its curvature there, as a share of the sharpest.
const bent = (u, ramp) => (u <= 0 || u >= 1 ? 0 : smooth(Math.min(u, 1 - u) / ramp));

// How far from the corner a bend of length 1 has to begin.
export function reachOf(angle, ramp) {
  const parts = 48;
  let sum = 0;
  for (let n = 0; n <= parts; n++) sum += (n === 0 || n === parts ? 1 : n % 2 ? 4 : 2) * Math.cos(angle * (turned(n / parts, ramp) - 0.5));
  return sum / (3 * parts) / (2 * Math.cos(angle / 2));
}

// A bend through `angle` with this radius at its tightest: { angle, length, ramp, reach, radius }.
// Small angles get a wider one, because easing in and out takes a while.
export function bendFor(angle, radius) {
  const size = Math.abs(angle), ease = Math.max(SHORTEST_EASE, EASE_IN * Math.sqrt(SIDEWAYS * radius));
  if (size * radius < ease) radius = ease / size;
  const length = size * radius + Math.min(ease, size * radius), ramp = Math.min(0.5, ease / length);
  return { angle, length, ramp, radius, reach: size < SHARPEST ? length * reachOf(size, ramp) : Infinity };
}

// Rounds the corners of a chain of points [{x, z}]. `wish(n, angle)` is the radius it
// would like at corner n and `tightest` the least it may have. Returns { bends, length },
// each bend with `from`, the metres along the road where it begins; null if a corner has no room.
export function roundCorners(points, wish, tightest) {
  const last = points.length - 1, legs = [], headings = [];
  for (let n = 0; n < last; n++) {
    const dx = points[n + 1].x - points[n].x, dz = points[n + 1].z - points[n].z;
    legs.push(Math.hypot(dx, dz));
    headings.push(Math.atan2(dx, dz));
  }
  const least = [0];
  for (let n = 1; n < last; n++) {
    const angle = wrap(headings[n] - headings[n - 1]);
    if (Math.abs(angle) >= SHARPEST) return null;
    least.push(Math.abs(angle) < 1e-9 ? 0 : bendFor(angle, tightest).reach);
  }
  least.push(0);
  const spare = legs.map((leg, n) => leg - least[n] - least[n + 1]);
  if (spare.some(s => s < 0)) return null;
  const bends = [];
  let at = 0, used = 0; // metres along the road, and of this leg already taken by the last bend
  for (let n = 1; n < last; n++) {
    const angle = wrap(headings[n] - headings[n - 1]), leg = legs[n - 1];
    if (Math.abs(angle) < 1e-9) { at += leg - used; used = 0; continue; }
    // Half of what is left on a leg is for the next corner, unless that is the end.
    const room = Math.min(leg - Math.max(used, n > 1 ? least[n - 1] + spare[n - 1] / 2 : 0), least[n] + spare[n] * (n + 1 < last ? 0.5 : 1));
    let bend = bendFor(angle, Math.max(tightest, wish(n, angle)));
    for (let radius = bend.radius; bend.reach > room; bend = bendFor(angle, radius)) {
      radius = Math.max(tightest, radius * 0.94);
      if (radius === tightest) { bend = bendFor(angle, tightest); break; }
    }
    if (bend.reach > room + 1e-6) return null;
    at += leg - used - bend.reach;
    bends.push({ ...bend, from: at, corner: n });
    at += bend.length;
    used = bend.reach;
  }
  return { bends, length: at + legs[last - 1] - used };
}

// The line itself, as arrays with even steps of at most `step`: x, z, heading
// (unbroken, so it may pass π) and curvature, positive to the left.
export function traceRoad(start, heading, end, { bends, length }, step) {
  const parts = Math.ceil(length / step), ds = length / parts;
  const x = new Float64Array(parts + 1), z = new Float64Array(parts + 1), h = new Float64Array(parts + 1), k = new Float64Array(parts + 1);
  let next = 0, base = heading; // the bend that s is in or before, and the direction it starts in
  const headingAt = s => {
    while (next < bends.length && s >= bends[next].from + bends[next].length) base += bends[next++].angle;
    const bend = bends[next];
    return bend && s > bend.from ? base + bend.angle * turned((s - bend.from) / bend.length, bend.ramp) : base;
  };
  let px = 0, pz = 0, before = headingAt(0);
  h[0] = before;
  for (let n = 1; n <= parts; n++) {
    const middle = headingAt((n - 0.5) * ds), after = headingAt(n * ds);
    px += (Math.sin(before) + 4 * Math.sin(middle) + Math.sin(after)) * ds / 6;
    pz += (Math.cos(before) + 4 * Math.cos(middle) + Math.cos(after)) * ds / 6;
    x[n] = px; z[n] = pz; h[n] = before = after;
    const bend = bends[next];
    k[n] = bend && n * ds > bend.from ? Math.sign(bend.angle) / bend.radius * bent((n * ds - bend.from) / bend.length, bend.ramp) : 0;
  }
  // What rounding has left over, a few millimetres, is shared out.
  const ex = end.x - start.x - px, ez = end.z - start.z - pz;
  for (let n = 0; n <= parts; n++) { x[n] += start.x + ex * n / parts; z[n] += start.z + ez * n / parts; }
  return { x, z, heading: h, curvature: k, step: ds, last: parts, error: Math.hypot(ex, ez) };
}
