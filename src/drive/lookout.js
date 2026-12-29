// What a driver sees of the other cars: the one to keep a gap to, and whether a
// junction is still being crossed. Used by the player's car and by traffic alike,
// so `others` may well include the driver's own car.

import { AXLE, LENGTH, WIDTH } from './car.js';
import { createMeetings } from './path.js';

const FRONT = AXLE + LENGTH / 2;
const STEP = 3, COUNT = 34;  // metres between the places looked at along the way, and how many
const REACH = STEP * COUNT;
const ELBOW_ROOM = 0.25;     // metres to the side that still count as in the way
const LEAVING = 9;           // metres before the end of a junction
const wrap = a => (Math.abs(a) > Math.PI ? Math.atan2(Math.sin(a), Math.cos(a)) : a);

// lineAt: where along the path the next stop line is.
export function createLookout(path) {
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
      if (!lead || gap < lead.gap) lead = { gap, at, speed: Math.max(0, o.speed * Math.cos(turn)) };
    }
    return lead;
  };
}

export function createJunctionWatch(network) {
  const sharedUntil = createMeetings(network);

  // Whether someone is on the junction whose way still crosses `way`.
  return function isBusy(way, state, others) {
    const { points } = way, middle = points[points.length >> 1], [from] = points;
    return others.some(o => {
      if (o === state || Math.abs(o.x - middle.x) > 45 || Math.abs(o.z - middle.z) > 45) return false;
      const spot = network.nearest(o.x, o.z, o.heading), theirs = network.segment(spot.id);
      if (theirs.kind !== 'junction' || theirs.id === way.id) return false;
      // One that came from our own lane is ahead of us, not across.
      if (Math.hypot(theirs.points[0].x - from.x, theirs.points[0].z - from.z) < 1) return false;
      // One about to leave by our own exit is ahead of us too.
      if (theirs.next[0] === way.next[0] && spot.s > theirs.length - LEAVING) return false;
      const until = sharedUntil(theirs.id, way.id);
      return until >= 0 && until > spot.s - LENGTH / 2 - 0.5;
    });
  };
}
