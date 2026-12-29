// The ground: road, markings, kerbs and pavements, to fit drive/cityNetwork.js exactly.
//
// A piece (i, j) of the city holds junction (i, j), the street from it to junction
// (i, j + 1), the one to (i + 1, j), and block (i, j) between them.

import { MARK } from './content.js';
import { diceFor } from './dice.js';

export const CROSSING = { from: 7.3, to: 10 }; // metres from the crossing street's kerb; the stop line is at 10.5
const STOP_LINE = 0.35, PAINT = 0.012;         // metres: its depth, and how far paint is above the road
const LINE = 0.12;
export const NO_PARKING = 9; // metres from each end of a street
export const hasBays = street => street.shoulder >= 2; // room for parked cars beside the lanes
export const RAISED = 0.15;

const DIRS = {
  '+z': { fx: 0, fz: 1, lx: 1, lz: 0 }, '-z': { fx: 0, fz: -1, lx: -1, lz: 0 },
  '+x': { fx: 1, fz: 0, lx: 0, lz: -1 }, '-x': { fx: -1, fz: 0, lx: 0, lz: 1 },
};

// The words and signs painted on the road, as places in a picture of 4 by 2 (see paint.js).
export const WORDS = ['ahead', 'left', 'right', 'aheadLeft', 'aheadRight', 'lookRight', 'lookLeft', 'slow'];

// The two streets that belong to a piece, each as a line from its junction outwards.
//   place(along, across)  metres from this junction's middle, and to the +X or +Z side
//   ways                  the two directions of travel on it
export function streetsOf(plan, i, j) {
  const here = plan.junction(i, j), kerbSide = plan.style.side === 'left' ? 1 : -1;
  return ['z', 'x'].map(axis => {
    const alongZ = axis === 'z';
    const street = alongZ ? plan.streetX(i) : plan.streetZ(j), there = alongZ ? plan.junction(i, j + 1) : plan.junction(i + 1, j);
    const reach = junction => (alongZ ? junction.reachZ : junction.reachX);
    const length = alongZ ? there.z - here.z : there.x - here.x;
    const place = (along, across) => (alongZ ? [across, along] : [along, across]);
    const ways = [
      { dir: `+${axis}`, to: alongZ ? [i, j + 1] : [i + 1, j], junction: there, end: length - reach(there), start: reach(here), sign: 1 },
      { dir: `-${axis}`, to: [i, j], junction: here, end: reach(here), start: length - reach(there), sign: -1 },
    ].map(way => {
      const d = DIRS[way.dir];
      // The side of the street, as `across`, that this direction keeps to.
      return { ...way, ...d, side: kerbSide * (alongZ ? d.lx : d.lz) };
    });
    return { axis, street, place, length, ways, from: reach(here), to: length - reach(there), kerbSide };
  });
}

// What cars may do from lane k, as cityNetwork.js has it: near turns from the lane by the
// kerb, turns across from the innermost where the junction allows them.
export function arrowFor(plan, street, junction, k) {
  const near = plan.style.side, across = near === 'left' ? 'right' : 'left';
  const nearTurn = k === 0, crossTurn = k === street.lanes - 1 && junction.crossTurns;
  if (nearTurn && crossTurn) return ['ahead', near, across];
  if (nearTurn) return ['ahead', near];
  if (crossTurn) return ['ahead', across];
  return ['ahead'];
}

export function* buildStreets(plan, i, j, look, content) {
  const { streets: style } = look, { rng, chance } = diceFor(plan, `streets/${i}/${j}`);
  const junction = plan.junction(i, j), both = streetsOf(plan, i, j);
  const xStreet = plan.streetX(i), zStreet = plan.streetZ(j), corner = junction.cornerRadius;

  // The junction, out to where the kerbs are straight, and its yellow box
  const jx = xStreet.halfWidth + corner, jz = zStreet.halfWidth + corner;
  const rect = (kind, y, x0, z0, x1, z1, uvs) => content.flat(kind, y, [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], uvs);
  rect(MARK.asphalt, 0, -jx, -jz, jx, jz);
  if (chance(style.boxJunction)) {
    const w = xStreet.halfWidth, h = zStreet.halfWidth;
    rect(MARK.hatch, PAINT, -w, -h, w, h);
    for (const side of [-1, 1]) {
      rect(MARK.yellow, PAINT * 1.5, -w, side * h - 0.1, w, side * h + 0.1);
      rect(MARK.yellow, PAINT * 1.5, side * w - 0.1, -h, side * w + 0.1, h);
    }
  }

  for (const road of both) {
    const { street, place, length, ways } = road, half = street.halfWidth;
    const cross = road.axis === 'z' ? [zStreet, plan.streetZ(j + 1)] : [xStreet, plan.streetX(i + 1)];
    const quad = (kind, a0, c0, a1, c1, uvs, y = PAINT) =>
      content.flat(kind, y, [place(a0, c0), place(a0, c1), place(a1, c1), place(a1, c0)], uvs);
    quad(MARK.asphalt, cross[0].halfWidth + corner, -half, length - cross[1].halfWidth - corner, half, undefined, 0);

    // Between the two directions
    const innermost = street.median;
    if (street.median > 0) {
      const a0 = road.from + 0.6, a1 = road.to - 0.6, m = street.median - 0.12;
      quad(MARK.pavement, a0, -m + 0.15, a1, m - 0.15, undefined, RAISED);
      for (const side of [-1, 1]) {
        quad(MARK.kerb, a0, side * (m - 0.15), a1, side * m, undefined, RAISED);
        const [p, q] = [place(a0, side * m), place(a1, side * m)];
        wall(content, p, q);
      }
      for (const [a, back] of [[a0, 1], [a1, -1]]) wall(content, place(a, -m), place(a, m), back);
    } else {
      const solid = street.lanes > 1;
      for (const c of solid ? [-0.13, 0.13] : [0]) {
        if (solid) quad(MARK.white, road.from, c - 0.05, road.to, c + 0.05);
        else dashes(road.from, road.to, 4, 2, (a, b) => quad(MARK.white, a, c - 0.06, b, c + 0.06));
      }
    }

    for (const way of ways) {
      const { side, sign } = way;
      const back = metres => way.end - sign * metres; // along, from the stop line backwards
      const kerbwards = k => side * (street.median + (street.lanes - k - 0.5) * street.laneWidth);
      // The stop line lies past the end of the lanes, before the crossing.
      quad(MARK.white, way.end, side * innermost, way.end + sign * STOP_LINE, side * half);
      for (let k = 1; k < street.lanes; k++) {
        const c = side * (street.median + k * street.laneWidth);
        quad(MARK.white, back(0), c - LINE / 2, back(12), c + LINE / 2);
        dashes(12, Math.abs(way.end - way.start), 2, 4, (a, b) => quad(MARK.white, back(a), c - LINE / 2, back(b), c + LINE / 2));
      }
      // By the kerb
      const lines = style.edges === 'double yellow' ? [0.22, 0.4] : style.edges ? [0.22] : [];
      const bays = hasBays(street), along = bays ? [[road.from - 3, road.from + NO_PARKING], [road.to - NO_PARKING, road.to + 3]] : [[road.from - 3, road.to + 3]];
      for (const c of lines) for (const [a, b] of along) quad(MARK.yellow, a, side * (half - c - 0.07), b, side * (half - c));
      if (bays) for (let a = road.from + NO_PARKING; a <= road.to - NO_PARKING; a += 6) quad(MARK.white, a, side * (half - street.shoulder), a + 0.1, side * (half - 0.1));

      const glyph = (word, along, across, w, h, upX, upZ) => {
        const n = WORDS.indexOf(word), u = n % 4, v = Math.floor(n / 4);
        const [x, z] = place(along, across), rx = -upZ, rz = upX; // right of someone looking along `up`
        const spot = (a, b) => [x + rx * a * w / 2 + upX * b * h / 2, z + rz * a * w / 2 + upZ * b * h / 2];
        content.flat(MARK.word, PAINT, [spot(-1, -1), spot(1, -1), spot(1, 1), spot(-1, 1)],
          [[u, v + 1], [u + 1, v + 1], [u + 1, v], [u, v]].map(([a, b]) => [a / 4, b / 2]));
      };
      for (let k = 0; k < street.lanes; k++) {
        const turns = arrowFor(plan, street, way.junction, k);
        // Three ways from one lane need two arrows, one behind the other.
        const arrows = turns.length === 1 ? ['ahead'] : [turns[1] === 'left' ? 'aheadLeft' : 'aheadRight', ...(turns[2] ? [turns[2]] : [])];
        const spots = Math.abs(way.end - way.start) > 70 ? [5, 30] : [5];
        for (const spot of spots) arrows.forEach((arrow, n) => glyph(arrow, back(spot + n * 6), kerbwards(k), 1.5, 4.2, way.fx, way.fz));
      }
      if (street.lanes === 1 && chance(style.slow)) glyph('slow', back(46), kerbwards(0), 2.5, 3.4, way.fx, way.fz);
    }

    // Crossings, one at each end
    for (const [middle, sign, kerb] of [[0, 1, cross[0].halfWidth], [length, -1, cross[1].halfWidth]]) {
      const a = middle + sign * (kerb + CROSSING.from), b = middle + sign * (kerb + CROSSING.to);
      const kind = style.crossing === 'yellow stripes' ? MARK.yellow : MARK.white;
      const from = street.median > 0 ? street.median : 0, words = style.roadWords ? 1.75 : 0.3;
      for (const side of [-1, 1]) {
        for (let c = from + 0.3; c + 0.5 < half - words; c += 1) quad(kind, a, side * c, b, side * (c + 0.5));
        if (!style.roadWords) continue;
        const [ox, oz] = place(0, 1); // the way across
        const word = (name, at, facing) => {
          const n = WORDS.indexOf(name), u = n % 4, v = Math.floor(n / 4), upX = ox * facing, upZ = oz * facing, rx = -upZ, rz = upX;
          const [x, z] = place((a + b) / 2, at), spot = (p, q) => [x + rx * p * 1.25 + upX * q * 0.62, z + rz * p * 1.25 + upZ * q * 0.62];
          content.flat(MARK.word, PAINT, [spot(-1, -1), spot(1, -1), spot(1, 1), spot(-1, 1)],
            [[u, v + 1], [u + 1, v + 1], [u + 1, v], [u, v]].map(([p, q]) => [p / 4, q / 2]));
        };
        // The nearest cars come from the right where they keep left.
        word(road.kerbSide === 1 ? 'lookRight' : 'lookLeft', side * (half - 0.95), -side);
      }
    }
    // Gullies
    for (let a = road.from + 4 + rng() * 10; a < road.to - 2; a += 18 + rng() * 14) {
      for (const side of [-1, 1]) quad(MARK.grate, a, side * (half - 0.62), a + 0.5, side * (half - 0.12), [[0, 0], [0, 1], [1, 1], [1, 0]]);
    }
  }
  yield;
  buildPavement(plan, i, j, content);
}

// An upright strip up to kerb height. It is seen from either side.
function wall(content, [x0, z0], [x1, z1]) {
  const a = [x0, 0, z0], b = [x1, 0, z1], c = [x1, RAISED, z1], d = [x0, RAISED, z0];
  content.triangle(MARK.kerb, a, b, c, [[1, 0], [1, 0], [1, 0]]);
  content.triangle(MARK.kerb, a, c, d, [[1, 0], [1, 0], [1, 0]]);
}

function dashes(from, to, mark, gap, draw) {
  for (let a = from; a < to - 0.5; a += mark + gap) draw(a, Math.min(to, a + mark));
}

// The kerb of a block, as a ring of points `inset` metres in from it.
export function kerbLine({ x0, z0, x1, z1 }, radius, inset = 0, steps = 7) {
  const r = radius - inset, ring = [];
  const corners = [[x1 - radius, z1 - radius, 0], [x0 + radius, z1 - radius, 1], [x0 + radius, z0 + radius, 2], [x1 - radius, z0 + radius, 3]];
  for (const [cx, cz, quarter] of corners) for (let n = 0; n <= steps; n++) {
    const angle = (quarter + n / steps) * Math.PI / 2;
    ring.push([cx + r * Math.cos(angle), cz + r * Math.sin(angle)]);
  }
  return ring;
}

// The block's place in its piece's coordinates.
export function blockBounds(plan, i, j) {
  const { x0, z0, x1, z1, district, seed } = plan.block(i, j), junction = plan.junction(i, j);
  return { x0: x0 - junction.x, z0: z0 - junction.z, x1: x1 - junction.x, z1: z1 - junction.z, district, seed };
}

function buildPavement(plan, i, j, content) {
  const block = blockBounds(plan, i, j), radius = plan.junction(i, j).cornerRadius, stone = 0.28;
  const outer = kerbLine(block, radius), inner = kerbLine(block, radius, stone);
  const middle = [(block.x0 + block.x1) / 2, RAISED, (block.z0 + block.z1) / 2], up = ([x, z]) => [x, RAISED, z];
  outer.forEach((p, n) => {
    const q = outer[(n + 1) % outer.length], a = inner[n], b = inner[(n + 1) % inner.length];
    wall(content, p, q);
    content.triangle(MARK.kerb, up(p), up(a), up(b));
    content.triangle(MARK.kerb, up(p), up(b), up(q));
    content.triangle(MARK.pavement, middle, up(b), up(a));
  });
}
