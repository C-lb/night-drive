// Buildings: which stand where round a block, and all that is fixed to them.
//
// A block is lined with narrow plots on all four sides, with bigger ones at its corners
// and taller towers behind. Everything stays behind the building line, except that over
// 4m up things may hang out over the pavement, and signs over the road (signs.js).

import { createFrame, KIND, sidesOf } from './content.js';
import { diceFor } from './dice.js';
import { inPocket, pocketMood } from './pockets.js';
import { RAISED } from './streets.js';
import { archesOf, hasViaduct, viaductDepth } from './viaduct.js';
import { railRoof, wear } from './wear.js';

const STEEL = 0x55585a, DARK = 0x1b1c1e, CONCRETE = 0x8b8880;
const COLUMN = 0.5;

// How far the buildings stand back from the kerb on each side, by the class of street.
export function pavements(plan, i, j, look) {
  const width = street => look.streets.pavement[street.class];
  return { '-x': width(plan.streetX(i)) + (hasViaduct(plan, i, j, look) ? viaductDepth(look) : 0), '+x': width(plan.streetX(i + 1)), '-z': width(plan.streetZ(j)), '+z': width(plan.streetZ(j + 1)) };
}
export const buildingLine = (block, inset) => ({
  x0: block.x0 + inset['-x'], x1: block.x1 - inset['+x'], z0: block.z0 + inset['-z'], z1: block.z1 - inset['+z'],
});

// The plots of a block: {frame, s0, s1, depth, corner, side}. s0 to s1 runs along the
// side's frame. A corner plot belongs to the side it ends, and `turn` is the next one's frame.
export function* plotsOf(plan, i, j, look, bounds) {
  const { rng, between, weigh } = diceFor(plan, `plots/${i}/${j}`);
  const line = buildingLine(bounds, pavements(plan, i, j, look)), sides = sidesOf(line), mood = look.districts[bounds.district];
  const names = ['+z', '+x', '-z', '-x'], [cutFrom, cutTo] = look.cornerCut ?? [2, 4];
  // Each corner's plot: how far it runs along the side it ends, and along the one it starts.
  const corners = names.map(name => {
    const frame = sides[name], type = weigh((inPocket(plan, i, j, look, name, frame.at(frame.length - 5, 0)) ? pocketMood(mood) : mood).corners), kind = look.kinds[type], size = () => Math.max(11, Math.min(26, between(kind.width) * 0.6 + between(kind.depth) * 0.5));
    return { type, along: size(), next: size(), cut: cutFrom + rng() * (cutTo - cutFrom) };
  });
  for (let n = 0; n < 4; n++) {
    const frame = sides[names[n]], ending = corners[n], started = corners[(n + 3) % 4];
    yield { side: names[n], frame, s0: frame.length - ending.along, s1: frame.length, depth: ending.next, type: ending.type, corner: ending, turn: sides[names[(n + 1) % 4]], turnSide: names[(n + 1) % 4] };
    let s = started.next;
    const last = frame.length - ending.along;
    while (last - s > 0.5) {
      const type = weigh(([3, 15].some(d => inPocket(plan, i, j, look, names[n], frame.at(s + d, 0))) ? pocketMood(mood) : mood).kinds), kind = look.kinds[type];
      let w = between(kind.width);
      const left = last - s;
      if (left < w * 1.6 || left - w < 6) w = left > 26 ? left / 2 : left; // no slivers
      yield { side: names[n], frame, s0: s, s1: s + w, depth: between(kind.depth), type };
      s += w;
    }
  }
}

// `site` is what signs.js and furniture.js need to know about a building's front.
export function* buildBuildings(plan, i, j, look, content, bounds) {
  const line = buildingLine(bounds, pavements(plan, i, j, look));
  const sites = [];
  let n = 0;
  for (const plot of plotsOf(plan, i, j, look, bounds)) {
    sites.push(...raise(plan, look, content, plot, `${i}/${j}/${n++}`, bounds.district));
    yield;
  }
  const towers = yield* towersBehind(plan, i, j, look, content, line, look.districts[bounds.district]);
  yield* yards(plan, i, j, look, content, line, look.districts[bounds.district], towers);
  if (!hasViaduct(plan, i, j, look)) return sites;
  // What stands behind a railway shows nothing at street level.
  return [...sites.map(s => (s.side === '-x' || s.sides?.includes('-x') ? { ...s, hidden: true } : s)), ...archesOf(plan, i, j, look, bounds.district)];
}

// A building is level. It stands on the highest ground along its front, on a base that
// goes down to the lowest.
function raise(plan, look, content, plot, name, district) {
  if (!content.sloping) return build(plan, look, content, plot, name, district);
  const { frame, s0, s1, depth, corner, turn } = plot, { heightAt } = content, heights = [], front = [];
  const probe = (list, f, s, out) => { const [x, , z] = f.at(s, out); list.push(heightAt(x, z)); };
  for (let k = 0; k <= 6; k++) {
    for (const out of [0, 1.5]) { probe(front, frame, s0 + (s1 - s0) * k / 6, out); if (corner) probe(front, turn, depth * k / 6, out); }
    for (const back of [0, 0.5, 1]) probe(heights, frame, s0 + (s1 - s0) * k / 6, -depth * back);
  }
  const lift = Math.max(...front), low = Math.min(...heights, ...front), cut = corner ? corner.cut : 0;
  return content.lifted(lift, () => {
    const sites = build(plan, look, content, plot, name, district), high = lift - low + 0.3;
    if (lift - low < 0.01) return sites;
    const slab = (a, b, out0, out1) => { const [x, , z] = frame.at((a + b) / 2, (out0 + out1) / 2); content.boxes.push({ kind: KIND.concrete, colour: 0x7f7b72, x, y: RAISED - 0.01 - high / 2, z, sx: b - a, sy: high, sz: out0 - out1, yaw: frame.yaw, pitch: 0, base: true }); };
    slab(s0, s1 - cut, -0.02, -depth);
    if (cut) slab(s1 - cut, s1, -cut, -depth);
    if (cut) { const [ax, , az] = frame.at(s1 - cut, 0), [bx, , bz] = turn.at(cut, 0), back = cut * Math.SQRT1_2 / 2 + 0.02, yaw = frame.yaw + Math.PI / 4; content.boxes.push({ kind: KIND.concrete, colour: 0x7f7b72, x: (ax + bx) / 2 - Math.sin(yaw) * back, y: RAISED - 0.01 - high / 2, z: (az + bz) / 2 - Math.cos(yaw) * back, sx: Math.hypot(bx - ax, bz - az), sy: high, sz: cut * Math.SQRT1_2, yaw, pitch: 0, base: true }); }
    return sites.map(site => ({ ...site, lift }));
  });
}

function build(plan, look, content, plot, name, district) {
  const { frame, s0, s1, depth, type, corner, turn } = plot, kind = look.kinds[type], d = diceFor(plan, `building/${name}`);
  const { rng, between, whole, pick, chance } = d;
  if (kind.lot) { lot(content, d, look, frame, s0, s1, depth); return []; }
  const width = s1 - s0, floors = whole(kind.floors), ground = kind.ground + rng() * 0.5, podium = kind.podium ? whole(kind.podium) : 0;
  const tint = pick(kind.tints), grime = between(kind.grime), face = pick(kind.faces), lit = between(kind.lit), seed = rng();
  const upTo = ground + floors * kind.floor, base = RAISED;
  const outline = { ...kind, tint, grime, face, lit, seed, floors, ground, base };
  const fronts = [];

  // The ends of the front that are cut off at a corner
  const cut = corner ? Math.min(corner.cut, width * 0.4, depth * 0.4) : 0;
  const lower = podium ? ground + podium * kind.floor : upTo;
  const setback = podium ? 1 + rng() * 1.6 : 0;
  const over = !corner && !podium && chance(kind.overhang) ? 1.3 + rng() * 0.9 : 0;
  const mainWall = (f, a, b, out, y0, y1, more = {}) => putWall(content, f, a, b, out, base + y0, base + y1, outline, more);

  if (corner) {
    // Three fronts: along this side, across the cut, and along the next side.
    const [ax, , az] = frame.at(s1 - cut, 0), [bx, , bz] = turn.at(cut, 0), across = Math.hypot(bx - ax, bz - az);
    const chamfer = createFrame(ax, az, frame.yaw + Math.PI / 4, across);
    fronts.push({ frame, from: s0, to: s1 - cut, side: plot.side, corner: true }, { frame: chamfer, from: 0, to: across, cut: true, sides: [plot.side, plot.turnSide], corner: true }, { frame: turn, from: cut, to: depth, side: plot.turnSide, corner: true });
    const trim = setback * Math.tan(Math.PI / 8); // drawn in, each front is that much shorter
    for (const f of fronts) {
      mainWall(f.frame, f.from, f.to, 0, ground, lower);
      if (podium) mainWall(f.frame, f.from + (f === fronts[0] ? 0 : trim), f.to - (f === fronts[2] ? 0 : trim), -setback, lower, upTo);
    }
    mainWall(rear(frame, s1, depth), 0, width, 0, 0, upTo, { blank: true });
    mainWall(createFrame(...flat(frame.at(s0, -depth)), frame.yaw - Math.PI / 2, depth), 0, depth, 0, 0, upTo, { blank: true });
  } else {
    fronts.push({ frame, from: s0, to: s1, side: plot.side });
    mainWall(frame, s0, s1, over, ground, lower);
    if (podium) mainWall(frame, s0 + setback * 0.5, s1 - setback * 0.5, -setback, lower, upTo);
    // The sides show wherever the neighbour is lower.
    const deep = depth + over;
    mainWall(createFrame(...flat(frame.at(s0, -depth)), frame.yaw - Math.PI / 2, deep), 0, deep, 0, over ? ground : 0, upTo, { blank: true });
    mainWall(createFrame(...flat(frame.at(s1, over)), frame.yaw + Math.PI / 2, deep), 0, deep, 0, over ? ground : 0, upTo, { blank: true });
    mainWall(rear(frame, s1, depth), 0, width, 0, 0, upTo, { blank: true });
  }

  // Roofs and what stands on them
  const mid = (s0 + s1) / 2, roof = (s, w, out0, out1, y) => {
    const [x, , z] = frame.at(s, (out0 + out1) / 2);
    content.box(KIND.roof, 0x6b6862, x, base + y - 0.15, z, w, 0.3, out1 - out0, frame.yaw);
  };
  roof(mid - cut / 2, width - cut, -depth, over, lower);
  if (cut) roof(s1 - cut / 2, cut, -depth, -cut, lower);
  if (podium) roof(mid - cut / 2, width - setback - cut, -depth, -setback, upTo);
  if (over) arcade(content, frame, s0, s1, over, ground);
  const attic = kind.attic && !podium && !corner && width > 5 && diceFor(plan, `attic/${name}`), high = attic && attic.chance(kind.attic) ? kind.floor * attic.whole([1, 2]) : 0;
  if (high) {
    // A top that stands back from the street, as wide as the law allowed or less
    const back = 3.6 + attic.rng() * 1.6, a = s0 + attic.rng() * width * 0.25, b = s1 - attic.rng() * width * 0.25;
    mainWall(frame, a, b, over - back, upTo, upTo + high);
    for (const [s, turned] of [[a, -1], [b, 1]]) { const from = turned < 0 ? -depth : over - back; mainWall(createFrame(...flat(frame.at(s, from)), frame.yaw + turned * Math.PI / 2, depth + over - back), 0, depth + over - back, 0, upTo, upTo + high, { blank: true }); }
    mainWall(rear(frame, s1, depth), s1 - b, s1 - a, 0, upTo, upTo + high, { blank: true });
    roof((a + b) / 2, b - a, -depth, over - back, upTo + high);
    if (b - a > 3) roofTop(content, d, frame, a + 0.3, b - 0.3, depth - 4, upTo + high + base, kind, over - 4);
  } else roofTop(content, d, frame, s0 + 1, s1 - 1 - cut, depth, upTo + base, kind, over);
  if (kind.railed && !kind.gable && !podium && !corner && diceFor(plan, `rail/${name}`).chance(kind.railed)) railRoof(content, frame, s0, s1, over, upTo + base + 0.9);
  if (kind.gable) gable(content, d, frame, s0, s1 - cut, over, depth, upTo + base, tint);
  else if (!podium || rng() < 0.5) parapet(content, frame, s0, s1 - cut, over, lower + base, tint);
  if (look.beacons && upTo > look.beacons) for (const [a, back] of [[s0 + 0.8, 1], [s1 - cut - 0.8, 1], [s0 + 0.8, depth - 1], [s1 - 0.8, depth - 1]]) {
    const [x, , z] = frame.at(a, over - back - setback);
    for (const y of upTo > look.beacons * 1.7 ? [upTo + 1.4, upTo * 0.55] : [upTo + 1.4]) content.box(KIND.beacon, 0xff1f14, x, base + y, z, 0.6, 0.75, 0.6, frame.yaw);
  }
  const climbs = kind.outsideStairs && !corner && width > 5 && width < 11 && diceFor(plan, `stairs/${name}`), stairs = climbs && climbs.chance(kind.outsideStairs) ? outsideStairs(content, climbs, frame, s0, s1, floors, ground, kind.floor, base) : null;

  if (kind.rim) {
    const side = (s, yaw) => ({ frame: createFrame(...flat(frame.at(s, yaw < 0 ? -depth : over)), frame.yaw + yaw, depth + over), from: 0, to: depth + over, out: 0 });
    const sideWalls = corner ? [side(s0, -Math.PI / 2)] : [side(s0, -Math.PI / 2), side(s1, Math.PI / 2)];
    const own = diceFor(plan, `rim/${name}`);
    if (own.chance(kind.rim)) rim(content, own, look, [...fronts.map(f => ({ ...f, out: podium ? -setback : over })), { frame: rear(frame, s1, depth), from: 0, to: width, out: 0 }, ...sideWalls], base + upTo, setback);
  }

  const sites = [];
  for (const front of fronts) {
    const out = over;
    if (front.to - front.from < 1) continue;
    const span = { ...outline, frame: front.frame, from: front.from, to: front.to, out, bottom: base + ground, top: base + lower, corner: !!corner };
    if (!front.cut) dress(content, d, span);
    else if (span.units) dress(content, diceFor(plan, `cut/${name}`), { ...span, laundry: 0, pipes: 0, ledges: 0, cages: span.cages * 0.5 });
    const relief = wear(content, diceFor(plan, `wear/${name}/${sites.length}`), { ...span, cut: !!front.cut }, kind);
    if (podium && kind.edgeLight && chance(kind.edgeLight)) edgeLights(content, d, front.frame, front.from + setback, front.to - setback, -setback, base + lower, base + upTo, look);
    sites.push({
      ...span, district, side: front.side, sides: front.sides, cut: !!front.cut, height: base + upTo, over, canopy: 0, type, lobby: !!kind.lobby, canopyShare: stairs ? 0 : kind.canopy, relief, ...(stairs ? { stairs } : {}),
    });
  }
  if (!corner && kind.scaffold && chance(kind.scaffold)) scaffold(content, d, frame, s0, s1, over, base, Math.min(lower, 26));
  return sites;
}

const flat = ([x, , z]) => [x, z];
const rear = (frame, s1, depth) => createFrame(...flat(frame.at(s1, -depth)), frame.yaw + Math.PI, frame.length);

function putWall(content, frame, from, to, out, y0, y1, look, { blank = false } = {}) {
  const w = to - from, h = y1 - y0;
  if (w < 0.3 || h < 0.3) return;
  const [x, , z] = frame.at((from + to) / 2, out);
  content.walls.push({
    x, y: y0, z, w, h, yaw: frame.yaw, bays: Math.max(1, Math.round(w / look.bay)), floors: Math.max(1, Math.round(h / look.floor)),
    face: blank ? 'party' : look.face, seed: look.seed, lit: blank ? look.lit * 0.6 : look.lit, tint: look.tint, grime: look.grime,
  });
}

// A walk under the building, with columns by the kerb
function arcade(content, frame, s0, s1, over, ground) {
  const n = Math.max(1, Math.round((s1 - s0) / 4.5)), y = RAISED + ground;
  for (let k = 0; k <= n; k++) {
    const s = Math.min(s1 - COLUMN / 2, Math.max(s0 + COLUMN / 2, s0 + (s1 - s0) * k / n)), [x, , z] = frame.at(s, over - COLUMN / 2);
    content.box(KIND.concrete, 0xa39d90, x, RAISED + ground / 2, z, COLUMN, ground, COLUMN, frame.yaw);
  }
  const [x, , z] = frame.at((s0 + s1) / 2, over / 2);
  content.box(KIND.concrete, 0x9a958a, x, y + 0.14, z, s1 - s0, 0.4, over, frame.yaw);
  for (let s = s0 + 1.6; s < s1 - 1; s += 3.4) {
    const [a, , b] = frame.at(s, over * 0.45);
    content.box(KIND.tube, 0xeef6ff, a, y - 0.1, b, 1.2, 0.05, 0.07, frame.yaw);
  }
}

function parapet(content, frame, s0, s1, out, y, tint) {
  const [x, , z] = frame.at((s0 + s1) / 2, out - 0.1);
  content.box(KIND.concrete, tint, x, y + 0.45, z, s1 - s0, 0.95, 0.2, frame.yaw);
}

// Ledges, air conditioners, cages, pipes and washing
function dress(content, { rng, between, chance, pick }, span) {
  const { frame, from, to, out, bottom, top, floor, bay, tint } = span, w = to - from;
  const floors = Math.round((top - bottom) / floor), bays = Math.max(1, Math.round(w / bay)), step = w / bays;
  const put = (kind, colour, s, reach, y, sx, sy, sz, pitch = 0) => {
    const [x, , z] = frame.at(s, out + reach);
    content.box(kind, colour, x, y, z, sx, sy, sz, frame.yaw, pitch);
  };
  if (span.ledges) {
    const deep = between(span.ledge);
    for (let f = 0; f <= floors; f++) put(KIND.concrete, tint, (from + to) / 2, deep / 2, bottom + f * floor, w - 0.02, 0.16, deep);
  }
  const caged = new Set();
  const high = Math.min(floors, 14);
  for (let f = 0; f < high; f++) for (let b = 0; b < bays; b++) {
    const s = from + (b + 0.5) * step, y = bottom + f * floor;
    if (rng() < span.cages) { // somebody has built the balcony in
      const deep = 0.6 + rng() * 0.45, height = 1.75;
      put(KIND.cage, pick([0x9aa3a0, 0x6f8f86, 0xa79f8c, 0x86909a]), s, deep / 2, y + 0.7 + height / 2, step * 0.82, height, deep);
      put(KIND.ridged, pick([0x5f7a70, 0x7d766a, 0x8a4a3a, 0x5b6a78]), s, deep / 2 + 0.12, y + 0.8 + height, step * 0.9, 0.07, deep + 0.35, 0.16);
      caged.add(f * 100 + b);
    } else if (rng() < span.laundry && f > 0) {
      const long = 1.2 + rng() * 0.8;
      for (const a of [-0.55, 0.55]) put(KIND.bamboo, 0xa08a5a, s + a, long / 2, y + 1.0, 0.035, 0.035, long);
      for (let k = 0; k < 4; k++) if (chance(0.75)) put(KIND.cloth, pick([0xc9cdd2, 0x8a3b3b, 0x3d5f8a, 0xc7b27c, 0x4c6b55, 0x9c8fae]), s, 0.35 + k * long / 5, y + 0.62, 0.7 + rng() * 0.4, 0.75, 0.03);
    }
    for (const place of [-0.31, 0.29]) if (rng() < span.units * 0.55 && !caged.has(f * 100 + b)) {
      const reach = 0.24 + rng() * 0.08;
      put(KIND.unit, pick([0xc9c6bb, 0xb7b6ae, 0xa6a294, 0xd4d2ca]), s + place * step, reach, y + 0.58 + rng() * 0.12, 0.82, 0.54, 0.44);
      put(KIND.metal, 0x4b4640, s + place * step, reach, y + 0.27, 0.7, 0.05, 0.5);
      if (rng() < 0.35) put(KIND.round, 0x8f8b80, s + place * step + 0.45, 0.05, y + 0.1 - floor * 0.35, 0.045, floor * 0.8, 0.045); // its drain
    }
  }
  for (let n = 0; n < span.pipes; n++) if (rng() < 0.8) {
    const s = from + (n % 2 ? w - 0.25 - rng() * 0.3 : 0.25 + rng() * 0.3), thick = 0.09 + rng() * 0.07;
    put(KIND.round, pick([0x6d6a62, 0x8a8478, 0x4e5450, 0x7a6a58]), s, 0.1, (bottom + top) / 2, thick, top - bottom, thick);
  }
}

// Lines of light up the edges of a tower
function edgeLights(content, { pick, rng }, frame, from, to, out, y0, y1) {
  const colour = pick([0x7fd8ff, 0xfff1d6, 0xb48cff, 0x5affc8, 0xff8a5a]);
  for (const s of rng() < 0.4 ? [from, (from + to) / 2, to] : [from, to]) {
    const [x, , z] = frame.at(s, out + 0.08);
    content.box(KIND.edge, colour, x, (y0 + y1) / 2, z, 0.22, y1 - y0, 0.16, frame.yaw);
  }
  const [x, , z] = frame.at((from + to) / 2, out + 0.08);
  content.box(KIND.edge, colour, x, y1 + 0.1, z, to - from, 0.25, 0.2, frame.yaw);
}

// A line of light round the edge of a roof, and red lamps on the corners of tall ones
function rim(content, { pick }, look, edges, y, inset) {
  const colour = pick(look.rims);
  for (const { frame, from, to, out } of edges) {
    const a = from + inset * 0.5, b = to - inset * 0.5, [x, , z] = frame.at((a + b) / 2, out + 0.04);
    if (b - a < 1) continue;
    content.box(KIND.edge, colour, x, y + 0.97, z, b - a, 0.12, 0.14, frame.yaw);
    if (y > 60) { const [c, , e] = frame.at(b - 0.4, out - 0.4); content.box(KIND.lamp, 0xff2a1a, c, y + 1.3, e, 0.35, 0.45, 0.35, frame.yaw); }
  }
}

// Two slopes of tiles with the ridge along the street, and the wall under them at the ends
function gable(content, { rng }, frame, s0, s1, over, depth, y, tint) {
  const deep = depth + over, rise = deep * (0.17 + rng() * 0.05), half = deep / 2 + 0.45, slope = Math.atan2(rise, deep / 2), long = half / Math.cos(slope), colour = [0x3c4248, 0x4a3a34, 0x39444c, 0x565a58][Math.floor(rng() * 4)], mid = over - deep / 2;
  for (const side of [1, -1]) {
    const [x, , z] = frame.at((s0 + s1) / 2, mid + side * half / 2);
    content.box(KIND.tile, colour, x, y + rise * 0.5 - 0.02, z, s1 - s0 + 0.5, 0.16, long, frame.yaw, side * slope);
  }
  // Two thick slabs under the slopes fill the triangle at each end.
  const thick = rise * Math.cos(slope), run = Math.hypot(rise, deep / 2);
  for (const side of [1, -1]) {
    const [x, , z] = frame.at((s0 + s1) / 2, mid + side * (deep / 4 - Math.sin(slope) * thick / 2));
    content.box(KIND.concrete, tint, x, y + rise / 2 - Math.cos(slope) * thick / 2 - 0.04, z, s1 - s0 - 0.1, thick, run - 0.1, frame.yaw, side * slope);
  }
  const [x, , z] = frame.at((s0 + s1) / 2, mid);
  content.box(KIND.plain, colour, x, y + rise + 0.06, z, s1 - s0 + 0.5, 0.2, 0.3, frame.yaw);
}

// Steel stairs up one end of a front, two flights for each floor. Returns the strip they take.
function outsideStairs(content, { rng, pick, chance }, frame, s0, s1, floors, ground, floor, base) {
  const wide = 2.5, end = chance(0.5), from = end ? s1 - wide - 0.1 : s0 + 0.1, to = from + wide, reach = 1.35, colour = pick([0x8f9a98, 0x6b4a3c, 0x5f7a72, 0xa8aaa6, 0x7a7f82]), levels = [0, ...Array.from({ length: floors }, (_, n) => ground + n * floor)], land = 0.6;
  const put = (kind, tone, s, out, y, sx, sy, sz) => { const [x, , z] = frame.at(s, out); content.box(kind, tone, x, base + y, z, sx, sy, sz, frame.yaw); };
  for (let n = 0; n + 1 < levels.length; n++) {
    const [low, high] = [levels[n], levels[n + 1]], mid = (low + high) / 2;
    for (const [out, a, b, y0, y1] of [[1.0, from + land, to - land, low, mid], [0.36, to - land, from + land, mid, high]]) {
      const steps = 7, went = (b - a) / steps, rise = (y1 - y0) / steps;
      for (let k = 0; k < steps; k++) put(KIND.metal, colour, a + (k + 0.5) * went, out, y0 + (k + 0.75) * rise, Math.abs(went) * 0.86, 0.05, 0.58);
      for (const edge of [-0.31, 0.31]) content.bar(KIND.metal, colour, frame.at(a, out + edge, base + y0), frame.at(b, out + edge, base + y1), 0.05, 0.16);
      if (out > 0.5) for (const up of [0.45, 0.95]) content.bar(KIND.metal, colour, frame.at(a, reach - 0.05, base + y0 + up), frame.at(b, reach - 0.05, base + y1 + up), 0.05);
    }
    put(KIND.metal, colour, to - land / 2, reach / 2, mid - 0.04, land, 0.08, reach);
    put(KIND.metal, colour, from + land / 2, reach / 2, high - 0.04, land, 0.08, reach);
    put(KIND.cage, colour, to - land / 2, reach - 0.04, mid + 0.48, land, 0.95, 0.04);
    put(KIND.cage, colour, from + land / 2, reach - 0.04, high + 0.48, land, 0.95, 0.04);
    if (rng() < 0.75) { put(KIND.tube, 0xe6f4ff, from + wide / 2, 0.1, high - 0.55, 0.9, 0.06, 0.08); const [x, , z] = frame.at(from + wide / 2, 1); if (n < 4) content.lights.push({ x, y: base + high - 0.8, z, colour: 0xdcefff, power: 3.2, yaw: frame.yaw, wide: false }); }
  }
  const tall = levels.at(-1) + 1;
  for (const s of [from + 0.05, to - 0.05]) { put(KIND.metal, colour, s, reach - 0.05, tall / 2, 0.12, tall, 0.12); const [x, , z] = frame.at(s, reach - 0.05); content.posts.push({ x, z, w: 0.14 }); }
  return { from, to, reach, end };
}

// A few parking places where a building used to be: paid for at a machine
function lot(content, { rng, pick, chance, weigh }, look, frame, s0, s1, depth) {
  const deep = Math.min(depth, 12), y = RAISED, put = (kind, colour, s, out, up, sx, sy, sz) => { const [x, , z] = frame.at(s, out); content.box(kind, colour, x, y + up, z, sx, sy, sz, frame.yaw); };
  put(KIND.roof, 0x4a4b4d, (s0 + s1) / 2, -deep / 2, 0.012, s1 - s0, 0.02, deep);
  const n = Math.max(1, Math.floor((s1 - s0 - 0.6) / 2.6)), each = (s1 - s0 - 0.6) / n;
  for (let k = 0; k <= n; k++) put(KIND.plain, 0xc9cbc6, s0 + 0.3 + k * each, -3.6, 0.026, 0.1, 0.02, 5);
  for (let k = 0; k < n; k++) {
    const s = s0 + 0.3 + (k + 0.5) * each, [x, , z] = frame.at(s, -3.7);
    put(KIND.concrete, 0xb9bab4, s, -6, 0.07, 1.6, 0.12, 0.16);
    put(KIND.plain, 0xd8b21c, s, -4.2, 0.05, 1.1, 0.09, 0.5);
    if (chance(0.72)) content.cars.push({ x, y, z, yaw: frame.yaw, kind: weigh(look.streets.lot.kinds), seed: rng() });
  }
  put(KIND.concrete, 0x8f918c, (s0 + s1) / 2, -deep - 0.05, 0.75, s1 - s0, 1.5, 0.12);
  put(KIND.fence, 0x9aa3a0, (s0 + s1) / 2, -deep - 0.05, 2, s1 - s0, 1, 0.04);
  const p = s1 - 0.5, colour = pick([0xf0c419, 0x1f6fd0, 0x18a05a]);
  put(KIND.enamel, 0xd9dcdb, p, -0.6, 0.75, 0.55, 1.5, 0.4);
  put(KIND.round, 0x8b9190, p, -0.25, 2.1, 0.12, 4.2, 0.12);
  const [x, , z] = frame.at(p, -0.25 - 0.55), [lx, , lz] = frame.at((s0 + s1) / 2, -3);
  content.signs.push({ x: frame.at(p - 0.35, -0.12)[0], y: y + 3.7, z: frame.at(p - 0.35, -0.12)[2], w: 1.15, h: 1.15, d: 0.2, yaw: frame.yaw, board: 'symbol/car', tubes: false, colours: [0xffffff, 0xffffff, colour], frame: 'plain', wear: 0.2, power: 1.8, over: false });
  content.lights.push({ x, y: 3, z, colour, power: 5, yaw: frame.yaw, wide: true }, { x: lx, y: 4, z: lz, colour: 0xe6f2ff, power: 9, yaw: frame.yaw, wide: true });
}

function roofTop(content, { rng, chance, pick, between }, frame, s0, s1, depth, y, kind, over) {
  if (s1 - s0 < 2) return;
  const put = (type, colour, s, back, h, sx, sy, sz) => {
    const [x, , z] = frame.at(s, over - back);
    content.box(type, colour, x, y + h, z, sx, sy, sz, frame.yaw);
  };
  const s = () => s0 + 1 + rng() * Math.max(0, s1 - s0 - 2), back = () => 1.5 + rng() * (depth - 3);
  const w = Math.min(5, (s1 - s0) * 0.55);
  if (kind.roof === 'crown') {
    put(KIND.panel, 0x39424c, (s0 + s1) / 2, depth / 2 + 1, 2.5, (s1 - s0) * 0.7, 5, depth * 0.55);
    if (chance(0.5)) { put(KIND.round, 0x9aa0a6, (s0 + s1) / 2, depth / 2, 12, 0.5, 16, 0.5); put(KIND.lamp, 0xff2a1a, (s0 + s1) / 2, depth / 2, 20.2, 0.5, 0.5, 0.5); }
    return;
  }
  // The stair, with a lamp over its door
  const hut = s(), [lx, , lz] = frame.at(hut, over - depth * 0.5 + 2.5), glow = pick([0xffd9a0, 0xe4f2ff, 0xd8ffe8]);
  put(KIND.concrete, 0x8c867a, hut, depth * 0.5, 1.4, w, 2.8, 4);
  put(KIND.lamp, glow, hut, depth * 0.5 - 2.08, 2.45, 0.42, 0.2, 0.16);
  if (y < 47) content.lights.push({ x: lx, y: y + 2.2, z: lz, colour: glow, power: 9, yaw: 0, wide: true });
  if (chance(0.8)) {
    const a = s(), b = back();
    put(KIND.enamel, 0x9db0b4, a, b, 1.9, 1.8, 1.7, 1.8);
    put(KIND.metal, STEEL, a, b, 0.5, 1.6, 1, 1.6);
  }
  if (kind.roof === 'huts') for (let n = 0; n < 3; n++) if (chance(0.6)) put(KIND.ridged, pick([0x51707a, 0x7a4a38, 0x6f6f66, 0x4c6a55]), s(), 1.6 + rng() * 3, 1.15, between([2.5, 4.5]), 2.3, 2.6);
  if (kind.roof === 'garden') for (let n = 0; n < 5; n++) if (chance(0.6)) put(KIND.leaves, pick([0x3d5a34, 0x4d6b3a, 0x35503a]), s(), 0.7 + rng(), 0.75, 1 + rng() * 0.8, 1 + rng() * 0.8, 0.9);
  for (let n = 0; n < 3; n++) if (chance(0.55)) { // aerials
    const a = s(), b = back(), h = 2.4 + rng() * 2.4;
    put(KIND.metal, 0x77797a, a, b, h / 2, 0.05, h, 0.05);
    for (const up of [0.7, 0.8, 0.9]) put(KIND.metal, 0x77797a, a, b, h * up, 1.1 * (1.3 - up), 0.03, 0.03);
  }
}

// Bamboo poles and green netting
function scaffold(content, { rng, chance }, frame, s0, s1, over, base, height) {
  const out = over + 1.1, y0 = over ? base + 4.6 : base, poles = Math.round((s1 - s0) / 1.5), rows = Math.floor((height - y0) / 1.9);
  const pole = () => 0.07 + rng() * 0.025, tone = () => [0xa48a52, 0x94794a, 0xb0985e][Math.floor(rng() * 3)];
  for (const reach of [out, out - 0.75]) {
    for (let n = 0; n <= poles; n++) {
      const [x, , z] = frame.at(s0 + (s1 - s0) * n / poles, reach), t = pole();
      content.box(KIND.bamboo, tone(), x, (y0 + height) / 2 + rng() * 0.3, z, t, height - y0 + rng() * 1.2, t, frame.yaw, (rng() - 0.5) * 0.012);
    }
    for (let r = 1; r <= rows; r++) {
      const t = pole(), [x, , z] = frame.at((s0 + s1) / 2, reach);
      content.box(KIND.bamboo, tone(), x, y0 + r * 1.9 + (rng() - 0.5) * 0.15, z, s1 - s0 + 0.6 + rng() * 0.7, t, t, frame.yaw);
    }
  }
  for (let n = 0; n + 3 <= poles; n += 3) content.bar(KIND.bamboo, tone(), frame.at(s0 + n * 1.5, out, y0), frame.at(s0 + (n + 3) * 1.5, out, y0 + 6), pole());
  // The nets leave gaps where the work is.
  for (let r = 1; r < rows; r += 3) if (chance(0.85)) {
    const h = Math.min(3, rows - r) * 1.9, [x, , z] = frame.at((s0 + s1) / 2, out + 0.07);
    content.box(KIND.netting, 0x2f7d4a, x, y0 + r * 1.9 + h / 2, z, s1 - s0, h - 0.06, 0.02, frame.yaw);
  }
}

// Small buildings all over the middle of the block, as `mood.behind.yard` names them. They are
// seen from above and between those by the road, so they have no more than walls and a roof.
function* yards(plan, i, j, look, content, line, { behind }, towers) {
  if (!behind.yard) return;
  const d = diceFor(plan, `yards/${i}/${j}`), { rng, whole, weigh, pick, between, chance } = d, edge = 18.5, room = { x0: line.x0 + edge, x1: line.x1 - edge, z0: line.z0 + edge, z1: line.z1 - edge };
  const across = Math.floor((room.x1 - room.x0) / 11.5), along = Math.floor((room.z1 - room.z0) / 11.5);
  if (across < 1 || along < 1) return;
  const wide = (room.x1 - room.x0) / across, deep = (room.z1 - room.z0) / along;
  for (let a = 0; a < across; a++) for (let b = 0; b < along; b++) {
    const x = room.x0 + (a + 0.5) * wide, z = room.z0 + (b + 0.5) * deep, w = wide - 1.6 - rng() * 2, l = deep - 1.6 - rng() * 2, kind = look.kinds[weigh(behind.yard)];
    if (chance(0.08) || towers.some(t => Math.abs(t.x - x) < (t.w + w) / 2 + 1 && Math.abs(t.z - z) < (t.d + l) / 2 + 1)) continue;
    const height = kind.ground + whole(kind.floors) * kind.floor, shape = { ...kind, face: pick(kind.faces), seed: rng(), tint: pick(kind.tints), lit: between(kind.lit) * 0.8, grime: between(kind.grime) };
    content.on(x, z, () => {
      const turned = chance(0.5), sides = sidesOf({ x0: x - w / 2, x1: x + w / 2, z0: z - l / 2, z1: z + l / 2 }), front = sides[turned ? '+x' : '+z'];
      for (const frame of Object.values(sides)) putWall(content, frame, 0, frame.length, 0, 0, height, shape);
      content.box(KIND.roof, 0x6b6862, x, height, z, w, 0.3, l);
      if (kind.gable) gable(content, d, front, 0, front.length, 0, turned ? w : l, height + 0.1, shape.tint);
      else content.box(KIND.concrete, shape.tint, x, height + 1.2, z, 2.6, 2.4, 3);
    });
    if (b % 3 === 2) yield;
  }
}

// Towers in the middle of the block, over the roofs of the ones by the road
function* towersBehind(plan, i, j, look, content, line, mood) {
  const { rng, whole, weigh, pick, between } = diceFor(plan, `behind/${i}/${j}`), placed = [];
  const room = { x0: line.x0 + 27, x1: line.x1 - 27, z0: line.z0 + 27, z1: line.z1 - 27 };
  if (room.x1 - room.x0 < 12 || room.z1 - room.z0 < 12) return placed;
  for (let n = 0, count = whole(mood.behind.count); n < count; n++) {
    const kind = look.kinds[weigh(mood.behind.kinds)], w = 13 + rng() * 9, d = 13 + rng() * 8;
    const x = room.x0 + rng() * (room.x1 - room.x0), z = room.z0 + rng() * (room.z1 - room.z0);
    if (placed.some(p => Math.abs(p.x - x) < (p.w + w) / 2 + 4 && Math.abs(p.z - z) < (p.d + d) / 2 + 4)) continue;
    placed.push({ x, z, w, d });
    const height = whole(kind.floors) * kind.floor + 8, face = pick(kind.faces), seed = rng(), tint = pick(kind.tints);
    const shape = { ...kind, face, seed, tint, lit: between(kind.lit), grime: between(kind.grime) };
    const lowest = Math.min(...[-1, 0, 1].flatMap(a => [-1, 0, 1].map(b => content.heightAt(x + a * w / 2, z + b * d / 2))));
    content.lifted(lowest, () => {
      for (const frame of Object.values(sidesOf({ x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2 }))) putWall(content, frame, 0, frame.length, 0, 0, height, shape);
      content.box(KIND.roof, 0x6b6862, x, height, z, w, 0.3, d);
      content.box(KIND.concrete, tint, x, height + 2, z, w * 0.5, 4, d * 0.4);
      if (rng() < 0.5) content.box(KIND.lamp, 0xff2a1a, x, height + 4.4, z, 0.45, 0.45, 0.45);
    });
    yield;
  }
  return placed;
}
