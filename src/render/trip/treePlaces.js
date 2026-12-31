// Where trees stand. No three in here. The country is cut into square tiles of two kinds:
// `near` ones have every tree, and `far` ones, four times as wide, a few that stand for all.
//
// Each tree has a cell of its own but stands anywhere in it, so there are no rows. `rank` says
// which stay longest as a tile moves off: from 0, the last to go, to 1. A tile's list is sorted by it.

import { makeRng } from '../../drive/rng.js';

export const KINDS = 4;       // of trees, as trees.js grows them: three spruces, and an aspen
export const TREE = 8;        // numbers for each: x, z from the tile's corner with y between them, size; kind, rank, turn, tint
export const TILES = {
  near: { size: 128, cells: 31, grid: 8, reach: 640, full: 210, larger: 0.3 },
  far: { size: 512, cells: 44, grid: 32, reach: 2700, full: 1300, larger: 0.62, from: [430, 600] },
};
export const mostIn = sort => TILES[sort].cells ** 2;
const STEEP = [0.62, 0.95]; // metres up for each along, between which trees give up
const smooth = t => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

// How far off a tree of a rank is still drawn; it shrinks away over the last tenth.
export const reachOf = (sort, rank) => TILES[sort].reach - (TILES[sort].reach - TILES[sort].full) * rank ** 0.6;
// How many of a sorted list are worth drawing from `d` metres off
export function countFrom(sort, ranks, count, d) {
  let low = 0, high = count;
  while (low < high) { const mid = (low + high) >> 1; if (reachOf(sort, ranks[mid]) > d) low = mid + 1; else high = mid; }
  return low;
}

// source: { trees, ground, noise }, as in landSource.js. Writes to `out`, which has room for
// mostIn(sort) trees, and returns { count, ranks, low, high }.
export function* plant(sort, i, j, seed, source, out) {
  const { size, cells, grid } = TILES[sort], x0 = i * size, z0 = j * size, wide = size / grid + 1, cover = new Float32Array(wide * wide), high = new Float32Array(wide * wide);
  for (let b = 0; b < wide; b++) {
    for (let a = 0; a < wide; a++) {
      const x = x0 + a * grid, z = z0 + b * grid;
      cover[b * wide + a] = source.trees(x, z, 0, 1);
      high[b * wide + a] = source.foot(x, z);
    }
    yield;
  }
  const rng = makeRng(`${seed}/${sort}/${i}/${j}`), cell = size / cells, found = [];
  for (let b = 0; b < cells; b++) {
    for (let a = 0; a < cells; a++) {
      const u = (a + rng()) * cell, v = (b + rng()) * cell, chance = rng(), rank = rng(), sizeOf = rng(), turn = rng(), tint = rng(), other = rng();
      const gx = Math.min(wide - 2, Math.floor(u / grid)), gz = Math.min(wide - 2, Math.floor(v / grid)), s = u / grid - gx, t = v / grid - gz, n = gz * wide + gx;
      const four = [cover[n], cover[n + 1], cover[n + wide], cover[n + wide + 1]];
      let share = (four[0] * (1 - s) + four[1] * s) * (1 - t) + (four[2] * (1 - s) + four[3] * s) * t;
      if (share <= 0.02) continue;
      if (Math.min(...four) === 0) share = Math.min(share, source.trees(x0 + u, z0 + v, 0, 1)); // a road or water may be close
      const steep = Math.hypot(high[n + 1] - high[n], high[n + wide] - high[n]) / grid;
      share *= 1 - smooth((steep - STEEP[0]) / (STEEP[1] - STEEP[0]));
      if (sort === 'near') share *= 0.35 + 1.25 * source.clump(x0 + u, z0 + v);
      if (chance > smooth((share - 0.06) / 0.62) * 0.97 + 0.004) continue;
      const aspen = sort === 'near' && source.noise(x0 + u, z0 + v) > 0.64 && other < 0.62 && share < 0.8 && !source.young(x0 + u, z0 + v);
      // Small ones at the edge of a wood, tall ones inside
      const young = sort === 'near' && source.young(x0 + u, z0 + v);
      const tall = young ? 0.07 + 0.38 * sizeOf ** 2 : (0.3 + 0.62 * Math.min(1, share) + 0.4 * sizeOf) * (sizeOf < 0.22 ? 0.35 + 1.2 * sizeOf : 1);
      found.push([u, source.foot(x0 + u, z0 + v) - 0.15, v, aspen ? 0.55 + 0.4 * sizeOf : tall, aspen ? 3 : other < 0.5 ? 0 : other < 0.82 ? 1 : 2, rank, turn, tint]);
    }
    yield;
  }
  found.sort((p, q) => p[5] - q[5]);
  const ranks = new Float32Array(found.length);
  let low = Infinity, top = -Infinity;
  found.forEach((tree, n) => { out.set(tree, n * TREE); ranks[n] = tree[5]; low = Math.min(low, tree[1]); top = Math.max(top, tree[1]); });
  return { count: found.length, ranks, low, high: top };
}
