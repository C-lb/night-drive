// The rivers and lakes beside one road. Which way water runs, and what comes and goes
// at the road's ends, is settled between the junctions (see tripPlan.js): a river
// passes a junction at a place and in a direction that the roads on both sides know.
//
//   rivers   [{ points: [{ x, z, level, half }] }]   downstream; `half` is half the width. A
//            lake is a wide, level part of a river: everything within `half` of a point
//   lakes    [{ from, to, side, level, width }]      where those parts lie along the road, in metres; side as in places
//   bridges  where the road crosses a river
//
// planWater decides what there will be, before the road has heights: a road is
// level beside a lake, and low where it crosses. layWater then finds the way for it.

import { clamp, smooth, smoother } from './roadShape.js';

export const DROP = 4.5;                  // metres from the road's height, without its own ups and downs, to the water
const CLEAR = 13;                       // metres from the road's middle to a bank, at least, besides half the road's width
const ACROSS = 75;                      // metres along the road in which a river goes from one side to the other
const BANKS = 14;                       // metres that a bridge goes on beyond the water
const LAKE = [1000, 2600];              // metres long
const NEAR = 250, MOUTH = 335;          // metres from a junction to a lake, and to the first bridge
const VALLEY = 260;                     // the river follows the road's way averaged over twice this, not every bend
const pick = (rng, [a, b]) => a + (b - a) * rng();

// `start` and `end` say what water does at the road's ends: { leaves, lake, out, ins, order }.
// `climb`: metres of road that it takes to climb from one end to the other.
export function planWater(road, rng, start, end, climb) {
  const { length, step, last, style } = road, { wide, lake: widens, lakes: widths } = style.river;
  // A road is level beside a lake, so where it climbs there is less room for one.
  let level = length - 1080 - 1.08 * climb;
  const half = order => (wide[0] + (wide[1] - wide[0]) * clamp((order - 1) / 5, 0, 1)) / 2;
  const plan = { strands: [], lakes: [], calm: [], phase: rng() * 100 };

  // The best place to cross between two metres of the road: straight, and away from lakes.
  function crossing(from, to) {
    let best = null;
    for (let s = Math.max(from, MOUTH); s <= Math.min(to, length - MOUTH); s += 25) {
      let bent = 0;
      for (let d = -120; d <= 120; d += 20) bent = Math.max(bent, Math.abs(road.curvature[clamp(Math.round((s + d) / step), 0, last)]));
      const price = bent * 400 + rng() * 0.8 + (plan.lakes.some(l => s > l.from - 260 && s < l.to + 260) ? 50 : 0) + (plan.calm.some(c => Math.abs(c.at - s) < 420) ? 50 : 0);
      if (!best || price < best.price) best = { s, price };
    }
    if (best) plan.calm.push({ at: best.s, room: 90 });
    return best?.s ?? null;
  }
  const addLake = (from, to, side) => { plan.lakes.push({ from, to, side, width: pick(rng, widths) }); plan.calm.push({ at: (from + to) / 2, room: (to - from) / 2 }); };

  // Lakes where water comes together and goes no further, with the lake along this road.
  for (const [here, way] of [[start, 1], [end, -1]]) {
    if (!here.lake) continue;
    const other = way > 0 ? end : start, long = clamp(level, 160, Math.min(pick(rng, LAKE), (other.lake ? 0.36 : 0.58) * length)), side = here.ins[0]?.side ?? (rng() < 0.5 ? 1 : -1);
    const from = way > 0 ? NEAR : length - NEAR - long;
    addLake(from, from + long, side);
    level -= long + 340;
    here.shore = { side, from, to: from + long };
  }
  const flows = start.leaves ? 1 : end.leaves ? -1 : 0, up = flows < 0 ? end : start, down = flows < 0 ? start : end;
  const along = t => (flows < 0 ? length - t : t); // metres driven downstream to metres along the road
  if (flows) {
    const side = down.shore?.side ?? down.out?.side ?? 1, till = down.shore ? length - (down.shore.to - down.shore.from) - NEAR : length;
    const main = up.ins.find(i => i.side === side) ?? up.ins[0] ?? null, more = up.ins.filter(i => i !== main);
    const crossings = main && main.side !== side ? 1 : more.length, at = crossings ? crossing(...[along(MOUTH), along(Math.min(till - 300, length * 0.62))].sort((p, q) => p - q)) : null;
    const strand = { flows, from: main ?? null, to: down.shore ? null : down.out, begin: main ? 0 : 0.24 * length, end: down.shore ? till + 260 : length, side, half: half(up.order), start: main ? half(main.order) : 0.25 * half(up.order), cross: main && main.side !== side ? at : null };
    plan.strands.push(strand);
    for (const other of more) plan.strands.push({ flows, from: other, to: null, joins: true, begin: 0, end: (flows > 0 ? at : length - at) + 240, side, half: half(other.order), start: half(other.order), cross: at });
    // On its way it may widen into a lake.
    if (rng() < widens && !down.shore && level > LAKE[0]) {
      const long = Math.min(level, pick(rng, LAKE));
      for (let tries = 0; tries < 10; tries++) {
        const from = pick(rng, [(main ? 420 : 0.24 * length + 500), length - 420 - long]), [s, t] = flows > 0 ? [from, from + long] : [length - from - long, length - from];
        if (from < 420 || (at !== null && at > s - 330 && at < t + 330)) continue;
        addLake(s, t, side);
        break;
      }
    }
  }
  // Where no river comes this way there may be a lake that only the mountains feed.
  if (!flows && !start.lake && !end.lake && rng() < style.river.alone && level > 500) {
    const long = Math.min(level, pick(rng, LAKE)), from = pick(rng, [420, length - 420 - long]);
    if (from > 400) {
      const side = rng() < 0.5 ? 1 : -1;
      addLake(from, from + long, side);
      plan.strands.push({ flows: rng() < 0.5 ? 1 : -1, from: null, to: null, begin: from + 60, end: from + long - 60, side, half: 12, start: 12, cross: null, still: true });
      if (plan.strands[0].flows < 0) Object.assign(plan.strands[0], { begin: length - from - long + 60, end: length - from - 60 });
    }
  }
  // What else comes to a lake at an end: from its own side straight into it, or from the other side, under the road.
  for (const [here, way] of [[start, 1], [end, -1]]) {
    if (!here.shore) continue;
    const { side, from, to } = here.shore, near = way > 0 ? from : length - to;
    // The lake itself, unless a river from the far end runs through it.
    if (!(flows && here === down)) plan.strands.push({ flows: way, from: null, to: null, begin: near + 60, end: near + (to - from) - 60, side, half: 12, start: 12, cross: null, still: true });
    for (const other of here.ins) {
      if (other.side === side) { plan.strands.push({ flows: way, from: other, to: null, begin: 0, end: near + 330, side, half: half(other.order), start: half(other.order), cross: null, still: true }); continue; }
      const at = way > 0 ? MOUTH : length - MOUTH;
      plan.calm.push({ at, room: 90 });
      plan.strands.push({ flows: way, from: other, to: null, begin: 0, end: near + 430, side, half: half(other.order), start: half(other.order), cross: at, still: true });
    }
  }
  return plan;
}

// `even` is the road's height without its own ups and downs, `inPlot` metres to the edge of the road's plot.
export function layWater(road, plan, even, inPlot) {
  const { x, z, y, heading, step, last, length } = road, out = { rivers: [], lakes: [], bridges: [] }, edge = road.style.road.lane * 2 + road.style.road.shoulder;
  // The valley's own way: the road's, averaged.
  const reach = Math.round(VALLEY / step), sumX = new Float64Array(last + 2), sumZ = new Float64Array(last + 2);
  for (let n = 0; n <= last; n++) { sumX[n + 1] = sumX[n] + x[n]; sumZ[n + 1] = sumZ[n] + z[n]; }
  const mean = n => { const w = Math.min(reach, n, last - n), a = n - w, b = n + w + 1; return { x: (sumX[b] - sumX[a]) / (b - a), z: (sumZ[b] - sumZ[a]) / (b - a) }; };
  function valley(s, left) {
    const n = clamp(Math.round(s / step), 0, last), p = mean(n), a = mean(Math.max(0, n - 30)), b = mean(Math.min(last, n + 30)), d = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    return { x: p.x + left * (b.z - a.z) / d, z: p.z - left * (b.x - a.x) / d };
  }
  const evenAt = s => even[clamp(Math.round(s / step), 0, last)];
  const nearest = (p, from = 0, to = last) => {
    let best = Infinity, at = 0;
    for (let n = Math.max(0, from); n <= Math.min(last, to); n += 5) { const d = (x[n] - p.x) ** 2 + (z[n] - p.z) ** 2; if (d < best) { best = d; at = n; } }
    return { d: Math.sqrt(best), at };
  };
  const lakes = plan.lakes.map(l => ({ ...l, level: Math.min(evenAt(l.from), evenAt(l.to)) - DROP }));
  // Half the width at a place along the road, where a lake lies.
  const lakeHalf = s => lakes.reduce((most, l) => {
    const u = (s - l.from) / (l.to - l.from);
    if (u <= 0 || u >= 1) return most;
    const uneven = 0.8 + 0.2 * Math.sin(u * 9 + plan.phase) + 0.12 * Math.sin(u * 23 + 2 * plan.phase);
    return Math.max(most, l.width / 2 * uneven * Math.sin(Math.PI * u) ** 0.55);
  }, 0);

  for (const strand of plan.strands) {
    const { flows, side, cross, begin } = strand, till = strand.end, along = t => (flows < 0 ? length - t : t), points = [];
    const crossT = cross === null ? null : flows < 0 ? length - cross : cross;
    const grows = t => strand.start + (strand.half - strand.start) * smooth((t - begin) / Math.max(400, (strand.joins ? 400 : 700)));
    const halfAt = t => { const lake = lakeHalf(along(t)); return Math.hypot(grows(t), lake); };
    const sideAt = t => (crossT === null ? side : side * (2 * smoother((t - crossT) / (2 * ACROSS) + 0.5) - 1));
    const gapAt = t => edge + CLEAR + 3 + 24 * (0.5 + 0.5 * Math.sin(t / 105 + plan.phase)) * smooth(1 - lakeHalf(along(t)) / 30);
    // Its course, roughly: every 45 metres.
    const course = [];
    const put = (p, t) => course.push({ x: p.x, z: p.z, t });
    if (strand.from) {
      const c = strand.from, h = c.heading, to = valley(along(200), side), way = Math.sign(Math.sin(h) * (to.x - c.x) + Math.cos(h) * (to.z - c.z)) || 1;
      put(c, 0);
      put({ x: c.x + way * 62 * Math.sin(h), z: c.z + way * 62 * Math.cos(h) }, 60);
    } else if (!strand.still) { // a brook from the mountains
      for (const [t, off] of [[-170, 900], [-130, 620], [-60, 360]]) put(valley(along(begin + t), side * off), begin);
    }
    const ends = strand.to ? length - 235 : till;
    for (let t = strand.from ? 235 : begin + (strand.still ? 0 : 60); t <= ends; t += 45) {
      if (crossT !== null && Math.abs(t - crossT) < ACROSS + 20) {
        const s = clamp(Math.round(along(t) / step), 0, last), off = sideAt(t) * (gapAt(t) + grows(t));
        put({ x: x[s] + off * Math.cos(heading[s]), z: z[s] - off * Math.sin(heading[s]) }, t);
      } else put(valley(along(t), Math.sign(sideAt(t)) * (gapAt(t) + halfAt(t))), t);
    }
    if (strand.to) {
      const c = strand.to, from = course.at(-1), way = Math.sign(Math.sin(c.heading) * (from.x - c.x) + Math.cos(c.heading) * (from.z - c.z)) || 1;
      put({ x: c.x + way * 62 * Math.sin(c.heading), z: c.z + way * 62 * Math.cos(c.heading) }, length - 60);
      put(c, length);
    }
    // Clear of the road: pushed away from it wherever it is too near.
    const fixed = p => p.t <= 60 && strand.from || (p.t >= length - 60 && strand.to) || (crossT !== null && Math.abs(p.t - crossT) < ACROSS);
    for (let k = 0; k < 5; k++) for (const p of course) {
      if (fixed(p)) continue;
      const near = nearest(p), high = Math.max(0, y[near.at] - evenAt(near.at * step)), need = halfAt(p.t) + edge + CLEAR + Math.min(70, 0.9 * high) + Math.min(14, 0.12 * halfAt(p.t));
      if (near.d >= need) continue;
      const s = near.at, left = (p.x - x[s]) * Math.cos(heading[s]) - (p.z - z[s]) * Math.sin(heading[s]), own = Math.sign(sideAt(p.t));
      const push = left * own > 0 ? need - near.d : need + near.d;
      p.x += own * push * Math.cos(heading[s]); p.z -= own * push * Math.sin(heading[s]);
    }
    for (let k = 0; k < 2; k++) for (let n = 1; n < course.length - 1; n++) {
      const p = course[n], a = course[n - 1], b = course[n + 1];
      if (fixed(p)) continue;
      p.x += ((a.x + b.x) / 2 - p.x) * 0.45; p.z += ((a.z + b.z) / 2 - p.z) * 0.45;
    }
    // And smoothly: a curve through those places.
    let since = Infinity, low = Infinity;
    for (let n = 0; n < course.length - 1; n++) {
      const a = course[Math.max(0, n - 1)], b = course[n], c = course[n + 1], d = course[Math.min(course.length - 1, n + 2)], span = Math.hypot(c.x - b.x, c.z - b.z), parts = Math.max(1, Math.round(span / 9));
      for (let m = 0; m <= parts; m++) {
        if (m === parts && n < course.length - 2) continue;
        const u = m / parts, cr = k => b[k] + 0.5 * u * (c[k] - a[k] + u * (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k] + u * (3 * (b[k] - c[k]) + d[k] - a[k]))), t = b.t + (c.t - b.t) * u, p = { x: cr('x'), z: cr('z') };
        const isEnd = (n === 0 && m === 0) || (n === course.length - 2 && m === parts), atCross = crossT !== null && Math.abs(t - crossT) < ACROSS;
        let half = atCross ? grows(t) : halfAt(t); // no lake under the road
        since += span / parts;
        if (!isEnd && since < clamp(half * 0.3, 12, 60)) continue;
        const near = nearest(p), room = near.d - edge - CLEAR;
        if (!atCross) half = Math.min(half, Math.max(strand.start, 3, room));
        half = Math.min(half, Math.max(4, inPlot(p.x, p.z) + (t < 300 || t > length - 300 ? 40 : -15)));
        // Never up again, and always well below the road.
        let level = strand.still ? Math.min(evenAt(along(begin + 60)), evenAt(along(till))) - DROP : evenAt(along(t)) - DROP;
        if (!strand.from && !strand.still && n < 3) level += 0.055 * (3 - n - u) * 270;
        if (near.d < 120 && !(!strand.from && n < 3)) level = Math.min(level, y[near.at] - 3.4);
        low = Math.min(low, level);
        points.push(Object.freeze({ x: p.x, z: p.z, level: low, half }));
        since = 0;
      }
    }
    if (points.length > 1) out.rivers.push({ points });
  }
  // A bridge wherever there is water under the road, as long as that is wide, however aslant it runs. Most are where
  // the river changes sides.
  const wet = new Uint8Array(last + 1);
  for (const { points } of out.rivers) for (let m = 1; m < points.length; m++) {
    const p = points[m - 1], q = points[m], dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz), under = edge / 2 + 1, reach = Math.max(p.half, q.half) + under;
    for (let n = 0; n <= last; n++) {
      const px = x[n] - p.x, pz = z[n] - p.z, far = Math.hypot(px, pz) - reach - d;
      if (far > 0) { n += Math.floor(far / step); continue; }
      const t = clamp((px * dx + pz * dz) / (d * d), 0, 1);
      if (Math.hypot(px - dx * t, pz - dz * t) < p.half + (q.half - p.half) * t + under) wet[n] = 1;
    }
  }
  for (let n = 0; n <= last; n++) {
    if (!wet[n]) continue;
    const from = n * step - BANKS, met = out.bridges.at(-1);
    while (n < last && wet[n + 1]) n++;
    const to = n * step + BANKS;
    if (met && from < met.to + 20) met.to = to; else out.bridges.push({ from, to, over: 'river' });
  }
  for (const { from, to, side, level, width } of lakes) out.lakes.push({ from, to, side, level, width });
  return out;
}
