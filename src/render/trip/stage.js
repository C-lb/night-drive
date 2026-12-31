// Everything that is drawn on a roadtrip: the land, the road, the sky, the car, the camera and
// the picture's finish. It has the same face as ../../stage.js, which draws the city.

import { Scene, Vector3 } from 'three/webgpu';
import { createAround } from '../around.js';
import { createCamera } from '../camera.js';
import { createCarModel } from '../carModel.js';
import { createEffects, createResolutionScaler } from '../effects.js';
import { createNoiseTexture } from '../noiseTexture.js';
import { createPost } from '../post.js';
import { createClock, dayAt } from './day.js';
import { createDetail } from './detail.js';
import { REACH } from './landGrid.js';
import { createForest } from './forest.js';
import { createGrass } from './grass.js';
import { createLandPaint } from './landMaterial.js';
import { createLandSource } from './landSource.js';
import { createTripShading, PERIOD } from './light.js';
import { createRoadside } from './roadside.js';
import { createRoads } from './road.js';
import { createSunShadow } from './shadow.js';
import { createTripSky } from './sky.js';
import { createTerrain } from './terrain.js';
import { createTowns } from './towns.js';
import { createVerge } from './verge.js';
import { createWater } from './water.js';
import { createWaterMirror } from './waterMirror.js';

const BUDGET = 2.6;            // ms a frame for making what lies ahead
const JUMP = 3;                // metres in one frame that mean it was put somewhere else, at normal speed
const CLOSE = 4800;            // metres round the car that land.prepare makes whole
const LENS = { near: 0.5, far: 30000 };
// How far trees and blades of grass are drawn, of how far they can be
const DETAIL = { low: { trees: 0.62, grass: 0.6 }, medium: { trees: 0.92, grass: 1 }, high: { trees: 1, grass: 1.35 } };
const FINISH = { soft: 0, contrast: 1.12, saturation: 1.12, vignette: 0.2, exposure: 1 };
const ABOVE = 0.7;             // metres that the camera keeps over the ground

// look: from looks/. bearing: the heading of the sun at the start.
export function createTripStage({ renderer, plan, land, look, quality, fixedScale, bearing = 0 }) {
  const effects = createEffects(quality), scaler = createResolutionScaler(), scene = new Scene(), view = createCamera(), clock = createClock();
  const around = createAround(), shadow = createSunShadow(), detail = createDetail(), shading = createTripShading({ look, noise: createNoiseTexture(), around, shadow }), { u } = shading;
  const paint = createLandPaint(shading, detail, look.land), source = createLandSource(plan, land);
  const terrain = createTerrain({ renderer, shading, paint, source }), roads = createRoads({ shading, paint, detail, plan, source, look });
  const forest = createForest({ renderer, shading, plan, source, look });
  const roadside = createRoadside({ shading, paint, detail, plan, land, source });
  const towns = createTowns({ shading, plan, land });
  const grass = createGrass({ shading, paint, plan, source, look, eyeAt: forest.eyeAt });
  const verge = createVerge({ shading, plan, source, look, eyeAt: forest.eyeAt });
  const model = createCarModel(shading), sky = createTripSky(shading);
  let trimmed = false; // whether what is drawn is what the screen's camera sees
  const mirror = createWaterMirror(camera => { terrain.trim(camera, origin); forest.trim(camera, origin); grass.trim(camera, origin); trimmed = false; }), water = createWater({ shading, detail, plan, source, look, mirror });
  const post = createPost(renderer, scene, view.camera, shading, mirror, FINISH);
  scene.add(sky, terrain.mesh, roads.group, roadside.group, water.group, forest.group, grass.group, ...verge.meshes, towns.mesh, model.group);
  Object.assign(view.camera, LENS);

  const pose = {}, old = {}, above = new Vector3(), origin = { x: 0, z: 0 }, frames = { last: 0, cpu: 0, made: 0 };
  let wide = 0, fresh = true, size = '', solids = () => [], moment = dayAt(0, bearing), prepared = false, warmed = false;

  // Steps are 1/120 s and screens aren't, so what is drawn lies between the last two.
  function between(state, alpha) {
    Object.assign(pose, state);
    if (Math.hypot(state.x - old.x, state.z - old.z) > JUMP) return;
    for (const key of ['x', 'y', 'z', 'pitch', 'roll', 'steer', 'wheelSpin', 'speed']) pose[key] = old[key] + (state[key] - old[key]) * alpha;
    pose.heading = old.heading + Math.atan2(Math.sin(state.heading - old.heading), Math.cos(state.heading - old.heading)) * alpha;
  }
  function fit() {
    const detail = DETAIL[effects.preset] ?? DETAIL.medium;
    forest.thin.value = detail.trees;
    grass.share.value = detail.grass;
    verge.share.value = Math.min(1, detail.grass);
    const ratio = Math.min(devicePixelRatio, effects.settings.maxPixelRatio), now = [innerWidth, innerHeight, ratio].join();
    if (now === size || !innerWidth || !innerHeight) return false;
    size = now;
    renderer.setPixelRatio(ratio);
    renderer.setSize(innerWidth, innerHeight, false);
    view.camera.aspect = innerWidth / innerHeight;
    scaler.reset();
    return true;
  }
  // The first frame, which nobody sees, draws whatever there can be in every picture. Or its shaders would be
  // made when it first came into view, and hold up the drive.
  function warm(drawAll) {
    const was = [];
    scene.traverse(o => { if (o.isMesh) { was.push([o, o.visible, o.frustumCulled]); o.visible = true; o.frustumCulled = false; } });
    drawAll();
    mirror.level = view.camera.position.y - 2;
    model.group.visible = true;
    mirror.render(renderer, scene, view.camera, view.camera.projectionMatrix);
    mirror.level = null;
    for (const [o, visible, culled] of was) Object.assign(o, { visible, frustumCulled: culled });
  }
  function cut() { view.snap(); post.cut(); fresh = true; }

  // The drawn world starts near the car, or numbers would be too long for the graphics card.
  function recentre(eye) {
    const x = Math.round(eye.x / PERIOD) * PERIOD, z = Math.round(eye.z / PERIOD) * PERIOD, by = { x: x - origin.x, z: z - origin.z };
    if (Math.abs(eye.x - origin.x) < PERIOD * 0.75 && Math.abs(eye.z - origin.z) < PERIOD * 0.75) return;
    Object.assign(origin, { x, z });
    post.shift(by);
    model.shift(by);
    around.shift(by);
  }

  // Makes what is missing round a place, in the order it is needed. Returns whether all is there.
  function make({ x, z }, enough) {
    const done = land.prepare(x, z, { reach: REACH, close: CLOSE, enough });
    prepared ||= done;
    if (enough()) return false;
    const roadsDone = roads.work(x, z, enough);
    if (enough()) return false;
    const sideDone = roadside.work(x, z, enough);
    if (enough()) return false;
    const landDone = terrain.work(x, z, enough, p => source.ready(p));
    if (enough()) return false;
    const grassDone = grass.work(x, z, enough);
    if (enough()) return false;
    const vergeDone = verge.work(x, z, enough);
    if (enough()) return false;
    const waterDone = water.work(x, z, enough);
    if (enough()) return false;
    const treesDone = forest.work(x, z, enough);
    if (enough()) return false;
    const townsDone = towns.work(x, z, enough);
    if (enough()) return false;
    return shadow.survey(land.farHeightAt, x, z, enough) && done && roadsDone && sideDone && landDone && grassDone && vergeDone && waterDone && treesDone && townsDone;
  }

  // What a car stands on: the land, the road, or a lay-by
  const floorAt = (x, z) => roadside.padAt(x, z) ?? land.heightAt(x, z);

  const waitingFor = () => terrain.waiting + roads.waiting + roadside.waiting + water.waiting + grass.waiting + verge.waiting + forest.waiting;
  const city = {
    stream: { get waiting() { return waitingFor(); }, shown: { get size() { return terrain.made.size + roads.live.size; } } },
    // Makes everything round a place, for a loading screen: yields the share that is done.
    *fill(eye) {
      let most = 1, end = 0;
      const enough = () => performance.now() > end;
      for (;;) {
        end = performance.now() + 12;
        if (make(eye, enough)) return;
        most = Math.max(most, waitingFor());
        yield 1 - waitingFor() / most;
      }
    },
  };

  return {
    scene, effects, scaler, view, city, model, post, shading, frames, pose, fit, cut, clock, terrain, roads, roadside, water, forest, grass, land, plan, shadow, origin,
    floorAt, solidsNear: (x, z) => roadside.solidsNear(x, z, forest.near),
    get moment() { return moment; },
    set solids(fn) { solids = fn; },
    remember(state) { Object.assign(old, state); },
    draw({ state, time, alpha, dt, moved, spot = null, flying = false }) {
      const start = performance.now();
      fit();
      between(state, alpha);
      clock.step(moved);
      const scale = fixedScale ?? scaler.sample(dt * 1000, start), eye = spot ? { x: spot.x, y: spot.y, z: spot.z, heading: spot.heading ?? 0 } : pose;
      recentre(eye);
      const until = start + BUDGET;
      make(eye, () => performance.now() > until);
      frames.made = performance.now() - start;
      moment = dayAt(clock.seconds, bearing);
      shading.setDay(moment);
      const roof = roadside.roofAt(eye.x, eye.z);
      shading.setRoof(roof);
      // An eye gets used to the dark of a tunnel, and takes a moment to.
      wide += (roof.lit ? 1 : 0) - wide > 0 ? Math.min(1 - wide, moved * 0.8) : -Math.min(wide, moved * 1.2);
      post.exposure.value = moment.exposure * FINISH.exposure * (1 + 0.45 * wide);
      terrain.eyeAt.value.set(eye.x - origin.x, eye.z - origin.z);
      forest.eyeAt.value.copy(terrain.eyeAt.value);
      roads.place(origin);
      roadside.place(origin, terrain.eyeAt.value);
      verge.place(origin);
      towns.place(origin);
      terrain.setMouths(roadside.mouths(origin, terrain.eyeAt.value));

      const sin = Math.sin(pose.heading), cos = Math.cos(pose.heading), x = pose.x - origin.x, z = pose.z - origin.z, off = flying ? -500 : 0;
      model.group.visible = !flying;
      model.sync(pose, origin, time);
      view.place(spot);
      view.update(pose, origin, moved, spot ? [] : solids(pose.x, pose.z));
      const { position } = view.camera;
      if (!spot) position.y = Math.max(position.y, floorAt(position.x + origin.x, position.z + origin.z) + ABOVE);
      const rise = Math.sin(-(pose.pitch ?? 0));
      u.time.value = time % 3600;
      u.headAt.value.set(x + sin * 2.05, pose.y + 0.66 + off, z + cos * 2.05);
      u.headTo.value.set(sin, rise * -1, cos).normalize();
      u.tailAt.value.set(x - sin * 2.05, pose.y + 0.75 + off, z - cos * 2.05);
      u.carAt.value.set(x + (off ? 1e5 : 0), pose.y, z);
      u.carTo.value.set(sin, cos);

      water.place(origin, view.camera);
      forest.trim(view.camera, origin);
      grass.trim(view.camera, origin);
      trimmed = true;
      shadow.render(renderer, scene, { x: eye.x - origin.x, y: spot ? land.farHeightAt(eye.x, eye.z) : pose.y, z: eye.z - origin.z, heading: eye.heading }, moment.light, origin);
      // The car can't be in its own reflection.
      if (!flying) {
        model.group.visible = false;
        above.copy(model.group.position).setY(pose.y + 1.3);
        terrain.near(origin, 420);
        around.render(renderer, scene, above, fresh);
        model.group.visible = true;
        fresh = false;
      }
      const drawAll = () => post.render({ ...effects.settings, rain: 0 }, scale, {
        // The mirror sees to itself.
        trim() { terrain.trim(view.camera, origin); if (!trimmed) { forest.trim(view.camera, origin); grass.trim(view.camera, origin); } trimmed = true; },
      });
      if (warmed) drawAll(); else warm(drawAll);
      warmed = true;
      model.settle();
      frames.last = dt * 1000;
      frames.cpu = performance.now() - start;
    },
  };
}
