// The cars that drive about. Their bodies and lamps are the parked cars' (city/vehicles.js),
// so they go to the city in one list with those.
//
//   remember(cars)   before each step of the loop, so that draw() can show what lies between
//   draw(cars, {alpha, eye, time})   returns the list for city.setCars()

import { makeRng } from '../drive/rng.js';
import { blinking } from '../game/displayState.js';

const KINDS = ['taxi', 'taxi', 'saloon', 'saloon', 'hatch', 'van']; // all about as long as traffic takes a car to be
const SEEN = { all: 130, none: 180 }; // metres; they come and go beyond 185, and are out of the haze by the first
const JUMP = 5;                       // metres in one step that make it another car
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

export function createTrafficCars() {
  const rng = makeRng('traffic/cars'), known = new Map();

  function remember(cars) {
    for (const car of cars) {
      const was = known.get(car);
      if (was) Object.assign(was, { x: car.x, y: car.y, z: car.z, heading: car.heading });
    }
    if (known.size > cars.length) { const now = new Set(cars); for (const car of known.keys()) if (!now.has(car)) known.delete(car); }
  }

  // How far it went since the last frame, so that the picture's smoothing can follow it
  function wentTo(was, { x, z, yaw }) {
    const last = was.drawn, near = last && Math.hypot(x - last.x, z - last.z) < JUMP;
    was.drawn = { x, z, yaw };
    return near ? [(x - last.x) * Math.sin(yaw) + (z - last.z) * Math.cos(yaw), wrap(yaw - last.yaw)] : [0, 0];
  }

  function poseOf(car, alpha) {
    let was = known.get(car);
    if (!was || Math.hypot(car.x - was.x, car.z - was.z) > JUMP) {
      known.set(car, was = { x: car.x, y: car.y, z: car.z, heading: car.heading, kind: KINDS[Math.floor(rng() * KINDS.length)], seed: rng() });
    }
    const mix = key => was[key] + (car[key] - was[key]) * alpha;
    return { x: mix('x'), y: mix('y'), z: mix('z'), yaw: was.heading + wrap(car.heading - was.heading) * alpha, was, kind: was.kind, seed: was.seed };
  }

  return {
    remember,
    draw(cars, { alpha, eye, time }) {
      const shown = [];
      for (const car of cars) {
        const { was, ...pose } = poseOf(car, alpha), went = wentTo(was, pose), share = Math.min(1, (SEEN.none - Math.hypot(pose.x - eye.x, pose.z - eye.z)) / (SEEN.none - SEEN.all));
        if (share <= 0) continue;
        shown.push({ ...pose, share, went, lights: car.brake > 0.01 ? 2 : 1, lean: [Math.tan(car.roll), Math.tan(car.pitch)], blink: blinking(car.indicator, time) });
      }
      return shown;
    },
  };
}
