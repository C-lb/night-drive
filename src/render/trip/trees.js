// The shapes of trees: spruces with every bough, and an aspen. Their needles and leaves are cut
// out of the boughs by the material (forest.js), so boughs are few and wide.
//
// Attributes: normal; `bough`: metres across and along it, how open to the sky it is, and what
// it is (0 needles, 1 bark, 2 to 2.5 leaves, from the middle of a clump to its edge, 3 an aspen's bark).

import { BufferAttribute, BufferGeometry } from 'three/webgpu';
import { makeRng } from '../../drive/rng.js';

const TURN = 2 * Math.PI, lerp = (a, b, t) => a + (b - a) * t;
const unit = v => { const l = Math.hypot(...v) || 1; return v.map(c => c / l); };

export const SHAPES = [
  { height: 21, reach: 2.75, skirt: 0.05, whorls: 32, boughs: 8, sag: 0.62, taper: 0.8 },
  { height: 24, reach: 1.95, skirt: 0.09, whorls: 36, boughs: 7, sag: 0.8, taper: 0.62 },
  { height: 14, reach: 2.6, skirt: 0.03, whorls: 22, boughs: 9, sag: 0.45, taper: 0.95 },
  { height: 13, reach: 2.6, leafy: true },
];
export const WIDE = 3.3; // metres either side of the trunk that hold any of them

function sketch() {
  const position = [], normal = [], bough = [], index = [];
  return {
    vertex(p, n, at) { position.push(...p); normal.push(...unit(n)); bough.push(...at); return position.length / 3 - 1; },
    face: (...corners) => index.push(...corners),
    build() {
      const geometry = new BufferGeometry();
      geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
      geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normal), 3));
      geometry.setAttribute('bough', new BufferAttribute(new Float32Array(bough), 4));
      geometry.setIndex(index);
      return geometry;
    },
  };
}
function trunk(to, height, radius, sides, what = 1) {
  const rows = [[0, 1.25], [0.03, 1], [0.5, 0.62], [1, 0.04]].map(([t, r]) => Array.from({ length: sides + 1 }, (_, k) => {
    const a = k / sides * TURN;
    return to.vertex([Math.sin(a) * radius * r, t * height, Math.cos(a) * radius * r], [Math.sin(a), 0.1, Math.cos(a)], [k / sides, t * height, 0.25 + 0.6 * t, what]);
  }));
  for (let n = 0; n < rows.length - 1; n++) for (let k = 0; k < sides; k++) { to.face(rows[n][k], rows[n][k + 1], rows[n + 1][k]); to.face(rows[n][k + 1], rows[n + 1][k + 1], rows[n + 1][k]); }
}

function spruce({ height, reach, skirt, whorls, boughs, sag, taper }, rng) {
  const to = sketch(), between = (a, b) => a + (b - a) * rng();
  trunk(to, height * 0.97, height * 0.0075, 5);
  let turn = rng() * TURN;
  for (let w = 0; w < whorls; w++) {
    const t = w / (whorls - 1), level = lerp(skirt, 0.965, t ** 0.93), long = reach * (1 - t) ** taper * (t < 0.1 ? 0.75 : 1) + 0.14, count = t > 0.75 ? boughs - 1 : boughs;
    turn += 2.4 + between(-0.3, 0.3);
    for (let k = 0; k < count; k++) {
      if (rng() < 0.07 && t < 0.85) continue;
      const angle = turn + (k + between(-0.3, 0.3)) / count * TURN, length = long * between(0.68, 1.18), rise = lerp(0.05, 0.75, t * t) + between(-0.12, 0.12), drop = sag * between(0.7, 1.3) * lerp(1, 0.6, t);
      const y0 = level * height + between(-0.4, 0.4) * height / whorls, wide = length * between(0.24, 0.33), sin = Math.sin(angle), cos = Math.cos(angle), open = lerp(0.6, 1, t);
      const put = (u, side) => {
        const out = length * u * (1 - 0.08 * u), y = y0 + length * (rise * u - drop * u * u) - Math.abs(side) * wide * 0.55;
        return to.vertex([sin * out + cos * side * wide, y, cos * out - sin * side * wide], [sin * (0.35 + 0.6 * u) + cos * side * 0.7, 0.75, cos * (0.35 + 0.6 * u) - sin * side * 0.7], [side * wide, u * length, open * lerp(0.28, 1, u), 0]);
      };
      const root = put(0, 0), left = put(0.4, 1), middle = put(0.5, 0), right = put(0.4, -1), tip = put(1.05, 0);
      to.face(root, left, middle, root, middle, right, left, tip, middle, middle, tip, right);
    }
  }
  return to.build();
}

// An aspen: a pale trunk that is bare below, and clumps of leaves
function aspen({ height, reach }, rng) {
  const to = sketch(), between = (a, b) => a + (b - a) * rng();
  trunk(to, height * 0.93, 0.12, 6, 3);
  for (let n = 0; n < 96; n++) {
    const t = Math.sqrt(rng()), y = lerp(0.34, 0.97, rng()), round = Math.sin(Math.PI * Math.min(1, (y - 0.28) / 0.74) ** 0.8), a = rng() * TURN, r = reach * round * t * 0.86 + 0.1;
    const c = [Math.sin(a) * r, y * height, Math.cos(a) * r], out = unit([Math.sin(a) * t, (y - 0.6) * 1.4 + 0.3, Math.cos(a) * t]), half = between(0.45, 0.85), b = rng() * TURN, p = rng() * Math.PI - Math.PI / 2;
    const e = [Math.cos(b), 0, -Math.sin(b)], f = [Math.sin(b) * Math.sin(p), Math.cos(p), Math.cos(b) * Math.sin(p)];
    const seven = [[0, 0, 2], ...Array.from({ length: 6 }, (_, k) => [Math.sin(k * Math.PI / 3), Math.cos(k * Math.PI / 3), 2.5])].map(([u, v, w]) => {
      const at = c.map((q, k) => q + (e[k] * u + f[k] * v) * half);
      return to.vertex(at, out.map((q, k) => q + (at[k] - c[k]) * 0.4), [u * half + n * 3.1, v * half, lerp(0.35, 1, t) * lerp(0.7, 1, y), w]);
    });
    for (let k = 1; k < 7; k++) to.face(seven[0], seven[k], seven[k % 6 + 1]);
  }
  return to.build();
}
export const growShapes = () => SHAPES.map((shape, n) => (shape.leafy ? aspen : spruce)(shape, makeRng(`tree ${n}`)));
