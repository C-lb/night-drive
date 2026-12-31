// People on the pavement, under umbrellas, and the lamps of cars far down the street: with
// "Light traffic" only (city.js). Where each one is follows from the seed and the time.
//
// They keep to a stretch of the pavement where nothing stands, so none is ever on the road
// or walks through a bicycle.

import { sidesOf } from './content.js';
import { pavements } from './buildings.js';
import { diceFor } from './dice.js';
import { gapsIn, standingBy } from './freeRoom.js';
import { hasViaduct } from './viaduct.js';

export const FROM_KERB = 1; // metres that everybody stays back from the road at least
const ROOM = 0.34;          // half of what one takes up
const STRETCH = 9;          // metres that are worth walking
const LONGER = 40;          // metres that some walk on top of that
const TURN = 1.6;           // seconds to turn round in
const STEPS = 0.8;          // metres that the feet move meanwhile
const USUAL = { neon: [1, 3], elevated: [0, 2], offices: [0, 1], lowrise: [0, 1] }; // on each side of a block

// {x, z, yaw, seed, size}, and for those who walk `way`: {ux, uz, long, speed, at}, from x and z on,
// `at` being the seconds they have been under way
export function* peopleOf(plan, i, j, look, content, bounds) {
  const widths = pavements(plan, i, j, look), people = [], corner = plan.junction(i, j).cornerRadius + 3;
  for (const [name, frame] of Object.entries(sidesOf(bounds))) {
    if (name === '-x' && hasViaduct(plan, i, j, look)) continue;
    const d = diceFor(plan, `people/${i}/${j}/${name}`), { rng, whole, chance } = d, width = widths[name], count = whole(look.districts[bounds.district].people ?? USUAL[bounds.district]);
    if (!count) continue;
    const things = standingBy(content, frame, width);
    for (let n = 0; n < count; n++) {
      const walks = chance(0.68), person = { seed: rng(), size: 0.93 + rng() * 0.12 };
      for (let tries = 0; tries < 4; tries++) { // elsewhere, if all that is long enough is taken
        const back = Math.max(FROM_KERB, width * (0.46 + rng() * 0.26)), gaps = gapsIn(things, back, ROOM, corner, frame.length - corner).filter(([a, b]) => !walks || b - a > STRETCH);
        if (!gaps.length) continue;
        const [from, to] = gaps[Math.floor(rng() * gaps.length)], far = walks ? Math.min(to - from, STRETCH + rng() * LONGER) : 0, a = from + rng() * (to - from - far), [x, , z] = frame.at(a, -back);
        if (walks) {
          const [p, , q] = frame.at(a + far, -back), speed = 1 + rng() * 0.5;
          people.push({ ...person, x, z, yaw: 0, way: { ux: (p - x) / far, uz: (q - z) / far, long: far, speed, at: rng() * 2 * (far / speed + TURN) } });
        } else people.push({ ...person, x, z, yaw: frame.yaw + (chance(0.5) ? Math.PI : (chance(0.5) ? 1 : -1) * 1.4) + (rng() - 0.5) * 0.6 });
        things.push({ s0: a - ROOM, s1: a + far + ROOM, d0: back - ROOM, d1: back + ROOM }); // nobody else comes here
        break;
      }
    }
    yield;
  }
  return people;
}

// Where somebody is: {x, z, yaw, gone}, gone being the metres walked. At each end they turn
// round, on the spot and with small steps.
export function placeOf({ x, z, yaw, way }, time) {
  if (!way) return { x, z, yaw, gone: 0 };
  const walk = way.long / way.speed, leg = walk + TURN, t = way.at + time, n = Math.floor(t / leg), on = t - n * leg, far = Math.min(1, on / walk) * way.long;
  const back = n % 2 === 1, s = back ? way.long - far : far, share = Math.max(0, on - walk) / TURN, turned = share * share * (3 - 2 * share);
  return { x: x + way.ux * s, z: z + way.uz * s, yaw: Math.atan2(way.ux, way.uz) + (back ? Math.PI : 0) + turned * Math.PI, gone: n * (way.long + STEPS) + far + share * STEPS };
}

// ---- Far off ----

const FAR = [240, 640], FADES = 70, EACH = 92, SPEED = 17, WIDE = 0.68; // metres and m/s

// Lamps of cars that are too far away to be more than that: {x, y, z, red, share}, two for each.
// They are on the streets one looks along, and fade before they come near.
export function farLamps(plan, { x, z, heading }, time) {
  const sin = Math.sin(heading), cos = Math.cos(heading), alongZ = Math.abs(cos) > Math.abs(sin), ahead = Math.sign(alongZ ? cos : sin), block = plan.blockAt(x, z), side = plan.style.side === 'left' ? 1 : -1, lamps = [];
  for (const n of [0, 1]) {
    const street = alongZ ? plan.streetX(block.i + n) : plan.streetZ(block.j + n), here = alongZ ? z : x;
    if (Math.abs(street.centre - (alongZ ? x : z)) > street.halfWidth + 6) continue;
    for (const way of [1, -1]) {
      const lane = way * side * (alongZ ? 1 : -1) * (street.halfWidth * 0.5), went = way * SPEED * time, edges = FAR.map(f => (here + ahead * f - went) / EACH);
      for (let k = Math.floor(Math.min(...edges)) - 1; k <= Math.max(...edges); k++) {
        const { rng } = diceFor(plan, `far/${alongZ}/${street.centre.toFixed(0)}/${way}/${k}`);
        if (rng() < 0.35) continue;
        const at = (k + rng() * 0.7) * EACH + went, far = (at - here) * ahead, share = Math.min(1, (far - FAR[0]) / FADES, (FAR[1] - far) / FADES);
        if (share <= 0) continue;
        for (const left of [-WIDE, WIDE]) lamps.push({ x: alongZ ? street.centre + lane + left : at, y: 0.7, z: alongZ ? at : street.centre + lane + left, red: way === ahead, share });
      }
    }
  }
  return lamps;
}

// Who is out, and which lamps are far off. With empty streets nobody and none.
export function lifeRound(streets, plan, persons, eye, time) {
  if (streets !== 'light') return { people: [], lamps: [] };
  return { people: persons.map(p => ({ ...p, ...placeOf(p, time) })), lamps: farLamps(plan, eye, time) };
}
