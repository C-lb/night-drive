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
// CLOCK. `time` is the one clock for reading lights and for asking for them. If
// it starts again, make a new network and planner.

import { AXLE, LENGTH, PEDAL_LAG, PEDAL_UP, STEER_LAG, WIDTH, curvatureOf, pedalsFor, steerFor } from './car.js';
import { createJunctionWatch, createLookout } from './lookout.js';
import { createPacer, slowingDistance } from './pace.js';
import { bendsOf, createPath } from './path.js';
import { BACK_UP, CREEP, backing as backingBend, planRejoin, towardsLane } from './rejoin.js';
import { makeRng } from './rng.js';

const FRONT = AXLE + LENGTH / 2;
const wrap = a => (Math.abs(a) > Math.PI ? Math.atan2(Math.sin(a), Math.cos(a)) : a);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// Speed
const LIGHT_BRAKE = 1.8, TURN_BRAKE = 1.9, LATE_BRAKE = 2.3; // m/s²: usual; for a turn; when there is less room
const AMBER_BRAKE = 2.9, AMBER_JERK = 5; // the hardest it stops for a light that changes late
const EASE = 0.45;           // m/s², drifting down to a lower cruising speed
const LINE_GAP = 1;          // metres from the nose to the stop line
// Towards a red light it slows early, so as to be still rolling when it turns
// green. But crawling along half a street is worse than stopping: from further
// off than `near`, only at this share of the limit or more.
const ROLL = { slowest: 2.5, near: 28, share: 0.45 }; // m/s, metres
const DOUBT = 0.8;           // seconds: it may cross the line just into amber, as anyone would
const LATE_DOUBT = 1.7;      // and this far into it (of 3) rather than brake hard

// Turns
const SIGNAL = 3.3;          // seconds of blinker before slowing; the promise is 3
const PROMISE = 3.02;
const EARLY = 8;             // metres before the end of a junction where it's clear which turn a blinker means
const SOONEST = 26, LATEST = 46, TARGET = [27, 38]; // seconds of driving from one turn to the next
const LIGHT_DELAY = 2.5;     // seconds a light costs on average, not counting standing at it
const WORTH_CAPPING = 0.62;  // never drive slower than this share of the limit for a turn's sake

// How much it dislikes turning the same way again after 1, 2, 3.. of them, in
// seconds: twice is fine, four times is going round the block.
const AGAIN = [3, 40, 100, 200, 300];

// Changing lanes
const BETWEEN = 1.2;         // seconds with the blinker off before it announces something else
const CHANGE_SIGNAL = 2.1, CHANGE_TIME = { min: 3.8, max: 5.2 }, CHANGE_MIN = 22; // seconds, seconds, metres

// Steering
const PULL_IN = { metres: 3.5, seconds: 0.9 }; // the distance in which it closes in on its path
const MOST_SIDEWAYS = 2.4;

// Coming back to a lane
const SECOND_THOUGHTS = 8;   // seconds driving towards a lane before it thinks again

export function createPlanner(network, { seed, turnEvery = { soonest: SOONEST, latest: LATEST, target: TARGET } } = {}) {
  const rng = makeRng(`planner/${seed}`);
  const path = createPath(), pacer = createPacer();
  const findLead = createLookout(path), watchJunction = createJunctionWatch(network);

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
  let asked = null;           // the light asked for last
  let approach = null;        // the lane it was on
  let overrun = null;         // a red line it could not stop at
  let goingOn = null;         // a light it is too late to stop for
  let stopping = null;        // a light it means to stop for although it is still green
  let lights = { id: null };
  let busy = { id: null, at: 0, value: false };
  let blendCap = Infinity;
  let recovery = null, still = 0;
  let company = false;        // whether there is other traffic

  // --- The way ahead -----------------------------------------------------------

  const straightOn = seg => seg.next.find(id => network.segment(id).turn === 'straight') ?? seg.next[0];

  function extend() {
    while (path.parts.length < 48) {
      const last = path.parts[path.parts.length - 1];
      const enough = last.end > u + 260 && last.seg.kind === 'lane';
      if (enough && (!plan || path.parts.some(p => p.seg.light && p.seg.light === plan.light))) break;
      path.add(network.segment(plan && last.seg.id === plan.laneId ? plan.turnId : straightOn(last.seg)));
    }
  }
  function reroute() {
    path.cutAfter(u + AXLE);
    extend();
  }

  const partAt = d => path.partAt(u + d);
  const isTurn = part => part.seg.kind === 'junction' && part.seg.turn !== 'straight';
  const following = part => path.parts[path.parts.indexOf(part) + 1];
  const nextLine = d => path.parts.find(p => p.seg.kind === 'lane' && p.end > u + d);
  const turnPart = () => path.parts.find(p => p.seg.id === plan?.turnId);

  function limitOf(part) {
    if (isTurn(part)) return part.seg.limit * 0.98;
    return Math.min(part.seg.limit * 0.995, plan && part.seg.id === plan.laneId ? plan.cap : Infinity);
  }

  // Roughly how long the next `distance` metres take from speed v, if nothing is in the way.
  function timeFor(distance, v) {
    const A = 1.25, B = TURN_BRAKE;
    let time = 0, at = u;
    const end = u + distance;
    for (let n = 0; n < path.parts.length && at < end; n++) {
      const part = path.parts[n];
      if (part.end <= at) continue;
      const top = limitOf(part), stop = Math.min(part.end, end), d = stop - at;
      const next = path.parts[n + 1], out = part.end < end && next ? Math.min(top, limitOf(next)) : top;
      v = Math.min(v, top);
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
  const changeRoom = v => CHANGE_SIGNAL * v + Math.max(CHANGE_MIN, CHANGE_TIME.min * v) + 8;

  // Looks along the street for turns that can be signalled in time, from this
  // lane or one that can be reached before them, and picks one that comes at a
  // good moment and doesn't just go round the block.
  function choosePlan(v) {
    const { soonest, latest, target } = turnEvery;
    const goal = target[0] + rng() * (target[1] - target[0]);
    plan = null;
    const start = nextLine(AXLE + 1);
    const options = [];
    let lane = start.seg, time = driven + timeFor(start.end - u - AXLE, v), room = Math.min(lane.length + EARLY, start.end - u - AXLE);
    let queues = 0;  // seconds that other cars may cost
    let changes = 0; // lanes long enough to change lanes on, so far
    for (let k = 0; k < 24 && (time < latest + 30 || !options.length); k++) {
      const straight = lane.next.some(id => network.segment(id).turn === 'straight');
      const cap = capFor(room), here = k === 0 && start.start < u + AXLE + EARLY;
      const offer = (seg, moves) => {
        for (const id of seg.next) {
          const way = network.segment(id);
          if (way.turn === 'straight') continue;
          if (here ? cap < v + 0.2 : cap < seg.limit * WORTH_CAPPING) continue;
          options.push({ laneId: seg.id, light: seg.light, turnId: id, turn: way.turn, cap, time, queues, moves, forced: !straight });
        }
      };
      offer(lane, 0);
      for (const side of ['left', 'right']) {
        for (let at = lane, n = 1; n <= changes && at.beside[side]; n++) offer(at = network.segment(at.beside[side]), n);
      }
      if (!straight) break;
      if (room >= changeRoom(lane.limit)) changes++;
      const over = network.segment(straightOn(lane));
      lane = network.segment(over.next[0]);
      time += (over.length + lane.length) / lane.limit + LIGHT_DELAY;
      if (company) queues += LIGHT_DELAY;
      room = lane.length + EARLY;
    }
    const last = lastTurns[0], other = lastTurns.findIndex(turn => turn !== last), same = other < 0 ? lastTurns.length : other;
    let best = Infinity;
    for (const o of options) {
      if (o.time < soonest && !o.forced) continue;
      const late = Math.max(0, o.time + o.queues - latest);
      const again = o.turn === last ? AGAIN[Math.min(same, AGAIN.length) - 1] : 0;
      const slower = 45 * Math.max(0, 1 - o.cap / network.segment(o.laneId).limit);
      const score = Math.abs(o.time - goal) + 10 * late + 60 * Math.max(0, late - 5) + again + slower + 3 * o.moves + (same > 3 ? 40 : 10) * rng(); // the more so to get out of a loop
      if (score < best) { best = score; plan = o; }
    }
    reroute();
  }

  // How many lanes over the planned turn is: positive to the left.
  function lanesToPlan() {
    const part = plan && path.parts.find(p => p.seg.light && p.seg.light === plan.light);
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
    const speed = Math.min(part.seg.limit, v + 1.5);
    const space = part.end - u - FRONT - 2, length = Math.max(CHANGE_MIN, CHANGE_TIME.min * speed);
    if (change?.moving) {
      signal(change.side, dt);
      if (!path.blending || u + 1 >= path.blending.from + path.blending.length) { change = null; signal(null, dt); }
      return;
    }
    if (change) {
      signal(change.side, dt);
      if (!onLane) return;
      if (space < length || !part.seg.beside[change.side]) { change = null; signal(null, dt); return; }
      if (signalled < CHANGE_SIGNAL || !isFree(change.side, state, others)) return;
      moveOver(part, state, clamp(CHANGE_TIME.max * speed, length, space));
      change.moving = true;
      return;
    }
    const over = lanesToPlan(), ahead = nextLine(AXLE);
    if (!over || indicator || path.blending || dark < BETWEEN || driven < 2.5 || ahead.seg.light === plan.light) return;
    if (ahead.start > u + AXLE + EARLY || partAt(0).seg.turn !== 'straight') return;
    if (ahead.end - u - AXLE < CHANGE_SIGNAL * speed + length + 8) return;
    change = { side: over > 0 ? 'left' : 'right', moving: false };
    signal(change.side, dt);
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

  // Someone else is still crossing our way over the junction. A look every 0.1s will do.
  function isBusy(way, time, state, others) {
    if (busy.id !== way.id || time < busy.at || time >= busy.at + 0.1) busy = { id: way.id, at: time, value: watchJunction(way, state, others) };
    return busy.value;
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
    if (nose > 200 || !way) return;
    // Where it is about to turn, the blinker goes on first and the slowing waits for it.
    const early = plan && id === plan.laneId && way.id === plan.turnId && signalled < PROMISE && v > 1;
    const a = Math.max(0, pacer.acceleration);
    // True while slowing has to wait, which it does by holding its speed.
    const waitForBlinker = () => {
      if (!early) return false;
      hurryBlinker = true;
      const least = slowingDistance(v, a, 0, LATE_BRAKE, 1.3);
      if (least > room) { dropTurn(v); return false; }
      if (least + v * (PROMISE - signalled + 0.5) > room) pacer.demand(0, '');
      return true;
    };
    const stop = (brake, why) => { if (!waitForBlinker()) pacer.reach(id, 0, room, brake, why); };

    if (line.seg.light) {
      const { colour, next } = forecast(line.seg.light, time);
      const arrival = time + timeFor(nose, v);
      if (colour === 'red') {
        goingOn = null;
        const wait = next('green') - time + 0.2, top = Math.min(limitOf(line), v + 3);
        const roll = wait < 45 ? rollingSpeed(v, wait, room, top) : 0;
        const slowest = room < ROLL.near ? Math.min(ROLL.slowest, Math.max(v, 1)) : ROLL.share * line.seg.limit;
        if (v < 0.3 || roll < slowest || (path.blending && !change)) stop(LIGHT_BRAKE, waiting);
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
        if (canStop || time + nose / Math.max(1, v) > next('red') - 0.15) {
          // Too near the end of green to start off, or time to stop.
          stopping = id;
          stop(colour === 'amber' ? LATE_BRAKE : LIGHT_BRAKE, waiting);
          return;
        }
        if (isBusy(way, time, state, others)) { // no going on into someone
          pacer.reach(id, 0, room, AMBER_BRAKE, 'Waiting for the junction to clear');
          return;
        }
        goingOn = id;
      }
      if (arrival <= lasts + leeway) stopping = null;
    }
    if (room > slowingDistance(v, a, 0, LATE_BRAKE, 1.3) + v + 4) return;
    const noExit = lead && lead.at > line.end && lead.speed < 2.5
      && lead.at - LENGTH - 3.5 < path.parts[path.parts.indexOf(line) + 1].end - 4 + LENGTH / 2;
    if (goingOn !== id && (noExit || isBusy(way, time, state, others))) pacer.reach(id, 0, room, LATE_BRAKE, 'Waiting for the junction to clear');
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
  function roomToLineUp(time) {
    const line = nextLine(FRONT - 6);
    const room = line.end - u - FRONT - LINE_GAP;
    if (!line.seg.light) return Infinity;
    const passes = [time, time + Math.max(0, room) / 4, time + 1.5 + Math.max(0, room) / 2].every(t => network.lightState(line.seg.light, t) === 'green');
    return passes ? Infinity : room;
  }

  // A curve from here onto the path, if there is one that is comfortable now and
  // no longer than `room`.
  function findBlend(state, room) {
    const rear = rearOf(state), v = Math.max(0, state.speed);
    const spot = path.project(rear.x, rear.z, u, true), off = wrap(state.heading - spot.heading);
    if (Math.abs(off) > 0.95 || Math.abs(spot.left) > 14) return false;
    if (Math.abs(spot.left) < 0.6 && Math.abs(off) < 0.25) room = Infinity; // as good as in it
    const slope = Math.tan(off);
    for (let length = Math.max(7, 2 * v); length < Math.min(95, room); length *= 1.2) {
      path.blend(spot.u, length, spot.left, slope);
      let most = 0, widest = 0;
      for (let n = 0; n <= 16; n++) {
        const at = spot.u + length * n / 16, p = path.at(at), { x, z, curvature } = p;
        most = Math.max(most, Math.abs(curvature));
        const base = path.at(at, true);
        widest = Math.max(widest, Math.hypot(x - base.x, z - base.z));
      }
      if (most > 0.17 || most * v * v > 1.6 || widest > Math.abs(spot.left) + 2) continue;
      u = spot.u;
      blendCap = Math.sqrt(1.9 / Math.max(most, 1e-4));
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

  // Chooses a lane to go to, and how. It may be any lane the car more or less
  // points along, not only the nearest.
  function chooseRejoin(time, state) {
    const rear = rearOf(state), lanes = new Map();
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
      const way = planRejoin({ left: spot.left, off: wrap(state.heading - spot.heading), curvature: curvatureOf(state), room: roomToLineUp(time) });
      if (way && (!best || way.cost < best.way.cost)) best = { seg, way, u: spot.u };
    }
    if (best) {
      path.reset(best.seg);
      u = best.u;
      extend();
    } else takeNearest(state);
    recovery.way = best?.way ?? { back: 0, wheel: 0 };
    recovery.backed = recovery.since = 0;
  }

  // Slows down, then makes for a lane, backing up first if that is quicker.
  function recover(dt, time, state, others) {
    const v = state.speed;
    recovery.since += dt;
    if (!recovery.way) {
      if (recovery.since > 0.2) { recovery.since = 0; takeNearest(state); }
      if (v < CREEP + 0.5) chooseRejoin(time, state);
    } else if (recovery.since > SECOND_THOUGHTS && recovery.backed >= recovery.way.back) chooseRejoin(time, state);
    extend();
    const backing = recovery.way && recovery.backed < recovery.way.back;
    const room = roomToLineUp(time);
    if (recovery.way && !backing && room < 1 && recovery.since > 1) chooseRejoin(time, state); // a light has changed
    if (!backing && v > -0.05 && findBlend(state, room)) {
      mode = 'lane';
      driven = 0;
      choosePlan(v);
      return null;
    }
    const rear = rearOf(state), spot = path.project(rear.x, rear.z, u, true);
    u = spot.u;
    reason = 'Getting back in lane';
    indicator = null;
    if (backing) {
      recovery.backed -= Math.min(0, v) * dt;
      recovery.since = 0;
      if (inTheWay(state, others, false)) recovery.way = { back: 0, wheel: 0 };
      const steer = steerFor(backingBend(recovery.way.wheel, spot.left, wrap(state.heading - spot.heading)), 0);
      if (v > 0.01) { recovery.up = 0; return { throttle: 0, brake: 0.9, steer }; }
      recovery.up += dt;
      const pressed = v < -0.02 || recovery.up > PEDAL_UP + 0.05; // it has to come up before it means reverse
      return { throttle: 0, brake: pressed ? clamp((BACK_UP + v) * 1.5, 0.02, 1) : 0, steer };
    }
    recovery.up = 0;
    const bend = towardsLane(spot.left, wrap(state.heading - spot.heading));
    const gentle = Math.min(1, 3.4 / Math.max(0.01, v * v * Math.abs(bend)));
    const steer = steerFor(bend * gentle, v);
    if (v < -0.02) return { throttle: 0.9, brake: 0, steer };
    if (v > CREEP + 0.5 || room < 1 || inTheWay(state, others, true)) return { throttle: 0, brake: 0.8, steer };
    return { ...pedalsFor(clamp((CREEP - v) * 1.5, -2, 2), v), steer };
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
      const missed = !plan || !path.parts.some(p => p.seg.light === plan.light && p.end > u + AXLE);
      const late = plan && driven + timeFor(nextStart() - u - AXLE, v) > turnEvery.latest + 6;
      if (!change && (missed || late)) choosePlan(v);
    }
    if (change) return;
    const turn = plan && turnPart();
    if (!turn) { signal(null, dt); return; }
    const room = turn.start - u - AXLE, before = path.parts[path.parts.indexOf(turn) - 1];
    if (u + AXLE < before.start - EARLY) { signal(null, dt); return; }
    const wanted = Math.max(60, (SIGNAL + 0.4) * v + slowingDistance(v, Math.max(0, pacer.acceleration), 0, LIGHT_BRAKE, 1.3) + 6);
    signal(indicator || ((room < wanted || hurryBlinker) && dark > BETWEEN) ? turn.seg.turn : null, dt);
  }
  const nextStart = () => path.parts.find(p => p.seg.light && p.seg.light === plan?.light)?.end ?? u;

  // --- Speed -------------------------------------------------------------------

  function mindRoad(v) {
    const here = partAt(AXLE);
    pacer.cruise(limitOf(here));
    if (path.blending && u < path.blending.from + path.blending.length) pacer.cruise(blendCap);
    let hardest = 0, bend = null;
    for (const part of path.parts) {
      const d = part.start - u - AXLE;
      if (d > 220) break;
      if (d > 0 && limitOf(part) < v + 0.5) {
        const { cap, laneId } = plan ?? {};
        if (isTurn(part)) mindTurnSpeed(part, d - 0.5, v);
        else if (part.seg.id === laneId && cap < part.seg.limit) pacer.reach(`${laneId}/cap`, cap, d - EARLY, EASE, '', true);
        else pacer.reach(part.seg.id + '/limit', limitOf(part), d, TURN_BRAKE, '');
      }
      for (const p of bendsOf(part.seg)) {
        const to = part.start + p.s - u - AXLE;
        if (to < -2 || p.speed > v + 0.5) continue;
        if (to < 2) { pacer.cruise(p.speed, 'Slowing for a bend'); continue; }
        const need = (v * v - p.speed * p.speed) / (2 * to);
        if (need > hardest) { hardest = need; bend = { to, speed: p.speed }; }
      }
    }
    if (bend) pacer.reach('bend', bend.speed, bend.to, 1.5, 'Slowing for a bend');
  }

  function mindTurnSpeed(part, d, v) {
    const to = limitOf(part);
    if (signalled < PROMISE && plan?.turnId === part.seg.id && v > to + 0.3) {
      const a = Math.max(0, pacer.acceleration);
      if (slowingDistance(v, a, to, LATE_BRAKE, 1.3) < d) { if (slowingDistance(v, a, to, TURN_BRAKE, 1.3) + v > d) pacer.demand(0, ''); return; }
      dropTurn(v);
      return;
    }
    pacer.reach(part.seg.id, to, d, TURN_BRAKE, '');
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
      if (line.seg.light && v > 0.5 && network.lightState(line.seg.light, time) === 'red') overrun = line;
      const next = path.parts.find(p => p.seg.kind === 'lane' && p.start > line.start);
      if (next?.seg.light) network.requestGreen(next.seg.light, timeFor(next.end - u - FRONT, v), time);
      lights.id = null;
    }

    pacer.begin(v);
    mindTurn(dt, v);
    hurryBlinker = false;
    updateChange(dt, state, others);
    mindRoad(v);
    const lead = others.length ? findLead(u, state, others, nextLine(FRONT).end) : null;
    if (lead) pacer.follow(lead.gap, lead.speed, 'Keeping a gap');
    mindLine(time, v, lead, state, others);
    if (overrun) {
      const over = u + AXLE - overrun.end;
      if (over > 4 || network.lightState(overrun.seg.light, time) !== 'red') overrun = null;
      else pacer.demand(-7, 'Waiting at a light', 40);
    }
    const before = pacer.acceleration, a = pacer.step(dt);

    const here = partAt(0), turning = isTurn(here) ? here : isTurn(partAt(AXLE)) ? partAt(AXLE) : null;
    if (change?.moving) say('Changing lanes', 0);
    else if (turning) say(`Turning ${turning.seg.turn}`, 0);
    else if (pacer.reason) say(pacer.reason, dt);
    else if (indicator) say(change ? 'Changing lanes' : `Turning ${indicator} ahead`, dt);
    else say(path.blending ? 'Getting back in lane' : 'Driving', dt);

    // Steer by the bend that will be there once the wheels have answered, and
    // lean gently back towards the path if the car is off it.
    const p = path.at(u + v * STEER_LAG), reach = Math.max(PULL_IN.metres, PULL_IN.seconds * v);
    const curvature = p.curvature - spot.left / reach ** 2 - 2 * off / reach;
    const most = MOST_SIDEWAYS / Math.max(1, v * v);
    const steer = steerFor(clamp(curvature, -most, most), v);
    const holding = v < 0.005 && a <= 0;
    still = v < 0.2 && a > 0.3 ? still + dt : 0;
    if (holding) return { throttle: 0, brake: 0.3, steer: steerFor(curvatureOf(state), 0) };
    return { ...pedalsFor(a + (a - before) / dt * PEDAL_LAG, v), steer };
  }

  // Takes over a car, wherever it is and whatever it is doing.
  function engage(state) {
    pacer.reset(0);
    blendCap = Infinity;
    driven = still = signalled = 0;
    dark = BETWEEN;
    change = plan = approach = asked = overrun = goingOn = stopping = indicator = null;
    lights = { id: null };
    recovery = { since: 0, way: null, backed: 0, up: 0 };
    takeNearest(state);
    mode = 'recover'; // until the next update, if it is in a lane or nearly
    extend();
    reason = 'Getting back in lane';
  }

  function update(dt, time, state, others = []) {
    company = others.length > 0;
    if (!mode) engage(state);
    let out = mode === 'recover' ? recover(dt, time, state, others) : follow(dt, time, state, others);
    out ??= mode === 'recover' ? recover(dt, time, state, others) : follow(dt, time, state, others);
    out ??= { throttle: 0, brake: 0.5, steer: 0 };
    return { throttle: out.throttle, brake: out.brake, steer: out.steer, indicator };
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
    get stuck() { return still >= 10; },
  };
}
