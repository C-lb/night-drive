// Other cars, near the player only. Each follows a path of segments exactly, its
// rear axle on the line, so it needs no steering; its speed comes from the same
// pacer as the player's, and it sees the road through the same lookout.
//
// They read the lights but never ask for green: that is the player's privilege.
// Nor do they hold it up: they drive a little faster than it, and none that is ahead of it
// in its street turns off. They don't change lanes. A car that is out of sight and no longer of use is
// taken off the road, and its place in `cars` goes to a new one elsewhere.

import { AXLE, LENGTH, WHEEL_RADIUS } from './car.js';
import { createJunctionWatch, createLookout } from './lookout.js';
import { createPacer, slowingDistance } from './pace.js';
import { bendsOf, createPath } from './path.js';
import { makeRng } from './rng.js';

const FRONT = AXLE + LENGTH / 2;
const SEEN = 180;                          // metres from the player within which none appears or vanishes
const COMES = { from: 185, to: 260 }, GONE = 300;
const FIRST = 35;                          // but when it all begins, they may be this near
const APART = 22;                          // metres between a new car and any other
const IN_FRONT = { metres: 75, aside: 2 }; // where one would appear too near in front of someone in its lane
const PACE = [1.005, 1.05];                // share of the limit; each driver has a favourite, just over what the player keeps to
const TURNS = 0.3;                         // how often one turns off where it can
const SIGNAL = 150;                        // metres before the line, which is before it slows
const AHEAD = { metres: GONE, aside: 8 };  // of the player, going the same way: there it goes straight on
const TOO_SOON = 30;                       // metres before its line, from where it turns off all the same
const SIGHT = 240, WAY = 280;              // metres it looks ahead, and has its way planned for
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

export function createTraffic(network, { seed, count }) {
  const rng = makeRng(`traffic/${seed}`);
  const busyFor = createJunctionWatch(network);
  const drivers = [], cars = [], everyone = []; // everyone: the player, then the cars
  let begun = false;

  function createDriver() {
    const state = { x: 0, y: 0, z: 0, heading: 0, pitch: 0, roll: 0, speed: 0, steer: 0, wheelSpin: 0, brake: 0, indicator: null };
    const path = createPath(), pacer = createPacer(), findLead = createLookout(path);
    let u = 0, v = 0, pace = 1, lineGap = 1, goingOn = null, held = 0, busy = { id: null, at: -1, value: false };

    function extend() {
      const goOn = !begun || leads(state, everyone[0]), turn = goOn ? path.parts.findIndex(p => p.seg.turn !== 'straight' && p.start > u + TOO_SOON) : -1;
      if (turn > 0) path.parts.length = turn;
      for (;;) {
        const last = path.parts[path.parts.length - 1].seg, end = path.end;
        if (last.kind === 'lane' && end > u + WAY) return;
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
      pace = mix(PACE, rng());
      lineGap = mix(LINE_GAP, rng());
      goingOn = null;
      held = 0;
      busy = { id: null, at: -1, value: false };
      place(); // where it is decides where it may go
      extend();
      const room = green ? Infinity : seg.length - s - LENGTH / 2 - lineGap;
      v = Math.min(seg.limit * pace, Math.sqrt(2 * 1.2 * Math.max(0, room)));
      for (const bend of bendsOf(seg)) if (bend.s > s - 2) v = Math.min(v, Math.sqrt(bend.speed ** 2 + 2 * Math.max(0, bend.s - s)));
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

    function mindLine(time, line, lead) {
      const { id, light } = line.seg, nose = line.end - u - FRONT, room = nose - lineGap;
      const way = path.parts[path.parts.indexOf(line) + 1];
      if (nose > SIGHT || !way) return;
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
      if (room > slowingDistance(v, a, 0, 2.3, 1.3) + v + 4 || goingOn === id) return;
      if (noExit || isTaken(way, time)) pacer.reach(id, 0, room, 2.3, 'junction', { emergency: 'someone crossing' });
    }

    function drive(dt, time) {
      path.forget(u - 10);
      extend();
      pacer.begin(v);
      const line = path.parts.find(p => p.seg.kind === 'lane' && p.end > u + FRONT);
      for (const part of path.parts) {
        const d = part.start - u - AXLE, limit = part.seg.limit * (part.seg.turn === 'straight' ? pace : 0.97);
        if (d > SIGHT) break;
        if (part.end > u + AXLE && d <= 0) pacer.cruise(limit);
        else if (d > 0 && limit < v + 1.5) pacer.reach(part.seg.id, limit, d - 0.5, 1.8, 'turn');
        for (const bend of bendsOf(part.seg)) {
          const to = part.start + bend.s - u - AXLE, speed = bend.speed * 0.95;
          if (to < -2 || speed > v + 0.5) continue;
          if (to < 2) pacer.cruise(speed, 'bend');
          else pacer.demand(-(Math.max(0, v * v - speed * speed)) / (2 * to) + 0.8, 'bend');
        }
      }
      const lead = findLead(u, state, everyone, line.end);
      if (lead) pacer.follow(lead.gap, lead.speed, 'lead', 'a car in front');
      mindLine(time, line, lead);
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
      state.indicator = turning && turning.start - u - AXLE < SIGNAL && turning.start - u - AXLE < path.partAt(u + AXLE).end - u ? turning.seg.turn : null;
    }

    return { state, appear, drive };
  }

  // Finds a stretch of lane for a new car, ahead of the player for choice.
  function bring(driver, player, time) {
    for (let tries = 0; tries < 24; tries++) {
      const sides = begun ? 1.5 : Math.PI, [from, to] = begun ? [COMES.from, COMES.to] : [FIRST, COMES.to];
      const bearing = player.heading + (rng() * 2 - 1) * sides, distance = from + rng() * (to - from);
      const x = player.x + Math.sin(bearing) * distance, z = player.z + Math.cos(bearing) * distance;
      let spot = network.nearest(x, z, rng() * 2 * Math.PI), seg = network.segment(spot.id);
      if (seg.kind !== 'lane') continue;
      const lanes = [seg.id, seg.beside.left, seg.beside.right].filter(Boolean);
      seg = network.segment(lanes[Math.floor(rng() * lanes.length)]);
      if (spot.s < LENGTH || spot.s > seg.length - 2 * LENGTH) continue;
      const p = seg.points[Math.round(spot.s / seg.length * (seg.points.length - 1))];
      const near = Math.hypot(p.x - player.x, p.z - player.z);
      if (near < from || near > GONE - 10) continue;
      if (everyone.some(o => Math.hypot(o.x - p.x, o.z - p.z) < APART || leads(p, o, IN_FRONT))) continue;
      // In front of the player it has to come at full speed, which takes a green light.
      // At the start the player has yet to ask for those.
      const green = leads(p, player);
      if (green && (!begun || [0, 4].some(later => network.lightState(seg.light, time + later) !== 'green'))) continue;
      driver.appear(seg, p.s, green);
      return;
    }
  }

  function isGone(state, player) {
    const dx = state.x - player.x, dz = state.z - player.z, distance = Math.hypot(dx, dz);
    const behind = dx * Math.sin(player.heading) + dz * Math.cos(player.heading) < 0;
    return distance > GONE || (behind && distance > SEEN + 40);
  }

  function begin(player, time) {
    for (let n = 0; n < count; n++) {
      const driver = createDriver();
      // Should every try fail, it waits out of the way and is moved at the next update.
      driver.state.x = player.x + GONE * 10;
      bring(driver, player, time);
      drivers.push(driver);
      cars.push(driver.state);
      everyone.push(driver.state);
    }
    begun = true;
  }

  function update(dt, time, player) {
    everyone[0] = player;
    if (!begun) begin(player, time);
    for (const driver of drivers) {
      if (isGone(driver.state, player)) bring(driver, player, time);
      else driver.drive(dt, time);
    }
  }

  return { cars, update };
}
