// Smooth bodywork from formulas.
//
// A body is a function of a point: below 0 inside, 0 on the surface and more outside, in
// metres or close to it. Its surface is found by looking along rays from inside, and which
// way it faces comes from the formula and not from the triangles, so that reflections run
// over it without a break however few triangles there are.
//
// A point is [x, y, z]; shapes are as in carShapes.js, with their normals beside them.

import { withNormals } from './carShapes.js';

// The larger of two, rounded where they meet. `r` is how far from the edge the rounding
// starts. It eases into the flat parts, or a reflection would show a kink there.
const EASE = 2.4;
export function round(a, b, r) {
  const u = Math.max(a + r, 0), v = Math.max(b + r, 0);
  if (!u) return v ? b : Math.max(a, b);
  return v ? (u ** EASE + v ** EASE) ** (1 / EASE) - r : a;
}

// A smooth curve through points [at, value], straight on beyond its ends
export function curve(...points) {
  const n = points.length, x = points.map(p => p[0]), y = points.map(p => p[1]), bend = Array(n).fill(0), c = Array(n).fill(0), d = Array(n).fill(0);
  for (let i = 1; i < n - 1; i++) {
    const h0 = x[i] - x[i - 1], h1 = x[i + 1] - x[i], m = 2 * (h0 + h1) - h0 * c[i - 1];
    c[i] = h1 / m;
    d[i] = (6 * ((y[i + 1] - y[i]) / h1 - (y[i] - y[i - 1]) / h0) - h0 * d[i - 1]) / m;
  }
  for (let i = n - 2; i > 0; i--) bend[i] = d[i] - c[i] * bend[i + 1];
  const slope = (i, side) => (y[i + 1] - y[i]) / (x[i + 1] - x[i]) - (x[i + 1] - x[i]) * (side ? -bend[i] - 2 * bend[i + 1] : 2 * bend[i] + bend[i + 1]) / 6;
  const first = slope(0, 0), last = slope(n - 2, 1);
  return at => {
    if (at <= x[0]) return y[0] + (at - x[0]) * first;
    if (at >= x[n - 1]) return y[n - 1] + (at - x[n - 1]) * last;
    let i = 0;
    while (at > x[i + 1]) i++;
    const h = x[i + 1] - x[i], a = (x[i + 1] - at) / h, b = 1 - a;
    return a * y[i] + b * y[i + 1] + ((a ** 3 - a) * bend[i] + (b ** 3 - b) * bend[i + 1]) * h * h / 6;
  };
}

const along = ([x, y, z], [i, j, k], t) => [x + i * t, y + j * t, z + k * t];

// How far along a ray from inside a body its surface is
export function reach(body, from, dir, most = 3) {
  let near = 0, far = 0.05, inside = body(...from), outside;
  if (inside >= 0) return 0;
  while ((outside = body(...along(from, dir, far))) < 0) {
    [near, inside] = [far, outside];
    far *= 1.7;
    if (far > most) return most;
  }
  for (let n = 0; n < 40 && far - near > 1e-7; n++) { // false position, halving a side that stays put
    const t = n % 3 === 2 ? (near + far) / 2 : near + (far - near) * inside / (inside - outside), v = body(...along(from, dir, t));
    if (Math.abs(v) < 1e-8) return t;
    if (v < 0) [near, inside] = [t, v]; else [far, outside] = [t, v];
  }
  return (near + far) / 2;
}

export function facing(body, [x, y, z]) {
  const e = 4e-4, n = [body(x + e, y, z) - body(x - e, y, z), body(x, y + e, z) - body(x, y - e, z), body(x, y, z + e) - body(x, y, z - e)], size = Math.hypot(...n) || 1;
  return n.map(v => v / size);
}

// The surface met by a ray, `h` metres above it. `mark` is where it lies on a picture.
function meet(body, { from, dir, mark }, h) {
  const p = along(from, dir, reach(body, from, dir)), n = facing(body, p);
  return { p: along(p, n, h), n, mark };
}

const mixed = (a, b, t) => a.map((v, k) => v + (b[k] - v) * t);
const between = (a, b, t) => {
  const n = mixed(a.n, b.n, t), size = Math.hypot(...n);
  return { p: mixed(a.p, b.p, t), n: n.map(v => v / size), mark: a.mark && mixed(a.mark, b.mark, t) };
};

// Skin over a body from rows of rays {from, dir}. `keep(point)` cuts holes: there is skin
// only where it is above 0. Given a list of them, there is skin where all are, and a strip
// between two may be narrower than the rows are apart. `inside` makes it the lining, seen from within.
export function skin(body, rows, { h = 0, keep, inside = false } = {}) {
  const points = rows.map(row => row.map(ray => meet(body, ray, h))), cuts = keep ? [keep].flat() : [];
  const position = [], normal = [], mark = [];
  const add = corners => {
    const [a, b, c] = corners.map(v => v.p), u = b.map((v, k) => v - a[k]), w = c.map((v, k) => v - a[k]);
    const cross = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], size = Math.hypot(...cross);
    if (size < 1e-9) return;
    const mean = [0, 1, 2].map(k => corners[0].n[k] + corners[1].n[k] + corners[2].n[k]), out = cross[0] * mean[0] + cross[1] * mean[1] + cross[2] * mean[2] > 0;
    for (const v of out === inside ? [corners[0], corners[2], corners[1]] : corners) {
      position.push(...v.p);
      normal.push(...(inside ? v.n.map(k => -k) : v.n));
      if (v.mark) mark.push(...v.mark);
    }
  };
  // Where a side that crosses the edge of a hole does so
  const edge = (cut, a, b, u, v) => {
    let [s, t] = [0, 1], m = 0.5;
    for (let n = 0; n < 6; n++) {
      m = s + (t - s) * Math.min(0.95, Math.max(0.05, u / (u - v)));
      const w = cut(mixed(a.p, b.p, m));
      if (w > 0 === u > 0) [s, u] = [m, w]; else [t, v] = [m, w];
    }
    return between(a, b, m);
  };
  const trimmed = (corners, cut) => {
    const left = [], at = corners.map(a => cut(a.p));
    if (at.every(v => v > 0)) return corners;
    corners.forEach((a, n) => {
      const next = (n + 1) % corners.length;
      if (at[n] > 0) left.push(a);
      if (at[n] > 0 !== at[next] > 0) left.push(edge(cut, a, corners[next], at[n], at[next]));
    });
    return left;
  };
  for (let r = 1; r < points.length; r++) for (let c = 1; c < points[r].length; c++) {
    const left = cuts.reduce(trimmed, [points[r - 1][c - 1], points[r - 1][c], points[r][c], points[r][c - 1]]);
    for (let n = 2; n < left.length; n++) add([left[0], left[n - 1], left[n]]);
  }
  return withNormals(position, normal, mark);
}

// Rays for the left half of a car's body, as columns from the middle of its tail round to
// the middle of its nose. `axis` is [back, front], the line down its middle that they start
// from, and at its ends they fan out.
//   heights(z, x)  where the sides are looked at, from the bottom up, for a column that meets
//               the body at about [x, z]
//   over        and the top: how far out from the middle, 1 to 0
//   level       how high up that is measured
export function wrap(body, { axis: [back, front], stations, fan, heights, over = [], level = 0.6 }) {
  const quarter = Math.PI / 2, columns = [
    ...fan.back.map(a => ({ z: back, dir: [Math.sin(a * quarter), 0, -Math.cos(a * quarter)] })),
    ...stations.map(z => ({ z, dir: [1, 0, 0] })),
    ...fan.front.map(a => ({ z: front, dir: [Math.cos(a * quarter), 0, Math.sin(a * quarter)] })),
  ];
  return columns.map(({ z, dir }) => {
    const out = reach(body, [0, level, z], dir), sides = heights(z + dir[2] * out, dir[0] * out).map(y => ({ from: [0, y, z], dir })), { from } = sides.at(-1), far = reach(body, from, dir);
    return [...sides, ...over.map(q => ({ from: [dir[0] * far * q, from[1] - 0.1, z + dir[2] * far * q], dir: [0, 1, 0] }))];
  });
}

// Surfaces for the drawing functions in carShapes.js, laid on a body: from two coordinates
// and a height to a point.
const onto = (body, ray) => (a, b, h = 0) => meet(body, ray(a, b), h).p;
export const flankOf = (body, middle = 0) => onto(body, (y, z) => ({ from: [middle, y, z], dir: [1, 0, 0] }));    // up, ahead
export const tailOf = (body, z) => onto(body, (a, y) => ({ from: [-a, y, z], dir: [0, 0, -1] }));               // to the right as seen, up
export const noseOf = (body, z) => onto(body, (x, y) => ({ from: [x, y, z], dir: [0, 0, 1] }));                 // to the right as seen, up
export const topOf = (body, y) => onto(body, (z, x) => ({ from: [x, y, z], dir: [0, 1, 0] }));                  // ahead, to the left

// The outline of a hole given by a function of two numbers, below 0 in it: from its middle
// outwards, `count` points round
export function outlineOf(hole, [a, b], count = 48, most = 2) {
  return Array.from({ length: count }, (_, n) => {
    const angle = n / count * 2 * Math.PI, dir = [Math.cos(angle), Math.sin(angle), 0];
    const far = reach((x, y) => hole(x, y), [a, b, 0], dir, most);
    return [a + dir[0] * far, b + dir[1] * far];
  });
}
