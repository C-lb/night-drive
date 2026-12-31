// Which pieces of land are drawn from a place, and the heights in each. No three in here.
//
// The land is a tree of squares: the largest has the coarsest grid, and near the eye each
// gives way to four with grids twice as fine. Towards the far edge of its range the points
// that a finer piece has more than its neighbour slide onto the line between the ones they
// share, so pieces of two sizes meet, and nothing jumps when one takes over from the other.

export const CELLS = 32, ROW = CELLS + 1;
// size: metres across a piece; range: metres from the eye that they are used to; ground: from
// groundAt, and otherwise from farHeightAt
export const LEVELS = [
  { size: 128, range: 300, ground: true }, { size: 256, range: 720, ground: true }, { size: 512, range: 1650, ground: true },
  { size: 1024, range: 3900, ground: true }, { size: 2048, range: 11000, ground: false }, { size: 4096, range: 18000, ground: false }, // none may reach past what land.prepare makes, or it is made on the spot: 50 ms
];
export const REACH = 24000, CLOSE = 5400; // metres, for land.prepare
export const PIECES = 620; // that there is room for. A place needs up to 540, and with fewer they would push each other out for ever
export const MORPH = 0.8; // share of a range from which points begin to slide
export const VALUES = 8;  // of a point: height, the same in the coarser piece, tree cover, metres above water nearby; slope along x and z, and those in the coarser piece

const boxDistance = (x, z, x0, z0, size) => Math.hypot(Math.max(x0 - x, 0, x - x0 - size), Math.max(z0 - z, 0, z - z0 - size));
const piece = (x, z, level, i, j) => { const { size } = LEVELS[level]; return { key: `${level}/${i}/${j}`, level, i, j, x: i * size, z: j * size, size, d: boxDistance(x, z, i * size, j * size, size) }; };

// The pieces to draw from (x, z). has(key): whether a piece is made. One whose four finer ones aren't
// all there yet stands in for them. Returns { draw, want }: those there are, and those to make, nearest first.
export function choose(x, z, has) {
  const draw = [], want = [], top = LEVELS.length - 1, { size, range } = LEVELS[top];
  function visit(p) {
    const made = has(p.key);
    if (!made) want.push(p);
    if (p.level === 0 || p.d > LEVELS[p.level - 1].range) { if (made) draw.push(p); return made; }
    const at = draw.length;
    let all = true;
    for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) all = visit(piece(x, z, p.level - 1, p.i * 2 + a, p.j * 2 + b)) && all;
    if (all) return true;
    if (made) { draw.length = at; draw.push(p); }
    return made;
  }
  const i0 = Math.floor((x - range) / size), i1 = Math.floor((x + range) / size), j0 = Math.floor((z - range) / size), j1 = Math.floor((z + range) / size);
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const p = piece(x, z, top, i, j); if (p.d <= range) visit(p); }
  want.sort((a, b) => a.d - b.d || b.level - a.level);
  return { draw, want };
}

// Makes a piece's points, a row at a time. source: { ground, far, trees, water }: the first two are
// (x, z, cell) => height, and the others (x, z, height, cell) => number
export function* growPiece({ level, x, z, size }, source) {
  const cell = size / CELLS, coarser = LEVELS[level + 1], fine = LEVELS[level].ground, here = fine ? source.ground : source.far;
  // Two more points on every side, for the slopes there are in the coarser piece
  const wide = ROW + 4, own = new Float32Array(wide * wide), other = coarser && coarser.ground !== fine ? new Float32Array(wide * wide) : own, points = new Float32Array(ROW * ROW * VALUES);
  for (let b = 0; b < wide; b++) {
    for (let a = 0; a < wide; a++) {
      const px = x + (a - 2) * cell, pz = z + (b - 2) * cell;
      own[b * wide + a] = here(px, pz, cell);
      if (other !== own && a % 2 === 0 && b % 2 === 0) other[b * wide + a] = source.far(px, pz, 2 * cell);
    }
    yield;
  }
  // In the coarser piece, places between two of its points lie on the line between them. Its
  // triangles are cut from the corner with the lowest x and z to the one opposite.
  const between = (get, a, b) => (a % 2 ? (b % 2 ? (get(a - 1, b - 1) + get(a + 1, b + 1)) / 2 : (get(a - 1, b) + get(a + 1, b)) / 2) : b % 2 ? (get(a, b - 1) + get(a, b + 1)) / 2 : get(a, b));
  const at = (a, b) => other[b * wide + a], slopeX = (a, b) => (at(a + 2, b) - at(a - 2, b)) / (4 * cell), slopeZ = (a, b) => (at(a, b + 2) - at(a, b - 2)) / (4 * cell);
  let low = Infinity, high = -Infinity;
  for (let b = 2; b < ROW + 2; b++) {
    for (let a = 2; a < ROW + 2; a++) {
      const n = ((b - 2) * ROW + a - 2) * VALUES, k = b * wide + a, px = x + (a - 2) * cell, pz = z + (b - 2) * cell, y = own[k];
      points[n] = y;
      points[n + 1] = coarser ? between(at, a, b) : y;
      points[n + 2] = source.trees(px, pz, y, cell);
      points[n + 3] = source.water(px, pz, y, cell);
      points[n + 4] = (own[k + 1] - own[k - 1]) / (2 * cell);
      points[n + 5] = (own[k + wide] - own[k - wide]) / (2 * cell);
      points[n + 6] = coarser ? between(slopeX, a, b) : points[n + 4];
      points[n + 7] = coarser ? between(slopeZ, a, b) : points[n + 5];
      low = Math.min(low, y, points[n + 1]);
      high = Math.max(high, y, points[n + 1]);
    }
    yield;
  }
  return { points, low, high };
}
