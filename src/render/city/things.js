// Things that are few enough to be kept in one list for the whole neighbourhood: lamps of
// traffic lights, trees, and steam from the drains.

import { DoubleSide, DynamicDrawUsage, Float32BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, PlaneGeometry } from 'three/webgpu';
import { Fn, abs, attribute, cameraPosition, float, fract, mix, normalize, positionWorld, select, sin, smoothstep, varying, vec2, vec3 } from 'three/tsl';
import { makeRng } from '../../drive/rng.js';
import { CARS } from './furniture.js';
import { falling, flat, leaning, lin, turn } from '../shading.js';

const instanced = (room, size) => new InstancedBufferAttribute(new Float32Array(room * size), size).setUsage(DynamicDrawUsage);
const local = attribute('position', 'vec3'), a = attribute('a', 'vec4'), b = attribute('b', 'vec4');

const UPRIGHT = [0, 0];

function pool(name, base, material, room, more = {}) {
  const geometry = new InstancedBufferGeometry(), lists = { a: instanced(room, 4), b: instanced(room, 4), ...more };
  geometry.index = base.index;
  for (const [key, value] of Object.entries(base.attributes)) geometry.setAttribute(key, value);
  for (const [key, list] of Object.entries(lists)) geometry.setAttribute(key, list);
  geometry.instanceCount = 0;
  const mesh = new Mesh(geometry, material);
  Object.assign(mesh, { name, frustumCulled: false });
  return {
    mesh, lists, room, geometry,
    dispose() { geometry.dispose(); material.dispose(); },
    // items: [[a, b]], four numbers each, and `lean` if it has one
    set(items) {
      const count = Math.min(room, items.length);
      for (let n = 0; n < count; n++) { lists.a.array.set(items[n][0], n * 4); lists.b.array.set(items[n][1], n * 4); lists.lean?.array.set(items[n][2] ?? UPRIGHT, n * 2); }
      geometry.instanceCount = count;
      for (const list of Object.values(lists)) list.needsUpdate = true;
    },
  };
}

// In all of these b.w is how far the thing has come out of the haze.
// a: place and yaw. b: size, which lamp (0 red, 1 amber, 2 green), whether it is on
export function createSignals(shading, room = 1500) {
  const { lightOn } = shading;
  const shade = Fn(() => {
    const at = varying(local.xy.mul(2)), r = at.length(), lamp = flat(b.y), on = flat(b.z), p = positionWorld, n = flat(vec3(a.w.sin(), 0, a.w.cos()));
    const colour = select(lamp.lessThan(0.5), vec3(1, 0.035, 0.015), select(lamp.lessThan(1.5), vec3(1, 0.42, 0.02), vec3(0.03, 1, 0.42)));
    const dots = falling(0.2, 0.5, fract(at.mul(4.5)).sub(0.5).length()).mul(0.5).add(0.6);
    return select(r.greaterThan(1), vec3(0.008).mul(lightOn(p, n)), colour.mul(on.mul(6).mul(dots).add(0.012)));
  });
  return pool('traffic lights', new PlaneGeometry(1, 1), shading.material('traffic lights', { position: turn(vec3(local.xy.mul(b.x), 0), a.w, float(0)).add(a.xyz), shade, share: flat(b.w) }), room);
}

function treeShape() {
  const rng = makeRng('tree'), position = [], normal = [], leaf = [];
  const tri = (p, q, r, n, kind) => { position.push(...p, ...q, ...r); for (let k = 0; k < 3; k++) { normal.push(...n); leaf.push(kind); } };
  const limb = (from, to, w0, w1) => {
    for (let k = 0; k < 6; k++) {
      const [p, q] = [k, k + 1].map(v => v * Math.PI / 3), at = (o, w, angle) => [o[0] + Math.cos(angle) * w, o[1], o[2] + Math.sin(angle) * w], n = [Math.cos((p + q) / 2), 0, Math.sin((p + q) / 2)];
      const A = at(from, w0, p), B = at(from, w0, q), C = at(to, w1, q), D = at(to, w1, p);
      tri(A, D, C, n, 0);
      tri(A, C, B, n, 0);
    }
  };
  limb([0, 0, 0], [0.05, 2.7, 0.02], 0.13, 0.09);
  const crowns = [[0, 4.6, 0, 1.5]];
  for (let n = 0; n < 6; n++) { const angle = n / 6 * 6.283 + rng(), out = 0.8 + rng() * 0.7, c = [Math.cos(angle) * out, 3.6 + rng() * 1.5, Math.sin(angle) * out, 0.85 + rng() * 0.45]; crowns.push(c); limb([0.05, 2.5, 0.02], [c[0] * 0.7, c[1] - 0.3, c[2] * 0.7], 0.06, 0.025); }
  for (const [cx, cy, cz, r] of crowns) for (let n = 0; n < 300; n++) {
    const z = rng() * 2 - 1, angle = rng() * 6.283, s = Math.sqrt(1 - z * z), out = r * (0.55 + 0.45 * Math.sqrt(rng())), d = [Math.cos(angle) * s, z, Math.sin(angle) * s], c = [cx + d[0] * out, cy + d[1] * out * 0.8, cz + d[2] * out];
    const size = 0.075 + rng() * 0.075, ua = rng() * 6.283, U = [Math.cos(ua) * size, (rng() - 0.5) * size, Math.sin(ua) * size], V = [-Math.sin(ua) * size * 0.5, (rng() - 0.3) * size, Math.cos(ua) * size * 0.5];
    const A = c.map((v, k) => v - U[k]), B = c.map((v, k) => v + V[k]), C = c.map((v, k) => v + U[k]), D = c.map((v, k) => v - V[k]), kind = 0.3 + rng() * 0.7;
    tri(A, B, C, d, kind);
    tri(A, C, D, d, kind);
  }
  const g = new InstancedBufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new Float32BufferAttribute(normal, 3));
  g.setAttribute('leaf', new Float32BufferAttribute(leaf, 1));
  return g;
}

// a: place and yaw. b: size, seed
export function createTrees(shading, room = 260) {
  const { lightOn, lightAt } = shading, leaf = flat(attribute('leaf', 'float')), facing = attribute('normal', 'vec3');
  const shade = Fn(() => {
    const p = positionWorld, n = normalize(varying(turn(facing, a.w, float(0)))), under = lightAt(p.sub(vec3(0, 1.6, 0)));
    const green = mix(lin(0x1c3016), lin(0x4c6a2c), leaf.mul(flat(b.y).mul(0.4).add(0.6)));
    return select(leaf.lessThan(0.1), lin(0x4a3a2c).mul(lightOn(p, n)), green.mul(lightOn(p, n).mul(0.7).add(under.mul(0.5))));
  });
  const place = turn(local.mul(b.x), a.w, float(0)).add(a.xyz), p = pool('trees', treeShape(), shading.material('trees', { position: place, shade, side: DoubleSide, share: flat(b.w) }), room), casting = shading.caster(place);
  casting.side = DoubleSide;
  return { ...p, caster: Object.assign(new Mesh(p.geometry, casting), { name: 'trees shadow', frustumCulled: false }), dispose() { p.dispose(); casting.dispose(); } };
}

// a: place and seed. Soft puffs that rise, spread and drift off, lit by what is near.
const PUFFS = 7;
export function createSteam(shading, room = 60 * PUFFS) {
  const { u, lightAt, noiseAt } = shading;
  const age = fract(u.time.mul(0.16).add(b.x)), size = age.mul(2.3).add(0.5), eye = cameraPosition.sub(a.xyz), yaw = eye.x.atan(eye.z);
  const middle = a.xyz.add(vec3(sin(a.w.mul(40)).mul(age).mul(1.1).add(age.mul(0.8)), age.mul(3.4).add(0.2), sin(a.w.mul(70)).mul(age).mul(0.9)));
  const at = varying(local.xy.mul(2)), old = varying(age), seed = varying(a.w);
  const shade = Fn(() => lightAt(positionWorld).mul(0.4).add(vec3(0.004)));
  const alpha = () => {
    const wisp = noiseAt(at.mul(0.6).add(vec2(seed.mul(9), old.mul(-1.5))), 3).r, near = smoothstep(2, 7, positionWorld.sub(cameraPosition).length());
    return falling(0.1, 1, at.length()).mul(smoothstep(0.25, 0.8, wisp)).mul(smoothstep(0, 0.15, old)).mul(falling(0.3, 1, old)).mul(0.3).mul(near).mul(varying(b.w));
  };
  const p = pool('steam', new PlaneGeometry(1, 1), shading.material('steam', { position: turn(vec3(local.xy.mul(size), 0), yaw, float(0)).add(middle), shade, alpha, transparent: true, depthWrite: false }), room);
  p.mesh.renderOrder = 20;
  return { ...p, set: spots => p.set(spots.flatMap(({ x, y = 0, z, seed: s, share }) => Array.from({ length: PUFFS }, (_, n) => [[x, y, z, fract01(s + n * 0.37)], [n / PUFFS + s, 0, 0, share]]))) };
}
const fract01 = v => v - Math.floor(v);

// The soft dark where things stand, which reaches further round broad ones. a: middle and yaw. b: width, length, how dark, share.
// lean: how the ground rises to the left and ahead, metres a metre
export function createContacts(shading, room = 2400) {
  const lean = attribute('lean', 'vec2'), reach = b.x.min(b.y).mul(0.7).add(0.12).min(0.5), soft = varying(reach), wide = b.xy.add(reach.mul(2)), size = varying(b.xy), at = varying(local.xz.mul(wide));
  const alpha = () => { const out = abs(at).sub(size.mul(0.5)); return falling(-0.02, soft, out.max(0).length().add(out.x.max(out.y).min(0))).pow(1.5).mul(varying(b.z.mul(b.w))); }; // from the distance to its edge
  const material = shading.material('contacts', { position: turn(leaning(vec3(local.x.mul(wide.x), 0, local.z.mul(wide.y)), lean), a.w, float(0)).add(a.xyz), shade: Fn(() => vec3(0)), air: false, transparent: true, depthWrite: false, alpha });
  Object.assign(material, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const p = pool('contacts', new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), material, room, { lean: instanced(room, 2) });
  p.mesh.renderOrder = 3;
  return p;
}

// The dark under cars. If there are ever too many, parked ones go without, never those that drive.
export function createCarShadows(shading, room = 900) {
  const contacts = createContacts(shading, room);
  const under = ({ x, y = 0, z, yaw, kind, share = 1, lean }) => [[x, y + 0.02, z, yaw], [CARS[kind].width - 0.16, CARS[kind].length - 0.2, 0.85, share], lean];
  return { ...contacts, set: ({ driving, parked }) => contacts.set([...driving, ...parked].map(under)) };
}
