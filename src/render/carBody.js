// The red car's shape: a small three-door hatchback of no make, as one might have been drawn
// about 1990. Numbers only, in the car's own metres: +Z ahead, +X to its left, and the
// ground at 0 midway between the wheels.
//
// `hull` is everything up to the windows and `house` what stands on it. Both are formulas
// (carSkin.js), so what lies on them, from the lamps to the seams, follows their curves.

import { AXLE, WHEEL_RADIUS } from '../drive/car.js';
import { block, box, grid, marked, pairs, plane, raised, rectangle, rounded, sheet, slab, turned } from './carShapes.js';
import { curve, facing, flankOf, noseOf, outlineOf, reach, round, skin, tailOf, topOf, wrap } from './carSkin.js';

export const ARCH = { y: WHEEL_RADIUS + 0.012, radius: WHEEL_RADIUS + 0.052 };
const steps = (n, make) => Array.from({ length: n + 1 }, (_, i) => make(i / n));
const clamp01 = v => Math.max(0, Math.min(1, v));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = t => { const u = clamp01(t); return u ** 3 * (u * (6 * u - 15) + 10); };
const hump = t => Math.exp(-t * t);
const wheelAt = z => (z > 0 ? AXLE : -AXLE);

// ---- The hull ----

const WAIST = curve([0.2, 0.782], [0.34, 0.822], [0.5, 0.84], [0.62, 0.844], [0.74, 0.834], [0.86, 0.81], [0.97, 0.768]);
const flared = (y, z) => 0.024 * ease(1 - (Math.hypot(y - ARCH.y, z - wheelAt(z)) - ARCH.radius) / 0.2);
// Half its width: fullest at the doors, hollowed a little under a line that climbs to the tail
const LINE = { high: 0.045, at: z => 0.735 - 0.018 * z };
const half = (y, z) => WAIST(y) - 0.012 * (z + 0.1) ** 2 + flared(y, z) - 0.006 * hump((y - 0.575) / 0.07) - 0.009 * ease((y - LINE.at(z)) / LINE.high);

const STERN = curve([0.2, 0.03], [0.55, 0], [0.75, 0.012], [0.93, 0.06], [1, 0.1]);
const PLATE = { y: 0.695, wide: 0.25, high: 0.105 };
const sunk = (x, y) => ease((PLATE.wide - Math.abs(x)) / 0.022 + 0.5) * ease((PLATE.high - Math.abs(y - PLATE.y)) / 0.022 + 0.5);
const stern = (x, y) => -2.005 + 0.075 * (x / 0.8) ** 2 + STERN(y) - 0.014 * hump((y - 0.925) / 0.022) + 0.026 * sunk(x, y);
const BOW = curve([0.2, 0.03], [0.5, 0], [0.62, 0.012], [0.72, 0.06], [0.82, 0.2]);
const bow = (x, y) => 2.045 - 0.11 * (x / 0.8) ** 2 - BOW(y);

const DECK = curve([-2, 0.952], [-1.4, 0.955], [-0.4, 0.948], [0.6, 0.932], [1, 0.908], [1.5, 0.852], [1.9, 0.775], [2.1, 0.725]);
const raisedBonnet = (x, z) => 0.009 * ease((0.44 - Math.abs(x)) / 0.24) * ease((z - 0.9) / 0.2) * ease((2.02 - z) / 0.25);
const deck = (x, z) => DECK(z) - 0.045 * (x / 0.8) ** 2 + raisedBonnet(x, z);

const sides = (x, y, z, out = 0) => Math.abs(x) - half(y, z) - out;
const ends = (x, y, z, out = 0) => (z > 0 ? z - bow(x, y) : stern(x, y) - z) - out;
const cornerOf = z => (z > 0 ? 0.23 : 0.17);
export const hull = (x, y, z) => round(round(sides(x, y, z), ends(x, y, z), cornerOf(z)), y - deck(x, z), 0.07);

// ---- The windows and roof ----

const LEAN_IN = curve([0.84, 0.788], [0.95, 0.752], [1.1, 0.699], [1.25, 0.634], [1.34, 0.582]);
const SCREEN = curve([0.84, 1.13], [0.95, 0.94], [1.1, 0.665], [1.25, 0.375], [1.34, 0.19]);
const HATCH = curve([0.84, -1.97], [0.95, -1.905], [1.1, -1.755], [1.25, -1.55], [1.34, -1.4]);
const wide = (y, z) => LEAN_IN(y) - 0.012 * (z + 0.5) ** 2;
const ROOF = 1.375;
const roof = (x, z) => ROOF - 0.038 * (x / 0.6) ** 2 - 0.036 * ((z + 0.58) / 0.82) ** 2;
export const house = (x, y, z) => round(
  round(Math.abs(x) - wide(y, z), z > -0.6 ? z - SCREEN(y) + 0.1 * (x / 0.7) ** 2 : HATCH(y) + 0.055 * (x / 0.7) ** 2 - z, 0.12), y - roof(x, z), 0.08);

// Openings, below 0 inside. The side ones go by height, then distance ahead.
const HOLES = {
  screen: (x, y) => round(round(Math.abs(x) - LEAN_IN(y) + 0.075, y - 1.288, 0.06), 0.962 - y, 0.05),
  hatch: (x, y) => round(round(Math.abs(x) - LEAN_IN(y) + 0.1, y - 1.3, 0.05), 0.99 - y, 0.065),
  door: (y, z) => round(round(z - SCREEN(y) + 0.215, -0.42 - z, 0.03), round(y - 1.272, 0.966 - y, 0.03), 0.035),
  quarter: (y, z) => round(round(z + 0.5, HATCH(y) + 0.3 - z, 0.03), round(y - 1.265, 0.972 - y, 0.03), 0.045),
};
const besideScreen = (x, y) => Math.abs(x) < LEAN_IN(y) - 0.052;
export function openings([x, y, z]) {
  if (z > 0.12 && besideScreen(x, y)) return HOLES.screen(x, y);
  if (z < -1.25 && besideScreen(x, y)) return HOLES.hatch(x, y);
  return Math.abs(x) > 0.5 ? Math.min(HOLES.door(y, z), HOLES.quarter(y, z)) : 1;
}

// ---- Bumpers ----

const BUMPER = { low: 0.262, high: 0.572 };
export const bumpers = (x, y, z) => round(round(sides(x, y, z, 0.01), ends(x, Math.min(y, 0.6), z, 0.046), cornerOf(z) + 0.03), Math.abs(y - (BUMPER.low + BUMPER.high) / 2) - (BUMPER.high - BUMPER.low) / 2, 0.035);
const offWheels = (y, z, more = 0) => Math.hypot(y - ARCH.y, z - wheelAt(z)) - ARCH.radius - more;

// ---- Lamps ----

// Wrapped round the corners; below 0 inside. marks on them are metres out from the inner
// edge along the lamp, and up from its lower one: carMaterials.js draws what is behind.
export const TAIL_LAMP = { inner: 0.4, low: 0.628, high: 0.802, end: -1.7 };
export const HEAD_LAMP = { inner: 0.42, low: 0.606, high: 0.712, end: 1.76 };
const lampHole = ({ inner, low, high, end }) => ([x, y, z]) => round(round(y - high, low - y, 0.02), round(inner - Math.abs(x), end < 0 ? z - end : end - z, 0.02), 0.025);
export const tailHole = lampHole(TAIL_LAMP), headHole = lampHole(HEAD_LAMP);

const AXIS = [-1.32, 1.2]; // down the middle, where rays to the surface start
function lens(lamp, hole) {
  const back = lamp.end < 0, fans = steps(18, t => lerp(0.3, 1, t)), heights = () => steps(6, t => lerp(lamp.low - 0.004, lamp.high + 0.004, t));
  const stations = back ? [AXIS[0]] : [AXIS[1]], columns = wrap(hull, back
    ? { axis: AXIS, stations, fan: { back: fans, front: [] }, heights } : { axis: AXIS, stations, fan: { back: [], front: [...fans].reverse().map(t => 1 - t) }, heights });
  // How far out along the lamp each column is, measured halfway up
  const at = columns.map(rays => { const { from, dir } = rays[3], far = reach(hull, from, dir); return [from[0] + dir[0] * far, from[2] + dir[2] * far]; });
  const run = at.map((p, n) => (n ? Math.hypot(p[0] - at[n - 1][0], p[1] - at[n - 1][1]) : 0)).reduce((sums, d) => [...sums, (sums.at(-1) ?? 0) + d], []);
  const start = (() => { const n = at.findIndex(([x], k) => k && (x - lamp.inner) * (at[k - 1][0] - lamp.inner) <= 0); return lerp(run[n - 1], run[n], (lamp.inner - at[n - 1][0]) / (at[n][0] - at[n - 1][0])); })();
  const rows = columns.map((rays, n) => rays.map(ray => ({ ...ray, mark: [(run[n] - start) * (back ? 1 : -1), ray.from[1] - lamp.low] })));
  const cover = h => ({ h, keep: p => -hole(p) });
  return { lens: skin(hull, rows, cover(0.005)), rows };
}

// ---- Drawing on it ----

const flank = flankOf(hull), tail = tailOf(hull, -1.4), nose = noseOf(hull, 1.3), top = topOf(hull, 0.68), side = flankOf(house), screen = noseOf(house, -0.5), hatch = tailOf(house, -0.7), roofTop = topOf(house, 1.05);
const bumperBack = tailOf(bumpers, -1.4), bumperFront = noseOf(bumpers, 1.3);

// A strip along a path of [a, b], bending with the surface under it: `profile` is
// [across, height], from its left side as one goes along to its right.
function strip(surface, path, profile) {
  const points = path.slice(1).flatMap(([a, b], n) => { const [c, d] = path[n], count = Math.max(1, Math.ceil(Math.hypot(a - c, b - d) / 0.04)); return steps(count, t => [lerp(c, a, t), lerp(d, b, t)]).slice(n ? 1 : 0); });
  return grid(profile.map(([across, h]) => points.map(([a, b], n) => {
    const [p, q] = [points[Math.max(0, n - 1)], points[Math.min(points.length - 1, n + 1)]], u = q[0] - p[0], v = q[1] - p[1], size = Math.hypot(u, v);
    return surface(a - v / size * across, b + u / size * across, h);
  })));
}
// A dark line where two panels meet
const seam = (surface, path, wide = 0.0042, h = 0.0008) => strip(surface, path, [[-wide / 2, h], [wide / 2, h]]);
// Something flat with rounded edges, laid along a path
const band = (surface, path, wide, h) => strip(surface, path, [[-wide / 2, 0], [-wide / 2 + 0.001, h * 0.6], [-wide / 2 + 0.004, h], [wide / 2 - 0.004, h], [wide / 2 - 0.001, h * 0.6], [wide / 2, 0]]);
const bent = (points, radius) => { // a path with its corners rounded
  const closed = rounded([...points], radius, 4);
  return [points[0], ...closed.slice(5, -5), points.at(-1)];
};
const bar = (surface, w, h, a, b, low, high, bevel = 0.004, corner = 0) => slab(surface, corner ? rounded(rectangle(w, h, a, b), corner) : rectangle(w, h, a, b), low, high, bevel);
const RUBBER = [[-0.003, 0.0005], [0.001, 0.004], [0.012, 0.0045], [0.017, 0.001], [0.018, -0.05]];
const rubber = (surface, hole, middle, count) => raised(surface, outlineOf(hole, middle, count), RUBBER, { open: true });

// A lip rolled round the wheel arch and into it
function lip(z) {
  const profile = [[0.03, 0.0004], [0.02, 0.003], [0.007, 0.0065], [-0.003, 0.005], [-0.008, -0.004], [-0.009, -0.05]];
  return grid(steps(30, t => {
    const angle = lerp(-0.2, Math.PI + 0.2, t), c = Math.cos(angle), s = Math.sin(angle), base = flank(ARCH.y + (ARCH.radius + 0.002) * s, z + (ARCH.radius + 0.002) * c);
    return profile.map(([out, h]) => { const y = ARCH.y + (ARCH.radius + out) * s, along = z + (ARCH.radius + out) * c; return out > 0 ? flank(y, along, h) : [base[0] + h, y, along]; });
  }));
}
// The dark inside of the arch, seen past the wheel, and the wall at its end
const archAt = (z, t) => { const angle = Math.PI * (1.08 - 1.16 * t); return [ARCH.y + (ARCH.radius + 0.004) * Math.sin(angle), z + (ARCH.radius + 0.004) * Math.cos(angle)]; };
const archWall = z => grid(steps(16, t => [[0.42, 0.2, archAt(z, t)[1]], [0.42, ...archAt(z, t)]]));
const liner = z => grid(steps(16, t => {
  const [y, along] = archAt(z, t);
  const out = 0.42 + reach((...p) => Math.min(hull(...p), bumpers(...p)),[0.42, y, along], [1, 0, 0]);
  return [[0.42, y, along], [Math.min(0.835, out - 0.004), y, along]];
}));

// Rounded things that hang in the air: `body` round `middle`, looked at along X. `size` is
// about half its measure each way, to spread the triangles by.
function lump(body, middle, [sx, sy, sz], { round: n = 16, long = 6, h = 0 } = {}) {
  const at = [0, 1, 2].map(k => middle[k]), rows = steps(long, t => {
    const polar = (t - 0.5) * Math.PI, r = Math.cos(polar);
    return steps(n, s => { const a = s * 2 * Math.PI, d = [Math.sin(polar) * sx, Math.sin(a) * r * sy, Math.cos(a) * r * sz], size = Math.hypot(...d); return { from: at, dir: d.map(v => v / size) }; });
  });
  return skin(body, rows, { h });
}

// A long rounded thing that lies across the car, looked at from a line through it: `spine(x)`
// is that line's [height, distance ahead], and the rays go [up, ahead] in the ratio `flat` to 1.
function loaf(body, half, spine, flat, { long = 40, round: n = 36 } = {}) {
  const ring = (x, tilt) => steps(n, s => { const a = s * 2 * Math.PI, d = [Math.sin(tilt), Math.sin(a) * Math.cos(tilt) * flat, Math.cos(a) * Math.cos(tilt)], size = Math.hypot(...d), [y, z] = spine(x); return { from: [x, y, z], dir: d.map(v => v / size) }; });
  const caps = steps(8, t => t * Math.PI / 2);
  return skin(body, [...caps.map(t => ring(-half, t - Math.PI / 2)), ...steps(long, t => ring(lerp(-half, half, t), 0)).slice(1, -1), ...caps.map(t => ring(half, t))]);
}

const MIRROR = [0.888, 1.005, 0.6];
const MIRROR_WAY = [-0.9701, 0, 0.2425]; // along its glass, which is turned a little to the driver
export const mirrorCase = (x, y, z) => { const [u, v, w] = [x - MIRROR[0], y - MIRROR[1] - 0.05 * (x - MIRROR[0]), z - MIRROR[2] + 0.25 * (x - MIRROR[0])]; return round(round(Math.abs(u) - 0.09 + 0.1 * Math.max(0, w), Math.abs(v) - 0.058 + 0.35 * Math.max(0, w) ** 1.2, 0.035), Math.abs(w) - 0.05, 0.045); };
// The lip that carries the roof on past the back window
const WING = [0, 1.33, -1.505];
const wing = (x, y, z) => { const w = z - WING[2]; return round(round(Math.abs(x) - 0.545 - 0.12 * w, Math.abs(w) - 0.14, 0.06), Math.abs(y - WING[1] + 0.05 * (x / 0.6) ** 2 + 0.05 * w - 0.35 * Math.max(0, -w - 0.02) ** 2) - 0.017 - 0.03 * (w + 0.14), 0.016); };

function wrapped(body, heights, over, options = {}, plan = {}) {
  const arch = (z, n) => [...steps(n, t => z - Math.cos(t * Math.PI) * (ARCH.radius + 0.002)), ...[0.025, 0.05, 0.075, 0.1, 0.13, 0.17, 0.21].flatMap(d => [z - ARCH.radius - d, z + ARCH.radius + d])];
  const stations = [AXIS[0] - 0.36, AXIS[0] - 0.2, ...arch(-AXLE, 22), ...steps(8, t => lerp(-0.62, 0.62, t)), ...arch(AXLE, 22)].filter(z => z > AXIS[0] && z < AXIS[1]).sort((p, q) => p - q);
  return skin(body, wrap(body, { axis: AXIS, stations: plan.stations ?? stations, heights, over, fan: { back: steps(28, t => t), front: steps(28, t => t), ...plan.fan } }), options);
}

// Where the hull is looked at, for a column that meets it at [x, z]. The rows lie along the
// line under the windows and close together there, and no two columns side by side differ
// much, or the light would break on the triangles between them.
export function rowsAt(z, x) {
  const low = 0.205 + 0.095 * ease((Math.abs(z) - AXLE) / 0.25); // behind the bumpers it stops short of their lower edge
  const top = deck(Math.min(0.78, x), z) - 0.022, line = LINE.at(z), under = steps(12, t => t * 0.95).map(t => lerp(low, line - 0.012, t));
  const rows = [...under, ...[-0.002, 0.008, 0.016, 0.0225, 0.029, 0.037, 0.047].map(up => line + up), ...[0.25, 0.5, 0.75, 1].map(t => lerp(line + 0.047, Math.max(top, line + 0.06), t))];
  return rows.map((y, n) => Math.min(y, top - (rows.length - 1 - n) * 0.003));
}

function outside() {
  const shell = wrapped(hull, rowsAt, [0.985, 0.96, 0.93, 0.88, 0.8, 0.7, 0.6, 0.52, 0.47, 0.43, 0.38, 0.32, 0.2, 0], {
    keep: ([x, y, z]) => Math.min(y > 0.84 ? house(x, 0.93, z) + 0.028 : 1, Math.abs(x) > 0.5 ? offWheels(y, z) : 1),
  });
  const roofHeights = () => [0.8, ...steps(14, t => lerp(0.9, 1.25, t)), 1.265, 1.28, 1.29, 1.3, 1.31, 1.32, 1.328];
  const ROOF_OVER = [0.985, 0.96, 0.92, 0.86, 0.76, 0.6, 0.4, 0.2, 0], houseAxis = [-1.05, -0.05];
  const roofRays = wrap(house, { axis: houseAxis, stations: steps(18, t => lerp(houseAxis[0], houseAxis[1], t)), fan: { back: steps(30, t => t), front: steps(36, t => t) }, heights: roofHeights, over: ROOF_OVER });
  return { shell, roofRays, cabin: skin(house, roofRays, { keep: openings }), glass: skin(house, roofRays, { h: -0.003, keep: p => 0.006 - openings(p) }) };
}

const BUMPER_ROWS = [BUMPER.low, 0.268, 0.28, 0.3, 0.325, 0.35], BUMPER_UPPER = [0.35, 0.39, 0.42, 0.46, 0.5, 0.53, 0.55, 0.562, 0.569];
function bumper(heights, over = []) {
  const fan = { back: steps(22, t => t), front: steps(22, t => t) }, keep = ([, y, z]) => Math.min(offWheels(y, z, 0.004), Math.abs(z) - 1.36);
  return ['back', 'front'].flatMap((end, n) => [skin(bumpers, wrap(bumpers, { axis: AXIS, heights: () => heights, over, stations: [AXIS[n]], fan: { back: [], front: [], [end]: fan[end] } }), { keep })]);
}

const WINDOWS = [[screen, HOLES.screen, [0, 1.12]], [hatch, HOLES.hatch, [0, 1.13]]];
const SIDE_WINDOWS = [[side, HOLES.door, [1.1, 0]], [side, HOLES.quarter, [1.1, -0.95]]];

// What there is to sit on and look at inside. The driver is on the right.
const DRIVER = -0.36;
function inside(roofRays) {
  const seatBack = (x, z, w, low, high, tilt) => slab(plane([x, low, z], [-1, 0, 0], [0, Math.cos(tilt), -Math.sin(tilt)]), rounded([[-w / 2, 0], [w / 2, 0], [w / 2 - 0.03, high - low], [0.03 - w / 2, high - low]], 0.09), -0.11, 0.01, 0.03);
  const head = (x, z, y) => slab(plane([x, y, z], [-1, 0, 0], [0, 0.98, -0.2]), rounded(rectangle(0.27, 0.17), 0.06), -0.09, 0, 0.025);
  const ring = (radius, tube, n = 24, m = 6) => grid(steps(m, t => steps(n, s => { const a = -s * 2 * Math.PI, b = t * 2 * Math.PI, r = radius + tube * Math.cos(b); return [r * Math.cos(a), r * Math.sin(a), tube * Math.sin(b)]; })));
  const placed = (shape, [x, y, z], tilt) => { const out = [], c = Math.cos(tilt), s = Math.sin(tilt); for (let i = 0; i < shape.length; i += 3) out.push(x + shape[i], y + shape[i + 1] * c - shape[i + 2] * s, z + shape[i + 1] * s + shape[i + 2] * c); return out; };
  const lining = wrap(hull, { axis: [-1.3, 0.8], stations: steps(8, t => lerp(-1.3, 0.8, t)), fan: { back: steps(5, t => t), front: [] }, heights: () => [0.3, 0.5, 0.7, 0.85, 0.915] });
  const dash = [[0.9, 0.5], [0.62, 0.5], [0.56, 0.7], [0.55, 0.86], [0.6, 0.925], [0.74, 0.935], [0.9, 0.86]];
  const withinRubber = p => openings(facing(house, p).map((v, k) => p[k] + 0.032 * v)) + 0.036; // the lining's holes are smaller than the windows, so that its edge meets the rubber
  const cabin = [
    ...pairs([skin(house, roofRays, { h: -0.032, keep: withinRubber, inside: true }), skin(hull, lining, { h: -0.06, inside: true })]),
    box(1.5, 0.02, 2.4, 0, 0.3, -0.4), box(1.5, 0.56, 0.02, 0, 0.59, 0.8), slab(plane([-0.7, 0, 0], [0, 0, 1], [0, -1, 0]), dash.map(([z, y]) => [z, -y]), 0, 1.4, 0.004), // floor, the wall behind the engine, dashboard
    grid(steps(24, t => { const x = lerp(-0.72, 0.72, t), glass = screen(x, 0.93, -0.012); return [[x, 0.935, 0.72], [x, 0.93, Math.max(0.73, glass[2])]]; })), // from the dashboard to the foot of the windscreen
    slab(plane([DRIVER, 0.935, 0.62], [0, 0, 1], [1, 0, 0]), rounded(rectangle(0.16, 0.34), 0.05), 0, 0.045, 0.012), // hood over the dials
    box(0.2, 0.18, 0.9, 0, 0.42, 0.1), box(0.012, 0.13, 0.012, 0, 0.55, 0.22), // tunnel and gear lever
    ...[DRIVER, -DRIVER].flatMap(x => [seatBack(x, -0.3, 0.48, 0.5, 0.98, 0.24), head(x, -0.42, 1.045), box(0.16, 0.12, 0.012, x, 0.97, -0.4), slab(plane([x, 0.42, -0.05], [0, 0, 1], [1, 0, 0]), rounded(rectangle(0.5, 0.48), 0.08), 0, 0.13, 0.04)]),
    ...[-0.36, 0.36].map(x => seatBack(x, -1.12, 0.6, 0.45, 0.945, 0.3)), slab(plane([0, 0.4, -0.86], [0, 0, 1], [1, 0, 0]), rounded(rectangle(0.46, 1.2), 0.07), 0, 0.12, 0.04),
    box(1.26, 0.02, 0.5, 0, 0.915, -1.53), // the shelf behind
    placed(ring(0.175, 0.014), [DRIVER, 0.86, 0.42], -0.42), placed(block([[-0.17, -0.025, -0.01], [0.17, -0.025, -0.01], [0.17, -0.025, 0.01], [-0.17, -0.025, 0.01], [-0.17, 0.025, -0.01], [0.17, 0.025, -0.01], [0.17, 0.025, 0.01], [-0.17, 0.025, 0.01]]), [DRIVER, 0.86, 0.42], -0.42),
    slab(screen, rounded(rectangle(0.2, 0.05, 0, 1.262), 0.015), -0.075, -0.05, 0.006), // mirror
  ];
  // marks: across and up the dials, then the clock and radio from 2 on
  const face = (x, y, z, w, h, from) => marked(sheet(plane([x, y, z], [-1, 0, 0], [0, 0.96, 0.28]), rectangle(w, h), 0), ([px, py]) => [from + (x - px) / w + 0.5, (py - y) / (h * 0.96) + 0.5]);
  return { cabin, dials: [face(DRIVER, 0.9, 0.545, 0.27, 0.085, 0), face(0, 0.8, 0.542, 0.17, 0.05, 2)] };
}

// Everything but the wheels: {part: [shapes]}. plate: [width, height] of its number plates
export function bodyParts(plate = [0.33, 0.165]) {
  const { shell, roofRays, cabin, glass } = outside(), { cabin: trimmed, dials } = inside(roofRays), rear = lens(TAIL_LAMP, tailHole), front = lens(HEAD_LAMP, headHole);
  const over = [0.985, 0.95, 0.9];
  const lampEdge = ({ rows }, hole) => skin(hull, rows, { h: 0.0025, keep: [p => 0.009 - hole(p), p => 0.009 + hole(p)] });
  const plateOn = (surface, y, turn, half) => { const p = surface(0, y, 0.004), at = plane(p, [turn, 0, 0], [0, 1, 0]), [w, h] = plate; return [marked(sheet(at, rectangle(w, h), 0.008), ([x, up]) => [(turn * x / w + 0.5 + half) / 2, (up - p[1]) / h + 0.5]), raised(at, rectangle(w, h), [[-0.004, 0], [-0.004, 0.007], [0, 0.009], [0.004, 0.0082]], { open: true })]; };
  const [backPlate, backFrame] = plateOn(tail, PLATE.y, -1, 0), [frontPlate, frontFrame] = plateOn(bumperFront, 0.42, 1, 1);
  const wiper = (surface, a, b, long, lift) => [bar(surface, long, 0.012, a, b, lift, lift + 0.012, 0.003), bar(surface, long * 0.5, 0.02, a + long * 0.12, b, lift + 0.01, lift + 0.024, 0.004)];
  const mirrorFace = plane([MIRROR[0], MIRROR[1], MIRROR[2] - 0.0515], MIRROR_WAY, [0, 1, 0]);

  return {
    paint: [
      ...pairs([shell, cabin, ...bumper(BUMPER_UPPER, over), lip(AXLE), lip(-AXLE), lump(mirrorCase, MIRROR, [0.09, 0.058, 0.05], { round: 40, long: 18 }), bar(flank, 0.03, 0.17, 0.815, -0.29, 0.004, 0.024, 0.008, 0.012)]),
      loaf(wing, 0.47, x => [WING[1] - 0.05 * (x / 0.6) ** 2, WING[2]], 0.35),
    ],
    glass: [...pairs([glass])],
    trim: [
      ...pairs(bumper(BUMPER_ROWS)), ...WINDOWS.map(([surface, hole, at]) => rubber(surface, hole, at, 72)), ...pairs(SIDE_WINDOWS.map(([surface, hole, at]) => rubber(surface, hole, at, 56))),
      ...pairs([
        liner(AXLE), liner(-AXLE), archWall(AXLE), archWall(-AXLE), lampEdge(rear, tailHole), lampEdge(front, headHole),
        slab(flankOf((x, y, z) => sides(x, 0.3, z)), [[0.17, -0.86], [0.262, -0.89], [0.262, 0.89], [0.17, 0.86]], -0.06, 0.012, 0.008), // sills
        seam(flank, bent([[0.93, 0.76], [0.6, 0.735], [0.275, 0.7], [0.275, -0.44], [0.6, -0.5], [0.938, -0.475]], 0.05)), // the door
        seam(top, [[0.98, 0.735], [1.4, 0.725], [1.72, 0.69], [1.9, 0.63]]), // the bonnet
        seam(tail, bent([[0.372, 0.93], [0.372, 0.592], [0, 0.592]], 0.03)), // the tailgate
        band(bumperBack, [[0, 0.462], [0.62, 0.462]], 0.034, 0.009), band(bumperFront, [[0, 0.5], [0.6, 0.5]], 0.03, 0.009), // strips along the bumpers
        block([[0.74, 0.955, 0.64], [0.83, 0.98, 0.6], [0.83, 0.98, 0.56], [0.74, 0.955, 0.54], [0.72, 0.985, 0.63], [0.83, 1.01, 0.6], [0.83, 1.01, 0.56], [0.72, 0.985, 0.55]]), // the mirror's foot
        slab(flank, rounded(rectangle(0.045, 0.13, 0.815, -0.29), 0.012), 0.0004, 0.002, 0.001), // the hollow behind the handle
      ]),
      band(nose, [[-0.39, 0.655], [0.39, 0.655]], 0.066, 0.005), ...[0.638, 0.655, 0.672].map(y => band(nose, [[-0.38, y], [0.38, y]], 0.008, 0.012)),
      band(bumperFront, [[-0.46, 0.4], [-0.2, 0.4]], 0.06, 0.005), band(bumperFront, [[0.2, 0.4], [0.46, 0.4]], 0.06, 0.005),
      bar(tail, 0.13, 0.026, 0, PLATE.y + 0.128, 0, 0.012, 0.004, 0.008), // the tailgate's handle
      backFrame, frontFrame,
      ...wiper(hatch, -0.02, 1.018, 0.42, 0.008), turned((a, b, h) => hatch(0.15 + a, 1.0 + b, h), [[0.022, 0], [0.02, 0.022], [0.012, 0.028], [0, 0.028]], 12),
      ...wiper(screen, 0.3, 0.985, 0.52, 0.008), ...wiper(screen, -0.28, 0.985, 0.52, 0.008),
      // Underneath: the floor, what fills the car between its wheels, the silencer and what holds the rear wheels
      box(1.2, 0.08, 3.4, 0, 0.235, 0), box(1.2, 0.4, 0.9, 0, 0.44, 1.3), box(1.2, 0.27, 0.78, 0, 0.38, -1.31), box(1.45, 0.05, 1.7, 0, 0.245, 0), box(1.15, 0.07, 0.09, 0, 0.3, -1.3), turned(plane([-0.62, 0.27, -1.72], [0, 1, 0], [0, 0, 1]), [[0, 0], [0.09, 0], [0.1, 0.02], [0.1, 0.5], [0.09, 0.52], [0, 0.52]], 14),
      turned((a, b, h) => { const p = roofTop(-1.32, 0); return [p[0] + a, p[1] + h, p[2] + b - h * 0.55]; }, [[0.018, -0.004], [0.014, 0.012], [0.004, 0.02], [0.0022, 0.035], [0.0016, 0.3], [0, 0.3]], 8), // aerial
    ],
    cabin: trimmed, dials,
    lights: pairs([front.lens]),
    tail: pairs([rear.lens]),
    // One high up, under the wing: marks run along it, 3 on
    stop: [marked(sheet(plane([0, 1.309, -1.6425], [-1, 0, 0], [0, 1, 0]), rectangle(0.34, 0.016), 0.001), ([x, y]) => [3 - x, y])],
    blinkers: pairs([slab(flank, rounded(rectangle(0.032, 0.07, 0.72, 0.84), 0.01), 0, 0.007, 0.003)]),
    reflectors: pairs([bar(bumperBack, 0.13, 0.03, 0.56, 0.4, 0, 0.006, 0.002, 0.006)]),
    plates: [backPlate, frontPlate],
    metal: [
      turned(plane([-0.5, 0.25, -1.86], [-1, 0, 0], [0, 1, 0]), [[0.034, 0], [0.036, 0.15], [0.038, 0.155], [0.036, 0.158], [0.031, 0.155], [0.029, 0.02], [0, 0.02]], 32), // exhaust
    ],
    // marks run over it from its middle, for its glass bulges
    mirror: pairs([marked(slab(mirrorFace, rounded(rectangle(0.142, 0.082), 0.028, 6), -0.002, 0.0035, 0.001), ([x, y]) => [(MIRROR[0] - x) / 0.071, (y - MIRROR[1]) / 0.041])]),
  };
}

// Which way the hull faces at a point, for tests
export const hullFacing = p => facing(hull, p);
