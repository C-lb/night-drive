// What a driver sees of the other cars: the one to keep a gap to, and whether a
// junction is still being crossed. Used by the player's car and by traffic alike,
// so `others` may well include the driver's own car.

import { AXLE, LENGTH, WIDTH } from './car.js';
import { createMeetings } from './path.js';

const FRONT = AXLE + LENGTH / 2;
const STEP = 3, COUNT = 80;  // metres between the places looked at along the way, and how many
const REACH = STEP * COUNT;
const PASSES = 1.5;          // seconds
const ELBOW_ROOM = 0.25;     // metres to the side that still count as in the way
const BESIDE = 1.2, ALIKE = 0.45; // metres and radians from our way: a car this near to it is on it
const wrap = a => (Math.abs(a) > Math.PI ? Math.atan2(Math.sin(a), Math.cos(a)) : a);

// Metres between two cars, or a little less at the corners; negative if they touch.
export function spaceBetween(a, b) {
  const dx = b.x - a.x, dz = b.z - a.z, turn = b.heading - a.heading, c = Math.abs(Math.cos(turn)), s = Math.abs(Math.sin(turn));
  let most = -Infinity;
  for (const { heading } of [a, b]) {
    const sin = Math.sin(heading), cos = Math.cos(heading);
    most = Math.max(most, Math.abs(dx * sin + dz * cos) - (LENGTH + LENGTH * c + WIDTH * s) / 2, Math.abs(dx * cos - dz * sin) - (WIDTH + LENGTH * s + WIDTH * c) / 2);
  }
  return most;
}

// lineAt: where along the path the next stop line is.
// `open`: on roads without lights, and faster ones.
export function createLookout(path, open = false) {
  const way = Array.from({ length: COUNT }, () => ({ x: 0, z: 0, heading: 0 }));

  // The nearest car on the way: how far its tail is from our nose, and its speed our way.
  return function findLead(u, state, others, lineAt) {
    let lead = null, seen = false;
    for (const o of others) {
      if (o === state) continue;
      const dx = o.x - state.x, dz = o.z - state.z;
      if (dx * dx + dz * dz > REACH * REACH) continue;
      if (dx * Math.sin(state.heading) + dz * Math.cos(state.heading) < -LENGTH) continue;
      if (!seen) {
        seen = true;
        for (let n = 0; n < COUNT; n++) {
          const p = path.at(u + AXLE + n * STEP);
          way[n].x = p.x; way[n].z = p.z; way[n].heading = p.heading;
        }
      }
      let best = Infinity, near = 0;
      for (let n = 0; n < COUNT; n++) {
        const d = (o.x - way[n].x) ** 2 + (o.z - way[n].z) ** 2;
        if (d < best) { best = d; near = n; }
      }
      const p = way[near], sin = Math.sin(p.heading), cos = Math.cos(p.heading);
      const along = (o.x - p.x) * sin + (o.z - p.z) * cos, left = (o.x - p.x) * cos - (o.z - p.z) * sin;
      const turn = wrap(o.heading - p.heading), c = Math.abs(Math.cos(turn)), s = Math.abs(Math.sin(turn));
      if (Math.abs(left) > (WIDTH + WIDTH * c + LENGTH * s) / 2 + ELBOW_ROOM) continue;
      const at = u + AXLE + near * STEP + along;
      if (at < u + AXLE + 0.5 || along > STEP * 2) continue;
      // Beyond the next line, cars going other ways are the light's business.
      if (at > lineAt - 1 && c < 0.8 && lineAt > u + FRONT) continue;
      const gap = at - (LENGTH * c + WIDTH * s) / 2 - u - FRONT;
      // On open roads one that only drives across, some way ahead, is gone before we are there.
      if (open && Math.cos(turn) < 0.8 && o.speed * s > 3 && gap > PASSES * state.speed) continue;
      if (!lead || gap < lead.gap) lead = { gap, at, speed: Math.max(0, o.speed * Math.cos(turn)) };
    }
    return lead;
  };
}

// Where two lanes become one, whoever is ahead goes first, so a car ahead in the other
// lane is already one to keep a gap to. Like findLead, for the last `within` metres.
export function findMerging(path, u, state, others, within) {
  const part = path.parts.find(p => p.end > u + FRONT && p.seg.merges);
  if (!part || part.start > u + AXLE + within) return null;
  const sin = Math.sin(state.heading), cos = Math.cos(state.heading);
  let lead = null;
  for (const o of others) {
    if (o === state) continue;
    const dx = o.x - state.x, dz = o.z - state.z, along = dx * sin + dz * cos, left = Math.abs(dx * cos - dz * sin);
    if (along < 0 || left > 5 || left < 1 || Math.cos(o.heading - state.heading) < 0.9 || u + AXLE + along > part.end) continue;
    const gap = Math.max(0.5, along - LENGTH);
    if (!lead || gap < lead.gap) lead = { gap, at: u + AXLE + along, speed: o.speed };
  }
  return lead;
}

export function createJunctionWatch(network) {
  const sharedUntil = createMeetings(network);

  const isOn = (points, o) => points.some(p => {
    const dx = o.x - p.x, dz = o.z - p.z, sin = Math.sin(p.heading), cos = Math.cos(p.heading);
    return Math.abs(dx * sin + dz * cos) < 2 && Math.abs(dx * cos - dz * sin) < BESIDE && Math.cos(o.heading - p.heading) > Math.cos(ALIKE);
  });

  // How many seconds until everyone on the junction whose way still crosses `way`
  // is past it: 0 if there is nobody.
  return function busyFor(way, state, others) {
    const { points } = way, middle = points[points.length >> 1], [from] = points;
    let longest = 0;
    for (const o of others) {
      if (o === state || Math.abs(o.x - middle.x) > 45 || Math.abs(o.z - middle.z) > 45) continue;
      const { id, s } = network.nearest(o.x, o.z, o.heading), theirs = network.segment(id);
      if (theirs.kind !== 'junction' || theirs.id === way.id) continue;
      // One that came from our own lane is ahead of us, not across.
      if (Math.hypot(theirs.points[0].x - from.x, theirs.points[0].z - from.z) < 1) continue;
      // Nor is one on our own way, whichever way it came: the last few metres of a
      // turn look just like those of the street it joins.
      if (theirs.next[0] === way.next[0] && isOn(points, o)) continue;
      const until = sharedUntil(theirs.id, way.id), left = until - (s - LENGTH / 2 - 0.5);
      if (until >= 0 && left > 0) longest = Math.max(longest, left / Math.max(1, o.speed));
    }
    return longest;
  };
}
