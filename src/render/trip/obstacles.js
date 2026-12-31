// What the car runs into on a roadtrip: what roadThings.js has built, trees, cliffs and deep water. No three in here.

import { halfWidth, mouthOf, WALL } from '../../drive/tripPlaces.js';
import { boxAt } from '../../game/hits.js';
import { LONG, roofed, widest } from './roadThings.js';

const NEAR = 14, CELL = 4, STEEP = 0.85, WET = 0.45; // metres round the car that it asks for; the land's own walls come in boxes of CELL

// live: a map of what is built, each { piece, solids }
export function createObstacles(land, live) {
  const cells = new Map(), inTunnel = (road, s, out) => road.tunnels.some(t => s > t.from && s < t.to && out < mouthOf(widest(road, t)) + WALL);
  const over = (x, z) => { const { road, s, distance } = land.roadAt(x, z); return road.tunnels.length > 0 && inTunnel(road, s, distance); };
  function wallAt(i, j) {
    const key = i * 1048576 + j;
    let wall = cells.get(key);
    if (wall === undefined) {
      const x = (i + 0.5) * CELL, z = (j + 0.5) * CELL, { road, s, left, distance } = land.roadAt(x, z), out = distance - halfWidth(road, s, Math.sign(left) || 1);
      wall = null;
      if (out > 3 && !inTunnel(road, s, distance)) {
        const y = land.groundAt(x, z), slope = Math.hypot(land.groundAt(x + 1.5, z) - land.groundAt(x - 1.5, z), land.groundAt(x, z + 1.5) - land.groundAt(x, z - 1.5)) / 3, level = land.waterAt(x, z);
        if (slope > STEEP || (level !== null && level - y > WET)) wall = boxAt(x, z, 0, CELL, CELL);
      }
      if (cells.size > 6000) for (const old of [...cells.keys()].slice(0, 2000)) cells.delete(old);
      cells.set(key, wall);
    }
    return wall;
  }
  let gathered = null, found = [];
  // trees(x, z, far): [x, y, z, size] of each that near
  return function solidsNear(x, z, trees = () => []) {
    if (gathered && gathered.made === live.size && Math.hypot(x - gathered.x, z - gathered.z) < 3) return found;
    gathered = { x, z, made: live.size };
    found = [];
    for (const { piece, solids } of live.values()) if (Math.hypot(piece.x - x, piece.z - z) < LONG + 160) for (const s of solids) if (Math.hypot(s.x - x, s.z - z) < s.reach + NEAR) found.push(s);
    // Over a tunnel there are woods and cliffs, but not in it.
    const on = land.roadAt(x, z);
    if (inTunnel(on.road, on.s, on.distance) || (roofed(on.road, on.s) && on.distance < 9)) return found;
    for (const [tx, , tz, size] of trees(x, z, NEAR)) if (!over(tx, tz)) found.push(boxAt(tx, tz, 0, 0.3 + 0.35 * size, 0.3 + 0.35 * size));
    for (let i = Math.floor((x - NEAR) / CELL); i <= Math.floor((x + NEAR) / CELL); i++) for (let j = Math.floor((z - NEAR) / CELL); j <= Math.floor((z + NEAR) / CELL); j++) { const wall = wallAt(i, j); if (wall) found.push(wall); }
    return found;
  };
}
