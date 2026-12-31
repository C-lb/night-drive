// The cameras. A picture as from a 35 mm lens is 38 degrees high.
//
//   chase   behind and above the car, looking down the street. It rises a little when the
//           car stops, to see over whatever stops behind, and looks down to keep the car in view
//   low     beside a rear wheel, close to the road
//   bonnet  from the front of the car
//   free    wherever place() puts it
//
// Outside the car it looks a little into turns, and keeps out of what is solid.
//
// `origin` is where the drawn world starts (city/city.js).

import { MathUtils, PerspectiveCamera } from 'three/webgpu';
import { curvatureOf } from '../drive/car.js';
import { keepOut } from '../game/hits.js';
import { GROUND_LAYER } from './mirror.js';

const VIEWS = {
  chase: { back: 9.25, up: 2.55, side: 0, ahead: 14, look: 1.7, fov: 38, rise: 0.5, dip: 0.9 },
  low: { back: 7.4, up: 0.75, side: -1.6, ahead: 12, look: 1.35, fov: 42 },
  bonnet: { back: -0.7, up: 1.2, side: 0, ahead: 14, look: 1.45, fov: 46 },
};
const TURN_RATE = 3.2; // per second
const LOOK = { ahead: 0.42, most: 0.34, rate: 3 }; // seconds of the turn to look ahead by; radians; per second
const ROOM = 0.75;     // metres from the camera to anything solid
const ROLLING = 7;     // metres a second above which the camera is down at its usual height

export function createCamera() {
  const camera = new PerspectiveCamera(VIEWS.chase.fov, 1, 0.25, 1700);
  camera.layers.enable(0);
  camera.layers.enable(GROUND_LAYER);
  let mode = 'chase', heading = null, free = null, look = 0;
  return {
    camera,
    get mode() { return mode; },
    setMode(name) { if (!VIEWS[name]) throw new Error(`No view is called ${name}.`); mode = name; free = null; },
    // spot: {x, y, z, heading, pitch, fov}, in the world. null goes back to the car.
    place(spot) { free = spot; },
    snap() { heading = null; look = 0; },
    // solids: what stands near the car, as in game/hits.js
    update(state, origin, dt, solids = []) {
      if (free) {
        const { x, y, z, heading: h = 0, pitch = 0, fov = VIEWS.chase.fov } = free;
        camera.fov = fov;
        camera.position.set(x - origin.x, y, z - origin.z);
        camera.lookAt(camera.position.x + Math.sin(h), y + Math.tan(pitch), camera.position.z + Math.cos(h));
        return;
      }
      const view = VIEWS[mode], off = heading === null ? 0 : Math.atan2(Math.sin(state.heading - heading), Math.cos(state.heading - heading));
      heading = heading === null || mode === 'bonnet' ? state.heading : heading + off * (1 - Math.exp(-TURN_RATE * dt));
      const sin = Math.sin(heading), cos = Math.cos(heading), { back, up, side, ahead, look: height, rise = 0, dip = 0 } = view, outside = mode !== 'bonnet';
      const into = outside ? MathUtils.clamp(state.speed * curvatureOf(state) * LOOK.ahead, -LOOK.most, LOOK.most) : 0;
      look += (into - look) * (1 - Math.exp(-LOOK.rate * dt));
      const rest = 1 - MathUtils.smoothstep(state.speed, 0, ROLLING);
      let x = state.x - sin * back + cos * side, z = state.z - cos * back - sin * side;
      if (outside) [x, z] = keepOut(x, z, ROOM, solids);
      camera.fov = view.fov + MathUtils.clamp(state.speed, 0, 25) * 0.08;
      camera.position.set(x - origin.x, state.y + up + rise * rest, z - origin.z);
      camera.lookAt(state.x - origin.x + Math.sin(heading + look) * ahead, state.y + height - dip * rest, state.z - origin.z + Math.cos(heading + look) * ahead);
    },
  };
}
