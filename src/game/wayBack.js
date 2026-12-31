// How FSD gets from somewhere in the country back to the road: it looks for a way round trees, rails, water
// and cliffs that a car can steer, and drives it slowly. Cities don't need it: there is a street everywhere.
//
// Both follow the middle of the rear axle, which is what a car rolls along its path.

import { AXLE, LENGTH, WIDTH, pedalsFor, steerFor } from '../drive/car.js';
import { boxAt, overlap } from './hits.js';

const STRIDE = 1.6, BEND = 1 / 6.2;     // metres from one place on the way to the next, and how sharply it bends at most, 1/m
const CELL = 1.1, TURNS = 24;           // metres and shares of a turn that count as the same place
const MARGIN = [0.45, 0.12];            // metres kept from everything, and from what is nearer than that at the start
const LEAVING = 5;                      // metres in which it may still touch what it touched at the start
const EAGER = 1.5;                      // how much more it minds the metres left than those behind it
const BACKWARDS = 2.2, SWITCH = 5, BENT = 0.15; // times as many metres; metres for changing direction, and for each stride with the wheel turned
const LIST = 4;                         // metres between the places it asks what is solid
const MOST = 9000;                      // places it tries before it gives up
const TRIED = 24, LOOKING = 8;          // of them in a step; and as many fewer for each place where it has to find out what is solid
const ON_ROAD = { metres: 1.3, radians: 0.5 }; // off the middle of a lane and its direction
const PACE = { level: 6, rough: 3.6, tight: 4.2, back: 2.6 }; // m/s
const OFF_WAY = 1.8, SLOWEST = 0.25, PATIENCE = 4; // metres off its way, m/s, and seconds slower than that: it is no good
const GRIP = 3.2, SPAN = 1.4;           // metres in which it steers back onto its way; how far ahead it looks

const wrap = a => (Math.abs(a) > Math.PI ? Math.atan2(Math.sin(a), Math.cos(a)) : a), clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const rearOf = ({ x, z, heading }) => ({ x: x - AXLE * Math.sin(heading), z: z - AXLE * Math.cos(heading), heading });
const bodyAt = ({ x, z, heading }, more) => boxAt(x + AXLE * Math.sin(heading), z + AXLE * Math.cos(heading), heading, WIDTH + 2 * more, LENGTH + 2 * more);
const roll = (p, way, bend) => {
  const turned = way * STRIDE * bend, middle = p.heading + turned / 2;
  return { x: p.x + way * STRIDE * Math.sin(middle), z: p.z + way * STRIDE * Math.cos(middle), heading: wrap(p.heading + turned) };
};

// A generator that yields after every few places it has tried and ends in the way: [{ x, z, heading, way, bend }],
// or null if there is none. laneAt(x, z, heading): { offset, heading } of the nearest lane, counting its direction.
export function* findWay(state, { solidsNear, laneAt }) {
  const start = rearOf(state), lists = new Map();
  let work = 0;
  const listAt = (x, z) => {
    const i = Math.round(x / LIST), j = Math.round(z / LIST), key = i * 1048576 + j;
    let list = lists.get(key);
    if (!list) { lists.set(key, list = [...solidsNear(i * LIST, j * LIST)]); work += LOOKING; }
    return list;
  };
  const touched = new Map(), body = bodyAt(start, MARGIN[1]);
  for (const solid of listAt(state.x, state.z)) { const met = overlap(body, solid); if (met) touched.set(solid.x * 4096 + solid.z, met.depth + 0.02); }
  const close = listAt(state.x, state.z).some(solid => overlap(bodyAt(start, MARGIN[0]), solid));
  const free = (p, far) => {
    const early = far < LEAVING, box = bodyAt(p, early && close ? MARGIN[1] : MARGIN[0]);
    return listAt(p.x + AXLE * Math.sin(p.heading), p.z + AXLE * Math.cos(p.heading)).every(solid => {
      const met = overlap(box, solid);
      return !met || (early && met.depth <= (touched.get(solid.x * 4096 + solid.z) ?? 0));
    });
  };

  // The cheapest first
  const heap = [];
  const push = node => { let n = heap.push(node) - 1; while (n > 0) { const up = (n - 1) >> 1; if (heap[up].cost <= node.cost) break; heap[n] = heap[up]; n = up; } heap[n] = node; };
  const pop = () => {
    const top = heap[0], last = heap.pop();
    if (heap.length) { let n = 0; for (;;) { let k = 2 * n + 1; if (k >= heap.length) break; if (k + 1 < heap.length && heap[k + 1].cost < heap[k].cost) k++; if (heap[k].cost >= last.cost) break; heap[n] = heap[k]; n = k; } heap[n] = last; }
    return top;
  };
  const seen = new Set(), key = p => `${Math.round(p.x / CELL)},${Math.round(p.z / CELL)},${(Math.round(p.heading / (2 * Math.PI) * TURNS) + TURNS) % TURNS}`;
  const left = p => { const lane = laneAt(p.x, p.z, p.heading), off = Math.abs(wrap(p.heading - lane.heading)); return { done: Math.abs(lane.offset) < ON_ROAD.metres && off < ON_ROAD.radians, metres: Math.max(0, Math.abs(lane.offset) - ON_ROAD.metres / 2) + 2 * off }; };
  push({ ...start, way: 1, bend: 0, spent: 0, far: 0, cost: EAGER * left(start).metres, from: null, first: true });
  for (let tried = 1; heap.length && tried <= MOST; tried++) {
    const here = pop(), at = key(here);
    if (++work >= TRIED) { work = 0; yield; }
    if (seen.has(at)) continue;
    seen.add(at);
    if (here.way > 0 && !here.first && left(here).done) {
      const way = [];
      for (let p = here; p; p = p.from) way.push({ x: p.x, z: p.z, heading: p.heading, way: p.way, bend: p.bend });
      way.reverse();
      way[0].way = way[1].way;
      return way;
    }
    for (const way of [1, -1]) for (const bend of [0, BEND, -BEND]) {
      const p = roll(here, way, bend), far = here.far + STRIDE;
      if (seen.has(key(p)) || !free(p, far)) continue;
      const spent = here.spent + STRIDE * (way > 0 ? 1 : BACKWARDS) + (way !== here.way ? SWITCH : 0) + (bend ? BENT : 0) + (bend !== here.bend ? BENT : 0);
      push({ ...p, way, bend, spent, far, cost: spent + EAGER * left(p).metres, from: here });
    }
  }
  return null;
}

// Drives a way that findWay() has found. drive(state, dt) returns what to do with the pedals and the wheel;
// `done` when it has got there and `lost` when it won't.
export function createFollower(way) {
  let at = 0, slow = 0, done = false, lost = false;
  const ends = []; // where each part that goes one way ends
  for (let n = 1; n < way.length; n++) if (n === way.length - 1 || way[n + 1].way !== way[n].way) ends.push(n);
  return {
    get done() { return done; },
    get lost() { return lost; },
    drive(state, dt) {
      const rear = rearOf(state), v = state.speed;
      let end = ends.find(n => n > at);
      // The nearest place on this part, looking forwards only
      const seek = () => { for (let n = at; n < Math.min(end, at + 4); n++) if (along(n) >= 1) at = n + 1; };
      const along = n => { const a = way[n], b = way[n + 1], dx = b.x - a.x, dz = b.z - a.z; return ((rear.x - a.x) * dx + (rear.z - a.z) * dz) / (dx * dx + dz * dz); };
      seek();
      const near = way[Math.min(end, at + 1)].way, last = end === way.length - 1;
      if (last && at >= end - 1) done = true;
      const share = at < end ? clamp(along(at), 0, 1) : 1, rest = Math.max(0, (end - at - share) * STRIDE);
      if (!last && rest < 0.35 && Math.abs(v) < 0.15) { at = end; end = ends.find(n => n > at); }
      const goes = way[Math.min(at + 1, way.length - 1)], a = way[at], b = goes, t = at < end ? clamp(along(at), 0, 1) : 1;
      const heading = a.heading + wrap(b.heading - a.heading) * t, x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t;
      const left = (rear.x - x) * Math.cos(heading) - (rear.z - z) * Math.sin(heading), off = wrap(rear.heading - heading);
      const ahead = way[Math.min(end ?? at, at + Math.ceil(SPAN * Math.abs(v) * 0.35 / STRIDE + t))] ?? b;
      const bend = ahead.bend - left / GRIP ** 2 - goes.way * 2 * off / GRIP, steer = steerFor(clamp(bend, -0.22, 0.22), Math.max(0, v));
      if (Math.abs(left) > OFF_WAY || Math.abs(off) > 1) lost = true;
      slow = Math.abs(v) < SLOWEST ? slow + dt : 0;
      if (slow > PATIENCE) lost = true;
      const rough = Math.abs(state.roll) + Math.abs(state.pitch) > 0.24, tight = Math.abs(ahead.bend) > 0.01;
      const top = goes.way < 0 ? PACE.back : rough ? PACE.rough : tight ? PACE.tight : PACE.level, wanted = last ? top : Math.min(top, Math.sqrt(2 * 1.4 * Math.max(0, rest - 0.15)));
      if (goes.way > 0) {
        if (v < -0.02) return { throttle: 0.8, brake: 0, steer, indicator: null, reverse: false };
        return { ...pedalsFor(clamp((wanted - v) * 1.6, -3, 1.7), v), steer, indicator: null, reverse: false };
      }
      if (v > 0.02) return { throttle: 0, brake: 0.4, steer, indicator: null, reverse: false };
      const more = (wanted + v) * 1.5;
      return more > 0 ? { throttle: 0, brake: clamp(more, 0.02, 1), steer, indicator: null, reverse: true } : { throttle: clamp(-more * 0.3, 0, 0.5), brake: 0, steer, indicator: null, reverse: true };
    },
  };
}
