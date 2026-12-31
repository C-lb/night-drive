// The land the roadtrip runs through: valley floors that rise and fall with the
// roads, mountains between them, lakes, rivers and the sea. Everything is a plain
// question about a place, answered from the seed, so any piece can be drawn
// without the ones around it and they still meet.
//
// THE ROAD COMES FIRST. Its height is its own (see tripPlan.js) and the land follows it:
//   on the road     its height exactly, flat from edge to edge
//   beside it       within BANK metres, the cut or the bank between road and land
//   further off     the land is a blend of the heights of all the road nearby, which
//                   lets go of it over a few hundred metres
//   beyond that     the massif between the valleys (massif.js), or low country with hills
// Tunnels' hills, gullies, a canyon, the sea and the rivers then change it, in that order.
//
// TWO SURFACES. `heightAt` is what a car stands on: bridge decks and tunnel floors
// count. `groundAt` is the land alone: the river bed under the bridge, the hill
// over the tunnel. Away from bridges and tunnels they are the same.
//
// FAR AWAY. `farHeightAt` is the same land without its details, from one grid per space between
// roads. It doesn't know about roads, banks and river beds, and is off by some metres there. Use
// it beyond a kilometre or two.
//
// AHEAD OF TIME. Making a road takes a few milliseconds and a space 30. So call
// `prepare` every frame with where the car is and how far one can see: it works in small pieces, nearest
// first, for as long as it's let. Whatever is asked for before that is ready is made on the spot, and is the
// same. The caches hold what can be seen from one place with a view of 24km: with a longer
// one they would have to grow (KEPT_ROADS and KEPT_SPACES in tripPlan.js, KEPT_FAR here).

import { createCache, createSlowCache } from './cache.js';
import { CELL, groundIn } from './massif.js';
import { fbm, noise2, slopes2 } from './noise.js';
import { TILE, createTiles } from './roadIndex.js';
import { clamp, smooth, smoother } from './roadShape.js';
import { REACH } from './tripPlan.js';
import { at, BEHIND, halfWidth, mouthOf, riseShape, widestIn } from './tripPlaces.js';

const CORNER = TILE * Math.SQRT1_2;
const EDGE = 1.2, BANK = 20;          // metres: level ground beyond the shoulder, and then the slope down to the land
const LID = 3, CUTTING = 26;          // metres into a tunnel at which the hill over it begins, behind the wall round its mouth; and before it that the cutting widens
const FOLLOWS = 450, CORE = 30;       // how far off the land still follows a road, and how closely
const EVERY = 13;                     // points of a road between the ones the land follows: about 25m
const LETS_GO = 3e-4;                 // how soon it does
const SHORE = 130, LEVEE = 12;        // metres from water in which the land minds it, and that stay above it. Away from
                                      // the road it hardly falls beyond that, or a lake would stand behind a dam
const LAKE = 60;                      // half a river's width from where it counts as a lake
const ABUTMENT = 6;                   // metres at each end of a bridge
const STRATA = 130;                   // metres from one band of rock to the next
const KEPT_FAR = 110;

export function createLand(plan) {
  const seeds = Object.fromEntries(['hills', 'crags', 'trees', 'shape', 'shore'].map(name => [name, plan.seedFor(name)]));

  const tiles = createTiles(2048, function* ({ x, z }) {
    while (!plan.stepPlace(x, z)) yield;
    for (const { id } of plan.plotsNear(x, z, FOLLOWS + CORNER)) while (!plan.stepRoad(id)) yield;
    for (const id of plan.spacesNear(x, z, CORNER)) while (!plan.stepSpace(id)) yield;
    // The road's own points, as x, z, y, one after another.
    const follow = [], rivers = [], rises = [], canyons = [];
    for (const { road, from, to } of plan.piecesNear(x, z, FOLLOWS + CORNER)) {
      for (let n = Math.ceil(from / EVERY) * EVERY; n < to; n += EVERY) {
        if (Math.hypot(road.x[n] - x, road.z[n] - z) < FOLLOWS + CORNER) follow.push(road.x[n], road.z[n], road.y[n]);
      }
    }
    for (const { id } of plan.plotsNear(x, z, 420 + CORNER)) {
      const road = plan.road(id);
      for (const rise of road.rises) if (Math.hypot(rise.x - x, rise.z - z) < Math.hypot(rise.along, rise.across) + CORNER) rises.push(rise);
      if (road.canyon && Math.hypot(road.canyon.x - x, road.canyon.z - z) < road.canyon.radius * 1.3 + CORNER) canyons.push(road.canyon);
      for (const { points } of road.rivers) for (let n = 0; n < points.length - 1; n++) {
        const a = points[n], b = points[n + 1], reach = Math.max(a.half, b.half) + Math.hypot(b.x - a.x, b.z - a.z) + SHORE + CORNER;
        if (Math.abs(a.x - x) < reach && Math.abs(a.z - z) < reach) rivers.push(a.x, a.z, b.x - a.x, b.z - a.z, a.half, b.half - a.half, a.level, b.level - a.level);
      }
    }
    const peaks = [];
    for (const id of plan.spacesNear(x, z, CORNER)) for (const peak of plan.space(id).peaks) {
      if (peak.kind !== 'massif' && Math.hypot(peak.x - x, peak.z - z) < peak.foot + CORNER) peaks.push(peak);
    }
    return { follow: Float64Array.from(follow), rivers: Float64Array.from(rivers), rises, canyons, peaks };
  });

  // --- Mountains ---------------------------------------------------------------

  // The massif between the roads. The grid's heights lie far apart, so places are shifted a little before
  // looking them up, which bends its lines; and rock has crags and bands of its own.
  function massifAt(ground, x, z) {
    const u = x + 70 * slopes2(x / 520, z / 520, seeds.shape) + 22 * slopes2(x / 170, z / 170, seeds.shape + 1);
    const v = z + 70 * slopes2(x / 520, z / 520, seeds.shape + 2) + 22 * slopes2(x / 170, z / 170, seeds.shape + 3);
    const y = groundIn(ground, u, v), rock = smooth((y - ground.valley - 150) / 500);
    if (rock === 0) return y;
    let sum = 0, high = 1, p = x / 310, q = z / 310;
    for (let n = 0; n < 4; n++) {
      sum += high * (0.31 - Math.abs(slopes2(p, q, seeds.crags + n)));
      [p, q] = [1.6 * p + 1.2 * q, 1.6 * q - 1.2 * p];
      high *= 0.5;
    }
    const band = (y + 60 * slopes2(x / 1500, z / 1500, seeds.shape + 4)) / STRATA * 2 * Math.PI;
    return y + rock * (38 * sum + 0.2 * STRATA / (2 * Math.PI) * Math.sin(band) * (1 + slopes2(x / 800, z / 800, seeds.shape + 5)));
  }

  // A tower's or a butte's height at a place: all of it on the summit, nothing at the foot.
  function peakAt(peak, x, z) {
    const dx = x - peak.x, dz = z - peak.z, d2 = dx * dx + dz * dz;
    if (d2 >= peak.foot * peak.foot) return 0;
    const out = Math.sqrt(d2) / peak.foot;
    if (peak.kind === 'towers') {
      const uneven = 1 + 0.16 * (1 + noise2(x / 70, z / 70, seeds.crags)) * smooth(out * 4);
      return peak.height * smooth((1 - Math.min(1, out * uneven)) / 0.8);
    }
    const uneven = 1 + 0.22 * (1 + noise2(x / 110, z / 110, seeds.crags)) * smooth(out * 4), t = 1 - Math.min(1, out * uneven);
    return peak.height * (0.34 * smooth(t / 0.5) + 0.66 * smooth((t - 0.45) / 0.13));
  }
  // Two mountains side by side run into each other without a crease.
  const joined = (a, b) => {
    const soft = 0.35 * Math.min(a, b);
    if (soft < 1e-9) return Math.max(a, b);
    const h = Math.max(0, soft - Math.abs(a - b)) / soft;
    return Math.max(a, b) + h * h * soft / 4;
  };

  // --- Water -------------------------------------------------------------------

  // The river or lake near a place: metres from its bank, negative in the water, half its width and its level.
  const stream = { out: 0, half: 0, level: 0 };
  function riverAt(rivers, x, z) {
    let best = Infinity, sum = 0, wide = 0, weight = 0;
    for (let n = 0; n < rivers.length; n += 8) {
      const px = x - rivers[n], pz = z - rivers[n + 1], dx = rivers[n + 2], dz = rivers[n + 3], t = clamp((px * dx + pz * dz) / (dx * dx + dz * dz), 0, 1);
      const half = rivers[n + 4] + rivers[n + 5] * t, d = Math.sqrt((px - dx * t) ** 2 + (pz - dz * t) ** 2) - half;
      if (d >= SHORE) continue;
      // Every piece nearby has a say, the less the further off it is, so that nothing jumps from one to the next.
      const off = Math.max(0, d), w = (1 - off / SHORE) ** 2 / (off + 1) ** 3;
      weight += w;
      sum += w * (rivers[n + 6] + rivers[n + 7] * t);
      wide += w * half;
      if (d < best) best = d;
    }
    stream.out = best;
    if (best >= SHORE) return best;
    const half = stream.half = wide / weight, lake = smooth((half - LAKE / 2) / LAKE);
    stream.level = sum / weight;
    // Bays and spits, always into the water, so that it's never wider than it says.
    const small = noise2(x / 55, z / 55, seeds.shore), large = fbm(x / 210, z / 210, seeds.shore + 1, 3);
    return stream.out = best + Math.min(45, half * 0.3) * (0.5 + 0.5 * (small + (large - small) * lake));
  }
  function alongWater(rivers, x, z, y, near) {
    if (!rivers.length || riverAt(rivers, x, z) >= SHORE) return y;
    const { out, half, level } = stream, lake = smooth((half - LAKE / 2) / LAKE);
    if (out <= 0) {
      const deep = 2.2 * (1 - Math.exp(out / 4)) * (1 - lake) + 15 * (1 - Math.exp(out / 35)) * lake;
      // Bars of gravel, where a river has room for them.
      const bar = (1 - lake) * smooth((half - 9) / 4) * smooth((noise2(x / 75, z / 75, seeds.shore + 2) - 0.3) / 0.25) * smooth((-out - 1) / 5);
      return level - deep * (1 - bar) + 0.5 * bar;
    }
    const wide = clamp((y - level) * 6, LEVEE, 80), falls = 0.3 - 0.27 * smooth((near.distance - 60) / 90);
    const low = level + Math.min(1.2, out * 0.12) - falls * Math.max(0, out - LEVEE);
    const shore = Math.max(low, out < wide ? level + (y - level) * smooth(out / wide) : y);
    return y + (shore - y) * smooth((SHORE - out) / 40);
  }

  // --- The ground ----------------------------------------------------------------

  // Before the road itself is cut into it. `near` is where the nearest road is.
  function wild(tile, near, x, z) {
    const { follow } = tile, space = plan.space(plan.spaceOf(near, x, z));
    let weight = 0, sum = 0;
    for (let n = 0; n < follow.length; n += 3) {
      const d2 = (follow[n] - x) ** 2 + (follow[n + 1] - z) ** 2;
      if (d2 >= FOLLOWS * FOLLOWS) continue;
      const w = (1 - d2 / (FOLLOWS * FOLLOWS)) ** 2 / (d2 + CORE * CORE);
      weight += w;
      sum += w * follow[n + 2];
    }
    const mix = plan.mixAt(x, z);
    let y = space.ground ? massifAt(space.ground, x, z) : plan.levelAt(x, z);
    for (let n = 0; n < mix.length; n++) {
      if (mix[n] > 0) { const { height, size } = plan.landscapes[n].hills; y += mix[n] * height * fbm(x / size, z / size, seeds.hills, 4) * 1.6; }
    }
    const lets = LETS_GO * smooth(near.distance / 70);
    y = (sum + lets * y) / (weight + lets);

    let high = 0;
    for (const peak of tile.peaks) { const h = peakAt(peak, x, z); if (h > 0) high = joined(high, h); }
    for (const { x: cx, z: cz, radius, height, wide } of tile.canyons) {
      const from = Math.hypot(x - cx, z - cz), rim = radius * (1 + 0.22 * noise2(x / 260, z / 260, seeds.shape));
      if (from >= rim) continue;
      const wall = near.distance - wide - 13 * noise2(x / 90, z / 90, seeds.crags), up = 0.4 * smooth(wall / 14) + 0.6 * smooth((wall - 17) / 16);
      high = joined(high, height * (1 + 0.15 * noise2(x / 300, z / 300, seeds.hills)) * up * smooth((rim - from) / 70));
    }
    y += high;
    for (const rise of tile.rises) {
      const dx = x - rise.x, dz = z - rise.z, sin = Math.sin(rise.heading), cos = Math.cos(rise.heading);
      y += rise.height * riseShape((dx * sin + dz * cos) / rise.along, (dx * cos - dz * sin) / rise.across);
    }
    // Roads go all round every sea, so which side of the nearest road this is tells if it's
    // there. The road runs along the top of its cliffs.
    if (space.sea) {
      const out = near.distance - 10 - 4 * noise2(x / 130, z / 130, seeds.shore);
      if (out > 0) {
        const rocks = 34 * smooth((slopes2(x / 85, z / 85, seeds.shore + 4) - 0.42) / 0.3) * smooth((330 - out) / 120) * smooth(noise2(x / 700, z / 700, seeds.shore + 3) / 0.4), bed = -5 - 40 * smooth(out / 600) + rocks;
        y += (bed - y) * smooth(out / 34);
      }
    }
    return alongWater(tile.rivers, x, z, y, near);
  }

  // How far a place on a road is over a bridge or in a tunnel: 0 to 1.
  function openUnder(road, s) {
    for (const { from, to } of road.bridges) if (s > from && s < to) return smooth(Math.min(s - from, to - s) / ABUTMENT);
    for (const { from, to } of road.tunnels) if (s > from && s < to) return smooth((Math.min(s - from, to - s) - LID) / 9);
    return 0;
  }
  // The floor of a tunnel is wider than its road and goes on behind the walls, and the cutting that leads to it is as wide.
  function widerAt(road, s, edge) {
    for (const t of road.tunnels) {
      const into = Math.min(s - t.from, t.to - s);
      if (into > -CUTTING) return edge + Math.max(0, mouthOf(widestIn(road, t)) + BEHIND - edge) * smooth((into + CUTTING) / (CUTTING - 6));
    }
    return edge;
  }
  // From the middle of the road nearby to its edge. At a junction, as wide as the widest road there.
  function widthAt({ road, s, left }) {
    const own = halfWidth(road, s, left > 0 ? 1 : -1), mouth = Math.min(s, road.length - s) - REACH;
    if (mouth >= 60) return own;
    const { arms } = plan.junction(s < road.length / 2 ? road.from : road.to), most = Math.max(...arms.map(arm => { const { lane, shoulder } = plan.styleOf(arm.road).road; return lane + shoulder; }));
    return own + (most - own) * smooth((60 - mouth) / 60);
  }

  function surface(x, z, deck) {
    const near = plan.closest(x, z), { road, s, y: level, distance } = near;
    // Only close to a road does its width matter.
    let edge = 0;
    if (distance < 60) {
      edge = widerAt(road, s, widthAt(near) + EDGE);
      if (deck && distance <= edge) return level;
    }
    const tile = tiles.at(x, z);
    let y = wild(tile, near, x, z);
    if (distance < 60) {
      if (distance < edge + BANK) {
        const cut = level + (y - level) * smoother((distance - edge) / BANK);
        y = cut + (y - cut) * openUnder(road, s);
      }
    }
    return y;
  }
  const heightAt = (x, z) => surface(x, z, true);
  const groundAt = (x, z) => surface(x, z, false);

  // The level of the water at a place, or null where there is none.
  function waterAt(x, z) {
    const tile = tiles.at(x, z), near = plan.closest(x, z);
    let level = null;
    if (tile.rivers.length && riverAt(tile.rivers, x, z) < 0) ({ level } = stream);
    if (level === null && near.road.style.sea && near.distance > 14 && plan.space(plan.spaceOf(near, x, z)).sea) level = 0;
    return level !== null && groundAt(x, z) < level ? level : null;
  }

  // How high the valley lies that a place belongs to: tree lines and snow lines are measured from there.
  const valleyAt = (x, z) => plan.space(plan.spaceOf(plan.closest(x, z), x, z)).ground?.valley ?? plan.levelAt(x, z);

  // How thick the trees stand, 0 to 1: in clumps, not on the road, in water or near
  // houses, and thinning out towards the tree line. Leaves steep rock to whoever draws it.
  function treesAt(x, z) {
    const near = plan.closest(x, z), { road, s, distance } = near, over = road.tunnels.some(t => s > t.from + 14 && s < t.to - 14); // the wood closes over a tunnel
    // Further back near a junction, where drivers have to see along the other road.
    const back = 5 + 15 * smooth((REACH + 180 - Math.min(s, road.length - s)) / 120);
    const clear = distance > 60 || over ? 1 : smooth((distance - widthAt(near) - back) / 9);
    if (clear === 0) return 0;
    const mix = plan.mixAt(x, z);
    let cover = 0, line = 0;
    for (let n = 0; n < mix.length; n++) { cover += mix[n] * plan.landscapes[n].trees.cover; line += mix[n] * plan.landscapes[n].trees.line; }
    const up = groundAt(x, z) - valleyAt(x, z);
    // On the slopes a clearing has a ragged edge, and here and there a few trees stand in it.
    const wild = smooth((up - 25) / 60), fine = wild && fbm(x / 41, z / 41, seeds.trees, 3);
    const clumps = Math.max(smooth((fbm(x / 210, z / 210, seeds.trees, 3) + 0.9 * (cover - 0.5) + 0.5 * wild * fine) / (0.3 + 0.25 * wild) + 0.5), 0.42 * wild * smooth(0.4 + 2.2 * fine));
    let open = 1;
    if (distance < 260) for (const p of road.places) open = Math.min(open, smooth((Math.hypot(p.x - x, p.z - z) - 14) / 12));
    const there = clumps * clear * open * (1 - smooth((up - line * 0.8) / (line * 0.3)));
    return there > 0 && waterAt(x, z) === null ? there : 0;
  }

  // The road nearest to a place: { road, s, left, distance, y }, where `left` of its middle
  // it is and how far from it. The same object every time: copy it to keep it.
  const roadAt = (x, z) => plan.closest(x, z);

  // --- Far away, and ahead of time ----------------------------------------------------

  // A grid of heights for each space: the massif's own, or else the ground's at the same spacing.
  const far = createSlowCache(KEPT_FAR, function* (id) {
    while (!plan.stepSpace(id)) yield;
    const space = plan.space(id);
    if (space.ground) return space.ground;
    const reach = plan.reach, count = Math.ceil(2 * reach / CELL) + 3, h = new Float32Array(count * count), inner = new Uint8Array(count * count);
    const x0 = Math.floor((space.x - reach) / CELL) * CELL, z0 = Math.floor((space.z - reach) / CELL) * CELL;
    let last = plan.levelAt(space.x, space.z);
    for (let n = 0; n < h.length; n++) {
      const x = x0 + (n % count) * CELL, z = z0 + Math.floor(n / count) * CELL, isNear = Math.hypot(x - space.x, z - space.z) < reach;
      if (isNear) {
        // Whatever this place needs of the roads and the spaces next door, a little at a time as well.
        while (!tiles.step(x, z)) yield;
        while (!plan.stepSpace(plan.spaceOf(plan.closest(x, z), x, z))) yield;
        const near = plan.closest(x, z);
        inner[n] = plan.spaceOf(near, x, z) === id ? 1 : 0;
        last = inner[n] || near.distance < 2 * CELL ? groundAt(x, z) : near.y;
      }
      h[n] = last;
      if (n % 24 === 23) yield;
    }
    return { x0, z0, count, h, inner };
  });
  let lastSpace = null;
  const isIn = (grid, x, z) => {
    const i = Math.round((x - grid.x0) / CELL), j = Math.round((z - grid.z0) / CELL);
    return i >= 0 && j >= 0 && i < grid.count && j < grid.count && grid.inner[j * grid.count + i] === 1;
  };
  function farHeightAt(x, z) {
    // Mostly the same space as last time.
    if (lastSpace !== null) { const grid = far.get(lastSpace); if (isIn(grid, x, z)) return groundIn(grid, x, z); }
    const [first, second, third] = plan.spacesAround(x, z);
    for (const id of [first, second, third]) {
      const grid = far.get(id);
      if (isIn(grid, x, z)) { lastSpace = id; return groundIn(grid, x, z); }
    }
    return groundIn(far.get(first), x, z);
  }

  // Makes what will be needed around a place, nearest first, until all of it is there or
  // `enough()` is true. Asks that after every piece of work, each well under 2ms. Returns whether all is done.
  //   reach   how far one can see, for farHeightAt
  //   close   and in which everything else is wanted, trees and water too
  let list = [], at0 = null;
  function prepare(x, z, { reach = 24000, close = 2000, enough = () => true } = {}) {
    if (!at0 || Math.hypot(x - at0.x, z - at0.z) > TILE || at0.reach !== reach || at0.close !== close) {
      at0 = { x, z, reach, close };
      list = [];
      for (const id of plan.spacesNear(x, z, close)) list.push({ d: plan.farFrom(id, x, z) - 1e6, step: () => plan.stepSpace(id) });
      for (const id of plan.spacesNear(x, z, reach)) list.push({ d: plan.farFrom(id, x, z), step: () => far.step(id) });
      for (let a = -close; a <= close; a += TILE) for (let b = -close; b <= close; b += TILE) {
        const d = Math.hypot(a, b);
        if (d <= close) list.push({ d: d - 5e5, step: () => tiles.step(x + a, z + b) });
      }
      // Once more at the very end: making what is far away may have pushed them out.
      list.push(...list.filter(({ d }) => d < 0 && d > -6e5).map(({ d, step }) => ({ d: d + 1e9, step })));
      list.sort((p, q) => q.d - p.d);
    }
    while (list.length) {
      if (list.at(-1).step()) list.pop();
      if (enough()) break;
    }
    return list.length === 0;
  }

  // What stands at the end of each straight of a road, for a driver going `way` along it
  // (1: rising metres, -1: falling): [{ from, to, way, peak, distance, off, up }], where
  // `off` is how far to the left of dead ahead it is and `up` how high it rises, both in
  // radians, seen from the middle of the straight. peak is null where nothing much stands there.
  const views = createCache(64, id => {
    const road = plan.road(id), list = [];
    for (const { kind, from, to } of road.stretches) for (const way of kind === 'straight' ? [1, -1] : []) {
      const eye = at(road, (from + to) / 2), end = at(road, way > 0 ? to : from), heading = eye.heading + (way > 0 ? 0 : Math.PI);
      const sin = Math.sin(heading), cos = Math.cos(heading), found = { from, to, way, peak: null, distance: 0, off: 0, up: 0 };
      let best = 0;
      for (const space of plan.spacesNear(end.x + sin * 2500, end.z + cos * 2500, 0)) for (const peak of plan.space(space).peaks) {
        const dx = peak.x - eye.x, dz = peak.z - eye.z, ahead = dx * sin + dz * cos, off = Math.atan2(dx * cos - dz * sin, ahead), distance = Math.hypot(dx, dz);
        const up = Math.atan2(groundAt(peak.x, peak.z) - eye.y, distance), score = up * Math.max(0, 1 - (off / 0.3) ** 2);
        if (score > best) { best = score; Object.assign(found, { peak, distance, off, up }); }
      }
      list.push(Object.freeze(found));
    }
    return Object.freeze(list);
  });

  return {
    heightAt, groundAt, waterAt, treesAt, valleyAt, roadAt, farHeightAt, prepare, mixAt: plan.mixAt, viewsAlong: id => views.get(id),
    // How many roads, spaces and coarse grids were asked for before they were ready, and made on the spot.
    rushed: () => plan.rushed() + far.rushed,
    kept: () => ({ tiles: tiles.size, views: views.size, far: far.size, ...plan.kept() }),
  };
}
