// What crosses above the road: a railway or a road on legs along whole streets, and
// footbridges over avenues.

import { KIND, LEVEL } from './content.js';
import { diceFor } from './dice.js';
import { CROSSING, RAISED, streetsOf } from './streets.js';
import { farLight } from './furniture.js';
import { cableRoom } from './poles.js';
import { streetBoard } from './signs.js';

import { bridgeRoom, buildViaduct } from './viaduct.js';

const PALE = 0x9a968c, wrap = (n, count) => ((n % count) + count) % count;

// Whether the railway runs over the piece of streetX(i) from junction j to j + 1. It
// follows one street through a district and ends in a station at either side of it.
export function hasRailway(plan, i, j, look) {
  const over = look.overhead.railway;
  if (!over) return false;
  // One avenue in several has it all along, through whatever district.
  if (over.one) return plan.streetX(i).class === 'avenue' && wrap(Math.floor(i / plan.style.grid.x.avenueEvery), over.one) === 0;
  const inside = (a, b) => over.districts.includes(plan.block(a, b).district);
  if (!(inside(i, j) || inside(i - 1, j))) return false;
  // Avenues have it, and every other street, so that no block is without it.
  const avenue = n => plan.streetX(n).class === 'avenue';
  return avenue(i) || (i % 2 === 0 && !(avenue(i - 1) && avenue(i + 1)));
}

export function* buildOverhead(plan, i, j, look, content) {
  const d = diceFor(plan, `overhead/${i}/${j}`), [alongZ] = streetsOf(plan, i, j);
  if (hasRailway(plan, i, j, look)) (look.overhead.railway.road ? expressway : railway)(plan, i, j, look, content, alongZ, d);
  yield;
  if (look.overhead.viaduct) yield* buildViaduct(plan, i, j, look, content);
  for (const { road, along } of footbridges(plan, i, j, look)) {
    content.lifted(bridgeAt(road, along, look, content.heightAt), () => footbridge(content, road, along, look.overhead.footbridge, look, d));
    yield;
  }
}

// The footbridges of a piece: over which of its streets, and how far along.
function footbridges(plan, i, j, look) {
  const rule = look.overhead.footbridge;
  if (!rule) return [];
  return streetsOf(plan, i, j).flatMap(road => {
    const { chance, rng } = diceFor(plan, `footbridge/${i}/${j}/${road.axis}`);
    if (road.street.class !== rule.on || !chance(rule.share) || (road.axis === 'z' && hasRailway(plan, i, j, look))) return [];
    return [{ road, along: road.from + 16 + rng() * Math.max(0, road.to - road.from - 40) }];
  });
}

// The room that all this takes up by a block's four sides, as boxes in the coordinates
// of piece (i, j), so that signs can keep out of it. Two of the sides are on streets that
// belong to the next pieces.
//
// How high these stand on a slope is worked out from heightAt, as when they are built.
export function takenOverhead(plan, i, j, look, heightAt = LEVEL) {
  const here = plan.junction(i, j);
  return [[i, j], [i + 1, j], [i, j + 1]].flatMap(([a, b]) => {
    const { x, z } = plan.junction(a, b), dx = x - here.x, dz = z - here.z, boxes = [], h = heightAt === LEVEL ? LEVEL : (p, q) => heightAt(dx + p, dz + q);
    // Traffic lights hang over the road just past each stop line, or across the junction, and have to be seen.
    for (const road of streetsOf(plan, a, b)) for (const way of road.ways) {
      const middle = look.streets.lights?.far ? farLight(way) : way.end + way.sign * (CROSSING.to - CROSSING.from + 0.9), out = road.street.halfWidth + 1;
      const [p, q] = road.place(middle - 2.5, 0), [r, s] = road.place(middle + 2.5, way.side * out);
      const lift = Math.max(h(p, q), h(r, s));
      boxes.push({ x0: dx + Math.min(p, r), x1: dx + Math.max(p, r), y0: 5 + lift, y1: 8 + lift, z0: dz + Math.min(q, s), z1: dz + Math.max(q, s) });
    }
    if (hasRailway(plan, a, b, look)) {
      const w = look.overhead.railway.width / 2 + (look.overhead.railway.road ? 0.6 : 2.6), [p, q] = deckEnds(plan, a, b, h);
      boxes.push({ x0: dx - w, x1: dx + w, y0: 5 + Math.min(p, q), y1: 16 + Math.max(p, q), z0: dz - 30, z1: dz + 200 });
    }
    if (look.overhead.viaduct) boxes.push(...bridgeRoom(plan, a, b, look).map(o => ({ ...o, x0: o.x0 + dx, x1: o.x1 + dx, z0: o.z0 + dz, z1: o.z1 + dz })));
    if (look.streets.poles) boxes.push(...cableRoom(plan, a, b, look).map(o => ({ ...o, x0: o.x0 + dx, x1: o.x1 + dx, z0: o.z0 + dz, z1: o.z1 + dz })));
    for (const { road, along } of footbridges(plan, a, b, look)) {
      const w = look.overhead.footbridge.width / 2 + 0.8, out = road.street.halfWidth + 3.4;
      const [p, q] = road.place(along - w, -out), [r, s] = road.place(along + w, out);
      boxes.push({ x0: dx + Math.min(p, r), x1: dx + Math.max(p, r), y0: 5 + bridgeAt(road, along, look, h), y1: 11 + bridgeAt(road, along, look, h), z0: dz + Math.min(q, s), z1: dz + Math.max(q, s) });
    }
    return boxes;
  });
}

// How far the railway is lifted at both ends of its piece. Each end clears the highest
// ground of the pieces on both sides of it, so the straight line between clears it too,
// and the next piece starts where this one ends.
function deckEnds(plan, i, j, heightAt) {
  if (heightAt === LEVEL) return [0, 0];
  const z0 = plan.junction(i, j).z, half = plan.streetX(i).halfWidth;
  const highest = k => {
    let most = -Infinity;
    for (let z = plan.junction(i, k - 1).z - z0, end = plan.junction(i, k + 1).z - z0; z <= end; z += 4) for (const x of [-half, 0, half]) most = Math.max(most, heightAt(x, z));
    return most;
  };
  return [highest(j), highest(j + 1)];
}
// The same for a footbridge, which is level
function bridgeAt({ place, street }, along, look, heightAt) {
  if (heightAt === LEVEL) return 0;
  const { width } = look.overhead.footbridge;
  return Math.max(...[-0.5, 0, 0.5].flatMap(a => [-1, -0.5, 0, 0.5, 1].map(c => heightAt(...place(along + a * width, c * street.halfWidth)))));
}

// The legs of the railway or road of a piece, and the beams on them: `feet` metres from the
// street's middle, and `list` {z, lift} along it, lift being how far the beam there is raised.
export function railwayLegs(plan, i, j, look, heightAt = LEVEL) {
  const { every, deck, width, road } = look.overhead.railway, [{ street, length, from, to }] = streetsOf(plan, i, j), ends = deckEnds(plan, i, j, heightAt), n = Math.max(2, Math.round((to - from) / every));
  const foot = street.halfWidth + 0.95, spot = k => from + (to - from) * k / n;
  // At a crossing a leg on the median stands a little back from its end.
  const list = Array.from({ length: n + 1 }, (_, k) => (road ? Math.min(to - 1.6, Math.max(from + 1.6, spot(k))) : spot(k))).map(z => ({ z, lift: ends[0] + (ends[1] - ends[0]) * z / length }));
  return road ? { feet: [0], leg: { w: 1.1, l: 2 }, beam: { y: deck - 0.4, high: 1, deep: 1.7, half: width * 0.43 }, list }
    : { feet: [-foot, foot], leg: { w: 0.95, l: 1.15 }, beam: { y: deck - 0.45, high: 0.9, deep: 1.3, half: foot + 0.6 }, list };
}

function railway(plan, i, j, look, content, road, { rng }) {
  const { deck, width, washes } = look.overhead.railway, wash = washes[Math.floor(rng() * washes.length)], { length } = road;
  const start = !hasRailway(plan, i, j - 1, look), end = !hasRailway(plan, i, j + 1, look);
  const ends = deckEnds(plan, i, j, content.heightAt), up = z => ends[0] + (ends[1] - ends[0]) * z / length, { heightAt } = content;
  const box = (kind, colour, x, y, z, sx, sy, sz) => {
    if (sz === length) content.bar(kind, colour, [x, y + ends[0], 0], [x, y + ends[1], length], sy, sx);
    else content.box(kind, colour, x, y + up(z), z, sx, sy, sz);
  };
  const shine = light => { if (content.sloping) { light.ground = heightAt(light.x, light.z); light.y += up(light.z) - light.ground; } content.lights.push(light); };
  // The deck: a slab on two girders, with walls at its sides
  box(KIND.concrete, PALE, 0, deck + 0.95, length / 2, width, 0.4, length);
  for (const side of [-1, 1]) {
    box(KIND.concrete, 0x8d897f, side * width * 0.27, deck + 0.4, length / 2, 1.1, 0.8, length);
    box(KIND.concrete, 0xa19d93, side * width / 2, deck + 1.6, length / 2, 0.22, 1.5, length);
    box(KIND.edge, look.sky.edge ?? 0x9fd8ff, side * (width / 2 + 0.13), deck + 0.86, length / 2, 0.05, 0.07, length);
    for (let z = 3; z < length; z += 7) box(KIND.metal, 0x55595c, side * (width / 2 - 0.5), deck + 4, z, 0.14, 6, 0.14);
  }
  for (let z = 3; z < length; z += 7) box(KIND.metal, 0x55595c, 0, deck + 6.8, z, width - 0.8, 0.12, 0.12);
  // Legs stand on the pavement on both sides, clear of the junctions, with a beam across.
  const { feet: [, foot], list } = railwayLegs(plan, i, j, look, heightAt), n = list.length - 1;
  for (const [k, { z }] of list.entries()) {
    box(KIND.concrete, PALE, 0, deck - 0.45, z, foot * 2 + 1.2, 0.9, 1.3);
    for (const side of [-1, 1]) {
      const x = side * foot, more = up(z) - heightAt(x, z), tall = deck - 0.9 + more; // from the ground up to the beam
      content.on(x, z, () => {
        content.box(KIND.concrete, PALE, x, RAISED + tall / 2, z, 0.95, tall, 1.15);
        content.posts.push({ x, z, w: 0.95, l: 1.15 });
        content.box(KIND.plain, 0xc9a21c, x, RAISED + 0.75, z, 0.97, 0.12, 1.17);
      });
    }
    // A line of coloured light under each beam, and the same colour washing over the deck
    const colour = wash[k % wash.length];
    box(KIND.edge, colour, 0, deck - 0.93, z, foot * 2 - 1.4, 0.06, 0.09);
    // from all along the tube, so that both sides of the road get it
    for (const side of [-1, 0, 1]) shine({ x: side * foot * 0.66, y: deck - 1.8, z, colour, power: 7, yaw: 0, wide: true });
    if (k < n) {
      const m = z + (road.to - road.from) / n / 2;
      for (const side of [-1, 1]) {
        box(KIND.tube, 0xeaf6ff, side * width * 0.42, deck + 0.68, m, 0.14, 0.08, 2.4);
        shine({ x: side * width * 0.4, y: deck - 0.6, z: m, colour: 0xe2f0ff, power: 5, yaw: 0, wide: true });
      }
    }
  }
  // Lamps under the deck where it crosses a junction
  for (const z of [0, road.from * 0.55, length - (length - road.to) * 0.55]) for (const side of [-1, 1]) {
    box(KIND.tube, 0xeaf6ff, side * width * 0.42, deck + 0.68, z, 0.14, 0.08, 2.4);
    shine({ x: side * width * 0.4, y: deck - 0.6, z, colour: 0xe2f0ff, power: 8, yaw: 0, wide: true });
  }
  for (const [is, z] of [[start, 0], [end, length]]) if (is) { const at = z + (z ? -1 : 1) * 14; content.lifted(up(at), () => station(content, look, width, deck, at, rng)); }
}

// A road on single legs that stand on the median, with walls against the noise and green
// lamps underneath
function expressway(plan, i, j, look, content, road, { chance }) {
  const { deck, width, wash } = look.overhead.railway, { length } = road, ends = deckEnds(plan, i, j, content.heightAt), up = z => ends[0] + (ends[1] - ends[0]) * z / length;
  const box = (kind, colour, x, y, z, sx, sy, sz) => {
    if (sz === length) content.bar(kind, colour, [x, y + ends[0], 0], [x, y + ends[1], length], sy, sx);
    else content.box(kind, colour, x, y + up(z), z, sx, sy, sz);
  };
  const shine = light => { if (content.sloping) { light.ground = content.heightAt(light.x, light.z); light.y += up(light.z) - light.ground; } content.lights.push(light); };
  box(KIND.concrete, 0x8f9391, 0, deck + 1.25, length / 2, width, 0.35, length);
  for (const x of [-0.36, -0.12, 0.12, 0.36]) box(KIND.enamel, 0x6d8a86, x * width, deck + 0.62, length / 2, 0.45, 0.95, length);
  for (const side of [-1, 1]) {
    box(KIND.concrete, 0x9ba09f, side * width / 2, deck + 1.55, length / 2, 0.24, 1.3, length);
    box(KIND.panel, 0x5d7074, side * width / 2, deck + 3.0, length / 2, 0.08, 1.7, length);
    for (let z = 12; z < length; z += 31) { // its own lamps
      box(KIND.round, 0x8b9190, side * (width / 2 - 0.4), deck + 5.6, z, 0.14, 8.4, 0.14);
      box(KIND.metal, 0x8b9190, side * (width / 2 - 1.3), deck + 9.8, z, 2, 0.1, 0.12);
      box(KIND.lamp, 0xffc98a, side * (width / 2 - 2), deck + 9.7, z, 0.7, 0.07, 0.3);
    }
  }
  const { list } = railwayLegs(plan, i, j, look, content.heightAt), n = list.length - 1, step = (road.to - road.from) / n;
  for (const [k, { z }] of list.entries()) {
    const tall = deck - 0.9 + up(z) - content.heightAt(0, z);
    content.on(0, z, () => {
      content.box(KIND.concrete, 0x9a9d9a, 0, tall / 2, z, 1.1, tall, 2);
      for (const y of [0.7, 1.05]) content.box(KIND.plain, 0xc9a21c, 0, y, z, 1.13, 0.16, 2.03);
      content.posts.push({ x: 0, z, w: 1.1, l: 2 });
    });
    box(KIND.concrete, 0x9a9d9a, 0, deck - 0.4, z, width * 0.86, 1, 1.7);
    if (k < n) for (const side of [-1, 1]) {
      const m = z + step / 2;
      box(KIND.tube, wash, side * width * 0.3, deck + 0.02, m, 0.16, 0.08, 1.5);
      shine({ x: side * width * 0.32, y: deck - 1.2, z: m, colour: wash, power: 15, yaw: 0, wide: true });
    }
  }
  for (const z of [0, length - 0.5]) for (const side of [-1, 1]) shine({ x: side * width * 0.32, y: deck - 1.2, z, colour: wash, power: 10, yaw: 0, wide: true });
  if (chance(0.35)) { // the way to the entrance, for drivers below
    for (const way of road.ways) content.signs.push({
      x: way.side * width * 0.28, y: deck + 0.65 + up(length / 2), z: length / 2 - way.sign * 0.95, w: 5.4, h: 1.25, d: 0.1, yaw: Math.atan2(-way.fx, -way.fz), board: streetBoard(look, look.signs.streets.length + (way.sign > 0 ? 0 : 1) + (i & 1) * 2),
      tubes: false, colours: [0xffffff, 0xffffff, 0x0d6b3a], power: 0.6, over: true,
    });
  }
}

function station(content, look, width, deck, z, rng) {
  const long = 42, w = width + 3.4, y = deck + 1.2;
  content.box(KIND.concrete, 0xa5a197, 0, y, z, w, 0.5, long);
  content.box(KIND.ridged, 0x59666c, 0, y + 6, z, w + 1.2, 0.35, long + 1);
  for (const side of [-1, 1]) {
    content.box(KIND.panel, 0xd8efff, side * w / 2, y + 3.5, z, 0.12, 3.4, long - 1);
    content.box(KIND.enamel, 0x2b6f8f, side * w / 2, y + 1.1, z, 0.2, 1.5, long);
    for (let k = -3; k <= 3; k++) content.box(KIND.metal, 0x6a7175, side * w / 2, y + 3, z + k * 6.6, 0.25, 6, 0.25);
    content.lights.push({ x: side * (w / 2 + 1), y: deck - 0.5, z, colour: 0xd8efff, power: 26, yaw: 0, wide: true });
    content.signs.push({
      x: side * (w / 2 + 0.2), y: y + 1.1, z: z + (rng() - 0.5) * 16, w: 6, h: 1.1, d: 0.1, yaw: side * Math.PI / 2, board: 'station', tubes: false,
      colours: [0xffffff, 0xffffff, 0x14516e], power: 1.4, over: true,
    });
  }
}

function footbridge(content, road, along, { deck, width }, look, { rng, pick }) {
  const { street, place, axis } = road, out = street.halfWidth + 2.1;
  const turn = axis === 'z' ? 0 : Math.PI / 2, tint = pick([0x9fb0a8, 0xb0a896, 0x8fa3ae]);
  const box = (kind, colour, a, c, y, wide, high, deep) => { // wide goes over the road, deep along it
    const [x, z] = place(along + a, c);
    content.box(kind, colour, x, y, z, wide, high, deep, turn);
  };
  box(KIND.concrete, tint, 0, 0, deck + 0.3, out * 2 + 1.6, 0.6, width);
  box(KIND.ridged, 0x5d6b68, 0, 0, deck + 3.5, out * 2 + 1.8, 0.16, width + 0.6);
  for (const side of [-1, 1]) {
    box(KIND.enamel, tint, side * width / 2, 0, deck + 1.05, out * 2 + 1.6, 0.95, 0.08);
    for (let c = -out; c <= out; c += out / 4) box(KIND.metal, 0x6c7472, side * width / 2, c, deck + 2.1, 0.1, 2.9, 0.1);
    // Legs and stairs on both pavements
    box(KIND.concrete, PALE, 0, side * (out - 1.2), (deck + RAISED) / 2, 0.7, deck, 0.8);
    { const [x, z] = place(along, side * (out - 1.2)); content.posts.push({ x, z, yaw: turn, w: 0.8, l: 0.7 }); }
    const run = 7.5;
    const [x0, z0] = place(along + side * (width / 2 + run), side * (out - 0.5)), [x1, z1] = place(along + side * width / 2, side * (out - 0.5));
    const step = content.sloping ? content.heightAt(x0, z0) - content.lift : 0; // where the stairs start
    content.bar(KIND.concrete, tint, [x0, RAISED + 0.1 + step, z0], [x1, deck + 0.3, z1], 0.35, 1.5);
    for (const edge of [-0.75, 0.75]) {
      const [a, b] = place(along + side * (width / 2 + run), side * (out - 0.5 + edge)), [c, e] = place(along + side * width / 2, side * (out - 0.5 + edge));
      content.bar(KIND.metal, 0x8b9190, [a, RAISED + 1.1 + step, b], [c, deck + 1.4, e], 0.06);
    }
  }
  for (let c = -out + 1; c < out; c += 3) {
    box(KIND.tube, 0xf2f8ff, 0, c, deck + 3.38, 1.2, 0.05, 0.08);
    const [x, z] = place(along, c);
    if (Math.abs(c) < out - 2) content.lights.push({ x, y: deck + 2.2, z, colour: 0xf2f8ff, power: 4, yaw: 0, wide: true });
  }
  for (const c of [-out * 0.5, out * 0.5]) box(KIND.tube, 0xfff2dc, 0, c, deck - 0.04, 0.12, 0.05, width * 0.8);
  // A sign for drivers on the side they come from
  for (const way of road.ways) {
    const [x, z] = place(along - way.sign * (width / 2 + 0.12), way.side * street.halfWidth * 0.5);
    content.signs.push({
      x, y: deck + 1.05, z, w: Math.min(5.2, street.halfWidth * 0.8), h: 1.25, d: 0.08, yaw: Math.atan2(-way.fx, -way.fz), board: streetBoard(look, look.signs.streets.length + Math.floor(rng() * look.signs.directions.length)),
      tubes: false, colours: [0xffffff, 0xffffff, 0x0f5a34], power: 0.55, over: true,
    });
  }
}
