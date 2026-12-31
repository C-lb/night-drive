// The lights of far towns, farms and cabins, which are there after dark: small spots of light
// on the valleys' floors and lower slopes, away from the roads. One never gets to them.

import { AdditiveBlending, BufferAttribute, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, Sphere, Vector3 } from 'three/webgpu';
import { Fn, attribute, cameraPosition, exp, float, max, modelWorldMatrix, smoothstep, varying, vec3, vec4 } from 'three/tsl';
import { makeRng } from '../../drive/rng.js';
import { falling } from '../shading.js';

const BLOCK = 3200, FAR = 13000, MOST = 1800, AGAIN = 900; // metres; lights
const CLEAR = 420;                                         // metres from any road
const LEVEL = 45;                                          // metres that a town's houses stand above or below its middle
const COLOURS = [[1, 0.62, 0.28], [1, 0.72, 0.42], [1, 0.84, 0.62], [0.8, 0.9, 1]];

export function createTowns({ shading, plan, land }) {
  const { day, u } = shading, geometry = new InstancedBufferGeometry(), places = new InstancedBufferAttribute(new Float32Array(MOST * 4), 4).setUsage(DynamicDrawUsage), tints = new InstancedBufferAttribute(new Float32Array(MOST * 4), 4).setUsage(DynamicDrawUsage);
  geometry.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  geometry.setAttribute('place', places);
  geometry.setAttribute('tint', tints);
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.boundingSphere = new Sphere(new Vector3(), Infinity);
  geometry.instanceCount = 0;
  const place = attribute('place', 'vec4'), tint = attribute('tint', 'vec4'), corner = attribute('position', 'vec3'), at = modelWorldMatrix.mul(vec4(place.xyz, 1)).xyz, to = cameraPosition.sub(at), far = to.length();
  const across = vec3(to.z, 0, to.x.negate()).div(max(to.xz.length(), 0.1)), size = max(place.w, far.mul(0.0011)), spot = varying(corner.xy), dim = varying(place.w.div(size).pow(1.2).mul(smoothstep(260, 700, far))), colour = varying(tint);
  const material = shading.material('towns', {
    position: place.xyz.add(across.mul(corner.x.mul(size))).add(vec3(0, corner.y.mul(size), 0)), transparent: true, depthWrite: false, air: false, alpha: () => float(0),
    shade: () => Fn(() => colour.rgb.mul(day.lamps).mul(dim).mul(falling(0.1, 1, spot.length())).mul(u.time.mul(colour.w).sin().mul(0.12).add(0.88)).mul(exp(far.mul(-1.4e-4))).mul(26))(),
  });
  Object.assign(material, { blending: AdditiveBlending, premultipliedAlpha: true }); // light on top of what is there
  const mesh = Object.assign(new Mesh(geometry, material), { name: 'towns', frustumCulled: false });
  // Drawn once by day, or its shader would hold up the first dusk.
  let drawn = false;
  mesh.onAfterRender = () => { drawn = true; };

  let asked = null, work = null, corner0 = { x: 0, z: 0 };
  function* survey(x, z) {
    const a = [], b = [], i0 = Math.floor((x - FAR) / BLOCK), j0 = Math.floor((z - FAR) / BLOCK), many = Math.ceil(2 * FAR / BLOCK);
    const put = (px, pz, up, size, rng) => { a.push(px - x, land.farHeightAt(px, pz) + up, pz - z, size); b.push(...COLOURS[Math.floor(rng() ** 1.4 * COLOURS.length)].map(c => c * (0.5 + 0.7 * rng())), 0.3 + rng()); };
    const free = (px, pz) => plan.closest(px, pz).distance > CLEAR && land.farHeightAt(px, pz) - plan.levelAt(px, pz) < 110;
    for (let i = i0; i <= i0 + many; i++) for (let j = j0; j <= j0 + many; j++) {
      const rng = makeRng(`${plan.seed}/towns/${i}/${j}`), town = rng() < 0.45;
      for (let n = 0; n < (town ? 3 : 2); n++) {
        // Most of the land is too steep, or a road's own. Some tries find what isn't.
        let px = 0, pz = 0, found = false;
        for (let k = 0; k < 18 && !found; k++) { px = (i + rng()) * BLOCK; pz = (j + rng()) * BLOCK; found = free(px, pz); yield; }
        const way = rng() * Math.PI;
        if (!found || Math.hypot(px - x, pz - z) > FAR) continue;
        // A town lies along its main street.
        for (let k = town && n === 0 ? 70 : 1 + 3 * rng(); k > 0 && a.length < MOST * 4; k--) {
          const l = town && n === 0 ? (rng() + rng() + rng() - 1.5) * 620 : rng() * 60, m = town && n === 0 ? (rng() + rng() - 1) * 210 : rng() * 40, qx = px + Math.sin(way) * l + Math.cos(way) * m, qz = pz + Math.cos(way) * l - Math.sin(way) * m;
          if (!(k & 7)) yield;
          if (Math.abs(land.farHeightAt(qx, qz) - land.farHeightAt(px, pz)) > LEVEL) continue; // houses don't climb a mountain
          put(qx, qz, 9 + 9 * rng(), 0.7 + 0.6 * rng(), rng);
        }
      }
    }
    places.array.set(a);
    tints.array.set(b);
    places.needsUpdate = tints.needsUpdate = true;
    geometry.instanceCount = a.length / 4;
    corner0 = { x, z };
  }
  return {
    mesh,
    get lights() { return geometry.instanceCount; },
    work(x, z, enough) {
      if (!work && (!asked || Math.hypot(x - asked.x, z - asked.z) > AGAIN)) { asked = { x, z }; work = survey(x, z); }
      while (work) { if (work.next().done) work = null; if (enough()) return !work; }
      return true;
    },
    place(origin) { mesh.visible = (day.lamps.value > 0.01 || !drawn) && geometry.instanceCount > 0; mesh.position.set(corner0.x - origin.x, 0, corner0.z - origin.z); mesh.updateMatrixWorld(); },
    dispose() { geometry.dispose(); material.dispose(); },
  };
}
