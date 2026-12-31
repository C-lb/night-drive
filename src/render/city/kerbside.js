// Small things on the pavement for looks that list them in `streets.things`: machines that
// sell drinks, bicycles, cones, plants in pots, crates and trees in rows.

import { KIND } from './content.js';
import { RAISED } from './streets.js';

// Everything here is put down on a frame: s along it, out towards the road, y from the pavement.
const putter = (content, frame, s, out) => (kind, colour, side, reach, y, sx, sy, sz, turn = 0, pitch = 0) => {
  const [x, , z] = frame.at(s + side, out + reach);
  content.box(kind, colour, x, RAISED + y, z, sx, sy, sz, frame.yaw + turn, pitch);
};

export function vending(content, { pick, rng }, frame, s, out, count) {
  for (let n = 0; n < count; n++) {
    const at = s + (n - (count - 1) / 2) * 1.06, put = putter(content, frame, at, out), [x, , z] = frame.at(at, out + 0.95);
    put(KIND.vending, pick([0xe9edf0, 0xe9edf0, 0xb8201c, 0x1f4f9a, 0xe9edf0, 0x1d6b4a]), 0, 0, 0.93, 1, 1.82, 0.72);
    content.lights.push({ x, y: 1.35, z, colour: rng() < 0.75 ? 0xe4f2ff : 0xfff2dc, power: 5, yaw: frame.yaw, wide: true });
  }
}

// A bicycle along +s, or turned. Wheels are rings of short bars.
export function bicycle(content, { pick, rng }, frame, s, out, turn) {
  const [cx, , cz] = frame.at(s, out), yaw = frame.yaw + turn, dx = Math.cos(yaw), dz = -Math.sin(yaw), lean = (rng() - 0.5) * 0.06;
  const at = (a, y) => [cx + dx * a - dz * y * lean, RAISED + y, cz + dz * a + dx * y * lean], colour = pick([0xb9bec2, 0x7a2320, 0x23456e, 0x2c5a48, 0x35383c, 0xc9b98a]);
  content.posts.push({ x: cx, z: cz, yaw, w: 1.6, l: 0.05 });
  for (const hub of [-0.53, 0.53]) for (let k = 0; k < 16; k++) { const [a, b] = [k, k + 1].map(v => v * Math.PI / 8); content.bar(KIND.dark, 0x24262a, at(hub + Math.cos(a) * 0.31, 0.33 + Math.sin(a) * 0.31), at(hub + Math.cos(b) * 0.31, 0.33 + Math.sin(b) * 0.31), 0.03); }
  for (const [a, b] of [[[-0.53, 0.33], [-0.05, 0.3]], [[-0.05, 0.3], [0.42, 0.72]], [[-0.18, 0.82], [-0.05, 0.3]], [[-0.53, 0.33], [-0.16, 0.7]], [[0.53, 0.33], [0.4, 0.98]]]) content.bar(KIND.metal, colour, at(...a), at(...b), 0.035);
  content.box(KIND.dark, 0x1a1512, ...at(-0.2, 0.86), 0.24, 0.06, 0.13, yaw);
  content.box(KIND.metal, 0x8b9092, ...at(0.38, 1), 0.05, 0.03, 0.5, yaw);
  if (rng() < 0.6) content.box(KIND.cage, 0x9a9d9c, ...at(0.6, 0.82), 0.28, 0.24, 0.34, yaw);
}

export function cone(content, frame, s, out) {
  const put = putter(content, frame, s, out);
  put(KIND.plain, 0xc8401c, 0, 0, 0.02, 0.36, 0.04, 0.36);
  for (const [n, colour] of [0xd8461e, 0xe8e8e4, 0xd8461e, 0xe8e8e4, 0xd8461e].entries()) { const w = 0.25 - n * 0.042; put(KIND.round, colour, 0, 0, 0.1 + n * 0.125, w, 0.13, w); }
}

export function pots(content, { rng, pick }, frame, s, out, count) {
  for (let n = 0; n < count; n++) {
    const put = putter(content, frame, s + (n - (count - 1) / 2) * 0.42, out + rng() * 0.1), size = 0.7 + rng() * 0.6;
    put(KIND.round, pick([0x8a5a42, 0xa8a49a, 0x5a6a78, 0x7a4a34]), 0, 0, 0.14, 0.3, 0.28, 0.3);
    // Several tufts that lean different ways
    const green = pick([0x3d5a34, 0x4d6b3a, 0x2f4a34, 0x5a6b34]), slim = rng() < 0.4;
    for (let k = 0; k < (slim ? 4 : 3); k++) put(KIND.bush, green, (rng() - 0.5) * 0.1, (rng() - 0.5) * 0.1, 0.27 + (slim ? 0.32 : 0.2) * size, (slim ? 0.07 : 0.27) * size, (slim ? 0.7 : 0.42) * size, (slim ? 0.07 : 0.27) * size, rng() * 3, (rng() - 0.5) * (slim ? 0.7 : 0.9));
  }
}

const THINGS = {
  bicycles(content, d, frame, s) { const n = d.whole([3, 6]); for (let k = 0; k < n; k++) bicycle(content, d, frame, s + (k - n / 2) * 0.48, -1.05, Math.PI / 2 - 0.35); },
  cones(content, d, frame, s) { for (const a of [-0.7, 0, 0.7].slice(0, d.whole([1, 3]))) cone(content, frame, s + a, -0.6); },
  cabinet(content, d, frame, s) { putter(content, frame, s, -0.75)(KIND.enamel, 0x8f9c94, 0, 0, 0.62, 1.05, 1.24, 0.42); foot(content, frame, s, -0.75, 1.05, 0.42); },
  post(content, d, frame, s) { // for letters
    const put = putter(content, frame, s, -0.75);
    put(KIND.enamel, 0xb8201a, 0, 0, 0.85, 0.5, 0.95, 0.42);
    put(KIND.metal, 0x55585a, 0, 0, 0.2, 0.2, 0.4, 0.2);
    put(KIND.dark, 0x1a0a08, 0, 0.215, 1.12, 0.36, 0.05, 0.02);
    foot(content, frame, s, -0.75, 0.5, 0.42);
  },
  bollards(content, d, frame, s) { for (const a of [-0.9, 0, 0.9]) { putter(content, frame, s + a, -0.45)(KIND.round, 0xb9bdba, 0, 0, 0.42, 0.11, 0.84, 0.11); foot(content, frame, s + a, -0.45, 0.13, 0.13); } },
  hedge(content, d, frame, s) { const put = putter(content, frame, s, -0.8); put(KIND.concrete, 0x9a9d9a, 0, 0, 0.12, 2.6, 0.24, 0.75); put(KIND.bush, d.pick([0x3d5a34, 0x33502c]), 0, 0, 0.5, 2.5, 0.6, 0.62); },
};
// Half of what each takes along the kerb, in metres
const HALF = { bicycles: 2, cones: 0.9, cabinet: 0.55, post: 0.3, bollards: 1, hedge: 1.35, tree: 0.55 };
function foot(content, frame, s, out, w, l) { const [x, , z] = frame.at(s, out); content.posts.push({ x, z, yaw: frame.yaw, w, l }); }

// Along the kerb. mood.things: {name: weight}; mood.row is the distance between the trees
// of a row, by avenues only. `inTheWay` are the stretches [{s, half}] that all of it keeps out of.
export function kerbThings(d, content, frame, look, mood, radius, avenue, inTheWay) {
  const { rng, chance, weigh } = d, from = radius + 6, to = frame.length - radius - 6, { every } = look.streets.things;
  const wide = avenue && mood.row, blocked = (s, what) => inTheWay.some(o => Math.abs(o.s - s) < o.half + HALF[what] + 0.1);
  if (wide) for (let s = from + 3; s < to; s += wide) {
    if (blocked(s, 'tree')) continue;
    const [x, , z] = frame.at(s, -0.85);
    content.on(x, z, () => {
      content.trees.push({ x, z, yaw: rng() * 6.283, size: 0.95 + rng() * 0.35 });
      content.box(KIND.metal, 0x3a3d3c, x, RAISED + 0.02, z, 1.1, 0.04, 1.1, frame.yaw);
    });
  }
  for (let s = from + rng() * every; s < to; s += every * (0.5 + rng())) {
    if (wide && Math.abs((s - from - 3) - Math.round((s - from - 3) / wide) * wide) < 2.2) continue;
    if (!wide && chance(mood.trees)) { if (blocked(s, 'tree')) continue; const [x, , z] = frame.at(s, -0.85); content.on(x, z, () => { content.trees.push({ x, z, yaw: rng() * 6.283, size: 0.6 + rng() * 0.4 }); content.box(KIND.dark, 0x2a2018, x, RAISED + 0.02, z, 1, 0.05, 1, frame.yaw); }); continue; }
    const [x, , z] = frame.at(s, -0.85), what = weigh(mood.things);
    if (!THINGS[what] || blocked(s, what)) continue;
    content.on(x, z, () => THINGS[what](content, d, frame, s));
  }
}

// Against the walls. mood.clutter: {name: how many for each front}
export function clutter(d, content, sites, look, mood) {
  const { rng, chance, pick, whole } = d;
  for (const { frame, from, to, lobby, hidden, cut, arch, layout } of sites) {
    if (lobby || hidden || to - from < 2.5) continue;
    const { machines, door, stairs } = layout ?? {}, taken = [machines, door, stairs].filter(Boolean), { pots: green = 0, crates = 0, bikes = 0, cones = 0 } = mood.clutter;
    const spot = (wide, build) => {
      for (let n = 0; n < 3; n++) {
        const s = from + wide / 2 + 0.2 + rng() * Math.max(0, to - from - wide - 0.4);
        if (taken.some(t => Math.abs(t.s - s) < (t.wide + wide) / 2 + 0.2)) continue;
        taken.push({ s, wide });
        const [x, , z] = frame.at(s, 0.5);
        content.on(x, z, () => build(s));
        return;
      }
    };
    if (machines) { const [x, , z] = frame.at(machines.s, 0.5); content.on(x, z, () => vending(content, d, frame, machines.s, 0.46, machines.count)); }
    if (chance(green)) { const count = whole([2, 6]); spot(count * 0.42, s => pots(content, d, frame, s, 0.24, count)); }
    if (chance(crates)) spot(0.9, s => { // for bottles
      const colour = pick([0xc8a01c, 0xb8281c, 0x2a5a9a, 0x3a7a4a]), high = whole([2, 5]);
      for (let n = 0; n < high; n++) putter(content, frame, s, 0.35)(KIND.crate, colour, (rng() - 0.5) * 0.05, 0, 0.16 + n * 0.32, 0.44, 0.31, 0.36, (rng() - 0.5) * 0.1);
    });
    if (chance(bikes) && !arch) { const count = whole([1, 3]); spot(1.9, s => { for (let n = 0; n < count; n++) bicycle(content, d, frame, s, 0.35 + n * 0.3, rng() * 0.1); }); }
    if (chance(cones)) spot(0.5, s => cone(content, frame, s, 0.5));
  }
}
