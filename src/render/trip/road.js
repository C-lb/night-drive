// Draws the road: worn asphalt with its cracks and lines, gravel at the edges, and the
// banks beside it, which look like the rest of the land (landMaterial.js).

import { BufferAttribute, BufferGeometry, DoubleSide, DynamicDrawUsage, Group, Mesh, Sphere, Vector3 } from 'three/webgpu';
import { Fn, If, abs, attribute, cameraPosition, exp, float, fract, max, min, mix, normalize, positionWorld, saturate, smoothstep, step, texture, varying, vec2, vec3 } from 'three/tsl';
import { GROUND_LAYER } from '../mirror.js';
import { falling, hash1, lin } from '../shading.js';
import { DAYLIGHT } from './roadThings.js';
import { growRoad, indexOf, piecesOf, piecesOver, roomFor } from './roadPieces.js';

export const FAR = 2700; // metres that the road is drawn to
const AGAIN = 40;       // metres to go before asking anew which pieces there should be
const PIECE_HALF = 105; // metres from a piece's middle to its corners

export function createRoads({ shading, paint, detail, plan, source, look }) {
  const { noiseAt, sunOn, ambient, lampsOn, beamAt, seenAlong } = shading, c = look.road;
  const lie = varying(attribute('lie', 'vec4')), others = varying(attribute('others', 'vec2')), land = varying(attribute('land', 'vec3')), slope = varying(attribute('slope', 'vec2'));
  const { lane, shoulder } = plan.landscapes.find(l => l.id === plan.landscape).road;

  const line = (d, half, soft) => falling(half, half.add(soft), abs(d));
  const shade = Fn(() => {
    const p = positionWorld, open = shading.openTo(p), eye = cameraPosition.sub(p).toVar(), far = eye.length().toVar(), view = eye.div(far).toVar();
    const half = mix(lie.w, lie.z, step(0, lie.x)).toVar(), d0 = abs(lie.x).toVar(), d1 = abs(others.x), d2 = abs(others.y), plainHalf = lane + shoulder;
    const over = min(d0.sub(half), min(d1.sub(plainHalf), d2.sub(plainHalf))).toVar(); // metres outside the road
    const small = noiseAt(p.xz, 4).toVar(), middle = noiseAt(p.xz, 32).toVar(), large = noiseAt(p.xz, 256).toVar();
    const ground = vec3(0).toVar(), colour = vec3(0).toVar();
    // Daylight gets some way into a tunnel.
    const roof = saturate(land.x.negate()).toVar(), under = step(0.95, roof), day = exp(land.y.max(0).div(-DAYLIGHT)), shut = mix(roof.mul(0.95), day.mul(0.9).oneMinus(), under).toVar(), bound = over.add(small.g.sub(0.5).mul(0.7)).add(middle.g.sub(0.5).mul(0.7)).toVar();
    bound.assign(mix(bound, min(bound, 0), step(0.95, roof)));
    If(bound.greaterThan(0.25), () => { ground.assign(paint(p, slope, land.x, land.y, land.z, open)); });
    If(bound.lessThan(1.3), () => {
      const n = normalize(vec3(slope.x.negate(), 1, slope.y.negate())).toVar(), near = falling(18, 70, far).toVar();
      // ---- Asphalt ----
      const stones = texture(detail.turf, p.xz.div(1)).toVar(), rough = texture(detail.rock, p.xz.div(8)).toVar(), across = min(d0, min(d1, d2)).toVar();
      const into = abs(across.sub(lane / 2)), rut = falling(0.12, 0.5, abs(into.sub(0.78))).mul(step(across, lane)), oil = falling(0, 0.55, into);
      const tone = mix(lin(c.asphaltDark), lin(c.asphalt), saturate(large.r.mul(0.6).add(middle.r.mul(0.5)).add(small.g.mul(0.12)).sub(0.08))).toVar();
      tone.mulAssign(rut.mul(0.13).oneMinus().sub(oil.mul(0.1)));
      const chips = texture(detail.gravel, p.xz).a;
      tone.mulAssign(chips.sub(0.5).mul(0.5).mul(falling(5, 26, far)).add(1));
      tone.mulAssign(stones.a.mul(0.7).add(stones.b.mul(0.5)).add(0.4).sub(1).mul(near).add(1));
      // Tar run into the cracks: some along the road, some across it
      const wander = noiseAt(vec2(lie.y.mul(0.35), 3), 16).g.sub(0.5).mul(0.35), sway = noiseAt(vec2(lie.x, lie.y.mul(0.05)), 8).g.sub(0.5).mul(0.7);
      const block = lie.y.div(41).floor(), there = hash1(block.add(3.1)), cut = lie.y.sub(block.add(there.mul(0.6).add(0.2)).mul(41)).add(sway), wide0 = small.g.mul(0.012).add(0.004);
      const along = d => line(lie.x.sub(d).add(wander), wide0, far.mul(0.0009).add(0.006)).mul(smoothstep(0.55, 0.6, noiseAt(vec2(lie.y, d * 9), 256).g));
      const crack = max(max(along(lane * 0.94), along(-lane * 0.5)), line(cut, wide0, far.mul(0.003).add(0.006)).mul(step(0.6, there)).mul(step(lie.x.mul(there.sub(0.8).sign()), 0.2))).mul(step(90, others.x));
      tone.assign(mix(tone, vec3(0.017), crack.mul(0.7).mul(falling(60, 200, far))));
      // ---- Lines ----
      const wide = far.mul(0.0011), worn = smoothstep(0.16, 0.42, rough.b.mul(0.5).add(small.g.mul(0.55)).add(middle.g.mul(0.2))).mul(0.6).add(0.4).toVar();
      const inside = [d0.lessThan(half.sub(shoulder + 0.12)), d1.lessThan(plainHalf - shoulder - 0.12), d2.lessThan(plainHalf - shoulder - 0.12)], ds = [d0, d1, d2];
      const white = float(0).toVar(), yellow = float(0).toVar();
      for (const k of [0, 1, 2]) {
        const [a, b] = [0, 1, 2].filter(j => j !== k), h = k ? float(plainHalf) : half, edge = line(ds[k].sub(h.sub(shoulder)), float(0.055), wide.add(0.015)), centre = line(ds[k].sub(0.11), float(0.05), wide.add(0.015));
        const free = [a, b].reduce((all, j) => all.mul(inside[j].and(abs(ds[j].sub(ds[k])).greaterThan(0.25)).select(0, 1)), float(1));
        white.assign(max(white, edge.mul(free)));
        yellow.assign(max(yellow, centre.mul(free)));
      }
      const two = smoothstep(lane * 1.5, lane * 1.6, half.sub(shoulder)), dash = step(fract(lie.y.div(9)), 0.36);
      white.assign(max(white, line(d0.sub(lane), float(0.055), wide.add(0.015)).mul(two).mul(dash)));
      const marks = max(white, yellow).mul(worn).toVar(), marking = mix(lin(c.white), lin(c.yellow), step(white, yellow)).mul(0.9).toVar();
      const surface = mix(tone, marking, marks).toVar();
      // Gravel, creeping onto the edge
      const pebbles = texture(detail.gravel, p.xz.div(2)).toVar(), gravel = mix(lin(c.gravel), lin(c.gravelDark), pebbles.a.mul(0.8).add(small.g.mul(0.4)).sub(0.1).clamp()).mul(pebbles.b.mul(0.65).add(0.5)).toVar();
      const edgeOf = over.add(shoulder * 0.45).add(small.g.sub(0.5).mul(0.35)).add(middle.r.sub(0.5).mul(0.4)), loose = smoothstep(-0.12, 0.16, edgeOf).mul(step(roof, 0.95)).toVar();
      surface.assign(mix(surface, gravel, loose));
      const bump = stones.rg.sub(0.5).mul(0.35).mul(near).add(pebbles.rg.sub(0.5).mul(1.1).mul(loose).mul(falling(12, 60, far))), nn = normalize(n.sub(vec3(bump.x, 0, bump.y))).toVar();
      const soft = ambient(nn).toVar(), grey = soft.dot(vec3(0.3, 0.55, 0.15)); // a road's own warm grey takes some of the blue out of the shade
      const lit = sunOn(p, nn, open).add(mix(soft, vec3(grey), 0.42).mul(shading.underCar(p)).mul(shut.oneMinus())).add(shading.caveLight(lie.y).mul(under).mul(shut).mul(shading.underCar(p))).add(lampsOn(p, nn)).toVar();
      colour.assign(surface.mul(lit).mul(shading.underTyres(p)));
      // Glass beads in the paint send a lamp's light back to it.
      colour.addAssign(marking.mul(marks).mul(loose.oneMinus()).mul(beamAt(p)).mul(0.16));
      // At a slant even dry asphalt shines a little, most of all towards the sun.
      const slant = view.y.max(0).oneMinus().pow(6).toVar(), away = vec3(view.x.negate(), view.y, view.z.negate());
      colour.addAssign(seenAlong(p, normalize(away.add(vec3(0, 0.12, 0)))).mul(slant).mul(0.16).mul(shut.oneMinus()).mul(loose.oneMinus().mul(0.8).add(0.2)));
      const half2 = normalize(view.add(shading.day.light)), shine = half2.y.max(0).pow(28).mul(0.05).mul(slant.mul(3).add(0.4));
      colour.addAssign(shading.day.power.mul(shine).mul(open).mul(shading.shadowNear(p, n)).mul(rut.mul(0.8).add(0.5)).mul(loose.oneMinus()));
    });
    return mix(colour, ground, smoothstep(0.35, 1.2, bound));
  });
  const material = shading.material('road', { shade: () => shade(), side: DoubleSide, height: float(0) });

  const index = new BufferAttribute(new Uint16Array(indexOf()), 1), group = new Group(), live = new Map(), spare = [];
  group.name = 'roads';
  function fresh() {
    const geometry = new BufferGeometry(), room = roomFor(), sizes = { place: 3, lie: 4, others: 2, land: 3, slope: 2 };
    for (const [name, size] of Object.entries(sizes)) geometry.setAttribute(name === 'place' ? 'position' : name, new BufferAttribute(room[name], size).setUsage(DynamicDrawUsage));
    geometry.setIndex(index);
    geometry.boundingSphere = new Sphere(new Vector3(), 1);
    const mesh = new Mesh(geometry, material);
    mesh.name = 'road';
    mesh.layers.set(GROUND_LAYER);
    group.add(mesh);
    return { mesh, room, geometry };
  }

  let asked = null, want = [], job = null;
  const lists = new Map();
  function* survey(x, z) {
    const found = [], seen = new Set();
    for (const { id } of plan.plotsNear(x, z, FAR)) {
      if (!lists.has(id)) {
        while (!plan.stepRoad(id)) yield;
        lists.set(id, piecesOf(plan.road(id)));
        yield;
      }
      const list = lists.get(id);
      found.push(...list);
      for (const end of [list[0].road.from, list[0].road.to]) {
        if (seen.has(end)) continue;
        seen.add(end);
        if (!lists.has(`over ${end}`)) lists.set(`over ${end}`, piecesOver(plan.junction(end), { road: { lane, shoulder } }));
        found.push(...lists.get(`over ${end}`));
      }
      yield;
    }
    if (lists.size > 200) for (const key of [...lists.keys()].slice(0, lists.size - 150)) lists.delete(key);
    const near = [];
    for (const piece of found) { const d = Math.hypot(piece.x - x, piece.z - z); if (d < FAR) near.push({ piece, d }); }
    near.sort((a, b) => a.d - b.d);
    const wanted = new Set(near.map(n => n.piece.key));
    for (const [key, have] of live) if (!wanted.has(key)) { have.mesh.visible = false; spare.push(have); live.delete(key); }
    want = near.filter(n => !live.has(n.piece.key)).map(n => n.piece);
  }
  let looking = null;
  return {
    group, live, material,
    get waiting() { return want.length + (looking ? 1 : 0); },
    work(x, z, enough, ready = () => true) {
      if (!looking && (!asked || Math.hypot(x - asked.x, z - asked.z) > AGAIN)) { asked = { x, z }; looking = survey(x, z); }
      while (looking && !job) { if (looking.next().done) looking = null; if (enough()) return false; }
      for (;;) {
        if (!job) {
          const at = want.findIndex(p => ready(p));
          if (at < 0) return want.length === 0 && !looking;
          const [piece] = want.splice(at, 1), have = spare.pop() ?? fresh();
          job = { piece, have, steps: growRoad(piece, source, have.room) };
        }
        const { done, value } = job.steps.next();
        if (done) {
          const { piece, have } = job, high = (value.high - value.low) / 2;
          for (const a of Object.values(have.geometry.attributes)) a.needsUpdate = true;
          have.geometry.boundingSphere.radius = Math.hypot(PIECE_HALF, high + 5);
          Object.assign(have, { piece });
          have.mesh.visible = true;
          live.set(piece.key, have);
          job = null;
        }
        if (enough()) return false;
      }
    },
    place(origin) { for (const { mesh, piece } of live.values()) { mesh.position.set(piece.x - origin.x, piece.y, piece.z - origin.z); mesh.updateMatrixWorld(); } },
    dispose() { for (const { geometry } of [...live.values(), ...spare]) geometry.dispose(); material.dispose(); },
  };
}
