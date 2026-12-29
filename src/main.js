// Starts everything: checks for WebGPU, paints the pictures, builds the streets round the
// car, and then draws. The car drives itself. ?fly flies a camera down the streets instead.
//
// ?seed=, ?quality=low|medium|high and ?scale= (a fixed picture size, 0.6 to 1) are for testing.

import { Scene, Vector3 } from 'three/webgpu';
import { createCar } from './drive/car.js';
import { createCityNetwork } from './drive/cityNetwork.js';
import { createCityPlan } from './drive/cityPlan.js';
import { createPlanner } from './drive/planner.js';
import { createAround } from './render/around.js';
import { createCamera } from './render/camera.js';
import { createCarModel } from './render/carModel.js';
import { createCity, paintCity } from './render/city/city.js';
import { createLampShadow, SHADOW_LAYER } from './render/lampShadow.js';
import { createLightTexture } from './render/city/lightTexture.js';
import { lookOf } from './render/city/looks/index.js';
import { createEffects, createResolutionScaler } from './render/effects.js';
import { createFlight } from './render/flight.js';
import { startLoop } from './render/loop.js';
import { createMirror } from './render/mirror.js';
import { createNoiseTexture } from './render/noiseTexture.js';
import { createPost } from './render/post.js';
import { createRenderer } from './render/renderer.js';
import { createShading } from './render/shading.js';
import { createSky } from './render/sky.js';

const BROWSERS = 'Night Drive needs WebGPU. It works in current Chrome or Edge on Windows, macOS, ChromeOS and Android, in Safari 26 or later, and in Firefox 141 or later on Windows.';
const BUDGET = 2.5; // ms a frame for building streets

const canvas = document.querySelector('#view'), panel = document.querySelector('#panel');
const params = new URLSearchParams(location.search);

function showMessage(title, text, button) {
  const heading = document.createElement('h1'), body = document.createElement('p'), action = document.createElement('button');
  heading.textContent = title;
  body.textContent = text;
  Object.assign(action, { type: 'button', textContent: button, title: 'Load this page again' });
  action.addEventListener('click', () => { action.disabled = true; action.textContent = 'Reloading'; location.reload(); });
  panel.replaceChildren(heading, body, action);
  panel.hidden = false;
  action.focus();
}
const stopped = () => showMessage('The drive stopped', 'Something went wrong while drawing. Reload to start again.', 'Reload');
const say = text => { panel.querySelector('p').textContent = text; };
const breathe = () => new Promise(resolve => { setTimeout(resolve); });

// Runs long work in short pieces, so that the page can draw and answer.
async function finish(work, tell) {
  let last = performance.now();
  for (;;) {
    const { done, value } = work.next();
    if (done) return value;
    if (performance.now() - last > 30) { tell(value); await breathe(); last = performance.now(); }
  }
}
const percent = share => `${Math.round(share * 100)}%`;

async function start() {
  const made = await createRenderer(canvas);
  if (!made.ok) return showMessage('This browser can\u2019t show the city', `${BROWSERS} ${made.reason}`, 'Try again');
  const { renderer } = made;
  let running = null, lost = false;
  renderer.onDeviceLost = info => {
    lost = true;
    console.error('The graphics device was lost.', info);
    running?.();
    stopped();
  };

  const seed = params.get('seed') ?? '1', style = 'hongkong', look = lookOf(style), plan = createCityPlan(seed, style), network = createCityNetwork(plan);
  const effects = createEffects(['low', 'medium', 'high'].includes(params.get('quality')) ? params.get('quality') : 'medium'), scaler = createResolutionScaler();
  const fixed = Number(params.get('scale')) || null;

  const pictures = await finish(paintCity(look), share => say(`Painting signs and shop fronts, ${percent(share)}`));
  const scene = new Scene(), view = createCamera(), mirror = createMirror(), around = createAround(), lamp = createLampShadow(), light = createLightTexture(renderer);
  const shading = createShading({ look, light: light.texture, noise: createNoiseTexture(), around, lamp });
  const city = createCity({ renderer, plan, network, look, shading, light, pictures, mirror: mirror.texture });
  const model = createCarModel(shading), post = createPost(renderer, scene, view.camera, shading, mirror);
  scene.add(createSky(shading), city.group, model.group);

  // ---- Driving ----
  const car = createCar(), state = car.state, pose = { ...state }, old = { ...state }, flight = createFlight(network, plan);
  let planner = createPlanner(network, { seed }), input = null, fsd = true, flying = params.has('fly'), time = 0, timeScale = 1, spot = null;
  const begin = network.start(), lane = network.segment(begin.id), p0 = lane.points[0];
  car.reset({ x: p0.x + Math.sin(p0.heading) * begin.s, z: p0.z + Math.cos(p0.heading) * begin.s, heading: p0.heading });
  planner.engage(state);
  Object.assign(pose, state);
  Object.assign(old, state);

  function update(dt) {
    const steps = dt * timeScale;
    if (steps <= 0) return;
    time += steps;
    Object.assign(old, state);
    const controls = fsd ? planner.update(steps, time, state, []) : input ?? { throttle: 0, brake: 0, steer: 0, indicator: null };
    car.step(controls, steps);
  }

  // Steps are 1/120 s and screens aren't, so what is drawn lies between the last two.
  function between(alpha) {
    Object.assign(pose, state);
    if (Math.hypot(state.x - old.x, state.z - old.z) > 2) return; // it has been put somewhere else
    for (const key of ['x', 'y', 'z', 'pitch', 'roll', 'steer', 'wheelSpin', 'speed']) pose[key] = old[key] + (state[key] - old[key]) * alpha;
    pose.heading = old.heading + Math.atan2(Math.sin(state.heading - old.heading), Math.cos(state.heading - old.heading)) * alpha;
  }

  const eyeOf = () => (spot ? { x: spot.x, z: spot.z, heading: spot.heading ?? 0 } : flying ? flight.eye : pose);
  const fill = () => finish(city.fill(eyeOf()), share => say(`Building streets, ${percent(share)}`));

  const above = new Vector3();
  let count = 0, fresh = true, last = null, busy = false, size = '';
  function fit() {
    const { maxPixelRatio } = effects.settings, ratio = Math.min(devicePixelRatio, maxPixelRatio), now = [innerWidth, innerHeight, ratio].join();
    if (now === size || !innerWidth || !innerHeight) return;
    size = now;
    renderer.setPixelRatio(ratio);
    renderer.setSize(innerWidth, innerHeight, false);
    view.camera.aspect = innerWidth / innerHeight;
    scaler.reset();
  }
  const frames = { last: 0, cpu: 0 };
  function draw(alpha) {
    const now = performance.now(), dt = last === null ? 0 : (now - last) / 1000;
    last = now;
    if (busy) return;
    fit();
    between(alpha);
    if (flying) flight.step(Math.min(dt, 0.1) * timeScale);
    const scale = fixed ?? scaler.sample(dt * 1000, now), eye = eyeOf();
    const shift = city.update(eye, Math.min(dt, 0.1), time, BUDGET);
    if (shift) { post.shift(shift); model.shift(shift); around.shift(shift); lamp.shift(shift); }
    const { origin } = city, sin = Math.sin(pose.heading), cos = Math.cos(pose.heading), { u } = shading;
    model.group.visible = !flying;
    model.sync(pose, origin, time);
    if (flying && !spot) view.place(flight.eye); else view.place(spot);
    view.update(pose, origin, Math.min(dt, 0.1) * timeScale);
    const x = pose.x - origin.x, z = pose.z - origin.z, off = flying ? -500 : 0;
    u.time.value = time % 3600;
    u.headAt.value.set(x + sin * 2.05, pose.y + 0.66 + off, z + cos * 2.05);
    u.headTo.value.set(sin, 0, cos);
    u.tailAt.value.set(x - sin * 2.05, pose.y + 0.75 + off, z - cos * 2.05);
    u.carAt.value.set(x + (off ? 1e5 : 0), pose.y, z);
    u.carTo.value.set(sin, cos);
    // The car can't be in its own reflection.
    if (!flying) {
      const hidden = [model.group, ...city.vehicles.meshes].filter(o => o.visible);
      for (const o of hidden) o.visible = false;
      u.inscatter.value = 0;
      city.trim(model.group.position, 0.16);
      around.render(renderer, scene, above.copy(model.group.position).setY(state.y + 1.3), fresh);
      for (const o of hidden) o.visible = true;
      fresh = false;
    }
    const spotlit = flying ? eye : pose, shadows = lamp.aim(city.streetLamps, { x: spotlit.x - origin.x, z: spotlit.z - origin.z, sin: Math.sin(spotlit.heading), cos: Math.cos(spotlit.heading) }, Math.min(dt, 0.1) * (timeScale || 1), count++);
    if (shadows) { city.trimShadows(lamp.lamp); lamp.render(renderer, scene); }
    post.render(effects.settings, scale, { trim: share => city.trim(view.camera.position, share) });
    model.settle();
    frames.last = dt * 1000;
    frames.cpu = performance.now() - now;
  }

  // Jumps to a place and has everything there ready before it is seen.
  async function arrive() {
    busy = true;
    Object.assign(old, state);
    Object.assign(pose, state);
    say('Building streets');
    await fill();
    view.snap();
    post.cut();
    lamp.cut();
    fresh = true;
    last = null;
    busy = false;
  }

  window.__drive = {
    state, renderer, effects, plan, network, city, view, post, shading, scaler, frames, flight, lamp,
    get time() { return time; },
    get timeScale() { return timeScale; },
    set timeScale(value) { timeScale = Math.max(0, Number(value) || 0); },
    setInput(controls) { input = controls; fsd = false; },
    setFsd(on) { fsd = Boolean(on); if (fsd) { planner = createPlanner(network, { seed: `${seed}/${time}` }); planner.engage(state); } },
    // place: {x, z, heading, speed?}
    async teleport(place) { car.reset(place); if (fsd) this.setFsd(true); await arrive(); },
    setFlying(on) { flying = Boolean(on); },
    // Puts the camera somewhere: {x, y, z, heading, pitch, fov}, or null to follow the car.
    async look(place) { spot = place; await arrive(); },
  };

  await fill();
  view.snap();
  say('Almost there');
  await breathe();
  if (lost) return undefined;
  running = startLoop(update, draw, stopped);
  // The first frames compile every shader, so keep the message until they are done.
  requestAnimationFrame(() => requestAnimationFrame(() => { if (!lost) panel.hidden = true; window.__drive.ready = true; }));
  return undefined;
}

start().catch(error => {
  console.error(error);
  showMessage('The city didn\u2019t load', 'Something went wrong while getting it ready. Reload to try again.', 'Reload');
});
