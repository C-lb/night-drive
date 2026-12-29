// The cars that drive about. Their bodies and lamps are the parked cars' (city/vehicles.js),
// so they go to the city in one list with those; the indicators are drawn here.
//
//   remember(cars)   before each step of the loop, so that draw() can show what lies between
//   draw(cars, {alpha, eye, origin, time})   returns the list for city.setCars()

import { BoxGeometry, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh } from 'three/webgpu';
import { attribute, float, Fn, vec3 } from 'three/tsl';
import { makeRng } from '../drive/rng.js';
import { blinking } from '../game/displayState.js';
import { PART, shapeOf } from './city/vehicles.js';
import { flat, turn } from './shading.js';

const KINDS = ['taxi', 'taxi', 'saloon', 'saloon', 'hatch', 'van']; // all about as long as traffic takes a car to be
const SEEN = { all: 130, none: 180 }; // metres; they come and go beyond 185, and are out of the haze by the first
const JUMP = 5;                       // metres in one step that make it another car
const ROOM = 256;
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

// Where a kind's indicators sit: by the outer edge of its lamps, front and back.
function lampsOf(kind) {
  const { position, part } = shapeOf(kind);
  return [PART.front, PART.back].map(id => {
    let x = 0, y0 = Infinity, y1 = -Infinity, z = 0;
    part.forEach((p, n) => {
      if (p !== id) return;
      const [px, py, pz] = position.slice(n * 3, n * 3 + 3);
      x = Math.max(x, px);
      y0 = Math.min(y0, py);
      y1 = Math.max(y1, py);
      if (Math.abs(pz) > Math.abs(z)) z = pz;
    });
    return { x: x - 0.045, y: (y0 + y1) / 2, high: Math.max(0.12, y1 - y0) + 0.02, z: z + Math.sign(z) * 0.01 };
  });
}

export function createTrafficCars(shading) {
  const rng = makeRng('traffic/cars'), known = new Map(), lamps = Object.fromEntries(KINDS.map(k => [k, lampsOf(k)]));
  const base = new BoxGeometry(1, 1, 1), geometry = new InstancedBufferGeometry(), list = () => new InstancedBufferAttribute(new Float32Array(ROOM * 4), 4).setUsage(DynamicDrawUsage);
  const places = list(), sizes = list(), a = attribute('a', 'vec4'), b = attribute('b', 'vec4');
  geometry.index = base.index;
  for (const [key, value] of Object.entries(base.attributes)) geometry.setAttribute(key, value);
  geometry.setAttribute('a', places);
  geometry.setAttribute('b', sizes);
  geometry.instanceCount = 0;
  const material = shading.material('indicators', { position: turn(attribute('position', 'vec3').mul(b.xyz), a.w, float(0)).add(a.xyz), shade: Fn(() => vec3(1, 0.2, 0.003).mul(2.8)), share: flat(b.w) });
  const mesh = Object.assign(new Mesh(geometry, material), { name: 'indicators', frustumCulled: false });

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
    mesh, remember,
    draw(cars, { alpha, eye, origin, time }) {
      const shown = [];
      let count = 0;
      for (const car of cars) {
        const { was, ...pose } = poseOf(car, alpha), went = wentTo(was, pose), share = Math.min(1, (SEEN.none - Math.hypot(pose.x - eye.x, pose.z - eye.z)) / (SEEN.none - SEEN.all));
        if (share <= 0) continue;
        shown.push({ ...pose, share, went, lights: car.brake > 0.01 ? 2 : 1, lean: [Math.tan(car.roll), Math.tan(car.pitch)] });
        const way = blinking(car.indicator, time);
        if (!way) continue;
        const sin = Math.sin(pose.yaw), cos = Math.cos(pose.yaw);
        for (const { x, y, z, high } of lamps[pose.kind]) {
          if (count === ROOM) break;
          const side = way === 'left' ? x : -x;
          places.array.set([pose.x - origin.x + cos * side + sin * z, pose.y + y, pose.z - origin.z - sin * side + cos * z, pose.yaw], count * 4);
          sizes.array.set([0.13, high, 0.05, share], count * 4);
          count++;
        }
      }
      geometry.instanceCount = count;
      places.needsUpdate = sizes.needsUpdate = true;
      mesh.visible = count > 0;
      return shown;
    },
    dispose() { geometry.dispose(); base.dispose(); material.dispose(); },
  };
}
