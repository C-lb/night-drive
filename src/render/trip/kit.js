// Builds things out of flat pieces, all into one list of points. No three in here.
//
// A frame says where a thing stands: left, up and ahead of it are its own metres.
// Every point has a colour, given as 0xrrggbb, and a kind that says what it is made of (KIND), and `spot`:
// where it is in the picture of signs, or on a window, or how far a wire is from its middle.

export const KIND = { matt: 0, metal: 1, reflector: 2, lamp: 3, window: 4, sign: 5, concrete: 6, tunnel: 7, turf: 8, wire: 9, lit: 10, stone: 11, strip: 12, portal: 13 };
export const STRIDE = 13; // place 3, normal 3, colour 3, kind 1, spot 2, how open to the sky it is 1

const linear = c => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4), colours = new Map();
const lin = hex => { let c = colours.get(hex); if (!c) { c = [linear(hex >> 16 & 255), linear(hex >> 8 & 255), linear(hex & 255)]; colours.set(hex, c); } return c; };

export function createKit(mx, my, mz) {
  const points = [], index = [];
  let low = Infinity, high = -Infinity;
  function vertex(p, n, hex, kind, spot = [0, 0], open = 1) {
    points.push(p[0] - mx, p[1] - my, p[2] - mz, n[0], n[1], n[2], ...lin(hex), kind, spot[0], spot[1], open);
    if (p[1] < low) low = p[1];
    if (p[1] > high) high = p[1];
    return points.length / STRIDE - 1;
  }
  // Four corners in order round it, all in the world
  function quad(corners, normal, hex, kind = 0, spots = null, open = [1, 1, 1, 1]) {
    const [a, b, c, d] = corners.map((p, n) => vertex(p, Array.isArray(normal[0]) ? normal[n] : normal, hex, kind, spots?.[n], open[n]));
    index.push(a, b, c, a, c, d);
  }
  function triangle(corners, normal, hex, kind = 0) { index.push(...corners.map(p => vertex(p, normal, hex, kind))); }

  function frame(x, y, z, heading) {
    const sin = Math.sin(heading), cos = Math.cos(heading);
    const at = (l, u, f) => [x + l * cos + f * sin, y + u, z - l * sin + f * cos], way = (l, u, f) => { const d = Math.hypot(l, u, f) || 1; return [(l * cos + f * sin) / d, u / d, (f * cos - l * sin) / d]; };
    const self = {
      at, way, heading,
      flat(corners, normal, hex, kind, spots, open) { quad(corners.map(c => at(...c)), way(...normal), hex, kind, spots, open); },
      // From one corner to the other; `sides` leaves faces out: any of l r u d f b
      box([l0, u0, f0], [l1, u1, f1], hex, kind = 0, leave = 'd') {
        const c = (l, u, f) => [l, u, f], faces = {
          l: [[c(l1, u0, f0), c(l1, u0, f1), c(l1, u1, f1), c(l1, u1, f0)], [1, 0, 0]], r: [[c(l0, u0, f1), c(l0, u0, f0), c(l0, u1, f0), c(l0, u1, f1)], [-1, 0, 0]],
          u: [[c(l0, u1, f0), c(l1, u1, f0), c(l1, u1, f1), c(l0, u1, f1)], [0, 1, 0]], d: [[c(l0, u0, f0), c(l0, u0, f1), c(l1, u0, f1), c(l1, u0, f0)], [0, -1, 0]],
          f: [[c(l0, u0, f1), c(l0, u1, f1), c(l1, u1, f1), c(l1, u0, f1)], [0, 0, 1]], b: [[c(l0, u0, f0), c(l1, u0, f0), c(l1, u1, f0), c(l0, u1, f0)], [0, 0, -1]],
        };
        for (const [name, [corners, normal]] of Object.entries(faces)) if (!leave.includes(name)) self.flat(corners, normal, hex, kind);
      },
      // Something round that stands up, narrower at the top if need be
      pole(l, f, u0, u1, r0, r1, hex, kind = 0, sides = 6) {
        for (let n = 0; n < sides; n++) {
          const [a, b] = [n, n + 1].map(k => k / sides * 2 * Math.PI), corners = [[a, u0, r0], [b, u0, r0], [b, u1, r1], [a, u1, r1]];
          quad(corners.map(([t, u, r]) => at(l + Math.sin(t) * r, u, f + Math.cos(t) * r)), corners.map(([t]) => way(Math.sin(t), 0, Math.cos(t))), hex, kind);
        }
      },
    };
    return self;
  }
  // A shape drawn along a line. line: [{ x, y, z, heading, open }]; shape: [[left, up], ...]; its normals point to the left of the shape's own way.
  // round: whether it is a curve, and not flat pieces with corners between them
  function along(line, shape, hex, kind = 0, open = 1, round = false) {
    const flat = shape.slice(1).map((b, n) => { const a = shape[n], long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [-(b[1] - a[1]) / long, (b[0] - a[0]) / long]; });
    const normal = (n, end) => {
      const own = flat[n], next = flat[n + (end ? 1 : -1)];
      if (!round || !next || own[0] * next[0] + own[1] * next[1] < 0.8) return own;
      const l = own[0] + next[0], u = own[1] + next[1], d = Math.hypot(l, u);
      return [l / d, u / d];
    };
    let last = null;
    for (const p of line) {
      const sin = Math.sin(p.heading), cos = Math.cos(p.heading), row = [];
      for (let n = 0; n < shape.length - 1; n++) {
        for (const end of [0, 1]) { const q = shape[n + end], [nl, nu] = normal(n, end); row.push(vertex([p.x + q[0] * cos, p.y + q[1], p.z - q[0] * sin], [nl * cos, nu, -nl * sin], hex, kind, [p.s ?? 0, q[1]], p.open ?? open)); }
      }
      if (last) for (let n = 0; n < row.length; n += 2) index.push(last[n], last[n + 1], row[n], last[n + 1], row[n + 1], row[n]);
      last = row;
    }
  }
  // A wire that hangs between two places
  function wire(a, b, sag, half, hex) {
    let last = null;
    for (let n = 0; n <= 8; n++) {
      const t = n / 8, p = [0, 1, 2].map(k => a[k] + (b[k] - a[k]) * t);
      p[1] -= sag * 4 * t * (1 - t);
      const row = [-1, 1].map(side => vertex(p, [0, 1, 0], hex, KIND.wire, [side, half]));
      if (last) index.push(last[0], last[1], row[0], last[1], row[1], row[0]);
      last = row;
    }
  }
  return { vertex, quad, triangle, frame, along, wire, get result() { return { points: new Float32Array(points), index: new Uint32Array(index), low, high }; } };
}
