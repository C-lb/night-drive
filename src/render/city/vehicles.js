// The other cars: parked ones, and any that drive. Simple bodies in five shapes, drawn
// from one list per shape.

import { DynamicDrawUsage, Float32BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, PlaneGeometry } from 'three/webgpu';
import { Fn, If, abs, attribute, cameraPosition, float, mix, normalize, positionWorld, reflect, saturate, select, smoothstep, step, varying, vec2, vec3 } from 'three/tsl';
import { both, box, geometryOf, grid, plane, turned } from '../carShapes.js';
import { CARS } from './furniture.js';
import { falling, flat, lin, toLinear, turn } from '../shading.js';

const PART = { paint: 0, glass: 1, dark: 2, front: 3, back: 4, tyre: 5, sign: 6, rim: 7, plate: 8 };
// Seen from the side, as [height, length from the middle]: the outline of the body and
// of the cabin, as shares of the length.
const SHAPES = {
  saloon: { body: 0.86, bonnet: 0.74, roof: 1.42, cabin: [-0.36, -0.2, 0.08, 0.24], wheel: 0.31 },
  taxi: { body: 0.88, bonnet: 0.78, roof: 1.47, cabin: [-0.38, -0.24, 0.08, 0.23], wheel: 0.31, sign: true },
  hatch: { body: 0.88, bonnet: 0.78, roof: 1.46, cabin: [-0.48, -0.4, 0.08, 0.27], wheel: 0.3 },
  van: { body: 1.02, bonnet: 0.98, roof: 1.94, cabin: [-0.495, -0.47, 0.26, 0.42], wheel: 0.32 },
  minibus: { body: 1.2, bonnet: 1.2, roof: 2.42, cabin: [-0.495, -0.48, 0.42, 0.485], wheel: 0.37 },
};
const PAINTS = [0xe8e8e4, 0xb8bcc0, 0x25282c, 0x54585c, 0x7a1c1a, 0x1c3050, 0x8a8f94, 0xf2f2ee, 0x30463c];
const lerp = (a, b, t) => a + (b - a) * t;

function shapeOf(kind) {
  const { length, width } = CARS[kind], s = SHAPES[kind], W = width / 2 - 0.02, L = length / 2, parts = [];
  const add = (part, ...shapes) => parts.push({ part, geometry: geometryOf(shapes) });
  // Rows from nose to tail, each going up the left side and in to the middle
  const profile = z => {
    const t = z / L, end = Math.max(0, Math.abs(t) - 0.86) / 0.14, tuck = 0.12 * end * end, top = z > s.cabin[3] * length ? lerp(s.body, s.bonnet, Math.min(1, (t - s.cabin[3] * 2) / (1 - s.cabin[3] * 2))) : s.body;
    const h = top - 0.1 * end * end;
    return [[W - 0.09 - tuck, 0.24, z], [W - 0.01 - tuck, 0.42, z], [W - tuck, 0.62, z], [W - 0.03 - tuck, h - 0.08, z], [W - 0.1 - tuck, h, z], [W * 0.5, h + 0.03, z], [0, h + 0.035, z]];
  };
  const zs = [-1, -0.985, -0.93, -0.8, -0.4, 0, 0.4, 0.8, 0.93, 0.985, 1].map(t => t * L), rows = zs.map(profile);
  const cap = (row, front) => grid(front ? [row, row.map(p => [0, p[1], p[2]])] : [row.map(p => [0, p[1], p[2]]), row]);
  add(PART.paint, both(grid(rows)), both(cap(rows.at(-1), true)), both(cap(rows[0], false)));
  // The cabin: glass all round, with a painted roof and pillars
  const [b0, r0, r1, b1] = s.cabin.map(v => v * length), roofW = W * (s.roof > 1.8 ? 0.9 : 0.76), beltW = W - 0.07, y0 = s.body - 0.02, y1 = s.roof - 0.07;
  const ring = (y, half, back, front) => [[half, y, front], [half, y, back], [-half, y, back], [-half, y, front], [half, y, front]];
  add(PART.glass, grid([ring(y1, roofW, r0, r1), ring(y0, beltW, b0, b1)].map(r => [...r].reverse()).reverse()));
  add(PART.paint, grid([ring(y1, roofW + 0.015, r0 - 0.02, r1 + 0.02), ring(s.roof, roofW - 0.07, r0 + 0.12, r1 - 0.12)].map(r => [...r].reverse())),
    grid([[[roofW - 0.07, s.roof, r0 + 0.12], [-roofW + 0.07, s.roof, r0 + 0.12]], [[roofW - 0.07, s.roof, r1 - 0.12], [-roofW + 0.07, s.roof, r1 - 0.12]]]));
  const bar = (z0, z1, t = 0.05) => both(grid([[[beltW + 0.012, y0, z0 - t], [roofW + 0.012, y1 + 0.02, z1 - t]], [[beltW + 0.012, y0, z0 + t], [roofW + 0.012, y1 + 0.02, z1 + t]]]));
  const pillars = kind === 'minibus' ? [-0.3, -0.12, 0.06, 0.24] : kind === 'van' ? [-0.26, 0.02] : [-0.08];
  add(PART.paint, bar(b0 + 0.05, r0 + 0.05), bar(b1 - 0.05, r1 - 0.05), ...pillars.map(v => bar(v * length, v * length)));
  if (kind === 'van') add(PART.paint, both(grid([[[beltW + 0.01, y0, b0 + 0.05], [roofW + 0.014, y1, r0 + 0.05]], [[beltW + 0.01, y0, -0.26 * length], [roofW + 0.014, y1, -0.26 * length]]])));
  const wheel = z => both(turned(plane([W - 0.09, s.wheel, z], [0, 1, 0], [0, 0, 1]), [[s.wheel, -0.1], [s.wheel, 0.06], [s.wheel * 0.86, 0.085], [s.wheel * 0.68, 0.08], [s.wheel * 0.66, 0.045]], 18));
  const rim = z => both(turned(plane([W - 0.09, s.wheel, z], [0, 1, 0], [0, 0, 1]), [[s.wheel * 0.68, 0.062], [s.wheel * 0.5, 0.05], [s.wheel * 0.3, 0.066], [0, 0.07]], 18));
  add(PART.rim, rim(L * 0.62), rim(-L * 0.6));
  add(PART.plate, box(0.5, 0.11, 0.03, 0, s.body - 0.2, -L + 0.0), box(0.48, 0.1, 0.03, 0, 0.42, L + 0.045));
  add(PART.tyre, wheel(L * 0.62), wheel(-L * 0.6));
  add(PART.dark, box(W * 1.7, 0.16, 0.06, 0, 0.36, L + 0.01), box(W * 1.7, 0.16, 0.06, 0, 0.38, -L - 0.01), both(box(0.16, 0.13, 0.1, W + 0.07, s.body + 0.08, b1 - 0.25)), box(W * 0.8, 0.12, 0.03, 0, s.bonnet - 0.16, L + 0.005));
  add(PART.front, both(box(0.34, 0.14, 0.05, W - 0.29, s.bonnet - 0.15, L - 0.01)));
  add(PART.back, both(kind === 'van' || kind === 'minibus' ? box(0.12, 0.36, 0.05, W - 0.14, s.body - 0.1, -L + 0.01) : box(0.32, 0.14, 0.05, W - 0.28, s.body - 0.16, -L + 0.005)));
  if (s.sign) add(PART.sign, box(0.46, 0.14, 0.16, 0, s.roof + 0.08, (r0 + r1) / 2));
  const position = [], normal = [], part = [];
  for (const { part: id, geometry } of parts) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    for (const v of g.getAttribute('position').array) position.push(v);
    for (const v of g.getAttribute('normal').array) normal.push(v);
    for (let n = 0; n < g.getAttribute('position').count; n++) part.push(id);
  }
  return { position, normal, part };
}

export function createVehicles(shading, { room = 260 } = {}) {
  const { lightOn, seenByCar } = shading, a = attribute('a', 'vec4'), dress = attribute('dress', 'vec4'), local = attribute('position', 'vec3'), facing = attribute('normal', 'vec3'), part = flat(attribute('part', 'float'));
  const shade = Fn(() => {
    const p = positionWorld, n = normalize(varying(turn(facing, a.w, float(0)))).toVar(), view = normalize(p.sub(cameraPosition)), paint = flat(toLinear(dress.xyz)), lights = flat(dress.w.mul(3.99).floor()), at = varying(local);
    const lit = lightOn(p, n).mul(smoothstep(0.1, 0.8, at.y).mul(0.7).add(0.3)).toVar(), along = reflect(view, n), seen = seenByCar(p, along, select(part.sub(PART.glass).abs().lessThan(0.5), 0.5, 1.5)).toVar(), edge = saturate(view.dot(n).negate()).oneMinus().pow(5), is = k => abs(part.sub(k)).lessThan(0.5);
    const colour = vec3(0).toVar();
    // Drops of rain catch the light.
    colour.assign(paint.mul(lit).mul(0.7).add(seen.mul(edge.mul(0.7).add(0.07))));
    If(is(PART.glass), () => { colour.assign(vec3(0.006, 0.007, 0.009).add(lit.mul(0.012)).add(seen.mul(edge.mul(0.8).add(0.1)))); });
    If(is(PART.dark), () => { colour.assign(vec3(0.02).mul(lit).add(seen.mul(0.03))); });
    If(is(PART.tyre), () => { colour.assign(vec3(0.011).mul(lit)); });
    If(is(PART.rim), () => { colour.assign(vec3(0.22, 0.225, 0.235).mul(lit).add(seen.mul(0.12))); });
    If(is(PART.plate), () => { colour.assign(vec3(0.62, 0.5, 0.2).mul(lit)); });
    If(is(PART.front), () => { colour.assign(vec3(0.25).mul(lit).add(seen.mul(0.3)).add(lin(0xfff2dc).mul(step(0.5, lights)).mul(9))); });
    If(is(PART.back), () => { colour.assign(vec3(0.22, 0.012, 0.01).mul(lit).add(seen.mul(0.12)).add(vec3(1, 0.03, 0.015).mul(step(0.5, lights).mul(1.6).add(step(1.5, lights).mul(5))))); });
    If(is(PART.sign), () => { colour.assign(vec3(1, 0.75, 0.4).mul(step(0.5, lights).mul(2.5)).add(vec3(0.6).mul(lit))); });
    return colour;
  });
  const material = shading.material('vehicles', { position: turn(local, a.w, float(0)).add(a.xyz), shade });
  const kinds = Object.keys(CARS), pools = {}, meshes = [];
  for (const kind of kinds) {
    const { position, normal, part: ids } = shapeOf(kind), geometry = new InstancedBufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(position, 3));
    geometry.setAttribute('normal', new Float32BufferAttribute(normal, 3));
    geometry.setAttribute('part', new Float32BufferAttribute(ids, 1));
    pools[kind] = { a: new InstancedBufferAttribute(new Float32Array(room * 4), 4).setUsage(DynamicDrawUsage), dress: new InstancedBufferAttribute(new Uint8Array(room * 4), 4, true).setUsage(DynamicDrawUsage), geometry, count: 0 };
    geometry.setAttribute('a', pools[kind].a);
    geometry.setAttribute('dress', pools[kind].dress);
    geometry.instanceCount = 0;
    const mesh = new Mesh(geometry, material);
    Object.assign(mesh, { name: `cars ${kind}`, frustumCulled: false });
    meshes.push(mesh);
  }

  // The dark under each car
  const shadow = new InstancedBufferGeometry(), flatPlane = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), under = new InstancedBufferAttribute(new Float32Array(room * 4), 4).setUsage(DynamicDrawUsage), extent = new InstancedBufferAttribute(new Float32Array(room * 2), 2).setUsage(DynamicDrawUsage);
  shadow.index = flatPlane.index;
  shadow.setAttribute('position', flatPlane.getAttribute('position'));
  shadow.setAttribute('a', under);
  shadow.setAttribute('extent', extent);
  shadow.instanceCount = 0;
  const reach = attribute('extent', 'vec2'), on = varying(local.xz.mul(2));
  const dark = shading.material('car shadows', {
    position: turn(local.mul(vec3(reach.x, 1, reach.y)), a.w, float(0)).add(a.xyz), shade: Fn(() => vec3(0)), air: false, transparent: true, depthWrite: false,
    alpha: () => falling(0.45, 1, abs(on.x)).mul(falling(0.7, 1, abs(on.y))).mul(0.88),
  });
  dark.polygonOffset = true;
  dark.polygonOffsetFactor = dark.polygonOffsetUnits = -2;
  const shadows = new Mesh(shadow, dark);
  Object.assign(shadows, { name: 'car shadows', frustumCulled: false, renderOrder: 3 });

  return {
    meshes: [...meshes], shadows,
    // cars: [{x, y, z, yaw, kind, seed, lights: 0 off, 1 on, 2 braking}]
    set(cars) {
      for (const pool of Object.values(pools)) pool.count = 0;
      let all = 0;
      for (const { x, y = 0, z, yaw, kind, seed, lights = 0 } of cars) {
        const pool = pools[kind], n = pool.count;
        if (n >= room || all >= room) continue;
        pool.a.array.set([x, y, z, yaw], n * 4);
        const paint = kind === 'taxi' ? 0xb8141a : kind === 'minibus' ? 0xe8dca8 : PAINTS[Math.floor(seed * PAINTS.length)];
        pool.dress.array.set([paint >> 16 & 255, paint >> 8 & 255, paint & 255, lights * 64 + 32], n * 4);
        under.array.set([x, y + 0.02, z, yaw], all * 4);
        extent.array.set([CARS[kind].width * 1.35, CARS[kind].length * 1.12], all * 2);
        pool.count++;
        all++;
      }
      for (const pool of Object.values(pools)) { pool.geometry.instanceCount = pool.count; pool.a.needsUpdate = pool.dress.needsUpdate = true; }
      shadow.instanceCount = all;
      under.needsUpdate = extent.needsUpdate = true;
    },
  };
}
