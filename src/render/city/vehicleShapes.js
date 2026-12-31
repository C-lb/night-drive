// The shapes of the other cars: parked, and driving. Numbers only, +Z ahead and +X to the
// car's left, on the ground.
//
// Each is the same few formulas (carSkin.js) with other measurements: a lower body, what
// carries the windows, and for some a box or a bed behind. No kind is any maker's model.

import { box, grid, mirrored, numbersOf, plane, rectangle, rounded, sheet, slab, turned } from '../carShapes.js';
import { curve, flankOf, noseOf, round, skin, tailOf, wrap } from '../carSkin.js';
import { CARS } from './furniture.js';

export const PART = { paint: 0, glass: 1, dark: 2, front: 3, back: 4, tyre: 5, sign: 6, rim: 7, plate: 8, roof: 9, art: 10, boxArt: 11 };

// In metres. Heights: belt under the windows, bonnet at the nose, boot behind the cabin, and
// roof. cabin: its back at the belt and at the roof, then its front at the roof and at the
// belt. windows and doors run along the side; lamps are [width, height, middle]. corner is
// how round it is seen from above, and lean how much narrower the roof is than the belt.
const SHAPES = {
  saloon: { belt: 0.9, bonnet: 0.7, boot: 0.96, roof: 1.42, cabin: [-1.72, -1.02, 0.24, 1.08], corner: 0.17, lean: 0.13, wheel: 0.31, axles: [-1.34, 1.36], windows: [[-1.36, -0.36], [-0.28, 1]], doors: [-1.02, -0.32, 0.82], head: [0.36, 0.13, 0.62], tail: [0.4, 0.14, 0.76] },
  taxi: { belt: 0.92, bonnet: 0.78, boot: 0.96, roof: 1.5, cabin: [-1.56, -1.16, 0.34, 0.98], corner: 0.1, lean: 0.1, wheel: 0.31, axles: [-1.36, 1.4], windows: [[-1.32, -0.4], [-0.32, 0.95]], doors: [-1.06, -0.36, 0.78], head: [0.3, 0.14, 0.66], tail: [0.34, 0.17, 0.75], strip: true, sign: true, art: { at: [0.26, 0.76], size: [0.64, 0.2] } },
  hatch: { belt: 0.93, bonnet: 0.76, boot: 0.95, roof: 1.47, cabin: [-1.86, -1.45, 0.24, 1.14], corner: 0.16, lean: 0.12, wheel: 0.3, axles: [-1.2, 1.22], windows: [[-1.42, -0.4], [-0.32, 1]], doors: [-1.0, -0.36, 0.84], head: [0.34, 0.15, 0.63], tail: [0.18, 0.3, 0.82] },
  estate: { belt: 0.93, bonnet: 0.75, boot: 0.94, roof: 1.49, cabin: [-2.12, -1.9, 0.3, 1.06], corner: 0.1, lean: 0.1, wheel: 0.3, axles: [-1.28, 1.3], windows: [[-1.86, -1.24], [-1.16, -0.34], [-0.26, 0.98]], doors: [-1.0, -0.3, 0.82], head: [0.3, 0.14, 0.64], tail: [0.12, 0.3, 0.76], strip: true, art: { at: [-0.62, 0.71], size: [0.77, 0.24] } },
  van: { belt: 1.12, bonnet: 0.98, boot: 1.12, roof: 1.96, cabin: [-2.36, -2.27, 1.36, 2.06], corner: 0.1, lean: 0.07, wheel: 0.33, axles: [-1.3, 1.58], windows: [[0.98, 2]], doors: [-0.42, 0.92, 1.96], head: [0.3, 0.2, 0.76], tail: [0.12, 0.42, 0.9], strip: true, tall: true, art: { at: [-0.72, 1.28], size: [2.4, 0.75] } },
  minibus: { belt: 1.24, bonnet: 1.08, boot: 1.24, roof: 2.5, cabin: [-3.16, -3.08, 2.6, 3.0], corner: 0.12, lean: 0.07, wheel: 0.38, axles: [-1.75, 2.12], windows: [[-3, -1.92], [-1.84, -0.76], [-0.68, 0.4], [0.48, 1.52], [1.72, 3]], doors: [0.44, 1.56], head: [0.26, 0.2, 0.78], tail: [0.14, 0.44, 0.98], strip: true, blind: true, tall: true },
  // Used only where a look says so: a taxi with a high roof, small cars, vans and trucks, and
  // a lorry with a box on its back
  tallTaxi: { belt: 1.0, bonnet: 0.92, boot: 1.0, roof: 1.74, cabin: [-2.2, -2.0, 0.42, 1.2], corner: 0.13, lean: 0.1, wheel: 0.32, axles: [-1.36, 1.4], windows: [[-1.98, -1.36], [-1.28, -0.24], [-0.16, 1.0]], doors: [-1.32, -0.2, 0.86], head: [0.26, 0.22, 0.75], tail: [0.15, 0.4, 0.88], strip: true, sign: true, art: { at: [0.26, 0.76], size: [0.64, 0.2] } },
  kei: { belt: 0.96, bonnet: 0.86, boot: 0.97, roof: 1.64, cabin: [-1.62, -1.44, 0.46, 1.16], corner: 0.14, lean: 0.1, wheel: 0.28, axles: [-1.12, 1.14], windows: [[-1.42, -0.32], [-0.24, 1.02]], doors: [-1.0, -0.28, 0.84], head: [0.25, 0.2, 0.69], tail: [0.13, 0.32, 0.84] },
  keivan: { belt: 1.06, bonnet: 0.97, boot: 1.06, roof: 1.88, cabin: [-1.65, -1.58, 0.94, 1.5], corner: 0.09, lean: 0.06, wheel: 0.27, axles: [-1.06, 1.16], windows: [[-1.5, -0.62], [-0.54, 0.4], [0.48, 1.4]], doors: [-0.58, 0.44, 1.34], head: [0.24, 0.19, 0.72], tail: [0.1, 0.34, 0.84], tall: true, art: { at: [-0.55, 0.8], size: [0.8, 0.25] } },
  keitruck: { belt: 1.02, bonnet: 0.95, boot: 1.02, roof: 1.76, cabin: [0.24, 0.3, 0.98, 1.52], corner: 0.09, lean: 0.06, wheel: 0.27, axles: [-1.02, 1.14], windows: [[0.36, 1.42]], doors: [0.44, 1.34], head: [0.24, 0.17, 0.7], tail: [0.2, 0.1, 0.52], tall: true, from: 0.18, bed: 0.6 },
  lorry: { belt: 1.16, bonnet: 1.08, boot: 1.16, roof: 2.0, cabin: [0.98, 1.04, 1.86, 2.2], corner: 0.12, lean: 0.08, wheel: 0.35, axles: [-1.12, 1.62], windows: [[1.12, 2.1]], doors: [1.14, 2.06], head: [0.28, 0.17, 0.72], tail: [0.24, 0.1, 0.55], tall: true, from: 0.92, crate: [0.86, 2.62], art: { at: [-0.72, 1.74], size: [2.7, 0.84] } },
};
const steps = (n, make) => Array.from({ length: n + 1 }, (_, k) => make(k / n));
const lerp = (a, b, t) => a + (b - a) * t, clamp01 = v => Math.max(0, Math.min(1, v)), ease = v => { const t = clamp01(v); return t * t * (3 - 2 * t); };
const LIP = 0.54; // the top of the bumpers

// The look may give a kind another shape of the same size. `far` is for a car some way off:
// the same formulas with about a fifth of the corners.
export function shapeOf(kind, shape = kind, far = false, plate = [0.33, 0.165]) {
  const { length, width } = CARS[kind], s = SHAPES[shape], W = width / 2 - 0.025, L = length / 2 - 0.035, [b0, r0, r1, b1] = s.cabin, back = s.from ?? -L, list = [];
  const pick = (near, less) => (far ? less : near);
  const add = (part, ...shapes) => list.push({ part, shapes });
  const pair = (part, ...shapes) => add(part, ...shapes, ...shapes.map(mirrored));

  // The lower body
  const R = s.wheel, arch = R + 0.05, sill = s.from === undefined ? 0.24 : 0.36, offWheels = (y, z) => Math.min(...s.axles.map(at => Math.hypot(y - R - 0.01, z - at))) - arch;
  const waist = curve([0.2, W - 0.05], [0.45, W - 0.006], [0.62, W], [s.belt - 0.12, W - 0.016], [s.belt, W - 0.045]);
  const half = (y, z) => waist(y) - 0.02 * (z / L) ** 2 + 0.014 * ease(1 - offWheels(y, z) / 0.09) - 0.006 * ease((y - s.belt + 0.2) / 0.03);
  const deck = z => (z > b1 ? lerp(s.belt, s.bonnet, clamp01((z - b1) / (L - b1)) ** 1.6) : lerp(s.boot, s.belt, ease((z - b0) / Math.min(1, b1 - b0))) - 0.02 * clamp01((b0 - z) / (b0 + L + 0.1)) ** 2);
  const bumper = y => 0.035 * ease((LIP - y) / 0.03 + 0.5) - 0.05 * ease((0.36 - y) / 0.2);
  const ends = (x, y, z) => { const bow = 0.055 * (x / W) ** 2 - bumper(y), rake = Math.max(0, y - 0.6) * (s.tall ? 0.07 : 0.14); return z > (L + back) / 2 ? z - L + 0.035 + bow + rake : back + (s.from === undefined ? 0.035 + bow + rake * 0.7 : 0) - z; };
  const hull = (x, y, z) => round(round(Math.abs(x) - half(y, z), ends(x, y, z), s.corner), y - deck(z) + 0.035 * (x / W) ** 2, 0.06);
  const axis = [back + Math.min(0.35, W * 0.4), L - 0.35], between = (from, to) => { const mid = s.axles.flatMap(z => steps(pick(8, 4), t => z - Math.cos(t * Math.PI) * (arch + 0.001))); return [from, ...mid, ...pick([-0.1, 0.1].flatMap(d => s.axles.map(z => z + Math.sign(d) * (arch + 0.07))), []), (from + to) / 2, to].filter(z => z >= from && z <= to).sort((p, q) => p - q); };
  const fan = n => steps(n, t => t), hullRays = wrap(hull, {
    axis, stations: between(...axis), fan: { back: fan(pick(6, 3)), front: fan(pick(6, 3)) }, over: pick([0.97, 0.9, 0.7, 0.4, 0], [0.95, 0.6, 0]),
    heights: z => { const top = Math.min(deck(z), deck(z > axis[1] - 0.01 ? L : z), deck(z < axis[0] + 0.01 ? -L : z)) - 0.05; return pick([sill, 0.36, 0.5, 0.532, 0.55, 0.62, lerp(0.62, top, 0.35), lerp(0.62, top, 0.7), lerp(0.62, top, 0.9), top], [sill, 0.4, LIP - 0.01, LIP + 0.01, lerp(0.6, top, 0.6), top]); },
  });
  const isBumper = (y, z) => Math.min(LIP - y, Math.abs(z) - (z > 0 ? s.axles[1] : -s.axles[0]) - arch + 0.02);
  pair(PART.paint, skin(hull, hullRays, { keep: ([, y, z]) => Math.min(offWheels(y, z), s.strip || s.tall ? -isBumper(y, z) : 1) }));
  if (s.strip || s.tall) pair(PART.dark, skin(hull, hullRays, { keep: ([, y, z]) => Math.min(offWheels(y, z), isBumper(y, z)) }));

  // What carries the windows
  const beltW = W - 0.062, roofW = beltW - s.lean, foot = s.belt - 0.04, rise = s.roof - foot;
  const wide = curve([foot, beltW], [foot + rise * 0.5, lerp(beltW, roofW, 0.4)], [s.roof, roofW]), slant = (from, to, bulge) => curve([foot, from], [foot + rise * 0.5, (from + to) / 2 + bulge], [s.roof, to]);
  const ahead = slant(b1, r1, 0.03), behind = slant(b0, r0, -0.02);
  const house = (x, y, z) => round(
    round(Math.abs(x) - wide(y) + 0.02 * (z / L) ** 2, z > (b0 + b1) / 2 ? z - ahead(y) + 0.06 * (x / W) ** 2 : behind(y) + 0.035 * (x / W) ** 2 - z, s.corner * 0.7), y - s.roof + 0.03 * (x / roofW) ** 2 + 0.02 * ((z - (r0 + r1) / 2) / (r1 - r0)) ** 2, s.tall ? 0.07 : 0.09);
  const sideTop = s.roof - (s.tall ? 0.15 : 0.125), low = s.belt + 0.035;
  const pane = ([z0, z1]) => (y, z) => round(round(z - Math.min(z1, ahead(y) - 0.21), Math.max(z0, behind(y) + (s.tall ? 0.12 : 0.2)) - z, 0.03), round(y - sideTop, low - y, 0.02), 0.035);
  const panes = s.windows.map(pane), across = (x, y) => Math.abs(x) - wide(y) + 0.085;
  const screen = (x, y) => round(across(x, y), round(y - s.roof + 0.075, low - 0.01 - y, 0.02), 0.05), hatch = (x, y) => round(across(x, y) + 0.02, round(y - s.roof + (s.blind ? 0.5 : 0.1), low + 0.02 - y, 0.02), 0.05);
  const inEnd = 0.24, open = ([x, y, z]) => { // each only where its own side of the cabin is
    const side = wide(y) - 0.045 - Math.abs(x);
    return Math.min(...panes.map(f => Math.max(f(y, z), side)), Math.max(screen(x, y), ahead(y) - inEnd - z), Math.max(hatch(x, y), z - behind(y) - inEnd));
  };
  const houseAxis = [Math.max(b0, r0) + 0.22, Math.min(b1, r1) - 0.18], houseRays = wrap(house, {
    axis: houseAxis, stations: steps(pick(9, 7), t => lerp(...houseAxis, t)), fan: { back: fan(pick(9, 7)), front: fan(pick(10, 7)) }, over: pick([0.97, 0.9, 0.75, 0.4, 0], [0.92, 0.5, 0]),
    heights: () => pick([0, 0.1, 0.25, 0.5, 0.7, 0.8, 0.86], [0, 0.1, 0.25, 0.7, 0.86]).map(t => foot + rise * t),
  }), gutter = s.roof - (s.tall ? 0.12 : 0.09), rim = pick(0.016, 0);
  pair(PART.paint, skin(house, houseRays, { keep: p => Math.min(open(p), gutter - p[1]) }));
  pair(PART.roof, skin(house, houseRays, { keep: p => Math.min(open(p), p[1] - gutter) }));
  pair(PART.glass, skin(house, houseRays, { h: -0.004, keep: p => 0.002 - open(p) }));
  if (!far) pair(PART.dark, skin(house, houseRays, { h: 0.002, keep: [p => rim * 0.4 - open(p), p => rim + open(p)] }));

  // Wheels in their arches, and the dark behind them and underneath
  for (const z of s.axles) {
    const face = plane([W - 0.085, R, z], [0, 1, 0], [0, 0, 1]), n = pick(20, 12), spin = (count, make) => steps(count - 1, t => { const a = t * (count - 1) / count * 2 * Math.PI, c = Math.cos(a), i = Math.sin(a); return make((p, q, h) => face(p * c - q * i, p * i + q * c, h)); });
    pair(PART.tyre, turned(face, pick([[R * 0.66, -0.12], [R - 0.012, -0.115], [R, -0.1], [R, 0.045], [R - 0.012, 0.062], [R * 0.86, 0.075], [R * 0.68, 0.066]], [[R * 0.66, -0.12], [R, -0.1], [R, 0.05], [R * 0.68, 0.068]]), n));
    pair(PART.rim, turned(face, pick([[R * 0.69, 0.064], [R * 0.665, 0.074], [R * 0.6, 0.044], [R * 0.28, 0.05], [R * 0.22, 0.074], [0, 0.078]], [[R * 0.69, 0.066], [R * 0.56, 0.044], [0, 0.066]]), n));
    if (!far) pair(PART.dark, ...spin(8, at => { // marked, for they blur as the wheel turns
      const slot = sheet(at, rounded([[R * 0.34, -0.02], [R * 0.53, -0.034], [R * 0.53, 0.034], [R * 0.34, 0.02]], 0.014, 1), 0.052);
      return Object.assign(slot, { marks: Array.from({ length: slot.length / 3 * 2 }, () => 1) });
    }));
    pair(PART.dark, grid(steps(pick(10, 5), t => { const a = Math.PI * (1.12 - 1.24 * t), y = R + 0.01 + (arch + 0.002) * Math.sin(a), q = z + (arch + 0.002) * Math.cos(a); return [[0.3, y, q], [Math.max(0.4, half(Math.max(y, 0.24), z) - 0.004), y, q]]; })));
  }
  const [rear, front] = s.axles, floorTo = back + 0.12;
  add(PART.dark, box(W * 1.3, 0.42, L - 0.1 - floorTo, 0, 0.5, (L - 0.1 + floorTo) / 2), box(W * 1.84, 0.05, front - rear - arch * 2 - 0.02, 0, sill + 0.03, (front + rear) / 2));

  // Lamps lie on the body and follow it round
  const nose = noseOf(hull, L - 0.4), stern = tailOf(hull, back + 0.35), flank = flankOf(hull), edge = z => half(0.7, z) - Math.max(0.055, s.corner * 0.62);
  const patch = (surface, x0, x1, y0, y1, h, n = pick(5, 2), m = pick(2, 1)) => { const at = (a, b) => surface(lerp(x0, x1, a), lerp(y0, y1, b), h), rows = steps(m, b => steps(n, a => at(a, b))), marks = steps(m, b => steps(n, a => [a, b])); return Object.assign(grid(rows), { marks: grid(marks.map(row => row.map(([a, b]) => [a, b, 0]))).filter((_, k) => k % 3 < 2) }); };
  const [hw, hh, headY] = s.head, [tw, th] = s.tail, tailY = Math.min(s.tail[2], s.boot - 0.075 - th / 2), he = edge(L), te = s.from === undefined ? edge(-L) : W - 0.06;
  const lamp = (part, surface, outer, w, h, y) => { // marks run from the outer edge inwards
    const right = patch(surface, outer, outer - w, y - h / 2, y + h / 2, 0.012), left = patch(surface, -outer, w - outer, y - h / 2, y + h / 2, 0.012), turnedRound = list => { const out = []; for (let i = 0; i < list.length; i += 9) out.push(...list.slice(i, i + 3), ...list.slice(i + 6, i + 9), ...list.slice(i + 3, i + 6)); return out; };
    const flip = shape => Object.assign(turnedRound(shape), { marks: shape.marks.flatMap((_, k, all) => (k % 6 ? [] : [all[k], all[k + 1], all[k + 4], all[k + 5], all[k + 2], all[k + 3]])) });
    add(part, flip(right), left);
    if (!far) add(PART.dark, ...[1, -1].map(way => slab(surface, rounded(rectangle(w + 0.03, h + 0.03, way * (outer - w / 2), y), 0.02, 1), -0.02, 0.004, 0.002)));
  };
  lamp(PART.front, nose, he, hw, hh, headY);
  const deckEnd = plane([0, 0, -L + 0.06], [-1, 0, 0], [0, 1, 0]), rearFace = s.from === undefined ? stern : deckEnd;
  lamp(PART.back, rearFace, te, tw, th, tailY);

  // Plates and grille. marks across 0 to 1, with 2 more for the one in front.
  const plateAt = (surface, w, h, y, more) => { const p = surface(0, y, 0.006), way = more ? 1 : -1, at = plane(p, [way, 0, 0], [0, 1, 0]), shape = slab(at, rectangle(w, h), 0, 0.01, 0.002); shape.marks = shape.flatMap((v, k) => (k % 3 ? [] : [more + clamp01(way * v / w + 0.5), clamp01((shape[k + 1] - p[1]) / h + 0.5)])); add(PART.plate, shape); };
  const plateY = s.bed ? s.bed - 0.12 : s.from !== undefined ? 0.56 : s.tall ? 0.68 : tailY;
  plateAt(rearFace, ...plate, plateY, 0);
  plateAt(nose, ...plate, 0.44, 2);
  const inner = he - hw - 0.03, bars = pick(3, 0);
  add(PART.dark, patch(nose, -inner, inner, headY - hh * 0.36, headY + hh * 0.36, 0.006, pick(6, 2)), ...steps(Math.max(1, bars), t => patch(nose, -inner, inner, headY + (t - 0.5) * hh * 0.62 - 0.005, headY + (t - 0.5) * hh * 0.62 + 0.005, 0.014, pick(6, 2), 1)).slice(0, bars + (bars ? 1 : 0)));

  // Doors, handles, mirrors and wipers
  if (!far) {
    const line = (at, from, to) => { const rows = steps(6, t => { const y = lerp(from, to, t); return [flank(y, at + 0.003, 0.0015), flank(y, at - 0.003, 0.0015)]; }); return grid(rows); };
    const lowest = z => { const d = Math.min(...s.axles.map(q => Math.abs(z - q))); return d < arch + 0.03 ? Math.max(0.34, R + 0.02 + Math.sqrt(Math.max(0, (arch + 0.035) ** 2 - d * d))) : 0.34; };
    pair(PART.dark, ...s.doors.map(z => line(z, lowest(z), s.belt - 0.055)));
    if (s.tall && !s.crate && !s.bed) add(PART.dark, patch(stern, -0.002, 0.002, LIP + 0.03, s.belt - 0.06, 0.002, 1, 6));
    if (s.from === undefined) add(PART.dark, patch(stern, -te + 0.02, te - 0.02, LIP + 0.03, LIP + 0.036, 0.002, 8, 1));
    pair(s.tall ? PART.dark : PART.paint, ...s.doors.slice(0, -1).map(z => slab(flank, rounded(rectangle(0.028, 0.15, s.belt - 0.13, z + 0.14), 0.01, 1), 0.002, 0.022, 0.006)));
    add(PART.dark, ...[-0.25, 0.3].map(x => slab(noseOf(house, houseAxis[1] - 0.1), rectangle(0.46, 0.012, x, low + 0.02), 0.004, 0.014, 0.002)));
  }
  if (s.strip) pair(PART.dark, grid([0.59, 0.6, 0.64, 0.65].map((y, n) => steps(pick(8, 2), t => flank(y, lerp(front - arch - 0.03, rear + arch + 0.03, t), n % 3 ? 0.012 : 0.001)))));
  const [mx, my, mz] = s.tall ? [W + 0.075, s.belt + 0.2, Math.min(b1, L) - 0.16] : [beltW + 0.12, s.belt + 0.055, b1 - 0.36], mirror = s.tall ? [0.065, 0.13, 0.045] : [0.085, 0.055, 0.045];
  const housing = (x, y, z) => round(round(Math.abs(x - mx) - mirror[0], Math.abs(y - my) - mirror[1], 0.03), Math.abs(z - mz) - mirror[2], 0.03), across8 = pick(10, 6);
  pair(s.tall ? PART.dark : PART.paint, skin(housing, steps(pick(5, 3), t => { const p = (t - 0.5) * Math.PI; return steps(across8, u => { const a = u * 2 * Math.PI, d = [Math.sin(p) * mirror[0], Math.sin(a) * Math.cos(p) * mirror[1], Math.cos(a) * Math.cos(p) * mirror[2]], size = Math.hypot(...d); return { from: [mx, my, mz], dir: d.map(v => v / size) }; }); })));
  pair(PART.dark, box(0.1, 0.03, 0.03, mx - 0.09, my - mirror[1] * 0.5, mz));

  // Behind the cab: a bed with low boards, or a box
  if (s.bed) {
    const long = back + L - 0.08, mid = back - 0.04 - long / 2, y = s.bed;
    add(PART.dark, box(W * 1.86, 0.06, long, 0, y, mid), box(W * 1.1, 0.12, long - 0.08, 0, y - 0.09, mid + 0.04));
    add(PART.paint, ...[-1, 1].map(way => box(0.035, 0.3, long, way * (W - 0.02), y + 0.12, mid)), box(W * 2 - 0.04, 0.3, 0.035, 0, y + 0.12, -L + 0.06), box(W * 1.8, 0.5, 0.04, 0, y + 0.24, back - 0.04));
    if (!far) add(PART.dark, ...[0.55, 0.15, -0.25, -0.65].flatMap(t => [-1, 1].map(way => box(0.012, 0.3, 0.02, way * (W + 0.001), y + 0.12, mid + t * long / 2))));
  }
  if (s.crate) {
    const [y0, y1] = s.crate, z1 = back - 0.06, z0 = -L + 0.03, mid = (z0 + z1) / 2, long = z1 - z0, crate = (x, y, z) => round(round(Math.abs(x) - W, Math.abs(z - mid) - long / 2, 0.03), Math.abs(y - (y0 + y1) / 2) - (y1 - y0) / 2, 0.03);
    const inset = 0.05, rays = wrap(crate, { axis: [z0 + 0.4, z1 - 0.4], stations: steps(pick(3, 1), t => lerp(z0 + 0.4, z1 - 0.4, t)), fan: { back: pick([0, 0.3, 0.62, 0.68, 0.74, 0.82, 1], [0, 0.62, 0.68, 0.74, 1]), front: pick([0, 0.18, 0.26, 0.32, 0.38, 0.7, 1], [0, 0.26, 0.32, 0.38, 1]) }, heights: () => [y0 + 0.004, y0 + inset, y1 - inset, y1 - 0.02], over: [0.97, 0.6, 0] });
    pair(PART.roof, skin(crate, rays));
    add(PART.dark, box(W * 1.9, 0.02, long - 0.04, 0, y0 + 0.012, mid), box(W * 0.9, 0.2, long, 0, y0 - 0.14, mid), box(W * 1.8, 0.1, 0.06, 0, 0.5, z0 + 0.06));
    if (!far) add(PART.dark, box(0.012, y1 - y0 - 0.12, 0.012, 0, (y0 + y1) / 2, z0 - 0.001), ...[-0.28, 0.28].map(x => box(0.013, y1 - y0 - 0.1, 0.026, x, (y0 + y1) / 2, z0 - 0.012)));
    pair(PART.dark, box(0.04, 0.22, long * 0.42, W - 0.08, 0.56, 0.0));
  }

  // The name of whoever owns it, on both sides
  if (s.art) {
    const { at: [z, y], size: [w, h] } = s.art, body = s.crate ? plane([W + 0.0015, 0, 0], [0, 1, 0], [0, 0, 1]) : y > s.belt ? null : flank, n = pick(8, 3);
    const top = flankOf(house), wall = (b, a, o) => (body ? body(b, a, o) : b < s.belt - 0.02 ? flank(b, a, o) : top(b, a, o));
    const rows = steps(pick(6, 3), v => steps(n, u => wall(y + (v - 0.5) * h, z + (0.5 - u) * w, s.crate ? 0.001 : 0.004))), marks = steps(pick(6, 3), v => steps(n, u => [u, v, 0])), left = grid(rows);
    left.marks = grid(marks).filter((_, k) => k % 3 < 2);
    const right = mirrored(left);
    right.marks = right.marks.map((v, k) => (k % 2 ? v : 1 - v));
    add(s.crate ? PART.boxArt : PART.art, left, right);
  }
  const lit = (w, h, d, y, z) => { // marks across and up the front and back, 2 more on a bus
    const shape = slab(plane([0, y, z], [0, 0, 1], [1, 0, 0]), rounded(rectangle(d, w), 0.03, pick(2, 1)), -h / 2, h / 2, 0.012);
    shape.marks = shape.flatMap((v, k) => { if (k % 3) return []; const [px, py, pz] = shape.slice(k, k + 3); return [(s.blind ? 2 : 0) + clamp01(0.5 + (pz > z ? 1 : -1) * px / w), clamp01((py - y) / h + 0.5)]; });
    add(PART.sign, shape);
  };
  if (s.blind) lit(1.1, 0.26, 0.1, s.roof - 0.17, ahead(s.roof - 0.17) - 0.02);
  if (s.sign) { lit(0.4, 0.14, 0.15, s.roof + 0.085, (r0 + r1) / 2 + 0.1); add(PART.dark, box(0.3, 0.03, 0.12, 0, s.roof + 0.008, (r0 + r1) / 2 + 0.1)); }

  const all = { position: [], normal: [], mark: [], part: [] };
  for (const { part, shapes } of list) {
    const own = numbersOf(shapes);
    for (const key of ['position', 'normal', 'mark']) for (const v of own[key]) all[key].push(v);
    for (let n = 0; n < own.position.length / 3; n++) all.part.push(part);
  }
  return all;
}
