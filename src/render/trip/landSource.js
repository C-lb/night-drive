// What the drawn land asks of src/drive/land.js, in one place: heights that stay under the road, how
// thick the trees stand, and how far above the water nearby a place is.

import { fbm } from '../../drive/noise.js';
import { halfWidth, mouthOf, widestIn } from '../../drive/tripPlaces.js';
import { HEAD, moundAt, padAt, padsOf, WINGS } from './roadThings.js';
import { NONE, sunk } from './roadPieces.js';

const SHORE = 40; // metres from water that shores are drawn within
const FAR_TREES = { line: 620, from: 0.75 };

export function createLandSource(plan, land) {
  const aspens = plan.seedFor('aspens'), clumps = plan.seedFor('clumps');
  // Pieces of river near a tile of CELL metres
  const CELL = 512, waters = new Map();
  function watersAt(x, z) {
    const i = Math.floor(x / CELL), j = Math.floor(z / CELL), key = i * 65536 + j;
    let list = waters.get(key);
    if (list) return list;
    list = [];
    const mx = (i + 0.5) * CELL, mz = (j + 0.5) * CELL, reach = CELL * 0.75 + SHORE;
    for (const { id } of plan.plotsNear(mx, mz, 420 + reach)) for (const { points } of plan.road(id).rivers) for (let n = 0; n < points.length - 1; n++) {
      const a = points[n], b = points[n + 1], wide = Math.max(a.half, b.half) + Math.hypot(b.x - a.x, b.z - a.z) + reach;
      if (Math.abs(a.x - mx) < wide && Math.abs(a.z - mz) < wide) list.push([a, b]);
    }
    if (waters.size > 300) for (const old of [...waters.keys()].slice(0, 100)) waters.delete(old);
    waters.set(key, list);
    return list;
  }
  // Metres above the water next to a place, or NONE far from any
  function water(x, z, y) {
    let best = SHORE, level = null;
    for (const [a, b] of watersAt(x, z)) {
      const dx = b.x - a.x, dz = b.z - a.z, t = Math.min(1, Math.max(0, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)));
      const away = Math.hypot(x - a.x - dx * t, z - a.z - dz * t) - a.half - (b.half - a.half) * t;
      if (away < best) { best = away; level = a.level + (b.level - a.level) * t; }
    }
    return level === null ? NONE : y - level + 6 * Math.max(0, best / SHORE) ** 2;
  }

  // The height of a lay-by or forecourt there, with `more` metres round it, or null
  const pads = new Map();
  function pad(near, more) {
    const { road, s, left, distance } = near;
    if (distance > 60) return null;
    let list = pads.get(road.id);
    if (!list) { list = padsOf(road); if (pads.size > 300) pads.clear(); pads.set(road.id, list); }
    return list.length ? padAt(road, list, s, left, more) : null;
  }
  // How far a place is outside the road's gravel, or inside it if negative
  const beside = ({ road, s, left, distance }) => distance - halfWidth(road, s, Math.sign(left) || 1);
  // From the road one can see a lake, so few trees stand between the two: 1 where nothing is in the way of them
  function hides(x, z) {
    if (land.roadAt(x, z).distance > 75) return 1;
    let least = 1;
    for (const [a, b] of watersAt(x, z)) if (a.half > 45) least = Math.min(least, Math.max(0.05, (Math.hypot(x - a.x, z - a.z) - a.half - 40) / 60), Math.max(0.05, (Math.hypot(x - b.x, z - b.z) - b.half - 40) / 60));
    return least;
  }

  // The block round a tunnel's mouth, and as much room beside it as a tree has branches
  const inBlock = ({ road, s, distance }) => road.tunnels.some(t => Math.min(Math.abs(s - t.from - HEAD / 2), Math.abs(s - t.to + HEAD / 2)) < HEAD / 2 + 3 && distance < widestIn(road, t) + WINGS + 4);
  // Farms stand in a clearing, open to the road.
  function cleared({ road, s, left }, x, z) {
    for (const p of road.places) {
      if (p.kind !== 'farm') continue;
      if (Math.hypot(p.x - x, p.z - z) < 46) return true;
      if (Math.sign(left) === p.side && Math.abs(s - p.s) < 45 && Math.abs(left) < 160 && Math.hypot(p.x - x, p.z - z) < 160) return true;
    }
    return false;
  }

  const onBridge = ({ road, s, distance }) => road.bridges.some(b => s > b.from - 3.5 && s < b.to + 3.5 && distance < widestIn(road, b) + 1.8);
  const fine = cell => cell < 40;
  return {
    ground(x, z, cell) {
      let y = land.groundAt(x, z);
      const near = land.roadAt(x, z), level = pad(near, 1);
      if (level !== null) y = Math.min(y, level - 0.3);
      return cell ? y - sunk(near, y, cell) : y;
    },
    far: (x, z) => land.farHeightAt(x, z),
    trees(x, z, y, cell) {
      if (fine(cell)) { const near = land.roadAt(x, z); if (pad(near, 5) !== null || cleared(near, x, z) || inBlock(near)) return 0; if (land.waterAt(x, z) === null && moundAt(near, land.groundAt(x, z)) !== null) return 0.62;
        const share = land.treesAt(x, z), out = beside(near);
        // The edge of the wood comes and goes.
        const edge = out > 45 || near.road.tunnels.some(t => near.s > t.from && near.s < t.to) ? 1 : Math.min(1, Math.max(0, (out - 4 - 26 * (0.5 + fbm(x / 34, z / 34, clumps, 2) / 1.2)) / 7));
        return share && share * edge * hides(x, z); }
      const up = (y - plan.levelAt(x, z)) / FAR_TREES.line;
      return up > 1 ? 0 : 0.85 * Math.min(1, (1 - up) / (1 - FAR_TREES.from));
    },
    // How thick grass grows: not on the road, thinly on its gravel's edge and under trees, and not in water
    grass(x, z) {
      const near = land.roadAt(x, z), out = beside(near);
      const y = land.groundAt(x, z);
      if (near.road.tunnels.some(t => near.s > t.from - 1 && near.s < t.to + 1 && near.distance < mouthOf(widestIn(near.road, t)) + 0.5)) return 0;
      if (out < 0.15 || onBridge(near) || pad(near, 0.6) !== null || moundAt(near, y) !== null) return 0;
      const above = water(x, z, y);
      if (above < 0.9 || y - land.valleyAt(x, z) > 500) return 0;
      return Math.min(1, 0.12 + (out - 0.15) / 2.2) * (1 - 0.88 * Math.min(1, land.treesAt(x, z) * 1.6)) * Math.min(1, (above - 0.9) / 1.2);
    },
    // Metres outside a road's gravel, and whether shrubs grow there: 0 to 1
    verge(x, z) {
      const near = land.roadAt(x, z), out = beside(near);
      if (out < 0 || out > 40 || pad(near, 2) !== null || onBridge(near) || inBlock(near) || near.road.tunnels.some(t => near.s > t.from - 3 && near.s < t.to + 3) || cleared(near, x, z)) return { out, grows: 0 };
      const y = land.groundAt(x, z);
      return { out, grows: moundAt(near, y) !== null || water(x, z, y) < 1.1 ? 0 : 1 };
    },
    // What a tree stands on
    foot(x, z) { const y = land.groundAt(x, z), mound = moundAt(land.roadAt(x, z), y); return mound === null ? y : Math.max(y, mound); },
    // Trees stand in groups, 0 to 1, and only young ones on a crossing.
    clump: (x, z) => 0.5 + fbm(x / 13, z / 13, clumps, 2) / 1.2,
    young: (x, z) => moundAt(land.roadAt(x, z), land.groundAt(x, z)) !== null,
    water: (x, z, y, cell) => (fine(cell) ? water(x, z, y) : NONE),
    valley: (x, z, cell = 1) => (fine(cell) ? land.valleyAt(x, z) : plan.levelAt(x, z)),
    noise: (x, z) => 0.5 + fbm(x / 160, z / 160, aspens, 2) / 1.2, // where aspens grow: 0 to 1
    waterNear: watersAt,
    // Whether a piece can be made without holding everything up
    ready: piece => piece !== null,
  };
}
