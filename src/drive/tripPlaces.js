// What there is along one road: overtaking lanes, tunnels, bridges, lakes, a river, and
// where farms, petrol stations, viewpoints and the like go. All of it follows from
// the road and its own seed, and all of it stays inside the road's plot (see
// tripPlan.js), so no other road needs to know.
//
//   passing   [{ way, open, from, to, close }]  an overtaking lane for cars going `way` (1: rising
//             metres, -1: falling). In metres along the road, the way they drive: it widens
//             from `open` to `from`, has two lanes until `to`, and is one again at `close`
//   tunnels   [{ from, to }]                    metres along the road
//   bridges   [{ from, to, over: 'river' | 'gully' }]
//   lakes, rivers   see waters.js
//   rises     hills the road goes under and gullies it goes over, for land.js
//   canyon    { x, z, radius, height, wide }: a table of rock that the road has cut through. Or null
//   places    [{ kind, s, side, x, z, heading }]   side: 1 left, -1 right of the road as it is
//             measured; heading: facing the road

import { clamp, smooth, smoother } from './roadShape.js';

const NEAR_JUNCTION = 370;                    // metres kept free of tunnels, bridges and the like
const TAPER = 140, PASSING = [840, 1500];     // metres
const APPROACH = 645, SET_OFF = 300;          // before the middle of a junction, to signal; and after it
const COVER = 11, DROP = 2;                   // metres of hill over a tunnel's mouth; and of air under a bridge's end
const pick = (rng, [a, b]) => a + (b - a) * rng();

export function at(road, s) {
  const u = clamp(s / road.step, 0, road.last), n = Math.min(road.last - 1, Math.floor(u)), t = u - n;
  const mix = list => list[n] + (list[n + 1] - list[n]) * t;
  return { x: mix(road.x), y: mix(road.y), z: mix(road.z), heading: mix(road.heading), curvature: mix(road.curvature) };
}
// A place to the left (or, negative, the right) of the road.
export function beside(road, s, left) {
  const p = at(road, s);
  return { x: p.x + left * Math.cos(p.heading), z: p.z - left * Math.sin(p.heading), heading: p.heading, y: p.y };
}

// How far the lane next to the edge has moved out for the overtaking lane: 0 to 1.
export function widened(road, way, s) {
  let most = 0;
  for (const p of road.passing) {
    if (p.way !== way || (s - p.open) * way < 0 || (p.close - s) * way < 0) continue;
    most = Math.max(most, Math.min(smoother((s - p.open) / (p.from - p.open)), smoother((p.close - s) / (p.close - p.to))));
  }
  return most;
}
// From the middle of the road to its edge, shoulder and all. side: 1 left, -1 right.
export function halfWidth(road, s, side) {
  const { lane, shoulder } = road.style.road, way = road.side === 'left' ? side : -side;
  return lane * (1 + widened(road, way, s)) + shoulder;
}

// Half the width that a roof over the road leaves free, which is that of the widest road under it: an
// overtaking lane may begin there. roof: a tunnel or a bridge
const wide = new WeakMap();
export function widestIn(road, roof, { from, to } = roof) {
  if (!wide.has(roof)) {
    let most = 0;
    for (let s = from; ; s = Math.min(to, s + 4)) { most = Math.max(most, halfWidth(road, s, 1), halfWidth(road, s, -1)); if (s >= to) break; }
    wide.set(roof, most);
  }
  return wide.get(roof);
}
export const mouthOf = half => half + 1.4; // half the width of a tunnel, from one wall to the other
// The floor of a tunnel goes on behind its walls, and the walls are thicker than that: whoever leans on
// one, on either side of it, must not stand on what is at the other.
export const BEHIND = 2.6, WALL = 5.2;     // metres

// The shape of a rise at `along` and `across` from its middle, as shares of its size.
export const riseShape = (along, across) => (along * along >= 1 || across * across >= 1 ? 0 : (1 - along * along) ** 2 * (1 - across * across) ** 2);
const reachOver = (height, over) => Math.sqrt(1 - Math.sqrt(over / Math.abs(height)));

// inPlot(x, z): metres to the edge of the road's own plot, from inside.
// `water` comes from waters.js.
export function placesAlong(road, rng, inPlot, water) {
  const { style, length, step, last } = road, straights = road.stretches.filter(s => s.kind === 'straight');
  const chance = share => rng() < share;
  // How many, for so many on average.
  const some = mean => Math.floor(mean) + (chance(mean % 1) ? 1 : 0);
  const out = { passing: [], tunnels: [], bridges: [...water.bridges], lakes: water.lakes, rivers: water.rivers, rises: [], places: [], canyon: null };
  const taken = [{ from: 0, to: NEAR_JUNCTION }, { from: length - NEAR_JUNCTION, to: length }], bulky = []; // bulky: [{ x, z, r }]
  for (const { from, to } of water.bridges) taken.push({ from: from - 40, to: to + 40 });
  const wet = water.rivers.flatMap(r => r.points);
  const free = (from, to) => taken.every(t => to < t.from || from > t.to);
  // Metres to the road from a place, leaving out the part between two of its metres.
  const clear = (x, z, from = -1, to = -1) => {
    let best = Infinity;
    for (let n = 0; n <= last; n += 6) if (n * step < from || n * step > to) best = Math.min(best, (road.x[n] - x) ** 2 + (road.z[n] - z) ** 2);
    return Math.sqrt(best);
  };
  const toWater = (x, z) => wet.reduce((best, p) => Math.min(best, Math.hypot(p.x - x, p.z - z) - p.half), Infinity);
  const apart = (x, z, r) => bulky.every(b => Math.hypot(b.x - x, b.z - z) > b.r + r);

  for (const { from, to } of straights) for (const way of [1, -1]) {
    const [start, end] = way > 0 ? [from, to] : [to, from], atStart = way > 0 ? from === 0 : to === length, atEnd = way > 0 ? to === length : from === 0;
    const open = start + way * (atStart ? SET_OFF : 20), close = end - way * (atEnd ? APPROACH + 30 : 20), room = (close - open) * way - 2 * TAPER;
    if (room < PASSING[0] || !chance(style.passing)) continue;
    const long = Math.min(room, pick(rng, PASSING)), later = (0.5 + rng() / 2) * (room - long) * way, begin = open + later;
    out.passing.push({ way, open: begin, from: begin + way * TAPER, to: begin + way * (TAPER + long), close: begin + way * (2 * TAPER + long) });
  }
  road = { ...road, passing: out.passing };

  // A hill to go under, or a gully to go over. Where a river runs beside the road the hill is a spur
  // that comes down from the other side and ends in a steep bank above the water.
  function rise(height, along, across, room) {
    for (let tries = 0; tries < 20; tries++) {
      const s = NEAR_JUNCTION + along + rng() * (length - 2 * NEAR_JUNCTION - 2 * along), p = at(road, s);
      let wide = Math.min(across, clear(p.x, p.z, s - along - 160, s + along + 160) - 30, inPlot(p.x, p.z) - 20), aside = 0;
      if (wide < 90) continue;
      const sin = Math.sin(p.heading), cos = Math.cos(p.heading), hit = wet.filter(q => Math.abs((q.x - p.x) * sin + (q.z - p.z) * cos) < along + 40);
      const gap = side => hit.reduce((least, q) => { const left = ((q.x - p.x) * cos - (q.z - p.z) * sin) * side; return left > 0 ? Math.min(least, left - q.half - 5) : least; }, Infinity);
      const left = gap(1), right = gap(-1), least = Math.min(left, right);
      if (least < wide) {
        if (height < 0 || least < 22 || Math.max(left, right) < 2 * wide) continue;
        wide = Math.min(wide, 190);
        aside = (wide - least) * (left < right ? -1 : 1);
      }
      const x = p.x + aside * cos, z = p.z - aside * sin, high = height * riseShape(0, aside / wide);
      if (height > 0 && high < COVER * 1.6) continue;
      const half = along * reachOver(high, height > 0 ? COVER : DROP);
      if (!free(s - half - room, s + half + room) || !apart(x, z, Math.hypot(along, wide))) continue;
      // On a bend the road leaves the hill's axis: there has to be enough of it over both ends all the same.
      const over = way => { const q = at(road, s + way * half), dx = q.x - x, dz = q.z - z; return height * riseShape((dx * sin + dz * cos) / along, (dx * cos - dz * sin) / wide); };
      if (height > 0 && Math.min(over(1), over(-1)) < COVER * 0.75) continue;
      out.rises.push({ x, z, heading: p.heading, along, across: wide, height });
      bulky.push({ x, z, r: Math.hypot(along, wide) });
      taken.push({ from: s - half - room, to: s + half + room });
      return { from: s - half, to: s + half };
    }
    return null;
  }
  for (let n = some(style.tunnels); n > 0; n--) {
    const made = rise(pick(rng, [55, 95]), pick(rng, [130, 260]), pick(rng, [200, 320]), 60);
    if (made) out.tunnels.push(made);
  }
  for (let n = some(style.gullies); n > 0; n--) {
    const made = rise(-pick(rng, [14, 34]), pick(rng, [38, 80]), pick(rng, [160, 260]), 40);
    if (made) out.bridges.push({ ...made, over: 'gully' });
  }

  if (road.canyonAt) {
    const p = at(road, road.canyonAt), radius = Math.min(pick(rng, [550, 950]), inPlot(p.x, p.z) * 0.75);
    if (radius > 350) {
      out.canyon = Object.freeze({ x: p.x, z: p.z, radius, height: pick(rng, [45, 100]), wide: pick(rng, [24, 42]) });
      bulky.push({ x: p.x, z: p.z, r: radius * 1.25 });
    }
  }

  // Buildings and the like, on the land beside the road.
  function put(kind, s, side, away, room = 12) {
    const p = beside(road, s, side * (halfWidth(road, s, side) + away));
    if (!free(s - room, s + room) && kind !== 'petrol') return false;
    if (clear(p.x, p.z) < halfWidth(road, s, side) + Math.min(away, 14) - 2 || inPlot(p.x, p.z) < 12) return false;
    if (bulky.some(b => Math.hypot(b.x - p.x, b.z - p.z) < b.r + room) || toWater(p.x, p.z) < room + 6) return false;
    if (out.places.some(q => Math.hypot(q.x - p.x, q.z - p.z) < room * 2)) return false;
    out.places.push({ kind, s, side, x: p.x, z: p.z, heading: p.heading - side * Math.PI / 2 });
    return true;
  }
  const spots = (mean, make) => { for (let n = some(mean); n > 0; n--) for (let tries = 0; tries < 8 && !make(); tries++); };
  const { places } = style, along = () => pick(rng, [NEAR_JUNCTION, length - NEAR_JUNCTION]), either = () => (chance(0.5) ? 1 : -1);
  // A viewpoint lies by a lake, or at the top of a climb.
  const open = (s, side) => { if (free(s - 30, s + 30)) out.places.push({ kind: 'viewpoint', s, side, ...posed(beside(road, s, side * (halfWidth(road, s, side) + 5)), side) }); };
  for (const lake of out.lakes) if (chance(places.viewpoint)) open((lake.from + lake.to) / 2 + pick(rng, [-150, 150]), lake.side);
  let top = 0;
  for (let n = 0; n <= last; n++) if (road.y[n] > road.y[top]) top = n;
  if (road.y[top] - Math.max(road.y[0], road.y[last]) > 25 && chance(places.viewpoint * 1.2)) open(top * step, out.rivers.length && toWater(road.x[top] + 200 * Math.cos(road.heading[top]), road.z[top] - 200 * Math.sin(road.heading[top])) < 200 ? 1 : -1);
  if (!out.places.length) spots(places.viewpoint * 0.6, () => put('viewpoint', along(), either(), 5, 30));
  spots(places.wildlifeCrossing, () => {
    const s = along();
    if (!free(s - 60, s + 60) || Math.abs(at(road, s).curvature) > 1 / 400 || out.passing.some(p => (s - p.open) * (s - p.close) < 0)) return false;
    out.places.push({ kind: 'wildlifeCrossing', s, side: 1, ...at(road, s), heading: at(road, s).heading });
    taken.push({ from: s - 60, to: s + 60 });
    return true;
  });
  spots(places.petrol, () => { const s = pick(rng, [310, 400]); return put('petrol', chance(0.5) ? s : length - s, either(), 16, 22); });
  spots(places.village, () => {
    const middle = along();
    let houses = 0;
    for (let n = 0; n < 22; n++) if (put('house', clamp(middle + pick(rng, [-190, 190]), NEAR_JUNCTION, length - NEAR_JUNCTION), either(), pick(rng, [9, 48]), 9)) houses++;
    return houses > 5;
  });
  spots(places.farm, () => put('farm', along(), either(), pick(rng, [35, 150]), 24));

  for (const list of Object.values(out)) if (Array.isArray(list)) { list.forEach(Object.freeze); Object.freeze(list); }
  return out;
}
const posed = ({ x, z, heading }, side) => ({ x, z, heading: heading - side * Math.PI / 2 });
