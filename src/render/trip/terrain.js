// The land as far as one can see. Which pieces, and the heights in them, come from
// landGrid.js; this keeps them on the graphics card and draws all of them in one go.
//
// Each piece's points lie in its own corner of one large texture. The grid that is
// drawn is the same for all, and looks its heights up there.

import { BufferAttribute, DataTexture, DynamicDrawUsage, FloatType, Frustum, Box3, InstancedBufferAttribute, InstancedBufferGeometry, Matrix4, Mesh, NearestFilter, NoColorSpace, RGBAFormat, Sphere, Vector2, Vector3, Vector4 } from 'three/webgpu';
import { Discard, Fn, If, Loop, abs, attribute, float, floor, int, ivec2, mix, positionWorld, renderGroup, smoothstep, textureLoad, uniform, uniformArray, varying, vec2, vec3 } from 'three/tsl';
import { CELLS, choose, growPiece, LEVELS, MORPH, ROW, PIECES, VALUES } from './landGrid.js';

const WIDE = 1024, COLUMNS = Math.floor(WIDE / ROW), ROWS = Math.ceil(PIECES / COLUMNS), SLOTS = COLUMNS * ROWS, HIGH = ROWS * ROW * 2;
const MOST = 400;     // pieces drawn at once
const AGAIN = 24;     // metres to go before asking anew which to draw
const MOUTHS = 10;    // ends of tunnels that the land can be open at
const WOODS = 0.98;   // cover and the valley's height share a number: four times the height, and up to this much on top

function gridGeometry() {
  const points = [], index = [], at = (a, b) => b * ROW + a;
  for (let b = 0; b < ROW; b++) for (let a = 0; a < ROW; a++) points.push(a, b, 0);
  // Cut from the lowest corner to the opposite one, as growPiece() takes it to be
  for (let b = 0; b < CELLS; b++) for (let a = 0; a < CELLS; a++) index.push(at(a, b), at(a + 1, b + 1), at(a + 1, b), at(a, b), at(a, b + 1), at(a + 1, b + 1));
  // An apron round the edge, for the hairlines between pieces of two sizes
  const edge = [];
  for (let n = 0; n < CELLS; n++) edge.push([n, 0]);
  for (let n = 0; n < CELLS; n++) edge.push([CELLS, n]);
  for (let n = CELLS; n > 0; n--) edge.push([n, CELLS]);
  for (let n = CELLS; n > 0; n--) edge.push([0, n]);
  const first = ROW * ROW;
  for (const [a, b] of edge) points.push(a, b, 1);
  edge.forEach(([a, b], n) => { const next = (n + 1) % edge.length, [c, d] = edge[next]; index.push(at(a, b), at(c, d), first + n, at(c, d), first + next, first + n); });
  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(points), 3));
  geometry.setIndex(index);
  geometry.boundingSphere = new Sphere(new Vector3(), Infinity);
  return geometry;
}

// source: as in growPiece(), and `valley`, (x, z) => metres
export function createTerrain({ renderer, shading, paint, source }) {
  const shared = value => uniform(value).setGroup(renderGroup);
  const heights = new DataTexture(new Float32Array(WIDE * HIGH * 4), WIDE, HIGH, RGBAFormat, FloatType);
  Object.assign(heights, { name: 'heights of the land', colorSpace: NoColorSpace, minFilter: NearestFilter, magFilter: NearestFilter, generateMipmaps: false, needsUpdate: true });
  renderer.initTexture(heights);
  heights.image.data = null;
  const { device } = renderer.backend, { texture: gpu } = renderer.backend.get(heights);

  const geometry = gridGeometry(), places = new InstancedBufferAttribute(new Float32Array(MOST * 4), 4), kinds = new InstancedBufferAttribute(new Float32Array(MOST * 4), 4);
  for (const list of [places, kinds]) list.setUsage(DynamicDrawUsage);
  geometry.setAttribute('place', places); // where it begins, metres across, and how far its apron hangs down
  geometry.setAttribute('kind', kinds);   // its corner of the texture, and the distances its points slide between
  geometry.instanceCount = 0;

  // ---- How it is drawn ----
  const eyeAt = shared(new Vector2()), corner = attribute('position', 'vec3'), place = attribute('place', 'vec4'), kind = attribute('kind', 'vec4');
  const look = varying(vec2(0)), extra = varying(vec3(0));
  const position = Fn(() => {
    const cell = ivec2(kind.xy).add(ivec2(corner.xy)), a = textureLoad(heights, cell, int(0)).toVar(), b = textureLoad(heights, cell.add(ivec2(0, ROW)), int(0)).toVar();
    const flat = place.xy.add(corner.xy.mul(place.z.div(CELLS))).toVar(), slide = smoothstep(kind.z, kind.w, flat.distance(eyeAt)).toVar();
    look.assign(mix(b.xy, b.zw, slide));
    const valley = floor(a.z.div(4));
    extra.assign(vec3(a.z.sub(valley.mul(4)), a.w, valley));
    return vec3(flat.x, mix(a.x, a.y, slide).sub(corner.z.mul(place.w)), flat.y);
  })();
  const mouths = uniformArray(Array.from({ length: MOUTHS }, () => new Vector4())), sizes = uniformArray(Array.from({ length: MOUTHS }, () => new Vector4())), mouthCount = uniform(0, 'int');
  const material = shading.material('land', {
    position, height: float(1),
    shade: () => {
      const p = positionWorld, open = shading.openTo(p);
      // Where a road goes into a hill
      Loop(mouthCount, ({ i }) => {
        const at = mouths.element(i), size = sizes.element(i), d = p.xz.sub(at.xy), into = d.dot(at.zw), aside = abs(d.x.mul(at.w).sub(d.y.mul(at.z)));
        If(into.greaterThan(size.z.negate()).and(into.lessThan(size.w)).and(aside.lessThan(size.x)).and(p.y.lessThan(size.y)), () => { Discard(); });
      });
      return paint(p, look, extra.x, extra.y, extra.z, open);
    },
  });
  const mesh = new Mesh(geometry, material);
  Object.assign(mesh, { name: 'land', renderOrder: 5, frustumCulled: false, matrixAutoUpdate: false });

  // ---- Which pieces there are ----
  const made = new Map(), free = Array.from({ length: SLOTS }, (_, n) => n), room = new Float32Array(ROW * ROW * 2 * 4);
  const packed = { ...source, trees: (x, z, y, cell) => 4 * Math.floor(source.valley(x, z, cell)) + Math.min(WOODS, source.trees(x, z, y, cell)) };
  let job = null, asked = null, list = { draw: [], want: [] }, count = 0, wrong = true;

  function put(piece, { points, low, high }) {
    const slot = free.pop(), sx = (slot % COLUMNS) * ROW, sy = Math.floor(slot / COLUMNS) * ROW * 2, half = ROW * ROW * 4;
    for (let n = 0; n < ROW * ROW; n++) for (let k = 0; k < 4; k++) { room[n * 4 + k] = points[n * VALUES + k]; room[half + n * 4 + k] = points[n * VALUES + 4 + k]; }
    device.queue.writeTexture({ texture: gpu, origin: [sx, sy] }, room, { bytesPerRow: ROW * 16, rowsPerImage: ROW * 2 }, [ROW, ROW * 2]);
    made.set(piece.key, { ...piece, slot, sx, sy, low, high, used: count });
  }
  // What hasn't been drawn for longest makes room.
  function makeRoom() {
    if (free.length) return true;
    let oldest = null;
    for (const p of made.values()) if (p.used < count && (!oldest || p.used < oldest.used)) oldest = p;
    if (!oldest) return false;
    made.delete(oldest.key);
    free.push(oldest.slot);
    return true;
  }
  function ask(x, z) {
    if (!wrong && asked && Math.hypot(x - asked.x, z - asked.z) < AGAIN) return;
    asked = { x, z };
    wrong = false;
    count++;
    list = choose(x, z, key => made.has(key));
    list.draw.sort((a, b) => a.d - b.d); // near ones first: what they hide is never worked out
    for (const p of list.draw) made.get(p.key).used = count;
    // A coarse piece is wanted again as soon as the car has moved on: keep those above what is drawn.
    for (const p of made.values()) if (p.used < count && p.level > 1 && Math.hypot(p.x + p.size / 2 - x, p.z + p.size / 2 - z) < LEVELS[p.level].range + p.size) p.used = count - 1;
  }

  const frustum = new Frustum(), box = new Box3(), seen = new Matrix4(), ball = new Sphere();
  function fill(origin, shows) {
    let n = 0;
    for (const { key } of list.draw) {
      const p = made.get(key);
      if (!p || n >= MOST) continue;
      const x = p.x - origin.x, z = p.z - origin.z, { range } = LEVELS[p.level], last = p.level === LEVELS.length - 1;
      box.min.set(x, p.low - p.size * 0.05, z);
      box.max.set(x + p.size, p.high, z + p.size);
      if (!shows(box)) continue;
      places.setXYZW(n, x, z, p.size, p.size * 0.04);
      kinds.setXYZW(n, p.sx, p.sy, last ? 1e6 : range * MORPH, last ? 2e6 : range);
      n++;
    }
    geometry.instanceCount = n;
    mesh.visible = n > 0;
    for (const buffer of [places, kinds]) { buffer.clearUpdateRanges(); buffer.addUpdateRange(0, Math.max(1, n) * 4); buffer.needsUpdate = true; }
  }
  return {
    mesh, made, eyeAt,
    get waiting() { return list.want.length; },
    // Makes missing pieces, nearest first, until `enough()`. True when there are none. `ready(piece)`: whether
    // what it is made from is there
    work(x, z, enough, ready = () => true) {
      ask(x, z);
      for (;;) {
        if (!job) {
          const next = list.want.find(p => !made.has(p.key) && ready(p));
          if (!next) { if (wrong) { ask(x, z); if (list.want.some(ready)) continue; } return list.want.length === 0; }
          job = { piece: next, steps: growPiece(next, packed) };
        }
        const { done, value } = job.steps.next();
        if (done) { if (makeRoom()) { put(job.piece, value); wrong = true; } job = null; }
        if (enough()) return false;
      }
    },
    // Fills in what `camera` sees. Call before each picture that is drawn.
    trim(camera, origin) {
      camera.updateMatrixWorld();
      frustum.setFromProjectionMatrix(seen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem);
      fill(origin, box => frustum.intersectsBox(box));
    },
    // The same for what is within some metres, whichever way one looks
    near(origin, reach) { ball.set(new Vector3(eyeAt.value.x, 0, eyeAt.value.y), reach); fill(origin, box => { box.min.y = -1; box.max.y = 1; return ball.intersectsBox(box); }); },
    // list: [{ x, z, sin, cos, half, top, before, after }], in the drawn world: into the hill is (sin, cos)
    setMouths(list) {
      mouthCount.value = Math.min(MOUTHS, list.length);
      list.slice(0, MOUTHS).forEach((m, n) => { mouths.array[n].set(m.x, m.z, m.sin, m.cos); sizes.array[n].set(m.half, m.top, m.before, m.after); });
    },
    dispose() { geometry.dispose(); material.dispose(); heights.dispose(); },
  };
}
