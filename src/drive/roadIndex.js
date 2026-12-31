// Finds the road nearest to a place, quickly. The country is cut into square tiles,
// and each keeps the pieces of road that could be nearest to somewhere on it.

import { createSlowCache } from './cache.js';

export const TILE = 256;
const CORNER = TILE * Math.SQRT1_2; // metres from a tile's middle to its corners
const PIECE = 48, SKIP = 6;         // points of a road's middle line in one piece, and between the first looks
const FURTHEST = 4500;

// A key for a tile, exact out to a hundred thousand kilometres.
export const tileKey = (x, z) => Math.floor(x / TILE) * 2 ** 26 + Math.floor(z / TILE);
export const tileMiddle = key => {
  const tz = ((key % 2 ** 26) + 1.5 * 2 ** 26) % 2 ** 26 - 2 ** 25, tx = Math.round((key - tz) / 2 ** 26);
  return { x: (tx + 0.5) * TILE, z: (tz + 0.5) * TILE };
};
// A cache by tile that remembers the last answer, since questions come in runs. `grow` is a generator, as in cache.js.
export function createTiles(limit, grow) {
  const kept = createSlowCache(limit, key => grow(tileMiddle(key)));
  let last = NaN, tile = null;
  return {
    at(x, z) {
      const key = tileKey(x, z);
      if (key !== last) { tile = kept.get(key); last = key; }
      return tile;
    },
    step: (x, z) => kept.step(tileKey(x, z)),
    get size() { return kept.size; },
  };
}

const pieces = new WeakMap();
function piecesOf(road) {
  let list = pieces.get(road);
  if (!list) {
    list = [];
    for (let from = 0; from < road.last; from += PIECE) {
      const to = Math.min(road.last, from + PIECE), x = (road.x[from] + road.x[to]) / 2, z = (road.z[from] + road.z[to]) / 2;
      let r = 0;
      for (let n = from; n <= to; n += SKIP) r = Math.max(r, Math.hypot(road.x[n] - x, road.z[n] - z));
      list.push({ road, from, to, x, z, r: r + SKIP * road.step });
    }
    pieces.set(road, list);
  }
  return list;
}

// The nearest point on one line, with x, z, heading, step and last as a road has them, that turns less
// than a right angle: { u, left, distance }. u counts its points.
export function nearestOn({ x: xs, z: zs, heading, last }, x, z) {
  let near = Infinity, at = 0;
  const look = (from, to, every) => { for (let n = from; n <= to; n += every) { const d = (xs[n] - x) ** 2 + (zs[n] - z) ** 2; if (d < near) { near = d; at = n; } } };
  look(0, last, 16);
  look(Math.max(0, at - 12), Math.min(last, at + 12), 4);
  look(Math.max(0, at - 3), Math.min(last, at + 3), 1);
  look(last, last, 1);
  const a = Math.min(at, last - 1), dx = xs[a + 1] - xs[a], dz = zs[a + 1] - zs[a], d2 = dx * dx + dz * dz;
  const best = { u: at, left: (x - xs[at]) * Math.cos(heading[at]) - (z - zs[at]) * Math.sin(heading[at]), distance: Math.sqrt(near) };
  for (const n of [a, a - 1]) {
    if (n < 0) continue;
    const t = Math.max(0, Math.min(1, ((x - xs[n]) * dx + (z - zs[n]) * dz) / d2)), d = Math.hypot(x - xs[n] - dx * t, z - zs[n] - dz * t);
    if (d < best.distance) { best.distance = d; best.u = n + t; }
  }
  return best;
}

// plotsNear, road and stepRoad as in tripPlan.js.
export function createRoadIndex({ plotsNear, road: roadOf, stepRoad }) {
  const tiles = createTiles(1536, function* ({ x, z }) {
    const found = [];
    let best = Infinity; // how far the nearest road can be from anywhere on the tile, at most
    for (const { id, from } of plotsNear(x, z, FURTHEST)) {
      if (from > best + CORNER) break;
      while (!stepRoad(id)) yield;
      for (const piece of piecesOf(roadOf(id))) {
        const d = Math.hypot(piece.x - x, piece.z - z), near = Math.max(0, d - piece.r - CORNER);
        if (near > best) continue;
        best = Math.min(best, d + piece.r + CORNER);
        found.push({ piece, near });
      }
    }
    return found.filter(f => f.near <= best).sort((a, b) => a.near - b.near).map(f => f.piece);
  });

  const answer = { road: null, u: 0, s: 0, left: 0, distance: 0, y: 0 };
  // The nearest point on the middle of any road: `s` metres along it, `left` of it by
  // so much, and its height there. The same object every time: copy it to keep it.
  function closest(x, z) {
    const list = tiles.at(x, z);
    let best = Infinity, reach = Infinity, road = null, at = 0;
    for (let k = 0; k < list.length; k++) {
      const p = list[k], px = p.x - x, pz = p.z - z, far = reach + p.r;
      if (px * px + pz * pz > far * far) continue;
      const { x: xs, z: zs } = p.road;
      let near = Infinity, m = p.from;
      for (let n = p.from; ; n += SKIP) {
        if (n > p.to) n = p.to;
        const d = (xs[n] - x) ** 2 + (zs[n] - z) ** 2;
        if (d < near) { near = d; m = n; }
        if (n === p.to) break;
      }
      const start = Math.max(p.from, m - SKIP + 1), end = Math.min(p.to, m + SKIP - 1);
      for (let n = start; n <= end; n++) {
        const d = (xs[n] - x) ** 2 + (zs[n] - z) ** 2;
        if (d < near) { near = d; m = n; }
      }
      if (near < best) { best = near; reach = Math.sqrt(near); road = p.road; at = m; }
    }
    // Between two points, square to the line.
    const h = road.heading[at], sin = Math.sin(h), cos = Math.cos(h), dx = x - road.x[at], dz = z - road.z[at];
    const along = dx * sin + dz * cos, left = dx * cos - dz * sin, narrow = Math.max(0.2, 1 - road.curvature[at] * left);
    const u = Math.min(road.last, Math.max(0, at + Math.max(-1, Math.min(1, along / narrow / road.step)))), n = Math.min(road.last - 1, Math.floor(u));
    answer.road = road;
    answer.u = u;
    answer.s = u * road.step;
    answer.left = left;
    answer.distance = (at === 0 && along < 0) || (at === road.last && along > 0) ? Math.sqrt(best) : Math.min(Math.sqrt(best), Math.abs(left) + 0.01);
    answer.y = road.y[n] + (road.y[n + 1] - road.y[n]) * (u - n);
    return answer;
  }
  // Every piece of road that comes within `reach` of a place, for looking at more than the nearest.
  function piecesNear(x, z, reach) {
    const found = [];
    for (const { id, from } of plotsNear(x, z, reach)) {
      if (from > reach) break;
      for (const p of piecesOf(roadOf(id))) if (Math.hypot(p.x - x, p.z - z) < p.r + reach) found.push(p);
    }
    return found;
  }
  return { closest, piecesNear, step: tiles.step, at: tiles.at, kept: () => tiles.size };
}
