// Draws what roadThings.js puts along the roads, and says where the car can't go: through
// any of that, or through a tree, up a cliff or into water.

import { BufferAttribute, BufferGeometry, DoubleSide, DynamicDrawUsage, Group, InterleavedBuffer, InterleavedBufferAttribute, Mesh, Sphere, Vector3 } from 'three/webgpu';
import { Fn, abs, attribute, cameraPosition, cross, exp, float, fract, max, mix, modelWorldMatrix, normalize, positionWorld, pow, saturate, select, smoothstep, step, texture, varying, vec2, vec3, vec4 } from 'three/tsl';
import { at as onRoad } from '../../drive/tripPlaces.js';
import { falling, lin } from '../shading.js';
import { KIND, STRIDE } from './kit.js';
import { createObstacles } from './obstacles.js';
import { WIDE_LAYER } from './shadow.js';
import { createSigns } from './signs.js';
import { roofed, LONG, mouthOf, padAt, stretch, stretchesOf, survey, widest } from './roadThings.js';

const FAR = 1900, AGAIN = 40, SHADOWS = 170;
const HOLES = [[0, 7], [7, 7], [14, 8], [22, 14], [36, 18]]; // metres into a tunnel that the land is open from, and for how many

export function createRoadside({ shading, paint, detail, plan, land, source }) {
  const { day, noiseAt } = shading, signs = createSigns(), group = new Group();
  group.name = 'roadside';
  const placed = attribute('position', 'vec3'), facing = attribute('facing', 'vec3'), paintOf = varying(attribute('paint', 'vec4')), more = attribute('more', 'vec3'), spot = varying(more), kind = attribute('paint', 'vec4').w;
  // A wire is as wide as a pixel at least, across the way one looks at it.
  const at = modelWorldMatrix.mul(vec4(placed, 1)).xyz, far0 = at.distance(cameraPosition), position = placed.add(select(kind.equal(KIND.wire), vec3(0, more.x.mul(max(more.y, far0.mul(0.00045))), 0), vec3(0)));
  const shade = Fn(() => {
    const p = positionWorld, open = shading.openTo(p), to = cameraPosition.sub(p).toVar(), far = to.length().toVar(), view = to.div(far).toVar(), n = normalize(varying(facing)).toVar(), k = paintOf.w.add(0.5).floor().toVar();
    const is = (...names) => names.map(name => k.equal(KIND[name])).reduce((a, b) => a.or(b));
    const on = select(abs(n.y).greaterThan(0.7), p.xz, vec2(p.x.add(p.z), p.y)).toVar(), small = noiseAt(on, 4).toVar(), large = noiseAt(on, 32), rough = texture(detail.rock, on.div(8));
    const colour = paintOf.rgb.toVar(), old = small.g.mul(0.35).add(large.r.mul(0.35)).add(0.65);
    colour.mulAssign(select(is('sign', 'lamp', 'reflector'), 1, old));
    colour.mulAssign(select(is('concrete', 'lit'), rough.b.mul(0.45).add(0.75), 1));
    // Poured concrete: the joints of its forms, a grey bloom, and dark runs from the top down. spot: metres across, and below its top
    const fall = noiseAt(vec2(spot.x, spot.y.mul(0.05)), 8).g, forms = max(falling(0.012, 0.035, abs(fract(spot.y.div(1.5)).sub(0.5)).mul(1.5)), falling(0.012, 0.035, abs(fract(spot.x.div(3)).sub(0.5)).mul(3)));
    colour.mulAssign(select(is('portal'), rough.b.mul(0.35).add(0.8).mul(forms.mul(0.3).oneMinus()).mul(smoothstep(0.5, 0.75, fall).mul(falling(0.5, 6, spot.y)).mul(0.5).oneMinus()), 1));
    // Cut stone in courses
    const course = p.y.div(0.62), row = course.floor(), block = p.x.add(p.z).div(1.25).add(row.mul(0.37)), joint = max(falling(0.02, 0.06, fract(course)), falling(0.01, 0.03, fract(block)));
    colour.mulAssign(select(is('stone'), joint.mul(0.45).oneMinus().mul(fract(block.floor().mul(0.37).add(row.mul(0.61))).mul(0.3).add(0.8)).mul(rough.b.mul(0.5).add(0.7)), 1));
    colour.assign(select(is('turf'), paint.grass(p).mul(texture(detail.turf, p.xz.div(8)).b.mul(0.8).add(0.55)), colour));
    const sheet = texture(signs, spot.xy);
    colour.assign(select(is('sign'), sheet.rgb.mul(0.85), colour));

    const inside = is('tunnel'), sun = shading.sunOn(p, n, open).mul(select(inside, 0, 1)), lit = sun.add(shading.ambient(n, spot.z)).add(shading.lampsOn(p, n)).toVar();
    // Lamps along the top of a tunnel, one every 12 m; daylight gets in only at its ends
    const strip = shading.caveLight(spot.x).mul(exp(abs(spot.y.sub(4.6)).mul(-0.42)).mul(1.1).add(0.55));
    lit.addAssign(select(inside, strip, vec3(0)));
    // Its lining: panels six metres long, soot, and water that has run down the joints
    const seam = abs(fract(spot.x.div(6)).sub(0.5)).mul(6).toVar(), streak = noiseAt(vec2(spot.x, spot.y.mul(0.06)), 8).g, dirt = falling(0.2, 2.2, spot.y).mul(0.3).add(smoothstep(0.55, 0.85, streak).mul(0.1)).add(falling(0, 0.7, seam).mul(smoothstep(0.5, 0.8, streak)).mul(0.25));
    colour.mulAssign(select(inside, dirt.min(0.8).oneMinus().mul(falling(0.015, 0.04, seam).mul(0.45).oneMinus()).mul(rough.b.mul(0.25).add(0.85)), 1));
    // The light under a petrol station's roof
    lit.addAssign(select(is('lit'), vec3(1, 0.9, 0.74).mul(exp(spot.xy.mul(vec2(0.13, 0.085)).length().pow(2).negate())).mul(day.lamps).mul(0.9), vec3(0)));
    const out = colour.mul(lit).toVar(), mirror = normalize(view.negate().reflect(n)), slant = pow(saturate(view.dot(n)).oneMinus(), 5);
    const shine = shading.airColour(normalize(vec3(mirror.x, abs(mirror.y).add(0.05), mirror.z))).toVar();
    out.addAssign(select(is('metal'), shine.mul(slant.mul(0.5).add(0.16)).mul(open.mul(0.4).add(0.6)), vec3(0)));
    // Glass: the sky by day, a warm room at night
    const room = colour.mul(day.lamps.mul(1.5).add(0.02)).mul(smoothstep(-0.4, 0.9, spot.y).mul(0.6).add(0.4)).mul(spot.x.oneMinus()), pane = shine.mul(slant.mul(0.85).add(0.1)).add(room);
    out.assign(select(is('window'), pane, out));
    out.assign(select(is('strip'), colour.mul(5), out));
    out.assign(select(is('lamp'), colour.mul(day.lamps.mul(5).add(0.35)), out));
    // These send a lamp's light straight back to it.
    const back = shading.beamAt(p).mul(saturate(view.dot(n).mul(3)));
    out.addAssign(select(is('reflector'), colour.mul(back).mul(16), vec3(0)));
    out.addAssign(select(is('sign'), colour.mul(back).mul(0.55), vec3(0)));
    return out;
  });
  const material = shading.material('roadside', { position, side: DoubleSide, height: float(1), shade: () => shade() }), dark = Object.assign(shading.caster(position, float(1).greaterThan(0)), { side: DoubleSide });

  const live = new Map(), spare = [], known = new Map();
  // Room on the graphics card comes in sizes that double, and is used again.
  function fresh(points, count) {
    const size = n => 2 ** Math.ceil(Math.log2(Math.max(256, n))), wantP = size(points), wantI = size(count), n = spare.findIndex(s => s.points >= wantP && s.count >= wantI && s.points <= wantP * 4);
    if (n >= 0) return spare.splice(n, 1)[0];
    const buffer = new InterleavedBuffer(new Float32Array(wantP * STRIDE), STRIDE).setUsage(DynamicDrawUsage), geometry = new BufferGeometry(), index = new BufferAttribute(new Uint32Array(wantI), 1).setUsage(DynamicDrawUsage);
    [['position', 3, 0], ['facing', 3, 3], ['paint', 4, 6], ['more', 3, 10]].forEach(([name, size, from]) => geometry.setAttribute(name, new InterleavedBufferAttribute(buffer, size, from)));
    geometry.setIndex(index);
    geometry.boundingSphere = new Sphere(new Vector3(), 1);
    const mesh = new Mesh(geometry, material), shadow = new Mesh(geometry, dark);
    shadow.layers.set(WIDE_LAYER);
    group.add(mesh, shadow);
    return { points: wantP, count: wantI, buffer, index, geometry, mesh, shadow };
  }

  let asked = null, want = [], job = null, looking = null;
  function* look(x, z) {
    const near = [];
    for (const { id } of plan.plotsNear(x, z, FAR)) {
      if (!known.has(id)) {
        while (!plan.stepRoad(id)) yield;
        const road = plan.road(id), facts = yield* survey(road, land, source);
        known.set(id, { road, ...facts, stretches: stretchesOf(road) });
        yield;
      }
      for (const piece of known.get(id).stretches) { const d = Math.hypot(piece.x - x, piece.z - z); if (d < FAR + LONG) near.push({ piece, d }); }
    }
    if (known.size > 60) for (const key of [...known.keys()].slice(0, known.size - 45)) known.delete(key);
    near.sort((a, b) => a.d - b.d);
    const wanted = new Set(near.map(n => n.piece.key));
    for (const [key, have] of live) if (!wanted.has(key)) { have.mesh.visible = have.shadow.visible = false; have.solids = []; spare.push(have); live.delete(key); }
    want = near.filter(n => !live.has(n.piece.key) && job?.piece.key !== n.piece.key).map(n => n.piece);
  }

  const solidsNear = createObstacles(land, live);

  return {
    group, live, solidsNear,
    get waiting() { return want.length + (job || looking ? 1 : 0); },
    work(x, z, enough) {
      if (!looking && (!asked || Math.hypot(x - asked.x, z - asked.z) > AGAIN)) { asked = { x, z }; looking = look(x, z); }
      while (looking) { if (looking.next().done) looking = null; if (enough()) return false; }
      for (;;) {
        if (!job) {
          const piece = want.shift();
          if (!piece) return true;
          if (!known.has(piece.road.id)) continue;
          job = { piece, steps: stretch(piece, known.get(piece.road.id), land, plan.seed) };
        }
        const { done, value } = job.steps.next();
        if (done) {
          const { piece } = job, have = fresh(value.points.length / STRIDE, value.index.length);
          have.buffer.array.set(value.points);
          have.buffer.clearUpdateRanges();
          have.buffer.addUpdateRange(0, value.points.length);
          have.buffer.needsUpdate = true;
          have.index.array.set(value.index);
          have.index.clearUpdateRanges();
          have.index.addUpdateRange(0, value.index.length);
          have.index.needsUpdate = true;
          have.geometry.setDrawRange(0, value.index.length);
          have.geometry.boundingSphere.radius = 190 + (value.index.length ? value.high - value.low : 0);
          Object.assign(have, { piece, solids: value.solids });
          have.mesh.visible = value.index.length > 0;
          live.set(piece.key, have);
          job = null;
        }
        if (enough()) return false;
      }
    },
    place(origin, eye) {
      for (const { mesh, shadow, piece } of live.values()) {
        mesh.position.set(piece.x - origin.x, piece.y, piece.z - origin.z);
        shadow.position.copy(mesh.position);
        mesh.updateMatrixWorld();
        shadow.updateMatrixWorld();
        shadow.visible = mesh.visible && Math.hypot(mesh.position.x - eye.x, mesh.position.z - eye.y) < SHADOWS + LONG / 2;
      }
    },
    // Holes in the land where roads go into hills, for terrain.js: the nearest ones, in the drawn world
    mouths(origin, eye) {
      const list = [];
      for (const { road } of known.values()) for (const t of road.tunnels) {
        const half = mouthOf(widest(road, t)) + 0.15;
        // Short ones, one behind the other, as a tunnel may bend and climb
        for (const [end, way] of [[t.from, 1], [t.to, -1]]) for (const [into, after] of HOLES) {
          const p = onRoad(road, end + way * into), q = onRoad(road, end + way * (into + after)), x = p.x - origin.x, z = p.z - origin.z, dx = q.x - p.x, dz = q.z - p.z, far = Math.hypot(dx, dz);
          list.push({ x, z, sin: dx / far, cos: dz / far, half, top: Math.max(p.y, q.y) + 7.1, before: into ? 0.5 : 2, after, d: Math.hypot(x - eye.x, z - eye.y) });
        }
      }
      return list.filter(m => m.d < 2500).sort((a, b) => a.d - b.d);
    },
    // How dark a roof makes it there, 0 to 1, and how far along its road that is
    roofAt(x, z) {
      const { road, s, distance } = land.roadAt(x, z), ends = road.tunnels.map(t => Math.min(s - t.from, t.to - s)), into = Math.max(-1e3, ...ends);
      return { s, dark: distance > 12 ? 0 : into > -8 ? Math.min(1, Math.max(0, (into + 2) / 10)) : roofed(road, s) * 0.7, lit: distance < 12 && into > 0 };
    },
    // How high the level ground of a lay-by is there, or null
    padAt(x, z) {
      const near = land.roadAt(x, z), facts = known.get(near.road.id);
      return facts?.pads.length && near.distance < 45 ? padAt(near.road, facts.pads, near.s, near.left) : null;
    },
    dispose() { for (const { geometry } of [...live.values(), ...spare]) geometry.dispose(); material.dispose(); dark.dispose(); signs.dispose(); },
  };
}
