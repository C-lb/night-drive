// What shops have outside their doors, against the wall and never in the way: umbrellas in a
// stand, a board with the menu, bins, boxes that came today, a bucket and a stool, meters
// with their pipes by doors that lead upstairs, and what gathers on closed shutters.

import { KIND, sidesOf } from './content.js';
import { pavements } from './buildings.js';
import { diceFor } from './dice.js';
import { standingBy } from './freeRoom.js';
import { besideDoor } from './frontage.js';
import { bicycle } from './kerbside.js';
import { RAISED } from './streets.js';

const UMBRELLAS = [0xb9c4c8, 0xb9c4c8, 0x15171b, 0x15171b, 0x7a1f22, 0x23406a, 0x2f4a3a];

// Each builds at s along the frame and `out` from the kerb line, which is negative
const THINGS = {
  umbrellas: { wide: 0.5, build(put, { rng, pick, whole }, bar) {
    for (const y of [0.05, 0.5]) for (const [side, reach, w, l] of [[0, 0.13, 0.42, 0.02], [0, -0.13, 0.42, 0.02], [0.21, 0, 0.02, 0.26], [-0.21, 0, 0.02, 0.26]]) put(KIND.metal, 0x8b9092, side, reach, y, w, 0.025, l);
    for (const a of [-0.2, 0.2]) for (const b of [-0.12, 0.12]) put(KIND.metal, 0x8b9092, a, b, 0.25, 0.02, 0.5, 0.02);
    for (let n = whole([2, 5]); n > 0; n--) {
      const a = (rng() - 0.5) * 0.3, b = (rng() - 0.5) * 0.14, lean = (rng() - 0.5) * 0.16, colour = pick(UMBRELLAS);
      bar(KIND.canvas, colour, [a, b, 0.08], [a + lean, b, 0.66], 0.055);
      bar(KIND.dark, 0x1b1a18, [a + lean, b, 0.66], [a + lean * 1.3, b, 0.86], 0.022);
    }
  } },
  menu: { wide: 0.62, build(put, { rng, pick }) { // two boards that lean on each other
    const turn = (rng() - 0.5) * 0.5, wood = pick([0x4a3524, 0x2a2622, 0x6a4a30]);
    for (const way of [1, -1]) { put(KIND.plain, wood, 0, way * 0.13, 0.44, 0.54, 0.88, 0.035, turn, way * -0.16); }
    put(KIND.plain, pick([0x1c211e, 0xcfc8b4]), 0, 0.153, 0.48, 0.45, 0.68, 0.02, turn, -0.16);
    for (let n = 0; n < 4; n++) put(KIND.plain, pick([0xb8b2a0, 0xa8483a, 0xb0903a]), (rng() - 0.5) * 0.08, 0.205 - n * 0.022, 0.24 + n * 0.14, 0.2 + rng() * 0.16, 0.035, 0.012, turn, -0.16);
  } },
  bin: { wide: 0.96, build(put, { pick, chance }) {
    const colour = pick([0x3a4a44, 0x4a5058, 0x26405a, 0x55585a]);
    put(KIND.round, colour, -0.2, 0, 0.36, 0.44, 0.72, 0.44);
    put(KIND.round, 0x2a2d2e, -0.2, 0, 0.75, 0.47, 0.06, 0.47);
    if (chance(0.5)) { put(KIND.canvas, 0x23262a, 0.22, 0.02, 0.17, 0.36, 0.34, 0.34, 0.5); put(KIND.canvas, 0x23262a, 0.22, 0.02, 0.38, 0.12, 0.1, 0.12, 0.2); } // a sack beside it
  } },
  boxes: { wide: 0.92, build(put, { rng, pick, whole }) {
    let y = 0;
    for (let n = whole([2, 4]); n > 0; n--) { const h = 0.2 + rng() * 0.18, w = 0.36 + rng() * 0.24; put(KIND.plain, pick([0x8a6a48, 0x9a7850, 0x7c5e40, 0xc4c6c2]), (rng() - 0.5) * 0.14, 0, y + h / 2, w, h, 0.34, (rng() - 0.5) * 0.3); y += h; }
    put(KIND.plain, 0x8a6a48, 0.42, 0.02, 0.32, 0.05, 0.62, 0.44, 0, 0.1); // folded, against the pile
  } },
  bucket: { wide: 0.7, build(put, { pick, rng }, bar) {
    put(KIND.round, pick([0x2a5f9a, 0xa83428, 0x77797a]), -0.14, 0, 0.14, 0.28, 0.28, 0.28);
    bar(KIND.plain, 0x8a6a48, [0.05, 0.1, 0.02], [0.12 + rng() * 0.1, -0.16, 1.24], 0.026); // a mop
    put(KIND.plain, 0x9a978c, 0.05, 0.1, 0.06, 0.24, 0.1, 0.12);
  } },
  stool: { wide: 0.5, build(put, { pick }) { const c = pick([0xb8302a, 0x2a5fa8, 0x2f8a5a]); put(KIND.enamel, c, 0, 0, 0.43, 0.3, 0.04, 0.3); for (const a of [-0.12, 0.12]) for (const b of [-0.12, 0.12]) put(KIND.enamel, c, a, b, 0.21, 0.035, 0.42, 0.035); } },
};
const WANT = { umbrellas: 5, menu: 3, bin: 2, boxes: 3, bucket: 1.4, stool: 1.4 };

// By doors, and on shutters' edges: hung on the wall, so nobody has to walk round them
function meters(put, { rng, pick }, n) {
  const y = 1.25 + rng() * 0.4;
  for (let k = 0; k < n; k++) { put(KIND.enamel, pick([0x9aa09c, 0x8a8f90, 0xb0aea4]), k * 0.3, 0.07, y, 0.22, 0.32, 0.14); put(KIND.dark, 0x101314, k * 0.3, 0.145, y + 0.06, 0.12, 0.08, 0.01); put(KIND.metal, 0x7a7e7c, k * 0.3, 0.04, y / 2 - 0.08, 0.035, y - 0.16, 0.035); }
  put(KIND.metal, 0x7a7e7c, (n - 1) * 0.15, 0.04, y + 0.62, 0.04, 0.92, 0.04);
}

// Closed shutters and blank walls: bills stuck over each other, a pipe down with a box on it,
// and by some a lamp that somebody has left on
const PAPER = [0xb9b09a, 0xa8a292, 0x9a5a4a, 0x8a95a0, 0xb59a58, 0xc4c0b4];
function shutWall(content, { rng, whole, pick, chance }, { x, z, w, yaw }, corner) {
  const put = (kind, colour, side, reach, y, sx, sy, sz) => content.box(kind, colour, x + Math.cos(yaw) * side + Math.sin(yaw) * reach, RAISED + y, z - Math.sin(yaw) * side + Math.cos(yaw) * reach, sx, sy, sz, yaw);
  const edge = w / 2 - 0.3, end = chance(0.5) ? -1 : 1;
  if (edge < 0.6) return;
  if (chance(corner ? 0.75 : 0.35)) content.on(x, z, () => {
    const from = (rng() - 0.5) * edge, size = 0.3 + rng() * 0.2, one = pick(PAPER);
    for (let n = whole([2, corner ? 7 : 4]); n > 0; n--) { // rows of the same bill, some of them torn off
      const side = from + (n % 4 - 1.5) * (size + 0.03), y = 1.2 + Math.floor(n / 4) * size * 1.45 + rng() * 0.03, high = size * (chance(0.25) ? 0.7 : 1.38);
      if (Math.abs(side) > edge) continue;
      const paper = chance(0.7) ? one : pick(PAPER), reach = 0.03 + n * 0.002;
      put(KIND.plain, paper, side, reach, y, size, high, 0.012);
      put(KIND.plain, pick([0x35302a, 0x6a2a22, 0x25344a]), side, reach + 0.008, y + high * 0.22, size * 0.78, high * 0.24, 0.01);
    }
  });
  if (chance(corner ? 0.6 : 0.3)) {
    const side = end * edge, thick = 0.07 + rng() * 0.05, box = 0.9 + rng() * 0.7;
    content.on(x + Math.cos(yaw) * side, z - Math.sin(yaw) * side, () => { // stands on the ground where it is
      put(KIND.metal, pick([0x6d6a62, 0x7f837f, 0x4e5450]), side, 0.06, 1.75, thick, 3.5, thick);
      put(KIND.enamel, pick([0x8f9c94, 0x9aa0a0, 0x6c7478]), side - end * 0.02, 0.12, box, 0.34, 0.5, 0.2);
    });
  }
  if (chance(corner ? 0.55 : 0.22)) content.on(x, z, () => {
    const side = -end * edge * rng(), warm = pick([0xffd9a0, 0xffe9c8, 0xdfeaff]);
    put(KIND.metal, 0x33373a, side, 0.12, 2.86, 0.12, 0.07, 0.24);
    put(KIND.lamp, warm, side, 0.2, 2.78, 0.15, 0.1, 0.15);
    content.lights.push({ x: x + Math.cos(yaw) * side + Math.sin(yaw) * 0.5, y: 2.6, z: z - Math.sin(yaw) * side + Math.cos(yaw) * 0.5, colour: warm, power: 2.6, yaw, wide: false });
  });
}

export function* buildDoorsteps(plan, i, j, look, content, bounds) {
  const widths = pavements(plan, i, j, look), corner = plan.junction(i, j).cornerRadius + 4, share = look.doorsteps ?? 0.6, shut = diceFor(plan, `shut/${i}/${j}`), ends = [[bounds.x0, bounds.z0], [bounds.x1, bounds.z0], [bounds.x0, bounds.z1], [bounds.x1, bounds.z1]];
  for (const shop of content.shops) if (shop.state === 'shut') shutWall(content, shut, shop, ends.some(([x, z]) => Math.hypot(shop.x - x, shop.z - z) < 22));
  yield;
  for (const [name, frame] of Object.entries(sidesOf(bounds))) {
    const d = diceFor(plan, `doorsteps/${i}/${j}/${name}`), { rng, chance, weigh } = d, width = widths[name], [ox, , oz] = frame.at(0, 0), sin = Math.sin(frame.yaw), cos = Math.cos(frame.yaw);
    const shops = content.shops.filter(q => Math.abs(Math.sin((q.yaw - frame.yaw) / 2)) < 0.01 && q.kind !== 'lobby').map(q => ({ ...q, s: (q.x - ox) * cos - (q.z - oz) * sin, out: (q.x - ox) * sin + (q.z - oz) * cos })).filter(q => q.out < 0 && q.out > -width - 1.2 && q.s > corner && q.s < frame.length - corner);
    if (!shops.length) continue;
    const things = standingBy(content, frame, width + 1);
    for (const shop of shops) {
      const at = (s, out) => ({
        put: (kind, colour, side, reach, y, sx, sy, sz, turn = 0, pitch = 0) => { const [x, , z] = frame.at(s + side, out + reach); content.box(kind, colour, x, RAISED + y, z, sx, sy, sz, frame.yaw + turn, pitch); },
        bar: (kind, colour, a, b, t) => { const end = ([side, reach, y]) => { const [x, , z] = frame.at(s + side, out + reach); return [x, RAISED + y, z]; }; content.bar(kind, colour, end(a), end(b), t); },
      });
      const free = (s, half, back, deep) => !things.some(t => t.s0 < s + half && t.s1 > s - half && t.d0 < back + deep && t.d1 > back - deep);
      const edge = shop.w / 2;
      if (shop.state !== 'open') {
        // Each takes 0.3 m, and those that don't fit beside the door aren't there.
        const n = Math.min(d.whole([1, 3]), Math.floor((besideDoor(shop) - 0.12) / 0.3)), long = n * 0.3 - 0.08, s = shop.s + (chance(0.5) ? -edge + 0.08 : edge - 0.08 - long) + 0.11;
        if (chance(shop.state === 'door' ? 0.55 : 0.28) && n > 0 && free(s + long / 2 - 0.11, long / 2 + 0.02, -shop.out - 0.1, 0.12)) { const { put } = at(s, shop.out), [x, , z] = frame.at(s, shop.out); content.on(x, z, () => meters(put, d, n)); }
        continue;
      }
      for (let n = chance(0.35) ? 2 : 1; n > 0; n--) {
        if (!chance(share)) continue;
        const what = look.bikes && chance(look.bikes) ? 'bicycle' : weigh(WANT), half = what === 'bicycle' ? 0.95 : THINGS[what].wide / 2, side = chance(0.5) ? -1 : 1, s = shop.s + side * Math.max(0, edge - half - 0.1 - rng() * 0.3), out = shop.out + 0.34;
        if (!free(s, half + 0.05, -out, 0.3)) continue;
        const [x, , z] = frame.at(s, out), { put, bar } = at(s, out);
        content.on(x, z, () => (what === 'bicycle' ? bicycle(content, d, frame, s, out + 0.05, (rng() - 0.5) * 0.1) : THINGS[what].build(put, d, bar)));
        things.push({ s0: s - half, s1: s + half, d0: -out - 0.3, d1: -out + 0.3 });
      }
    }
    yield;
  }
}
