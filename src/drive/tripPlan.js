// The country the roadtrip runs through: junctions, the roads between them and
// the spaces in between, where the mountains, the sea and the lakes are.
//
// HOW IT CAN BE ENDLESS AND STILL BE REBUILT ANYWHERE. A road that wanders on from
// the start could only be known by walking it from the start. So this isn't one road
// but a net of them, laid over a honeycomb with sides of about 4.2km:
//
//   cell (i, j)      two junctions: /0, and /1 one side further along
//   junction i/j/w   its place, which road ends there, and how each road sets off. From its
//                    own seed and the places of its three neighbours, which only
//                    need theirs
//   road i/j/e       from junction i/j/0 to one of its three neighbours. From its own seed
//                    and its two junctions
//   space i/j        one of the honeycomb's holes, from its seed and the six roads round it
//
// Nothing needs more than that, so anything can be made first, anywhere, and it
// comes out the same.
//
// NO ROAD EVER CROSSES ANOTHER. Take the middles of the two spaces beside a road, and
// its two ends: those four points are its own plot. Plots don't overlap, and a road
// stays inside its plot, as do its lakes and its river.
//
// NOBODY SLOWS DOWN FOR A JUNCTION. It is a triangle, with three wide bends that each lead from one of
// its roads into another, all of them good for 80km/h and more. The roads themselves stop
// REACH metres from the middle, though their metres are counted from there: `links` go on from
// there. One road, the stem, ends; the other two are one road that runs on. Of those two, one
// always sets off straight and the other winding, so that driving straight on
// never makes a stretch longer than it should be.
//
// WATER RUNS DOWNHILL. Each junction in wet country drains to its lowest neighbour, along the road there.
// So a river follows a road, passes the junction and goes on beside the next, and
// others join it. A junction with no lower neighbour has a lake. See waters.js.
//
// Places along a road are measured in metres from its first junction, along the
// middle. Height is y, and heading as in cityNetwork.js: 0 is +Z, rising is left.

import { createCache, createSlowCache } from './cache.js';
import { growGround } from './massif.js';
import { noise2 } from './noise.js';
import { makeRng } from './rng.js';
import { SIDEWAYS, clamp, reachOf, roundCorners, smooth, smoother, traceRoad, wrap } from './roadShape.js';
import { createRoadIndex, nearestOn } from './roadIndex.js';
import { LANDSCAPES, landscapeById } from './tripStyles.js';
import { placesAlong } from './tripPlaces.js';
import { layWater, planWater } from './waters.js';

const SIDE = 4200;           // metres, of the honeycomb
const SHIFT = 0.14;          // how far a junction may be from its even place, as a share of that
const STEP = 1.9;            // metres between the points of a road's middle line, so that lanes stay under 2
const REGION = 15000, BLEND = 700, WANDER = 2600; // metres: one landscape, the change to the next, and how uneven the border is

// Rhythm
export const STRAIGHT = [600, 2500], WINDING = [1000, 3000]; // metres
const END = 850;             // the least for a straight at a road's end, where the first part of it isn't there
const SHORTEST = 2700;       // metres of a whole road
const TIME = [126, 260];     // seconds it takes to drive, so with the junctions 2 to 4.5 minutes
const BOTH = 1750;           // the longest straights at both ends of one road
const FAR = 1750;            // between the straights at its ends: then there is room for another
export const REACH = 240;    // metres from the middle of a junction to where its bends begin
const STUB = [250, 330];     // straight before a junction where the road otherwise winds
const SWEEP = [0.6, 1.15], TIGHTEST = 1.27; // radians: how far the road that runs on turns there; and the most that any of the three bends does
const EASE = 0.2;            // share of such a bend in which it eases in, and out
const LONGEST_REST = 480;    // straight between two bends that still counts as winding
const APART = 110;           // metres between parts of a road that aren't next to each other
const LONG_BEND = { swing: [30, 42], leg: 620, radius: [320, 480] };

// Height
const LEVEL = 52, SWELL_SIZE = 7000; // metres: the valleys' own height
export const FLAT = 250;     // metres from a junction in which the road is level
const STEEPEST = 0.066;
const CREST = 4e-4;          // the most the slope changes per metre: 0.3 m/s² at 100km/h
const CORNER = 100;          // metres from a road to the middle of a river that goes round a junction
const DRY = 9, CLIFFS = 32;  // metres above zero, at least; and by the sea

// How much is kept: enough for all that can be seen from one place, 24km around.
const KEPT_ROADS = 420, KEPT_SPACES = 110;

const SQ = Math.sqrt(3) / 2;
const AROUND = SIDE * (1 + SHIFT) + 260; // metres from the middle of a space to where nothing of it is left
const DIRS = [[0, 1], [-SQ, -0.5], [SQ, -0.5]]; // from /0 to its three neighbours, in sides
const ids = id => id.split('/').map(Number);
const pick = (rng, [a, b]) => a + (b - a) * rng();
const left = (a, b, p) => (b.x - a.x) * (p.z - a.z) - (b.z - a.z) * (p.x - a.x); // over the length: metres to one side

// `landscape` is where it begins. With `travel` it leads on through all of them.
export function createTripPlan(seed, landscape = 'rockies', { travel = false } = {}) {
  const home = LANDSCAPES.indexOf(landscapeById(landscape));
  const rngFor = name => makeRng(`${seed}/${landscape}/${name}`), seedFor = name => Math.floor(rngFor(name)() * 2 ** 32) | 0;
  const seeds = { swell: seedFor('swell'), wanderX: seedFor('wander x'), wanderZ: seedFor('wander z') };
  const order = (() => { // the other landscapes in an order of their own, this one first
    const rng = rngFor('order'), rest = LANDSCAPES.map((_, n) => n).filter(n => n !== home);
    for (let n = rest.length - 1; n > 0; n--) { const m = Math.floor(rng() * (n + 1)); [rest[n], rest[m]] = [rest[m], rest[n]]; }
    return [home, ...rest];
  })();

  // The honeycomb, turned and shifted so that no two trips lie the same way.
  const layout = rngFor('layout'), angle = layout() * 2 * Math.PI, cos = Math.cos(angle) * SIDE, sin = Math.sin(angle) * SIDE;
  const x0 = (layout() - 0.5) * SIDE, z0 = (layout() - 0.5) * SIDE;
  const place = (a, b) => ({ x: x0 + a * cos - b * sin, z: z0 + a * sin + b * cos });
  const evenPlace = (i, j, w) => place(2 * SQ * i + SQ * j, 1.5 * j + w);
  const middleOf = (i, j) => place(2 * SQ * i + SQ * j, 1.5 * j - 1); // of space (i, j)
  // The cell a place is in, more or less.
  function cellAt(x, z) {
    const dx = (x - x0) / SIDE, dz = (z - z0) / SIDE, c = Math.cos(angle), s = Math.sin(angle);
    const b = -dx * s + dz * c, a = dx * c + dz * s, j = Math.round((b - 0.5) / 1.5);
    return { i: Math.round((a - SQ * j) / (2 * SQ)), j };
  }

  // --- Landscapes --------------------------------------------------------------

  const wrapFive = n => ((n % 5) + 5) % 5;
  // No two squares that touch, even at a corner, have the same one.
  const inSquare = (a, b) => order[wrapFive(a + 2 * b)];
  const spot = (x, z) => [
    (x + WANDER * noise2(x / 6000, z / 6000, seeds.wanderX)) / REGION,
    (z + WANDER * noise2(x / 6000, z / 6000, seeds.wanderZ)) / REGION,
  ];
  const landscapeNear = (x, z) => LANDSCAPES[travel ? inSquare(...spot(x, z).map(Math.round)) : home];
  // How much of each landscape there is at a place: a share for each of LANDSCAPES,
  // which add up to 1. The same array every time: copy it to keep it.
  const shares = new Float64Array(LANDSCAPES.length);
  function mixAt(x, z) {
    shares.fill(0);
    if (!travel) { shares[home] = 1; return shares; }
    const [u, v] = spot(x, z), a = Math.floor(u), b = Math.floor(v);
    const s = smooth((u - a - 0.5) * REGION / BLEND + 0.5), t = smooth((v - b - 0.5) * REGION / BLEND + 0.5);
    shares[inSquare(a, b)] += (1 - s) * (1 - t);
    shares[inSquare(a + 1, b)] += s * (1 - t);
    shares[inSquare(a, b + 1)] += (1 - s) * t;
    shares[inSquare(a + 1, b + 1)] += s * t;
    return shares;
  }

  // The height of the valleys, before anything else.
  function levelAt(x, z) {
    const mix = mixAt(x, z);
    let high = 0;
    for (let n = 0; n < mix.length; n++) high += mix[n] * LANDSCAPES[n].valley.high;
    return LEVEL + high * clamp(1.5 * noise2(x / SWELL_SIZE, z / SWELL_SIZE, seeds.swell), -1, 1);
  }

  // --- Junctions ---------------------------------------------------------------

  // The junction at the other end of arm e: from /0 along road e, from /1 back along it.
  const across = (i, j, w, e) => (w === 0
    ? [[i, j, 1], [i, j - 1, 1], [i + 1, j - 1, 1]][e]
    : [[i, j, 0], [i, j + 1, 0], [i - 1, j + 1, 0]][e]);
  const roadOf = (i, j, w, e) => { const [a, b] = w === 0 ? [i, j] : across(i, j, 1, e); return `${a}/${b}/${e}`; };
  const spots = createCache(2048, key => {
    const [i, j, w] = ids(key), rng = rngFor(`spot/${key}`), even = evenPlace(i, j, w);
    const far = SIDE * SHIFT * Math.sqrt(rng()), way = rng() * 2 * Math.PI;
    return { x: even.x + far * Math.sin(way), z: even.z + far * Math.cos(way) };
  });
  const landscapeOfRoad = createCache(2048, key => {
    const [i, j, e] = ids(key), a = evenPlace(i, j, 0), b = evenPlace(...across(i, j, 0, e));
    return landscapeNear((a.x + b.x) / 2, (a.z + b.z) / 2);
  });

  // Where roads climb from each junction to the next, those with w = 1 lie one climb up, and the
  // ones between them none or two. So every road climbs, and often one climb follows another.
  const heights = createCache(2048, key => {
    const [i, j, w] = ids(key), { x, z } = spots.get(key), rng = rngFor(`height of/${key}`);
    const climbAt = (...at) => Math.min(...[0, 1, 2].map(e => landscapeOfRoad.get(roadOf(...at, e)).valley.climb));
    if (w === 1) return levelAt(x, z) + climbAt(i, j, 1) * pick(rng, [0.96, 1.05]);
    return levelAt(x, z) + (rng() < 0.5 ? 0 : 2 * Math.min(...[0, 1, 2].map(e => climbAt(...across(i, j, 0, e)))));
  });
  const heightOf = (i, j, w) => heights.get(`${i}/${j}/${w}`);

  // { id, x, y, z, stem, sides, arms: [{ road, start, heading, straight }], links }. `start` says whether the
  // road's metres are counted from here, and `heading` is the way it sets off from here. links[e] is
  // the middle of the bend between the two other arms, `from` one `to` the other: arrays as a road
  // has them. It begins and ends REACH metres out, is level, and `inner` is the side the middle is on, 1 left.
  const junctions = createCache(1024, id => {
    const [i, j, w] = ids(id), rng = rngFor(`junction/${id}`), { x, z } = spots.get(id);
    const roads = [0, 1, 2].map(e => roadOf(i, j, w, e)), sides = roads.map(r => landscapeOfRoad.get(r).side);
    // Where cars change sides, it's the road that ends here that differs, so the other two
    // run on as if nothing happened.
    const odd = [0, 1, 2].find(e => sides[e] !== sides[(e + 1) % 3] && sides[e] !== sides[(e + 2) % 3]);
    const stem = odd ?? Math.floor(rng() * 3), [p, q] = [(stem + 1) % 3, (stem + 2) % 3];
    const towards = [0, 1, 2].map(e => { const o = spots.get(across(i, j, w, e).join('/')); return Math.atan2(o.x - x, o.z - z); });
    const between = towards[p] + wrap(towards[q] - towards[p]) / 2, side = Math.sign(wrap(towards[p] - between)); // the way between the two
    const heading = [], bend = pick(rng, SWEEP), slant = pick(rng, [-1, 1]) * (TIGHTEST - (Math.PI - bend) / 2);
    heading[p] = wrap(between + side * (Math.PI - bend) / 2);
    heading[q] = wrap(between - side * (Math.PI - bend) / 2);
    heading[stem] = wrap(between + Math.PI + slant);
    const first = rng() < 0.5 ? p : q, straight = [0, 1, 2].map(e => (e === stem ? rng() < landscapeOfRoad.get(roads[e]).straight.stem : e === first));
    return Object.freeze({
      id, x, y: heightOf(i, j, w), z, stem, sides, links: [0, 1, 2].map(e => linkOf(x, z, heading, (e + 1) % 3, (e + 2) % 3)),
      arms: [0, 1, 2].map(e => Object.freeze({ road: roads[e], start: w === 0, heading: heading[e], straight: straight[e] })),
    });
  });

  // The bend from arm e to arm f: as wide as fits.
  function linkOf(x, z, headings, e, f) {
    const end = h => ({ x: x + REACH * Math.sin(h), z: z + REACH * Math.cos(h) });
    const heading = wrap(headings[e] + Math.PI), angle = wrap(headings[f] - heading), size = Math.abs(angle), length = REACH / reachOf(size, EASE), radius = length * (1 - EASE) / size;
    const line = traceRoad(end(headings[e]), heading, end(headings[f]), { bends: [{ from: 0, length, angle, ramp: EASE, radius }], length }, STEP);
    return Object.freeze({ from: e, to: f, inner: -Math.sign(angle), radius, length, ...line });
  }

  // --- Which way water runs --------------------------------------------------------

  // Where a junction's water goes: along arm `out`, or, in a `sink`, nowhere: then a
  // lake lies along that road. null in dry country.
  const drains = createCache(2048, key => {
    const [i, j, w] = ids(key), here = heights.get(key);
    let out = -1, low = Infinity;
    for (const e of [0, 1, 2]) {
      const y = heights.get(across(i, j, w, e).join('/'));
      if (landscapeOfRoad.get(roadOf(i, j, w, e)).river && y < low) { low = y; out = e; }
    }
    return out < 0 ? null : { out, sink: low >= here };
  });
  // The arms along which water comes to a junction.
  const inflows = key => {
    const [i, j, w] = ids(key);
    return [0, 1, 2].filter(e => {
      const from = drains.get(across(i, j, w, e).join('/'));
      return from && from.out === e && !from.sink && landscapeOfRoad.get(roadOf(i, j, w, e)).river;
    });
  };
  // How many junctions' water leaves a junction, looking a few back.
  const gathered = (key, depth = 4) => {
    const [i, j, w] = ids(key);
    return 1 + (depth ? inflows(key).reduce((sum, e) => sum + gathered(across(i, j, w, e).join('/'), depth - 1), 0) : 0);
  };
  // Between arms e and f of a junction: on which side of e that is, looking away from the junction
  // (1 left), and the place where a river goes round the corner, heading from e to f.
  function corner(junction, e, f) {
    const turn = n => { const d = junction.arms[n].heading - junction.arms[e].heading; return d - 2 * Math.PI * Math.floor(d / (2 * Math.PI)); };
    const isLeft = turn(f) < turn(3 - e - f), half = (isLeft ? turn(f) : 2 * Math.PI - turn(f)) / 2, side = isLeft ? 1 : -1;
    const heading = junction.arms[e].heading + side * half, d = CORNER / Math.sin(half);
    return { side, x: junction.x + d * Math.sin(heading), z: junction.z + d * Math.cos(heading), heading: heading + side * Math.PI / 2 };
  }
  // What waters.js has to know of the junction at the start or the end of a road.
  function waterAtEnd(key, e) {
    const drain = drains.get(key);
    if (!drain) return { out: null, lake: false, ins: [], order: 0 };
    const junction = junctions.get(key), flip = junction.arms[e].start ? 1 : -1, [i, j, w] = ids(key);
    const seen = f => { const c = corner(junction, e, f); return { side: c.side * flip, x: c.x, z: c.z, heading: c.heading }; };
    return {
      leaves: drain.out === e && !drain.sink, lake: drain.out === e && drain.sink, // its water goes along this road
      out: drain.out === e ? null : seen(drain.out),
      ins: inflows(key).filter(f => f !== e).map(f => ({ ...seen(f), order: gathered(across(i, j, w, f).join('/')) })),
      order: gathered(key),
    };
  }

  // --- Roads -------------------------------------------------------------------

  function plotOf(i, j, e) {
    const around = [[i, j], [i, j + 1], [i - 1, j + 1]], beside = [0, 1, 2].filter(n => n !== e).map(n => around[n]);
    return { spaces: beside.map(s => s.join('/')), middles: beside.map(s => middleOf(...s)) };
  }

  const ahead = (p, heading, d, left = 0) => ({ x: p.x + d * Math.sin(heading) + left * Math.cos(heading), z: p.z + d * Math.cos(heading) - left * Math.sin(heading) });

  // One try at a road, as a chain of corners to be rounded off. null if there is no room.
  function chain(rng, style, a, b, calm, winding, late) {
    const { wind, straight } = style, { canyon } = winding;
    // Two long ones would leave no room to wind in between.
    const [least, most] = style.straight.end, both = a.arm.straight && b.arm.straight, longest = late ? 1300 : both ? Math.min(most, BOTH) : most;
    const lead = arm => (arm.straight ? END + (pick(rng, [Math.min(least, longest - 300), longest]) - END) * Math.min(1, calm) : pick(rng, STUB));
    const from = { p: ahead(a, a.arm.heading, lead(a.arm)), heading: a.arm.heading };
    const to = { p: ahead(b, b.arm.heading, lead(b.arm)), heading: wrap(b.arm.heading + Math.PI) };
    const dx = to.p.x - from.p.x, dz = to.p.z - from.p.z, d = Math.hypot(dx, dz), way = Math.atan2(dx, dz);
    const between = (share, aside) => ahead(from.p, way, d * pick(rng, share), d * pick(rng, aside));
    const links = [];
    if ((both && d > FAR && rng() < 0.6) || (!both && (!(a.arm.straight || b.arm.straight) || ((calm !== 1 || straight.more > 0.5) && rng() < straight.more)))) {
      // A straight in the middle, unless there is one at the end already. Then it may help a long way round.
      const heading = way + pick(rng, [-0.6, 0.6]) * calm, half = (STRAIGHT[0] + (pick(rng, style.straight.middle) - STRAIGHT[0]) * Math.min(1, calm)) / 2;
      const middle = between([0.36, 0.64], [-0.12, 0.12]);
      links.push([from, { p: ahead(middle, heading, -half), heading }], [{ p: ahead(middle, heading, half), heading }, to]);
    } else links.push([from, to]);

    let points = [{ x: a.x, z: a.z }], radii = new Map();
    for (const link of links) {
      const [s, t] = link, gap = Math.hypot(t.p.x - s.p.x, t.p.z - s.p.z);
      if (gap < 500) return null;
      // A curve that leads from one to the other, and corners to either side of it.
      const curve = u => {
        const v = 1 - u, c1 = ahead(s.p, s.heading, gap * 0.36), c2 = ahead(t.p, t.heading, -gap * 0.36);
        const at = k => v * v * v * s.p[k] + 3 * v * v * u * c1[k] + 3 * v * u * u * c2[k] + u * u * u * t.p[k];
        const go = k => v * v * (c1[k] - s.p[k]) + 2 * v * u * (c2[k] - c1[k]) + u * u * (t.p[k] - c2[k]);
        const e = Math.hypot(go('x'), go('z'));
        return { x: at('x'), z: at('z'), lx: go('z') / e, lz: -go('x') / e };
      };
      const bow = pick(rng, [-0.16, 0.16]) * calm * gap; // and it needn't go the shortest way
      // It builds up to where it is tightest and lets go again: 0 easy, 1 tight. How far, and where, differs.
      const tightest = pick(rng, [0.22, 0.78]), drama = canyon ? 1.3 : pick(rng, [0.8, 1.4]), wide = pick(rng, [0.4, 0.8]);
      const tight = u => clamp(drama * smooth(1 - Math.abs(u - tightest) / wide) + pick(rng, [-0.12, 0.12]), 0, 1);
      const mix = ([easy, hard], t) => easy + (hard - easy) * t;
      const legs = [];
      for (let sum = 0; sum < gap; sum += legs.at(-1).length) {
        const t = tight(sum / gap), swing = mix(wind.swing, t) * pick(rng, [0.8, 1.2]) * Math.min(calm, 1.2) * Math.PI / 180;
        legs.push({ length: mix(wind.leg, t) * pick(rng, [0.8, 1.2]) * Math.cos(swing), swing, t });
      }
      if (legs.length < 3) return null;
      // Corner n lies between legs n - 1 and n. The first and the last are on the straights' own lines.
      const sweep = rng() < wind.sweep && legs.length > 4 ? 2 + Math.floor(rng() * (legs.length - 3)) : -1;
      if (sweep > 0) for (const n of [sweep - 1, sweep]) legs[n] = { length: LONG_BEND.leg, swing: pick(rng, LONG_BEND.swing) * Math.PI / 180, t: 0 };
      const total = legs.reduce((sum, leg) => sum + leg.length, 0);
      let side = rng() < 0.5 ? 1 : -1, done = legs[0].length + legs[1].length;
      points.push(ahead(s.p, s.heading, legs[0].length / total * gap * 0.8));
      for (let n = 2; n < legs.length - 1; n++) {
        const reach = (legs[n].length * Math.tan(legs[n].swing) + legs[n - 1].length * Math.tan(legs[n - 1].swing)) / 4;
        const p = curve(done / total), off = side * reach * (n === sweep ? 1.3 : 1) * gap / total + bow * Math.sin(Math.PI * done / total) ** 2;
        radii.set(points.length, n === sweep ? pick(rng, LONG_BEND.radius) : mix(wind.radius, legs[n].t) * pick(rng, [0.85, 1.2]));
        points.push({ x: p.x + p.lx * off, z: p.z + p.lz * off });
        done += legs[n].length;
        if (rng() < wind.alternate || n === sweep) side = -side;
      }
      points.push(ahead(t.p, t.heading, -legs.at(-1).length / total * gap * 0.8));
    }
    points.push({ x: b.x, z: b.z });
    return { points, radii };
  }

  // Whether the corners keep to the plot.
  function fits({ points }, a, b, middles) {
    const plot = [a, middles[0], b, middles[1]], turn = Math.sign(left(plot[0], plot[1], plot[2]));
    for (const p of points.slice(1, -1)) {
      const room = Math.min(95, 0.1 * Math.min(Math.hypot(p.x - a.x, p.z - a.z), Math.hypot(p.x - b.x, p.z - b.z)));
      for (let n = 0; n < 4; n++) {
        const q = plot[n], r = plot[(n + 1) % 4];
        if (turn * left(q, r, p) / Math.hypot(r.x - q.x, r.z - q.z) < room) return false;
      }
    }
    return true;
  }
  // Whether the road keeps clear of itself.
  function isClear({ x, z, step, last }) {
    const every = 10;
    for (let n = 0; n <= last; n += every) for (let m = n + every * 2; m <= last; m += every) {
      const d = Math.hypot(x[n] - x[m], z[n] - z[m]);
      if (d < APART && (m - n) * step > 2.4 * APART) return false;
      m += every * Math.max(0, Math.floor((d - APART) / (every * step)) - 1); // it can't come nearer sooner than that
    }
    return true;
  }

  // Straights and winding stretches in turn, from the bends: null if any is too long or too short.
  function rhythm(bends, length) {
    const stretches = [];
    let from = 0;
    const add = (kind, to) => { if (to > from) stretches.push({ kind, from, to }); from = to; };
    for (let n = 0, end = 0; n <= bends.length; n++) {
      const start = n < bends.length ? bends[n].from : length, run = start - end;
      if (run >= STRAIGHT[0]) { add('winding', end); add('straight', start); } else if (run > LONGEST_REST) return null;
      if (n < bends.length) end = bends[n].from + bends[n].length;
    }
    add('winding', length);
    for (const { kind, from: s, to } of stretches) {
      const [least, most] = kind === 'winding' ? WINDING : s === 0 || to === length ? [END, STRAIGHT[1]] : STRAIGHT;
      if (to - s < least || to - s > most) return null;
    }
    return stretches;
  }
  // About how many seconds it takes to drive.
  function timeFor({ bends, length }, stretches, limit) {
    const every = 12, last = Math.ceil(length / every), v2 = new Float64Array(last + 1);
    let k = 0, b = 0;
    for (let n = 0; n <= last; n++) {
      while (k < stretches.length - 1 && n * every > stretches[k].to) k++;
      v2[n] = (limit[stretches[k].kind] / 3.6) ** 2;
      while (b < bends.length && n * every > bends[b].from + bends[b].length) b++;
      if (b < bends.length && n * every > bends[b].from) v2[n] = Math.min(v2[n], SIDEWAYS * bends[b].radius);
    }
    v2[0] = v2[last] = (limit.winding / 3.6) ** 2;
    for (let n = 1; n <= last; n++) v2[n] = Math.min(v2[n], v2[n - 1] + 2.4 * every);
    let time = 0;
    for (let n = last - 1; n >= 0; n--) { v2[n] = Math.min(v2[n], v2[n + 1] + 2.2 * every); time += every / Math.sqrt(v2[n]); }
    return time;
  }

  function* layRoad(id) {
    const [i, j, e] = ids(id), ends = [[i, j, 0], across(i, j, 0, e)].map(n => junctions.get(n.join('/')));
    const [a, b] = ends.map(n => ({ x: n.x, y: n.y, z: n.z, arm: { ...n.arms[e], stem: n.stem === e } })), style = landscapeOfRoad.get(id);
    let { spaces, middles } = plotOf(i, j, e);
    if (left(a, b, middles[0]) > 0) { spaces = [spaces[1], spaces[0]]; middles = [middles[1], middles[0]]; } // the one on its left first
    const rng = rngFor(`road/${id}`), winding = { canyon: rng() < style.canyon };
    const least = Math.max(SHORTEST, 2 * (FLAT + 160) + 1.12 * Math.abs(b.y - a.y) / gradeFor(style, a, b)); // so that it isn't too steep
    const aim = pick(rng, TIME); // some junctions are near, some are far
    let found = null, line = null;
    for (let n = 0; n < 20000 && !found; n++) {
      if (n % 6 === 5) yield;
      // Where that doesn't soon fit, it may wind less or more, and be less straight.
      const calm = n < 30 ? 1 : pick(rng, n < 5000 ? [0.4, 1.35] : [0.1, 2]), late = n > 4000;
      const made = chain(rng, style, ...[a, b].map(end => (late && rng() < 0.5 ? { ...end, arm: { ...end.arm, straight: false } } : end)), calm, winding, late);
      if (!made || !fits(made, a, b, middles)) continue;
      const shape = roundCorners(made.points, corner => made.radii.get(corner) ?? 500, style.wind.tightest);
      if (!shape || shape.bends[0].from < REACH + 8 || shape.length - shape.bends.at(-1).from - shape.bends.at(-1).length < REACH + 8 || shape.length < (n < 5000 ? least : Math.max(SHORTEST, least * 0.96))) continue;
      const stretches = rhythm(shape.bends, shape.length);
      if (!stretches) continue;
      const time = timeFor(shape, stretches, style.limit);
      if (time < TIME[0] * (n < 6000 ? 1 : 0.94) || time > TIME[1] || (n < 150 && Math.abs(time - aim) > 25 + n / 2)) continue;
      line = traceRoad(a, a.arm.heading, b, shape, STEP);
      if (isClear(line)) found = { shape, stretches, tries: n + 1, time };
    }
    if (!found) throw new Error(`No way to lay road ${id} of ${seed}`);
    yield;
    const { shape, stretches } = found, plot = [a, middles[0], b, middles[1]].map(({ x, z }) => ({ x, z })), inPlot = (x, z) => -beyondPlot(plot, x, z);
    const road = {
      id, style, side: style.side, from: ends[0].id, to: ends[1].id, spaces, plot, length: shape.length, bends: shape.bends, stretches,
      tries: found.tries, time: found.time, ...line, y: null,
    };
    const plan = style.river ? planWater(road, rngFor(`water/${id}`), waterAtEnd(road.from, e), waterAtEnd(road.to, e), Math.abs(b.y - a.y) / gradeFor(style, a, b)) : null;
    const even = levels(a, b, line, plan?.lakes ?? []);
    road.y = Float64Array.from(even);
    addWaves(rngFor(`height/${id}`), style, a, b, line, road.y, plan);
    yield;
    const water = plan ? layWater(road, plan, even, inPlot) : { rivers: [], lakes: [], bridges: [] };
    yield;
    // Where it is tightest is where a canyon goes.
    if (winding.canyon) {
      let best = 0;
      for (const { kind, from, to } of stretches) if (kind === 'winding') for (let s = from + 350; s < to - 350; s += 50) {
        const bent = shape.bends.reduce((sum, bend) => sum + Math.abs(bend.angle) * clamp(1 - Math.abs(bend.from + bend.length / 2 - s) / 500, 0, 1), 0);
        if (bent > best) { best = bent; road.canyonAt = s; }
      }
    }
    return Object.freeze(Object.assign(road, placesAlong(road, rngFor(`places/${id}`), inPlot, water)));
  }
  const roads = createSlowCache(KEPT_ROADS, layRoad);

  // Where a road leaves the mountains it may have more to climb than its landscape is used to.
  const gradeFor = (style, a, b) => (Math.abs(b.y - a.y) > 100 ? Math.max(style.grade, STEEPEST) : style.grade);

  // The height it would have without any ups and downs of its own: from one junction's to the
  // other's, and level beside a lake.
  function levels(a, b, { step, last }, lakes) {
    const y = new Float64Array(last + 1), half = Math.round(80 / step), rise = b.y - a.y;
    let w = new Float64Array(last + 1).fill(1);
    for (let n = 0; n <= last; n++) {
      const s = n * step;
      if (Math.min(s, (last - n) * step) < FLAT + 165 || lakes.some(l => s > l.from - 170 && s < l.to + 170)) w[n] = 0;
    }
    // Slopes change gently: an average over 160 metres, twice.
    for (let k = 0; k < 2; k++) {
      const out = new Float64Array(last + 1);
      let sum = 0;
      for (let n = -half; n <= last; n++) {
        if (n + half <= last) sum += w[n + half];
        if (n - half - 1 >= 0) sum -= w[n - half - 1];
        if (n >= 0) out[n] = sum / (2 * half + 1);
      }
      w = out;
    }
    let sum = 0, done = 0;
    for (let n = 0; n < last; n++) sum += (w[n] + w[n + 1]) / 2;
    for (let n = 0; n <= last; n++) { y[n] = a.y + rise * done / sum; if (n < last) done += (w[n] + w[n + 1]) / 2; }
    return y;
  }

  // And its own ups and downs: waves that are made as high as the steepest slope and the
  // sharpest crest allow. Beside a river it only ever rises above the valley floor and comes back to it.
  function addWaves(rng, style, a, b, { step, last }, y, water) {
    const length = step * last, waves = new Float64Array(last + 1);
    const climbs = rng() < style.rise, top = pick(rng, [0.38, 0.62]) * length, over = pick(rng, [0.3, 0.38]) * length;
    const swells = Array.from({ length: 5 }, (_, n) => ({ k: 2 * Math.PI / pick(rng, n < 2 ? [1300, 2600] : [600, 1300]), at: rng() * 2 * Math.PI, high: n < 2 ? 2.4 : pick(rng, [0.3, 1]) }));
    for (let n = 0; n <= last; n++) {
      const s = n * step, d = Math.min(s, length - s) - FLAT;
      if (d <= 0) continue;
      let high = swells.reduce((sum, w) => sum + w.high * Math.sin(w.k * s + w.at), 0);
      if (water) high = (high + Math.sqrt(high * high + 2)) / 2;
      if (climbs) high = high * 0.4 + 14 * smoother(1 - Math.abs(s - top) / over);
      let share = smoother(d / 500);
      if (water) for (const { at, room } of water.calm) share *= 1 - 0.88 * smoother((room + 260 - Math.abs(s - at)) / 260);
      waves[n] = share * high;
    }
    // The biggest share of the waves that breaks no rule anywhere.
    const low = style.sea ? CLIFFS : DRY, far = 4, d = far * step;
    let most = Infinity, steepest = 1e-9;
    const allow = (had, more, limit) => { if (Math.abs(more) > 1e-12) most = Math.min(most, Math.max(0, limit - Math.sign(more) * had) / Math.abs(more)); };
    for (let n = far; n <= last - far; n += 2) {
      const was = (y[n + far] - y[n - far]) / (2 * d), more = (waves[n + far] - waves[n - far]) / (2 * d);
      steepest = Math.max(steepest, Math.abs(more));
      allow(was, more, gradeFor(style, a, b) * 1.04);
      allow((y[n + far] + y[n - far] - 2 * y[n]) / (d * d), (waves[n + far] + waves[n - far] - 2 * waves[n]) / (d * d), CREST * 1.25);
      if (waves[n] < 0) most = Math.min(most, Math.max(0, y[n] - low) / -waves[n]);
    }
    const share = Math.max(0, Math.min(most, style.grade * style.roll * pick(rng, [0.75, 1.3]) / steepest));
    for (let n = 0; n <= last; n++) y[n] += share * waves[n];
  }

  // --- Spaces ------------------------------------------------------------------

  const roadsRound = (i, j) => [[i, j, 1], [i, j, 2], [i, j - 1, 0], [i, j - 1, 2], [i + 1, j - 1, 0], [i + 1, j - 1, 1]].map(r => r.join('/'));

  // Places at the ends of straights where a mountain would stand right in front of a driver.
  function sights(middle, around, clear, many, near) {
    const views = [], found = [];
    for (const road of around) for (const { kind, from, to } of road.stretches) {
      if (kind !== 'straight') continue;
      for (const [n, way] of [[Math.round(to / road.step), 1], [Math.round(from / road.step), -1]]) {
        views.push({ x: road.x[n], z: road.z[n], fx: Math.sin(road.heading[n]) * way, fz: Math.cos(road.heading[n]) * way, length: to - from });
      }
    }
    views.sort((p, q) => q.length - p.length);
    for (const v of views) {
      if (found.length >= many) break;
      const along = (middle.x - v.x) * v.fx + (middle.z - v.z) * v.fz, miss = Math.abs((middle.x - v.x) * v.fz - (middle.z - v.z) * v.fx);
      if (along < 600 || miss > SIDE * 0.6) continue;
      let best = null;
      for (let d = Math.max(400, along - 1500); d < along + 1500; d += 150) {
        const x = v.x + v.fx * d, z = v.z + v.fz * d;
        if (Math.hypot(x - middle.x, z - middle.z) > SIDE * 0.62) continue;
        const room = clear(x, z), score = room - near * d;
        if (found.some(p => Math.hypot(p.x - x, p.z - z) < (near ? 500 : 900))) continue;
        if (!best || score > best.score) best = { x, z, room, score };
      }
      if (best) found.push(best);
    }
    return found;
  }
  // Metres to the nearest of the roads round a space.
  function clearOf(around, every) {
    const ring = [];
    for (const road of around) for (const line of [road, ...junctions.get(road.from).links, ...junctions.get(road.to).links]) {
      for (let n = 0; n <= line.last; n += every) ring.push(line.x[n], line.z[n]);
    }
    return (x, z) => {
      let best = Infinity;
      for (let n = 0; n < ring.length; n += 2) best = Math.min(best, (ring[n] - x) ** 2 + (ring[n + 1] - z) ** 2);
      return Math.sqrt(best);
    };
  }
  // Towers and buttes stand where the straights point, and wherever else there is room.
  function* raise(rng, { mountains }, middle, around) {
    const peaks = [], clear = clearOf(around, 12);
    yield;
    const add = (x, z, room, height, width, aimed) => {
      if (room < width / 2 + mountains.near) return false;
      peaks.push(Object.freeze({ x, z, height, foot: width / 2, kind: mountains.kind, turn: rng() * 2 * Math.PI, aimed }));
      return true;
    };
    for (const { x, z, room } of sights(middle, around, clear, mountains.aimed, 0.5)) add(x, z, room, pick(rng, mountains.height), pick(rng, mountains.width), true);
    yield;
    const count = Math.round(pick(rng, mountains.more));
    for (let n = 0, tries = 0; n < count && tries < count * 6; tries++) {
      const way = rng() * 2 * Math.PI, far = Math.sqrt(rng()) * SIDE, x = middle.x + far * Math.sin(way), z = middle.z + far * Math.cos(way);
      const room = clear(x, z), width = Math.min(pick(rng, mountains.width), 2 * (room - mountains.near));
      if (tries % 4 === 3) yield;
      if (width < mountains.width[0] || !inside(x, z, around)) continue;
      if (add(x, z, room, Math.min(pick(rng, mountains.height), width * 0.75), width, false)) n++;
    }
    return peaks;
  }
  // Inside the ring of roads: the angle they go round it by.
  function inside(x, z, around) {
    let total = 0;
    for (const road of around) {
      let a = Math.atan2(road.x[0] - x, road.z[0] - z), sum = 0;
      for (let n = 40; ; n += 40) {
        const m = Math.min(n, road.last), b = Math.atan2(road.x[m] - x, road.z[m] - z);
        sum += wrap(b - a);
        a = b;
        if (m === road.last) break;
      }
      // Seen from the middle, every other road runs the other way round.
      total += road.windsLeft ? sum : -sum;
    }
    return Math.abs(total) > Math.PI;
  }

  // { id, x, z, style, sea, peaks, ground }: `ground` is a grid of heights (see massif.js) where there is
  // a massif, and null elsewhere. A sea has land all round it: of the three spaces
  // that meet at a junction only one can be sea, so that no road has water on both sides.
  const shore = seedFor('shore');
  const spaces = createSlowCache(KEPT_SPACES, function* (id) {
    const [i, j] = ids(id), middle = middleOf(i, j), style = landscapeNear(middle.x, middle.z), rng = rngFor(`space/${id}`);
    const around = [];
    for (const [n, name] of roadsRound(i, j).entries()) {
      while (!roads.step(name)) yield;
      around.push(Object.assign(Object.create(roads.get(name)), { windsLeft: [1, 0, 0, 1, 1, 0][n] === 1 }));
      yield;
    }
    const sea = style.sea && (((i - j + shore) % 3) + 3) % 3 === 0 && around.every(road => road.style === style);
    let peaks = [], ground = null;
    if (!sea && style.mountains.kind === 'massif') {
      const { mountains } = style, clear = clearOf(around, 40), aims = sights(middle, around, clear, mountains.aimed, 0), floor = [];
      yield;
      for (const road of around) {
        const way = road.windsLeft ? -1 : 1, inward = n => ({ inX: way * Math.cos(road.heading[n]), inZ: -way * Math.sin(road.heading[n]) });
        for (let n = 0; n <= road.last; n += 12) floor.push({ x: road.x[n], z: road.z[n], y: road.y[n], r: mountains.near, ...inward(n) });
        for (const { points } of road.rivers) for (const p of points) {
          let best = Infinity, at = 0;
          for (let n = 0; n <= road.last; n += 12) { const d = (road.x[n] - p.x) ** 2 + (road.z[n] - p.z) ** 2; if (d < best) { best = d; at = n; } }
          const { inX, inZ } = inward(at);
          if ((p.x - road.x[at]) * inX + (p.z - road.z[at]) * inZ > 0) floor.push({ x: p.x, z: p.z, y: p.level + 2, r: p.half + 45 });
        }
        yield;
      }
      ground = yield* growGround({ middle, reach: AROUND, floor, shape: { ...mountains, height: pick(rng, mountains.height) }, aims, seed: seedFor('massif') });
      peaks = ground.tops.filter(p => inside(p.x, p.z, around)).map(p => Object.freeze({ ...p, kind: 'massif', aimed: aims.some(a => Math.hypot(a.x - p.x, a.z - p.z) < 700) }));
    } else if (!sea) peaks = yield* raise(rng, style, middle, around);
    yield;
    return Object.freeze({ id, x: middle.x, z: middle.z, style, sea, peaks: Object.freeze(peaks), ground });
  });

  // --- What is near a place ------------------------------------------------------

  // The roads whose plots come within `reach` of a place, nearest first: [{ id, from }].
  const plots = createCache(1024, key => {
    const [i, j] = ids(key);
    return [0, 1, 2].map(e => {
      const p = spots.get(`${i}/${j}/0`), q = spots.get(across(i, j, 0, e).join('/')), { middles } = plotOf(i, j, e);
      return { id: `${key}/${e}`, plot: [p, middles[0], q, middles[1]], x: (p.x + q.x) / 2, z: (p.z + q.z) / 2 };
    });
  });
  function plotsNear(x, z, reach) {
    const { i, j } = cellAt(x, z), list = [], span = Math.ceil(reach / SIDE / 1.5) + 1;
    for (let a = i - span; a <= i + span; a++) for (let b = j - span; b <= j + span; b++) for (const p of plots.get(`${a}/${b}`)) {
      if ((p.x - x) ** 2 + (p.z - z) ** 2 > (reach + SIDE * 0.95) ** 2) continue;
      const from = Math.max(0, beyondPlot(p.plot, x, z));
      if (from <= reach) list.push({ id: p.id, from });
    }
    return list.sort((p, q) => p.from - q.from);
  }
  function spacesNear(x, z, reach) {
    const { i, j } = cellAt(x, z), list = [], span = Math.ceil(reach / SIDE) + 1;
    for (let a = i - span; a <= i + span; a++) for (let b = j - span; b <= j + span; b++) {
      const m = middleOf(a, b);
      if (Math.hypot(m.x - x, m.z - z) < reach + SIDE * (1 + SHIFT)) list.push(`${a}/${b}`);
    }
    return list;
  }
  const farFrom = (id, x, z) => { const m = middleOf(...ids(id)); return Math.hypot(m.x - x, m.z - z); };
  // The three spaces whose middles are nearest: a place is in one of them.
  function spacesAround(x, z) {
    const { i, j } = cellAt(x, z), found = [];
    for (let a = i - 2; a <= i + 2; a++) for (let b = j - 1; b <= j + 2; b++) {
      const m = middleOf(a, b), d = (m.x - x) ** 2 + (m.z - z) ** 2;
      if (found.length < 3 || d < found[2].d) { found.push({ d, a, b }); found.sort((p, q) => p.d - q.d); found.length = Math.min(3, found.length); }
    }
    return found.map(({ a, b }) => `${a}/${b}`);
  }
  const index = createRoadIndex({ plotsNear, road: id => roads.get(id), stepRoad: roads.step });
  // Does one more piece of the work that `closest` and `spaceOf` need for the tile a place is on. True when it's all done.
  function stepPlace(x, z) {
    if (!index.step(x, z)) return false;
    for (const { road, from, to } of index.at(x, z)) for (const end of [from === 0 && road.from, to === road.last && road.to]) {
      if (end) for (const arm of junctions.get(end).arms) if (!roads.step(arm.road)) return false;
    }
    return true;
  }
  // The nearest road. Its `distance` is to where there is a road to drive on: close to a junction that is one of its
  // three bends, and between them it's 0. `s` and `left` are the road's own, even where it isn't there.
  function closest(x, z) {
    const near = index.closest(x, z), { road, s } = near, short = Math.min(s, road.length - s);
    if (short > REACH + 300) return near;
    const { links } = junctions.get(s < road.length / 2 ? road.from : road.to);
    let best = short < REACH ? Infinity : near.distance, within = short < REACH;
    for (const link of links) {
      const { left, distance } = nearestOn(link, x, z);
      if (left * link.inner < 0) within = false;
      best = Math.min(best, distance);
    }
    near.distance = within ? 0 : best;
    return near;
  }
  // Which space a place is in, from what `closest` said of it. Where a road's end is nearest, being left or
  // right of that road doesn't tell: then it's between two of the junction's arms.
  function spaceOf(near, x, z) {
    const { road, s, left: aside } = near, end = s < 1 ? road.from : s > road.length - 1 ? road.to : null;
    if (!end) return road.spaces[aside > 0 ? 0 : 1];
    const j = junctions.get(end), way = Math.atan2(x - j.x, z - j.z), turn = 2 * Math.PI;
    let first = null, last = null, least = Infinity, most = -Infinity; // the arms to either side
    for (const arm of j.arms) {
      const d = arm.heading - way, on = d - turn * Math.floor(d / turn);
      if (on < least) { least = on; first = arm; }
      if (on > most) { most = on; last = arm; }
    }
    const { spaces: others } = roads.get(last.road);
    return roads.get(first.road).spaces.find(id => others.includes(id));
  }
  const junctionsOf = road => [junctions.get(road.from), junctions.get(road.to)];

  return {
    seed, landscape, travel, landscapes: LANDSCAPES,
    junction: id => junctions.get(id), road: id => roads.get(id), space: id => spaces.get(id), junctionsOf,
    stepRoad: roads.step, stepSpace: spaces.step, stepPlace, hasRoad: roads.has, hasSpace: spaces.has,
    plotsNear, spacesNear, spacesAround, farFrom, reach: AROUND, levelAt, mixAt, landscapeNear, styleOf: id => landscapeOfRoad.get(id), closest, spaceOf, piecesNear: index.piecesNear, seedFor,
    rushed: () => roads.rushed + spaces.rushed,
    kept: () => ({ tiles: index.kept(), plots: plots.size, spots: spots.size, roads: roads.size, junctions: junctions.size, spaces: spaces.size }),
  };
}

// Metres to a plot's edge: positive outside it, negative inside.
function beyondPlot(plot, x, z) {
  const p = { x, z }, turn = Math.sign(left(plot[0], plot[1], plot[2]));
  let within = true, best = Infinity;
  for (let n = 0; n < 4; n++) {
    const a = plot[n], b = plot[(n + 1) % 4];
    if (turn * left(a, b, p) < 0) within = false;
    best = Math.min(best, toLeg(a, b, p));
  }
  return within ? -best : best;
}
function toLeg(a, b, p) {
  const dx = b.x - a.x, dz = b.z - a.z, t = clamp(((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz), 0, 1);
  return Math.hypot(p.x - a.x - dx * t, p.z - a.z - dz * t);
}
