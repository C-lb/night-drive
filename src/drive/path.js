// A way through the network: one segment after another, measured in metres `u`
// along it. A blend can lead onto it from beside, for changing lanes and for
// coming back to a lane from wherever the car is.

import { createCache } from './cache.js';

const wrap = a => (Math.abs(a) > Math.PI ? Math.atan2(Math.sin(a), Math.cos(a)) : a);

// How sharply a segment bends at each of its points, 1 / radius, positive left.
const bends = new WeakMap();
export function curvaturesOf(seg) {
  let list = bends.get(seg);
  if (!list) {
    const p = seg.points, last = p.length - 1;
    list = Float64Array.from(p, (_, n) => {
      const a = p[Math.max(0, n - 1)], b = p[Math.min(last, n + 1)];
      return wrap(b.heading - a.heading) / (b.s - a.s);
    });
    bends.set(seg, list);
  }
  return list;
}

// Slow bends of the road itself, as [{s, speed}], worked out once for each segment.
const BEND_SIDEWAYS = 2;     // m/s²
const slowPlaces = new WeakMap();
export function bendsOf(seg) {
  let list = slowPlaces.get(seg);
  if (!list) {
    const k = curvaturesOf(seg);
    list = seg.kind === 'junction' ? [] : seg.points
      .map((p, n) => ({ s: p.s, speed: Math.sqrt(BEND_SIDEWAYS / Math.max(1e-6, Math.abs(k[n]))) }))
      .filter(p => p.speed < seg.limit);
    slowPlaces.set(seg, list);
  }
  return list;
}

function indexAt(points, s) {
  // Points are about evenly spaced, so a guess is nearly right.
  let n = Math.min(points.length - 2, Math.max(0, Math.floor(s / points[points.length - 1].s * (points.length - 1))));
  while (n > 0 && points[n].s > s) n--;
  while (n < points.length - 2 && points[n + 1].s < s) n++;
  return n;
}

export function createPath() {
  const parts = []; // {seg, start, end}, in order
  let shift = null; // {from, length, c: coefficients}
  const pose = { x: 0, y: 0, z: 0, heading: 0, curvature: 0 };

  function partAt(u) {
    let n = 0;
    while (n < parts.length - 1 && u >= parts[n].end) n++;
    return parts[n];
  }

  // The place at u. The same object every time: copy it to keep it.
  function at(u, withoutBlend = false) {
    const { seg, start } = partAt(u), { points } = seg, s = u - start, n = indexAt(points, s);
    const a = points[n], b = points[n + 1], t = (s - a.s) / (b.s - a.s), k = curvaturesOf(seg);
    const turn = wrap(b.heading - a.heading), inside = Math.min(1, Math.max(0, t));
    pose.x = a.x + (b.x - a.x) * t; // past either end it runs on straight
    pose.y = a.y + (b.y - a.y) * t;
    pose.z = a.z + (b.z - a.z) * t;
    pose.heading = a.heading + turn * inside;
    pose.curvature = k[n] + (k[n + 1] - k[n]) * inside;
    if (shift && !withoutBlend && u < shift.from + shift.length) {
      const { left, slope, bend } = blendAt(u), narrow = 1 - pose.curvature * left;
      pose.x += left * Math.cos(pose.heading);
      pose.z -= left * Math.sin(pose.heading);
      pose.heading += Math.atan(slope / narrow);
      pose.curvature = pose.curvature / narrow + bend / (1 + slope * slope) ** 1.5;
    }
    return pose;
  }

  function blendAt(u) {
    const { from, length, c } = shift, t = Math.min(1, Math.max(0, (u - from) / length));
    return {
      left: c[0] + t * (c[1] + t * t * (c[2] + t * (c[3] + t * c[4]))),
      slope: (c[1] + t * t * (3 * c[2] + t * (4 * c[3] + t * 5 * c[4]))) / length,
      bend: t * (6 * c[2] + t * (12 * c[3] + t * 20 * c[4])) / length ** 2,
    };
  }

  return {
    parts, at, partAt,
    get end() { return parts[parts.length - 1].end; },
    get blending() { return shift; },

    reset(seg, u = 0) {
      parts.length = 0;
      shift = null;
      parts.push({ seg, start: 0, end: seg.length });
      return u;
    },
    add(seg) { const start = parts[parts.length - 1].end; parts.push({ seg, start, end: start + seg.length }); },
    // Drops everything after the segment at u.
    cutAfter(u) { parts.length = parts.indexOf(partAt(u)) + 1; },
    forget(u) { while (parts.length > 1 && parts[0].end < u) parts.shift(); },
    // Puts the car on another segment, whose own `s` lies at u.
    replace(seg, u, s) { parts.length = 0; parts.push({ seg, start: u - s, end: u - s + seg.length }); },

    // Leads on from a place `left` metres to the left of the way at u, moving
    // sideways by `slope` metres a metre, to be exactly on it `length` later.
    // Position, direction and bend all join up at both ends.
    blend(u, length, left, slope) {
      const m = slope * length;
      shift = { from: u, length, c: [left, m, -10 * left - 6 * m, 15 * left + 8 * m, -6 * left - 3 * m] };
    },
    clearBlend() { shift = null; },

    // Where a place is, looking near u: metres along, metres left, and the pose there.
    project(x, z, u, withoutBlend = false) {
      let p = at(u, withoutBlend);
      for (let n = 0; n < 4; n++) {
        const ahead = (x - p.x) * Math.sin(p.heading) + (z - p.z) * Math.cos(p.heading);
        if (Math.abs(ahead) < 1e-3) break;
        u += Math.max(-8, Math.min(8, ahead));
        p = at(u, withoutBlend);
      }
      return { u, left: (x - p.x) * Math.cos(p.heading) - (z - p.z) * Math.sin(p.heading), heading: p.heading, curvature: p.curvature };
    },
  };
}

const BESIDE = 2.5; // metres between the middles of two cars that can pass each other

// sharedUntil(a, b): how far along junction way `a` a car stops being in the
// way of one on way `b`, or -1 if it never is.
export function createMeetings(network) {
  const known = createCache(2048, key => {
    const [a, b] = key.split('|').map(id => network.segment(id).points);
    for (let n = a.length - 1; n >= 0; n--) {
      for (let m = 0; m < b.length - 1; m++) {
        const p = b[m], dx = b[m + 1].x - p.x, dz = b[m + 1].z - p.z;
        const t = Math.min(1, Math.max(0, ((a[n].x - p.x) * dx + (a[n].z - p.z) * dz) / (dx * dx + dz * dz)));
        if (Math.hypot(a[n].x - p.x - dx * t, a[n].z - p.z - dz * t) < BESIDE) return a[n].s;
      }
    }
    return -1;
  });
  return (a, b) => known.get(`${a}|${b}`);
}
