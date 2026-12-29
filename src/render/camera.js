// The cameras.
//
//   chase   behind and above the car, looking down the street
//   low     beside a rear wheel, close to the road
//   bonnet  from the front of the car
//   free    wherever place() puts it
//
// `origin` is where the drawn world starts (city/city.js).

import { MathUtils, PerspectiveCamera } from 'three/webgpu';
import { GROUND_LAYER } from './mirror.js';

const VIEWS = {
  chase: { back: 6.6, up: 2.25, side: 0, ahead: 9, look: 1.75, fov: 58 },
  low: { back: 5.2, up: 0.75, side: -1.5, ahead: 9, look: 1.5, fov: 60 },
  bonnet: { back: -0.7, up: 1.2, side: 0, ahead: 14, look: 1.5, fov: 64 },
};
const TURN_RATE = 3.2; // per second

export function createCamera() {
  const camera = new PerspectiveCamera(58, 1, 0.25, 1700);
  camera.layers.enable(0);
  camera.layers.enable(GROUND_LAYER);
  let mode = 'chase', heading = null, free = null;
  return {
    camera,
    get mode() { return mode; },
    setMode(name) { if (!VIEWS[name]) throw new Error(`No view is called ${name}.`); mode = name; free = null; },
    // spot: {x, y, z, heading, pitch, fov}, in the world. null goes back to the car.
    place(spot) { free = spot; },
    snap() { heading = null; },
    update(state, origin, dt) {
      if (free) {
        const { x, y, z, heading: h = 0, pitch = 0, fov = 58 } = free;
        camera.fov = fov;
        camera.position.set(x - origin.x, y, z - origin.z);
        camera.lookAt(camera.position.x + Math.sin(h), y + Math.tan(pitch), camera.position.z + Math.cos(h));
        return;
      }
      const view = VIEWS[mode], off = heading === null ? 0 : Math.atan2(Math.sin(state.heading - heading), Math.cos(state.heading - heading));
      heading = heading === null || mode === 'bonnet' ? state.heading : heading + off * (1 - Math.exp(-TURN_RATE * dt));
      const sin = Math.sin(heading), cos = Math.cos(heading), { back, up, side, ahead, look } = view, x = state.x - origin.x, z = state.z - origin.z;
      camera.fov = view.fov + MathUtils.clamp(state.speed, 0, 25) * 0.16;
      camera.position.set(x - sin * back + cos * side, state.y + up, z - cos * back - sin * side);
      camera.lookAt(x + sin * ahead, state.y + look, z + cos * ahead);
    },
  };
}
