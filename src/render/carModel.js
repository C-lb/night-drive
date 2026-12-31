// The car as it is drawn: the body (carBody.js), four wheels (carWheel.js) and what they are
// made of (carMaterials.js).
//
// Built facing +Z with +X on its left and the origin on the ground between the wheels, to
// match the car state. There is one mesh for each part, named after it.

import { Group, Matrix4, Mesh } from 'three/webgpu';
import { AXLE, WHEEL_RADIUS } from '../drive/car.js';
import { bodyParts } from './carBody.js';
import { createCarMaterials } from './carMaterials.js';
import { geometryOf } from './carShapes.js';
import { wheelParts } from './carWheel.js';
import { SHADOW_LAYER } from './lampShadow.js';
import { plateOf } from './plates.js';

export const TRACK_HALF = 0.747;
const CASTING = ['paint', 'glass', 'trim', 'tyre']; // the rest is inside these

// Takes what createShading() returns.
export function createCarModel(shading) {
  const { materials, set } = createCarMaterials(shading), group = new Group(), meshes = [], casting = shading.caster();
  const geometries = parts => Object.entries(parts).map(([name, shapes]) => [name, geometryOf(shapes)]);
  const part = (name, geometry) => {
    const mesh = new Mesh(geometry, materials[name]);
    mesh.name = name;
    mesh.frustumCulled = false;
    meshes.push(mesh);
    if (CASTING.includes(name)) {
      const shadow = Object.assign(new Mesh(geometry, casting), { name: `${name} shadow`, frustumCulled: false });
      shadow.layers.set(SHADOW_LAYER);
      mesh.add(shadow);
    }
    return mesh;
  };
  group.name = 'car';
  group.rotation.order = 'YXZ';
  for (const [name, geometry] of geometries(bodyParts(plateOf(shading.look).size))) group.add(part(name, geometry));

  const wheel = geometries(wheelParts());
  const mounts = [[1, AXLE], [-1, AXLE], [1, -AXLE], [-1, -AXLE]].map(([side, along]) => {
    const steering = new Group(), rolling = new Group(), turned = { rolling: new Group(), still: new Group() };
    steering.position.set(side * TRACK_HALF, WHEEL_RADIUS, along);
    if (side < 0) for (const face of Object.values(turned)) face.rotation.y = Math.PI; // outer face outwards
    for (const [name, geometry] of wheel) turned[name === 'caliper' ? 'still' : 'rolling'].add(part(name, geometry));
    rolling.add(turned.rolling);
    steering.add(rolling, turned.still);
    group.add(steering);
    return { steering, rolling, side: side * TRACK_HALF, along };
  });

  // Poses the car from a CarState (drive/car.js). `origin` is where the drawn world
  // starts, and `time` is for the indicators.
  function sync(state, origin, time) {
    group.position.set(state.x - origin.x, state.y, state.z - origin.z);
    group.rotation.set(-state.pitch, state.heading, state.roll);
    const pitch = Math.sin(state.pitch), roll = Math.sin(state.roll);
    for (const { steering, rolling, side, along } of mounts) {
      steering.position.y = WHEEL_RADIUS - (along * pitch + side * roll);
      steering.rotation.y = along > 0 ? -state.steer : 0; // steer is positive to the right
      rolling.rotation.x = state.wheelSpin;
    }
    group.updateMatrixWorld(true);
    set({ braking: state.brake > 0.01, blink: state.indicator && time % 0.72 < 0.38 ? state.indicator : null, reversing: state.speed < -0.05 });
  }

  // After each frame, so that the next one knows how far everything has moved
  const settle = () => { for (const mesh of meshes) (mesh.userData.before ??= new Matrix4()).copy(mesh.matrixWorld); };
  // When the origin has moved
  const shift = ({ x, z }) => { for (const mesh of meshes) mesh.userData.before?.premultiply(new Matrix4().makeTranslation(-x, 0, -z)); };
  return { group, sync, settle, shift };
}
