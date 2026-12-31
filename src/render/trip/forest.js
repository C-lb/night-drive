// Draws the trees: those close by with every bough, and all others as pictures of the same
// trees, made when the page loads, on cards that turn to the eye. Where they stand is in treePlaces.js.

import { BufferAttribute, BufferGeometry, Color, DoubleSide, DynamicDrawUsage, Frustum, Group, HalfFloatType, InstancedBufferAttribute, InstancedBufferGeometry, InstancedInterleavedBuffer, InterleavedBufferAttribute, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, NodeMaterial, OrthographicCamera, RenderTarget, Scene, Sphere, Vector2, Vector3 } from 'three/webgpu';
import { Discard, Fn, abs, attribute, cameraPosition, clamp, float, floor, fract, max, mix, modelWorldMatrix, normalize, positionLocal, positionWorld, pow, renderGroup, saturate, select, sin, smoothstep, step, texture, uniform, uniformArray, varying, vec2, vec3, vec4 } from 'three/tsl';
import { falling, lin } from '../shading.js';
import { WIDE_LAYER } from './shadow.js';
import { countFrom, KINDS, mostIn, plant, TILES, TREE } from './treePlaces.js';
import { growShapes, SHAPES, WIDE } from './trees.js';

const SWAP = [84, 112];   // metres between which pictures take over
const CLOSE = 700;        // trees with every bough at once, of each kind
const SIDES = 4;          // pictures of each kind, from as many sides
const CELL = { wide: 144, high: 512 };
const SHADOWS = 290;      // metres that tiles throw shadows within
const AGAIN = 20;

export function createForest({ renderer, shading, plan, source, look }) {
  const { u, grain, noiseAt } = shading, c = look.trees, shapes = growShapes(), group = new Group(), heights = uniformArray(SHAPES.map(s => s.height), 'float'), shared = value => uniform(value).setGroup(renderGroup);
  group.name = 'forest';
  const eyeAt = shared(new Vector2()), thin = shared(1);

  // ---- Needles, leaves and bark: what is cut out of a bough, and its colour ----
  const bough = varying(attribute('bough', 'vec4'));
  // A few in a hundred are dead: `tint` near 1
  const dead = tint => step(0.972, tint);
  const cut = Fn(([far, bare]) => {
    const at = bough.xy, leaves = step(1.5, bough.w), bark = abs(bough.w.sub(1)).lessThan(0.4).or(bough.w.greaterThan(2.8));
    const x = abs(at.x), v = at.y.sub(x.mul(0.8)), grown = noiseAt(at.add(at.y), 1.3).g.toVar(), twig = abs(fract(v.div(0.105).add(grown.mul(1.4))).sub(0.5)).mul(0.21);
    const needles = twig.add(x.mul(0.05)).add(grown.sub(0.5).mul(0.09)).add(noiseAt(at, 0.35).r.sub(0.5).mul(0.07)).sub(far.mul(0.0012));
    const green = max(falling(0.046, 0.066, needles).mul(bare.oneMinus()), falling(0.012, 0.03, x.add(bare.mul(0.006))));
    const leaf = smoothstep(0.4, 0.46, noiseAt(at, 0.55).g.mul(0.6).add(noiseAt(at, 1.7).r.mul(0.5)).add(far.mul(0.0008)).sub(bough.w.sub(2).mul(0.55)));
    return select(bark, 1, mix(green, leaf, leaves));
  });
  const tinted = tint => mix(mix(vec3(0.82, 0.86, 1.02), vec3(1.2, 1.1, 0.78), tint), vec3(2.6, 1.5, 1.7), dead(tint));
  const tone = Fn(([tint]) => {
    // Between two twigs one looks into the shade of the bough below.
    const between = abs(fract(bough.y.sub(abs(bough.x).mul(0.8)).div(0.105).add(noiseAt(bough.xy.add(bough.y), 1.3).g.mul(1.4))).sub(0.5)).mul(2), needle = noiseAt(bough.xy, 0.22).g;
    const old = noiseAt(bough.xy.add(tint.mul(7)), 0.7).toVar(), tip = smoothstep(0.35, 1, bough.z);
    const needles = mix(lin(c.dark), lin(c.needles), tip.mul(0.75).add(old.g.mul(0.35)).sub(0.1)).mul(between.mul(-0.7).add(1.2)).mul(needle.mul(0.8).add(0.6)), leaves = mix(lin(c.leavesDark), lin(c.leaves), old.g.mul(0.8).add(0.1));
    const bark = lin(c.bark).mul(old.g.add(0.5)).mul(smoothstep(2, 9, bough.y).mul(0.6).oneMinus()), pale = mix(lin(c.birch), lin(c.bark).mul(0.5), smoothstep(0.62, 0.72, noiseAt(vec2(bough.x.mul(0.2), bough.y), 0.8).g));
    return select(bough.w.greaterThan(2.8), pale, select(bough.w.greaterThan(1.5), leaves, select(bough.w.greaterThan(0.5), bark, needles))).mul(tinted(tint));
  });

  // ---- Their pictures ----
  const picture = name => {
    const target = new RenderTarget(CELL.wide * SIDES * KINDS, CELL.high, { type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter });
    Object.assign(target.texture, { name: 'output', anisotropy: 4 });
    return Object.assign(target, { name });
  };
  const colours = picture('trees'), leans = picture('how trees lean');
  function takePictures() {
    const scene = new Scene(), camera = new OrthographicCamera(-WIDE, WIDE * (SIDES * KINDS * 2 - 1), 1, 0, 0.1, 40), was = renderer.getClearColor(new Color()), alpha = renderer.getClearAlpha();
    camera.position.z = 20;
    const turned = varying(modelWorldMatrix.mul(vec4(attribute('normal', 'vec3'), 0)).xyz);
    const make = out => {
      const m = new NodeMaterial();
      Object.assign(m, { side: DoubleSide, lights: false, fog: false });
      m.outputNode = Fn(() => { Discard(cut(float(40), float(0)).lessThan(0.5)); return out(); })();
      return m;
    };
    const paints = [[colours, make(() => vec4(tone(float(0.5)), 1))], [leans, make(() => vec4(normalize(turned).mul(0.5).add(0.5), 1))]];
    const meshes = shapes.flatMap((geometry, kind) => Array.from({ length: SIDES }, (_, side) => {
      const mesh = new Mesh(geometry);
      mesh.position.x = (kind * SIDES + side) * 2 * WIDE;
      mesh.rotation.y = side / SIDES * 2 * Math.PI;
      mesh.scale.y = 1 / SHAPES[kind].height;
      mesh.frustumCulled = false;
      scene.add(mesh);
      return mesh;
    }));
    renderer.setMRT(null);
    renderer.setClearColor(0x000000, 0);
    for (const [target, material] of paints) {
      for (const mesh of meshes) mesh.material = material;
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      material.dispose();
    }
    renderer.setRenderTarget(null);
    renderer.setClearColor(was, alpha);
  }
  takePictures();

  // ---- Light on a tree ----
  // `inside`: how open to the sky a place is; `high`: 0 at the foot, 1 at the top
  const lit = Fn(([p, colour, n, inside, high, open]) => {
    const { day } = shading, turned = saturate(n.dot(day.light).mul(0.62).add(0.38)), deep = inside.mul(0.75).add(0.25).mul(mix(0.62, 1, smoothstep(0, 0.6, high))).toVar();
    const direct = day.power.mul(turned.mul(turned)).mul(open).mul(shading.shadowNear(p.add(day.light.mul(0.5)), n)).mul(deep);
    // Against the sun, needles at the rim let it through.
    const view = normalize(p.sub(cameraPosition)), through = pow(saturate(view.dot(day.light)), 5).mul(inside.mul(inside)).mul(0.9);
    return colour.mul(direct.mul(through.add(1.25)).add(shading.ambient(n, deep.mul(0.95).add(0.3)).mul(day.moonlit.mul(1.6).add(1))).add(shading.lampsOn(p, n)));
  });

  // ---- Close by ----
  const place = attribute('place', 'vec4'), kind = attribute('kind', 'vec4'); // x, y, z, size; kind, rank, turn, tint
  const sway = (p, at, high) => p.add(vec3(sin(u.time.mul(1.1).add(at.x)), 0, sin(u.time.mul(0.83).add(at.z))).mul(high.mul(high)).mul(0.00016));
  const close = shapes.map(shape => {
    const geometry = new InstancedBufferGeometry(), places = new InstancedBufferAttribute(new Float32Array(CLOSE * 4), 4), kinds = new InstancedBufferAttribute(new Float32Array(CLOSE * 4), 4);
    for (const name of ['position', 'normal', 'bough']) geometry.setAttribute(name, shape.getAttribute(name));
    geometry.setIndex(shape.index);
    geometry.setAttribute('place', places.setUsage(DynamicDrawUsage));
    geometry.setAttribute('kind', kinds.setUsage(DynamicDrawUsage));
    geometry.instanceCount = 0;
    return { geometry, places, kinds };
  });
  const cosine = kind.z.mul(6.2832).cos(), sine = kind.z.mul(6.2832).sin(), spin = v => vec3(v.x.mul(cosine).add(v.z.mul(sine)), v.y, v.z.mul(cosine).sub(v.x.mul(sine)));
  const facing = varying(spin(attribute('normal', 'vec3'))), gone = varying(smoothstep(SWAP[0], SWAP[1], place.xz.distance(eyeAt))), tint = varying(kind.w), up = varying(attribute('position', 'vec3').y.div(heights.element(kind.x.toInt())));
  // Hardly one of them stands quite upright.
  const lean = high => { const by = pow(fract(kind.y.mul(41.7)), 3).mul(0.09).mul(high), way = kind.w.mul(40); return vec3(way.sin().mul(by), 0, way.cos().mul(by)); };
  const standing = sway(spin(attribute('position', 'vec3')).mul(place.w).add(lean(attribute('position', 'vec3').y.mul(place.w))), place, attribute('position', 'vec3').y).add(place.xyz);
  const full = shading.material('trees close by', {
    position: standing, side: DoubleSide, height: float(1), shade: () => {
      const p = positionWorld, open = shading.openTo(p), far = cameraPosition.distance(p);
      Discard(gone.greaterThan(grain).or(cut(far, dead(tint)).lessThan(0.5)));
      return lit(p, tone(tint), normalize(facing), bough.z, up, open);
    },
  });
  for (const { geometry } of close) group.add(Object.assign(new Mesh(geometry, full), { name: 'trees close by', frustumCulled: false }));

  // ---- Further off ----
  const card = new BufferGeometry();
  card.setAttribute('position', new BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3));
  card.setIndex([0, 1, 2, 0, 2, 3]);
  const corner = attribute('position', 'vec3'), which = kind.x.mul(SIDES).add(floor(kind.z.mul(SIDES).min(SIDES - 0.01))), uvAt = varying(vec2(which.add(corner.x.mul(0.5).add(0.5)).div(SIDES * KINDS), corner.y.oneMinus()));
  function cards(name, sort, shadowOnly) {
    const { reach, full: whole, larger, from } = TILES[sort], at = modelWorldMatrix.mul(vec4(place.xyz, 1)).xyz, to = eyeAt.sub(at.xz), d = to.length();
    const last = float(reach).sub(pow(kind.y, 0.6).mul(reach - whole)).mul(thin), sun = shading.day.light.xz, toEye = shadowOnly ? sun.div(sun.length().max(0.01)) : to.div(d.max(0.1));
    let size = place.w.mul(smoothstep(60, reach, d).mul(larger).add(1)).mul(falling(0.86, 1, d.div(last)));
    if (from) size = size.mul(smoothstep(from[0], from[1], d.add(kind.y.mul(80))));
    const across = vec3(toEye.y, 0, toEye.x.negate()), position = place.xyz.add(across.mul(corner.x.mul(WIDE).mul(size))).add(vec3(0, corner.y.mul(heights.element(kind.x.toInt())).mul(size), 0)).add(lean(corner.y.mul(heights.element(kind.x.toInt())).mul(size)));
    if (shadowOnly) return shading.caster(position, texture(colours.texture, uvAt).a.greaterThan(0.45));
    const side = varying(across), here = from ? float(1) : varying(smoothstep(SWAP[0], SWAP[1], d)), tintAt = varying(kind.w), high = varying(corner.y);
    return shading.material(name, {
      position, side: DoubleSide, height: float(1), shade: () => {
        const p = positionWorld, open = shading.openTo(p), seen = texture(colours.texture, uvAt).toVar();
        Discard(seen.a.mul(dead(tintAt).mul(-0.6).add(1.25)).lessThan(grain.mul(0.75).add(0.2)).or(here.lessThan(grain)));
        const n = texture(leans.texture, uvAt).xyz.div(seen.a.max(0.05)).mul(2).sub(1).toVar(), front = vec3(side.z.negate(), 0, side.x);
        const nn = normalize(side.mul(n.x).add(vec3(0, n.y, 0)).add(front.mul(n.z))), colour = seen.rgb.div(seen.a.max(0.05)).mul(tinted(tintAt));
        // Boughs near the trunk lie deeper in the tree.
        return lit(p, colour, nn, clamp(n.z.mul(0.25).add(0.7), 0.3, 1), high, open);
      },
    });
  }
  const looks = { near: cards('trees', 'near'), far: cards('trees far off', 'far'), shadow: cards('tree shadows', 'near', true) };

  // ---- Tiles ----
  const live = new Map(), spare = { near: [], far: [] };
  function fresh(sort) {
    const geometry = new InstancedBufferGeometry(), room = new Float32Array(mostIn(sort) * TREE), buffer = new InstancedInterleavedBuffer(room, TREE).setUsage(DynamicDrawUsage), mesh = new Mesh(geometry, looks[sort]);
    geometry.setAttribute('position', card.getAttribute('position'));
    geometry.setIndex(card.index);
    geometry.setAttribute('place', new InterleavedBufferAttribute(buffer, 4, 0));
    geometry.setAttribute('kind', new InterleavedBufferAttribute(buffer, 4, 4));
    Object.assign(mesh, { name: 'trees', frustumCulled: false, visible: false });
    group.add(mesh);
    const shadow = sort === 'near' ? Object.assign(new Mesh(geometry, looks.shadow), { name: 'tree shadows', frustumCulled: false, visible: false }) : null;
    if (shadow) { shadow.layers.set(WIDE_LAYER); group.add(shadow); }
    return { sort, geometry, room, buffer, mesh, shadow };
  }
  const hideTile = tile => { tile.mesh.visible = false; if (tile.shadow) tile.shadow.visible = false; };
  let asked = null, want = [], job = null;
  function ask(x, z) {
    if (asked && Math.hypot(x - asked.x, z - asked.z) < AGAIN) return;
    asked = { x, z };
    want = [];
    const keep = new Set();
    for (const sort of ['near', 'far']) {
      const { size, reach, from } = TILES[sort], i0 = Math.floor((x - reach) / size), j0 = Math.floor((z - reach) / size), many = Math.ceil(2 * reach / size);
      for (let i = i0; i <= i0 + many; i++) for (let j = j0; j <= j0 + many; j++) {
        const [a, b, e, f] = [i * size - x, (i + 1) * size - x, j * size - z, (j + 1) * size - z], d = Math.hypot(Math.max(a, 0, -b), Math.max(e, 0, -f)), most = Math.hypot(Math.max(Math.abs(a), Math.abs(b)), Math.max(Math.abs(e), Math.abs(f)));
        if (d > reach || (from && most < from[0] - 80)) continue;
        const key = `${sort}/${i}/${j}`;
        keep.add(key);
        if (!live.has(key) && job?.next.key !== key) want.push({ key, sort, i, j, d: d * (sort === 'far' ? 0.5 : 1) });
      }
    }
    for (const [key, tile] of live) if (!keep.has(key)) { live.delete(key); hideTile(tile); spare[tile.sort].push(tile); }
    want.sort((a, b) => a.d - b.d);
  }

  const frustum = new Frustum(), seen = new Matrix4(), ball = new Sphere(), at = new Vector3();
  return {
    group, live, eyeAt, thin, pictures: { colours, leans },
    get waiting() { return want.length + (job ? 1 : 0); },
    get drawn() { let trees = 0; for (const t of live.values()) if (t.mesh.visible) trees += t.geometry.instanceCount; return { trees, close: close.reduce((n, k) => n + k.geometry.instanceCount, 0) }; },
    work(x, z, enough) {
      ask(x, z);
      for (;;) {
        if (!job) {
          const next = want.shift();
          if (!next) return true;
          const tile = spare[next.sort].pop() ?? fresh(next.sort);
          job = { next, tile, steps: plant(next.sort, next.i, next.j, plan.seed, source, tile.room) };
        }
        const { done, value } = job.steps.next();
        if (done) {
          const { next, tile } = job, { size } = TILES[next.sort];
          Object.assign(tile, value, { x: next.i * size, z: next.j * size, size, key: next.key });
          tile.buffer.clearUpdateRanges();
          if (value.count) { tile.buffer.addUpdateRange(0, value.count * TREE); tile.buffer.needsUpdate = true; }
          live.set(next.key, tile);
          job = null;
        }
        if (enough()) return false;
      }
    },
    // Which are drawn, for `camera`
    trim(camera, origin) {
      camera.updateMatrixWorld();
      frustum.setFromProjectionMatrix(seen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem);
      const ex = eyeAt.value.x, ez = eyeAt.value.y, counts = close.map(() => 0);
      for (const tile of live.values()) {
        const { mesh, shadow, geometry, x, z, size, sort } = tile, px = x - origin.x, pz = z - origin.z, d = Math.hypot(Math.max(px - ex, 0, ex - px - size), Math.max(pz - ez, 0, ez - pz - size));
        mesh.position.set(px, 0, pz);
        ball.center.set(px + size / 2, (tile.low + tile.high) / 2 + 12, pz + size / 2);
        ball.radius = Math.hypot(size * 0.7072, (tile.high - tile.low) / 2 + 16);
        const inside = tile.count > 0 && frustum.intersectsSphere(ball), throws = shadow && tile.count > 0 && d < SHADOWS, count = tile.count ? countFrom(sort, tile.ranks, tile.count, d / thin.value) : 0;
        geometry.instanceCount = count;
        mesh.visible = inside && count > 0;
        if (inside || throws) mesh.updateMatrixWorld();
        if (shadow) { shadow.visible = throws && count > 0; shadow.position.copy(mesh.position); if (throws) shadow.updateMatrixWorld(); }
        if (!inside || sort === 'far' || d > SWAP[1]) continue;
        for (let n = 0; n < tile.count; n++) {
          const o = n * TREE, tx = tile.room[o] + px, tz = tile.room[o + 2] + pz, far = (tx - ex) ** 2 + (tz - ez) ** 2;
          if (far > SWAP[1] ** 2) continue;
          const which = tile.room[o + 4], k = counts[which], y = tile.room[o + 1];
          if (k >= CLOSE || (far > 400 && !frustum.intersectsSphere(ball.set(at.set(tx, y + 11, tz), 14)))) continue;
          close[which].places.setXYZW(k, tx, y, tz, tile.room[o + 3]);
          close[which].kinds.setXYZW(k, which, tile.room[o + 5], tile.room[o + 6], tile.room[o + 7]);
          counts[which] = k + 1;
        }
      }
      close.forEach(({ geometry, places, kinds }, k) => {
        geometry.instanceCount = counts[k];
        group.children[k].visible = counts[k] > 0;
        for (const list of [places, kinds]) { list.clearUpdateRanges(); if (counts[k]) { list.addUpdateRange(0, counts[k] * 4); list.needsUpdate = true; } }
      });
    },
    // Trees near a place, as [x, y, z, size, kind], in the world: for what the car can hit
    near(x, z, reach) {
      const found = [], { size } = TILES.near;
      for (let i = Math.floor((x - reach) / size); i <= Math.floor((x + reach) / size); i++) for (let j = Math.floor((z - reach) / size); j <= Math.floor((z + reach) / size); j++) {
        const tile = live.get(`near/${i}/${j}`);
        if (!tile) continue;
        for (let n = 0; n < tile.count; n++) {
          const o = n * TREE, tx = tile.x + tile.room[o], tz = tile.z + tile.room[o + 2];
          if (Math.abs(tx - x) < reach && Math.abs(tz - z) < reach) found.push([tx, tile.room[o + 1], tz, tile.room[o + 3], tile.room[o + 4]]);
        }
      }
      return found;
    },
    dispose() {
      for (const t of [colours, leans]) t.dispose();
      for (const m of [full, ...Object.values(looks)]) m.dispose();
      for (const t of [...live.values(), ...spare.near, ...spare.far]) t.geometry.dispose();
    },
  };
}
