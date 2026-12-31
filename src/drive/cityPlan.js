// The city's layout: an endless grid of streets, the blocks between them and
// the district each block belongs to.
//
// streetX(i) runs along Z at x = centre; streetZ(j) runs along X at z = centre.
// Junction (i, j) is where the two cross. Block (i, j) lies between streets i
// and i + 1, and j and j + 1. Everything follows from the seed, the style and
// the indices, so any part of the city can be made without its neighbours.

import { createCache } from './cache.js';
import { styleById } from './cityStyles.js';
import { makeRng } from './rng.js';

const CORNER_RADIUS = 8; // the kerb's, at the corners of a block
const SETBACK = 12.5;    // from the crossing street's kerb to the stop line: the corner, then a zebra crossing. It is also
                         // what makes corners wide enough to take at 20km/h or more

const mod = (n, m) => ((n % m) + m) % m;

export function createCityPlan(seed, styleId) {
  const style = styleById(styleId);
  const rngFor = name => makeRng(`${seed}/${style.id}/${name}`);
  const seedFor = name => Math.floor(rngFor(name)() * 2 ** 32) | 0;

  function createStreets(axis) {
    const { pitch, shift, avenueEvery } = style.grid[axis];
    // One street in each group is an avenue, never the group's last, so that two
    // avenues are never next to each other unless every street is one.
    const avenueIn = group => Math.floor(rngFor(`avenue/${axis}/${group}`)() * Math.max(1, avenueEvery - 1));
    const streets = createCache(512, i => {
      const rng = rngFor(`street/${axis}/${i}`);
      const kind = mod(i, avenueEvery) === avenueIn(Math.floor(i / avenueEvery)) ? 'avenue' : 'street';
      const { lanes: choices, laneWidth, median, shoulder, limit } = style[kind];
      const centre = i * pitch + (rng() * 2 - 1) * shift;
      const lanes = choices[Math.floor(rng() * choices.length)];
      return Object.freeze({
        index: i, class: kind, centre,
        halfWidth: median + lanes * laneWidth + shoulder, // centre line to kerb
        lanes, laneWidth, median, shoulder,               // lanes: each way
        limit: limit / 3.6,
      });
    });
    return {
      streets, get: i => streets.get(i),
      // The index of the last street at or before a coordinate.
      before(at) {
        let i = Math.floor(at / pitch);
        while (streets.get(i).centre > at) i--;
        while (streets.get(i + 1).centre <= at) i++;
        return i;
      },
    };
  }
  const xs = createStreets('x'), zs = createStreets('z');

  const crossFrom = Math.floor(rngFor('cross turns')() * 3);
  const junctions = createCache(512, key => {
    const [i, j] = key.split('/').map(Number);
    const a = xs.get(i), b = zs.get(j);
    return Object.freeze({
      x: a.centre, z: b.centre,
      // Lanes stop and start this far from the middle, along x and along z.
      reachX: a.halfWidth + SETBACK, reachZ: b.halfWidth + SETBACK,
      cornerRadius: CORNER_RADIUS,
      // Whether cars may turn across oncoming traffic: right where they keep left,
      // left where they keep right. Every third junction along any street allows
      // it; the others need a No Turn sign. cityNetwork.js explains why.
      crossTurns: mod(i + j, 3) === crossFrom,
      seed: seedFor(`junction/${key}`),
    });
  });

  // Districts are the areas nearest to scattered centres, one centre to each
  // square. Going by (column + 2 * row), the eight squares around a square all
  // take a different place in the mix from it.
  const size = style.districts.size, kinds = [...style.districts.mix];
  const order = rngFor('district order');
  for (let n = kinds.length - 1; n > 0; n--) {
    const m = Math.floor(order() * (n + 1));
    [kinds[n], kinds[m]] = [kinds[m], kinds[n]];
  }
  function districtAround(x, z) {
    const cx = Math.floor(x / size), cz = Math.floor(z / size);
    let best = Infinity, kind;
    for (let i = cx - 1; i <= cx + 1; i++) {
      for (let j = cz - 1; j <= cz + 1; j++) {
        const rng = rngFor(`district/${i}/${j}`);
        const dx = (i + 0.25 + rng() / 2) * size - x, dz = (j + 0.25 + rng() / 2) * size - z;
        const d = dx * dx + dz * dz;
        if (d < best) { best = d; kind = kinds[mod(i + 2 * j, kinds.length)]; }
      }
    }
    return kind;
  }

  const blocks = createCache(512, key => {
    const [i, j] = key.split('/').map(Number);
    const west = xs.get(i), east = xs.get(i + 1), south = zs.get(j), north = zs.get(j + 1);
    const x0 = west.centre + west.halfWidth, x1 = east.centre - east.halfWidth;
    const z0 = south.centre + south.halfWidth, z1 = north.centre - north.halfWidth;
    return Object.freeze({
      x0, z0, x1, z1, // kerb to kerb, pavement included
      district: districtAround((x0 + x1) / 2, (z0 + z1) / 2),
      seed: seedFor(`block/${key}`),
    });
  });
  const block = (i, j) => blocks.get(`${i}/${j}`);

  return {
    seed, style, block,
    streetX: xs.get, streetZ: zs.get,
    junction: (i, j) => junctions.get(`${i}/${j}`),
    // The indices of the block a point is in. A road counts with the block on its +X, +Z side.
    blockAt: (x, z) => ({ i: xs.before(x), j: zs.before(z) }),
    district: (x, z) => block(xs.before(x), zs.before(z)).district, // always a whole block's
    cached: () => xs.streets.size + zs.streets.size + junctions.size + blocks.size,
  };
}
