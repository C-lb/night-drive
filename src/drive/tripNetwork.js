// The roadtrip's roads as a graph of lanes, for the same planner, car and traffic
// that drive the city. AXES and SIDES are as in cityNetwork.js.
//
// IDS. `road/i/j/e/way/n/k` is part n of a lane along road i/j/e (see tripPlan.js),
// for cars going `way`: + from its first junction, - towards it. Lane 0 is the one by the
// edge; lane 1, the overtaking lane, is there only on some straights.
// `turn/i/j/w/a/b` leads over junction i/j/w from its arm a to its arm b.
// Either can be rebuilt from its id alone.
//
// LANES LEAD ON INTO LANES. In the city every lane ends at a junction. Here a road is
// several parts long, cut where the limit or the number of lanes changes, and only
// the last part ends at a line. It alone has an `approach`: the name of that line,
// which does for the planner what a light's id does in the city.
//
// NO LIGHTS, AND NO TURN THAT NEEDS BRAKES. A junction's three bends lead from each road into the two
// others, all at 80km/h or more. Cars from the road that ends give way to those on the one that goes
// on, and whoever crosses the oncoming lane gives way to it. `yields` on a way over a junction
// lists the last lanes of those it has to let through; giveWay.js looks at them. The player's own car never
// gives way: see traffic.js for how the others see to that.
//
// OVERTAKING LANES. Coming up to one, the lane by the edge moves out and a second
// opens on its inner side. Only while both run level are they `beside` each
// other. At the end the outer one moves back in and the two become one.
//
// More than a city's segments have: road and span (metres along the road, for whoever
// draws it), ahead (the next line, see aheadOf), approach, sign ('give way' at the line of a road that ends), yields,
// passing (true for an overtaking lane) and merges (true where it ends).

import { createCache } from './cache.js';
import { smoother, wrap } from './roadShape.js';
import { nearestOn } from './roadIndex.js';
import { REACH } from './tripPlan.js';
import { at, widened } from './tripPlaces.js';

const KEPT_SEGMENTS = 512;
const MISFIT = 8;                   // metres (see nearest)
const APPROACH = 372;               // metres of the last part, at least: room to signal
const LONGEST = 620, SHORTEST = 40; // metres of one part
const SPACING = 1.8;                // metres between points along the road; up to 2 on the outside of a bend
const SIDEWAYS = 2.35;              // m/s² over a junction
const MEETS = 3.2;                  // metres between two ways over a junction that are in each other's way

const INT = '(0|-?[1-9]\\d*)';
const LANE_ID = new RegExp(`^road/${INT}/${INT}/([012])/([+-])/(0|[1-9]\\d?)/([01])$`);
const TURN_ID = new RegExp(`^turn/${INT}/${INT}/([01])/([012])/([012])$`);

export function createTripNetwork(plan) {
  const kerbSide = side => (side === 'left' ? 1 : -1);
  const armOf = road => +road.id.split('/')[2];

  // A road's end for cars going `way`: the junction there, and which of its arms this is.
  function endOf(road, way) {
    const junction = plan.junction(way > 0 ? road.to : road.from), arm = armOf(road);
    return { junction, arm, stem: junction.stem === arm };
  }

  // The parts of a road for cars going one way: [{ from, to, limit, lanes, tapers }], in metres driven.
  const parts = createCache(192, key => {
    const road = plan.road(key.slice(0, -1)), way = key.at(-1) === '+' ? 1 : -1, { length } = road, { limit } = road.style;
    const driven = s => (way > 0 ? s : length - s), first = REACH, last = length - REACH;
    const passing = road.passing.filter(p => p.way === way).map(p => ({ open: driven(p.open), from: driven(p.from), to: driven(p.to), close: driven(p.close) }));
    const cuts = [first, last, last - APPROACH, ...passing.flatMap(p => [p.open, p.from, p.to, p.close])];
    // Where the limit changes, unless there is a cut close by.
    for (const { from } of road.stretches.slice(1)) if (cuts.every(c => Math.abs(c - driven(from)) > SHORTEST)) cuts.push(driven(from));
    cuts.sort((a, b) => a - b);
    const winding = road.stretches.filter(s => s.kind === 'winding').map(s => [driven(s.from), driven(s.to)].sort((a, b) => a - b));
    const list = [];
    for (let n = 1; n < cuts.length; n++) {
      const [from, to] = [cuts[n - 1], cuts[n]], count = n === cuts.length - 1 ? 1 : Math.ceil((to - from) / LONGEST);
      const winds = winding.some(([a, b]) => Math.min(b, to) - Math.max(a, from) > 1), zone = passing.find(p => from >= p.open - 0.1 && to <= p.close + 0.1);
      const kind = !zone ? 'plain' : to <= zone.from + 0.1 ? 'opens' : from >= zone.to - 0.1 ? 'closes' : 'passing';
      for (let m = 0; m < count; m++) {
        list.push(Object.freeze({
          from: from + (to - from) * m / count, to: from + (to - from) * (m + 1) / count,
          limit: (winds ? limit.winding : limit.straight) / 3.6, lanes: kind === 'passing' || kind === 'closes' ? 2 : 1, kind,
        }));
      }
    }
    return Object.freeze(list);
  });
  const partsOf = (road, way) => parts.get(road.id + (way > 0 ? '+' : '-'));

  // How far left of the road's middle, as it is measured, lane k is.
  const leftOf = (road, way, k, s) => way * kerbSide(road.side) * road.style.road.lane * (0.5 + (k ? 0 : widened(road, way, s)));
  // A car's place in a lane, so many metres along the road.
  function poseIn(road, way, k, s, level) {
    const p = at(road, s), left = leftOf(road, way, k, s);
    let turn = 0;
    if (!level) turn = Math.atan((leftOf(road, way, k, s + 0.5) - leftOf(road, way, k, s - 0.5)) / (1 - p.curvature * left));
    return {
      x: p.x + left * Math.cos(p.heading), y: p.y, z: p.z - left * Math.sin(p.heading),
      heading: wrap(wrap(p.heading % (2 * Math.PI)) + turn + (way > 0 ? 0 : Math.PI)),
    };
  }
  const isLevel = (part, k) => k === 1 || part.kind === 'plain' || part.kind === 'passing';
  // Metres along a lane between two places given in metres along the road.
  function laneLength(road, way, k, part, from, to) {
    if (isLevel(part, k)) return Math.abs(to - from) - way * leftOf(road, way, k, (from + to) / 2) * (at(road, to).heading - at(road, from).heading);
    let sum = 0;
    for (let n = 0; n < 32; n++) {
      const a = from + (to - from) * n / 32, b = from + (to - from) * (n + 1) / 32;
      sum += Math.hypot(b - a, leftOf(road, way, k, b) - leftOf(road, way, k, a));
    }
    return sum;
  }

  function lanePoints(road, way, k, part, length) {
    const level = isLevel(part, k), count = Math.max(1, Math.ceil((part.to - part.from) / SPACING));
    const points = Array.from({ length: count + 1 }, (_, n) => {
      const driven = part.from + (part.to - part.from) * n / count;
      return { ...poseIn(road, way, k, way > 0 ? driven : road.length - driven, level), s: 0 };
    });
    for (let n = 1; n < points.length; n++) {
      const a = points[n - 1], b = points[n], bend = wrap(b.heading - a.heading);
      b.s = a.s + Math.hypot(b.x - a.x, b.z - a.z) * (1 + bend * bend / 24);
    }
    const stretch = length / points.at(-1).s;
    for (const p of points) p.s *= stretch;
    return points;
  }

  function buildLane(id, roadId, sign, n, k) {
    const road = plan.road(roadId), way = sign === '+' ? 1 : -1, list = partsOf(road, way), part = list[n];
    if (!part || k >= part.lanes) return null;
    const at1 = way > 0 ? part.from : road.length - part.from, at2 = way > 0 ? part.to : road.length - part.to;
    const length = laneLength(road, way, k, part, at1, at2), lane = (m, j) => `road/${roadId}/${sign}/${m}/${j}`;
    const end = n === list.length - 1 ? endOf(road, way) : null;
    const other = part.kind === 'passing' ? lane(n, 1 - k) : null, isLeft = (k === 1) === (road.side === 'right'); // of the other
    let points = null;
    return {
      id, length, limit: part.limit, kind: 'lane', turn: 'straight',
      next: end ? ways(end.junction, end.arm) : [lane(n + 1, list[n + 1].lanes > k ? k : 0)],
      beside: { left: isLeft ? null : other, right: isLeft ? other : null },
      light: null, approach: end ? `line/${end.junction.id}/${end.arm}` : null, sign: end?.stem ? 'give way' : null,
      passing: k === 1, merges: part.kind === 'closes', road: roadId, span: [at1, at2],
      ahead: aheadOf(road, way, part.to),
      // Made when they are first needed: routes are planned far beyond what is driven.
      get points() { return points ??= sealed(lanePoints(road, way, k, part, length)); },
    };
  }
  // The line at the end of a road: { line, after: metres to it from so far along, ways: over the junction there }.
  function aheadOf(road, way, driven) {
    const { junction, arm } = endOf(road, way);
    return { line: `line/${junction.id}/${arm}`, after: road.length - REACH - driven, ways: ways(junction, arm) };
  }
  // Straight on first, which is what cars do when they don't care.
  function ways(junction, arm) {
    const others = [0, 1, 2].filter(b => b !== arm);
    if (arm !== junction.stem) others.sort((a, b) => (a === junction.stem) - (b === junction.stem));
    return others.map(b => `turn/${junction.id}/${arm}/${b}`);
  }

  // Which way a car turns over a junction: 1 left, 0 straight on, -1 right. The two roads that
  // go on count as one, even where that bends a little.
  const angleOver = (junction, a, b) => wrap(junction.arms[b].heading - junction.arms[a].heading - Math.PI);
  const turnOf = (junction, a, b) => (a !== junction.stem && b !== junction.stem ? 0 : Math.sign(angleOver(junction, a, b)));

  // Along one of the junction's bends, on the side that cars keep to.
  function pathOver(junction, a, b) {
    const link = junction.links[3 - a - b], back = link.from !== a, { last } = link, roadA = plan.road(junction.arms[a].road), roadB = plan.road(junction.arms[b].road);
    const out = road => kerbSide(road.side) * road.style.road.lane / 2, first = out(roadA), more = out(roadB) - first, points = [];
    for (let m = 0; m <= last; m++) {
      const n = back ? last - m : m, u = m / last, heading = link.heading[n] + (back ? Math.PI : 0), left = first + more * smoother(u);
      // Its own slope, where the lane moves over: as much as smoother rises, over the length driven.
      const aside = more * 30 * (u * (1 - u)) ** 2 / link.length, along = 1 - (back ? -1 : 1) * link.curvature[n] * left;
      points.push({ x: link.x[n] + left * Math.cos(heading), y: junction.y, z: link.z[n] - left * Math.sin(heading), heading: wrap(wrap(heading % (2 * Math.PI)) + Math.atan2(aside, along)), s: 0 });
    }
    for (let m = 1; m <= last; m++) {
      const p = points[m - 1], q = points[m], bend = wrap(q.heading - p.heading);
      q.s = p.s + Math.hypot(q.x - p.x, q.z - p.z) * (1 + bend * bend / 24);
    }
    const winding = Math.min(roadA.style.limit.winding, roadB.style.limit.winding) / 3.6, radius = link.radius - Math.max(roadA.style.road.lane, roadB.style.road.lane) / 2;
    return { points, limit: Math.min(winding, Math.sqrt(SIDEWAYS * radius)) };
  }

  // Who goes first where two ways meet: those straight on, then those turning off next to
  // their own edge, then those turning off across the oncoming lane, then whoever comes from the road that ends.
  function rank(junction, a, b) {
    if (a === junction.stem) return 0;
    if (b !== junction.stem) return 3;
    return turnOf(junction, a, b) === kerbSide(junction.sides[a]) ? 2 : 1;
  }
  const lastLane = (junction, a) => {
    const { road, start } = junction.arms[a], way = start ? -1 : 1;
    return `road/${road}/${way > 0 ? '+' : '-'}/${partsOf(plan.road(road), way).length - 1}/0`;
  };

  function buildTurn(id, junctionId, a, b) {
    if (a === b) return null;
    const junction = plan.junction(junctionId), { points, limit } = pathOver(junction, a, b), mine = rank(junction, a, b);
    const yields = [];
    for (const c of [0, 1, 2]) {
      if (c === a) continue;
      const first = [0, 1, 2].some(d => d !== c && rank(junction, c, d) > mine && meet(points, pathOver(junction, c, d).points));
      if (first) yields.push(lastLane(junction, c));
    }
    const q = turnOf(junction, a, b), out = junction.arms[b];
    return {
      id, length: points.at(-1).s, limit, kind: 'junction', turn: q > 0 ? 'left' : q < 0 ? 'right' : 'straight',
      next: [`road/${out.road}/${out.start ? '+' : '-'}/0/0`], beside: { left: null, right: null }, light: null,
      approach: null, sign: null, passing: false, yields: Object.freeze(yields), points: sealed(points),
      instead: `turn/${junctionId}/${a}/${3 - a - b}`, // the other way out of the same lane
    };
  }

  const segments = createCache(KEPT_SEGMENTS, id => {
    let made = null;
    const lane = LANE_ID.exec(id), turn = lane ? null : TURN_ID.exec(id);
    if (lane) made = buildLane(id, `${lane[1]}/${lane[2]}/${lane[3]}`, lane[4], +lane[5], +lane[6]);
    if (turn) made = buildTurn(id, `${turn[1]}/${turn[2]}/${turn[3]}`, +turn[4], +turn[5]);
    if (!made) throw new Error(`No such road segment: ${id}`);
    for (const part of [made.next, made.beside, made.ahead, made].filter(Boolean)) Object.freeze(part);
    return made;
  });
  const segment = id => segments.get(id);

  // The closest point of the closest lane of the nearest road, or of a way over a junction.
  // offset is positive to the right of it. With a heading, one going another way counts as further off,
  // as in the city: 8m at right angles, 16m if opposite.
  function nearest(x, z, heading) {
    let bestCost = Infinity, id = null, bestS = 0, bestOffset = 0;
    const misfit = h => (heading === undefined ? 0 : MISFIT * (1 - Math.cos(h - heading)));

    function offerRoad(road, s, left, h, tie) {
      for (const way of [1, -1]) {
        const list = partsOf(road, way), driven = way > 0 ? s : road.length - s, wrong = misfit(way > 0 ? h : h + Math.PI);
        const on = Math.min(list.at(-1).to, Math.max(list[0].from, driven)), beyond = driven - on;
        let n = list.length - 1;
        while (n > 0 && on < list[n].from) n--;
        offerPart(n, on, beyond);
        // A lane that begins or ends a few metres on may be nearer than the one beside it.
        const { lanes, from, to } = list[n];
        if (on - from < 8 && list[n - 1]?.lanes > lanes) offerPart(n - 1, from, driven - from);
        if (to - on < 8 && list[n + 1]?.lanes > lanes) offerPart(n + 1, to, driven - to);

        function offerPart(m, on, beyond) {
          const part = list[m], there = way > 0 ? on : road.length - on;
          for (let k = 0; k < part.lanes; k++) {
            const right = way * (leftOf(road, way, k, there) - left), cost = Math.hypot(right, beyond) + wrong + tie;
            if (cost >= bestCost - 1e-6) continue;
            bestCost = cost;
            id = `road/${road.id}/${way > 0 ? '+' : '-'}/${m}/${k}`;
            bestS = laneLength(road, way, k, part, way > 0 ? part.from : road.length - part.from, there);
            bestOffset = beyond === 0 ? right : Math.sign(right || 1) * Math.hypot(right, beyond);
          }
        }
      }
    }
    const { road, s, left, u } = plan.closest(x, z), n = Math.min(road.last, Math.round(u));
    const end = s < REACH + 40 ? road.from : s > road.length - REACH - 40 ? road.to : null;
    offerRoad(road, s, left, road.heading[n], 0);
    if (end) {
      const junction = plan.junction(end), dx = x - junction.x, dz = z - junction.z;
      for (const arm of junction.arms) {
        if (arm.road === road.id) continue;
        const along = Math.max(0, dx * Math.sin(arm.heading) + dz * Math.cos(arm.heading)), other = plan.road(arm.road);
        const aside = (dx * Math.cos(arm.heading) - dz * Math.sin(arm.heading)) * (arm.start ? 1 : -1);
        offerRoad(other, arm.start ? along : other.length - along, aside, arm.heading + (arm.start ? 0 : Math.PI), 0);
      }
      for (const link of junction.links) {
        const { u, distance } = nearestOn(link, x, z);
        if (distance > bestCost + 12) continue;
        offerTurn(`turn/${end}/${link.from}/${link.to}`, u / link.last);
        offerTurn(`turn/${end}/${link.to}/${link.from}`, 1 - u / link.last);
      }
    }
    function offerTurn(way, share) {
      const { points } = segment(way), middle = Math.round(share * (points.length - 1));
      for (let m = Math.max(1, middle - 6); m <= Math.min(points.length - 1, middle + 7); m++) {
        const a = points[m - 1], b = points[m], dx = b.x - a.x, dz = b.z - a.z;
        const t = Math.min(1, Math.max(0, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz)));
        const ox = x - a.x - dx * t, oz = z - a.z - dz * t, distance = Math.hypot(ox, oz);
        if (distance >= bestCost - 1e-6) continue;
        const cost = distance + misfit(a.heading + wrap(b.heading - a.heading) * t);
        if (cost >= bestCost - 1e-6) continue;
        bestCost = cost; id = way; bestS = a.s + (b.s - a.s) * t;
        bestOffset = oz * dx - ox * dz > 0 ? distance : -distance;
      }
    }
    return { id, s: bestS, offset: bestOffset };
  }

  // Where a trip begins: on the longest straight near the origin, just far enough along to
  // have it all ahead.
  function start() {
    let best = null;
    for (const { id } of plan.plotsNear(0, 0, 2500)) {
      const road = plan.road(id);
      for (const { kind, from: a, to: b } of road.stretches) {
        const from = Math.max(a, REACH + 5), to = Math.min(b, road.length - REACH - 5);
        if (kind === 'straight' && (!best || to - from > best.length)) best = { road, from, to, length: to - from };
      }
    }
    // The way that leaves more road before the next junction.
    const { road, from, to } = best, way = road.length - from >= to ? 1 : -1, driven = (way > 0 ? from : road.length - to) + 45;
    const list = partsOf(road, way), n = list.findIndex(p => p.to > driven);
    return { id: `road/${road.id}/${way > 0 ? '+' : '-'}/${n}/0`, s: driven - list[n].from };
  }

  return {
    segment, has: segments.has, nearest, start, open: true, landscape: plan.landscape,
    lightState: () => 'green', requestGreen() {}, // there are none
    // Seconds of driving from one turn to the next (see planner.js). Junctions are about 200
    // apart: mostly it turns at the next one, and now and then it goes straight on there.
    turnEvery: { soonest: 60, latest: 640, target: [90, 620] },
    traffic: 12, // cars around the player that suit such roads: enough to meet, few enough not to queue
    cached: () => segments.size,
  };
}

function sealed(points) {
  points.forEach(Object.freeze);
  return Object.freeze(points);
}

function meet(a, b) {
  for (const p of a) for (let n = 1; n < b.length; n++) {
    const q = b[n - 1], dx = b[n].x - q.x, dz = b[n].z - q.z;
    const t = Math.min(1, Math.max(0, ((p.x - q.x) * dx + (p.z - q.z) * dz) / (dx * dx + dz * dz)));
    if (Math.hypot(p.x - q.x - dx * t, p.z - q.z - dz * t) < MEETS) return true;
  }
  return false;
}
