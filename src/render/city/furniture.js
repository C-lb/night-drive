// What stands on the pavement and by the kerb: lamps, traffic lights, railings, parked
// cars, trees, steam and what shops leave outside. Nothing here reaches into a lane.

import { KIND, sidesOf } from './content.js';
import { diceFor } from './dice.js';
import { hasRailway } from './overhead.js';
import { streetBoard } from './signs.js';
import { CROSSING, hasBays, NO_PARKING, RAISED, streetsOf } from './streets.js';

const POLE = 0x7b807e, DARK = 0x18191a;
export const CARS = { // metres, for finding room
  taxi: { length: 4.6, width: 1.76 }, saloon: { length: 4.5, width: 1.78 }, hatch: { length: 3.9, width: 1.7 }, van: { length: 4.8, width: 1.8 }, minibus: { length: 6.4, width: 1.92 },
};

export function* buildFurniture(plan, i, j, look, content, sites, bounds) {
  const d = diceFor(plan, `furniture/${i}/${j}`), mood = look.districts[bounds.district];
  for (const road of streetsOf(plan, i, j)) {
    lamps(d, content, road, look, mood);
    for (const way of road.ways) trafficLight(content, plan, road, way);
    parkedCars(d, content, road, look);
    if (road.street.median > 0 && look.streets.medianFence) fence(content, road.place(road.from + 1, 0), road.place(road.to - 1, 0), RAISED);
    yield;
  }
  const radius = plan.junction(i, j).cornerRadius;
  junctionLamps(content, plan, i, j, look, mood);
  for (const [name, frame] of Object.entries(sidesOf(bounds))) {
    // Railings run back from each corner's crossing, just behind the kerb.
    for (const end of [0, 1]) if (d.chance(look.streets.railings)) {
      const length = 14 + d.rng() * 22, from = radius + CROSSING.to - 7 + 1, s = end ? frame.length - from : from, t = end ? s - length : s + length;
      const [a, , b] = frame.at(s, -0.35), [c, , e] = frame.at(t, -0.35);
      fence(content, [a, b], [c, e], RAISED);
    }
    smallThings(d, content, frame, name, mood, radius);
  }
  yield;
  outsideShops(d, content, sites, mood);
  streetName(d, content, bounds, look, radius);
}

// One on the corner of each block, reaching out over the junction it stands at. Under a
// railway they are shorter, so that they hang below the deck and not beside it.
function junctionLamps(content, plan, i, j, look, { lamps: strength = 1 }) {
  const { height, colour, power, junction: { reach, share } } = look.streets.lamps, { cornerRadius: r } = plan.junction(i, j), wide = plan.streetX(i).halfWidth, deep = plan.streetZ(j).halfWidth, back = r - (r - 0.75) * Math.SQRT1_2;
  const covered = hasRailway(plan, i, j, look) || hasRailway(plan, i, j - 1, look), up = covered ? look.overhead.railway.deck - 0.9 : height + 0.9;
  for (const [sx, sz] of [[1, 1], [-1, -1], [1, -1], [-1, 1]]) {
    const x = sx * (wide + back), z = sz * (deep + back), hx = x - sx * reach * Math.SQRT1_2, hz = z - sz * reach * Math.SQRT1_2, yaw = Math.atan2(hx - x, hz - z);
    content.on(x, z, () => {
      pole(content, x, z, up);
      content.bar(KIND.round, POLE, [x, RAISED + up - 0.1, z], [hx, RAISED + up + 0.25, hz], 0.1);
      content.box(KIND.metal, 0x5b5f60, hx, RAISED + up + 0.29, hz, 0.38, 0.12, 0.95, yaw);
      content.box(KIND.lamp, colour, hx, RAISED + up + 0.21, hz, 0.3, 0.05, 0.8, yaw);
      content.lights.push({ x: hx, y: up - 0.6, z: hz, colour, power: power * share * strength, yaw: 0, wide: true, lamp: true });
    });
  }
}

function pole(content, x, z, height) {
  content.box(KIND.round, POLE, x, RAISED + height / 2, z, 0.15, height, 0.15);
  content.box(KIND.round, POLE, x, RAISED + 0.5, z, 0.24, 1, 0.24);
  content.posts.push({ x, z, w: 0.24 });
}

function lamps({ rng }, content, road, look, { lamps: strength = 1 }) {
  const { spacing, height, reach, colour, power } = look.streets.lamps, { street, place } = road, count = Math.max(2, Math.round((road.to - road.from) / spacing));
  const both = street.lanes > 1;
  for (let n = 0; n < count; n++) {
    const along = road.from + (n + 0.5) * (road.to - road.from) / count + (rng() - 0.5) * 2;
    for (const side of both ? [-1, 1] : [n % 2 ? 1 : -1]) {
      const at = across => place(along, side * across), foot = at(street.halfWidth + 0.55), head = at(street.halfWidth + 0.55 - reach);
      content.on(foot[0], foot[1], () => {
        pole(content, foot[0], foot[1], height);
        content.bar(KIND.round, POLE, [foot[0], RAISED + height - 0.1, foot[1]], [head[0], RAISED + height + 0.25, head[1]], 0.09);
        const yaw = Math.atan2(head[0] - foot[0], head[1] - foot[1]);
        content.box(KIND.metal, 0x5b5f60, head[0], RAISED + height + 0.29, head[1], 0.34, 0.12, 0.85, yaw);
        content.box(KIND.lamp, colour, head[0], RAISED + height + 0.21, head[1], 0.27, 0.05, 0.7, yaw);
        content.lights.push({ x: head[0], y: height - 0.6, z: head[1], colour, power: power * strength, yaw: 0, wide: true, lamp: true });
      });
    }
  }
}

// A post by the kerb at the stop line, and a second light over the far side.
function trafficLight(content, plan, road, way) {
  const { street, place } = road, [ti, tj] = way.to, light = `light/${ti}/${tj}/${way.dir}`;
  const facing = Math.atan2(-way.fx, -way.fz); // towards the cars that wait
  const post = (along, across, tall) => {
    const [x, z] = place(along, across);
    content.box(KIND.round, POLE, x, RAISED + tall / 2, z, 0.12, tall, 0.12);
    content.posts.push({ x, z, w: 0.14 });
    return [x, z];
  };
  const head = (x, y, z, big = 1) => {
    const back = [x - Math.sin(facing) * 0.12, z - Math.cos(facing) * 0.12];
    content.box(KIND.plain, 0xb9bbb6, back[0], y, back[1], 0.56 * big, 1.22 * big, 0.03, facing);
    content.box(KIND.plain, DARK, x, y, z, 0.38 * big, 1.06 * big, 0.2, facing);
    for (const [n, up] of [0.33, 0, -0.33].entries()) {
      content.box(KIND.plain, DARK, x + Math.sin(facing) * 0.2, y + (up + 0.13) * big, z + Math.cos(facing) * 0.2, 0.3 * big, 0.03, 0.22, facing);
      content.signals.push({ x: x + Math.sin(facing) * 0.108, y: y + up * big, z: z + Math.cos(facing) * 0.108, yaw: facing, size: 0.25 * big, light, lamp: ['red', 'amber', 'green'][n] });
    }
  };
  const edge = way.side * (street.halfWidth + 0.45), line = way.end + way.sign * 0.4;
  const [x, z] = place(line, edge);
  content.on(x, z, () => { post(line, edge, 3.4); head(x + Math.sin(facing) * 0.18, 2.95, z + Math.cos(facing) * 0.18); });
  // Overhead, on an arm from beyond the crossing, and as high above the road as it needs to be
  const beyond = way.end + way.sign * (CROSSING.to - CROSSING.from + 0.9), [px, pz] = place(beyond, edge), over = place(beyond, way.side * (street.halfWidth - 1.6)), inner = place(beyond, way.side * (street.halfWidth - 3));
  const high = Math.max(content.heightAt(px, pz), content.heightAt(...over), content.heightAt(...inner));
  content.lifted(high, () => {
    post(beyond, edge, 6.4);
    content.bar(KIND.round, POLE, [px, 6.3, pz], [over[0], 6.45, over[1]], 0.1);
    head(over[0] + Math.sin(facing) * 0.18, 6.1, over[1] + Math.cos(facing) * 0.18, 1.1);
  });

  if (!way.junction.crossTurns) {
    const turn = plan.style.side === 'left' ? 'noRight' : 'noLeft';
    for (const [sx, y, sz] of [[x, 2.0, z], [over[0] + (px - over[0]) * 0.45, 6.1, over[1] + (pz - over[1]) * 0.45]]) {
      content.lifted(y > 4 ? high : content.heightAt(sx, sz), () => content.signs.push({
        x: sx + Math.sin(facing) * 0.1, y, z: sz + Math.cos(facing) * 0.1, w: 0.75, h: 0.75, d: 0.03, yaw: facing, board: turn, tubes: false,
        colours: [0x0c0c0c, 0xd01810, 0xf2f2ee], power: 0.5, flicker: 0, over: y > 4, round: true,
      }));
    }
  }
}

// How the ground rises to a car's left and ahead of it, in metres a metre
const leanOf = (heightAt, { x, z, yaw }) => {
  const rise = (dx, dz, far) => (heightAt(x + dx * far, z + dz * far) - heightAt(x - dx * far, z - dz * far)) / (2 * far);
  return [rise(Math.cos(yaw), -Math.sin(yaw), 0.8), rise(Math.sin(yaw), Math.cos(yaw), 1.4)];
};

function parkedCars({ rng, weigh, chance }, content, road, look) {
  const { street, place, ways } = road, { share, kinds } = look.streets.parked;
  if (!hasBays(street)) return;
  for (const way of ways) {
    let along = road.from + NO_PARKING + rng() * 9;
    for (;;) {
      const kind = weigh(kinds), { length, width } = CARS[kind];
      if (along + length > road.to - NO_PARKING) break;
      if (chance(share)) {
        const [x, z] = place(along + length / 2, way.side * (street.halfWidth - 0.1 - width / 2 - rng() * 0.05));
        const car = { x, z, yaw: Math.atan2(way.fx, way.fz) + (rng() - 0.5) * 0.012, kind, seed: rng() };
        if (content.sloping) car.lean = leanOf(content.heightAt, car);
        content.on(x, z, () => content.cars.push(car));
        along += length + 0.8 + rng() * 1.2;
      } else along += length + 1 + rng() * 12;
    }
  }
}

// Rails and thin uprights, drawn on one panel
export function fence(content, [x0, z0], [x1, z1], y) {
  const length = Math.hypot(x1 - x0, z1 - z0);
  if (length < 1) return;
  const yaw = Math.atan2(-(z1 - z0), x1 - x0), panels = Math.round(length / 2);
  const lift = (x, z, build) => content.on(x, z, build);
  // On a slope the rails go from post to post.
  const rails = content.sloping ? panels : 1;
  for (let n = 0; n < rails; n++) for (const [up, thick] of [[1.02, 0.06], [0.16, 0.04]]) {
    const [a, b, c, d] = [x0 + (x1 - x0) * n / rails, z0 + (z1 - z0) * n / rails, x0 + (x1 - x0) * (n + 1) / rails, z0 + (z1 - z0) * (n + 1) / rails];
    if (content.sloping) content.bar(KIND.metal, 0x8b9190, [a, y + up + content.heightAt(a, b), b], [c, y + up + content.heightAt(c, d), d], thick);
    else content.box(KIND.metal, 0x8b9190, (x0 + x1) / 2, y + up, (z0 + z1) / 2, length, thick, thick, yaw);
  }
  for (let n = 0; n <= panels; n++) {
    const t = n / panels, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t;
    lift(x, z, () => content.box(KIND.metal, 0x8b9190, x, y + 0.52, z, 0.07, 1.04, 0.07, yaw));
    if (n === panels) break;
    for (const u of [0.25, 0.5, 0.75]) { const [a, b] = [x + (x1 - x0) / panels * u, z + (z1 - z0) / panels * u]; lift(a, b, () => content.box(KIND.metal, 0x838988, a, y + 0.58, b, 0.022, 0.84, 0.022, yaw)); }
  }
}

function smallThings(d, content, frame, name, mood, radius) {
  const { rng } = d, from = radius + 6, to = frame.length - radius - 6;
  for (let s = from + rng() * 9; s < to; s += 9 + rng() * 14) {
    const [x, , z] = frame.at(s, -0.85);
    content.on(x, z, () => smallThing(d, content, frame, s, x, z, mood));
  }
}

function smallThing({ rng, chance, pick }, content, frame, s, x, z, mood) {
  const { yaw } = frame;
  if (chance(mood.trees)) {
    content.trees.push({ x, z, yaw: rng() * 6.283, size: 0.75 + rng() * 0.6 });
    content.box(KIND.dark, 0x2a2018, x, RAISED + 0.02, z, 1.3, 0.05, 1.3, yaw);
    return;
  }
  const what = rng();
  if (what < 0.22) { // a bin
    content.box(KIND.enamel, 0xc8581c, x, RAISED + 0.5, z, 0.5, 0.95, 0.42, yaw);
    content.box(KIND.metal, 0x55585a, x, RAISED + 1, z, 0.54, 0.06, 0.46, yaw);
    content.posts.push({ x, z, yaw, w: 0.5, l: 0.42 });
  } else if (what < 0.36) { // a hydrant
    content.box(KIND.round, 0xb3261c, x, RAISED + 0.4, z, 0.24, 0.8, 0.24);
    content.box(KIND.round, 0xb3261c, x, RAISED + 0.62, z, 0.5, 0.15, 0.15, yaw);
    content.posts.push({ x, z, w: 0.24 });
  } else if (what < 0.5) { // a cabinet
    content.box(KIND.enamel, 0x5c6a60, x, RAISED + 0.6, z, 0.9, 1.2, 0.4, yaw);
    content.posts.push({ x, z, yaw, w: 0.9, l: 0.4 });
  } else if (what < 0.62) { // bollards
    for (const a of [-0.8, 0, 0.8]) { const [p, , q] = frame.at(s + a, -0.45); content.box(KIND.round, 0x33373a, p, RAISED + 0.42, q, 0.13, 0.84, 0.13); content.posts.push({ x: p, z: q, w: 0.13 }); }
  } else if (what < 0.7 && mood.trees > 0.2) {
    content.box(KIND.concrete, 0x9a948a, x, RAISED + 0.28, z, 1.6, 0.55, 0.6, yaw);
    content.box(KIND.leaves, pick([0x3d5a34, 0x4d6b3a]), x, RAISED + 0.8, z, 1.5, 0.6, 0.55, yaw);
  }
}

// Crates, stools, trolleys and gas bottles against the wall
function outsideShops({ rng, chance, pick }, content, sites, mood) {
  for (const { frame, from, to, lobby } of sites) {
    if (lobby) continue;
    for (let s = from + 0.8; s < to - 0.8; s += 1.3 + rng() * 2.4) {
      if (!chance(mood.clutter)) continue;
      const [ox, , oz] = frame.at(s, 0.5);
      content.on(ox, oz, () => {
      const put = (kind, colour, side, reach, y, sx, sy, sz, turn = 0) => {
        const [x, , z] = frame.at(s + side, reach);
        content.box(kind, colour, x, RAISED + y, z, sx, sy, sz, frame.yaw + turn);
      };
      const what = rng();
      if (what < 0.45) {
        const high = 1 + Math.floor(rng() * 4), colour = pick([0x8a6a42, 0x9c7a50, 0x2f5f8a, 0xa83a2a, 0xc9c4b4]);
        for (let n = 0; n < high; n++) put(KIND.crate, colour, (rng() - 0.5) * 0.08, 0.42, 0.17 + n * 0.34, 0.58, 0.33, 0.44, (rng() - 0.5) * 0.12);
      } else if (what < 0.62) {
        for (const a of [-0.3, 0.32]) { put(KIND.enamel, pick([0xb8302a, 0x2a5fa8, 0x2f8a5a]), a, 0.5 + rng() * 0.3, 0.44, 0.32, 0.05, 0.32); put(KIND.metal, 0x55585a, a, 0.5, 0.21, 0.25, 0.42, 0.25); }
      } else if (what < 0.76) {
        put(KIND.concrete, 0x8a5a42, 0, 0.35, 0.2, 0.42, 0.4, 0.42);
        put(KIND.leaves, pick([0x3d5a34, 0x4d6b3a, 0x2f4a34]), 0, 0.35, 0.75, 0.6, 0.75, 0.6);
      } else if (what < 0.86) {
        for (const a of [-0.17, 0.17]) put(KIND.round, 0x8a8f90, a, 0.3, 0.6, 0.27, 1.2, 0.27);
      } else {
        put(KIND.canvas, pick([0x2f6a4a, 0x3a5a8a]), 0, 0.6, 0.75, 1.3, 1.5, 0.85); // a folded stall under its sheet
      }
      });
    }
  }
}

function streetName({ rng }, content, bounds, look, radius) {
  const names = look.signs.streets, n = Math.floor(rng() * names.length);
  for (const [cx, cz, sx, sz] of [[bounds.x0, bounds.z0, 1, 1], [bounds.x1, bounds.z1, -1, -1]]) {
    for (const alongX of [true, false]) {
      const x = cx + sx * (alongX ? radius + 5 : 0.7), z = cz + sz * (alongX ? 0.7 : radius + 5);
      const yaw = alongX ? (sz > 0 ? Math.PI : 0) : (sx > 0 ? -Math.PI / 2 : Math.PI / 2), ax = Math.cos(yaw) * 0.55, az = -Math.sin(yaw) * 0.55;
      content.on(x, z, () => {
      for (const side of [-1, 1]) content.box(KIND.metal, 0x7b807e, x + ax * side, RAISED + 0.9, z + az * side, 0.06, 1.8, 0.06, yaw);
      content.signs.push({
        x, y: RAISED + 1.6, z, w: 1.3, h: 0.42, d: 0.05, yaw, board: streetBoard(look, (n + (alongX ? 0 : 1)) % names.length), tubes: false,
        colours: [0x101010, 0x101010, 0xf2f2ee], power: 0.12, flicker: 0, over: false,
      });
      });
    }
  }
}
