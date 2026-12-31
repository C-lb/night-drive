// Rivers and lakes cut into pieces: grids of ROWS along the water by COLUMNS across it, a little
// wider than the water, so that the shore cuts them where it will. No three in here.

export const ROWS = 13, OVER = 3.5; // OVER: metres beyond the bank
const ACROSS = [-1, -0.93, -0.82, -0.6, -0.3, 0, 0.3, 0.6, 0.82, 0.93, 1];
export const COLUMNS = ACROSS.length, POINTS = ROWS * COLUMNS;

export function waterOf(road) {
  const list = [];
  road.rivers.forEach(({ points }, r) => {
    for (let n = 0; n < points.length - 1; n += ROWS - 1) {
      const part = points.slice(n, n + ROWS), middle = part[part.length >> 1], wide = Math.max(...part.map(p => p.half)) + OVER;
      const reach = Math.max(...part.map(p => Math.hypot(p.x - middle.x, p.z - middle.z))) + wide;
      list.push({ key: `${road.id}/${r}/${n}`, points, from: n, count: part.length, x: middle.x, y: middle.level, z: middle.z, reach, half: wide });
    }
  });
  return list;
}

// For each point: place, from the middle of the piece; and its depth in metres, metres to the bank, and the water's
// speed along x and z.
export function* growWater({ points, from, count, x: mx, y: my, z: mz }, ground, out) {
  for (let r = 0; r < ROWS; r++) {
    const n = from + Math.min(r, count - 1), p = points[n], a = points[Math.max(0, n - 1)], b = points[Math.min(points.length - 1, n + 1)], long = Math.hypot(b.x - a.x, b.z - a.z) || 1, dx = (b.x - a.x) / long, dz = (b.z - a.z) / long;
    const wide = p.half + OVER, speed = 2.6 / (1 + (p.half / 14) ** 2);
    for (let c = 0; c < COLUMNS; c++) {
      const off = ACROSS[c] * wide, x = p.x + dz * off, z = p.z - dx * off, i = r * COLUMNS + c;
      out.place.set([x - mx, p.level - my, z - mz], i * 3);
      out.water.set([p.level - ground(x, z), p.half - Math.abs(off), dx * speed, dz * speed], i * 4);
    }
    yield;
  }
}
export function indexOf() {
  const list = [];
  for (let r = 0; r < ROWS - 1; r++) for (let c = 0; c < COLUMNS - 1; c++) { const a = r * COLUMNS + c, b = a + COLUMNS; list.push(a, b, a + 1, a + 1, b, b + 1); }
  return list;
}
export const roomFor = () => ({ place: new Float32Array(POINTS * 3), water: new Float32Array(POINTS * 4) });
