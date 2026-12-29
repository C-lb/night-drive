// What stands on the ground and stops a car, for game/hits.js: the buildings with their
// columns, the legs of the railway and of footbridges, and parked cars.
//
// The buildings are worked out from the plan, and the rest is taken from the pieces of
// the city as they were built, so it is all where it is seen.

import { createCache } from '../drive/cache.js';
import { boxAt, solidOf } from '../game/hits.js';
import { buildBuildings, buildingLine, pavements, plotsOf } from './city/buildings.js';
import { createContent } from './city/content.js';
import { CARS } from './city/furniture.js';
import { blockBounds } from './city/streets.js';

const NEAR = 14;     // metres from the car
const AGAIN = 4;     // metres to go before looking again
const LEG = 0.6;     // metres a post is wide each way, from which it stops a car
const TALL = 2;      // metres of a box that is a column and not a step

// A block's outline, with its corners cut off as the buildings there have them.
function outline(plan, i, j, look) {
  const bounds = blockBounds(plan, i, j), line = buildingLine(bounds, pavements(plan, i, j, look)), at = plan.junction(i, j), points = [];
  for (const { frame, s0, s1, depth, corner, turn } of plotsOf(plan, i, j, look, bounds)) {
    if (!corner) continue;
    const cut = Math.min(corner.cut, (s1 - s0) * 0.4, depth * 0.4);
    for (const [x, , z] of [frame.at(s1 - cut, 0), turn.at(cut, 0)]) points.push([x + at.x, z + at.z]);
  }
  return { line, solid: solidOf(points) };
}

// The slim things among a block's boxes that go from the ground to over a car's roof
function columns(plan, i, j, look, line) {
  const content = createContent(), at = plan.junction(i, j);
  for (const _ of buildBuildings(plan, i, j, look, content, blockBounds(plan, i, j)));
  return content.boxes
    .filter(b => b.sx === b.sz && b.sx >= 0.4 && b.sx < 1 && b.sy > TALL && b.y - b.sy / 2 < 0.3 && (b.x < line.x0 || b.x > line.x1 || b.z < line.z0 || b.z > line.z1))
    .map(b => boxAt(b.x + at.x, b.z + at.z, b.yaw, b.sx, b.sz));
}

// shown: a Map of the pieces there are, each {made: {x, z, posts, cars}}, as city.stream has it
export function createSolids(plan, look, shown) {
  const blocks = createCache(24, key => {
    const [i, j] = key.split('/').map(Number), { line, solid } = outline(plan, i, j, look);
    return [solid, ...columns(plan, i, j, look, line)];
  });
  let last = null, found = [], pieces = 0;

  function gather(x, z) {
    const keys = new Set(), list = [];
    for (const dx of [-NEAR, 0, NEAR]) for (const dz of [-NEAR, 0, NEAR]) { const { i, j } = plan.blockAt(x + dx, z + dz); keys.add(`${i}/${j}`); }
    for (const key of keys) list.push(...blocks.get(key));
    for (const { made: piece } of shown.values()) {
      const px = x - piece.x, pz = z - piece.z, near = t => Math.abs(t.x - px) < NEAR && Math.abs(t.z - pz) < NEAR;
      for (const p of piece.posts) if (p.w >= LEG && (p.l ?? p.w) >= LEG && near(p)) list.push(boxAt(p.x + piece.x, p.z + piece.z, p.yaw ?? 0, p.w, p.l ?? p.w));
      for (const c of piece.cars) if (near(c)) list.push(boxAt(c.x + piece.x, c.z + piece.z, c.yaw, CARS[c.kind].width, CARS[c.kind].length));
    }
    return list.filter(s => Math.hypot(s.x - x, s.z - z) < s.reach + NEAR);
  }

  return function solidsNear(x, z) {
    if (!last || shown.size !== pieces || Math.hypot(x - last.x, z - last.z) > AGAIN) {
      last = { x, z };
      pieces = shown.size;
      found = gather(x, z);
    }
    return found;
  };
}
