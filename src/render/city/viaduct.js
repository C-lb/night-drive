// A railway on brick arches along one side of a street, with bars and shops in the arches
// and steel bridges over the cross streets. It takes the block's edge by the street at its
// -X side; the buildings stand behind it.
//
// Trains go by on it. A carriage is one box with a number, and the box shader moves it
// (boxExtras.js), so nothing has to be sent to the graphics card for them.

import { createFrame, KIND } from './content.js';
import { diceFor } from './dice.js';
import { RAISED } from './streets.js';

export const TRAIN = { carriage: 19.2, slots: 40, long: 8, speed: 17 }; // slots * carriage fits PERIOD twice
const TOP = 8, GAP = 0.4, STONE = 0xb5aa98, STEEL = 0x4f6f6c;
const wrap = (n, count) => ((n % count) + count) % count;

// One street in three has it, never an avenue.
export function hasViaduct(plan, i, j, look) {
  const rule = look.overhead?.viaduct;
  if (!rule || !rule.districts.includes(plan.block(i, j).district)) return false;
  const first = Math.floor(i / 3) * 3;
  return i === (plan.streetX(first).class === 'avenue' ? first + 1 : first);
}

// Where it runs, from the middle of the piece's junction: across from x0 to x1, and along
// its block from z0 to z1, and over the next street to `next` if it goes on there.
function placeOf(plan, i, j, look) {
  const here = plan.junction(i, j), b = plan.block(i, j), inset = street => look.streets.pavement[street.class];
  const x0 = b.x0 - here.x + inset(plan.streetX(i)) + GAP, on = hasViaduct(plan, i, j + 1, look);
  return { x0, x1: x0 + look.overhead.viaduct.width, z0: b.z0 - here.z + inset(plan.streetZ(j)), z1: b.z1 - here.z - inset(plan.streetZ(j + 1)), next: on ? plan.block(i, j + 1).z0 - here.z + inset(plan.streetZ(j + 1)) : null };
}
// How much of the block it takes from the buildings
export const viaductDepth = look => look.overhead.viaduct.width + GAP + 0.6;

// Room for signs to keep out of, as in overhead.js
export function bridgeRoom(plan, i, j, look) {
  if (!hasViaduct(plan, i, j, look)) return [];
  const { x0, x1, z0, z1, next } = placeOf(plan, i, j, look);
  return [{ x0: x0 - 0.5, x1: x1 + 0.5, y0: 0, y1: 14, z0, z1 }, ...(next === null ? [] : [{ x0: x0 - 0.5, x1: x1 + 0.5, y0: 5, y1: 14, z0: z1, z1: next }])];
}

// The arches, as fronts for signs.js to put shops in
export function archesOf(plan, i, j, look, district) {
  const { x0, z0, z1 } = placeOf(plan, i, j, look), frame = createFrame(x0, z0, -Math.PI / 2, z1 - z0), n = Math.round(frame.length / 7.3), each = frame.length / n;
  return Array.from({ length: n }, (_, k) => ({
    frame, from: k * each + each / 2 - 2.7, to: k * each + each / 2 + 2.7, out: 0, over: 0, side: '-x', arch: true, district, type: 'arch',
    bottom: RAISED + 4.3, top: RAISED + 4.3, ground: 4.3, floors: 0, floor: 3, tint: 0x6b4334, face: 'party', height: TOP, canopyShare: 0, lobby: false, corner: false, canopy: 0, cages: 0, units: 0,
  }));
}

export function* buildViaduct(plan, i, j, look, content) {
  if (!hasViaduct(plan, i, j, look)) return;
  const { x0, x1, z0, z1, next } = placeOf(plan, i, j, look), { rng, chance } = diceFor(plan, `viaduct/${i}/${j}`), mid = (x0 + x1) / 2, wide = x1 - x0, end = next ?? z1;
  const start = !hasViaduct(plan, i, j - 1, look), last = next === null, far = plan.junction(i, j);
  const box = (kind, colour, x, y, z, sx, sy, sz, yaw = 0) => content.box(kind, colour, x, y, z, sx, sy, sz, yaw);
  // Arches: solid brick, with the opening drawn on the face to the street
  const n = Math.round((z1 - z0) / 7.3), each = (z1 - z0) / n, tone = 0x8f5a45;
  for (let k = 0; k < n; k++) {
    const z = z0 + (k + 0.5) * each;
    box(KIND.arch, tone, mid + 0.03, RAISED + TOP / 2, z, each, TOP, wide - 0.06, -Math.PI / 2);
    if (k) { // a pier with a lamp between two arches
      box(KIND.brick, tone, x0 - 0.02, RAISED + 2.9, z - each / 2, 0.36, 5.8, 0.8);
      box(KIND.concrete, STONE, x0 - 0.02, RAISED + 5.9, z - each / 2, 0.5, 0.22, 0.95);
      box(KIND.lamp, 0xffd9a0, x0 - 0.32, RAISED + 4.7, z - each / 2, 0.2, 0.34, 0.2);
      content.lights.push({ x: x0 - 0.6, y: 4.7, z: z - each / 2, colour: 0xffc27a, power: 7, yaw: -Math.PI / 2, wide: true });
    }
  }
  yield;
  const run = (kind, colour, x, y, sx, sy, a = z0, b = end) => box(kind, colour, x, y, (a + b) / 2, sx, sy, b - a);
  run(KIND.concrete, STONE, mid, RAISED + TOP + 0.12, wide + 0.3, 0.24);
  for (const x of [x0 + 0.1, x1 - 0.1]) { run(KIND.concrete, STONE, x, RAISED + TOP + 0.75, 0.22, 1.05); run(KIND.metal, 0x8b9190, x, RAISED + TOP + 1.5, 0.06, 0.06); }
  for (const x of [x0 + 0.3 + wide * 0.18, x1 - 0.3 - wide * 0.18]) for (const side of [-0.55, 0.55]) run(KIND.metal, 0x8a8f94, x + side, RAISED + TOP + 0.32, 0.08, 0.14);
  for (let z = z0 + 4; z < end; z += 16) { // the masts and the wires for the trains
    for (const x of [x0 + 0.5, x1 - 0.5]) box(KIND.metal, 0x5d6668, x, RAISED + TOP + 3.4, z, 0.18, 6.6, 0.18);
    box(KIND.metal, 0x5d6668, mid, RAISED + TOP + 6.4, z, wide - 1, 0.16, 0.16);
  }
  for (const x of [x0 + 0.3 + wide * 0.18, x1 - 0.3 - wide * 0.18]) for (const y of [5.3, 6.1]) run(KIND.metal, 0x22262a, x, RAISED + TOP + y, 0.03, 0.03);
  if (!last) {
    // The bridge over the next street
    run(KIND.concrete, 0x7f8482, mid, TOP - 0.05, wide - 0.4, 0.3, z1, next);
    for (const x of [x0 + 0.25, x1 - 0.25]) {
      run(KIND.enamel, STEEL, x, TOP - 0.05, 0.16, 1.9, z1, next);
      for (const y of [7.02, 8.86]) run(KIND.enamel, STEEL, x, y, 0.5, 0.1, z1, next);
      for (let z = z1 + 1.2; z < next; z += 1.6) box(KIND.enamel, STEEL, x, TOP - 0.05, z, 0.36, 1.8, 0.07);
    }
    for (let z = z1 + 3; z < next - 1; z += 5) { box(KIND.enamel, STEEL, mid, 7.4, z, wide - 0.6, 0.6, 0.25); box(KIND.tube, 0xeaf6ff, mid, 7.05, z, 1.5, 0.06, 0.1); content.lights.push({ x: mid, y: 5.8, z, colour: 0xe2f0ff, power: 9, yaw: 0, wide: true }); }
    for (const z of [z1, next]) box(KIND.concrete, STONE, mid, RAISED + TOP / 2 - 0.3, z, wide + 0.12, TOP - 0.7, 0.5);
  }
  // Carriages: each stands at a whole number of lengths in the world, and moves on by one.
  const from = Math.ceil((far.z + z0) / TRAIN.carriage), to = Math.floor((far.z + end - (last ? TRAIN.carriage : 0)) / TRAIN.carriage - 1e-6);
  for (let k = from; k <= to; k++) box(KIND.train, wrap(k, TRAIN.slots) << 16, x0 + 0.3 + wide * 0.18, RAISED + TOP + 2.25, k * TRAIN.carriage - far.z, 2.9, 3.3, TRAIN.carriage - 0.5);
  for (const [is, z] of [[start, z0 + 22], [last, z1 - 22]]) if (is) halt(content, look, x0, x1, z, rng, chance);
}

// A station on top of it
function halt(content, look, x0, x1, z, rng, chance) {
  const long = 43, y = RAISED + TOP, mid = (x0 + x1) / 2, w = x1 - x0;
  content.box(KIND.ridged, 0x59666c, mid, y + 6.9, z, w + 1.4, 0.3, long + 1);
  for (const side of [-1, 1]) {
    content.box(KIND.glow, 0xd8ecff, mid + side * w / 2, y + 4.6, z, 0.1, 1.5, long - 1);
    content.box(KIND.enamel, 0xc9cfd0, mid + side * w / 2, y + 2.6, z, 0.16, 2.5, long);
    for (let k = -4; k <= 4; k++) content.box(KIND.metal, 0x6a7175, mid + side * w / 2, y + 3.4, z + k * 5.3, 0.22, 7, 0.22);
    content.lights.push({ x: mid + side * (w / 2 + 1.4), y: 8.5, z, colour: 0xd8ecff, power: 24, yaw: 0, wide: true });
  }
  content.signs.push({
    x: x0 - 0.16, y: y + 2.7, z: z + (rng() - 0.5) * 14, w: 6, h: 1.1, d: 0.1, yaw: -Math.PI / 2, board: 'station', tubes: false,
    colours: [0x15181c, 0x15181c, 0xf4f8fa], power: 1.2, over: chance(1),
  });
}
