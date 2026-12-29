// What the car can run into. Everything solid is a convex shape seen from above:
//
//   solid   {x, z, reach, points: [[x, z], ...]}   reach: how far its corners are from x, z
//           and `was`, the same a step ago, if it has moved
//
// Points go round it either way. Nothing here knows how high a thing is.

import { LENGTH, WIDTH } from '../drive/car.js';

export function solidOf(points) {
  const x = points.reduce((sum, p) => sum + p[0], 0) / points.length, z = points.reduce((sum, p) => sum + p[1], 0) / points.length;
  return { x, z, points, reach: Math.max(...points.map(p => Math.hypot(p[0] - x, p[1] - z))) };
}

// A box `wide` across and `long` along its heading
export function boxAt(x, z, heading, wide, long) {
  const sin = Math.sin(heading), cos = Math.cos(heading), a = wide / 2, b = long / 2;
  const at = (left, ahead) => [x + cos * left + sin * ahead, z - sin * left + cos * ahead];
  return { x, z, reach: Math.hypot(a, b), points: [at(a, b), at(-a, b), at(-a, -b), at(a, -b)] };
}
export const carBox = pose => boxAt(pose.x, pose.z, pose.heading, WIDTH, LENGTH);

// The shortest way to push `a` out of `b`: {depth, x, z}, or null if they are apart.
export function overlap(a, b) {
  if (Math.hypot(a.x - b.x, a.z - b.z) > a.reach + b.reach) return null;
  let best = null;
  for (const { points } of [a, b]) {
    for (let n = 0; n < points.length; n++) {
      const [px, pz] = points[n], [qx, qz] = points[(n + 1) % points.length], long = Math.hypot(qx - px, qz - pz);
      if (long < 1e-6) continue;
      const nx = (qz - pz) / long, nz = (px - qx) / long;
      let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
      for (const p of a.points) { const d = p[0] * nx + p[1] * nz; a0 = Math.min(a0, d); a1 = Math.max(a1, d); }
      for (const p of b.points) { const d = p[0] * nx + p[1] * nz; b0 = Math.min(b0, d); b1 = Math.max(b1, d); }
      const up = b1 - a0, down = a1 - b0;
      if (up <= 0 || down <= 0) return null;
      const depth = Math.min(up, down), sign = up < down ? 1 : -1;
      if (!best || depth < best.depth) best = { depth, x: nx * sign, z: nz * sign };
    }
  }
  return best;
}

export const isClear = (pose, solids) => { const box = carBox(pose); return !solids.some(s => overlap(box, s)); };

const SCRAPE = 1.5;    // m/s below which the car may slide along what it leans on
const NUDGE = 0.04;    // metres it may be pushed aside in one step
const SIDEWAYS = 0.35; // how much of the push may be along the car

// What came of moving from `old` to `now`: null, {hit: true}, or {x, z}, a push aside.
// Only what gets closer counts, so a car that already touches something can drive off. It
// makes no difference which of the two moved, but nobody slides along what moves.
export function meet(old, now, solids) {
  const box = carBox(now);
  let push = null, was = null;
  for (const solid of solids) {
    const touch = overlap(box, solid);
    if (!touch) continue;
    was ??= carBox(old);
    if (touch.depth <= (overlap(was, solid.was ?? solid)?.depth ?? 0) + 1e-6) continue;
    const along = Math.abs(touch.x * Math.sin(now.heading) + touch.z * Math.cos(now.heading));
    if (push || solid.was || Math.abs(now.speed) > SCRAPE || touch.depth > NUDGE || along > SIDEWAYS) return { hit: true };
    push = { x: touch.x * (touch.depth + 1e-4), z: touch.z * (touch.depth + 1e-4) };
  }
  if (push && solids.some(s => overlap(carBox({ ...now, x: now.x + push.x, z: now.z + push.z }), s)?.depth > 1e-3)) return { hit: true };
  return push;
}

// Moves a point at least `room` metres away from everything solid. Returns [x, z].
export function keepOut(x, z, room, solids) {
  for (let round = 0; round < 3; round++) {
    let moved = false;
    for (const solid of solids) {
      if (Math.hypot(x - solid.x, z - solid.z) > solid.reach + room) continue;
      const away = outOf(x, z, solid.points);
      if (away.far >= room) continue;
      x += away.x * (room - away.far);
      z += away.z * (room - away.far);
      moved = true;
    }
    if (!moved) break;
  }
  return [x, z];
}

// How far a point is outside a shape, negative inside, and the way straight out.
function outOf(x, z, points) {
  let inside = true, near = null, wall = null, turn = 0;
  for (let n = 0; n < points.length; n++) { const [ax, az] = points[n], [bx, bz] = points[(n + 1) % points.length]; turn += ax * bz - bx * az; }
  for (let n = 0; n < points.length; n++) {
    const [ax, az] = points[n], [bx, bz] = points[(n + 1) % points.length], ex = bx - ax, ez = bz - az, long = Math.hypot(ex, ez);
    if (long < 1e-6) continue;
    const nx = Math.sign(turn) * ez / long, nz = -Math.sign(turn) * ex / long, out = (x - ax) * nx + (z - az) * nz;
    if (out > 0) inside = false;
    if (!wall || out > wall.far) wall = { far: out, x: nx, z: nz };
    const t = Math.min(1, Math.max(0, ((x - ax) * ex + (z - az) * ez) / long ** 2)), dx = x - ax - ex * t, dz = z - az - ez * t, far = Math.hypot(dx, dz);
    if (!near || far < near.far) near = { far, x: far > 1e-9 ? dx / far : nx, z: far > 1e-9 ? dz / far : nz };
  }
  return inside ? wall : near;
}
