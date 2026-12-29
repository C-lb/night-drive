// Everything that is drawn: the city, the car, the other cars, the camera and the picture's
// finish. It shows what the session says and changes nothing in it.

import { Scene, Vector3 } from 'three/webgpu';
import { createAround } from './render/around.js';
import { createCamera } from './render/camera.js';
import { createCarModel } from './render/carModel.js';
import { createCity } from './render/city/city.js';
import { createLightTexture } from './render/city/lightTexture.js';
import { createEffects, createResolutionScaler } from './render/effects.js';
import { createLampShadow } from './render/lampShadow.js';
import { createMirror } from './render/mirror.js';
import { createNoiseTexture } from './render/noiseTexture.js';
import { createPost } from './render/post.js';
import { createShading } from './render/shading.js';
import { createSky } from './render/sky.js';
import { createTrafficCars } from './render/trafficCars.js';

const BUDGET = 2.5; // ms a frame for building streets
const JUMP = 2;     // metres in one frame that mean it was put somewhere else, at normal speed

// lightState(id, time): what a traffic light shows. fixedScale: a picture size for testing.
export function createStage({ renderer, plan, look, pictures, quality, fixedScale, lightState }) {
  const effects = createEffects(quality), scaler = createResolutionScaler(), scene = new Scene(), view = createCamera();
  const mirror = createMirror(), around = createAround(), lamp = createLampShadow(), light = createLightTexture(renderer);
  const shading = createShading({ look, light: light.texture, noise: createNoiseTexture(), around, lamp }), { u } = shading;
  const city = createCity({ renderer, plan, network: { lightState }, look, shading, light, pictures, mirror: mirror.texture });
  const model = createCarModel(shading), traffic = createTrafficCars(shading), post = createPost(renderer, scene, view.camera, shading, mirror);
  scene.add(createSky(shading), city.group, model.group, traffic.mesh);

  const pose = {}, old = {}, above = new Vector3(), frames = { last: 0, cpu: 0 };
  let count = 0, fresh = true, size = '', solids = () => [];

  // Steps are 1/120 s and screens aren't, so what is drawn lies between the last two.
  function between(state, alpha) {
    Object.assign(pose, state);
    if (Math.hypot(state.x - old.x, state.z - old.z) > JUMP) return;
    for (const key of ['x', 'y', 'z', 'pitch', 'roll', 'steer', 'wheelSpin', 'speed']) pose[key] = old[key] + (state[key] - old[key]) * alpha;
    pose.heading = old.heading + Math.atan2(Math.sin(state.heading - old.heading), Math.cos(state.heading - old.heading)) * alpha;
  }

  function fit() {
    const ratio = Math.min(devicePixelRatio, effects.settings.maxPixelRatio), now = [innerWidth, innerHeight, ratio].join();
    if (now === size || !innerWidth || !innerHeight) return false;
    size = now;
    renderer.setPixelRatio(ratio);
    renderer.setSize(innerWidth, innerHeight, false);
    view.camera.aspect = innerWidth / innerHeight;
    scaler.reset();
    return true;
  }

  // What is behind a frame can't be used for the next one.
  function cut() {
    view.snap();
    post.cut();
    lamp.cut();
    fresh = true;
  }

  return {
    scene, effects, scaler, view, city, model, traffic, post, shading, lamp, frames, pose, fit, cut,
    set solids(fn) { solids = fn; },
    // Call before each step of the loop.
    remember(state, cars) { Object.assign(old, state); traffic.remember(cars); },
    // spot: where the camera is instead of behind the car, and `flying`, that there is no car.
    // dt: seconds since the last frame, and `moved` the same in the drive's own time.
    draw({ state, cars, time, alpha, dt, moved, spot = null, flying = false }) {
      const now = performance.now();
      fit();
      between(state, alpha);
      const scale = fixedScale ?? scaler.sample(dt * 1000, now), eye = spot ? { x: spot.x, z: spot.z, heading: spot.heading ?? 0 } : pose;
      city.setCars(traffic.draw(cars, { alpha, eye, origin: city.origin, time }));
      const shift = city.update(eye, Math.min(dt, 0.1), time, BUDGET);
      if (shift) { post.shift(shift); model.shift(shift); around.shift(shift); lamp.shift(shift); }
      const { origin } = city, sin = Math.sin(pose.heading), cos = Math.cos(pose.heading);
      if (shift) traffic.draw(cars, { alpha, eye, origin, time }); // the indicators go by the origin too
      model.group.visible = !flying;
      model.sync(pose, origin, time);
      view.place(spot);
      view.update(pose, origin, moved, spot ? [] : solids(pose.x, pose.z));
      const x = pose.x - origin.x, z = pose.z - origin.z, off = flying ? -500 : 0;
      u.time.value = time % 3600;
      u.headAt.value.set(x + sin * 2.05, pose.y + 0.66 + off, z + cos * 2.05);
      u.headTo.value.set(sin, 0, cos);
      u.tailAt.value.set(x - sin * 2.05, pose.y + 0.75 + off, z - cos * 2.05);
      u.carAt.value.set(x + (off ? 1e5 : 0), pose.y, z);
      u.carTo.value.set(sin, cos);
      // The car can't be in its own reflection.
      if (!flying) {
        const hidden = [model.group, traffic.mesh, ...city.vehicles.meshes].filter(o => o.visible);
        for (const o of hidden) o.visible = false;
        u.inscatter.value = 0;
        city.trim(model.group.position, 0.16);
        around.render(renderer, scene, above.copy(model.group.position).setY(pose.y + 1.3), fresh);
        for (const o of hidden) o.visible = true;
        fresh = false;
      }
      const spotlit = flying ? eye : pose, shadows = lamp.aim(city.streetLamps, { x: spotlit.x - origin.x, z: spotlit.z - origin.z, sin: Math.sin(spotlit.heading), cos: Math.cos(spotlit.heading) }, moved || Math.min(dt, 0.1), count++);
      if (shadows) { city.trimShadows(lamp.lamp); lamp.render(renderer, scene); }
      post.render(effects.settings, scale, { trim: share => city.trim(view.camera.position, share) });
      model.settle();
      frames.last = dt * 1000;
      frames.cpu = performance.now() - now;
    },
  };
}
