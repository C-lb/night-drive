// The other cars: parked ones, and any that drive. Simple bodies in five shapes, drawn
// from one list per shape.

import { DynamicDrawUsage, Float32BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry, Mesh } from 'three/webgpu';
import { Fn, If, abs, attribute, cameraPosition, float, mix, normalize, positionWorld, reflect, saturate, select, smoothstep, step, varying, vec3 } from 'three/tsl';
import { both, box, geometryOf, grid, plane, rectangle, sheet, slab, turned } from '../carShapes.js';
import { CARS } from './furniture.js';
import { flat, leaning, lin, toLinear, turn } from '../shading.js';

export const PART = { paint: 0, glass: 1, dark: 2, front: 3, back: 4, tyre: 5, sign: 6, rim: 7, plate: 8, roof: 9 };
// In metres. Heights: belt under the windows, bonnet at the nose, boot behind the cabin,
// and roof. cabin: its back at the belt and at the roof, then its front at the roof and at
// the belt. windows and doors run along the side; lamps are [width, height, middle].
const SHAPES = {
  saloon: { belt: 0.9, bonnet: 0.72, boot: 0.93, roof: 1.43, cabin: [-1.6, -0.98, 0.28, 1.0], round: 0.16, wheel: 0.31, axles: [-1.34, 1.36], windows: [[-1.6, -0.36], [-0.28, 1]], doors: [-1.02, -0.32, 0.82], head: [0.38, 0.13, 0.58], tail: [0.4, 0.14, 0.72] },
  taxi: { belt: 0.92, bonnet: 0.8, boot: 0.95, roof: 1.5, cabin: [-1.5, -1.12, 0.34, 0.92], round: 0.08, wheel: 0.31, axles: [-1.36, 1.4], windows: [[-1.5, -0.4], [-0.32, 0.95]], doors: [-1.06, -0.36, 0.78], head: [0.3, 0.15, 0.62], tail: [0.34, 0.17, 0.72], strip: true, sign: true },
  hatch: { belt: 0.93, bonnet: 0.78, boot: 0.93, roof: 1.48, cabin: [-1.9, -1.55, 0.26, 1.08], round: 0.15, wheel: 0.3, axles: [-1.2, 1.22], windows: [[-1.42, -0.4], [-0.32, 1]], doors: [-1.0, -0.36, 0.84], head: [0.36, 0.16, 0.6], tail: [0.17, 0.3, 0.8] },
  van: { belt: 1.12, bonnet: 1.02, boot: 1.12, roof: 1.95, cabin: [-2.37, -2.3, 1.42, 2.06], round: 0.1, wheel: 0.33, axles: [-1.3, 1.58], windows: [[0.98, 2], [-0.36, 0.86]], doors: [-0.42, 0.92, 1.96], head: [0.3, 0.2, 0.74], tail: [0.12, 0.42, 0.9], strip: true },
  minibus: { belt: 1.24, bonnet: 1.12, boot: 1.24, roof: 2.5, cabin: [-3.17, -3.1, 2.72, 3.06], round: 0.1, wheel: 0.38, axles: [-1.75, 2.12], windows: [[-3, -1.92], [-1.84, -0.76], [-0.68, 0.4], [0.48, 1.52], [1.72, 3]], doors: [0.44, 1.56], head: [0.26, 0.2, 0.76], tail: [0.14, 0.44, 0.98], strip: true, blind: true },
};
const SILL = 0.24;
const lerp = (a, b, t) => a + (b - a) * t, clamp01 = v => Math.max(0, Math.min(1, v));

export function shapeOf(kind) {
  const { length, width } = CARS[kind], s = SHAPES[kind], W = width / 2 - 0.02, L = length / 2 - 0.06, parts = [], [b0, r0, r1, b1] = s.cabin;
  const add = (part, ...shapes) => parts.push({ part, geometry: geometryOf(shapes) });
  const steps = (n, make) => Array.from({ length: n + 1 }, (_, k) => make(k / n));

  // The body, as cross sections from the tail to the nose, open over the wheels
  const arch = s.wheel + 0.06, half = z => W - 0.13 * clamp01((Math.abs(z) - L + 0.42) / 0.42) ** 2.4;
  const top = z => (z > b1 ? lerp(s.belt, s.bonnet, clamp01((z - b1) / (L - b1)) ** 1.5) : z < b0 ? s.boot : lerp(s.boot, s.belt, clamp01((z - b0) / 0.4))) - 0.09 * clamp01((Math.abs(z) - L + 0.12) / 0.12) ** 2;
  const flank = (y, z, h = 0) => [half(z) - 0.03 * clamp01((0.5 - y) / 0.26) - 0.05 * clamp01((y - 0.6) / (s.belt - 0.6)) ** 1.6 + h, y, z];
  const over = at => [[at - arch, SILL], ...steps(8, t => [at - arch * Math.cos(t * Math.PI), s.wheel + arch * Math.sin(t * Math.PI)]), [at + arch, SILL]];
  const [rear, front] = s.axles, ends = [0, 0.02, 0.07, 0.15];
  const sections = [...ends.map(d => [d - L, 0.3]), ...over(rear), [(rear + front) / 2, SILL], ...over(front), ...[...ends].reverse().map(d => [L - d, 0.3])].map(([z, low]) => {
    const high = top(z), side = [0, 0.3, 0.6, 0.85, 1].map(t => flank(lerp(low, high - 0.05, t), z)), x = side.at(-1)[0];
    return [...side, [x - 0.02, high - 0.015, z], [x - 0.07, high, z], [x * 0.55, high + 0.02, z], [0, high + 0.03, z]];
  });
  const middle = section => section.map(p => [p, [0, p[1], p[2]]]);
  add(PART.paint, both([...grid(sections), ...grid(middle(sections.at(-1)).map(([p, q]) => [q, p])), ...grid(middle(sections[0]))]));

  // The cabin, painted, with a pane let into each opening
  const beltW = half(0) - 0.1, roofW = beltW - (s.roof > 1.8 ? 0.07 : 0.13), y0 = s.belt - 0.03, y1 = s.roof - 0.09;
  const ring = (y, side, back, ahead, r) => {
    const turnAt = (x, z, from) => steps(3, t => { const a = from + t * Math.PI / 2; return [x + r * Math.sin(a), y, z + r * Math.cos(a)]; });
    const all = [...turnAt(side - r, ahead - r, 0), ...turnAt(side - r, back + r, Math.PI / 2), ...turnAt(r - side, back + r, Math.PI), ...turnAt(r - side, ahead - r, -Math.PI / 2)];
    return [...all, all[0]];
  };
  const crown = ring(s.roof - 0.012, roofW - 0.12, r0 + 0.16, r1 - 0.16, s.round);
  add(PART.paint, grid([ring(y0, beltW, b0, b1, 0.05), ring(y1, roofW, r0, r1, 0.05)]));
  add(PART.roof, grid([ring(y1, roofW, r0, r1, 0.05), ring(y1 + 0.045, roofW - 0.02, r0 + 0.03, r1 - 0.03, 0.07), ring(s.roof - 0.02, roofW - 0.07, r0 + 0.09, r1 - 0.09, s.round), crown, crown.map(() => [0, s.roof, (r0 + r1) / 2])]));
  const at = (t, a, b) => lerp(a, b, t), out = 0.008, lo = 0.1, hi = 0.93;
  const wall = (t, z) => [at(t, beltW, roofW) + out, at(t, y0, y1), z];
  const [front0, front1, back0, back1] = [b1, r1, b0, r0].map((z, n) => z + (n < 2 ? out : -out) * 1.6);
  const screen = (t, x) => [x * (at(t, beltW, roofW) - 0.07), at(t, y0, y1), at(t, front0, front1)], hatch = (t, x) => [-x * (at(t, beltW, roofW) - 0.09), at(t, y0, y1), at(t, back0, back1)];
  const glazed = (f, from, to) => grid([from, to].map(t => [-1, 0, 1].map(x => f(t, x))));
  const pane = ([z0, z1]) => grid([lo, hi].map(t => [Math.min(z1, at(t, b1, r1) - 0.09), Math.max(z0, at(t, b0, r0) + 0.09)].map(z => wall(t, z))));
  add(PART.glass, glazed(screen, 0.05, 0.95), glazed(hatch, kind === 'van' || kind === 'minibus' ? 0.12 : 0.1, 0.92), ...s.windows.map(w => both(pane(w))));

  // Wheels in their arches, and the dark behind them and underneath
  const face = z => plane([W - 0.1, s.wheel, z], [0, 1, 0], [0, 0, 1]), R = s.wheel;
  for (const z of s.axles) {
    add(PART.tyre, both(turned(face(z), [[R * 0.7, -0.12], [R, -0.1], [R, 0.06], [R * 0.93, 0.085], [R * 0.7, 0.075]], 18)));
    add(PART.rim, both(turned(face(z), [[R * 0.71, 0.07], [R * 0.66, 0.084], [R * 0.58, 0.05], [R * 0.24, 0.056], [R * 0.2, 0.08], [0, 0.084]], 18)));
    const slots = steps(6, t => t * 2 * Math.PI * 6 / 7).flatMap(a => sheet((p, q, h) => face(z)(p * Math.cos(a) - q * Math.sin(a), p * Math.sin(a) + q * Math.cos(a), h), [[R * 0.32, -0.022], [R * 0.52, -0.042], [R * 0.52, 0.042], [R * 0.32, 0.022]], 0.061));
    const liner = grid(steps(8, t => { const a = Math.PI * (1 - t), y = R + arch * Math.sin(a), q = z + arch * Math.cos(a); return [[0.3, y, q], [W - 0.02, y, q]]; }));
    add(PART.dark, both([...slots, ...liner]));
  }
  add(PART.dark, box(W * 1.3, 0.5, L * 1.9, 0, 0.5, 0), box(W * 1.86, 0.04, (front - rear) - arch * 2, 0, SILL + 0.02, (front + rear) / 2));

  // Lamps, bumpers and the rest
  const nose = plane([0, 0, L], [1, 0, 0], [0, 1, 0]), tail = plane([0, 0, -L], [-1, 0, 0], [0, 1, 0]), end = half(L);
  const plate = (surface, w, h, a, b, low, high, bevel = 0.008) => slab(surface, rectangle(w, h, a, b), low, high, bevel);
  const [hw, hh, headY] = s.head, [tw, th, tailY] = s.tail, tall = kind === 'van' || kind === 'minibus';
  add(PART.front, both(plate(nose, hw, hh, end - hw / 2 - 0.03, headY, -0.05, 0.028)));
  add(PART.back, both(plate(tail, tw, th, end - tw / 2 - 0.02, tailY, -0.05, 0.026)));
  add(PART.dark, plate(nose, (end - hw - 0.05) * 2 - 0.04, hh * 0.8, 0, headY, -0.02, 0.016), plate(nose, end * 1.98, 0.17, 0, 0.4, -0.04, 0.055, 0.03), plate(tail, end * 1.98, 0.17, 0, 0.42, -0.04, 0.055, 0.03));
  add(PART.plate, plate(nose, 0.48, 0.1, 0, 0.42, 0.05, 0.068, 0.004), plate(tail, 0.5, 0.11, 0, tall ? 0.62 : tailY - 0.02, 0, 0.02, 0.004));
  const strip = (y, high, z0, z1, h) => sheet((z, up, o) => flank(up, z, o), [[z0, y - high / 2], [z0, y + high / 2], [z1, y + high / 2], [z1, y - high / 2]], h, 1, high > 0.2 ? 6 : 1).flatMap((_, i, l) => (i % 9 ? [] : [l.slice(i, i + 3), l.slice(i + 6, i + 9), l.slice(i + 3, i + 6)].flat()));
  const seams = s.doors.map(z => strip((0.36 + s.belt - 0.05) / 2, s.belt - 0.41, z - 0.006, z + 0.006, 0.006)), handles = s.doors.slice(0, -1).map(z => box(0.03, 0.03, 0.16, half(z) - 0.02, s.belt - 0.12, z + 0.14));
  add(PART.dark, both([...seams.flat(), ...handles.flat(), ...(s.strip ? strip(0.56, 0.06, rear + arch + 0.05, front - arch - 0.05, 0.01) : [])]));
  const mirror = tall ? box(0.12, 0.26, 0.1, W + 0.06, s.belt + 0.22, b1 - 0.18) : box(0.16, 0.12, 0.09, beltW + 0.12, s.belt + 0.05, b1 - 0.34);
  add(tall ? PART.dark : PART.paint, both(mirror));
  if (tall) add(PART.dark, sheet((x, y, h) => [-x, y, -L - h], [[-0.006, 0.55], [0.006, 0.55], [0.006, s.belt - 0.12], [-0.006, s.belt - 0.12]], 0.004));
  if (s.blind) add(PART.sign, box(0.9, 0.2, 0.05, 0, y1 - 0.12, lerp(b1, r1, 0.88) + 0.035));
  if (s.sign) add(PART.sign, box(0.46, 0.13, 0.17, 0, s.roof + 0.055, (r0 + r1) / 2));

  const position = [], normal = [], part = [];
  for (const { part: id, geometry } of parts) {
    for (const v of geometry.getAttribute('position').array) position.push(v);
    for (const v of geometry.getAttribute('normal').array) normal.push(v);
    for (let n = 0; n < geometry.getAttribute('position').count; n++) part.push(id);
  }
  return { position, normal, part };
}

// livery: {paints, by kind: {paint, roof}}, from the look
export function createVehicles(shading, livery, { room = 260 } = {}) {
  const { lightOn, seenByCar } = shading, a = attribute('a', 'vec4'), dress = attribute('dress', 'vec4'), lid = attribute('lid', 'vec4'), local = attribute('position', 'vec3'), facing = attribute('normal', 'vec3'), part = flat(attribute('part', 'float'));
  const shade = Fn(() => {
    const p = positionWorld, n = normalize(varying(turn(facing, a.w, float(0)))).toVar(), view = normalize(p.sub(cameraPosition)), paint = flat(toLinear(mix(dress.xyz, lid.xyz, step(8.5, part)))), lights = flat(dress.w.mul(3.99).floor()), at = varying(local);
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
    If(is(PART.sign), () => { colour.assign(vec3(1, 0.75, 0.4).mul(step(0.5, lights).mul(2.5)).add(vec3(0.5).mul(lit))); });
    return colour;
  });
  // lean: up to the left and ahead, then metres gone ahead and radians turned since the last frame
  const lean = attribute('lean', 'vec4'), stood = leaning(local, lean.xy), place = turn(stood, a.w, float(0)).add(a.xyz), was = turn(stood, a.w.sub(lean.w), float(0)).add(a.xyz).sub(vec3(a.w.sin(), 0, a.w.cos()).mul(lean.z));
  const material = shading.material('vehicles', { position: place, moved: was, shade, share: flat(lid.w) }), casting = shading.caster(place);
  const kinds = Object.keys(CARS), pools = {}, meshes = [], casters = [];
  for (const kind of kinds) {
    const { position, normal, part: ids } = shapeOf(kind), geometry = new InstancedBufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(position, 3));
    geometry.setAttribute('normal', new Float32BufferAttribute(normal, 3));
    geometry.setAttribute('part', new Float32BufferAttribute(ids, 1));
    pools[kind] = { a: new InstancedBufferAttribute(new Float32Array(room * 4), 4).setUsage(DynamicDrawUsage), dress: new InstancedBufferAttribute(new Uint8Array(room * 4), 4, true).setUsage(DynamicDrawUsage), geometry, count: 0 };
    geometry.setAttribute('a', pools[kind].a);
    pools[kind].lid = new InstancedBufferAttribute(new Uint8Array(room * 4), 4, true).setUsage(DynamicDrawUsage);
    geometry.setAttribute('dress', pools[kind].dress);
    geometry.setAttribute('lid', pools[kind].lid);
    pools[kind].lean = new InstancedBufferAttribute(new Float32Array(room * 4), 4).setUsage(DynamicDrawUsage);
    geometry.setAttribute('lean', pools[kind].lean);
    geometry.instanceCount = 0;
    const mesh = new Mesh(geometry, material);
    Object.assign(mesh, { name: `cars ${kind}`, frustumCulled: false });
    meshes.push(mesh);
    casters.push(Object.assign(new Mesh(geometry, casting), { name: `cars ${kind} shadow`, frustumCulled: false }));
  }

  return {
    meshes, casters,
    // cars: [{x, y, z, yaw, kind, seed, share, lights: 0 off, 1 on, 2 braking, lean, went}]. `share` is
    // how far it has come out of the haze, and `went` [metres ahead, radians] since the last frame.
    set(cars) {
      for (const pool of Object.values(pools)) pool.count = 0;
      for (const { x, y = 0, z, yaw, kind, seed, share = 1, lights = 0, lean = [0, 0], went = [0, 0] } of cars) {
        const pool = pools[kind], n = pool.count;
        if (n >= room) continue;
        pool.a.array.set([x, y, z, yaw], n * 4);
        pool.lean.array.set([...lean, ...went], n * 4);
        const own = livery[kind], paint = own?.paint ?? livery.paints[Math.floor(seed * livery.paints.length)], roof = own?.roof ? own.roof[Math.floor(seed * own.roof.length)] : paint;
        pool.dress.array.set([paint >> 16 & 255, paint >> 8 & 255, paint & 255, lights * 64 + 32], n * 4);
        pool.lid.array.set([roof >> 16 & 255, roof >> 8 & 255, roof & 255, Math.round(share * 255)], n * 4);
        pool.count++;
      }
      for (const pool of Object.values(pools)) { pool.geometry.instanceCount = pool.count; pool.a.needsUpdate = pool.dress.needsUpdate = pool.lid.needsUpdate = pool.lean.needsUpdate = true; }
    },
    dispose() { for (const { geometry } of Object.values(pools)) geometry.dispose(); material.dispose(); casting.dispose(); },
  };
}
