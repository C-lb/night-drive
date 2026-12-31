// The self-driving. It follows a path of segments through any Network, decides
// where to turn, and works the pedals, wheel and blinker the way a calm driver
// would. It holds no opinion about which side of the road cars keep to: that is
// all in the segments, their `turn` and `beside`.
//
// Each frame: find the car on its path; settle where to go; then let everything
// that matters for speed speak to the pacer (pace.js), which keeps it smooth.
//
// PLACES along the path are measured at the rear axle, which is what a car rolls
// along its path. Its middle is AXLE ahead of that and its nose FRONT ahead.
//
// OPEN ROADS. A network that says it is `open` is a road through the country, not a city: a road is many
// lanes long before it ends at a line, there are no lights, and cars go faster (see
// tripNetwork.js). What is done differently there hangs on `network.open`, so that a city never gets near it.
//
// CLOCK. `time` is the one clock for reading lights and for asking for them. If
// it starts again, make a new network and planner.

import { AXLE, LENGTH, PEDAL_LAG, STEER_LAG, WIDTH, curvatureOf, pedalsFor, steerFor } from './car.js';
import { createGiveWay } from './giveWay.js';
import { ASK_AHEAD, ASK_EVERY, askStraightOn } from './greenWave.js';
import { createJunctionWatch, createLookout, findMerging, spaceBetween } from './lookout.js';
import { FEEL, FIRM, UNHURRIED, createPacer, slowingDistance } from './pace.js';
import { bendsOf, createPath } from './path.js';
import { BACK_UP, CREEP, backing as backingBend, planRejoin, towardsLane } from './rejoin.js';
import { makeRng } from './rng.js';

const FRONT = AXLE + LENGTH / 2;
const wrap = a => (Math.abs(a) > Math.PI ? Math.atan2(Math.sin(a), Math.cos(a)) : a);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// Speed
const LIGHT_BRAKE = 1.8, TURN_BRAKE = 2.2, LATE_BRAKE = 2.3; // m/s²: usual; for a turn; when there is less room
const AMBER_BRAKE = 2.9, AMBER_JERK = 5; // the hardest it stops for a light that changes late
const EASE = 0.45;           // m/s², drifting down to a lower cruising speed
const OVER = 3.2;            // metres past the line where the nose is still clear of anyone crossing
const LINE_GAP = 1;          // metres from the nose to the stop line
const NEARER = 0.5;          // and as much less for a light that changed late
// Towards a red light it slows early, so as to be still rolling when it turns
// green. But crawling along half a street is worse than stopping: from further
// off than `near`, only at this share of the limit or more.
const ROLL = { slowest: 2.5, near: 28, share: 0.45 }; // m/s, metres
const OVER_LIMIT = 2;        // m/s², the most it sheds when it takes over a car that is well over the limit
const DOUBT = 0.8;           // seconds: it may cross the line just into amber, as anyone would
const LATE_DOUBT = 1.7;      // and this far into it (of 3) rather than brake hard

// Turns
const SIGNAL = 3.3;          // seconds of blinker before slowing; the promise is 3
const PROMISE = 3.02;
const EARLY = 8;             // metres before the end of a junction where it's clear which turn a blinker means
const FAST_ROADS = 4;        // seconds of liking a turn for each m/s it is taken faster, and for each m/s of limit on either side
const UNSEEN = 1;            // m/s: slowing by this much before the blinker comes on is not noticed
const WORTH_CAPPING = 0.62;  // never drive slower than this share of the limit for a turn's sake

// How much it dislikes turning the same way again after 1, 2, 3.. of them, in
// seconds: twice is fine, four times is going round the block.
const AGAIN = [3, 40, 100, 300, 700];
const NO_WAY_BACK = 60;      // more for each, if the next street only has turns that way too

// Nor does it like streets it has just seen. In seconds, for each stretch driven
// in the same direction lately that a turn would lead to, straight away or soon.
const MEMORY = 1500, FRESH = 620, SEEN = { fresh: 26, old: 6, first: 1.6, ahead: 3 };

// Changing lanes
const BETWEEN = 1.2;         // seconds with the blinker off before it announces something else
const CHANGE_SIGNAL = 2.1, CHANGE_TIME = 5.2, CHANGE_MIN = 22; // seconds, seconds at most, metres at least

// Steering
const PULL_IN = { metres: 3.5, seconds: 0.9 }; // the distance in which it closes in on its path

// Coming back to a lane
const SECOND_THOUGHTS = 8;   // seconds driving towards a lane before it thinks again
const IN_LANE = { metres: 1.7, radians: 0.4 }; // off its middle and direction: still in it
const FIRMLY = 3.2;          // m/s² sideways, at most, to stay in it
const SLOWING = 2.2;         // m/s², down to a speed at which it can steer back
const LEAVING_ROAD = 2;      // m/s sideways, out of its lane, that call for more than that
const FAR_OUT = 6;           // metres, and so does being this far from any lane going its way
const SHIFTING = 0.25;       // seconds it stands still before it backs up
const BESIDE = 0.3;          // metres it keeps from a car next to it while lining up
const KERB = 4.5;            // metres from the middle of the nearest lane, whichever way that goes: off the road
const FACE_OFF = { wait: 6, back: 7 }; // seconds nose to nose with someone who waits for it in turn, before it backs off, and metres
const BLOCKED = 2.5;         // seconds pushing against something before it tries the other way
const STUCK = 9.8, LOST = 28; // seconds without getting anywhere, and of trying to get back in lane

// How far ahead it looks, in metres, and how it slows, in m/s². At 100km/h everything starts sooner, and softer.
// `hold` is the share of the limit it holds: in the city just over, so that the display shows the limit. `pull` is
// how fast it reckons to gain speed, and `slow` to lose it. `change`: the least seconds for a change of lanes.
// `sideways`: the most it steers for, in m/s².
const CITY = { path: 800, road: 220, line: 240, bend: 1.5, turn: TURN_BRAKE, limit: TURN_BRAKE, stop: LATE_BRAKE, hold: 1.004, pull: 1.6, slow: TURN_BRAKE, change: 3, sideways: 3, feel: FEEL };
const COUNTRY = { path: 640, road: 520, line: 330, bend: 1.2, turn: 1.6, limit: 0.9, stop: 1.7, hold: 0.995, pull: 1.25, slow: 1.9, change: 3.8, sideways: 2.4, feel: UNHURRIED };

// Turns on open roads. In seconds of dislike, like the ones above: roads take minutes, so it looks
// fewer of them ahead and remembers them for longer.
const ROADS = { ahead: 3, memory: 9000, fresh: 3000, seen: 130, old: 40 };

// Overtaking, where a road has a second lane for it.
const OVERTAKE = {
  slower: 0.9,               // share of the limit: a car faster than this isn't worth it
  near: 3.2, nearing: 9,     // seconds behind it, at most, to begin; or until it has caught up with it
  past: { metres: 12, seconds: 0.9 }, // ahead of it before moving back in
  pace: 1.8,                 // seconds between two cars worth staying out for
  merge: 170,                // metres before the lanes join in which it minds who is beside it
};

export function createPlanner(network, { seed, turnEvery = network.turnEvery } = {}) {
  const { open = false } = network, far = open ? COUNTRY : CITY;
  const rng = makeRng(open ? `planner/${seed}/${network.landscape}` : `planner/${seed}`);
  const path = createPath(), pacer = createPacer(far.feel);
  const findLead = createLookout(path, open), watchJunction = open ? null : createJunctionWatch(network), crossings = open ? createGiveWay(network) : null;

  let mode = null;            // null before engage, then 'lane', or 'recover' on the way back to one
  let u = 0;                  // where the rear axle is on the path
  let indicator = null, signalled = 0; // and for how long
  let hurryBlinker = false;   // something ahead is waiting for it to be on
  let dark = 0;               // how long it has been off
  let reason = '';
  let plan = null;            // the turn to make: {laneId, light, turnId, turn, cap}
  let driven = 0;             // seconds of driving since the last turn
  let lastTurns = [];         // the latest first
  let change = null;          // changing lanes: {side, since, moving}
  let asked = null;           // the last line it went over
  let askedAt = -Infinity;    // when it last asked for green
  let approach = null;        // the lane it was on
  let overrun = null;         // a red line it could not stop at
  let late;                   // the line that was too near to stop at calmly when it took over; undefined until it has looked
  let goingOn = null;         // a light it is too late to stop for
  let stopping = null;        // a light it means to stop for although it is still green
  let changed = null;         // one that changed too late to stop for it calmly
  let lights = { id: null };
  let busy = { id: null, at: 0, value: false };
  let blendCap = Infinity;
  let recovery = null;
  let held = 0, spot0 = null; // seconds of trying without getting away from this place
  let astray = 0;             // seconds spent getting back in lane
  let last = null;            // where the car was at the last update
  let clock = 0, frame = 1 / 60;
  let seenAt = new Map();     // when it last drove each stretch, by its light. Only the last MEMORY seconds
  let turnAhead = null;       // the part of the path that is the planned turn

  // --- The way ahead -----------------------------------------------------------

  const straightOn = seg => seg.next.find(id => network.segment(id).turn === 'straight') ?? seg.next[0];

  // Every lane in a city ends at a line; on open roads only some do. `lineOf` is what a line goes by.
  const endsAtLine = open ? seg => seg.kind === 'lane' && seg.approach !== null : seg => seg.kind === 'lane';
  const lineOf = seg => seg.light ?? seg.approach;
  // The last lane of the road that a lane is on: the one that ends at the line.
  function lastOf(seg) {
    while (open && !endsAtLine(seg)) seg = network.segment(seg.next[0]);
    return seg;
  }

  function extend() {
    while (path.parts.length < 96) {
      const last = path.parts[path.parts.length - 1];
      const enough = last.end > u + far.path && last.seg.kind === 'lane' && (!open || path.parts.some(p => endsAtLine(p.seg) && p.end > u + 30));
      if (enough && (!plan || path.parts.some(p => lineOf(p.seg) && lineOf(p.seg) === plan.light) || (open && turnPart()))) break; // a long bend is still being driven when its line is forgotten
      path.add(network.segment(plan && last.seg.id === plan.laneId ? plan.turnId : straightOn(last.seg)));
    }
    turnAhead = plan ? turnPart() ?? null : null;
  }
  function reroute() {
    path.cutAfter(u + AXLE);
    extend();
  }

  const partAt = d => path.partAt(u + d);
  const isTurn = part => part.seg.kind === 'junction' && part.seg.turn !== 'straight';
  const following = part => path.parts[path.parts.indexOf(part) + 1];
  const nextLine = d => path.parts.find(p => endsAtLine(p.seg) && p.end > u + d);
  const turnPart = () => path.parts.find(p => p.seg.id === plan?.turnId);

  function limitOf(part) {
    if (isTurn(part)) return part.seg.limit * 0.98;
    return Math.min(part.seg.limit * far.hold, planned(part));
  }
  // The last block before a turn may be too short to signal in at full speed. Then
  // it takes the whole street a little slower, rather than slow down for no reason to be seen.
  function planned(part) {
    if (!plan) return Infinity;
    if (part.seg.id === plan.laneId) return plan.cap;
    return !turnAhead || part.start < turnAhead.start ? plan.cap + UNSEEN : Infinity;
  }

  // Roughly how long the next `distance` metres take from speed v, if nothing is in the way.
  function timeFor(distance, v) {
    const A = far.pull, B = far.slow;
    let time = 0, at = u;
    const end = u + distance;
    for (let n = 0; n < path.parts.length && at < end; n++) {
      const part = path.parts[n];
      if (part.end <= at) continue;
      const top = limitOf(part), stop = Math.min(part.end, end);
      const next = path.parts[n + 1], out = part.end < end && next ? Math.min(top, limitOf(next)) : top;
      if (v > top) { // over the limit: that takes a while to lose
        const rate = v > top + 3 ? OVER_LIMIT : 0.8, slowing = (v * v - top * top) / (2 * rate);
        if (slowing >= stop - at) {
          const left = Math.sqrt(v * v - 2 * rate * (stop - at));
          time += (v - left) / rate;
          v = left;
          at = stop;
          continue;
        }
        time += (v - top) / rate;
        at += slowing;
        v = top;
      }
      const d = stop - at;
      const peak = Math.sqrt(Math.max(0, (2 * A * B * d + B * v * v + A * out * out) / (A + B)));
      if (peak < Math.max(v, out)) {
        const left = v > out ? out : Math.sqrt(v * v + 2 * A * d);
        time += 2 * d / Math.max(0.5, v + left);
        v = left;
      } else {
        const fast = Math.min(peak, top);
        const used = (fast * fast - v * v) / (2 * A) + (fast * fast - out * out) / (2 * B);
        time += (fast - v) / A + (fast - out) / B + Math.max(0, d - used) / fast;
        v = out;
      }
      at = stop;
    }
    return time;
  }

  // --- Choosing turns ----------------------------------------------------------

  // The speed from which there is room, in so many metres, to signal and then stop at the line.
  function capFor(room) {
    let low = 2, high = 40;
    for (let n = 0; n < 12; n++) {
      const v = (low + high) / 2;
      if (SIGNAL * v + slowingDistance(v, 0, 0, LATE_BRAKE - 0.15, 1.3) + LINE_GAP + LENGTH / 2 < room) low = v; else high = v;
    }
    return low;
  }
  const changeRoom = v => FRONT + Math.max(CHANGE_MIN, far.change * v) + 4;
  // Metres before the line at which the blinker has to come on for a turn, at the latest.
  const turnRoom = (v, to, a = 0) => (PROMISE + 0.3) * v + slowingDistance(v, a, to, TURN_BRAKE, 1.3) + 2;

  function sameSoFar() {
    const other = lastTurns.findIndex(turn => turn !== lastTurns[0]);
    return other < 0 ? lastTurns.length : other;
  }

  // How often it has been this way lately, in seconds of dislike.
  function seenBefore(seg) {
    const ago = clock - (seenAt.get(lineOf(seg)) ?? -Infinity);
    if (open) return ago < ROADS.fresh ? ROADS.seen : ago < ROADS.memory ? ROADS.old : 0;
    return ago < FRESH ? SEEN.fresh : ago < MEMORY ? SEEN.old : 0;
  }
  const beyond = seg => lastOf(network.segment(network.segment(straightOn(seg)).next[0]));
  function seenAfter(turnId) {
    let seg = lastOf(network.segment(network.segment(turnId).next[0])), sum = 0;
    for (let n = 0; n < (open ? 2 : SEEN.ahead); n++, seg = beyond(seg)) sum += seenBefore(seg) * (n ? 1 : SEEN.first);
    return sum;
  }
  // Whether the street a turn leads to has a turn the other way at a good moment,
  // so that it needn't go round and round: 0 if it does, 1 if not, between if it is rather late.
  function noWayBack(turnId) {
    const { turn, next } = network.segment(turnId);
    let seg = network.segment(next[0]), time = seg.length / seg.limit, changes = 0;
    for (let k = 0; k < 24 && time < turnEvery.latest + 8; k++) {
      if (time > turnEvery.soonest) {
        for (const side of ['left', 'right']) {
          for (let at = seg, n = 0; at; at = at.beside[side] && n++ < changes ? network.segment(at.beside[side]) : null) {
            if (at.next.some(id => network.segment(id).turn !== 'straight' && network.segment(id).turn !== turn)) return clamp((time - turnEvery.latest) / 10, 0, 1);
          }
        }
      }
      if (!seg.next.some(id => network.segment(id).turn === 'straight')) return 1;
      if (seg.length >= changeRoom(seg.limit)) changes++;
      seg = beyond(seg);
      time += (seg.length + 25) / seg.limit;
    }
    return 1;
  }
  function remember(seg) {
    const line = lineOf(seg);
    if (!line) return;
    seenAt.delete(line); // to the back: the map stays in order, oldest first
    seenAt.set(line, clock);
    for (const [light, at] of seenAt) { if (clock - at < (open ? ROADS.memory : MEMORY)) break; seenAt.delete(light); }
  }

  // Looks along the street for turns that can be signalled in time, from this
  // lane or one that can be reached before them, and picks one that comes at a
  // good moment and doesn't just go round the block.
  function choosePlan(v) {
    if (open) return chooseRoad(v);
    const { soonest, latest, target } = turnEvery;
    const goal = target[0] + rng() * (target[1] - target[0]);
    plan = null;
    const start = nextLine(AXLE + 1);
    const options = [];
    let lane = start.seg, time = driven + timeFor(start.end - u - AXLE, v), room = Math.min(lane.length + EARLY, start.end - u - AXLE);
    let metres = start.end - u - AXLE;
    let known = 0;   // for streets it knows on the way there
    const longEnough = []; // how far it is to the end of each lane that has room to change lanes
    for (let k = 0; k < 40 && (time < latest + 30 || !options.length); k++) {
      const straight = lane.next.some(id => network.segment(id).turn === 'straight');
      const cap = capFor(metres), here = k === 0 && start.start < u + AXLE + EARLY;
      // It changes lanes on every other one at most, and before the blinker for the turn.
      const before = metres - turnRoom(lane.limit, 5) - BETWEEN * lane.limit, changes = longEnough.filter(end => end < before).length >> 1;
      const offer = (seg, moves) => {
        for (const id of seg.next) {
          const way = network.segment(id);
          if (way.turn === 'straight') continue;
          if (here ? cap < v + 0.2 : cap < seg.limit * WORTH_CAPPING) continue;
          const slow = metres / Math.min(lane.limit, cap + UNSEEN) - metres / lane.limit;
          options.push({ laneId: seg.id, light: seg.light, turnId: id, turn: way.turn, cap, time: time + slow, moves, known, forced: !straight });
        }
      };
      offer(lane, 0);
      for (const side of ['left', 'right']) {
        for (let at = lane, n = 1; n <= changes && at.beside[side]; n++) offer(at = network.segment(at.beside[side]), n);
      }
      if (!straight) break;
      if (room - EARLY >= changeRoom(lane.limit)) longEnough.push(metres);
      const over = network.segment(straightOn(lane));
      lane = network.segment(over.next[0]);
      metres += over.length + lane.length;
      time += (over.length + lane.length) / lane.limit;
      room = lane.length + EARLY;
      known += seenBefore(lane);
    }
    const last = lastTurns[0], same = sameSoFar();
    let best = Infinity;
    for (const o of options) {
      if (o.time < soonest && !o.forced) continue;
      const late = Math.max(0, o.time - latest);
      const again = o.turn === last ? AGAIN[Math.min(same, AGAIN.length) - 1] : 0;
      const row = o.turn === last ? same : 0;
      const trap = row ? NO_WAY_BACK * Math.min(row, 3) * noWayBack(o.turnId) : 0;
      const slower = 45 * Math.max(0, 1 - o.cap / network.segment(o.laneId).limit);
      const score = Math.abs(o.time - goal) + 10 * late + 60 * Math.max(0, late - 5) + again + trap + slower + 3 * o.moves
        + 6 * Math.max(0, v - o.cap - UNSEEN) + o.known + seenAfter(o.turnId) + 10 * rng() - FAST_ROADS * fastness(o);
      if (score < best) { best = score; plan = o; }
    }
    reroute();
  }

  // Walks to every segment that chooseRoad() will ask for when the car is on `id`, stopping after each
  // that had to be built. So they are made one at a time, long before.
  function* foresee(id) {
    const build = function* (which) { const made = network.has(which), seg = network.segment(which); if (!made) yield; return seg; };
    const toLine = function* (which) { let seg = yield* build(which); while (!endsAtLine(seg)) seg = yield* build(seg.next[0]); return seg; };
    const over = function* (seg) { return yield* toLine((yield* build(straightOn(seg))).next[0]); };
    let lane = yield* toLine(id);
    for (let k = 0; k <= ROADS.ahead; k++) {
      for (const way of lane.next) yield* build(way);
      for (const way of lane.next) yield* over(yield* over(yield* toLine(network.segment(way).next[0]))); // as far as seenAfter() looks
      if (lane.next.every(way => network.segment(way).turn !== 'straight')) break;
      lane = yield* over(lane);
    }
  }
  let foreseen = null, walk = null;
  function lookFurther() {
    const from = plan ? plan.turnId : path.parts[0]?.seg.id;
    if (!from) return;
    if (from !== foreseen) { foreseen = from; walk = foresee(plan ? network.segment(from).next[0] : from); }
    if (walk?.next().done) walk = null;
  }

  // The same on open roads. Where the road ends at another, it has to turn, however late it is
  // to signal. Elsewhere it may go straight on for the length of another road.
  function chooseRoad(v) {
    const { latest, target } = turnEvery, goal = target[0] + rng() * (target[1] - target[0]);
    plan = null;
    extend();
    const start = nextLine(AXLE + 1), room = start.end - u - AXLE;
    let lane = start.seg, time = driven + timeFor(room, v), known = 0, best = Infinity;
    for (let k = 0; k < ROADS.ahead; k++) {
      const ways = lane.next.map(network.segment), forced = ways.every(way => way.turn !== 'straight');
      for (const way of ways) {
        if (way.turn === 'straight' || (!forced && k === 0 && capFor(room) < v + 0.2)) continue;
        const again = way.turn === lastTurns[0] ? AGAIN[Math.min(sameSoFar(), AGAIN.length) - 1] : 0;
        const score = Math.abs(time - goal) + 3 * Math.max(0, time - latest) + again + known + seenAfter(way.id) + 40 * rng();
        if (score < best) { best = score; plan = { laneId: lane.id, light: lineOf(lane), turnId: way.id, turn: way.turn, cap: Infinity, time, forced }; }
      }
      if (forced) break;
      const from = network.segment(network.segment(straightOn(lane)).next[0]);
      for (lane = from; ; lane = network.segment(lane.next[0])) {
        time += lane.length / lane.limit;
        if (endsAtLine(lane)) break;
      }
      known += seenBefore(lane);
    }
    reroute();
  }

  function fastness({ laneId, turnId }) {
    const way = network.segment(turnId);
    return way.limit + network.segment(laneId).limit + network.segment(way.next[0]).limit;
  }

  // How many lanes over the planned turn is: positive to the left.
  function lanesToPlan() {
    const part = plan && path.parts.find(p => lineOf(p.seg) && lineOf(p.seg) === plan.light);
    if (!part) return 0;
    for (const [side, sign] of [['left', 1], ['right', -1]]) {
      for (let seg = part.seg, n = 0; ; n++) {
        if (seg.id === plan.laneId) return n * sign;
        if (!seg.beside[side]) break;
        seg = network.segment(seg.beside[side]);
      }
    }
    return 0;
  }

  function signal(side, dt) {
    dark = indicator || side ? 0 : dark + dt;
    signalled = side && side === indicator ? signalled + dt : 0;
    indicator = side;
  }

  // --- Changing lanes ----------------------------------------------------------

  // Whether the lane beside is free for the car to move into.
  function isFree(side, state, others) {
    const sin = Math.sin(state.heading), cos = Math.cos(state.heading), v = state.speed;
    const target = network.segment(partAt(AXLE).seg.beside[side]), p = target.points[0];
    const lane = p.heading, over = (p.x - state.x) * Math.cos(lane) - (p.z - state.z) * Math.sin(lane);
    for (const o of others) {
      const dx = o.x - state.x, dz = o.z - state.z, along = dx * sin + dz * cos, left = dx * cos - dz * sin;
      if (Math.abs(along) > 80 || Math.abs(left - over) > WIDTH + 0.3) continue;
      const gap = Math.abs(along) - LENGTH, closing = along > 0 ? v - o.speed : o.speed - v;
      if (gap < 4 + Math.max(0, closing) * 3 + (along > 0 ? v : o.speed) * 0.4) return false;
    }
    return true;
  }

  // Moves over to the lane on one side: blinker, a look, then one smooth curve.
  // Works for any pair of lanes that run side by side.
  function updateChange(dt, state, others) {
    const v = state.speed, part = partAt(AXLE), onLane = part.seg.kind === 'lane';
    // As fast as it may be going by the time it moves over: it could be speeding up out of a turn.
    const speed = Math.min(part.seg.limit, v + (change ? 1.5 : 1.5 + FEEL.pull * CHANGE_SIGNAL));
    const space = part.end - u - FRONT - 2, length = Math.max(CHANGE_MIN, far.change * speed);
    if (change?.moving) {
      signal(change.side, dt);
      if (!path.blending || u + 1 >= path.blending.from + path.blending.length) { change = null; signal(null, dt); }
      return;
    }
    if (change) {
      signal(change.side, dt);
      if (!onLane || (signalled < CHANGE_SIGNAL && change.on !== part.seg.id)) return;
      if (space < length || !part.seg.beside[change.side]) { change = null; signal(null, dt); return; }
      if (signalled < CHANGE_SIGNAL || !isFree(change.side, state, others)) return;
      moveOver(part, state, clamp(CHANGE_TIME * speed, length, space));
      change.moving = true;
      return;
    }
    const over = lanesToPlan();
    if (!over || indicator || path.blending || dark < BETWEEN || driven < 2.5 || partAt(0).seg.turn !== 'straight') return;
    // The blinker goes on early, so that it can move over from the start of a lane: a block is
    // gone in five seconds.
    const side = over > 0 ? 'left' : 'right', begins = u + AXLE + CHANGE_SIGNAL * speed;
    const on = path.parts.find(p => p.seg.kind === 'lane' && p.end > begins);
    if (!on || on.start > begins || on.seg.light === plan.light || !on.seg.beside[side]) return;
    if (on.end - begins < changeRoom(Math.min(on.seg.limit, speed))) return;
    change = { side, moving: false, on: on.seg.id };
    signal(change.side, dt);
  }

  // --- Overtaking --------------------------------------------------------------

  // Metres from the car's nose for which there is a lane beside this one, `side` of it.
  function runBeside(side) {
    let end = 0;
    for (const part of path.parts) {
      if (part.end <= u + AXLE) continue;
      if (!part.seg.beside[side]) break;
      end = part.end - u - FRONT;
    }
    return end;
  }
  // The nearest car in the lane beside, on its `side`: { along: metres from middle to middle, speed }.
  function nearestBeside(side, state, others, from, to) {
    const sin = Math.sin(state.heading), cos = Math.cos(state.heading), sign = side === 'left' ? 1 : -1;
    let best = null;
    for (const o of others) {
      const dx = o.x - state.x, dz = o.z - state.z, along = dx * sin + dz * cos, left = (dx * cos - dz * sin) * sign;
      if (along < from || along > to || left < 1.8 || left > 5.5 || Math.cos(o.heading - state.heading) < 0.9) continue;
      if (!best || Math.abs(along) < Math.abs(best.along)) best = { along, speed: o.speed };
    }
    return best;
  }

  // Out behind a slower car, past it, and back in: only where there is a lane for
  // it, and only if there is room for all of that before it ends. Signals both ways.
  function updateOvertaking(dt, state, others, lead) {
    const v = state.speed, part = partAt(AXLE), { seg } = part;
    if (change?.moving) {
      signal(change.side, dt);
      if (!path.blending || u + 1 >= path.blending.from + path.blending.length) { change = null; signal(null, dt); }
      return;
    }
    const side = change?.side ?? (seg.beside.left ? 'left' : seg.beside.right ? 'right' : null);
    const room = side ? runBeside(side) : 0, top = Math.min(seg.limit, v + 4), length = Math.max(CHANGE_MIN, far.change * top);
    if (change) {
      signal(change.side, dt);
      if (seg.passing) fallIn(ahead(side)); // not to speed up now only to brake behind it
      if (room < length) { change = null; signal(null, dt); return; }
      if (signalled < CHANGE_SIGNAL || !isFree(side, state, others)) return;
      moveOver(part, state, clamp(CHANGE_TIME * v, length, room));
      change.moving = true;
      return;
    }
    if (!side || indicator || path.blending || dark < BETWEEN) return;
    const change1 = CHANGE_SIGNAL * v + length + 8;
    if (seg.passing) { // out there: back in once past, unless there is another to pass
      const next = ahead(side);
      if (next && next.speed < seg.limit * OVERTAKE.slower) {
        if (passRoom(next.along - LENGTH, next.speed, v) < room) return;
        // No room to pass this one too: it falls in behind it.
        fallIn(next);
      }
      const behind = nearestBeside(side, state, others, -70, 0);
      if (room < change1 || !isFree(side, state, others)) return;
      if (behind && behind.along > -(LENGTH + OVERTAKE.past.metres + OVERTAKE.past.seconds * behind.speed)) return;
    } else {
      if (!lead || lead.speed > seg.limit * OVERTAKE.slower || lead.speed < 3 || lead.gap > Math.max(OVERTAKE.near * Math.max(v, 8), OVERTAKE.nearing * (v - lead.speed))) return;
      if (room < change1 + passRoom(lead.gap, lead.speed, v)) return;
      if (!isFree(side, state, others)) return;
    }
    change = { side, moving: false };
    signal(side, dt);

    // The car it would be behind, back in its own lane.
    function ahead(side) { return nearestBeside(side, state, others, 0, 30 + OVERTAKE.pace * v * 2); }
    function fallIn(next) {
      if (next) pacer.demand(clamp(Math.max((next.along - LENGTH - 10 - 1.2 * next.speed) * 0.12, open ? -0.6 : -Infinity) + (next.speed - v) * 0.6, -2, 2), 'Keeping a gap');
    }
    // Metres driven getting past a car and back in front of it, speeding up to the limit.
    function passRoom(gap, speed, from) {
      const over = Math.max(1, seg.limit * 0.98 - speed), slower = seg.limit - Math.min(seg.limit, from);
      const metres = gap + 2 * LENGTH + OVERTAKE.past.metres + OVERTAKE.past.seconds * speed;
      return (metres + slower * slower / (2 * far.feel.pull)) / over * seg.limit + CHANGE_SIGNAL * seg.limit + far.change * seg.limit;
    }
  }

  function moveOver(part, state, length) {
    const rear = rearOf(state);
    path.replace(network.segment(part.seg.beside[change.side]), u, u - part.start);
    path.clearBlend();
    blendCap = Infinity;
    const spot = path.project(rear.x, rear.z, u);
    u = spot.u;
    path.blend(u, length, spot.left, Math.tan(wrap(state.heading - spot.heading)));
    extend();
  }

  // --- Lights and junctions ----------------------------------------------------

  // What a light will show over the next while: [{at, colour}], each until the
  // next one. Read again every second, and at once if it does something else.
  function forecast(id, time) {
    const colourAt = t => {
      let n = lights.changes.length - 1;
      while (n > 0 && lights.changes[n].at > t) n--;
      return lights.changes[n].colour;
    };
    const colour = network.lightState(id, time);
    if (lights.id !== id || time < lights.at || time > lights.at + 1 || colourAt(time) !== colour) {
      const changes = [{ at: time, colour }];
      for (let t = time, was = colour; t < time + 45; t += 0.75) {
        const then = network.lightState(id, t + 0.75);
        if (then === was) continue;
        let low = t, high = t + 0.75;
        while (high - low > 0.03) { const mid = (low + high) / 2; if (network.lightState(id, mid) === was) low = mid; else high = mid; }
        changes.push({ at: high, colour: then });
        was = then;
      }
      lights = { id, at: time, changes };
    }
    return { colour, next: colour2 => lights.changes.find(c => c.at > time && c.colour === colour2)?.at ?? Infinity };
  }

  // For how many seconds someone else will still be crossing our way over the
  // junction. A look every 0.1s will do.
  function isBusy(way, time, state, others) {
    if (busy.id !== way.id || time < busy.at || time >= busy.at + 0.1) busy = { id: way.id, at: time, value: open ? crossingFor(way, state, others) : watchJunction(way, state, others) };
    return busy.value;
  }

  // On open roads the others let it go first (see traffic.js), so this only matters after someone has driven by hand: 1 if
  // anybody on the junction now would run into us there.
  function crossingFor(way, state, others) {
    const line = nextLine(FRONT);
    return crossings.isBlocked(way, line.end - u - AXLE, Math.max(0, state.speed), way.limit, state, others) ? 1 : 0;
  }

  // The fastest steady speed at which it reaches the point where it would have to
  // brake for the line only when the light turns green.
  function rollingSpeed(v, wait, room, top) {
    let low = 0, high = top;
    for (let n = 0; n < 10; n++) {
      const to = (low + high) / 2, rate = to < v ? 1 : 1.2, t = Math.min(wait, Math.abs(v - to) / rate);
      const end = v + Math.sign(to - v) * rate * t;
      if ((v + end) / 2 * t + to * (wait - t) + slowingDistance(to, 0, 0, LATE_BRAKE, 1.3) < room) low = to; else high = to;
    }
    return low;
  }

  function mindLine(time, v, lead, state, others) {
    const line = nextLine(FRONT);
    const id = line.seg.id, way = following(line)?.seg, nose = line.end - u - FRONT, room = nose - LINE_GAP;
    const waiting = v < 0.3 ? 'Waiting at a light' : 'Slowing for a light';
    if (nose > far.line || !way) return;
    // Where it is about to turn, the blinker goes on first and the slowing waits for it.
    const early = plan && id === plan.laneId && way.id === plan.turnId && signalled < PROMISE && v > 1;
    const a = Math.max(0, pacer.acceleration);
    // True while slowing has to wait, which it does by holding its speed.
    const waitForBlinker = () => {
      if (!early) return false;
      hurryBlinker = true;
      const least = slowingDistance(v, a, 0, LATE_BRAKE, 1.3);
      if (least > room) {
        if (open && plan.forced) return false; // it can't go on, signalled or not
        dropTurn(v);
        return false;
      }
      if (least + v * (PROMISE - signalled + 0.5) > room) pacer.demand(0, '');
      return true;
    };
    // The first line after it takes over may be too near to stop at calmly. That is
    // settled when it first looks, and holds until it has stopped or is over it.
    if (late === undefined) late = slowingDistance(v, a, 0, LIGHT_BRAKE, 1.3) > room ? id : null;
    if (v < 0.01) late = null;
    const sudden = late === id ? 'taking over late' : null;
    const stop = (brake, why, emergency = sudden) => { if (!waitForBlinker()) pacer.reach(id, 0, room + (changed === id ? NEARER : sudden ? 0.4 : 0), brake, why, { emergency, sharp: changed === id }); };

    if (line.seg.light) {
      const { colour, next } = forecast(line.seg.light, time);
      const arrival = time + timeFor(nose, v);
      if (colour === 'red') {
        goingOn = null;
        const wait = next('green') - time + 0.2, top = Math.min(limitOf(line), v + 3);
        const roll = wait < 45 ? rollingSpeed(v, wait, room, top) : 0;
        const slowest = room < ROLL.near ? Math.min(ROLL.slowest, Math.max(v, 1)) : ROLL.share * line.seg.limit;
        if (v < 0.3 || roll < slowest || (path.blending && !change)) stop(LIGHT_BRAKE, waiting, sudden ?? 'a red light');
        else if (roll < top - 0.05 && !waitForBlinker()) pacer.cruise(roll, waiting);
        return;
      }
      const lasts = colour === 'green' ? next('amber') : time;
      // Not to waver, nor to brake hard at the last moment for what it can still cross.
      const easy = slowingDistance(v, pacer.acceleration, 0, LIGHT_BRAKE + 0.2, 1.3) < room;
      const leeway = colour !== 'green' ? 0 : stopping === id ? -DOUBT : easy ? DOUBT : LATE_DOUBT;
      if (arrival > lasts + leeway && goingOn !== id) {
        const near = colour === 'amber' && stopping !== id && !easy && arrival < next('red') - 1;
        const canStop = !near && (v < 0.5 || slowingDistance(v, stopping === id ? pacer.acceleration : a, 0, AMBER_BRAKE, AMBER_JERK) < room + 0.6);
        // (Well over the limit it needn't slow down before it is across.)
        if (canStop || Math.min(arrival, time + nose / Math.max(1, v)) > next('red') - 0.15) {
          // Too near the end of green to start off, or time to stop.
          stopping = id;
          if (colour === 'amber' && !easy) changed = id;
          stop(colour === 'amber' ? LATE_BRAKE : LIGHT_BRAKE, waiting, sudden ?? 'a light that changed late');
          return;
        }
        if (isBusy(way, time, state, others)) { // no going on into someone
          pacer.reach(id, 0, room, AMBER_BRAKE, 'Waiting for the junction to clear', { emergency: 'someone crossing' });
          return;
        }
        goingOn = id;
      }
      if (arrival <= lasts + leeway) stopping = null;
    }
    if (room > slowingDistance(v, a, 0, LATE_BRAKE, 1.3) + v + 4) return;
    const noExit = lead && lead.at > line.end && lead.speed < 2.5
      && lead.at - LENGTH - 3.5 < path.parts[path.parts.indexOf(line) + 1].end - 4 + LENGTH / 2;
    if (goingOn === id) return;
    const clears = isBusy(way, time, state, others);
    if (!noExit && !clears) return;
    // Too late to stop calmly: only for someone who will still be there.
    const calmly = slowingDistance(v, pacer.acceleration, 0, FIRM, 4) < room + 0.6;
    if (!calmly && !noExit && clears + 0.5 < nose / Math.max(1, v)) { pacer.demand(0, ''); return; }
    pacer.reach(id, 0, room, LATE_BRAKE, 'Waiting for the junction to clear', { emergency: clears ? 'someone crossing' : null });
  }

  // --- Coming back to a lane ---------------------------------------------------

  function rearOf(state) {
    return { x: state.x - AXLE * Math.sin(state.heading), z: state.z - AXLE * Math.cos(state.heading) };
  }

  function takeNearest(state) {
    const spot = network.nearest(state.x, state.z, state.heading), rear = rearOf(state);
    path.reset(network.segment(spot.id));
    u = path.project(rear.x, rear.z, spot.s - AXLE).u;
  }

  // How much road is left to line up in, before a line where it will have to stop.
  function roomToLineUp(time, v) {
    const line = nextLine(FRONT - 6);
    const room = line.end - u - FRONT - LINE_GAP;
    if (!line.seg.light) return Infinity;
    const left = Math.max(0, room);
    const passes = (v > 8 ? [time, time + left / v + 0.5] : [time, time + left / 4, time + 1.5 + left / 2]).every(t => network.lightState(line.seg.light, t) === 'green');
    return passes ? Infinity : room;
  }

  // Anywhere in the lane, pointing roughly along it. Such a car can wait where it is.
  const inLane = (left, off) => Math.abs(left + AXLE * Math.sin(off)) < IN_LANE.metres && Math.abs(off) < IN_LANE.radians;

  // The cars it could brush against while it lines up. One ahead in the lane itself
  // isn't among them: it keeps its distance from that anyway.
  function besideUs(state, others) {
    return others.filter(o => {
      if (o === state || Math.hypot(o.x - state.x, o.z - state.z) > 40) return false;
      const spot = path.project(o.x, o.z, u, true);
      return !(spot.u > u + AXLE + LENGTH && Math.abs(spot.left) < WIDTH + 0.3);
    });
  }

  // Whether it can follow the blend without coming too near them, if they go on as
  // they are. If one is too near already, it may not come any nearer.
  function passesClear(from, length, v, state, beside) {
    if (!beside.length) return true;
    const least = beside.map(o => Math.min(BESIDE, spaceBetween(state, o) - 0.01)), pace = Math.max(v, 2);
    for (let d = 0; d <= length; d += d < 3 ? 0.25 : 1) {
      const p = path.at(from + d), sin = Math.sin(p.heading), cos = Math.cos(p.heading);
      const me = { x: p.x + AXLE * sin, z: p.z + AXLE * cos, heading: p.heading };
      for (let n = 0; n < beside.length; n++) {
        const o = beside[n], gone = o.speed * d / pace;
        const them = { x: o.x + Math.sin(o.heading) * gone, z: o.z + Math.cos(o.heading) * gone, heading: o.heading };
        if (spaceBetween(me, them) < least[n]) return false;
      }
    }
    return true;
  }

  // A curve from here onto the path, if there is one that is comfortable now and
  // no longer than `room`. From in the lane it may go on over the stop line: if the
  // light is red it waits there first.
  function findBlend(state, room, others) {
    const rear = rearOf(state), v = Math.max(0, state.speed);
    const spot = path.project(rear.x, rear.z, u, true), off = wrap(state.heading - spot.heading);
    if (Math.abs(off) > 0.95 || Math.abs(spot.left) > 14) return false;
    const near = inLane(spot.left, off);
    if (near) room = Infinity;
    const slope = Math.tan(off), beside = others.length ? besideUs(state, others) : [];
    // In the middle of a turn the bend is there anyway. Pointing out of its lane at
    // speed, it takes a firm turn of the wheel to stay near it.
    for (const firm of near ? [false, true] : [false]) for (let length = Math.max(7, 2 * v); length < Math.min(95, room); length *= 1.2) {
      path.blend(spot.u, length, spot.left, slope);
      let most = 0, widest = 0, bend = 0;
      for (let n = 0; n <= 16; n++) {
        const at = spot.u + length * n / 16, p = path.at(at), { x, z, curvature } = p;
        most = Math.max(most, Math.abs(curvature));
        const base = path.at(at, true);
        widest = Math.max(widest, Math.hypot(x - base.x, z - base.z));
        bend = Math.max(bend, Math.abs(base.curvature));
      }
      const allowed = firm ? FIRMLY : near ? clamp(bend * v * v + 0.7, 1.6, 3.2) : 1.6;
      if (most > 0.17 || most * v * v > allowed || widest > Math.abs(spot.left) + 2) continue;
      if (!passesClear(spot.u, length, v, state, beside)) continue;
      u = spot.u;
      blendCap = Math.sqrt((near ? 2.4 : 1.9) / Math.max(most, 1e-4));
      return true;
    }
    path.clearBlend();
    return false;
  }

  function inTheWay(state, others, forwards) {
    const sin = Math.sin(state.heading), cos = Math.cos(state.heading), way = forwards ? 1 : -1;
    return others.some(o => {
      const dx = o.x - state.x, dz = o.z - state.z, along = (dx * sin + dz * cos) * way;
      return along > 0 && along < LENGTH + 3 && Math.abs(dx * cos - dz * sin) < WIDTH + 0.8;
    });
  }

  // Someone who stands there facing it, and will for as long as it does.
  function facesUs(state, others) {
    const sin = Math.sin(state.heading), cos = Math.cos(state.heading);
    return others.some(o => {
      const dx = o.x - state.x, dz = o.z - state.z, along = dx * sin + dz * cos;
      return o.speed < 0.3 && Math.cos(o.heading - state.heading) < 0.3 && along > 0 && along < 2 * LENGTH + 3 && Math.abs(dx * cos - dz * sin) < WIDTH + 2.5;
    });
  }

  // Chooses a lane to go to, and how. It may be any lane the car more or less
  // points along, not only the nearest.
  function chooseRejoin(time, state) {
    const rear = rearOf(state), v = state.speed, lanes = new Map();
    for (const turned of [0, 1.2, -1.2]) {
      const spot = network.nearest(state.x, state.z, state.heading + turned), seg = network.segment(spot.id);
      lanes.set(seg.id, { seg, s: spot.s });
      for (const id of [seg.beside.left, seg.beside.right]) if (id && !lanes.has(id)) lanes.set(id, { seg: network.segment(id), s: spot.s });
    }
    let best = null;
    for (const { seg, s } of lanes.values()) {
      path.reset(seg);
      u = path.project(rear.x, rear.z, s - AXLE).u;
      extend();
      const spot = path.project(rear.x, rear.z, u, true);
      const way = planRejoin({ left: spot.left, off: wrap(state.heading - spot.heading), curvature: curvatureOf(state), room: roomToLineUp(time, v) });
      if (way && (!best || way.cost < best.way.cost)) best = { seg, way, u: spot.u };
    }
    if (best) {
      path.reset(best.seg);
      u = best.u;
      extend();
    } else takeNearest(state);
    recovery.way = best?.way ?? { back: 0, wheel: 0 };
    recovery.backed = recovery.since = recovery.blocked = 0;
  }

  function backInLane(v) {
    mode = 'lane';
    choosePlan(v);
    return null;
  }

  // Where the rear axle is, seen from the path.
  function whereabouts(state) {
    const rear = rearOf(state), spot = path.project(rear.x, rear.z, u, true);
    return { u: spot.u, left: spot.left, off: wrap(state.heading - spot.heading) };
  }

  // What to call it when it has to brake hard for where it is or where it is heading.
  function wrongWith({ x, z, heading, speed }, off) {
    const isOff = ahead => {
      const at = [x + Math.sin(heading) * ahead, z + Math.cos(heading) * ahead];
      return [0, 1, 2, 3].every(n => Math.abs(network.nearest(...at, heading + n * Math.PI / 2).offset) > KERB);
    };
    if (isOff(0) || isOff(speed)) return 'off the road';
    // In a lane that goes the other way, even if it has set its mind on one that doesn't.
    const across = turned => Math.abs(network.nearest(x, z, heading + turned).offset);
    return Math.cos(off) < 0 || (across(Math.PI) < IN_LANE.metres && across(0) > 3) ? 'facing the wrong way' : 'leaving its lane';
  }

  // Slows down, then makes for a lane, backing up first if that is quicker. In its
  // lane and short of a line where it has to stop, it waits before it does either.
  function recover(dt, time, state, others) {
    const v = state.speed;
    askForGreen(time, Math.max(0, v));
    recovery.since += dt;
    const waits = () => {
      const at = whereabouts(state);
      return inLane(at.left, at.off) && Number.isFinite(roomToLineUp(time, v));
    };
    // It meant to back up, but by the time it has slowed down it is in its lane.
    if (recovery.way?.back > 0 && recovery.backed === 0 && v > -0.01 && waits()) recovery.way = null;
    if (!recovery.way) {
      takeNearest(state);
      extend();
      if (v > -0.05 && findBlend(state, roomToLineUp(time, v), others)) return backInLane(v);
      if (v < CREEP + 0.5 && !waits()) chooseRejoin(time, state);
    } else if (recovery.since > SECOND_THOUGHTS && recovery.backed >= recovery.way.back) chooseRejoin(time, state);
    extend();
    const backing = recovery.way && recovery.backed < recovery.way.back;
    const room = roomToLineUp(time, v);
    if (recovery.way && !backing && room < 1 && recovery.since > 1) chooseRejoin(time, state); // a light has changed
    if (!backing && v > -0.05 && findBlend(state, room, others)) return backInLane(v);
    const spot = whereabouts(state);
    u = spot.u;
    reason = 'Getting back in lane';
    indicator = null;
    if (backing && v <= 0.01 && recovery.rolling) { // stopped, somewhere further on: does it still have to?
      recovery.rolling = false;
      pacer.reset();
      chooseRejoin(time, state);
      return null;
    }
    if (backing && v <= 0.01) {
      recovery.backed -= Math.min(0, v) * dt;
      recovery.since = 0;
      recovery.blocked = v > -0.2 ? recovery.blocked + dt : 0;
      if (inTheWay(state, others, false) || recovery.blocked > BLOCKED) { recovery.way = { back: 0, wheel: 0 }; recovery.blocked = 0; }
      const steer = steerFor(backingBend(recovery.way.wheel, spot.left, spot.off), 0);
      recovery.up += dt;
      const pressed = v < -0.02 || recovery.up > SHIFTING;
      return { throttle: 0, brake: pressed ? clamp((BACK_UP + v) * 1.5, 0.02, 1) : 0, steer, reverse: true };
    }
    recovery.up = 0;
    const bend = towardsLane(spot.left, spot.off);
    const gentle = Math.min(1, 3.4 / Math.max(0.01, v * v * Math.abs(bend)));
    const steer = steerFor(bend * gentle, v);
    if (v < -0.02) return { throttle: 0.9, brake: 0, steer };
    const someone = inTheWay(state, others, true);
    if (backing) recovery.rolling = true;
    else if (recovery.way) {
      recovery.blocked = v < 0.2 && !someone && room >= 1 ? recovery.blocked + dt : 0;
      if (recovery.blocked > BLOCKED) { recovery.way = { back: 4, wheel: 0 }; recovery.backed = recovery.blocked = 0; }
    }
    pacer.begin(v);
    const astray = Math.abs(spot.left) > 1 && v * Math.sin(spot.off) * Math.sign(spot.left) > LEAVING_ROAD;
    const farOut = Math.abs(spot.left) > FAR_OUT && v > 8;
    recovery.facing = Math.abs(v) < 0.05 && facesUs(state, others) ? recovery.facing + dt : 0;
    if (recovery.facing > FACE_OFF.wait && !backing) {
      recovery.way = { back: FACE_OFF.back, wheel: 0 };
      recovery.backed = recovery.since = recovery.blocked = recovery.facing = 0;
    }
    if (someone) pacer.demand(-Math.max(1.5, v * v / 3), '', 20, 'someone in the way');
    else if (v > CREEP + 0.5) pacer.demand(astray ? -5 : farOut ? -4 : -SLOWING, '', astray || farOut ? 15 : 4, astray || farOut ? wrongWith(state, spot.off) : null);
    if (room < 1) pacer.demand(-Math.max(1, v * v / 2), '', 10, 'a red light');
    else if (Number.isFinite(room) && v > 1.5) pacer.reach('line up', 0, room, LATE_BRAKE, '', { emergency: 'a red light' });
    if (backing) {
      pacer.demand(-clamp(v * 4, 0.8, FIRM), '', 8);
      if (v > 1 && wrongWith(state, spot.off) === 'off the road') pacer.demand(-4, '', 15, 'off the road');
    }
    else pacer.demand(clamp((CREEP - v) * 1.5, -SLOWING, 2), '', 4);
    const before = pacer.acceleration, a = pacer.step(dt, 6);
    if (v < 0.02 && a <= 0) return { throttle: 0, brake: 0.3, steer };
    return { ...pedalsFor(a + (a - before) / dt * PEDAL_LAG, v), steer };
  }

  // --- Turning -----------------------------------------------------------------

  function dropTurn(v) {
    signal(null, 0);
    signalled = 0;
    choosePlan(v);
  }

  // Looks after the blinker and the plan as the car moves along.
  function mindTurn(dt, v) {
    const part = partAt(0);
    if (isTurn(part) || isTurn(partAt(AXLE))) { // on it
      const turning = isTurn(part) ? part : partAt(AXLE);
      signal(turning.seg.turn, dt);
      if (!turning.done) { turning.done = true; lastTurns = [turning.seg.turn, ...lastTurns.slice(0, 5)]; }
      driven = 0;
      return;
    }
    if (lastTurns.length && indicator && !change && driven === 0) { signal(null, dt); choosePlan(v); }
    if (v > 0.3) driven += dt;

    const lane = nextLine(AXLE);
    if (lane.seg.id !== approach) { // past another junction
      approach = lane.seg.id;
      remember(lane.seg);
      const missed = !plan || !path.parts.some(p => lineOf(p.seg) === plan.light && p.end > u + AXLE);
      const escaping = plan && sameSoFar() >= 3 && plan.turn !== lastTurns[0]; // that is worth a longer drive
      const late = plan && !escaping && driven + timeFor(nextStart() - u - AXLE, v) > turnEvery.latest + 6;
      if (!change && (missed || late)) choosePlan(v);
    }
    // Still in another lane where the blinker would have to come on: there is no making that turn.
    if (!open && plan && !change && !turnAhead && nextStart() - u - AXLE < turnRoom(v, 5)) choosePlan(v);
    if (change) return;
    const turn = plan && turnPart();
    if (!turn) { signal(null, dt); return; }
    const room = turn.start - u - AXLE, before = path.parts[path.parts.indexOf(turn) - 1];
    // Best once it is over the junction before, where it's clear which turn is meant. But at speed
    // a short block is no room to signal and slow down in, and it doesn't drive slower for that.
    const a = Math.max(0, pacer.acceleration), clear = u + AXLE >= before.start - EARLY;
    if (open && !clear) { signal(null, dt); return; }
    const wanted = open ? Math.max(60, (SIGNAL + 0.4) * v + slowingDistance(v, a, 0, far.stop, 1.3) + 6) : turnRoom(v, limitOf(turn), a) + (clear ? 0.7 * v + 6 : 0);
    signal(indicator || ((room < wanted || hurryBlinker) && dark > BETWEEN) ? turn.seg.turn : null, dt);
  }
  const nextStart = () => path.parts.find(p => lineOf(p.seg) && lineOf(p.seg) === plan?.light)?.end ?? u;

  // --- Speed -------------------------------------------------------------------

  function mindRoad(v) {
    const here = partAt(AXLE);
    const top = here.seg.limit * (isTurn(here) ? 0.98 : far.hold);
    // Too late to stop for the light, it goes on as it is until it is over the line.
    const holding = goingOn && goingOn === nextLine(FRONT).seg.id && v > top + 1;
    if (holding) pacer.demand(0, '');
    else pacer.cruise(top, '', OVER_LIMIT);
    if (!isTurn(here)) pacer.cruise(planned(here), '', EASE);
    if (path.blending && u < path.blending.from + path.blending.length) pacer.cruise(blendCap);
    const gain = open ? 0 : Math.max(0, pacer.acceleration) ** 2 / (2 * FEEL.jerk); // what it still gains while it stops speeding up
    let hardest = 0, bend = null;
    for (const part of path.parts) {
      const d = part.start - u - AXLE;
      if (d > far.road) break;
      if (d > 0 && limitOf(part) < v + gain + 0.5) {
        const { cap, laneId } = plan ?? {};
        if (isTurn(part)) mindTurnSpeed(part, d - 0.5, v);
        else if (part.seg.id === laneId && cap < part.seg.limit) pacer.reach(`${laneId}/cap`, cap, d - EARLY, EASE, '', { wish: true });
        else if (!holding) pacer.reach(part.seg.id + '/limit', limitOf(part), d, far.limit, '');
      }
      for (const p of bendsOf(part.seg)) {
        const to = part.start + p.s - u - AXLE;
        if (to < -2 || p.speed > v + 0.5) continue;
        if (to < 2) { pacer.cruise(p.speed, 'Slowing for a bend'); continue; }
        // Long bends tighten slowly: the first that has to be slowed for may not be the sharpest.
        const need = open ? 1e4 - to + slowingDistance(v, Math.max(0, pacer.acceleration), p.speed, far.bend, 1.3) : (v * v - p.speed * p.speed) / (2 * to);
        if (need > hardest) { hardest = need; bend = { to, speed: p.speed }; }
      }
    }
    if (bend) pacer.reach('bend', bend.speed, bend.to, far.bend, 'Slowing for a bend');
  }

  function mindTurnSpeed(part, d, v) {
    const to = limitOf(part);
    if (signalled < PROMISE && plan?.turnId === part.seg.id && v > to + 0.3) {
      const a = Math.max(0, pacer.acceleration);
      if (slowingDistance(v, a, to, LATE_BRAKE, 1.3) < d) { if (slowingDistance(v, a, to, far.turn, 1.3) + v > d) pacer.demand(0, ''); return; }
      if (!open || !plan.forced) { dropTurn(v); return; }
    }
    pacer.reach(part.seg.id, to, d, far.turn, '');
  }

  // Asks for every light on the way, long before it gets there, and now and then again, as it
  // may be faster or slower than it thought. Where it means to turn it asks for those straight
  // on too: the turn may come to nothing.
  function askForGreen(time, v) {
    if (time >= askedAt && time < askedAt + ASK_EVERY) return;
    askedAt = time;
    for (const part of path.parts) {
      if (!part.seg.light || part.end < u + FRONT) continue;
      const eta = timeFor(part.end - u - FRONT, v);
      if (eta > ASK_AHEAD) break;
      network.requestGreen(part.seg.light, eta, time);
      if (part.seg.id === plan?.laneId) askStraightOn(network, part.seg, (beyond, limit) => eta + beyond / limit, time);
    }
    lights.id = null;
  }

  // The display would flicker if it showed what matters most at every instant.
  let unsaid = '', unsaidFor = 0;
  function say(words, dt) {
    unsaidFor = words === unsaid ? unsaidFor + dt : 0;
    unsaid = words;
    if (dt === 0 || unsaidFor > 0.4) reason = words;
  }

  // --- Every frame -------------------------------------------------------------

  function follow(dt, time, state, others) {
    if (state.speed < -0.05) return { throttle: 0.5, brake: 0, steer: 0 }; // it was backing up when it took over
    const v = Math.max(0, state.speed), rear = rearOf(state);
    const spot = path.project(rear.x, rear.z, u);
    u = spot.u;
    const off = wrap(state.heading - spot.heading);
    if (Math.abs(spot.left) > 2.5 || Math.abs(off) > 0.8 || u + AXLE < path.parts[0].start - 1) { engage(state); return null; } // knocked or moved off its path
    path.forget(u - 30);
    if (path.blending && u > path.blending.from + path.blending.length) { path.clearBlend(); blendCap = Infinity; }
    extend();

    // Over a stop line: that is when to ask for the next light.
    const line = nextLine(AXLE);
    if (line.end < u + FRONT && asked !== line.seg.id) {
      asked = line.seg.id;
      if (line.seg.light && network.lightState(line.seg.light, time) === 'red') overrun = line;
      lights.id = null;
    }
    askForGreen(time, v);

    pacer.begin(v);
    mindTurn(dt, v);
    hurryBlinker = false;
    if (!open) updateChange(dt, state, others);
    mindRoad(v);
    const lead = others.length ? findLead(u, state, others, nextLine(FRONT).end) : null;
    if (lead) pacer.follow(lead.gap, lead.speed, 'Keeping a gap', 'a car in front');
    else if (open) pacer.alone();
    // Stopped halfway into its lane, nose to nose with someone: it has to back off first.
    let askew = v < 0.05 && lead !== null && facesUs(state, others);
    if (askew) { const at = whereabouts(state); askew = Math.abs(at.off) > 0.2 || Math.abs(at.left) > 0.8; }
    recovery.facing = askew ? recovery.facing + dt : 0;
    if (recovery.facing > FACE_OFF.wait) { engage(state); recovery.way = { back: FACE_OFF.back, wheel: 0 }; return null; }
    if (open) {
      updateOvertaking(dt, state, others, lead);
      const merging = others.length ? findMerging(path, u, state, others, OVERTAKE.merge) : null;
      if (merging && !(lead && lead.gap < merging.gap)) pacer.demand(clamp(Math.max((merging.gap - 5 - merging.speed) * 0.25, open ? -0.7 : -Infinity) + (merging.speed - v) * 0.7, -FIRM, 2), 'Keeping a gap');
    }
    mindLine(time, v, lead, state, others);
    if (overrun) {
      // It took over just past the line. It stays there, if it can stop short of the crossing cars.
      const left = overrun.end + OVER - u - FRONT;
      if (network.lightState(overrun.seg.light, time) !== 'red' || (v > 0.3 && v * v / (2 * AMBER_BRAKE) > left)) overrun = null;
      else if (v < 0.3) pacer.demand(-0.5, 'Waiting at a light');
      else pacer.reach('over the line', 0, left, LATE_BRAKE, 'Waiting at a light', { emergency: 'taking over late' });
    }
    const before = pacer.acceleration, a = pacer.step(dt);

    const here = partAt(0), turning = isTurn(here) ? here : isTurn(partAt(AXLE)) ? partAt(AXLE) : null;
    if (change?.moving) say('Changing lanes', 0);
    else if (turning) say(`Turning ${turning.seg.turn}`, 0);
    else if (partAt(AXLE).seg.passing && v > 3) say('Overtaking', dt);
    else if (pacer.reason) say(pacer.reason, dt);
    else if (indicator) say(change ? 'Changing lanes' : `Turning ${indicator} ahead`, dt);
    else say(path.blending ? 'Getting back in lane' : 'Driving', dt);

    // Steer by the bend that will be there once the wheels have answered, and
    // lean gently back towards the path if the car is off it.
    const p = path.at(u + v * STEER_LAG), reach = Math.max(PULL_IN.metres, PULL_IN.seconds * v);
    const curvature = p.curvature - spot.left / reach ** 2 - 2 * off / reach;
    const most = far.sideways / Math.max(1, v * v);
    const steer = steerFor(clamp(curvature, -most, most), v);
    const holding = v < 0.005 && a <= 0;
    if (holding) return { throttle: 0, brake: 0.3, steer: steerFor(curvatureOf(state), 0) };
    return { ...pedalsFor(a + (a - before) / dt * PEDAL_LAG, v), steer };
  }

  // Takes over a car, wherever it is and whatever it is doing.
  function engage(state) {
    // Someone moved it: a new start. Otherwise it is as stuck as it was, and its
    // brakes are as far on.
    const moved = !last || Math.hypot(state.x - last.x, state.z - last.z) > Math.max(0.5, state.speed * 0.15) || Math.abs(wrap(state.heading - last.heading)) > 0.3;
    if (moved) { held = astray = 0; last = null; }
    pacer.reset(moved ? 0 : pacer.acceleration);
    blendCap = Infinity;
    signalled = 0;
    dark = BETWEEN;
    change = plan = approach = asked = overrun = goingOn = stopping = changed = indicator = null;
    late = undefined;
    lights = { id: null };
    recovery = { since: 0, way: null, backed: 0, up: 0, blocked: 0, facing: 0 };
    takeNearest(state);
    mode = 'recover'; // until the next update, if it is in a lane or nearly
    extend();
    askedAt = -Infinity;
    reason = 'Getting back in lane';
  }

  // Whether it is getting anywhere. Waiting for a light or for someone doesn't count.
  function mindProgress(dt, state, trying) {
    const away = spot0 ? Math.hypot(state.x - spot0.x, state.z - spot0.z) : Infinity;
    if (away > (mode === 'recover' ? 1.5 : 0.5)) { spot0 = { x: state.x, z: state.z }; held = 0; }
    else if (trying) held += dt;
    if (mode === 'recover') { if (trying) astray += dt; } else if (held === 0) astray = 0;
    last = { x: state.x, z: state.z, heading: state.heading };
  }

  function update(dt, time, state, others = []) {
    if (open && network.has) lookFurther();
    clock = time;
    frame = dt;
    if (!mode) engage(state);
    let out = mode === 'recover' ? recover(dt, time, state, others) : follow(dt, time, state, others);
    out ??= mode === 'recover' ? recover(dt, time, state, others) : follow(dt, time, state, others);
    out ??= { throttle: 0, brake: 0.5, steer: 0 };
    mindProgress(dt, state, mode === 'recover' ? Math.abs(state.speed) > 0.3 || out.brake !== 0.3 || recovery.facing > 0 : out.throttle > 0);
    // Said every time: a brake that is only holding must never be taken for reverse.
    return { throttle: out.throttle, brake: out.brake, steer: out.steer, indicator, reverse: out.reverse === true };
  }

  return {
    update, engage,
    get route() { return path.parts.filter(p => p.end > u + AXLE).map(p => p.seg); },
    get nextTurn() {
      if (mode !== 'lane') return null;
      const on = [partAt(0), partAt(AXLE)].find(isTurn);
      if (on) return { turn: on.seg.turn, distance: 0 };
      return plan ? { turn: plan.turn, distance: Math.max(0, nextStart() - u - AXLE) } : null;
    },
    get reason() { return reason; },
    // Pushing but going nowhere for 10 seconds: time to put the car back in the lane.
    get stuck() { return held >= STUCK || astray >= LOST; },
    // What it is braking hard for, over 2.5 m/s²: null in all normal driving.
    get emergency() { return pacer.emergency; },
  };
}
