// The shapes the car is made of. A shape is a flat list of triangle corners, three
// numbers each, and a point is [x, y, z].
//
// Most are drawn on a surface: a function from two coordinates and a height above it
// to a point. plane() makes a flat one. Seen from above, the first coordinate runs to
// the right and the second away from you. Outlines are lists of [a, b] on one.
//
// A shape may bring its own normals, and marks: two numbers a corner that say where it lies
// on a picture. The rest get theirs in numbersOf().

import { BufferAttribute, BufferGeometry } from 'three/webgpu';

const CREASE = Math.cos(0.68); // edges sharper than this stay sharp

const minus = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const mixed = (a, b, t) => a.map((v, k) => v + (b[k] - v) * t);

// `right` and `away` are unit vectors at right angles.
export function plane(origin, right, away) {
  const up = cross(right, away);
  return (a, b, h = 0) => origin.map((v, k) => v + right[k] * a + away[k] * b + up[k] * h);
}

// Joins up rows of points. The outside is where the first row runs to the right with
// the next one above it.
export function grid(rows) {
  const shape = [];
  for (let r = 1; r < rows.length; r++) for (let c = 1; c < rows[r].length; c++) {
    const [a, b, d, e] = [rows[r - 1][c - 1], rows[r - 1][c], rows[r][c], rows[r][c - 1]];
    shape.push(...a, ...b, ...d, ...a, ...d, ...e);
  }
  return shape;
}

const closed = ring => [...ring, ring[0]];

// Fills a ring of points, which has to bulge outwards all the way round.
function fill(ring) {
  const middle = [0, 1, 2].map(k => ring.reduce((sum, p) => sum + p[k], 0) / ring.length);
  return closed(ring).slice(1).flatMap((p, i) => [...ring[i], ...p, ...middle]);
}

const area = outline => outline.reduce((sum, [a, b], i) => {
  const [c, d] = outline[(i + 1) % outline.length];
  return sum + a * d - b * c;
}, 0);
const anticlockwise = outline => (area(outline) < 0 ? [...outline].reverse() : outline);

export const rectangle = (width, depth, a = 0, b = 0) => [
  [a - width / 2, b - depth / 2], [a + width / 2, b - depth / 2], [a + width / 2, b + depth / 2], [a - width / 2, b + depth / 2]];

// Rounds off the corners of an outline, starting `radius` before each.
export function rounded(outline, radius, steps = 3) {
  const n = outline.length;
  return outline.flatMap((corner, i) => {
    const towards = other => mixed(corner, other, Math.min(0.5, radius / Math.hypot(other[0] - corner[0], other[1] - corner[1])));
    const from = towards(outline[(i + n - 1) % n]), to = towards(outline[(i + 1) % n]);
    return Array.from({ length: steps + 1 }, (_, k) => mixed(mixed(from, corner, k / steps), mixed(corner, to, k / steps), k / steps));
  });
}

// An anticlockwise outline drawn in by a distance.
function inset(outline, distance) {
  const n = outline.length;
  const inward = (p, q) => {
    const length = Math.hypot(q[0] - p[0], q[1] - p[1]);
    return [(p[1] - q[1]) / length, (q[0] - p[0]) / length];
  };
  return outline.map((p, i) => {
    const u = inward(outline[(i + n - 1) % n], p), v = inward(p, outline[(i + 1) % n]);
    const reach = distance / (1 + u[0] * v[0] + u[1] * v[1]);
    return [p[0] + (u[0] + v[0]) * reach, p[1] + (u[1] + v[1]) * reach];
  });
}

// Builds up from an outline through `steps` of [distance in, height], and fills the top
// unless it is left open.
export function raised(surface, outline, steps, { open = false } = {}) {
  const round = anticlockwise(outline);
  const rings = steps.map(([distance, h]) => inset(round, distance).map(([a, b]) => surface(a, b, h)));
  const shape = grid(rings.map(closed));
  if (!open) shape.push(...fill(rings.at(-1)));
  return shape;
}

// A solid piece between two heights, its edges bevelled.
export function slab(surface, outline, low, high, bevel) {
  const bottom = inset(anticlockwise(outline), bevel).map(([a, b]) => surface(a, b, low));
  return [
    ...fill(bottom.reverse()),
    ...raised(surface, outline, [[bevel, low], [0, low + bevel], [0, high - bevel], [bevel, high]]),
  ];
}

// A four-cornered sheet that follows a curved surface.
export function sheet(surface, corners, height, across = 1, along = 1) {
  const [a, b, c, d] = anticlockwise(corners);
  return grid(Array.from({ length: along + 1 }, (_, j) => Array.from({ length: across + 1 }, (_, i) => {
    const p = mixed(mixed(a, b, i / across), mixed(d, c, i / across), j / along);
    return surface(p[0], p[1], height);
  })));
}

// Something turned on a lathe, standing on a surface at [a, b]. The profile is [radius,
// height] and runs out along the bottom, up, and in over the top.
export function turned(surface, profile, segments, a = 0, b = 0) {
  return grid(profile.map(([radius, h]) => Array.from({ length: segments + 1 }, (_, i) => {
    const angle = (i % segments) * 2 * Math.PI / segments;
    return surface(a + radius * Math.cos(angle), b + radius * Math.sin(angle), h);
  })));
}

// A six-sided solid from its corners: four round the bottom, then the four above them.
export function block(corners) {
  const middle = [0, 1, 2].map(k => corners.reduce((sum, c) => sum + c[k], 0) / 8);
  return [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]].flatMap(face => {
    const [a, b, c, d] = face.map(i => corners[i]);
    const outwards = dot(cross(minus(b, a), minus(d, a)), minus(a, middle)) > 0;
    return (outwards ? [a, b, c, a, c, d] : [a, c, b, a, d, c]).flat();
  });
}

export const box = (w, h, d, x, y, z) => block([-h / 2, h / 2].flatMap(up =>
  [[-w, -d], [w, -d], [w, d], [-w, d]].map(([a, b]) => [x + a / 2, y + up, z + b / 2])));

export const withNormals = (shape, normals, marks) => Object.assign(shape, { normals, marks: marks?.length ? marks : undefined });
// A picture laid on a shape: `at` gives [across, up], 0 to 1, for a point.
export const marked = (shape, at) => {
  const marks = [];
  for (let i = 0; i < shape.length; i += 3) marks.push(...at(shape.slice(i, i + 3)));
  return Object.assign(shape, { marks });
};

const LAST_FIRST = [0, 6, 3];
const flipped = list => { const other = []; for (let i = 0; i < list.length; i += 9) for (const k of LAST_FIRST) other.push(-list[i + k], list[i + k + 1], list[i + k + 2]); return other; };
// The same on the other side of the car.
export function mirrored(shape) {
  const other = flipped(shape), { normals, marks } = shape;
  if (normals) other.normals = flipped(normals);
  if (marks) { other.marks = []; for (let i = 0; i < marks.length; i += 6) for (const k of [0, 4, 2]) other.marks.push(marks[i + k], marks[i + k + 1]); }
  return other;
}
export const both = shape => [...shape, ...mirrored(shape)];
export const pairs = shapes => shapes.flatMap(shape => [shape, mirrored(shape)]);

// Everything about the corners of many shapes: {position, normal, mark}. Where a shape has
// no normals they are shared across gentle edges, and big faces count for more, so that a
// bevel is shaded round while the panel beside it stays flat. Without marks a corner gets
// its place in metres, seen from the side its face is turned to most.
export function numbersOf(shapes) {
  const position = [], normal = [], mark = [], faces = [], meeting = new Map();
  for (const shape of shapes) for (let i = 0; i < shape.length; i += 9) {
    const corners = LAST_FIRST.map((_, k) => [shape[i + k * 3], shape[i + k * 3 + 1], shape[i + k * 3 + 2]]), [a, b, c] = corners;
    const across = cross(minus(b, a), minus(c, a)), size = Math.hypot(...across);
    if (size < 1e-9) continue; // shut to nothing, such as at the tip of a cone
    const face = { corners, normal: across, unit: across.map(v => v / size), own: shape.normals?.slice(i, i + 9), marks: shape.marks?.slice(i / 3 * 2, i / 3 * 2 + 6) };
    faces.push(face);
    if (face.own) continue;
    face.keys = corners.map(p => p.map(v => Math.round(v * 1e4)).join());
    for (const key of face.keys) {
      if (!meeting.has(key)) meeting.set(key, []);
      meeting.get(key).push(face);
    }
  }
  for (const { corners, unit, own, keys, marks } of faces) {
    const [i, j, k] = unit.map(Math.abs), seen = i > j && i > k ? [2, 1] : j > k ? [0, 2] : [0, 1];
    corners.forEach((p, n) => {
      position.push(...p);
      mark.push(...(marks ? marks.slice(n * 2, n * 2 + 2) : seen.map(axis => p[axis])));
      if (own) { normal.push(...own.slice(n * 3, n * 3 + 3)); return; }
      const sum = [0, 0, 0];
      for (const other of meeting.get(keys[n])) if (dot(unit, other.unit) > CREASE) for (let m = 0; m < 3; m++) sum[m] += other.normal[m];
      const length = Math.hypot(...sum);
      normal.push(...sum.map(v => v / length));
    });
  }
  return { position, normal, mark };
}

// Corners that are alike in everything are kept once. lists: {name: [size, numbers]}
export function indexed(lists, geometry = new BufferGeometry()) {
  const entries = Object.entries(lists), count = entries[0][1][1].length / entries[0][1][0], known = new Map(), kept = [], index = [];
  for (let n = 0; n < count; n++) {
    const key = entries.map(([, [size, from]]) => { let text = ''; for (let k = 0; k < size; k++) text += `${Math.round(from[n * size + k] * 2e4)},`; return text; }).join('');
    if (!known.has(key)) { known.set(key, kept.length); kept.push(n); }
    index.push(known.get(key));
  }
  geometry.setIndex(index);
  for (const [name, [size, from]] of entries) geometry.setAttribute(name, new BufferAttribute(Float32Array.from({ length: kept.length * size }, (_, n) => from[kept[Math.floor(n / size)] * size + n % size]), size));
  return geometry;
}

export function geometryOf(shapes) {
  const { position, normal, mark } = numbersOf(shapes), geometry = indexed({ position: [3, position], normal: [3, normal], mark: [2, mark] });
  geometry.computeBoundingSphere();
  return geometry;
}
