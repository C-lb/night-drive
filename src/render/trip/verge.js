// Shrubs and stones between a road's gravel and the wood: where the mowers
// don't come. They are drawn near the car only, and nothing drives into them.
//
// The country is cut into square tiles. What stands on a tile is worked out once and kept while
// the tile is near; the two lists that are drawn are put together from those.

import { BufferAttribute, DoubleSide, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, Sphere, Vector3 } from 'three/webgpu';
import { Fn, attribute, cameraPosition, float, mix, modelWorldMatrix, normalize, positionWorld, renderGroup, smoothstep, uniform, varying, vec3, vec4 } from 'three/tsl';
import { fbm } from '../../drive/noise.js';
import { makeRng } from '../../drive/rng.js';
import { GROUND_LAYER } from '../mirror.js';
import { falling, lin } from '../shading.js';

const TILE = 48, REACH = 165, AGAIN = 12, CELL = 1.6, MOST = 2400; // metres; things of a kind
const NEAR = 1.4, WIDE = 34;                                    // metres from the gravel that they grow between
const smooth = t => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

// A bush about a metre high: leaves in small sprays, thicker outside than in
function bush() {
  const rng = makeRng('a bush'), position = [], normal = [], deep = [], index = [];
  for (let n = 0; n < 64; n++) {
    const a = n * 2.39996, up = 0.08 + 0.92 * rng(), out = Math.sqrt(1 - (up * 0.95) ** 2) * (0.62 + 0.38 * rng()), x = Math.sin(a) * out * 0.8, y = up * 0.95, z = Math.cos(a) * out * 0.8;
    const turn = rng() * 6.28, lean = 0.5 + rng(), long = 0.29 + 0.2 * rng(), half = long * 0.42;
    const way = [Math.sin(a) * 0.7 + Math.sin(turn) * 0.5, 0.4 * lean, Math.cos(a) * 0.7 + Math.cos(turn) * 0.5], side = [Math.cos(turn), 0.5 * (rng() - 0.5), -Math.sin(turn)], first = position.length / 3;
    for (const [s, t] of [[0, -0.5], [1, 0], [0, 0.6], [-1, 0]]) {
      position.push(...[x, y, z].map((v, k) => v + side[k] * s * half + way[k] * t * long));
      const d = Math.hypot(x, y + 0.35, z);
      normal.push(x / d, (y + 0.35) / d, z / d);
      deep.push(Math.min(1, (0.3 + 0.9 * y) * (0.6 + 0.4 * out)));
    }
    index.push(first, first + 1, first + 2, first, first + 2, first + 3);
  }
  return { position, normal, deep, index };
}
// A stone a metre across, its corners pushed about so that it has flat faces
function stone() {
  const rng = makeRng('a stone'), rings = 5, around = 8, spots = [], position = [], normal = [], deep = [], index = [];
  for (let r = 0; r <= rings; r++) for (let k = 0; k < around; k++) {
    const t = Math.PI * r / rings, a = (k + r * 0.5) / around * 2 * Math.PI, wide = r === 0 || r === rings ? 1 : 0.82 + 0.34 * rng();
    spots.push([Math.sin(t) * Math.sin(a) * 0.5 * wide, Math.cos(t) * 0.33 * wide, Math.sin(t) * Math.cos(a) * 0.42 * wide]);
  }
  for (let r = 0; r < rings; r++) for (let k = 0; k < around; k++) {
    const at = (i, j) => spots[i * around + j % around], face = [at(r, k), at(r + 1, k), at(r + 1, k + 1), at(r, k + 1)], u = face[2].map((v, n) => v - face[0][n]), v = face[3].map((w, n) => w - face[1][n]);
    let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const long = Math.hypot(...n) || 1, out = n[0] * face[0][0] + n[1] * (face[0][1] + face[2][1]) + n[2] * face[0][2] < 0 ? -1 : 1, first = position.length / 3;
    n = n.map(w => out * w / long);
    for (const p of face) { position.push(...p); normal.push(...n); deep.push(0.55 + 0.45 * smooth((p[1] + 0.25) / 0.4)); }
    index.push(first, first + 1, first + 2, first, first + 2, first + 3);
  }
  return { position, normal, deep, index };
}

export function createVerge({ shading, plan, source, look, eyeAt }) {
  const share = uniform(1).setGroup(renderGroup), seed = plan.seedFor('verge'), c = look.land.colours;
  function kindOf(name, shape, paint) {
    const geometry = new InstancedBufferGeometry(), put = new InstancedBufferAttribute(new Float32Array(MOST * 4), 4).setUsage(DynamicDrawUsage), like = new InstancedBufferAttribute(new Float32Array(MOST * 4), 4).setUsage(DynamicDrawUsage);
    for (const [key, size] of [['position', 3], ['normal', 3], ['deep', 1]]) geometry.setAttribute(key, new BufferAttribute(new Float32Array(shape[key]), size));
    geometry.setAttribute('put', put); // x, y, z, size
    geometry.setAttribute('like', like); // turn, tint, how flat, rank
    geometry.setIndex(shape.index);
    geometry.boundingSphere = new Sphere(new Vector3(), Infinity);
    geometry.instanceCount = 0;
    const p = attribute('put', 'vec4'), l = attribute('like', 'vec4'), local = attribute('position', 'vec3'), sine = l.x.sin(), cosine = l.x.cos();
    const round = v => vec3(v.x.mul(cosine).add(v.z.mul(sine)), v.y, v.z.mul(cosine).sub(v.x.mul(sine)));
    const away = modelWorldMatrix.mul(vec4(p.xyz, 1)).xz.distance(eyeAt), size = p.w.mul(falling(0.8, 1, away.div(share.mul(REACH).mul(l.w.mul(0.5).add(0.5)))));
    const position = p.xyz.add(round(local.mul(vec3(1, l.z, 1)).mul(size))), facing = varying(round(attribute('normal', 'vec3'))), deep = varying(attribute('deep', 'float')), tint = varying(l.y);
    const material = shading.material(name, { position, side: DoubleSide, height: float(1), shade: () => Fn(() => {
      const at = positionWorld, n = normalize(facing), open = shading.openRoughly(at), dark = deep.mul(0.6).add(0.4), light = shading.sunOn(at, n, open).add(shading.ambient(n, dark)), to = normalize(cameraPosition.sub(at));
      return paint({ at, tint, deep }).mul(dark).mul(light.add(shading.lampsOn(at, normalize(n.add(to)))));
    })() });
    const mesh = Object.assign(new Mesh(geometry, material), { name, frustumCulled: false });
    mesh.layers.set(GROUND_LAYER); // no use in a reflection
    return { geometry, put, like, material, mesh };
  }
  const bushes = kindOf('shrubs', bush(), ({ tint, deep }) => mix(mix(lin(0x5f7a3a), lin(0x8f8a45), smoothstep(0.3, 0.8, tint)), lin(0xa8603a), smoothstep(0.84, 0.94, tint).mul(0.8)).mul(deep.mul(0.35).add(0.65)));
  const stones = kindOf('stones', stone(), ({ at, tint }) => { const spots = shading.noiseAt(at.xz.add(at.y), 4); return mix(mix(lin(c.rockDark), lin(c.rock), tint.mul(0.6).add(spots.g.mul(0.5))), lin(c.moss), smoothstep(0.55, 0.75, spots.r).mul(0.5)).mul(spots.g.mul(0.5).add(0.75)); });

  const tiles = new Map();
  function* sow(i, j) {
    const rng = makeRng(`${plan.seed}/verge/${i}/${j}`), shrubs = [], rocks = [], count = TILE / CELL;
    for (let b = 0; b < count; b++) {
      for (let a = 0; a < count; a++) {
        const x = (i * TILE) + (a + rng()) * CELL, z = (j * TILE) + (b + rng()) * CELL, chance = rng(), what = rng(), size = rng(), turn = rng() * 6.2832, tint = rng(), rank = rng();
        if (chance > 0.62) continue;
        const { out, grows } = source.verge(x, z);
        if (!grows || out < NEAR || out > WIDE) continue;
        // They stand in groups, more of them towards the wood.
        const group = smooth((fbm(x / 15, z / 15, seed, 2) + 0.22) / 0.4), far = smooth((out - NEAR) / 11);
        if (what < 0.2) { if (chance < 0.05 + 0.28 * group) rocks.push([x, z, 0.12 + 0.5 * size ** 4 + 0.16 * size, turn, tint, 0.65 + 0.5 * rng(), rank]); }
        else if (chance < 0.6 * group * (0.22 + 0.78 * far) * grows) shrubs.push([x, z, (0.28 + 0.75 * size ** 1.6) * (0.5 + 0.5 * far), turn, tint, 0.75 + 0.45 * rng(), rank]);
      }
      yield;
    }
    for (const list of [shrubs, rocks]) for (const one of list) { one.push(source.ground(one[0], one[1])); }
    return { shrubs, rocks };
  }

  let asked = null, work = null, corner = { x: 0, z: 0 };
  function* survey(x, z) {
    const near = [], keep = new Set();
    for (let i = Math.floor((x - REACH) / TILE); i <= Math.floor((x + REACH) / TILE); i++) for (let j = Math.floor((z - REACH) / TILE); j <= Math.floor((z + REACH) / TILE); j++) {
      const d = Math.hypot(Math.max(i * TILE - x, 0, x - (i + 1) * TILE), Math.max(j * TILE - z, 0, z - (j + 1) * TILE));
      if (d < REACH) near.push({ i, j, d, key: `${i}/${j}` });
    }
    near.sort((a, b) => a.d - b.d);
    for (const { i, j, key } of near) { keep.add(key); if (!tiles.has(key)) { tiles.set(key, yield* sow(i, j)); yield; } }
    for (const key of [...tiles.keys()]) if (!keep.has(key)) tiles.delete(key);
    for (const [kind, name, sink] of [[bushes, 'shrubs', 0.04], [stones, 'rocks', 0.02]]) {
      let n = 0;
      for (const { key } of near) for (const [px, pz, size, turn, tint, flat, rank, y] of tiles.get(key)[name]) {
        if (n >= MOST) break;
        kind.put.array.set([px - x, y - sink, pz - z, size], n * 4);
        kind.like.array.set([turn, tint, flat, rank], n++ * 4);
      }
      kind.ready = n;
      yield;
    }
    // Both at once, or they would stand elsewhere for a frame
    for (const kind of [bushes, stones]) { kind.geometry.instanceCount = kind.ready; for (const list of [kind.put, kind.like]) { list.clearUpdateRanges(); list.addUpdateRange(0, Math.max(4, kind.ready * 4)); list.needsUpdate = true; } }
    corner = { x, z };
  }
  return {
    meshes: [bushes.mesh, stones.mesh], share,
    get waiting() { return work ? 1 : 0; },
    get counts() { return [bushes, stones].map(k => k.geometry.instanceCount); },
    work(x, z, enough) {
      if (!work && (!asked || Math.hypot(x - asked.x, z - asked.z) > AGAIN)) { asked = { x, z }; work = survey(x, z); }
      while (work) { if (work.next().done) work = null; if (enough()) return !work; }
      return true;
    },
    place(origin) { for (const { mesh } of [bushes, stones]) { mesh.position.set(corner.x - origin.x, 0, corner.z - origin.z); mesh.updateMatrixWorld(); } },
    dispose() { for (const { geometry, material } of [bushes, stones]) { geometry.dispose(); material.dispose(); } },
  };
}
