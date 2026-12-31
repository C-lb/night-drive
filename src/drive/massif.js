// The ground of one space between roads, as a grid of heights: the valley floor along
// its roads and rivers, and the mountains that rise from it.
//
// Mountains are shaped the way water shapes them. Every place drains to its lowest
// neighbour, and so on down to the valley. The more ground drains through a place, the gentler
// it falls there, so valleys reach up into the mountains and ridges stand between them; and
// nowhere is it steeper than rock and scree can lie. Repeated from an uneven start until
// it settles, that makes one massif with its spurs, valleys and summits.
//
// growGround is a generator. It stops now and then, so that whoever has time to
// spare can build a little per frame. Running it to the end gives the same.

import { slopes2 } from './noise.js';
import { clamp, smooth } from './roadShape.js';

export const CELL = 64;                      // metres from one height to the next
const PASSES = 24, SLICE = 1500;             // and nodes worked on between two stops
const DX = [1, 1, 0, -1, -1, -1, 0, 1], DZ = [0, 1, 1, 1, 0, -1, -1, -1];
const LONG = DX.map((dx, n) => Math.hypot(dx, DZ[n]) * CELL);
const NONE = 1e9;
const CREST = 0.85; // how much crests are rounded

// middle: { x, z }, and `reach` metres from it to the grid's edge.
// floor: [{ x, z, y, r, inX, inZ }]: places the ground must meet, level for r metres around. Those on
//   the roads round it say which way is in: nothing rises on the other side, where the next space has its own.
// shape: { foot, steep, drain, height }:
//   foot    metres over which the valley floor steepens into the mountain
//   steep   the steepest a slope gets, as a share
//   drain   how gentle valleys are: the slope where a square kilometre drains through
//   height  of the highest summit over the valley
// aims: [{ x, z }]: where a summit would be seen best.
// Returns { x0, z0, count, h, inner, valley, tops: [{ x, z, height }] }. `inner` marks the heights inside the
// roads, and `valley` is how high the floor lies on average.
export function* growGround({ middle, reach, floor, shape, aims, seed }) {
  const count = Math.ceil(2 * reach / CELL) + 3, size = count * count, next = DX.map((dx, n) => DZ[n] * count + dx);
  const x0 = Math.floor((middle.x - reach) / CELL) * CELL, z0 = Math.floor((middle.z - reach) / CELL) * CELL;
  const h = new Float32Array(size), far = new Float32Array(size).fill(NONE), from = new Int32Array(size).fill(-1);

  // How far the valley floor is from everywhere, and which part of it is nearest.
  const near = (at, i, j, n) => {
    const p = floor[n], d = Math.hypot(x0 + i * CELL - p.x, z0 + j * CELL - p.z) - p.r;
    if (d < far[at]) { far[at] = d; from[at] = n; }
  };
  for (let n = 0; n < floor.length; n++) {
    const i = Math.floor((floor[n].x - x0) / CELL), j = Math.floor((floor[n].z - z0) / CELL);
    for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) {
      if (i + a >= 0 && i + a < count && j + b >= 0 && j + b < count) near((j + b) * count + i + a, i + a, j + b, n);
    }
  }
  yield;
  for (let sweep = 0; sweep < 2; sweep++) for (const way of [1, -1]) for (let m = 0; m < count; m++) {
    const j = way > 0 ? m : count - 1 - m;
    for (const step of [1, -1]) for (let i = step > 0 ? 0 : count - 1; i >= 0 && i < count; i += step) {
      const at = j * count + i;
      for (let k = 0; k < 4; k++) {
        const p = i + (k === 1 ? 0 : k === 3 ? step : -step), q = k === 0 ? j : j - way;
        if (p >= 0 && p < count && q >= 0 && q < count && from[q * count + p] >= 0) near(at, i, j, from[q * count + p]);
      }
    }
    if (m % 16 === 15) yield;
  }

  const edge = n => { const i = n % count, j = (n - i) / count; return i < 2 || j < 2 || i > count - 3 || j > count - 3; };
  const isFloor = new Uint8Array(size), inner = new Uint8Array(size), limit = new Float32Array(size), hard = new Float32Array(size), stack = [];
  for (let n = 0; n < size; n++) {
    const x = x0 + (n % count) * CELL, z = z0 + Math.floor(n / count) * CELL;
    h[n] = floor[from[n]].y;
    const f = floor[from[n]];
    inner[n] = f.inX === undefined || (x - f.x) * f.inX + (z - f.z) * f.inZ >= 0 ? 1 : 0;
    if (far[n] <= 0 || edge(n) || !inner[n]) { isFloor[n] = 1; continue; }
    limit[n] = shape.steep * (0.05 + 0.95 * smooth(far[n] / shape.foot)) * (1 + 0.25 * slopes2(x / 1300, z / 1300, seed));
    // Rock differs, and what is harder stands up steeper. Under a place that is looked at from afar it's hardest.
    let aim = 0;
    for (const a of aims) aim = Math.max(aim, 1 - Math.hypot(a.x - x, a.z - z) / 900);
    hard[n] = Math.max(0.3, 1 + 0.8 * slopes2(x / 700, z / 700, seed + 1) + 0.5 * slopes2(x / 260, z / 260, seed + 2) + 0.5 * smooth(aim)) * (0.8 + 0.4 * hash(x, z, seed));
    if (n % SLICE === SLICE - 1) yield;
  }
  yield;

  // It starts as the cheapest way down to the floor through uneven ground, which has no pits.
  const base = [], { push, pop } = heap();
  for (let n = 0; n < size; n++) {
    if (!isFloor[n]) h[n] = NONE;
    else if (!edge(n) && next.some(d => !isFloor[n + d])) { base.push(n); push(h[n], n); }
  }
  for (let done = 1; ; done++) {
    const top = pop();
    if (!top) break;
    const [low, n] = top;
    if (low > h[n]) continue;
    for (let k = 0; k < 8; k++) {
      const m = n + next[k], y = low + LONG[k] * hard[m] * 0.8;
      if (!isFloor[m] && y < h[m]) { h[m] = y; push(y, m); }
    }
    if (done % 700 === 0) yield;
  }
  yield;

  // Which way each place drains, how much drains through it, and the slope that belongs to that.
  const to = new Int32Array(size), run = new Float32Array(size), first = new Int32Array(size), other = new Int32Array(size), order = new Int32Array(size), area = new Float32Array(size);
  let last = 0;
  for (let pass = 0; pass < PASSES; pass++) {
    first.fill(-1);
    for (let n = 0; n < size; n++) {
      if (isFloor[n]) continue;
      let best = -NONE, way = 0;
      for (let k = 0; k < 8; k++) { const fall = (h[n] - h[n + next[k]]) / LONG[k]; if (fall > best) { best = fall; way = k; } }
      if (best <= 0) continue;
      to[n] = n + next[way]; run[n] = LONG[way]; area[n] = CELL * CELL;
      other[n] = first[to[n]]; first[to[n]] = n;
      if (n % 6000 === 5999) yield;
    }
    yield;
    last = 0;
    for (const n of base) order[last++] = n;
    for (let k = 0; k < last; k++) for (let n = first[order[k]]; n >= 0; n = other[n]) order[last++] = n;
    for (let k = last - 1; k >= base.length; k--) area[to[order[k]]] += area[order[k]];
    for (const n of base) area[n] = 0;
    for (let k = base.length; k < last; k++) {
      const n = order[k], up = h[to[n]] - floor[from[n]].y;
      h[n] = h[to[n]] + run[n] * Math.min(limit[n] * (0.72 + 0.5 * smooth(up / 1500)), shape.drain * hard[n] * (area[n] / 1e6) ** -0.45);
    }
    yield;
  }

  // As high as it should be. What is lower than that is stretched only a little.
  let top = 1;
  for (let k = base.length; k < last; k++) top = Math.max(top, h[order[k]] - floor[from[order[k]]].y);
  const stretch = clamp(shape.height / top, 0.55, 1.95);
  for (let k = base.length; k < last; k++) { const n = order[k], y = floor[from[n]].y; h[n] = y + (h[n] - y) * stretch; }

  // A crest one node wide that runs aslant would dip between its nodes and look like a saw, so
  // crests are rounded to what the grid can carry. Gullies stay as sharp as they are.
  const was = new Float32Array(size), [E, , S] = next;
  for (let pass = 0; pass < 2; pass++) {
    was.set(h);
    for (let n = 0; n < size; n++) {
      if (isFloor[n] || edge(n)) continue;
      const round = (4 * was[n] + 2 * (was[n + E] + was[n - E] + was[n + S] + was[n - S]) + was[n + E + S] + was[n + E - S] + was[n - E + S] + was[n - E - S]) / 16;
      if (round < was[n]) h[n] += (round - was[n]) * CREST;
      if (n % 6000 === 5999) yield;
    }
    yield;
  }

  const tops = [];
  for (let n = 0; n < size; n++) {
    if (isFloor[n] || edge(n) || h[n] - floor[from[n]].y < shape.height * 0.4 || next.some(d => h[n + d] > h[n])) continue;
    tops.push({ x: x0 + (n % count) * CELL, z: z0 + Math.floor(n / count) * CELL, height: h[n] - floor[from[n]].y });
  }
  tops.sort((a, b) => b.height - a.height);
  const valley = floor.reduce((sum, f) => sum + f.y, 0) / floor.length;
  return { x0, z0, count, h, inner, valley, tops: tops.filter((t, n) => tops.slice(0, n).every(o => Math.hypot(o.x - t.x, o.z - t.z) > 400)).slice(0, 12) };
}

// Between the heights: a smooth surface through all of them.
const cubic = (a, b, c, d, t) => b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
export function groundIn({ x0, z0, count, h }, x, z) {
  const u = clamp((x - x0) / CELL, 1, count - 2.001), v = clamp((z - z0) / CELL, 1, count - 2.001), i = Math.floor(u), j = Math.floor(v), s = u - i, t = v - j;
  const row = n => cubic(h[n - 1], h[n], h[n + 1], h[n + 2], s), n = j * count + i;
  return cubic(row(n - count), row(n), row(n + count), row(n + 2 * count), t);
}

function hash(x, z, seed) {
  let n = Math.imul(x | 0, 374761393) ^ Math.imul(z | 0, 668265263) ^ seed;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 2 ** 32;
}

// The lowest first.
function heap() {
  const list = [];
  return {
    push(key, value) {
      let n = list.push(null) - 1;
      while (n > 0) { const up = (n - 1) >> 1; if (list[up][0] <= key) break; list[n] = list[up]; n = up; }
      list[n] = [key, value];
    },
    pop() {
      const top = list[0], end = list.pop();
      if (!list.length) return top;
      let n = 0;
      for (;;) {
        let down = 2 * n + 1;
        if (down >= list.length) break;
        if (down + 1 < list.length && list[down + 1][0] < list[down][0]) down++;
        if (list[down][0] >= end[0]) break;
        list[n] = list[down]; n = down;
      }
      list[n] = end;
      return top;
    },
  };
}
