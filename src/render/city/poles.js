// Concrete poles along a side street, with its lamps on them, transformers, and all the
// cables between: power high up, telephone and the rest in a bundle lower down.

import { KIND } from './content.js';
import { diceFor } from './dice.js';
import { hasRailway } from './overhead.js';
import { RAISED, streetsOf } from './streets.js';
import { hasViaduct } from './viaduct.js';

const CONCRETE = 0x8d8e8a, BLACK = 0x121315;
const HIGH = 10.6, LOW = 6.3;
const FOOT = 0.42; // metres behind the kerb

const strung = (street, look) => !!look.streets.poles && street.class === 'street';
// The same side for a street all the way along
const sideOf = (plan, road, i, j) => (diceFor(plan, `poles/${road.axis}/${road.axis === 'z' ? i : j}`).chance(0.5) ? 1 : -1);

// Where the poles of a street stand, as metres along it
function polesOf(plan, road, i, j, look) {
  const count = Math.max(2, Math.round((road.to - road.from) / look.streets.poles.spacing)), { rng } = diceFor(plan, `poles/${road.axis}/${i}/${j}`);
  return Array.from({ length: count }, (_, n) => road.from + (n + 0.5) * (road.to - road.from) / count + (rng() - 0.5) * 3);
}

// The room its cables take, for signs to keep out of (overhead.js)
export function cableRoom(plan, i, j, look) {
  return streetsOf(plan, i, j).filter(r => strung(r.street, look)).map(road => {
    const side = sideOf(plan, road, i, j), at = side * (road.street.halfWidth + FOOT), [p, q] = road.place(0, at - 0.95), [r, s] = road.place(road.length, at + 0.95);
    return { x0: Math.min(p, r), x1: Math.max(p, r), y0: 5.5, y1: 11.2, z0: Math.min(q, s), z1: Math.max(q, s) };
  });
}

export const hasPoles = strung;

// All poles in the streets round block (i, j), from the junction of its piece: {x, z, side,
// near, id}. `side` is the block's, and `near` says that the pole stands on its pavement.
export function polesBeside(plan, i, j, look) {
  const here = plan.junction(i, j);
  return [['-x', i, j, 'z', 1], ['+x', i + 1, j, 'z', -1], ['-z', i, j, 'x', 1], ['+z', i, j + 1, 'x', -1]].flatMap(([side, a, b, axis, towards]) => {
    const road = streetsOf(plan, a, b).find(r => r.axis === axis);
    if (!strung(road.street, look)) return [];
    const there = plan.junction(a, b), which = sideOf(plan, road, a, b);
    return polesOf(plan, road, a, b, look).map((along, n) => { const [x, z] = road.place(along, which * (road.street.halfWidth + FOOT)); return { side, near: which === towards, x: x + there.x - here.x, z: z + there.z - here.z, id: `${axis}/${a}/${b}/${n}` }; });
  });
}

export function polesAndCables(content, plan, road, i, j, look, { lamps: strength = 1 }) {
  const { street, place, axis } = road, side = sideOf(plan, road, i, j), across = side * (street.halfWidth + FOOT), { lamp } = look.streets.poles, own = polesOf(plan, road, i, j, look), { rng, chance } = diceFor(plan, `cables/${axis}/${i}/${j}`);
  const inwards = place(0, -side), turn = axis === 'z' ? 0 : Math.PI / 2; // across the street is local X
  const point = (along, off, y) => { const [x, z] = place(along, across + off); return [x, y, z]; };
  own.forEach((along, n) => {
    const [x, , z] = point(along, 0, 0);
    content.on(x, z, () => {
      content.box(KIND.round, CONCRETE, x, RAISED + HIGH / 2, z, 0.3, HIGH, 0.3);
      content.box(KIND.plain, 0xb8a02a, x, RAISED + 1.1, z, 0.33, 1.1, 0.33);
      content.posts.push({ x, z, w: 0.34 });
      for (const y of [HIGH - 0.5, HIGH - 1.3]) content.box(KIND.metal, 0x777c7d, x, y, z, 1.7, 0.09, 0.09, turn);
      for (const off of [-0.7, 0, 0.7]) { const [a, b, c] = point(along, off, HIGH - 0.36); content.box(KIND.round, 0xb9bcb8, a, b, c, 0.09, 0.22, 0.09); }
      if (n % 2 === 0) for (const off of [-0.42, 0.42]) { const [a, b, c] = point(along, off, 8.3); content.box(KIND.round, 0x8b9290, a, b, c, 0.52, 0.95, 0.52); } // transformers
      if (chance(0.7)) { const [a, b, c] = point(along + 0.28, 0, 4.6); content.box(KIND.enamel, 0x8b9290, a, b, c, 0.42, 0.6, 0.24, turn); }
      // Its lamp, over the edge of the road
      const [hx, , hz] = point(along, -side * 1.5, 0), yaw = Math.atan2(inwards[0], inwards[1]);
      content.bar(KIND.metal, 0x9a9f9f, [x, RAISED + lamp.height - 0.1, z], [hx, RAISED + lamp.height + 0.12, hz], 0.07);
      content.box(KIND.lamp, lamp.colour, hx, RAISED + lamp.height + 0.1, hz, 0.24, 0.07, 0.62, yaw);
      content.lights.push({ x: hx, y: lamp.height - 0.5, z: hz, colour: lamp.colour, power: lamp.power * strength, yaw: 0, wide: true, lamp: true });
    });
  });
  // Cables hang from pole to pole, and over the junction to the first of the next piece.
  const [ni, nj] = axis === 'z' ? [i, j + 1] : [i + 1, j], [nextRoad] = streetsOf(plan, ni, nj).filter(r => r.axis === axis);
  // Something else may cross the junction at that height: then they go underground.
  const blocked = axis === 'x' && [nj, nj - 1].some(k => hasRailway(plan, ni, k, look) || hasViaduct(plan, ni, k, look));
  const points = blocked ? own : [...own, road.length + polesOf(plan, nextRoad, ni, nj, look)[0]];
  const high = (along, y) => y + (content.sloping ? content.heightAt(...place(along, across)) : 0);
  const cable = (a, b, off, y, sag, thick, parts = 4) => {
    for (let k = 0; k < parts; k++) { const [t, u] = [k / parts, (k + 1) / parts], hang = v => y - sag * 4 * v * (1 - v), at = v => { const along = a + (b - a) * v, [x, , z] = point(along, off, 0); return [x, high(a, 0) + (high(b, 0) - high(a, 0)) * v + hang(v), z]; }; content.bar(KIND.dark, BLACK, at(t), at(u), thick); }
  };
  for (let n = 0; n + 1 < points.length; n++) {
    const [a, b] = [points[n], points[n + 1]], long = (b - a) / 30;
    for (const off of [-0.7, 0, 0.7]) cable(a, b, off, HIGH - 0.24, 0.45 * long, 0.035);
    cable(a, b, -0.55, HIGH - 1.25, 0.5 * long, 0.035);
    cable(a, b, 0.2, LOW + 0.9, 0.4 * long, 0.07);
    cable(a, b, -0.2, LOW + 0.55, 0.42 * long, 0.055);
    cable(a, b, 0.05, LOW + 0.2, 0.35 * long, 0.09);
  }
}

// ---- Lines from the poles to the fronts of a block, some of them from over the road ----

const DROPS = 3, CLEAR = 0.14, TRIES = 9; // lines from each pole; metres from other things; ends to try for each

// What a line may not touch by one side of a block, as boxes along the axes
function inTheAir(content, { x0, x1, z0, z1 }) {
  const list = [], add = (x, y, z, w, h, d) => { if (y + h > 5 && y - h < 12 && x + w > x0 && x - w < x1 && z + d > z0 && z - d < z1) list.push({ x0: x - w - CLEAR, x1: x + w + CLEAR, y0: y - h - CLEAR, y1: y + h + CLEAR, z0: z - d - CLEAR, z1: z + d + CLEAR }); };
  const turned = (b, sx, sy, sz, pitch = 0) => {
    const c = Math.abs(Math.cos(b.yaw)), s = Math.abs(Math.sin(b.yaw)), cp = Math.abs(Math.cos(pitch)), sp = Math.abs(Math.sin(pitch)), deep = cp * sz + sp * sy;
    add(b.x, b.y, b.z, (c * sx + s * deep) / 2, (cp * sy + sp * sz) / 2, (s * sx + c * deep) / 2);
  };
  for (const s of content.signs) turned(s, s.w, s.h, s.d);
  for (const b of content.boxes) if (!(b.kind === KIND.dark && b.colour === BLACK)) turned(b, b.sx, b.sy, b.sz, b.pitch);
  for (const t of content.trees) add(t.x, (t.y ?? 0) + 4.2 * t.size, t.z, 2.5 * t.size, 2 * t.size, 2.5 * t.size);
  return list;
}

// Whether a straight line from a to b passes through a box, or comes within `near` of the thing
// that inTheAir drew it round
function meets(a, b, o, near = CLEAR) {
  let from = 0, to = 1;
  for (const [k, low, high] of [[0, o.x0, o.x1], [1, o.y0, o.y1], [2, o.z0, o.z1]]) {
    const d = b[k] - a[k], less = CLEAR - near;
    if (Math.abs(d) < 1e-9) { if (a[k] < low + less || a[k] > high - less) return false; continue; }
    const p = (low + less - a[k]) / d, q = (high - less - a[k]) / d;
    from = Math.max(from, Math.min(p, q)); to = Math.min(to, Math.max(p, q));
    if (from > to) return false;
  }
  return true;
}

// Each line looks for a place on a wall that it can reach with nothing in between; if
// there is none, it isn't there. This comes after everything else by the block's streets.
export function* houseLines(content, plan, i, j, look, sites) {
  const poles = polesBeside(plan, i, j, look), { heightAt } = content;
  for (const side of new Set(poles.map(p => p.side))) {
    const fronts = sites.filter(s => s.side === side && !s.hidden && !s.arch && !s.cut), own = poles.filter(p => p.side === side);
    if (!fronts.length) continue;
    const { frame } = fronts[0], nx = Math.sin(frame.yaw), nz = Math.cos(frame.yaw), [ox, , oz] = frame.at(0, 0);
    const ends = [frame.at(0, -0.1), frame.at(frame.length, 24)], air = inTheAir(content, { x0: Math.min(ends[0][0], ends[1][0]) - 2, x1: Math.max(ends[0][0], ends[1][0]) + 2, z0: Math.min(ends[0][2], ends[1][2]) - 2, z1: Math.max(ends[0][2], ends[1][2]) + 2 });
    yield;
    for (const pole of own) for (let k = 0; k < DROPS; k++) {
      const { chance, rng } = diceFor(plan, `line/${pole.id}/${k}`);
      if (chance(0.6) === pole.near) continue; // goes to the other side
      const parts = pole.near ? 1 : 4, start = [pole.x, heightAt(pole.x, pole.z) + (k === 0 ? HIGH - 1.4 : LOW + 1.2), pole.z], about = (pole.x - ox) * nz - (pole.z - oz) * nx;
      for (let t = 0; t < TRIES; t++) {
        const s = about + (rng() - 0.5) * 18, y = 6.6 + rng() * 3, front = fronts.find(f => s > f.from + 0.3 && s < f.to - 0.3);
        if (!front || y > front.top - 0.4 || (front.stairs && s > front.stairs.from - 0.3 && s < front.stairs.to + 0.3)) continue;
        const [ex, , ez] = frame.at(s, (front.over ?? 0) + 0.02), end = [ex, (front.lift ?? 0) + y, ez];
        const at = v => [start[0] + (end[0] - start[0]) * v, start[1] + (end[1] - start[1]) * v - 1.4 * v * (1 - v) * (pole.near ? 0.2 : 1), start[2] + (end[2] - start[2]) * v];
        const line = Array.from({ length: parts }, (_, n) => [at(n / parts), at((n + 1) / parts)]);
        // It may touch what is on its own pole. Close to the wall where it ends it may come near
        // things, but not run into them.
        const long = Math.hypot(end[0] - start[0], end[2] - start[2]), free = Math.min(0.4, 1 / long), last = 1 - 0.25 / long;
        const checked = line.map(([a, b], n) => [n ? a : at(free), n === parts - 1 ? at(last) : b]);
        if (air.some(o => checked.some(([a, b]) => meets(a, b, o)) || meets(at(last), end, o, 0))) continue;
        for (const [a, b] of line) content.bar(KIND.dark, BLACK, a, b, 0.028);
        break;
      }
    }
    yield;
  }
}
