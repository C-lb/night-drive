// Turns a piece's lists (content.js) into numbers for the graphics card. No three here.

import { shopsOf, STATES } from './shopNames.js';
import { FRAMES } from './signs.js';

// How many of each a piece can hold; sizes are numbers for each one.
export const ROOM = { boxes: 7600, walls: 330, shops: 160, signs: 330, corners: 6000 };
const FAR = { factor: 250, least: 22, most: 900 };

// How far off a box can still be seen, by its two longer sides
export function rangeOf({ sx, sy, sz }) {
  const [, middle, longest] = [sx, sy, sz].sort((p, q) => p - q);
  return Math.min(FAR.most, Math.max(FAR.least, FAR.factor * Math.sqrt(middle * longest)));
}
export const STEPS = [30, 45, 65, 90, 120, 160, 210, 280, 370, 500, 700, Infinity]; // metres

const byte = v => Math.max(0, Math.min(255, Math.round(v * 255)));
function colour(to, n, hex, last) {
  to[n * 4] = hex >> 16 & 255; to[n * 4 + 1] = hex >> 8 & 255; to[n * 4 + 2] = hex & 255; to[n * 4 + 3] = last;
}

export function createPacked() {
  const four = n => new Float32Array(n * 4), bytes = n => new Uint8Array(n * 4);
  return {
    boxes: { a: four(ROOM.boxes), b: four(ROOM.boxes), dress: bytes(ROOM.boxes) },
    walls: { a: four(ROOM.walls), b: four(ROOM.walls), c: four(ROOM.walls), tint: bytes(ROOM.walls) },
    shops: { a: four(ROOM.shops), b: four(ROOM.shops), c: four(ROOM.shops), tint: bytes(ROOM.shops) },
    signs: { a: four(ROOM.signs), b: four(ROOM.signs), place: four(ROOM.signs), first: bytes(ROOM.signs), second: bytes(ROOM.signs), third: bytes(ROOM.signs) },
    ground: { position: new Float32Array(ROOM.corners * 3), mark: new Float32Array(ROOM.corners * 3) },
  };
}

// Fills `to` from a piece. `find` gives a board's place in the atlas. Returns how many
// of each there are; `steps` says how many boxes are left to draw beyond each of STEPS,
// with the ones seen furthest first. `lost` counts what there was no room for.
export function* pack(content, to, find, look) {
  const { faces } = look, shops = shopsOf(look);
  const count = {}, take = name => { const list = content[name]; count[name] = Math.min(list.length, ROOM[name]); return list; };

  const boxes = content.boxes.map(box => ({ box, range: rangeOf(box) })).sort((p, q) => q.range - p.range);
  yield;
  count.boxes = Math.min(boxes.length, ROOM.boxes);
  for (let n = 0; n < count.boxes; n++) {
    const { box } = boxes[n];
    to.boxes.a.set([box.x, box.y, box.z, box.yaw], n * 4);
    to.boxes.b.set([box.sx, box.sy, box.sz, box.pitch], n * 4);
    colour(to.boxes.dress, n, box.colour, box.kind);
    if (n % 2500 === 2499) yield;
  }
  let at = count.boxes;
  const steps = STEPS.map(() => 0);
  STEPS.forEach((_, s) => {
    const from = s ? STEPS[s - 1] : 0;
    while (at > 0 && boxes[at - 1].range < from) at--;
    steps[s] = at;
  });

  take('walls').slice(0, count.walls).forEach((w, n) => {
    to.walls.a.set([w.x, w.y, w.z, w.yaw], n * 4);
    to.walls.b.set([w.w, w.h, w.bays, w.floors], n * 4);
    to.walls.c.set([faces.indexOf(w.face), w.seed, w.lit, w.grime], n * 4);
    colour(to.walls.tint, n, w.tint, 255);
  });
  take('shops').slice(0, count.shops).forEach((s, n) => {
    to.shops.a.set([s.x, s.y, s.z, s.yaw], n * 4);
    to.shops.b.set([s.w, s.h, shops.indexOf(s.kind), STATES.indexOf(s.state)], n * 4);
    to.shops.c.set([s.seed, 0, 0, 0], n * 4);
    colour(to.shops.tint, n, s.tint, 255);
  });
  take('signs').slice(0, count.signs).forEach((s, n) => {
    const { layer, u0, v0, u1, v1 } = find(s.board);
    to.signs.a.set([s.x, s.y, s.z, s.yaw], n * 4);
    to.signs.b.set([s.w, s.h, s.d, s.flicker * 0.99 + Math.floor((s.wear ?? 0) * 9.99)], n * 4); // two numbers in one
    to.signs.place.set([u0, v0, u1, v1], n * 4);
    colour(to.signs.first, n, s.colours[0], layer);
    colour(to.signs.second, n, s.colours[1], byte(s.power / 10));
    colour(to.signs.third, n, s.colours[2], (s.tubes ? 1 : s.round ? 2 : 0) + 3 * Math.max(0, FRAMES.indexOf(s.frame)));
  });
  count.ground = Math.min(content.ground.corners.length / 3, ROOM.corners);
  to.ground.position.set(content.ground.corners.slice(0, count.ground * 3));
  to.ground.mark.set(content.ground.marks.slice(0, count.ground * 3));
  const lost = boxes.length - count.boxes + content.walls.length - count.walls + content.shops.length - count.shops + content.signs.length - count.signs + content.ground.corners.length / 3 - count.ground;
  return { ...count, steps, lost };
}
