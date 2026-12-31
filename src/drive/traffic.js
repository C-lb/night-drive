// Other cars, near the player only. Each follows a path of segments exactly, its
// rear axle on the line, so it needs no steering; its speed comes from the same
// pacer as the player's, and it sees the road through the same lookout.
//
// They read the lights but never ask for green: that is the player's privilege.
// Nor do they hold it up. In the city they drive a little faster than it, and none that is ahead of it
// in its street turns off. They don't change lanes. A car that is out of sight and no longer of use is
// taken off the road, and its place in `cars` goes to a new one elsewhere.
//
// OPEN ROADS. Nobody holds the player up: they all go at LEAST or faster, round bends and over junctions too.
// Whoever is the next ahead of them on the same road mostly lets itself be caught up with, but only where
// there is a lane to be overtaken in: until then it keeps some distance (CAUGHT). Two
// things make it slower than LEAST: while the player is far off it goes at SLOWEST, to be caught up with at all, and
// beside an overtaking lane at PASSED_AT, if there is enough of that left to get past. At a junction
// the player and the cars ahead on the same road, who would otherwise have to be waited for, go
// first. All the others wait at their line for them, for those the network says they give way to, and
// for whoever comes faster than they do: nobody pulls out slowly in front of others.
// Without a `count` there are as many cars as the network suggests.

import { AXLE, LENGTH, WHEEL_RADIUS } from './car.js';
import { createGiveWay } from './giveWay.js';
import { createJunctionWatch, createLookout, findMerging } from './lookout.js';
import { FEEL, UNHURRIED, createPacer, slowingDistance } from './pace.js';
import { bendsOf, createPath } from './path.js';
import { makeRng } from './rng.js';

const FRONT = AXLE + LENGTH / 2;
// In metres from the player. None appears or vanishes nearer than `seen`, or than `behind` behind; when it all
// begins, they may be as near as `first`. `path` is how far they look for their way, `slow` and `line` when
// they mind bends and lines, `signal` when they signal, which is before they slow. pace: share of the limit; each
// driver has a favourite, just over what the player keeps to. `nearly`: m/s below a limit from where they mind it.
const CITY = { seen: 180, behind: 220, from: 185, to: 260, gone: 300, first: 35, path: 280, slow: 240, line: 240, signal: 150, pace: [1.005, 1.05], turn: 1.8, nearly: 1.5 };
const COUNTRY = { seen: 650, behind: 330, from: 660, to: 1050, gone: 1150, first: 70, path: 420, slow: 360, line: 330, signal: 130, pace: [1.02, 1.1], turn: 1.6, nearly: 0.5 };
const CAUGHT = { share: 0.8, keep: 65, gap: 45, settle: 20 }; // how many let themselves be overtaken; metres to keep ahead until there is a lane for it, and then; seconds to get there
const LEAST = 85.6 / 3.6;                  // m/s, on open roads
const SLOWEST = 17, NEARBY = 260;           // m/s, for the next one ahead while the player is further off than so many metres: they would hardly ever meet otherwise
const PASSED_AT = 22.4, PASSING = { room: 800, within: 100, each: 3 }; // m/s, in the lane beside the one it is overtaken in; and the metres of it the player needs from `within` behind, and for `each` one further back
const FASTER = 3;                          // m/s
const GIVEN_UP = 6;                        // seconds the player has to stand still before the others go on as if they weren't there
const NEAR_LINE = 350;                     // metres before a line in which no new car appears: it couldn't stop there
const APART = 22, WELL_APART = 130;        // metres between a new car and any other; and on open roads
const MOST = 3;                            // open roads: no more new cars ahead on the player's road than makes this many
const AGAIN = 0.5;                         // seconds until it looks once more for a place for a new car, on open roads
const FIRST = 0.8, OURS = 0.5;             // open roads: how often a new car is one up ahead that goes our way: the first, and more
const TURNS = 0.3;                         // how often one turns off where it can
const IN_FRONT = { metres: 75, aside: 2 }; // city: where one would appear too near in front of someone in its lane
const AHEAD = { metres: CITY.gone, aside: 8 }; // city: of the player, going the same way: there it goes straight on
const TOO_SOON = 30;                       // metres before its line, from where it turns off all the same
const LIGHT_BRAKE = 2, HARD_BRAKE = 2.9;   // m/s²
const TOO_LATE = 4;                        // m/s²: having decided to cross, it doesn't brake harder than this after all
const LINE_GAP = [0.8, 2];                 // metres from nose to line
const DIVE = 0.0065, LEAN = 0.009, SPRING = 6; // the body: radians per m/s², and how fast it follows
const WAKE = 0.6;                          // seconds to notice that it can go

const mix = ([a, b], t) => a + (b - a) * t;

// Whether the player, or whoever is given, comes up behind this car on the same street
function leads(car, { x, z, heading }, { metres, aside } = AHEAD) {
  const dx = car.x - x, dz = car.z - z, along = dx * Math.sin(heading) + dz * Math.cos(heading);
  return along > 0 && along < metres && Math.abs(dx * Math.cos(heading) - dz * Math.sin(heading)) < aside && Math.cos(car.heading - heading) > 0.9;
}

export function createTraffic(network, { seed, count = network.traffic ?? 12 }) {
  const rng = makeRng(`traffic/${seed}`);
  const { open = false } = network, far = open ? COUNTRY : CITY, busyFor = open ? null : createJunctionWatch(network);
  const { isTaken: isComing, placeOf } = open ? createGiveWay(network) : {};
  const endsAtLine = seg => seg.kind === 'lane' && (!open || seg.approach !== null);
  const drivers = [], cars = [], everyone = []; // everyone: the player, then the cars
  // Open roads: where the player is (see placeOf), the next car ahead of them on that road, and for how long they've stood still.
  let begun = false, leading = null, nextAhead = null, many = 0, looked = -1, stoodFor = 0;

  function createDriver() {
    const state = { x: 0, y: 0, z: 0, heading: 0, pitch: 0, roll: 0, speed: 0, steer: 0, wheelSpin: 0, brake: 0, indicator: null };
    const path = createPath(), pacer = createPacer(open ? UNHURRIED : FEEL), findLead = createLookout(path, open);
    let u = 0, v = 0, pace = 1, lineGap = 1, goingOn = null, held = 0, lets = false, passed = false, busy = { id: null, at: -1, value: false };

    function extend() {
      const goOn = !open && (!begun || leads(state, everyone[0])), turn = goOn ? path.parts.findIndex(p => p.seg.turn !== 'straight' && p.start > u + TOO_SOON) : -1;
      if (turn > 0) path.parts.length = turn;
      for (;;) {
        const last = path.parts[path.parts.length - 1].seg, end = path.end;
        if (last.kind === 'lane' && end > u + far.path) return;
        const ways = last.next.map(network.segment), ahead = ways.filter(w => w.turn === 'straight'), off = ways.filter(w => w.turn !== 'straight');
        const from = off.length && (!ahead.length || (!goOn && rng() < TURNS)) ? off : ahead;
        path.add(from[Math.floor(rng() * from.length)]);
      }
    }

    function place() {
      const p = path.at(u);
      state.heading = p.heading;
      state.x = p.x + AXLE * Math.sin(p.heading);
      state.z = p.z + AXLE * Math.cos(p.heading);
      state.steer = -Math.atan(p.curvature * 2 * AXLE);
      const bend = p.curvature, back = p.y, front = path.at(u + 2 * AXLE).y;
      state.y = (back + front) / 2;
      return { bend, slope: Math.atan((front - back) / (2 * AXLE)) };
    }

    // Puts it on the road as a new car, already on its way.
    function appear(seg, s, green) {
      path.reset(seg);
      u = s - AXLE;
      lets = open && rng() < CAUGHT.share;
      passed = false;
      pace = mix(far.pace, rng());
      lineGap = mix(LINE_GAP, rng());
      goingOn = null;
      held = 0;
      busy = { id: null, at: -1, value: false };
      place(); // where it is decides where it may go
      extend();
      const room = green ? Infinity : seg.length - s - LENGTH / 2 - lineGap;
      v = open ? Math.max(LEAST, lets ? 0 : seg.limit * pace) : Math.min(seg.limit * pace, Math.sqrt(2 * 1.2 * Math.max(0, room)));
      if (!open) for (const bend of bendsOf(seg)) if (bend.s > s - 2) v = Math.min(v, Math.sqrt(bend.speed ** 2 + 2 * Math.max(0, bend.s - s)));
      // And no faster than it can comfortably slow down for a car in front.
      for (const o of everyone) {
        const p = path.at(u + AXLE), dx = o.x - p.x, dz = o.z - p.z;
        const along = dx * Math.sin(p.heading) + dz * Math.cos(p.heading), left = dx * Math.cos(p.heading) - dz * Math.sin(p.heading);
        if (o !== state && along > 0 && Math.abs(left) < 2) v = Math.min(v, Math.sqrt(o.speed ** 2 + 1.6 * Math.max(0, along - LENGTH - 5)));
      }
      pacer.reset(0);
      Object.assign(state, { speed: v, wheelSpin: 0, brake: 0, indicator: null, pitch: 0, roll: 0 });
      place();
    }

    // Someone else is still crossing. A look every 0.1s will do.
    function isTaken(way, time) {
      if (busy.id !== way.seg.id || time >= busy.at + 0.1 || time < busy.at) busy = { id: way.seg.id, at: time, value: busyFor(way.seg, state, everyone) > 0 };
      return busy.value;
    }

    function mindLine(dt, time, line, lead) {
      const { id, light } = line.seg, nose = line.end - u - FRONT, room = nose - lineGap;
      const way = path.parts[path.parts.indexOf(line) + 1];
      if (nose > far.line || !way) return;
      const a = Math.max(0, pacer.acceleration);
      // Someone stands where it would have to wait, on the junction or just past it
      const noExit = lead && lead.at > line.end && lead.speed < 2.5 && lead.at - LENGTH - 3.5 < way.end - 4 + LENGTH / 2;
      if (light) {
        const colour = network.lightState(light, time), turning = way.seg.turn !== 'straight';
        const eta = nose / Math.max(3, turning ? (v + Math.min(v, way.seg.limit)) / 2 : v * 0.9);
        const then = network.lightState(light, time + Math.min(eta, 8));
        if (goingOn === id && then === 'red' && v * v / (2 * TOO_LATE) < room) goingOn = null;
        const late = network.lightState(light, time + Math.min(eta * 1.1 + 0.3, 8)); // if it takes a little longer
        if (goingOn !== id && (colour !== 'green' || late !== 'green')) {
          const atEase = slowingDistance(v, a, 0, HARD_BRAKE, 5) < room + 0.5;
          // Green by the time it gets there is no good if there is a red before it.
          if (colour === 'red' || late !== 'amber' || v < 0.5 || atEase) {
            pacer.reach(id, 0, room, colour === 'red' ? LIGHT_BRAKE : HARD_BRAKE, 'light', { emergency: 'a light' });
            if (v < 0.01 && room < 4) { // near enough, no creeping up
              pacer.demand(-0.5, 'light');
              held = WAKE;
            }
            return;
          }
          if (noExit || isTaken(way, time)) return pacer.reach(id, 0, room, HARD_BRAKE, 'junction', { emergency: 'someone crossing' }); // no going on into someone
          goingOn = id;
        }
      }
      if (open) return mindOthers(time, line, way.seg, nose, room, a);
      if (room > slowingDistance(v, a, 0, 2.3, 1.3) + v + 4 || goingOn === id) return;
      if (noExit || isTaken(way, time)) pacer.reach(id, 0, room, 2.3, 'junction', { emergency: 'someone crossing' });
    }

    // Over a junction without lights: once it is too near to stop calmly it goes on, if nobody is coming
    // who goes first. Until then it slows down as if it had to stop, and may find a gap on the way.
    function mindOthers(time, line, way, nose, room, a) {
      const { id } = line.seg;
      if (goingOn === id || room > slowingDistance(v, a, 0, LIGHT_BRAKE, 1.3) + v / 2 + 4) return;
      const own = placeOf(state), first = isOurs(own);
      if (busy.id !== way.id || time >= busy.at + 0.1 || time < busy.at) {
        const goesFirst = (o, place) => (o === everyone[0] ? stoodFor < GIVEN_UP : isOurs(place) || o.speed > v + FASTER || way.yields.some(lane => network.segment(lane).approach === place.line));
        busy = { id: way.id, at: time, value: !first && isComing(way, nose + LENGTH / 2, v, Math.max(LEAST, way.limit), state, everyone, goesFirst) };
      }
      if (busy.value) pacer.reach(id, 0, room, LIGHT_BRAKE, 'junction', { emergency: 'someone crossing' });
      else goingOn = id;
    }

    // Metres of overtaking lane from here on, if it is beside one.
    function besideFor() {
      let end = u;
      for (const { seg, end: to } of path.parts) if (to > u) { if (!seg.beside.left && !seg.beside.right) break; end = to; }
      return end - u;
    }
    // LEAST, but for the next one ahead where the player isn't held up by it.
    function slowest() {
      const [o] = everyone, far = Math.hypot(state.x - o.x, state.z - o.z), out = leading.seg?.passing;
      if (!(passed && out) && !(lets && !passed && state === nextAhead)) return LEAST;
      const beside = besideFor();
      if (beside > 0 && (passed || beside + far > PASSING.room + PASSING.each * Math.max(0, far - PASSING.within))) return PASSED_AT;
      return !passed && far > NEARBY ? SLOWEST : LEAST;
    }
    // Its share of the limit, on open roads.
    function going() {
      const [o] = everyone, far = Math.hypot(state.x - o.x, state.z - o.z);
      if (leading.seg?.passing) { if (far < 2 * CAUGHT.gap) passed = true; }
      else if (passed && isOurs(placeOf(state))) passed = lets = false; // no room to get past after all: off it goes
      if (passed) return 0; // LEAST, that is
      if (!lets || state !== nextAhead) return pace;
      const lane = path.parts.find(p => (p.seg.beside.left || p.seg.beside.right) && p.end > u), { limit } = path.partAt(u + AXLE).seg;
      if (lane && lane.start < u) return 0;
      const [keep, time] = lane ? [CAUGHT.gap, Math.max(3, (lane.start - u) / Math.max(5, v))] : [CAUGHT.keep, CAUGHT.settle];
      return Math.min(pace, (o.speed - (far - keep) / time) / limit);
    }

    // Goes the way the player signals, not to be lost before there was a lane to overtake it in.
    function stayAhead() {
      const turn = everyone[0].indicator, line = turn && lets && !passed && state === nextAhead && !state.indicator && path.parts.find(p => endsAtLine(p.seg) && p.end > u + FRONT);
      if (!line || goingOn === line.seg.id || line.end - u < 40) return;
      const way = path.parts[path.parts.indexOf(line) + 1]?.seg, other = line.seg.next.map(network.segment).find(w => w.turn === turn);
      if (!way || !other || way.turn === turn) return;
      path.cutAfter(line.end - 0.5);
      path.add(other);
      extend();
    }

    function drive(dt, time) {
      path.forget(u - 10);
      extend();
      if (open) stayAhead();
      pacer.begin(v);
      const line = path.parts.find(p => endsAtLine(p.seg) && p.end > u + FRONT), share = open ? going() : pace, least = open ? slowest() : 0;
      for (const part of path.parts) {
        const d = part.start - u - AXLE, limit = Math.max(least, part.seg.limit * (part.seg.turn === 'straight' ? share : 0.97));
        if (d > far.slow) break;
        if (part.end > u + AXLE && d <= 0) pacer.cruise(limit);
        else if (d > 0 && limit < v + far.nearly) pacer.reach(part.seg.id, limit, d - 0.5, part.seg.turn === 'straight' && open ? 1 : far.turn, 'turn');
        for (const bend of bendsOf(part.seg)) {
          const to = part.start + bend.s - u - AXLE, speed = Math.max(least, bend.speed * (open ? 1 : 0.95));
          if (to < -2 || speed > v + 0.5) continue;
          if (to < 2) pacer.cruise(speed, 'bend');
          else pacer.demand(-(Math.max(0, v * v - speed * speed)) / (2 * to) + 0.8, 'bend');
        }
      }
      const lead = findLead(u, state, everyone, line?.end ?? Infinity);
      if (lead) pacer.follow(lead.gap, lead.speed, 'lead', 'a car in front');
      if (open) {
        const merging = findMerging(path, u, state, everyone, 90);
        if (merging) pacer.demand(Math.max(-2, Math.min(2, (merging.gap - 5 - merging.speed) * 0.25 + (merging.speed - v) * 0.7)), 'merging');
      }
      if (line) mindLine(dt, time, line, lead);
      if (v < 0.01 && (held -= dt) > 0) pacer.demand(-0.5, 'wake');

      const a = pacer.step(dt), before = v;
      v = Math.max(0, v + a * dt);
      if (v < 0.02 && a <= 0) v = 0;
      const moved = (before + v) / 2 * dt;
      u += moved;
      const { bend, slope } = place(), fade = 1 - Math.exp(-SPRING * dt);
      state.pitch += (DIVE * (v - before) / dt + slope - state.pitch) * fade;
      state.roll += (LEAN * v * v * bend - state.roll) * fade;
      state.speed = v;
      state.wheelSpin += moved / WHEEL_RADIUS;
      state.brake = v === 0 ? 0.3 : a < -0.4 ? Math.min(1, -a / 8) : 0;
      const turning = path.parts.find(p => p.seg.turn !== 'straight' && p.end > u + AXLE);
      state.indicator = turning && turning.start - u - AXLE < far.signal && turning.start - u - AXLE < path.partAt(u + AXLE).end - u ? turning.seg.turn : null;
    }

    return { state, appear, drive, triedAt: -1 };
  }

  // Ahead of the player on the same road.
  const isOurs = place => !place.on && !leading.on && place.line === leading.line && place.room < leading.room;

  // Finds a stretch of lane for a new car, ahead of the player for choice.
  function bring(driver, player, time) {
    for (let tries = 0; tries < 24; tries++) {
      const ours = open && many < MOST && !leading.on && leading.room > far.from + NEAR_LINE && rng() < (many ? OURS : FIRST), sides = ours ? 0.35 : begun ? 1.5 : Math.PI, [from, to] = begun ? [far.from, far.to] : [far.first, far.to];
      const bearing = player.heading + (rng() * 2 - 1) * sides, distance = from + rng() * (to - from);
      const x = player.x + Math.sin(bearing) * distance, z = player.z + Math.cos(bearing) * distance;
      let spot = network.nearest(x, z, ours ? player.heading : rng() * 2 * Math.PI), seg = network.segment(spot.id);
      if (seg.kind !== 'lane') continue;
      const lanes = [seg.id, seg.beside.left, seg.beside.right].filter(id => id && !(open && network.segment(id).passing));
      if (!lanes.length) continue;
      seg = network.segment(lanes[Math.floor(rng() * lanes.length)]);
      if (spot.s < LENGTH || spot.s > seg.length - 2 * LENGTH) continue;
      const p = seg.points[Math.round(spot.s / seg.length * (seg.points.length - 1))];
      const near = Math.hypot(p.x - player.x, p.z - player.z);
      if (near < from || near > far.gone - 10 || (open && seg.length - p.s + seg.ahead.after < NEAR_LINE)) continue;
      if (everyone.some(o => Math.hypot(o.x - p.x, o.z - p.z) < (open ? WELL_APART : APART) || (!open && leads(p, o, IN_FRONT)))) continue;
      if (open && isOurs({ line: seg.ahead.line, room: seg.length - p.s + seg.ahead.after }) && ++many > MOST) continue;
      // In front of the player it has to come at full speed, which takes a green light.
      // At the start the player has yet to ask for those.
      const green = !open && leads(p, player);
      if (green && (!begun || [0, 4].some(later => network.lightState(seg.light, time + later) !== 'green'))) continue;
      driver.appear(seg, p.s, green);
      return;
    }
  }

  function isGone(state, player) {
    const dx = state.x - player.x, dz = state.z - player.z, distance = Math.hypot(dx, dz);
    const behind = dx * Math.sin(player.heading) + dz * Math.cos(player.heading) < 0;
    return distance > far.gone || (behind && distance > far.behind);
  }

  function begin(player, time) {
    for (let n = 0; n < count; n++) {
      const driver = createDriver();
      // Should every try fail, it waits out of the way and is moved at the next update.
      driver.state.x = player.x + far.gone * 10;
      bring(driver, player, time);
      drivers.push(driver);
      cars.push(driver.state);
      everyone.push(driver.state);
    }
    begun = true;
  }

  function update(dt, time, player) {
    everyone[0] = player;
    if (open) leading = { ...placeOf(player) };
    if (!begun) begin(player, time);
    if (open) {
      if (time >= looked + 0.25 || time < looked) {
        looked = time;
        const ahead = cars.map(car => ({ car, place: placeOf(car) })).filter(({ place }) => isOurs(place));
        many = ahead.length;
        nextAhead = ahead.reduce((best, o) => (!best || o.place.room > best.place.room ? o : best), null)?.car ?? null;
      }
      stoodFor = player.speed < 0.3 ? stoodFor + dt : 0;
    }
    for (const driver of drivers) {
      if (isGone(driver.state, player)) {
        if (open && time >= driver.triedAt && time < driver.triedAt + AGAIN) continue;
        driver.triedAt = time;
        bring(driver, player, time);
      }
      else driver.drive(dt, time);
    }
  }

  return { cars, update };
}
