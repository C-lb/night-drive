// Which pieces of the city to have, and the order to build them in. No three here.
//
// Along a street one sees far, and past the houses not at all, so the city is kept in a
// ring round the car and along the streets that lead away from it.

export const VIEW = { ring: 330, ahead: 560, behind: 230, slack: 70 }; // metres
const key = (i, j) => `${i},${j}`;

// How far a point is from a piece's rectangle, each way
function awayFrom(plan, i, j, x, z) {
  const x0 = plan.streetX(i).centre - x, x1 = plan.streetX(i + 1).centre - x, z0 = plan.streetZ(j).centre - z, z1 = plan.streetZ(j + 1).centre - z;
  return { dx: x0 > 0 ? x0 : x1 < 0 ? x1 : 0, dz: z0 > 0 ? z0 : z1 < 0 ? z1 : 0 };
}

// How much a piece matters to someone at x, z facing `heading`: 0 at once, 1 at the edge
// of what is wanted, more beyond.
export function weightOf(plan, i, j, { x, z, heading }) {
  const { dx, dz } = awayFrom(plan, i, j, x, z), far = Math.hypot(dx, dz), fx = Math.sin(heading), fz = Math.cos(heading);
  if (far === 0) return 0;
  const ahead = (dx * fx + dz * fz) / far;
  const ring = VIEW.ring * (0.8 + 0.2 * ahead);
  // Straight along either direction of the streets
  const along = Math.min(Math.abs(dx), Math.abs(dz)) < 12 ? (ahead > 0.6 ? VIEW.ahead : ahead < -0.6 ? VIEW.behind : 380) : 0;
  return far / Math.max(ring, along);
}

// Pieces wanted from a place, nearest first. Those in `held` stay a little longer.
export function wantedPieces(plan, eye, held = new Set()) {
  const { i: ci, j: cj } = plan.blockAt(eye.x, eye.z), found = [];
  for (let i = ci - 8; i <= ci + 8; i++) for (let j = cj - 8; j <= cj + 8; j++) {
    const weight = weightOf(plan, i, j, eye), limit = held.has(key(i, j)) ? 1 + VIEW.slack / VIEW.ring : 1;
    if (weight <= limit) found.push({ i, j, key: key(i, j), weight });
  }
  return found.sort((a, b) => a.weight - b.weight);
}

// Drawn things are placed from here, so that their numbers stay small however far the car
// has gone. It moves in steps of `period`, and only when the car is well past half of one.
export function nextOrigin(origin, { x, z }, period) {
  const move = (o, v) => (Math.abs(v - o) > period * 0.75 ? Math.round(v / period) * period : o);
  const to = { x: move(origin.x, x), z: move(origin.z, z) };
  return to.x === origin.x && to.z === origin.z ? origin : to;
}
