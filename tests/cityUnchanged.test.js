import { expect, test } from 'vitest';
import { createCar } from '../src/drive/car.js';
import { createCityNetwork } from '../src/drive/cityNetwork.js';
import { createCityPlan } from '../src/drive/cityPlan.js';
import { createPlanner } from '../src/drive/planner.js';
import { createTraffic } from '../src/drive/traffic.js';

// The roadtrip shares the planner, the traffic and the lookout with the city.
// What it needs from them must never reach a city drive, not even in the last
// decimal. These fingerprints were made by the city's own branch, without the
// roadtrip (b0cb776). If a change is meant to alter how the city drives, make them again
// by copying what the failing test prints.
const BEFORE = {
  'hongkong 1 empty': '6b5999b4', 'hongkong 2 traffic': 'f2eb8f08', 'tokyo 3 traffic': '632d561f', 'chongqing 4 empty': '56e881c8',
  'chongqing 5 traffic': 'b747faa5', 'newyork 6 traffic': '3c4e197', 'sanfrancisco 7 traffic': '68d1bff5',
};

const DT = 1 / 60, MINUTES = 4;

function fingerprint(style, seed, cars) {
  const network = createCityNetwork(createCityPlan(seed, style)), planner = createPlanner(network, { seed });
  const car = createCar(), { state } = car, from = network.start();
  car.reset(network.segment(from.id).points[2]);
  const traffic = cars ? createTraffic(network, { seed, count: cars }) : null, others = traffic?.cars ?? [];
  let hash = 0x811c9dc5;
  const bytes = new DataView(new ArrayBuffer(8));
  const add = value => {
    bytes.setFloat64(0, value);
    for (const at of [0, 4]) hash = Math.imul(hash ^ bytes.getInt32(at), 0x01000193) ^ (hash >>> 13);
  };
  for (let n = 0; n < MINUTES * 3600; n++) {
    const time = n * DT;
    traffic?.update(DT, time, state);
    // Off for a moment now and then, so that coming back to a lane counts too.
    const byHand = n % 4500 > 4380;
    const controls = byHand ? { throttle: 0.3, brake: 0, steer: 0.12, indicator: null, reverse: false } : planner.update(DT, time, state, others);
    if (n % 4500 === 4499) planner.engage(state);
    car.step(controls, DT);
    if (n % 6) continue;
    for (const key of ['x', 'z', 'heading', 'speed', 'steer', 'brake']) add(state[key]);
    add({ left: 1, right: 2 }[state.indicator] ?? 0);
    add(planner.reason.length);
    if (n % 60 === 0) for (const o of others) { add(o.x); add(o.z); add(o.speed); }
  }
  return (hash >>> 0).toString(16);
}

test.each(Object.keys(BEFORE))('drives exactly as without the roadtrip: %s', name => {
  const [style, seed, streets] = name.split(' ');
  expect(fingerprint(style, +seed, streets === 'traffic' ? 14 : 0)).toBe(BEFORE[name]);
});
