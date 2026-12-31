// The city's roads as a graph of lanes, for cars to follow.
//
// AXES. Heading 0 points along +Z and Y is up, so a driver heading along +Z has
// +X on their LEFT and -X on their right. Rising heading turns left. Seen from
// above with +X to the right of the page, +Z points down it.
//
// SIDES. The style decides which side cars keep to. Everything is worked out as
// the distance from the centre line towards the kerb, and `kerbSide` (+1 left,
// -1 right) turns that into a direction once, so one city is the other's mirror
// image. Two kinds of turn follow from it:
//   near turn    round the corner next to the kerb: left where cars keep left
//   cross turn   across the oncoming lanes: right where cars keep left
//
// IDS. `lane/i/j/dir/k` is a lane that leads INTO junction (i, j), travelling
// towards dir; lane 0 is the one by the kerb. `cross/i/j/dir/turn/k` is a way
// over that junction from that lane. Either can be rebuilt from its id alone.
//
// CHOOSING A LANE. Near turns leave from lane 0, cross turns from the innermost
// lane, and every lane can go straight on. `beside` is null inside a junction.
// Turns end in whichever lane gives the widest bend, as they are taken as fast as
// the bend allows.
//
// LIGHTS. All junctions have them, so no junction needs rules of priority. Time
// runs in slots of 12s: 7 green, 3 amber, 2 all red. A cross turn would meet
// oncoming cars, and a light belongs to a whole lane, so the light can't treat
// those cars differently from the ones beside them going straight on. Instead:
//   most junctions   opposite approaches share a slot, and nobody may turn across
//   every third one  each approach has a slot to itself and may go any way
// Then no two open paths ever meet, a driver on green gives way to nobody, and
// nothing can deadlock. A car that enters slowly on amber may still be on the
// junction when the next approach turns green, so followers must look before going.
// Stopping from 80km/h at 2.5 m/s² takes 99m, but amber lasts only 67m at that
// speed. A driver should therefore read lightState some way ahead and brake for
// what it says, not wait to see amber.
//
// THE PLAYER'S CAR NEVER HAS TO STOP. Every light it asks for in time (requestGreen)
// is green long before it gets there, and until it is through.

import { createCache } from './cache.js';

const LANE_STEP = 2, TURN_STEP = 1; // metres between points, at most
const TURN_SIDEWAYS = 2.85;         // m/s²; the limit is 3, this leaves room to steer
const KEPT_SEGMENTS = 1024;
const MISFIT = 8;                   // metres (see nearest)

const GREEN = 7, AMBER = 3, SLOT = 12;
const CHANGE = SLOT - GREEN; // from the end of one green to the next: amber and all red

// For a car coming up to a light (see requestGreen)
// The change takes up to 8 seconds, so the light is green 19 before the car is there. Its driver
// needs about 7 to see that it needn't brake, and the rest lets a few cars that stood at the
// light get up to speed ahead of it.
export const NOTICE = 27; // seconds before arriving that the light starts to change
const SHORTEST = 3;     // a green that is cut short lasts at least this long
const SPARE = 2;        // green after the expected arrival
const LONGEST = 300;    // then the others get a turn, even if the car is still there: a person may have stopped it
const GONE = 2;         // seconds without a word from a car after which its green may be cut short
const KEPT_SERVICES = 64;
const FURTHEST = 60;    // seconds; an eta beyond this is not a car on its way
const JITTER = 1;       // seconds a clock may slip back without having restarted

// Seconds of driving from one turn to the next that a drive should have: at least, at
// most, and what it aims for
const TURN_EVERY = { soonest: 63, latest: 100, target: [66, 92] };

const wrap = (n, m) => ((n % m) + m) % m;

// The four ways to travel: forward (fx, fz) and, 90 degrees to its left, (lx, lz).
const DIRS = {
  '+z': { order: 0, heading: 0, fx: 0, fz: 1, lx: 1, lz: 0 },
  '+x': { order: 1, heading: Math.PI / 2, fx: 1, fz: 0, lx: 0, lz: -1 },
  '-z': { order: 2, heading: Math.PI, fx: 0, fz: -1, lx: -1, lz: 0 },
  '-x': { order: 3, heading: -Math.PI / 2, fx: -1, fz: 0, lx: 0, lz: 1 },
};
const DIR_NAMES = Object.keys(DIRS);
const TURNS = { left: 1, straight: 0, right: -1 }; // quarter turns of heading

const INT = '(0|-?[1-9]\\d*)', DIR = '([+-][xz])';
const LANE_ID = new RegExp(`^lane/${INT}/${INT}/${DIR}/(\\d)$`);
const CROSS_ID = new RegExp(`^cross/${INT}/${INT}/${DIR}/(left|straight|right)/(\\d)$`);
const LIGHT_ID = new RegExp(`^light/${INT}/${INT}/${DIR}$`);

// The shape of a quarter turn of length 1: the bend grows over the first
// fifth, holds, and fades over the last, so the steering never has to jump.
const RAMP = 0.22;
const PEAK = Math.PI / 2 / (1 - RAMP); // radians per unit of length
function bendHeading(u) {
  if (u < RAMP) return PEAK * u * u / (2 * RAMP);
  if (u > 1 - RAMP) return Math.PI / 2 - PEAK * (1 - u) ** 2 / (2 * RAMP);
  return PEAK * (u - RAMP / 2);
}
// How far a car has come forwards and sideways at n + 1 even steps along it.
function bendPath(n) {
  const path = [{ along: 0, side: 0 }], parts = 8, h = 1 / (n * parts);
  let along = 0, side = 0;
  for (let i = 0; i < n * parts; i++) {
    const a = bendHeading(i * h), m = bendHeading((i + 0.5) * h), b = bendHeading((i + 1) * h);
    along += (Math.cos(a) + 4 * Math.cos(m) + Math.cos(b)) * h / 6;
    side += (Math.sin(a) + 4 * Math.sin(m) + Math.sin(b)) * h / 6;
    if (i % parts === parts - 1) path.push({ along, side });
  }
  return path;
}
const BEND_REACH = bendPath(100)[100].along; // equal both ways, by symmetry

export function createCityNetwork(plan) {
  const { style } = plan;
  const kerbSide = style.side === 'left' ? 1 : -1;
  const nearTurn = style.side, crossTurn = style.side === 'left' ? 'right' : 'left';

  const streetAlong = (dir, i, j) => (dir[1] === 'z' ? plan.streetX(i) : plan.streetZ(j));
  const kerbwards = (street, k) => street.median + (street.lanes - k - 0.5) * street.laneWidth;

  function buildLane(id, i, j, dir, k) {
    const d = DIRS[dir], street = streetAlong(dir, i, j);
    if (k >= street.lanes) return null;
    const from = plan.junction(i - d.fx, j - d.fz), to = plan.junction(i, j);
    const off = kerbSide * kerbwards(street, k);
    const reach = junction => (d.fx ? junction.reachX : junction.reachZ);
    const x0 = from.x + d.fx * reach(from) + d.lx * off, z0 = from.z + d.fz * reach(from) + d.lz * off;
    const x1 = to.x - d.fx * reach(to) + d.lx * off, z1 = to.z - d.fz * reach(to) + d.lz * off;
    const next = [`cross/${i}/${j}/${dir}/straight/${k}`];
    if (k === 0) next.push(`cross/${i}/${j}/${dir}/${nearTurn}/${k}`);
    if (k === street.lanes - 1 && to.crossTurns) next.push(`cross/${i}/${j}/${dir}/${crossTurn}/${k}`);
    const lane = n => (n >= 0 && n < street.lanes ? `lane/${i}/${j}/${dir}/${n}` : null);
    return {
      id, points: line(x0, z0, x1, z1, d.heading), limit: street.limit,
      kind: 'lane', turn: 'straight', next,
      beside: { left: lane(k - kerbSide), right: lane(k + kerbSide) },
      light: `light/${i}/${j}/${dir}`,
    };
  }

  function buildCrossing(id, i, j, dir, turn, k) {
    const d = DIRS[dir], street = streetAlong(dir, i, j), junction = plan.junction(i, j);
    if (k >= street.lanes) return null;
    if (turn === nearTurn && k !== 0) return null;
    if (turn === crossTurn && (k !== street.lanes - 1 || !junction.crossTurns)) return null;

    // In the car's own frame: `ahead` and `left` of the middle of the junction.
    const [reachAhead, reachSide] = d.fx ? [junction.reachX, junction.reachZ] : [junction.reachZ, junction.reachX];
    const off = kerbSide * kerbwards(street, k);
    const world = (ahead, left) => ({
      x: junction.x + d.fx * ahead + d.lx * left, z: junction.z + d.fz * ahead + d.lz * left,
    });
    const start = world(-reachAhead, off);
    const outDir = DIR_NAMES[wrap(d.order + TURNS[turn], 4)], out = DIRS[outDir];
    const outStreet = streetAlong(outDir, i, j);
    let outLane = k;

    let points, limit = street.limit;
    if (turn === 'straight') {
      const end = world(reachAhead, off);
      points = line(start.x, start.z, end.x, end.z, d.heading);
    } else {
      // The bend is as wide as the shorter of its two sides allows, with a
      // straight piece on the longer one.
      const q = TURNS[turn], side = reachSide - q * off;
      const aheadTo = lane => reachAhead - q * kerbSide * kerbwards(outStreet, lane);
      // The usual lane, or the next one over while that makes the bend wider.
      const over = turn === nearTurn ? 1 : -1;
      outLane = turn === nearTurn ? 0 : outStreet.lanes - 1;
      while (aheadTo(outLane) < side - 0.01 && outLane + over >= 0 && outLane + over < outStreet.lanes) outLane += over;
      const ahead = aheadTo(outLane), endAhead = ahead - reachAhead;
      const reach = Math.min(ahead, side), length = reach / BEND_REACH;
      const leadIn = some(ahead - reach), leadOut = some(side - reach), turned = d.heading + q * Math.PI / 2;
      const add = (s, forwards, left, heading) => points.push({ ...world(forwards, left), y: 0, heading, s });
      points = [];
      // The bend brings its own first and last points.
      for (const s of steps(leadIn, LANE_STEP).slice(0, -1)) add(s, s - reachAhead, off, d.heading);
      const parts = Math.ceil(length / TURN_STEP);
      bendPath(parts).forEach((p, n) => add(
        leadIn + length * n / parts, endAhead - reach + p.along * length, off + q * p.side * length,
        d.heading + q * bendHeading(n / parts),
      ));
      for (const s of steps(leadOut, LANE_STEP).slice(1)) add(leadIn + length + s, endAhead, off + q * (reach + s), turned);
      limit = Math.min(street.limit, Math.sqrt(TURN_SIDEWAYS * length / PEAK));
    }
    return {
      id, points, limit, kind: 'junction', turn,
      next: [`lane/${i + out.fx}/${j + out.fz}/${outDir}/${outLane}`],
      beside: { left: null, right: null }, light: null,
    };
  }

  const segments = createCache(KEPT_SEGMENTS, id => {
    let made = null;
    const lane = LANE_ID.exec(id), cross = lane ? null : CROSS_ID.exec(id);
    if (lane) made = buildLane(id, +lane[1], +lane[2], lane[3], +lane[4]);
    if (cross) made = buildCrossing(id, +cross[1], +cross[2], cross[3], cross[4], +cross[5]);
    if (!made) throw new Error(`No such road segment: ${id}`);
    made.length = made.points.at(-1).s;
    // Every caller shares the same object.
    made.points.forEach(Object.freeze);
    for (const part of [made.points, made.next, made.beside, made]) Object.freeze(part);
    return made;
  });
  const segment = id => segments.get(id);

  // The closest point of the closest segment. offset is positive when the place
  // is to the right of it, facing along it. With a heading, a segment going another
  // way counts as further off: by 8m at right angles, 16m if opposite. So a car
  // facing the wrong way is given the other side of its own street, one standing
  // across the road isn't sent to the next street, and a car on a junction is
  // given the path it is on.
  function nearest(x, z, heading) {
    let bestCost = Infinity, bestId = null, bestS = 0, bestOffset = 0;
    const misfit = h => (heading === undefined ? 0 : MISFIT * (1 - Math.cos(h - heading)));
    // Earlier candidates win ties, and straight ones come first.
    function offer(id, s, offset, distance, h) {
      const cost = distance + misfit(h);
      if (cost < bestCost - 1e-6) { bestCost = cost; bestId = id; bestS = s; bestOffset = offset; }
    }

    // Lanes and ways straight over junctions make unbroken lines, so the one to
    // look at follows from the position alone.
    const { i, j } = plan.blockAt(x, z);
    for (const dir of DIR_NAMES) {
      const d = DIRS[dir];
      const alongX = d.fx !== 0, forwards = d.fx + d.fz > 0;
      const n = alongX ? i : j, at = alongX ? x : z;
      const low = alongX ? plan.junction(n, j) : plan.junction(i, n);
      const high = alongX ? plan.junction(n + 1, j) : plan.junction(i, n + 1);
      const lowEnd = alongX ? low.x + low.reachX : low.z + low.reachZ;
      const highEnd = alongX ? high.x - high.reachX : high.z - high.reachZ;
      const over = at < lowEnd ? n : at > highEnd ? n + 1 : null;
      const into = over ?? (forwards ? n + 1 : n);
      for (let side = 0; side <= 1; side++) {
        const ci = alongX ? into : i + side, cj = alongX ? j + side : into;
        const street = streetAlong(dir, ci, cj);
        for (let k = 0; k < street.lanes; k++) {
          const line = street.centre + kerbSide * kerbwards(street, k) * (alongX ? d.lz : d.lx);
          const right = -((alongX ? z : x) - line) * (alongX ? d.lz : d.lx);
          if (Math.abs(right) + misfit(d.heading) >= bestCost - 1e-6) continue;
          const id = over === null ? `lane/${ci}/${cj}/${dir}/${k}` : `cross/${ci}/${cj}/${dir}/straight/${k}`;
          const { points } = segment(id), a = points[0], b = points[points.length - 1];
          const t = alongX ? (x - a.x) / (b.x - a.x) : (z - a.z) / (b.z - a.z);
          const u = Math.min(1, Math.max(0, t)) * (points.length - 1), m = Math.min(points.length - 2, Math.floor(u));
          const s = points[m].s + (points[m + 1].s - points[m].s) * (u - m);
          offer(id, s, right, Math.abs(right), d.heading);
        }
      }
    }

    // Turns, at whichever junctions the place is on or just outside.
    for (let ci = i; ci <= i + 1; ci++) for (let cj = j; cj <= j + 1; cj++) {
      const junction = plan.junction(ci, cj);
      if (Math.abs(x - junction.x) > junction.reachX + 10 || Math.abs(z - junction.z) > junction.reachZ + 10) continue;
      for (const dir of DIR_NAMES) {
        offerTurn(`cross/${ci}/${cj}/${dir}/${nearTurn}/0`);
        if (junction.crossTurns) {
          offerTurn(`cross/${ci}/${cj}/${dir}/${crossTurn}/${streetAlong(dir, ci, cj).lanes - 1}`);
        }
      }
    }
    function offerTurn(id) {
      const { points } = segment(id);
      for (let n = 1; n < points.length; n++) {
        const a = points[n - 1], b = points[n], dx = b.x - a.x, dz = b.z - a.z;
        const t = Math.min(1, Math.max(0, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz)));
        const ox = x - a.x - dx * t, oz = z - a.z - dz * t, distance = Math.hypot(ox, oz);
        if (distance >= bestCost - 1e-6) continue;
        const right = oz * dx - ox * dz > 0 ? distance : -distance;
        offer(id, a.s + (b.s - a.s) * t, right, distance, a.heading + (b.heading - a.heading) * t);
      }
    }
    return { id: bestId, s: bestS, offset: bestOffset };
  }

  // --- Lights -----------------------------------------------------------------

  function readLight(id) {
    const m = LIGHT_ID.exec(id);
    if (!m) throw new Error(`No such light: ${id}`);
    const i = +m[1], j = +m[2], { crossTurns, seed } = plan.junction(i, j);
    // Neighbouring junctions are a slot apart, so that a car moving with the
    // lights tends to stay with them. The light a drive starts at is green to begin with.
    return {
      key: `${i}/${j}`, order: DIRS[m[3]].order, phases: crossTurns ? 4 : 2,
      shift: i + j + (crossTurns && seed & 1 && (i || j) ? 2 : 0),
    };
  }
  // Which approaches a slot opens, as the order of the first of them.
  const openIn = (light, slot) => wrap(slot + light.shift, light.phases);
  const colour = since => (since < GREEN ? 'green' : since < GREEN + AMBER ? 'amber' : 'red');

  // Junctions that change their timing for an approaching car. Only requestGreen writes
  // here. The usual cycle shows until `begins` and from `until`, the end of a slot. Between
  // them its greens are the `spans`: {group, start, end}, each followed by its amber and all
  // red before the next. The first is what the usual cycle showed. `asked` is when the car
  // it's for last spoke up. No new favour begins before `free`.
  const services = new Map();
  let now = -Infinity; // the latest time of any request

  // The first usual end of green that is not before a time: from there the usual cycle can go on.
  const greenUntil = time => Math.ceil((time - GREEN) / SLOT) * SLOT + GREEN;
  const isOver = service => now >= service.until;

  // Has a service's last green run on until a time or a little later, but not for ever.
  function keepGreen(service, time, phases) {
    const span = service.spans.at(-1), most = span.start + LONGEST;
    span.end = Math.max(span.end ?? 0, greenUntil(Math.min(time, most)));
    service.until = span.end + CHANGE;
    service.free = service.until + (time > most ? phases * SLOT : 0);
  }

  function makeRoom() {
    if (services.size < KEPT_SERVICES) return true;
    // Those with nothing left to wait for, then any whose change is over. One
    // that is still to come or still showing is never dropped.
    for (const [key, service] of services) if (now >= service.free) services.delete(key);
    for (const [key, service] of services) {
      if (services.size < KEPT_SERVICES) break;
      if (isOver(service)) services.delete(key);
    }
    return services.size < KEPT_SERVICES;
  }

  // Asks for a light to be green when a car gets there, eta seconds from `time`,
  // which must be the present. Once is enough, best NOTICE seconds ahead or more,
  // which is several short blocks away. Asking again is harmless, corrects the eta
  // until the light starts to change, and then holds the green for a car that is
  // slower than it said.
  //
  // Every light obliges, by way of a proper amber and all red for the others, within 8 seconds
  // of starting to change. A junction does one favour at a time, but when the car it was for
  // hasn't asked for GONE seconds (it is through, or has turned round), the next needn't wait.
  // A car that holds a green for LONGEST has had its turn: then comes a full round of the
  // usual cycle. Requests that don't fit in are ignored.
  //
  // A request more than a second earlier than the last one means the clock has
  // started again, and everything asked before that is forgotten.
  function requestGreen(lightId, eta, time) {
    const light = readLight(lightId), { phases } = light, group = light.order % phases;
    if (!Number.isFinite(time)) return; // it would spoil `now` for every later request
    if (time < now - JITTER) {
      services.clear();
      now = time;
    }
    now = Math.max(now, time);
    if (!(eta >= 0 && eta <= FURTHEST)) return;

    const arrival = now + eta, begins = Math.max(now, arrival - NOTICE);
    const old = services.get(light.key);
    if (old && now >= old.begins && !isOver(old)) {
      const span = old.spans.at(-1);
      if (span.group === group && now < span.end) { // stay green
        old.asked = now;
        if (eta <= NOTICE) keepGreen(old, arrival + SPARE, phases);
        return;
      }
      const wanted = span.group !== group && now < old.asked + GONE;
      if (wanted || begins > now || now < span.start || old.free > old.until) return;
      if (now < span.end) span.end = Math.max(now, span.start + SHORTEST);
      old.spans = [...old.spans.slice(-3), { group, start: span.end + CHANGE }];
      old.asked = now;
      keepGreen(old, Math.max(arrival + SPARE, span.end + CHANGE + SHORTEST), phases);
      return;
    }
    // Nothing of an old one is showing, so it can be replaced: by a better guess
    // for the same approach, or by whoever needs the light first.
    let free = -Infinity;
    if (old) {
      free = isOver(old) ? old.free : old.earliest;
      if (begins < free || (!isOver(old) && old.group !== group && begins >= old.begins)) return;
      services.delete(light.key);
    }
    if (!makeRoom()) return;

    const slot = Math.floor(begins / SLOT), usual = { group: openIn(light, slot), start: slot * SLOT, end: slot * SLOT + GREEN };
    const service = { group, begins, earliest: free, asked: now, spans: [usual] };
    if (usual.group === group && begins < usual.end) usual.end = null; // already green
    else {
      if (begins < usual.end) usual.end = Math.max(begins, usual.start + SHORTEST);
      service.spans.push({ group, start: usual.end + CHANGE });
    }
    keepGreen(service, Math.max(arrival + SPARE, service.spans.at(-1).start + SHORTEST), phases);
    services.set(light.key, service);
  }

  // 'green', 'amber' or 'red' at any time, past or future. Only reads. The answer
  // for a later time is what will show then, unless another request changes it.
  function lightState(lightId, time) {
    const light = readLight(lightId), service = services.get(light.key), group = light.order % light.phases;
    if (service && time >= service.begins && time < service.until) {
      const span = service.spans.find(s => time < s.end + CHANGE);
      return span.group !== group || time < span.start ? 'red' : time < span.end ? 'green' : time < span.end + AMBER ? 'amber' : 'red';
    }
    const slot = Math.floor(time / SLOT);
    return openIn(light, slot) === group ? colour(time - slot * SLOT) : 'red';
  }

  return {
    segment, nearest, lightState, requestGreen, turnEvery: TURN_EVERY,
    // A little way along a lane by the kerb, near the origin.
    start: () => ({ id: 'lane/0/0/+z/0', s: 5 }),
    cached: () => segments.size,
  };
}

// Lengths under a centimetre are only rounding.
const some = length => (length < 0.01 ? 0 : length);

// 0 to length in even steps of at most `step`, both ends included. Just [0] for no length.
// A bend's ends are only worked out to a millionth of a metre, hence a bit under `step`.
function steps(length, step) {
  const parts = length && Math.ceil(length / step + 1e-6);
  return Array.from({ length: parts + 1 }, (_, n) => (parts ? length * n / parts : 0));
}

function line(x0, z0, x1, z1, heading) {
  const length = Math.hypot(x1 - x0, z1 - z0);
  return steps(length, LANE_STEP).map(s => {
    const t = s / length;
    return { x: x0 + (x1 - x0) * t, y: 0, z: z0 + (z1 - z0) * t, heading, s };
  });
}
