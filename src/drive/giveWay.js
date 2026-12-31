// Junctions without lights, where nobody has to slow down: who may go on over one, and who waits at the
// line. Used by traffic (see traffic.js) and, only to keep out of trouble, by the player's car.
//
// Two ways over a junction meet in one stretch of each, or not at all: there they cross, or become
// one. A car goes if nobody who goes before it can be there from shortly before until shortly after
// it is. For those that don't wait for anyone that means both ways they could take, and any speed
// from the one they have to the most they'd do.

import { LENGTH, WIDTH } from './car.js';
import { createCache } from './cache.js';

const TOUCH = WIDTH + 0.7;     // metres between the middles of two lanes with too little room for two cars
const BEFORE = 3, JOIN = 7;    // seconds to be gone before someone comes across, and before one who then follows us
const AFTER = 1.5, BEHIND = 2; // and to come after they are gone, or to join behind them
const PULL = 1.5, EASY = 1.1;  // m/s², the most others gain speed with, and what we do
const LIKELY = 1.3, CLEAR = 0.5; // m/s², how they do gain speed; and the seconds between two cars that just miss each other
const FASTEST = 1.1;           // share of the limit
const FAR = 900;               // metres

// Seconds to get d metres on from speed v, gaining `rate` up to `top`.
function timeFor(d, v, top, rate) {
  if (d <= 0) return 0;
  if (v >= top) return d / v;
  const until = (top * top - v * v) / (2 * rate);
  return d <= until ? (Math.sqrt(v * v + 2 * rate * d) - v) / rate : (top - v) / rate + (d - until) / top;
}

export function createGiveWay(network) {
  // Where a car on way `a` is in the way of one on `b`: { from, to } in metres along a, or null.
  const meetings = createCache(2048, key => {
    const [a, b] = key.split('|').map(id => network.segment(id));
    if (a.instead === b.id || a === b) return { none: true };
    let from = Infinity, to = -Infinity;
    for (const p of a.points) {
      for (let m = 1; m < b.points.length; m++) {
        const q = b.points[m - 1], dx = b.points[m].x - q.x, dz = b.points[m].z - q.z, px = p.x - q.x, pz = p.z - q.z;
        const far = Math.abs(px) + Math.abs(pz);
        if (far > 60) { m += Math.floor((far / 1.5 - 30) / 2); continue; }
        const t = Math.min(1, Math.max(0, (px * dx + pz * dz) / (dx * dx + dz * dz)));
        if (Math.hypot(px - dx * t, pz - dz * t) < TOUCH) { from = Math.min(from, p.s); to = Math.max(to, p.s); break; }
      }
    }
    return from > to ? { none: true } : { from, to, joins: a.next[0] === b.next[0] };
  });
  const meeting = (a, b) => { const m = meetings.get(`${a}|${b}`); return m.none ? null : m; };

  // Where a car is: metres to the line ahead, negative beyond it, and the ways it may be going.
  function placeOf(o) {
    const spot = network.nearest(o.x, o.z, o.heading), seg = network.segment(spot.id);
    if (seg.kind === 'junction') {
      const both = spot.s < 90 && o.indicator === null ? [seg.id, seg.instead] : [seg.id];
      return { on: true, lane: null, room: -spot.s, ways: both };
    }
    const { line, after, ways } = seg.ahead, signalled = o.indicator && ways.filter(id => network.segment(id).turn === o.indicator);
    return { on: false, seg, line, room: seg.length - spot.s + after, ways: signalled?.length ? signalled : ways };
  }

  // Whether someone will be in the way of a car that has `room` metres to the line before `way`, drives at v
  // and would like to go `top`. `goesFirst(o, place)`: those it lets go first, of the ones who aren't
  // on the junction yet.
  function isTaken(way, room, v, top, state, others, goesFirst) {
    const [start] = way.points;
    for (const o of others) {
      if (o === state || Math.abs(o.x - start.x) > FAR || Math.abs(o.z - start.z) > FAR) continue;
      const place = placeOf(o);
      if (!place.on && !goesFirst?.(o, place)) continue;
      const speed = Math.max(0, o.speed);
      for (const id of place.ways) {
        const mine = meeting(way.id, id), theirs = mine && meeting(id, way.id);
        if (!theirs) continue;
        const gone = place.room + theirs.to + LENGTH / 2;
        if (gone < 0) continue;
        const { limit } = network.segment(id), most = limit * FASTEST + 3, least = Math.min(speed, limit * 0.97);
        const first = timeFor(place.room + theirs.from - LENGTH / 2, speed, Math.max(most, speed), PULL), last = speed > 1 ? gone / least : Infinity;
        const come = timeFor(room + mine.from - LENGTH / 2, v, top, EASY), leave = timeFor(room + (mine.joins ? mine.from : mine.to) + LENGTH, v, top, EASY);
        if (come > (mine.joins ? timeFor(place.room + theirs.from, least, least, PULL) + BEHIND : last + AFTER)) continue;
        // Who joins in front of someone needs time to get up to their speed as well.
        const short = mine.joins ? Math.max(0, most - Math.sqrt(Math.min(top * top, v * v + 2 * EASY * (room + mine.from)))) : 0;
        if (leave + (mine.joins ? JOIN : BEFORE) + short * short / (2 * EASY * most) < first) continue;
        return true;
      }
    }
    return false;
  }

  // Whether someone on the junction now would run into that car, going by what each will most likely do. One that
  // stands there may stay.
  function isBlocked(way, room, v, top, state, others) {
    const [start] = way.points;
    for (const o of others) {
      if (o === state || Math.abs(o.x - start.x) > FAR || Math.abs(o.z - start.z) > FAR) continue;
      const place = placeOf(o);
      if (!place.on) continue;
      for (const id of place.ways) {
        const mine = meeting(way.id, id), theirs = mine && meeting(id, way.id);
        if (!theirs || place.room + theirs.to + LENGTH / 2 < 0) continue;
        const speed = Math.max(0, o.speed), most = Math.max(speed, network.segment(id).limit), theirTime = d => timeFor(place.room + d, speed, most, LIKELY), myTime = d => timeFor(room + d, v, top, EASY);
        const gone = speed < 1 ? Infinity : theirTime((mine.joins ? theirs.from : theirs.to) + LENGTH / 2);
        if (myTime(mine.from - LENGTH / 2) < gone + CLEAR && myTime((mine.joins ? mine.from : mine.to) + LENGTH / 2) > theirTime(theirs.from - LENGTH / 2) - CLEAR) return true;
      }
    }
    return false;
  }
  return { isTaken, isBlocked, placeOf };
}
