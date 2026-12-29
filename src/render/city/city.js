// The city as it is drawn: pieces come and go round the car in a fixed number of slots,
// each a set of buffers that is filled again and again, so memory stays the same however
// far one drives.

import { BoxGeometry, BufferAttribute, BufferGeometry, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, PlaneGeometry, Sphere, Vector3 } from 'three/webgpu';
import { attribute } from 'three/tsl';
import { buildPiece } from './block.js';
import { LEVEL } from './content.js';
import { createBoxMaterial } from './boxMaterial.js';
import { paintFacades } from './facades.js';
import { createGroundMaterial } from './groundMaterial.js';
import { paintInteriors } from './interiors.js';

import { PERIOD } from './lightGrid.js';
import { createPacked, pack, STEPS } from './pack.js';
import { nextOrigin } from './pieces.js';
import { paintRoadWords } from './roadWords.js';
import { createShopMaterial } from './shopMaterial.js';
import { paintSigns } from './signAtlas.js';
import { createSignMaterial } from './signMaterial.js';
import { createStream } from './stream.js';
import { CARS } from './furniture.js';
import { createContacts, createSignals, createSteam, createTrees } from './things.js';
import { createVehicles } from './vehicles.js';
import { createWallMaterial } from './wallMaterial.js';
import { turn } from '../shading.js';
import { SHADOW_LAYER } from '../lampShadow.js';
import { GROUND_LAYER } from '../mirror.js';

export const SLOTS = 72;
const FADE = 0.9;            // seconds for a piece to come out of the haze
const NEAR = 260;            // metres, for cars, trees and traffic lights
const CASTING = 26;          // metres from the car that things cast shadows within
const BYTES = ['dress', 'tint', 'first', 'second', 'third'];

// Everything that takes time to paint, a step at a time. Yields a share from 0 to 1.
export function* paintCity(look) {
  const done = {};
  const jobs = [['facades', paintFacades(look)], ['interiors', paintInteriors(look)], ['boards', paintSigns(look)]];
  for (const [n, [name, job]] of jobs.entries()) {
    for (;;) {
      const step = job.next();
      if (step.done) { done[name] = step.value; break; }
      yield (n + 0.5) / jobs.length;
    }
  }
  done.words = paintRoadWords(look);
  return done;
}

// Where the corners of a box go, as in boxMaterial.js
const boxPlace = () => { const a = attribute('a', 'vec4'), b = attribute('b', 'vec4'); return turn(attribute('position', 'vec3').mul(b.xyz), a.w, b.w).add(a.xyz); };

const wall = () => { const g = new PlaneGeometry(1, 1); g.translate(0, 0.5, 0); return g; };

// heightAt(x, z) is the height of the ground in the world: 0 everywhere in a flat city.
// The mirror and the light on a hillside still take the ground to be flat.
export function createCity({ renderer, plan, network, look, shading, light, pictures, mirror, heightAt = LEVEL }) {
  const materials = {
    ground: createGroundMaterial(shading, { mirror, words: pictures.words }),
    walls: createWallMaterial(shading, pictures.facades),
    shops: createShopMaterial(shading, pictures.interiors),
    boxes: createBoxMaterial(shading),
    signs: createSignMaterial(shading, pictures.boards.texture),
  };
  const group = new Group(), bases = { walls: wall(), shops: wall(), boxes: new BoxGeometry(1, 1, 1), signs: new BoxGeometry(1, 1, 1) };
  group.name = 'city';
  const vehicles = createVehicles(shading, look.vehicles), signals = createSignals(shading), trees = createTrees(shading), steam = createSteam(shading), contacts = createContacts(shading);
  const loose = new Group();
  const casters = [...vehicles.casters, trees.caster], casting = shading.caster(boxPlace());
  for (const mesh of casters) mesh.layers.set(SHADOW_LAYER);
  loose.add(...vehicles.meshes, signals.mesh, trees.mesh, steam.mesh, contacts.mesh, ...casters);
  contacts.mesh.layers.set(GROUND_LAYER);
  steam.mesh.layers.set(GROUND_LAYER); // no use in the reflection
  group.add(loose);
  let origin = { x: 0, z: 0 }, changed = true, others = [], time = 0, lastLights = -1;

  // ---- Slots ----

  function createSlot() {
    const packed = createPacked(), node = new Group(), meshes = {}, sphere = new Sphere(new Vector3(), 1);
    node.visible = false;
    for (const [name, lists] of Object.entries(packed)) {
      const instanced = name !== 'ground', geometry = instanced ? new InstancedBufferGeometry() : new BufferGeometry();
      if (instanced) {
        geometry.index = bases[name].index;
        for (const [key, value] of Object.entries(bases[name].attributes)) geometry.setAttribute(key, value);
      }
      for (const [key, array] of Object.entries(lists)) {
        geometry.setAttribute(key, instanced ? new InstancedBufferAttribute(array, 4, BYTES.includes(key)) : new BufferAttribute(array, 3));
      }
      geometry.boundingSphere = sphere;
      const mesh = new Mesh(geometry, materials[name]);
      Object.assign(mesh, { name });
      mesh.userData.appear = 0;
      if (name === 'ground') mesh.layers.set(GROUND_LAYER);
      meshes[name] = mesh;
      node.add(mesh);
    }
    const shadow = new Mesh(meshes.boxes.geometry, casting);
    Object.assign(shadow, { name: 'boxes shadow', visible: false, frustumCulled: false });
    shadow.layers.set(SHADOW_LAYER);
    node.add(shadow);
    group.add(node);
    return { packed, shadow, node, meshes, sphere, count: null, appear: 0 };
  }
  const slots = Array.from({ length: SLOTS }, createSlot), free = [...slots];

  const send = (attribute, numbers) => { attribute.clearUpdateRanges(); attribute.addUpdateRange(0, numbers); attribute.needsUpdate = true; };

  // ---- Building, showing and taking away ----

  function* build(i, j) {
    const content = yield* buildPiece(plan, i, j, look, heightAt);
    yield;
    const slot = free[free.length - 1]; // only one piece is built at a time
    const count = yield* pack(content, slot.packed, pictures.boards.find, look);
    if (count.lost) console.warn(`Piece ${i}, ${j} has ${count.lost} things too many.`);
    const { corners } = content.ground;
    let low = 0, high = 10;
    for (let n = 1; n < corners.length; n += 3) { low = Math.min(low, corners[n]); high = Math.max(high, corners[n] + 10); }
    for (const w of content.walls) high = Math.max(high, w.y + w.h);
    yield;
    for (const [name, { geometry }] of Object.entries(slot.meshes)) for (const [key] of Object.entries(slot.packed[name])) send(geometry.getAttribute(key), count[name] * (name === 'ground' ? 3 : 4));
    yield;
    const { x, z } = plan.junction(i, j), { bounds, lights, posts, cars, trees: planted, steam: puffs, signals: lamps } = content;
    light.add(lights, x, z, 1);
    return { slot, count, low, high, x, z, bounds, lights, cars, planted, puffs, lamps, posts, street: lights.filter(l => l.lamp) };
  }

  function show({ made }) {
    const { slot, count, low, high, bounds } = made;
    free.splice(free.indexOf(slot), 1);
    Object.assign(slot, { count, made, appear: 0 });
    const { meshes, sphere, node } = slot, wide = Math.max(bounds.x1, bounds.z1) + 12;
    for (const name of ['walls', 'shops', 'boxes', 'signs']) meshes[name].geometry.instanceCount = count[name];
    meshes.ground.geometry.setDrawRange(0, count.ground);
    sphere.center.set(bounds.x1 / 2, (low + high) / 2, bounds.z1 / 2);
    sphere.radius = Math.hypot(wide / 2 + 14, wide / 2 + 14, (high - low) / 2);
    place(slot);
    node.visible = true;
    changed = true;
  }

  function hide({ made }) {
    const { slot, lights, x, z } = made;
    light.add(lights, x, z, -1);
    slot.node.visible = false;
    slot.made = null;
    free.push(slot);
    changed = true;
  }

  function place({ node, made }) {
    node.position.set(made.x - origin.x, 0, made.z - origin.z);
    node.updateMatrixWorld(true);
  }

  const stream = createStream(plan, { build, show, hide, most: SLOTS - 1 });

  // ---- Every frame ----

  const eye = { x: 0, z: 0, heading: 0 };
  function gather() {
    const near = [...stream.shown.values()].map(({ made }) => ({ made, far: Math.hypot(Math.max(made.x - eye.x, eye.x - made.x - made.bounds.x1, 0), Math.max(made.z - eye.z, eye.z - made.z - made.bounds.z1, 0)) })).filter(p => p.far < NEAR).sort((p, q) => p.far - q.far);
    const from = (pick, within = NEAR) => near.filter(p => p.far < within).flatMap(({ made }) => made[pick].map(t => ({ ...t, x: t.x + made.x - origin.x, z: t.z + made.z - origin.z, share: made.slot.appear })));
    parked = from('cars');
    lamps = from('lamps');
    street = from('street', 60);
    trees.set(from('planted').map(t => [[t.x, 0.15 + (t.y ?? 0), t.z, t.yaw], [t.size, Math.abs(Math.sin(t.yaw * 57)), 0, t.share]]));
    posts = from('posts', 70).map(({ x, y = 0, z, yaw = 0, w, l = w, share }) => [[x, 0.17 + y, z, yaw], [w, l, 0.6, share]]);
    steam.set(from('puffs').slice(0, 60));
    changed = false;
    lastLights = -1;
  }
  let parked = [], lamps = [], street = [], posts = [];

  function showLights() {
    const tick = Math.floor(time * 10);
    if (tick === lastLights) return;
    lastLights = tick;
    const states = new Map(), stateOf = id => { if (!states.has(id)) states.set(id, network.lightState(id, time)); return states.get(id); };
    signals.set(lamps.map(l => [[l.x, l.y, l.z, l.yaw], [l.size, ['red', 'amber', 'green'].indexOf(l.lamp), stateOf(l.light) === l.lamp ? 1 : 0, l.share]]));
  }

  return {
    group, stream, materials, slots, vehicles,
    get streetLamps() { return street; }, // near the car, from the origin
    get origin() { return origin; },
    // Builds everything round a place before it is first shown
    *fill(at) {
      Object.assign(eye, at);
      origin = nextOrigin(origin, at, PERIOD);
      for (const slot of slots) if (slot.made) place(slot);
      yield* stream.fill(at);
      for (const slot of slots) slot.appear = 1;
      gather();
    },
    // at: {x, z, heading} in the world. Returns how far the origin moved, or null.
    update(at, dt, now, budget) {
      Object.assign(eye, at);
      time = now;
      const next = nextOrigin(origin, at, PERIOD), moved = next === origin ? null : { x: next.x - origin.x, z: next.z - origin.z };
      if (moved) { origin = next; for (const slot of slots) if (slot.made) place(slot); changed = true; }
      stream.update(at, budget);
      for (const slot of slots) if (slot.made && slot.appear < 1) { slot.appear = Math.min(1, slot.appear + dt / FADE); changed = true; }
      if (changed) gather();
      showLights();
      const cars = [...parked, ...others.map(c => ({ ...c, x: c.x - origin.x, z: c.z - origin.z }))];
      vehicles.set(cars);
      contacts.set([...posts, ...cars.map(({ x, y = 0, z, yaw, kind, share = 1, lean }) => [[x, y + 0.02, z, yaw], [CARS[kind].width - 0.16, CARS[kind].length - 0.2, 0.8, share], lean])]);
      return moved;
    },
    // Cars that drive: [{x, y, z, yaw, kind, seed, lights, lean}]
    setCars(cars) { others = cars; },
    // Leaves out the small boxes of pieces far from the eye, more of them in the reflection
    trim(camera, share) {
      for (const { made, node, meshes, count, appear } of slots) {
        if (!made) continue;
        const { x, z } = node.position, dx = Math.max(x - camera.x, camera.x - x - made.bounds.x1, 0), dz = Math.max(z - camera.z, camera.z - z - made.bounds.z1, 0);
        const far = Math.hypot(dx, dz) / share, step = STEPS.findIndex(s => far < s);
        meshes.boxes.geometry.instanceCount = count.steps[step];
        meshes.boxes.visible = count.steps[step] > 0;
        meshes.shops.visible = far < 420;
        for (const mesh of Object.values(meshes)) mesh.userData.appear = appear;
      }
    },
    // Leaves only what stands near `at` for the lamp's shadows
    trimShadows(at) {
      for (const { made, node, meshes, shadow, count } of slots) {
        shadow.visible = false;
        if (!made) continue;
        const { x, z } = node.position;
        if (Math.hypot(Math.max(x - at.x, at.x - x - made.bounds.x1, 0), Math.max(z - at.z, at.z - z - made.bounds.z1, 0)) > CASTING) continue;
        shadow.visible = true;
        meshes.boxes.geometry.instanceCount = count.steps[1];
      }
    },
    dispose() {
      stream.clear();
      for (const thing of [vehicles, signals, trees, steam, contacts]) thing.dispose();
      for (const picture of [pictures.facades, pictures.interiors, pictures.boards, pictures.words]) (picture.texture ?? picture).dispose();
      casting.dispose();
      for (const { meshes } of slots) for (const { geometry } of Object.values(meshes)) geometry.dispose();
      for (const material of Object.values(materials)) material.dispose();
    },
  };
}
