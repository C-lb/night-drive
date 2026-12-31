// Grass that stands up, close to the eye. Beyond REACH the ground's own look takes over
// (landMaterial.js), in the same colours.

import { BufferAttribute, BufferGeometry, DoubleSide, DynamicDrawUsage, Frustum, Group, InstancedBufferGeometry, InstancedInterleavedBuffer, InterleavedBufferAttribute, Matrix4, Mesh, Sphere } from 'three/webgpu';
import { Fn, attribute, cameraPosition, float, mix, normalize, positionWorld, modelWorldMatrix, pow, renderGroup, saturate, sin, smoothstep, uniform, varying, vec3, vec4 } from 'three/tsl';
import { fbm } from '../../drive/noise.js';
import { makeRng } from '../../drive/rng.js';
import { falling } from '../shading.js';

const TILE = 16, CELLS = 26, REACH = 62, AGAIN = 3, STRIDE = 8, BLADES = 13;

function tuft() {
  const rng = makeRng('a tuft of grass'), position = [], up = [], geometry = new BufferGeometry();
  for (let n = 0; n < BLADES; n++) {
    const a = rng() * 2 * Math.PI, r = 0.3 * Math.sqrt(rng()), high = 0.55 + 0.45 * rng(), way = a + rng() - 0.5, lean = 0.12 + 0.3 * rng(), x = Math.sin(a) * r, z = Math.cos(a) * r, side = way + Math.PI / 2, half = 0.007 + 0.005 * rng();
    for (const [k, t] of [[-1, 0], [1, 0], [0, 1]]) {
      position.push(x + Math.sin(way) * lean * t, high * t, z + Math.cos(way) * lean * t);
      up.push(Math.sin(side) * k * half, Math.cos(side) * k * half);
    }
  }
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  geometry.setAttribute('wide', new BufferAttribute(new Float32Array(up), 2));
  return geometry;
}

export function createGrass({ shading, paint, plan, source, look, eyeAt }) {
  const { u } = shading, share = uniform(1).setGroup(renderGroup), shape = tuft(), group = new Group();
  group.name = 'grass';
  const place = attribute('place', 'vec4'), kind = attribute('kind', 'vec4'), local = attribute('position', 'vec3'); // x, y, z, size; turn, tint, seed head, rank
  const at = modelWorldMatrix.mul(vec4(place.xyz, 1)).xyz, away = at.xz.distance(eyeAt), size = place.w.mul(falling(0.72, 1, away.div(share.mul(REACH).mul(kind.w.mul(0.35).add(0.65)))));
  const sine = sin(kind.x), cosine = kind.x.cos(), round = v => vec3(v.x.mul(cosine).add(v.z.mul(sine)), v.y, v.z.mul(cosine).sub(v.x.mul(sine)));
  const thick = attribute('wide', 'vec2').mul(away.div(9).add(1)), wind = sin(u.time.mul(1.9).add(at.x.mul(0.35)).add(at.z.mul(0.21))).mul(0.05).add(sin(u.time.mul(3.7).add(kind.x)).mul(0.02)).mul(local.y);
  const position = place.xyz.add(round(vec3(local.x.add(thick.x), local.y, local.z.add(thick.y))).mul(vec3(1, size, 1).mul(smoothstep(0, 0.12, size)))).add(vec3(wind, 0, wind.mul(0.6)));
  const high = varying(local.y), tint = varying(kind.y), head = varying(kind.z);
  const material = shading.material('grass', {
    position, side: DoubleSide, height: float(1), shade: () => {
      const p = positionWorld, open = shading.openRoughly(p), view = normalize(p.sub(cameraPosition)), through = pow(saturate(view.dot(shading.day.light)), 4).mul(high);
      const colour = mix(paint.grass(p), vec3(...look.land.seeds), head.mul(smoothstep(0.35, 0.9, high)).mul(0.75)).mul(high.mul(0.75).add(0.62)).mul(tint.mul(0.5).add(0.8)), n = vec3(0, 1, 0);
      return colour.mul(shading.day.power.mul(shading.day.light.y.mul(0.75).add(0.25).max(0)).mul(open).mul(shading.shadowNear(p, n)).mul(through.mul(1.6).add(1)).add(shading.ambient(n, high.mul(0.25).add(0.85))).add(shading.lampsOn(p, normalize(view.negate().add(n)))));
    },
  });

  const live = new Map(), spare = [], stands = plan.seedFor('tall grass');
  function fresh() {
    const geometry = new InstancedBufferGeometry(), room = new Float32Array(CELLS * CELLS * STRIDE), buffer = new InstancedInterleavedBuffer(room, STRIDE).setUsage(DynamicDrawUsage), mesh = new Mesh(geometry, material);
    for (const name of ['position', 'wide']) geometry.setAttribute(name, shape.getAttribute(name));
    geometry.setAttribute('place', new InterleavedBufferAttribute(buffer, 4, 0));
    geometry.setAttribute('kind', new InterleavedBufferAttribute(buffer, 4, 4));
    Object.assign(mesh, { name: 'grass', frustumCulled: false, visible: false });
    group.add(mesh);
    return { geometry, room, buffer, mesh };
  }
  function* sow(i, j, tile) {
    const rng = makeRng(`${plan.seed}/grass/${i}/${j}`), cell = TILE / CELLS, x0 = i * TILE, z0 = j * TILE;
    let count = 0, low = Infinity, top = -Infinity;
    for (let b = 0; b < CELLS; b++) {
      // Four places along a row say how thick it grows there; whoever stands at an edge is asked himself.
      const z = z0 + (b + 0.5) * cell, grows = [0, 1, 2, 3, 4].map(n => source.grass(x0 + n * TILE / 4, z));
      for (let a = 0; a < CELLS; a++) {
        const x = x0 + (a + rng()) * cell, zz = z0 + (b + rng()) * cell, chance = rng(), size = rng(), turn = rng(), tint = rng(), head = rng(), rank = rng(), n = Math.min(3, Math.floor((x - x0) / TILE * 4)), f = (x - x0) / TILE * 4 - n;
        let share = grows[n] * (1 - f) + grows[n + 1] * f;
        if (share <= 0) continue;
        if (Math.min(grows[n], grows[n + 1]) === 0) share = source.grass(x, zz);
        if (chance > share) continue;
        // Away from the gravel it stands taller in some places.
        const y = source.ground(x, zz), tall = 1 + 1.1 * share * share * Math.min(1, Math.max(0, fbm(x / 7, zz / 7, stands, 2) * 2.4 + 0.25));
        tile.room.set([x - x0, y - 0.04, zz - z0, (0.16 + 0.34 * size * size + (head > 0.86 ? 0.16 : 0)) * (0.55 + 0.45 * share) * tall, turn * 6.2832, tint, head > 0.86 ? 1 : 0, rank], count++ * STRIDE);
        low = Math.min(low, y);
        top = Math.max(top, y);
      }
      yield;
    }
    return { count, low, high: top, x: x0, z: z0 };
  }

  let asked = null, want = [], job = null;
  function ask(x, z) {
    if (asked && Math.hypot(x - asked.x, z - asked.z) < AGAIN) return;
    asked = { x, z };
    want = [];
    const keep = new Set(), reach = REACH * share.value + 6;
    for (let i = Math.floor((x - reach) / TILE); i <= Math.floor((x + reach) / TILE); i++) for (let j = Math.floor((z - reach) / TILE); j <= Math.floor((z + reach) / TILE); j++) {
      const d = Math.hypot(Math.max(i * TILE - x, 0, x - (i + 1) * TILE), Math.max(j * TILE - z, 0, z - (j + 1) * TILE)), key = `${i}/${j}`;
      if (d > reach) continue;
      keep.add(key);
      if (!live.has(key) && job?.key !== key) want.push({ key, i, j, d });
    }
    for (const [key, tile] of live) if (!keep.has(key)) { live.delete(key); tile.mesh.visible = false; spare.push(tile); }
    want.sort((a, b) => a.d - b.d);
  }
  const frustum = new Frustum(), seen = new Matrix4(), ball = new Sphere();
  return {
    group, live, share,
    get waiting() { return want.length + (job ? 1 : 0); },
    work(x, z, enough) {
      ask(x, z);
      for (;;) {
        if (!job) {
          const next = want.shift();
          if (!next) return true;
          const tile = spare.pop() ?? fresh();
          job = { key: next.key, tile, steps: sow(next.i, next.j, tile) };
        }
        const { done, value } = job.steps.next();
        if (done) {
          const { key, tile } = job;
          Object.assign(tile, value);
          tile.geometry.instanceCount = value.count;
          tile.buffer.clearUpdateRanges();
          if (value.count) { tile.buffer.addUpdateRange(0, value.count * STRIDE); tile.buffer.needsUpdate = true; }
          live.set(key, tile);
          job = null;
        }
        if (enough()) return false;
      }
    },
    trim(camera, origin) {
      frustum.setFromProjectionMatrix(seen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem);
      for (const { mesh, count, low, high, x, z } of live.values()) {
        mesh.position.set(x - origin.x, 0, z - origin.z);
        ball.center.set(mesh.position.x + TILE / 2, (low + high) / 2, mesh.position.z + TILE / 2);
        ball.radius = 12 + (high - low) / 2;
        mesh.visible = count > 0 && frustum.intersectsSphere(ball);
        if (mesh.visible) mesh.updateMatrixWorld();
      }
    },
    dispose() { for (const { geometry } of [...live.values(), ...spare]) geometry.dispose(); shape.dispose(); material.dispose(); },
  };
}
