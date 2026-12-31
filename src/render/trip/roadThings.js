// What people have put along one road, and where: rails, posts, signs, wires, bridges,
// tunnels, farms, a petrol station, viewpoints and crossings for animals. No three in here.
//
// It is built in stretches of LONG metres. stretch() is a generator that ends in
// { points, index, low, high }, for roadside.js to draw, and `solids`, for the car to run into.
//
// Rails, and the level ground of lay-bys and forecourts, are worked out for the whole road first (survey),
// as the car needs them too.

import { makeRng } from '../../drive/rng.js';
import { at, beside, halfWidth, mouthOf, WALL, widestIn } from '../../drive/tripPlaces.js';
import { REACH } from '../../drive/tripPlan.js';
import { boxAt } from '../../game/hits.js';
import { createKit, KIND } from './kit.js';
import { SHEET, SIGNS, TOWNS } from './signList.js';

export const LONG = 256;
const STEP = 4, FALLS = 2.4, OUT = 9;   // metres between looks for a rail; how far the land falls, and how far out, where there is one
const RAIL = 0.85, POST = 0.55;         // metres outside the road's edge
const EVERY = 50;                       // metres from one reflector post to the next
const EDGE = -0.035;                    // the deck beside the road: just under it, for it goes on below its edge
const DECK = 0.9;                       // metres of concrete under a bridge
const VAULT = 6.6;                      // metres to the top of a tunnel, or of the way under a crossing
const GREY = 0x9c9a93, STEEL = 0xa9adaf, WOOD = 0x6b5138, OLD = 0x8a7f6f, WHITE = 0xe6e3da;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), smooth = t => { const u = clamp(t, 0, 1); return u * u * (3 - 2 * u); };

const WALK = 0.24;                      // metres that the walkway in a tunnel is above the road
const LAMPS = 12;                       // metres from one lamp in a tunnel to the next
export const DAYLIGHT = 9;              // metres into a tunnel at which a third of the daylight is left
export const HEAD = 10, WINGS = 11, CONCRETE = 0xaeaca5; // metres that the block round a mouth is thick, and goes on beyond the road's edge

// Half the width a roof over the road has to leave free
export const widest = (road, roof) => widestIn(road, roof, { from: roof.from ?? roof.s - DEEP, to: roof.to ?? roof.s + DEEP });
export { mouthOf };

// A crossing for animals: metres along the road that its arch covers either way, and that its banks take to come
// down; metres to the side; and how high its top is above the road
export const DEEP = 18;
const RAMP = 18, SPREAD = 44, PEAK = VAULT + 1.4, wingOf = half => mouthOf(half) + 1.1;
// The top of its earth, `l` metres left of the road and `f` along it from the middle, where the land is at
// `g`, all from the road's own height
export function crossingAt(half, l, f, g) {
  const wing = wingOf(half), share = (1 - smooth((Math.abs(l) - wing - 5) / (SPREAD - wing - 5))) * (1 - smooth((Math.abs(f) - DEEP) / RAMP));
  return g - 0.6 + (PEAK - g + 0.6) * share;
}
// The same for a place near a road, or null off it
export function moundAt({ road, s, left }, g) {
  for (const p of road.places) {
    if (p.kind !== 'wildlifeCrossing' || Math.abs(s - p.s) > DEEP + RAMP || Math.abs(left) > SPREAD) continue;
    const half = widest(road, p);
    if (Math.abs(left) < wingOf(half) + 0.6 && Math.abs(s - p.s) > DEEP - 1) return null;
    const { y } = at(road, p.s);
    return y + crossingAt(half, left, s - p.s, g - y);
  }
  return null;
}
// How much of the daylight a road's own roof keeps out there: 0, 0.7 under a crossing, 1 in a tunnel
export const roofed = (road, s) => (road.tunnels.some(t => s > t.from && s < t.to) ? 1 : road.places.some(p => p.kind === 'wildlifeCrossing' && Math.abs(p.s - s) < DEEP) ? 0.7 : 0);

// Lay-bys and forecourts: from and to along the road, and metres wide
const WIDTHS = { viewpoint: [42, 8.5], petrol: [30, 33] };
export const padsOf = road => road.places.filter(p => WIDTHS[p.kind]).map(({ kind, s, side }) => { const [long, wide] = WIDTHS[kind]; return { kind, s, side, from: s - long, to: s + long, wide }; });

// ---- What the whole road needs to know ----
// land: groundAt and heightAt. source: water(x, z, y).
export function* survey(road, land, source) {
  const rails = [], pads = padsOf(road), ends = REACH + 40, last = road.length - ends, within = (list, s, more) => list.some(({ from, to }) => s > from - more && s < to + more);
  for (const side of [1, -1]) {
    let run = null;
    for (let s = ends; s <= last; s += STEP) {
      const edge = halfWidth(road, s, side), p = beside(road, s, side * (edge + OUT)), q = beside(road, s, side * (edge + 5)), low = Math.min(land.groundAt(p.x, p.z), land.groundAt(q.x, q.z) + 1);
      const steep = p.y - low > FALLS || source.water(p.x, p.z, low) < 0.4, over = within(road.bridges, s, 26);
      const no = within(road.tunnels, s, 0) || pads.some(d => d.side === side && s > d.from - 12 && s < d.to + 12) || road.places.some(c => c.kind === 'wildlifeCrossing' && Math.abs(c.s - s) < DEEP + RAMP + 4);
      if ((steep || over) && !no) { if (run && s - run.to <= 40) run.to = s; else { if (run) rails.push(run); run = { side, from: s, to: s }; } }
      else if (no && run) { rails.push(run); run = null; }
      if (Math.round(s / STEP) % 12 === 0) yield;
    }
    if (run) rails.push(run);
  }
  return { rails: rails.filter(r => r.to - r.from > 15).map(r => ({ ...r, from: r.from - 8, to: r.to + 8 })), pads };
}

// Height of a lay-by or forecourt at a place `left` of the road, or null. more: metres round it that count too
export function padAt(road, pads, s, left, more = 0) {
  for (const { side, from, to, wide } of pads) {
    const out = left * side - halfWidth(road, s, side);
    if (s < from - more || s > to + more || out < -0.5) continue;
    const share = smooth(Math.min(s - from, to - s) / 14);
    if (out < wide * share + more) return at(road, s).y - Math.max(0, out) * 0.012;
  }
  return null;
}
export const railLine = (road, { side, from, to }, a, b) => {
  const line = [];
  for (let s = Math.max(a, from); ; s = Math.min(b, to, s + STEP)) { line.push({ s, ...beside(road, s, side * (halfWidth(road, s, side) + RAIL)) }); if (s >= Math.min(b, to)) return line; }
};

export const stretchesOf = road => Array.from({ length: Math.ceil((road.length - 2 * REACH) / LONG) }, (_, n) => {
  const from = REACH + n * LONG, to = Math.min(road.length - REACH, from + LONG), p = at(road, (from + to) / 2);
  return { key: `${road.id}|${n}`, road, from, to, x: p.x, y: p.y, z: p.z };
});

export function* stretch({ road, from, to, x, y, z }, { rails, pads }, land, seed) {
  const kit = createKit(x, y, z), solids = [], rng = makeRng(`${seed}/${road.id}/things/${Math.round(from)}`), here = s => s >= from && s < to, ground = (px, pz) => land.groundAt(px, pz);
  const off = (s, side, out) => { const p = beside(road, s, side * (halfWidth(road, s, side) + out)); return { ...p, s, g: ground(p.x, p.z) }; };
  const solid = (px, pz, heading, wide, long) => solids.push(boxAt(px, pz, heading, wide, long));
  const railed = (s, side) => rails.some(r => r.side === side && s > r.from - 1 && s < r.to + 1), covered = s => road.tunnels.some(t => s > t.from - 2 && s < t.to + 2) || road.places.some(p => p.kind === 'wildlifeCrossing' && Math.abs(p.s - s) < DEEP + 6);
  const padded = (s, side) => pads.some(p => p.side === side && s > p.from && s < p.to), bridged = s => road.bridges.some(b => s > b.from && s < b.to);

  // ---- Rails: a band of steel with two folds, on wooden posts ----
  for (const rail of rails) {
    if (rail.to < from || rail.from > to) continue;
    const line = railLine(road, rail, from, to), { side } = rail;
    // The ends bend down and away.
    for (const p of line) { const near = Math.min(p.s - rail.from, rail.to - p.s), end = 1 - smooth(near / 8); p.y -= end * 0.55; p.x += Math.cos(p.heading) * side * end * 0.6; p.z -= Math.sin(p.heading) * side * end * 0.6; }
    const s = -side, shape = [[0, 0.43], [0.05 * s, 0.48], [0.05 * s, 0.53], [0, 0.58], [0.05 * s, 0.63], [0.05 * s, 0.68], [0, 0.73]];
    kit.along(line, side > 0 ? shape : [...shape].reverse(), STEEL, KIND.metal);
    for (let n = 0; n < line.length - 1; n++) {
      const p = line[n], q = line[n + 1], f = kit.frame(p.x, p.y, p.z, p.heading);
      f.box([side * 0.1 - 0.08, -0.9, -0.09], [side * 0.1 + 0.08, 0.74, 0.09], bridged(p.s) ? GREY : WOOD, bridged(p.s) ? KIND.concrete : 0);
      if (Math.round(p.s / STEP) % 4 === 0) for (const face of [1, -1]) f.flat([[s * 0.08 - 0.05, 0.75, face * 0.01], [s * 0.08 + 0.05, 0.75, face * 0.01], [s * 0.08 + 0.05, 0.85, face * 0.01], [s * 0.08 - 0.05, 0.85, face * 0.01]], [0, 0, face], (face > 0) === (side < 0) ? 0xe8e8e8 : 0xe8a020, KIND.reflector);
      solid((p.x + q.x) / 2, (p.z + q.z) / 2, p.heading, 0.24, STEP + 0.05);
    }
    yield;
  }

  // ---- Reflector posts ----
  for (let s = Math.ceil(from / EVERY) * EVERY; s < to; s += EVERY) for (const side of [1, -1]) {
    if (railed(s, side) || covered(s) || padded(s, side)) continue;
    const p = off(s, side, POST), f = kit.frame(p.x, p.g - 0.1, p.z, p.heading);
    f.box([-0.05, 0, -0.02], [0.05, 1.12, 0.02], 0xd8d8d2);
    f.box([-0.052, 0.82, -0.022], [0.052, 1.0, 0.022], 0x1b1b1b, 0, 'ud');
    for (const face of [1, -1]) f.flat([[-0.035, 0.86, face * 0.028], [0.035, 0.86, face * 0.028], [0.035, 0.97, face * 0.028], [-0.035, 0.97, face * 0.028]], [0, 0, face], (face > 0) === (side < 0) ? 0xf0f0f0 : 0xf0a020, KIND.reflector);
  }
  yield;

  // ---- Signs. way: 1 for those who drive along the road's metres, -1 for the others ----
  function sign(name, s, way, out = 2.4, foot = 1.9, legs = null) {
    if (!here(s) || s < REACH + 30 || s > road.length - REACH - 30) return;
    const side = -way;
    if (covered(s) || bridged(s)) return;
    const { size: [w, h], at: [px, py, pw, ph], shape } = SIGNS[name], p = off(s, side, out + w / 2), f = kit.frame(p.x, Math.max(p.g, p.y - 1.4), p.z, p.heading), down = p.g - Math.max(p.g, p.y - 1.4) - 0.3, near = -way * 0.05;
    const u = [px / SHEET.width, (px + pw) / SHEET.width], v = [py / SHEET.height, (py + ph) / SHEET.height], um = (u[0] + u[1]) / 2, vm = (v[0] + v[1]) / 2, l = way; // the reader's left is ours when he drives our way
    for (const [face, kind] of [[near, KIND.sign], [near + way * 0.02, KIND.metal]]) {
      const n = [0, 0, kind === KIND.sign ? -way : way], c = foot + h / 2;
      if (shape === 'diamond') f.flat([[l * w * 0.63, c, face], [0, c - h * 0.63, face], [-l * w * 0.63, c, face], [0, c + h * 0.63, face]], n, STEEL, kind, [[um - (u[1] - u[0]) * 0.5, vm], [um, vm + (v[1] - v[0]) * 0.5], [um + (u[1] - u[0]) * 0.5, vm], [um, vm - (v[1] - v[0]) * 0.5]]);
      else f.flat([[l * w / 2, foot, face], [-l * w / 2, foot, face], [-l * w / 2, foot + h, face], [l * w / 2, foot + h, face]], n, STEEL, kind, [[u[0], v[1]], [u[1], v[1]], [u[1], v[0]], [u[0], v[0]]]);
    }
    for (const x0 of legs ?? (w > 2 ? [-w * 0.32, w * 0.32] : [0])) { f.box([x0 - 0.05, down, -0.04], [x0 + 0.05, foot + h * 0.9, 0.04], w > 2 ? WOOD : 0x8f9496, w > 2 ? 0 : KIND.metal); const q = f.at(x0, 0, 0); solid(q[0], q[2], p.heading, 0.2, 0.2); }
  }
  const { length } = road, ends = [[1, 0], [-1, length]], pick = n => `towns${(Math.floor(makeRng(`${seed}/${road.id}`)() * TOWNS) + n) % TOWNS}`;
  ends.forEach(([way, start], n) => {
    sign('limit110', start + way * (REACH + 110), way);
    sign(pick(n * 3), start + way * (REACH + 190), way, 3);
    if ((road.id.length + n) % 3 === 0) sign('park', start + way * (REACH + 420), way, 3.5, 1);
  });
  for (const p of road.places) for (const way of [1, -1]) {
    if (p.kind === 'viewpoint') sign('view', p.s - way * 400, way, 3);
    if (p.kind === 'petrol') sign('petrol', p.s - way * 500, way, 3);
    if (p.kind === 'wildlifeCrossing') sign('stag', p.s - way * 900, way);
  }
  // Bends: a warning before one that is tight, and chevrons round its outside
  for (const way of [1, -1]) {
    let warned = -1e9;
    for (let s = way > 0 ? REACH + 200 : length - REACH - 200; s > REACH && s < length - REACH; s += way * 20) {
      const bend = at(road, s).curvature * way;
      if (Math.abs(bend) < 1 / 390) continue;
      if (Math.abs(s - warned) > 420) { sign(bend > 0 ? 'left' : 'right', s - way * 170, way); if (Math.abs(bend) > 1 / 330) sign('limit90', s - way * 230, way); }
      warned = s;
    }
  }
  for (let s = Math.ceil(from / 30) * 30; s < to; s += 30) {
    const bend = at(road, s).curvature;
    if (Math.abs(bend) < 1 / 320 || bridged(s) || s < REACH + 60 || s > length - REACH - 60) continue;
    const out = bend > 0 ? -1 : 1, way = -out; // the outside of the bend is on their right for those who bend left
    if (!padded(s, out)) sign(bend * way > 0 ? 'chevronLeft' : 'chevronRight', s, way, 1.5, 1.1);
  }
  yield;

  // ---- Fallen trunks at the edge of the wood ----
  for (let s = from + 20 + 60 * rng(); s < to; s += 35 + 110 * rng()) {
    const side = rng() < 0.5 ? 1 : -1, out = 13 + 14 * rng(), long = 5 + 9 * rng(), turn = rng() * Math.PI, thick = 0.14 + 0.1 * rng(), p = off(s, side, out);
    if (covered(s) || padded(s, side) || bridged(s) || land.treesAt(p.x, p.z) < 0.3) continue;
    const q = { x: p.x + Math.sin(turn) * long, z: p.z + Math.cos(turn) * long }, y = [ground(p.x, p.z), ground(q.x, q.z)], ring = [];
    for (const [c, r, h] of [[p, thick, y[0]], [q, thick * 0.4, y[1]]]) ring.push(Array.from({ length: 7 }, (_, k) => { const t = k / 6 * 2 * Math.PI, u = Math.cos(t) * r; return [[c.x + u * Math.cos(turn), h + thick * 0.8 + Math.sin(t) * r, c.z - u * Math.sin(turn)], [Math.cos(t) * Math.cos(turn), Math.sin(t), -Math.cos(t) * Math.sin(turn)]]; }));
    for (let k = 0; k < 6; k++) kit.quad([ring[0][k][0], ring[0][k + 1][0], ring[1][k + 1][0], ring[1][k][0]], [ring[0][k][1], ring[0][k + 1][1], ring[1][k + 1][1], ring[1][k][1]], 0x7d7264);
    for (let k = 0; k < 7; k++) { const t = 0.3 + 0.65 * rng(), x0 = p.x + (q.x - p.x) * t, z0 = p.z + (q.z - p.z) * t, y0 = y[0] + (y[1] - y[0]) * t + thick, a = rng() * 6.28, l = 0.4 + rng(), e = [x0 + Math.sin(a) * l, y0 + 0.3 + 0.7 * rng(), z0 + Math.cos(a) * l]; kit.triangle([[x0 - 0.04, y0, z0], [x0 + 0.04, y0, z0], e], [0, 1, 0], 0x6f665a); }
    solid((p.x + q.x) / 2, (p.z + q.z) / 2, turn, 0.5, long);
  }
  yield;

  // ---- Wires on poles, along some roads ----
  const chosen = makeRng(`${seed}/${road.id}/wires`), wired = chosen() < 0.55, on = road.lakes.length ? -road.lakes[0].side : chosen() < 0.5 ? 1 : -1, GAP = 52;
  if (wired) {
    const pole = n => {
      const s = REACH + 150 + n * GAP;
      if (s > length - REACH - 150 || covered(s) || pads.some(d => d.side === on && s > d.from - 8 && s < d.to + 8)) return null;
      const p = off(s, on, 7.2);
      return p.g < p.y - 9 || bridged(s) ? null : p;
    };
    for (let n = Math.max(0, Math.ceil((from - REACH - 150) / GAP)); REACH + 150 + n * GAP < to; n++) {
      const p = pole(n), q = pole(n + 1), f = p && kit.frame(p.x, p.g, p.z, p.heading), high = 9.4;
      if (!p) continue;
      f.pole(0, 0, -0.5, high + 0.7, 0.16, 0.11, 0x5d5247);
      f.box([-1.15, high, -0.06], [1.15, high + 0.12, 0.06], 0x6a5845, 0, '');
      solid(p.x, p.z, p.heading, 0.36, 0.36);
      const g = q && kit.frame(q.x, q.g, q.z, q.heading);
      for (const l of [-1.05, 0, 1.05]) {
        f.pole(l, 0, high + 0.1, high + 0.3, 0.045, 0.045, 0x8fa39a, KIND.metal, 5);
        if (q) kit.wire(f.at(l, high + 0.3, 0), g.at(l, high + 0.3, 0), 0.75, 0.011, 0x1c1d1f);
      }
    }
  }
  yield;

  // ---- Bridges: a deck on beams and piers, with a kerb ----
  const lineOf = (a, b, step = 8) => { const line = []; for (let s = a; ; s = Math.min(b, s + step)) { line.push({ s, ...at(road, s) }); if (s >= b) return line; } };
  for (const bridge of road.bridges) {
    const a = Math.max(from, bridge.from - 0.2), b = Math.min(to, bridge.to + 0.2);
    if (a >= b) continue;
    const half = widest(road, bridge) + 1.5, line = lineOf(a, b), lane = Math.min(...line.flatMap(({ s }) => [halfWidth(road, s, 1), halfWidth(road, s, -1)])) - 0.6;
    for (const side of [1, -1]) {
      const turned = shape => { const own = shape.map(([l, u]) => [l * side, u]); return side > 0 ? own.reverse() : own; };
      kit.along(line, turned([[half, -DECK], [half, 0.3], [half - 0.35, 0.3], [half - 0.35, EDGE], [lane, EDGE]]), GREY, KIND.concrete);
      // The kerb follows the road's edge, which moves out where there is another lane.
      const edge = line.map(({ s, heading }) => ({ s, ...beside(road, s, halfWidth(road, s, side) * side), y: at(road, s).y, heading }));
      kit.along(edge, turned([[0.12, EDGE - 0.02], [0.12, 0.17], [-0.2, 0.17], [-0.24, 0.13], [-0.26, -0.1]]), 0xb4b2ab, KIND.concrete);
    }
    // Walls beside its ends hold up the bank of the road.
    for (const [end, way] of [[bridge.from, 1], [bridge.to, -1]]) {
      if (!here(end)) continue;
      for (const side of [1, -1]) {
        const p = at(road, end), f = kit.frame(p.x, p.y, p.z, p.heading), spots = Array.from({ length: 8 }, (_, n) => {
          const l = (half - 0.4 + n * 3.4) * side, before = beside(road, end - 0.6 * way, l), after = beside(road, end + 3 * way, l);
          return { l, top: Math.min(0.3, ground(before.x, before.z) - p.y + 0.18), foot: ground(after.x, after.z) - p.y - 1.5 };
        });
        for (let n = 0; n < spots.length - 1; n++) {
          const [q, r] = [spots[n], spots[n + 1]], z = 0.12 * way, back = -0.35 * way;
          if (q.top - q.foot < 1.9 && r.top - r.foot < 1.9) continue;
          f.flat([[q.l, q.foot, z], [r.l, r.foot, z], [r.l, r.top, z], [q.l, q.top, z]], [0, 0, way], GREY, KIND.concrete);
          f.flat([[q.l, q.top, z], [r.l, r.top, z], [r.l, r.top, back], [q.l, q.top, back]], [0, 1, 0], GREY, KIND.concrete);
        }
      }
    }
    kit.along(line, [[half, -DECK], [half - 0.9, -DECK], [half - 0.95, -DECK - 1.2], [half - 1.7, -DECK - 1.2], [half - 1.75, -DECK], [0.5, -DECK], [0.45, -DECK - 1.2], [-0.45, -DECK - 1.2], [-0.5, -DECK], [1.75 - half, -DECK], [1.7 - half, -DECK - 1.2], [0.95 - half, -DECK - 1.2], [0.9 - half, -DECK], [-half, -DECK]].reverse(), 0x7f7d77, KIND.concrete, 0.5);
    const spans = Math.max(1, Math.round((bridge.to - bridge.from) / 34));
    for (let n = 0; n <= spans; n++) {
      const s = bridge.from + (bridge.to - bridge.from) * n / spans;
      if (!here(s)) continue;
      const p = at(road, s), f = kit.frame(p.x, p.y, p.z, p.heading), g = ground(p.x, p.z) - p.y - 1.5;
      f.box([-half + 0.6, -DECK - 2.1, -0.75], [half - 0.6, -DECK - 1.2, 0.75], GREY, KIND.concrete, '');
      if (n === 0 || n === spans) f.box([-half + 0.4, Math.min(g, -4), -0.6], [half - 0.4, -DECK, 0.6], GREY, KIND.concrete);
      else for (const l of [-half * 0.55, half * 0.55]) f.pole(l, 0, g, -DECK - 2, 0.62, 0.62, GREY, KIND.concrete, 10);
    }
    yield;
  }

  // ---- Tunnels ----
  const vault = (half, high, count = 12) => Array.from({ length: count + 1 }, (_, n) => { const t = Math.PI * n / count; return [Math.cos(t) * half, high * 0.42 + Math.sin(t) * high * 0.58]; });
  const inside = (half, count) => { const arch = vault(mouthOf(half), VAULT, count); return [[mouthOf(half), -0.3], ...arch, [-mouthOf(half), -0.3]].reverse(); };
  // The end of a tunnel: a block of concrete against the hill, with a collar round the arch
  function portal(f, half, way) {
    const wide = half + WINGS, m = mouthOf(half), top = l => VAULT + 2.4 - Math.max(0, Math.abs(l) - half - 3) * 0.2, arch = [[m, -0.3], ...vault(m, VAULT, 20), [-m, -0.3]];
    const wall = (list, n) => f.flat(list.map(([l, u, z]) => [l, u, z * way]), n, CONCRETE, KIND.portal, list.map(([l, u]) => [l, Math.max(0, top(l) - u)]));
    for (let k = 0; k < arch.length - 1; k++) { const [a, b] = [arch[k], arch[k + 1]]; if (Math.abs(a[0] - b[0]) > 1e-3) wall([[a[0], a[1], 0], [b[0], b[1], 0], [b[0], top(b[0]), 0], [a[0], top(a[0]), 0]], [0, 0, way]); }
    const steps = [m, half + 3, half + 7, wide];
    for (const side of [1, -1]) {
      for (let k = 0; k < steps.length - 1; k++) { const [a, b] = [steps[k] * side, steps[k + 1] * side]; wall([[a, -4, 0], [b, -4, 0], [b, top(b), 0], [a, top(a), 0]], [0, 0, way]); }
      wall([[wide * side, -4, 0], [wide * side, -4, -HEAD], [wide * side, top(wide), -HEAD], [wide * side, top(wide), 0]], [side, 0, 0]);
    }
    // Its lid, with a rim that stands out over the front
    const across = [-wide, -half - 7, -half - 3, half + 3, half + 7, wide];
    for (let k = 0; k < across.length - 1; k++) {
      const [a, b] = [across[k], across[k + 1]], [u, v] = [top(a), top(b)], rim = 0.28 * way;
      f.flat([[a, u + 0.3, rim], [b, v + 0.3, rim], [b, v + 0.3, -HEAD * way], [a, u + 0.3, -HEAD * way]], [0, 1, 0], CONCRETE, KIND.concrete);
      f.flat([[a, u - 0.25, rim], [b, v - 0.25, rim], [b, v + 0.3, rim], [a, u + 0.3, rim]], [0, 0, way], 0xbcbab3, KIND.concrete);
      f.flat([[a, u - 0.25, rim], [b, v - 0.25, rim], [b, v - 0.25, 0], [a, u - 0.25, 0]], [0, -1, 0], CONCRETE, KIND.concrete);
    }
    const outer = [[m + 0.55, -0.3], ...vault(m + 0.55, VAULT + 0.6, 20), [-m - 0.55, -0.3]], out = 0.3 * way;
    for (let k = 0; k < arch.length - 1; k++) {
      const [a, b, c, d] = [arch[k], arch[k + 1], outer[k + 1], outer[k]], n = [(a[0] + b[0]) / 2 / m, k === 0 || k === arch.length - 2 ? 0 : (a[1] + b[1]) / 2 / VAULT - 0.42, 0];
      f.flat([[...a, out], [...b, out], [...c, out], [...d, out]], [0, 0, way], 0xbcbab3, KIND.concrete);
      f.flat([[...d, out], [...c, out], [...c, 0], [...d, 0]], n, CONCRETE, KIND.concrete);
      f.flat([[...a, out], [...b, out], [...b, 0], [...a, 0]], n.map(v => -v), CONCRETE, KIND.concrete);
    }
  }
  // A wall round a mouth. top(l): how high it goes at l metres to the left; way: which way it faces along the road
  function face(f, half, way, top, wide, hex) {
    const n = [0, 0, way], arch = [[mouthOf(half), -0.3], ...vault(mouthOf(half), VAULT), [-mouthOf(half), -0.3]];
    for (let k = 0; k < arch.length - 1; k++) {
      const [a, b] = [arch[k], arch[k + 1]];
      if (Math.abs(a[0] - b[0]) > 1e-3) f.flat([[a[0], a[1], 0], [b[0], b[1], 0], [b[0], top(b[0]), 0], [a[0], top(a[0]), 0]], n, hex, KIND.stone);
    }
    for (const side of [1, -1]) for (let k = 0; k < 6; k++) {
      const l0 = side * (mouthOf(half) + (wide - mouthOf(half)) * k / 6), l1 = side * (mouthOf(half) + (wide - mouthOf(half)) * (k + 1) / 6);
      f.flat([[l0, -4, 0], [l1, -4, 0], [l1, top(l1), 0], [l0, top(l0), 0]], n, hex, KIND.stone);
      f.flat([[l0, top(l0), 0], [l1, top(l1), 0], [l1, top(l1) + 0.02, -way * 0.7], [l0, top(l0) + 0.02, -way * 0.7]], [0, 1, 0], GREY, KIND.concrete);
    }
  }
  for (const tunnel of road.tunnels) {
    const a = Math.max(from, tunnel.from), b = Math.min(to, tunnel.to), half = widest(road, tunnel);
    if (a < b) {
      const line = lineOf(a, b, 6).map(p => ({ ...p, open: 0.55 * Math.exp(-Math.min(p.s - tunnel.from, tunnel.to - p.s) / DAYLIGHT) }));
      kit.along(line, inside(half, 20), 0xb9b7b0, KIND.tunnel, 0, true);
      for (const side of [1, -1]) {
        const step0 = [[side * (half - 0.05), -0.2], [side * (half - 0.05), WALK], [side * (half + 0.12), WALK], [side * (mouthOf(half) + 0.1), WALK]];
        kit.along(line, side > 0 ? step0 : [...step0].reverse(), 0xaeaca5, KIND.tunnel, 0);
        // Where the road is narrower than the tunnel, its bed goes on to the kerb.
        for (let n = 0; n < line.length - 1; n++) {
          const [p, q] = [line[n], line[n + 1]], [e, g] = [halfWidth(road, p.s, side), halfWidth(road, q.s, side)];
          if (Math.min(e, g) > half - 0.1) continue;
          const spot = ({ x, y, z, heading }, l) => [x + Math.cos(heading) * l * side, y - 0.01, z - Math.sin(heading) * l * side], c = [spot(p, e - 0.1), spot(p, half), spot(q, half), spot(q, g - 0.1)];
          kit.quad(side > 0 ? c : c.reverse(), [0, 1, 0], 0x55534f, KIND.tunnel);
        }
      }
      for (let s = Math.ceil(a / LAMPS) * LAMPS; s < b; s += LAMPS) for (const side of [1, -1]) {
        const p = beside(road, s, side * mouthOf(half) * 0.68), f = kit.frame(p.x, p.y + 5.55, p.z, p.heading);
        f.box([-0.17, -0.02, -0.75], [0.17, 0.2, 0.75], 0x55585a, KIND.metal, 'd');
        f.flat([[-0.13, -0.03, -0.7], [0.13, -0.03, -0.7], [0.13, -0.03, 0.7], [-0.13, -0.03, 0.7]], [0, -1, 0], 0xffe9cd, KIND.strip);
      }
      for (const side of [1, -1]) for (const p of lineOf(a, b, 6).slice(0, -1)) { const s = Math.min(b, p.s + 6), q = beside(road, (p.s + s) / 2, side * (mouthOf(half) - 0.1 + WALL / 2)); solid(q.x, q.z, q.heading, WALL, s - p.s + 0.4); }
    }
    for (const [s, way] of [[tunnel.from, -1], [tunnel.to, 1]]) if (here(s)) {
      const p = at(road, s), m = mouthOf(half) - 0.1;
      portal(kit.frame(p.x, p.y, p.z, p.heading), half, way);
      for (const side of [1, -1]) { const q = beside(road, s - way * 0.6, side * (m + half + WINGS) / 2); solid(q.x, q.z, q.heading, half + WINGS - m, 1.2); }
    }
    yield;
  }

  // ---- A green bridge for animals: a short wall round the arch, and earth on either side and on top ----
  for (const place of road.places) {
    if (place.kind !== 'wildlifeCrossing' || !here(place.s)) continue;
    const half = widest(road, place), wing = wingOf(half), end = DEEP + RAMP;
    const spot = (l, f, more = 0) => { const p = beside(road, place.s + f, l); return [p.x, p.y + crossingAt(half, l, f, ground(p.x, p.z) - p.y) + more, p.z]; };
    kit.along(lineOf(place.s - DEEP, place.s + DEEP, 5), inside(half), 0x99958b, KIND.concrete, 0.3);
    for (const way of [1, -1]) {
      const p = at(road, place.s + way * DEEP);
      face(kit.frame(p.x, p.y, p.z, p.heading), half, way, () => PEAK + 0.45, wing + 0.35, 0xa39c8e);
      // Walls that hold the banks back from the road, lower and lower
      for (const side of [1, -1]) for (let n = 0; n < 5; n++) {
        const [f0, f1] = [n, n + 1].map(k => way * (DEEP + RAMP * 0.9 * k / 5)), a = spot(side * wing, f0, 0.35), b = spot(side * wing, f1, 0.35), low = c => [c[0], p.y - 2, c[2]], h = p.heading;
        if (a[1] < p.y + 0.3) continue;
        const c = spot(side * (wing + 0.45), f0, 0.35), d = spot(side * (wing + 0.45), f1, 0.35);
        c[1] = a[1]; d[1] = b[1];
        kit.quad([low(a), low(b), b, a], [-side * Math.cos(h), 0, side * Math.sin(h)], 0xa39c8e, KIND.stone);
        kit.quad([a, b, d, c], [0, 1, 0], GREY, KIND.concrete);
      }
    }
    yield;
    const bump = makeRng(`${seed}/${road.id}/crossing`), ls = [], fs = [];
    for (let l = -SPREAD; l <= -wing; l += (SPREAD - wing) / 11 - 1e-6) ls.push(l);
    ls.push(-wing, -wing / 2, 0, wing / 2, wing);
    for (const l of ls.slice(0, 11).reverse()) ls.push(-l);
    for (let f = -end; f <= end + 0.1; f += 4) fs.push(f);
    const rim = fs.map(f => Math.abs(Math.abs(f) - DEEP) < 2 ? Math.sign(f) * DEEP : f);
    const rows = rim.map(f => ls.map(l => { const edge = Math.abs(Math.abs(l) - wing) < 0.1; return spot(l, f, edge || Math.abs(f) >= end - 1 || Math.abs(l) >= SPREAD - 1 ? 0 : 0.7 * bump()); }));
    const lean = (r, c) => { const p = rows[r][Math.max(0, c - 1)], q = rows[r][Math.min(ls.length - 1, c + 1)], g = rows[Math.max(0, r - 1)][c], h = rows[Math.min(rows.length - 1, r + 1)][c], u = q.map((v, k) => v - p[k]), w = h.map((v, k) => v - g[k]); const n = [w[1] * u[2] - w[2] * u[1], w[2] * u[0] - w[0] * u[2], w[0] * u[1] - w[1] * u[0]], d = Math.hypot(...n) * Math.sign(n[1]) || 1; return n.map(v => v / d); };
    for (let r = 0; r < rows.length - 1; r++) for (let c = 0; c < ls.length - 1; c++) {
      if (Math.abs(ls[c] + ls[c + 1]) / 2 < wing && Math.abs(rim[r] + rim[r + 1]) / 2 > DEEP) continue; // the road's own way out
      const four = [[r, c], [r, c + 1], [r + 1, c + 1], [r + 1, c]];
      kit.quad(four.map(([i, j]) => rows[i][j]), four.map(([i, j]) => lean(i, j)), 0x55622f, KIND.turf);
    }
    for (const side of [1, -1]) { const q = beside(road, place.s, side * (mouthOf(half) + 13)); solid(q.x, q.z, q.heading, 26, 2 * DEEP + 14); }
    yield;
  }

  // ---- Lay-bys and forecourts: level ground beside the road ----
  for (const pad of pads) {
    if (!here(pad.s)) continue;
    const { side, wide } = pad, rows = 18, edge = [];
    for (let n = 0; n <= rows; n++) {
      const s = pad.from + (pad.to - pad.from) * n / rows, out = wide * smooth(Math.min(s - pad.from, pad.to - s) / 14), h = halfWidth(road, s, side), a = beside(road, s, side * (h - 0.9)), m = beside(road, s, side * (h + Math.min(out, 1.7))), b = beside(road, s, side * (h + out));
      edge.push({ a: [a.x, a.y - 0.02, a.z], m: [m.x, m.y + 0.03, m.z], b: [b.x, b.y + 0.03 - out * 0.012, b.z], h: a.heading });
    }
    for (let n = 0; n < rows; n++) {
      const [p, q] = [edge[n], edge[n + 1]], down = c => [c[0], Math.min(c[1], ground(c[0], c[2])) - 0.8, c[2]];
      const lit = pad.kind === 'petrol', on = [n / rows - 0.5, (n + 1) / rows - 0.5].map(v => v * (pad.to - pad.from));
      for (const [i, j, u, v] of [['a', 'm', 0, 1.7], ['m', 'b', 1.7, wide]]) kit.quad([p[i], p[j], q[j], q[i]], [0, 1, 0], lit ? 0x5c5b58 : 0x6b6964, lit ? KIND.lit : KIND.concrete, [[u, on[0]], [v, on[0]], [v, on[1]], [u, on[1]]].map(([l, m]) => [l - 13, m]));
      kit.quad([p.b, down(p.b), down(q.b), q.b], [side * Math.cos(p.h), 0, -side * Math.sin(p.h)], 0x8c877c, KIND.stone);
    }
    yield;
    const p = beside(road, pad.s, side * halfWidth(road, pad.s, side)), f = kit.frame(p.x, p.y, p.z, side > 0 ? p.heading : p.heading + Math.PI); // left of it is away from the road
    if (pad.kind === 'viewpoint') viewpoint(f, wide);
    else petrol(f);
    yield;
  }
  function viewpoint(f, wide) {
    const y0 = -wide * 0.012;
    for (let n = -28; n < 28; n += 4) {
      f.pole(wide - 0.5, n, y0 - 0.3, y0 + 0.95, 0.1, 0.1, WOOD, 0, 7);
      for (const u of [0.45, 0.85]) f.box([wide - 0.58, y0 + u - 0.07, n], [wide - 0.42, y0 + u + 0.07, n + 4], 0x7a5f43, 0, '');
      const q = f.at(wide - 0.5, 0, n + 2);
      solid(q[0], q[2], f.heading, 0.3, 4);
    }
    const [w, h] = SIGNS.board.size, [px, py, pw, ph] = SIGNS.board.at, u = [px / SHEET.width, (px + pw) / SHEET.width], v = [py / SHEET.height, (py + ph) / SHEET.height];
    f.flat([[wide - 1.4, y0 + 0.95, -w / 2], [wide - 1.4, y0 + 0.95, w / 2], [wide - 0.9, y0 + 0.95 + h * 0.7, w / 2], [wide - 0.9, y0 + 0.95 + h * 0.7, -w / 2]], [-0.7, 0.7, 0], WOOD, KIND.sign, [[u[0], v[1]], [u[1], v[1]], [u[1], v[0]], [u[0], v[0]]]);
    for (const n of [-0.6, 0.6]) f.box([wide - 1.2, y0, n - 0.05], [wide - 1.1, y0 + 1.1, n + 0.05], WOOD);
    for (const n of [-9, 9]) { f.box([wide - 2.3, y0 + 0.4, n - 0.9], [wide - 1.8, y0 + 0.48, n + 0.9], 0x7a5f43, 0, ''); for (const m of [-0.7, 0.7]) f.box([wide - 2.2, y0, n + m - 0.06], [wide - 1.9, y0 + 0.4, n + m + 0.06], GREY, KIND.concrete); const q = f.at(wide - 2, 0, n); solid(q[0], q[2], f.heading, 0.6, 1.9); }
    f.box([wide - 1.9, y0, 19], [wide - 1.3, y0 + 1.05, 19.6], 0x3c4a35, KIND.metal);
  }
  function petrol(f) {
    const y0 = -13 * 0.012;
    // The roof over the pumps, lit from underneath
    f.box([7.5, y0 + 4.9, -9], [18.5, y0 + 5.75, 9], WHITE, 0, 'dr');
    f.flat([[7.5, y0 + 4.9, -9], [18.5, y0 + 4.9, -9], [18.5, y0 + 4.9, 9], [7.5, y0 + 4.9, 9]], [0, -1, 0], WHITE, KIND.matt);
    for (const n of [-6, 0, 6]) for (const l of [10.5, 15.5]) f.flat([[l - 0.5, y0 + 4.88, n - 0.9], [l + 0.5, y0 + 4.88, n - 0.9], [l + 0.5, y0 + 4.88, n + 0.9], [l - 0.5, y0 + 4.88, n + 0.9]], [0, -1, 0], 0xfff2dc, KIND.lamp);
    picture(f, 'fascia', 7.48, y0 + 4.85, 0, [18, 0.95]);
    for (const n of [-5, 5]) {
      f.box([11.8, y0, n - 2.4], [14.2, y0 + 0.16, n + 2.4], GREY, KIND.concrete);
      for (const m of [-1.2, 1.2]) { f.box([12.6, y0 + 0.16, n + m - 0.45], [13.4, y0 + 1.75, n + m + 0.45], m > 0 ? 0xe9e4d2 : 0x17423a); f.flat([[12.59, y0 + 1.15, n + m - 0.3], [12.59, y0 + 1.15, n + m + 0.3], [12.59, y0 + 1.5, n + m + 0.3], [12.59, y0 + 1.5, n + m - 0.3]], [-1, 0, 0], 0xcfe4dc, KIND.lamp); }
      f.box([12.8, y0, n - 0.2], [13.2, y0 + 4.9, n + 0.2], 0xb9bcbc, KIND.metal);
      const q = f.at(13, 0, n);
      solid(q[0], q[2], f.heading, 2.4, 4.8);
    }
    // The shop
    f.box([24, y0 - 1, -8], [31.5, y0 + 3.6, 8], 0xb9ab92);
    f.box([23.6, y0 + 3.4, -8.4], [31.9, y0 + 3.85, 8.4], 0x3d3a35, 0, '');
    for (let n = -7; n < 7; n += 2.33) f.flat([[23.96, y0 + 0.5, n + 0.08], [23.96, y0 + 0.5, n + 2.25], [23.96, y0 + 2.8, n + 2.25], [23.96, y0 + 2.8, n + 0.08]], [-1, 0, 0], 0xffe2b0, KIND.window, [[0, 0], [0, 0], [0, 1], [0, 1]]);
    const q = f.at(27.75, 0, 0);
    solid(q[0], q[2], f.heading, 7.5, 16);
    const post = f.at(2.6, 0, 24), g = kit.frame(...post, f.heading), [w, h] = SIGNS.prices.size, [px, py, pw, ph] = SIGNS.prices.at, u = [px / SHEET.width, (px + pw) / SHEET.width], v = [py / SHEET.height, (py + ph) / SHEET.height];
    for (const n of [-0.5, 0.5]) g.box([n - 0.08, -1, -0.08], [n + 0.08, 2, 0.08], 0x4a4d4d, KIND.metal);
    for (const way of [1, -1]) g.flat([[way * w / 2 * -1, 1.6, way * 0.06], [way * w / 2, 1.6, way * 0.06], [way * w / 2, 1.6 + h, way * 0.06], [way * w / 2 * -1, 1.6 + h, way * 0.06]], [0, 0, way], WHITE, KIND.sign, [[u[0], v[1]], [u[1], v[1]], [u[1], v[0]], [u[0], v[0]]]);
    solid(post[0], post[2], f.heading, 1.4, 0.3);
  }
  // A picture on a wall that faces the road, `l` metres from it
  function picture(f, name, l, u0, n, [w, h]) {
    const [px, py, pw, ph] = SIGNS[name].at, u = [px / SHEET.width, (px + pw) / SHEET.width], v = [py / SHEET.height, (py + ph) / SHEET.height];
    f.flat([[l, u0, n + w / 2], [l, u0, n - w / 2], [l, u0 + h, n - w / 2], [l, u0 + h, n + w / 2]], [-1, 0, 0], WHITE, KIND.sign, [[u[0], v[1]], [u[1], v[1]], [u[1], v[0]], [u[0], v[0]]]);
  }

  // ---- Houses and farms ----
  // A house with a pitched roof along its length. f looks at the road.
  function house(f, l0, n0, { wide, deep, high, wall, roof, floors = 1, lit = 0.6, barn = false }) {
    const [a, b, c, d] = [l0 - wide / 2, l0 + wide / 2, n0 - deep / 2, n0 + deep / 2], rise = deep * (barn ? 0.42 : 0.36), top = high + rise;
    f.box([a, -2.5, c], [b, high, d], wall, 0, 'ud');
    f.box([a - 0.04, -2.5, c - 0.04], [b + 0.04, 0.35, d + 0.04], GREY, KIND.concrete, 'd');
    for (const [l, way] of [[a, -1], [b, 1]]) kit.triangle([f.at(l, high, c), f.at(l, high, d), f.at(l, top, n0)], f.way(way, 0, 0), wall);
    for (const way of [1, -1]) {
      const eave = n0 + way * (deep / 2 + 0.5), low = high - 0.5 * rise / (deep / 2);
      f.flat([[a - 0.4, low, eave], [b + 0.4, low, eave], [b + 0.4, top + 0.06, n0], [a - 0.4, top + 0.06, n0]], [0, deep / 2, way * rise], roof, barn ? KIND.metal : 0);
      f.flat([[a - 0.4, low - 0.18, eave], [b + 0.4, low - 0.18, eave], [b + 0.4, low, eave], [a - 0.4, low, eave]], [0, 0, way], WHITE);
    }
    if (barn) { f.flat([[l0 - 1.9, 0, d + 0.03], [l0 + 1.9, 0, d + 0.03], [l0 + 1.9, 3.6, d + 0.03], [l0 - 1.9, 3.6, d + 0.03]], [0, 0, 1], 0xd9d3c4); f.flat([[l0 - 1.7, 0.2, d + 0.05], [l0 + 1.7, 0.2, d + 0.05], [l0 + 1.7, 3.4, d + 0.05], [l0 - 1.7, 3.4, d + 0.05]], [0, 0, 1], wall); }
    else {
      for (let k = 0; k < floors; k++) for (const [face, way] of [[d, 1], [c, -1]]) for (let l = a + 1.5; l < b - 1; l += 2.6) {
        const u = 1 + k * 2.7, on = rng() < lit ? 1 : 0;
        f.flat([[l - 0.62, u - 0.1, face + way * 0.03], [l + 0.62, u - 0.1, face + way * 0.03], [l + 0.62, u + 1.35, face + way * 0.03], [l - 0.62, u + 1.35, face + way * 0.03]], [0, 0, way], WHITE);
        f.flat([[l - 0.5, u, face + way * 0.05], [l + 0.5, u, face + way * 0.05], [l + 0.5, u + 1.25, face + way * 0.05], [l - 0.5, u + 1.25, face + way * 0.05]], [0, 0, way], on ? 0xffc983 : 0x20262a, KIND.window, [[on ? 0 : 1, 0], [on ? 0 : 1, 0], [on ? 0 : 1, 1], [on ? 0 : 1, 1]]);
      }
      f.flat([[l0 + 0.45, 0.35, d + 0.06], [l0 + 1.4, 0.35, d + 0.06], [l0 + 1.4, 2.4, d + 0.06], [l0 + 0.45, 2.4, d + 0.06]], [0, 0, 1], 0x3c2f25);
      f.box([l0 - 0.2, 0.35, d + 0.3], [l0 + 2.1, 0.45, d + 1.8], OLD);
      f.box([l0 + 1.6, 2.1, d + 0.05], [l0 + 1.75, 2.3, d + 0.2], 0xffd9a0, KIND.lamp, '');
      f.box([b - 2.2, high, n0 - 0.4], [b - 1.4, top + 0.9, n0 + 0.4], 0x7b5a4a, KIND.concrete);
    }
    const q = f.at(l0, 0, n0);
    solid(q[0], q[2], f.heading, wide, deep);
  }
  const WALLS = [0xd9d2c0, 0xb8b9a8, 0x8d9aa0, 0xa8825c, 0xc9c5ba], ROOFS = [0x4a4643, 0x5a4a40, 0x39443f, 0x55565a];
  const oneOf = list => list[Math.floor(rng() * list.length)];
  for (const p of road.places) {
    if (!here(p.s) || (p.kind !== 'house' && p.kind !== 'farm')) continue;
    const f = kit.frame(p.x, ground(p.x, p.z), p.z, p.heading);
    house(f, 0, 0, { wide: 9 + 3 * rng(), deep: 7.5 + rng(), high: p.kind === 'farm' ? 5.6 : 3 + (rng() < 0.4 ? 2.6 : 0), floors: p.kind === 'farm' ? 2 : 1, wall: oneOf(WALLS), roof: oneOf(ROOFS), lit: 0.65 });
    yield;
    if (p.kind !== 'farm') continue;
    const b = f.at(-21, 0, -6), g = kit.frame(b[0], ground(b[0], b[2]), b[2], p.heading + 0.2);
    house(g, 0, 0, { wide: 11, deep: 16, high: 4.6, wall: 0x6d2f27, roof: 0x8f9393, barn: true });
    g.pole(8.6, -3, -2, 11, 2.1, 2.1, 0xb4b8b8, KIND.metal, 14);
    g.pole(8.6, -3, 11, 12.2, 2.1, 0.2, 0x9ba0a0, KIND.metal, 14);
    const s = g.at(8.6, 0, -3), y1 = f.at(-9.5, 0, 9);
    solid(s[0], s[2], 0, 3.7, 3.7);
    const lamp = kit.frame(y1[0], ground(y1[0], y1[2]), y1[2], p.heading);
    lamp.pole(0, 0, -0.5, 6.4, 0.09, 0.07, 0x7a6a58);
    lamp.box([-0.18, 6.4, -0.18], [0.18, 6.62, 0.18], 0xffe9c0, KIND.lamp, '');
    // A fence round the yard
    let last = null;
    for (const [l, n] of [[-36, 17], [-26, 17], [-16, 17], [-6, 17], [8, 17], [15, 17], [15, 7], [15, -3], [15, -13], [15, -21], [4, -21], [-8, -21], [-20, -21], [-32, -21], [-36, -12], [-36, -2], [-36, 8], [-36, 17]]) {
      const c = f.at(l, 0, n), h = ground(c[0], c[2]);
      if (last && !(l === 8 && n === 17)) {
        const long = Math.hypot(c[0] - last[0], c[2] - last[1]), heading = Math.atan2(c[0] - last[0], c[2] - last[1]), parts = Math.ceil(long / 2.6);
        for (let k = 0; k < parts; k++) { const t = k / parts, qx = last[0] + (c[0] - last[0]) * t, qz = last[1] + (c[2] - last[1]) * t; kit.frame(qx, ground(qx, qz), qz, heading).box([-0.06, -0.4, -0.06], [0.06, 1.25, 0.06], OLD); }
        for (const u of [0.45, 0.8, 1.15]) kit.along([{ x: last[0], y: last[2] + u, z: last[1], heading }, { x: c[0], y: h + u, z: c[2], heading }], [[0.03, -0.06], [0.03, 0.06], [-0.03, 0.06], [-0.03, -0.06]], OLD);
        solid((last[0] + c[0]) / 2, (last[1] + c[2]) / 2, heading, 0.2, long);
      }
      last = [c[0], c[2], h];
    }
    yield;
  }
  return { ...kit.result, solids };
}
