// The city as it is drawn: pieces come and go round the car in a fixed number of slots,
// each a set of buffers that is filled again and again, so memory stays the same however
// far one drives.

import { BoxGeometry, BufferAttribute, BufferGeometry, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, PlaneGeometry, Sphere, Vector3 } from 'three/webgpu';
import { buildPiece } from './block.js';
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
import { createSignals, createSteam, createTrees } from './things.js';
import { createVehicles } from './vehicles.js';
import { createWallMaterial } from './wallMaterial.js';
import { GROUND_LAYER } from '../mirror.js';

export const SLOTS = 72;
const FADE = 0.9;            // seconds for a piece to come out of the haze
const NEAR = 260;            // metres, for cars, trees and traffic lights
const BYTES = ['dress', 'tint', 'first', 'second', 'third'];

// Everything that takes time to paint, a step at a time. Yields a share from 0 to 1.
export function* paintCity(look) {
  const done = {};
  const jobs = [['facades', paintFacades()], ['interiors', paintInteriors()], ['boards', paintSigns(look)]];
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

const wall = () => { const g = new PlaneGeometry(1, 1); g.translate(0, 0.5, 0); return g; };

export function createCity({ renderer, plan, network, look, shading, light, pictures, mirror }) {
  const materials = {
    ground: createGroundMaterial(shading, { mirror, words: pictures.words }),
    walls: createWallMaterial(shading, pictures.facades),
    shops: createShopMaterial(shading, pictures.interiors),
    boxes: createBoxMaterial(shading),
    signs: createSignMaterial(shading, pictures.boards.texture),
  };
  const group = new Group(), bases = { walls: wall(), shops: wall(), boxes: new BoxGeometry(1, 1, 1), signs: new BoxGeometry(1, 1, 1) };
  group.name = 'city';
  const vehicles = createVehicles(shading), signals = createSignals(shading), trees = createTrees(shading), steam = createSteam(shading);
  const loose = new Group();
  loose.add(...vehicles.meshes, vehicles.shadows, signals.mesh, trees.mesh, steam.mesh);
  vehicles.shadows.layers.set(GROUND_LAYER);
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
    group.add(node);
    return { packed, node, meshes, sphere, count: null, appear: 0 };
  }
  const slots = Array.from({ length: SLOTS }, createSlot), free = [...slots];

  const send = (attribute, numbers) => { attribute.clearUpdateRanges(); attribute.addUpdateRange(0, numbers); attribute.needsUpdate = true; };

  // ---- Building, showing and taking away ----

  function* build(i, j) {
    const content = yield* buildPiece(plan, i, j, look);
    yield;
    const slot = free[free.length - 1]; // only one piece is built at a time
    const count = yield* pack(content, slot.packed, pictures.boards.find);
    if (count.lost) console.warn(`Piece ${i}, ${j} has ${count.lost} things too many.`);
    let high = 10;
    for (const w of content.walls) high = Math.max(high, w.y + w.h);
    yield;
    for (const [name, { geometry }] of Object.entries(slot.meshes)) for (const [key] of Object.entries(slot.packed[name])) send(geometry.getAttribute(key), count[name] * (name === 'ground' ? 3 : 4));
    yield;
    const { x, z } = plan.junction(i, j), { bounds, lights, cars, trees: planted, steam: puffs, signals: lamps } = content;
    light.add(lights, x, z, 1);
    return { slot, count, high, x, z, bounds, lights, cars, planted, puffs, lamps };
  }

  function show({ made }) {
    const { slot, count, high, bounds } = made;
    free.splice(free.indexOf(slot), 1);
    Object.assign(slot, { count, made, appear: 0 });
    const { meshes, sphere, node } = slot, wide = Math.max(bounds.x1, bounds.z1) + 12;
    for (const name of ['walls', 'shops', 'boxes', 'signs']) meshes[name].geometry.instanceCount = count[name];
    meshes.ground.geometry.setDrawRange(0, count.ground);
    sphere.center.set(bounds.x1 / 2, high / 2, bounds.z1 / 2);
    sphere.radius = Math.hypot(wide / 2 + 14, wide / 2 + 14, high / 2);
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
    const from = pick => near.flatMap(({ made }) => made[pick].map(t => ({ ...t, x: t.x + made.x - origin.x, z: t.z + made.z - origin.z })));
    parked = from('cars');
    lamps = from('lamps');
    trees.set(from('planted').map(t => [[t.x, 0.15, t.z, t.yaw], [t.size, t.seed ?? Math.abs(Math.sin(t.yaw * 57)), 0, 0]]));
    steam.set(from('puffs').slice(0, 60));
    changed = false;
    lastLights = -1;
  }
  let parked = [], lamps = [];

  function showLights() {
    const tick = Math.floor(time * 10);
    if (tick === lastLights) return;
    lastLights = tick;
    const states = new Map(), stateOf = id => { if (!states.has(id)) states.set(id, network.lightState(id, time)); return states.get(id); };
    signals.set(lamps.map(l => [[l.x, l.y, l.z, l.yaw], [l.size, ['red', 'amber', 'green'].indexOf(l.lamp), stateOf(l.light) === l.lamp ? 1 : 0, 0]]));
  }

  return {
    group, stream, materials, slots, vehicles,
    get origin() { return origin; },
    // Builds everything round a place before it is first shown
    *fill(at) {
      Object.assign(eye, at);
      origin = nextOrigin(origin, at, PERIOD);
      for (const slot of slots) if (slot.made) place(slot);
      yield* stream.fill(at);
      for (const slot of slots) slot.appear = 1;
      changed = true;
    },
    // at: {x, z, heading} in the world. Returns how far the origin moved, or null.
    update(at, dt, now, budget) {
      Object.assign(eye, at);
      time = now;
      const next = nextOrigin(origin, at, PERIOD), moved = next === origin ? null : { x: next.x - origin.x, z: next.z - origin.z };
      if (moved) { origin = next; for (const slot of slots) if (slot.made) place(slot); changed = true; }
      stream.update(at, budget);
      if (changed) gather();
      showLights();
      vehicles.set([...parked, ...others.map(c => ({ ...c, x: c.x - origin.x, z: c.z - origin.z }))]);
      for (const slot of slots) if (slot.made && slot.appear < 1) slot.appear = Math.min(1, slot.appear + dt / FADE);
      return moved;
    },
    // Cars that drive: [{x, y, z, yaw, kind, seed, lights}]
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
    dispose() {
      stream.clear();
      for (const { meshes } of slots) for (const { geometry } of Object.values(meshes)) geometry.dispose();
      for (const material of Object.values(materials)) material.dispose();
    },
  };
}
