// How people.js is drawn: one shape for everybody, whose coat, umbrella and step differ, and
// spots of light for the cars far away.

import { DoubleSide, Float32BufferAttribute, InstancedBufferGeometry, PlaneGeometry } from 'three/webgpu';
import { Fn, abs, attribute, cameraPosition, float, fract, mix, normalize, positionWorld, select, sin, smoothstep, varying, vec3 } from 'three/tsl';
import { falling, flat, lin, turn } from '../shading.js';
import { pool } from './things.js';

const local = attribute('position', 'vec3'), a = attribute('a', 'vec4'), b = attribute('b', 'vec4');
const PART = { coat: 0, left: 1, right: 2, skin: 3, umbrella: 4, dark: 5 }, HIP = 0.86;

// 1.7 m tall, facing +Z, with an umbrella held a little forward
function shape() {
  const position = [], normal = [], part = [];
  const tri = (p, q, r, n, kind) => { position.push(...p, ...q, ...r); for (const v of n.length === 3 && Array.isArray(n[0]) ? n : [n, n, n]) { normal.push(...v); part.push(kind); } };
  // A tube through rings [y, half width, half depth, z]
  const tube = (rings, kind, x = 0, sides = 12) => {
    for (let r = 0; r + 1 < rings.length; r++) for (let k = 0; k < sides; k++) {
      const [p, q] = [k, k + 1].map(v => v / sides * Math.PI * 2), at = ([y, w, d, z = 0], v) => [x + Math.cos(v) * w, y, z + Math.sin(v) * d], n = v => [Math.cos(v), 0.15, Math.sin(v)];
      const A = at(rings[r], p), B = at(rings[r], q), C = at(rings[r + 1], q), D = at(rings[r + 1], p);
      tri(A, D, C, [n(p), n(p), n(q)], kind);
      tri(A, C, B, [n(p), n(q), n(q)], kind);
    }
  };
  tube([[0.52, 0.2, 0.15], [0.62, 0.205, 0.155], [0.9, 0.185, 0.135], [1.1, 0.175, 0.125], [1.3, 0.205, 0.125], [1.39, 0.19, 0.11], [1.45, 0.12, 0.085], [1.5, 0.065, 0.065]], PART.coat);
  for (const [side, kind] of [[-1, PART.left], [1, PART.right]]) { tube([[0.07, 0.05, 0.055], [0.45, 0.06, 0.065], [HIP, 0.09, 0.09]], kind, side * 0.095, 6); tube([[0, 0.05, 0.12, 0.05], [0.08, 0.045, 0.1, 0.04]], kind, side * 0.095, 6); }
  tube([[1.45, 0.045, 0.05], [1.5, 0.07, 0.08, 0.01], [1.58, 0.085, 0.1, 0.01], [1.66, 0.075, 0.09], [1.71, 0.02, 0.03]], PART.skin);
  // The arm that holds it is bent, and the other hangs
  tube([[1.13, 0.03, 0.09, 0.2], [1.17, 0.045, 0.1, 0.12], [1.22, 0.05, 0.055, 0.02], [1.3, 0.052, 0.06, 0], [1.37, 0.03, 0.04, 0]], PART.coat, 0.2);
  tube([[0.76, 0.028, 0.04, 0.05], [0.98, 0.04, 0.045, 0.02], [1.3, 0.052, 0.06, 0], [1.37, 0.03, 0.04, 0]], PART.coat, -0.2);
  tube([[1.05, 0.011, 0.011, 0.27], [1.86, 0.009, 0.009, 0.1]], PART.dark, 0.17, 4);
  // Held low, down to the eyes
  const top = [0.07, 1.93, 0.07], rim = (k, r, y) => { const v = k / 8 * Math.PI * 2; return [top[0] + Math.cos(v) * r, y, top[2] + Math.sin(v) * r]; };
  for (let k = 0; k < 8; k++) {
    const rings = [[0.2, 1.895], [0.4, 1.79], [0.56, 1.63]].map(([r, y]) => [rim(k, r, y), rim(k + 1, r, y)]), v = (k + 0.5) / 8 * Math.PI * 2, out = lean => [Math.cos(v) * lean, 0.9, Math.sin(v) * lean];
    tri(top, rings[0][1], rings[0][0], out(0.15), PART.umbrella);
    for (const n of [0, 1]) { const [[p, q], [r, s]] = [rings[n], rings[n + 1]]; tri(p, q, s, out(0.4 + n * 0.4), PART.umbrella); tri(p, s, r, out(0.4 + n * 0.4), PART.umbrella); }
  }
  const g = new InstancedBufferGeometry();
  for (const [name, list, size] of [['position', position, 3], ['normal', normal, 3], ['part', part, 1]]) g.setAttribute(name, new Float32BufferAttribute(list, size));
  return g;
}

// a: place and yaw. b: size, seed, metres walked (0 for those who stand), share
export function createWalkers(shading, room = 160) {
  const { lightOn, lightAt } = shading, kind = attribute('part', 'float'), facing = attribute('normal', 'vec3');
  const leg = abs(kind.sub(1.5)).lessThan(0.75), step = sin(b.z.mul(4.3)).mul(select(kind.lessThan(1.5), 1, -1)).mul(select(b.z.greaterThan(0), 1, 0.15)), swing = select(leg, step.mul(float(HIP).sub(local.y)).mul(0.42), 0), bob = abs(sin(b.z.mul(4.3))).mul(-0.025);
  const place = turn(vec3(local.x, local.y.add(bob), local.z.add(swing)).mul(b.x), a.w, float(0)).add(a.xyz);
  const shade = Fn(() => {
    const p = positionWorld, n = normalize(varying(turn(facing, a.w, float(0)))), part = flat(kind), seed = flat(b.y), other = fract(seed.mul(7.3)), third = fract(seed.mul(23.1));
    const coat = mix(mix(lin(0x15171c), lin(0x30343b), step3(other, 0.45)), mix(lin(0x3f342a), lin(0x18222f), step3(third, 0.5)), step3(other, 0.72)), legs = mix(lin(0x16181c), lin(0x2a2f3c), third);
    // Clear plastic, black, and now and then a colour
    const cloth = select(seed.lessThan(0.42), lin(0x8f999d), select(seed.lessThan(0.8), lin(0x121417), mix(lin(0x4a1a1c), lin(0x1a2c44), step3(third, 0.5))));
    const colour = select(part.lessThan(0.5), coat, select(part.lessThan(2.5), legs, select(part.lessThan(3.5), mix(lin(0x14110e), lin(0x6a5042), smoothstep(0.05, 0.08, varying(local.z)).mul(falling(1.6, 1.64, varying(local.y)))), select(part.lessThan(4.5), cloth, vec3(0.02)))));
    const through = select(abs(part.sub(4)).lessThan(0.5), select(seed.lessThan(0.42), 0.55, 0.05), 0);
    return colour.mul(lightOn(p, n).add(lightAt(p.sub(vec3(0, 0.5, 0))).mul(through)));
  });
  return pool('people', shape(), shading.material('people', { position: place, shade, side: DoubleSide, share: flat(b.w) }), room);
}
const step3 = (v, at) => select(v.greaterThan(at), 1, 0);

// a: place, share. b: width, red
export function createFarLamps(shading, room = 96) {
  const eye = cameraPosition.sub(a.xyz), yaw = eye.x.atan(eye.z), at = varying(local.xy.mul(2));
  const shade = Fn(() => mix(vec3(1, 0.93, 0.8).mul(16), vec3(1, 0.05, 0.02).mul(5), flat(b.y)));
  const alpha = () => falling(0, 1, at.length()).pow(2.2).mul(flat(a.w));
  const p = pool('far lamps', new PlaneGeometry(1, 1), shading.material('far lamps', { position: turn(vec3(local.xy.mul(b.x), 0), yaw, float(0)).add(a.xyz), shade, alpha, transparent: true, depthWrite: false }), room);
  p.mesh.renderOrder = 21;
  return p;
}
