// Draws rivers and lakes: water that stone dust has made milky turquoise, with the
// mountains upside down in it (waterMirror.js).

import { BufferAttribute, BufferGeometry, DoubleSide, DynamicDrawUsage, Frustum, Group, Matrix4, Mesh, Sphere, Vector3 } from 'three/webgpu';
import { Fn, attribute, cameraPosition, exp, float, max, mix, normalize, positionWorld, pow, renderGroup, saturate, smoothstep, texture, uniform, varying, vec2, vec3, vec4 } from 'three/tsl';
import { GROUND_LAYER } from '../mirror.js';
import { falling, lin } from '../shading.js';
import { growWater, indexOf, roomFor, waterOf } from './waterPieces.js';

const FAR = 5200, AGAIN = 60;    // metres that water is drawn to, and to go before asking anew
const MIRRORED = 1500;           // metres within which water shows what is round it, and not only the sky

export function createWater({ shading, detail, plan, source, look, mirror }) {
  const { u, day, noiseAt } = shading, c = look.water, shared = value => uniform(value).setGroup(renderGroup);
  const level = shared(0), mirrored = shared(0), water = varying(attribute('water', 'vec4'));

  const shade = Fn(() => {
    const p = positionWorld, open = shading.openTo(p), to = cameraPosition.sub(p).toVar(), far = to.length().toVar(), view = to.div(far).toVar(), depth = water.x.max(0).toVar(), bank = water.y, flow = water.zw, pace = flow.length().toVar();
    // ---- Waves ----
    const slopeAt = (size, move) => texture(detail.turf, p.xz.add(move).div(size)).rg.sub(0.5), t = u.time;
    const wind = noiseAt(p.xz.add(t.mul(1.6)), 256).r, calm = smoothstep(0.35, 0.65, wind).mul(0.75).add(0.25);
    const small = slopeAt(4, vec2(t.mul(0.32), t.mul(-0.21)).sub(flow.mul(t))), middle = slopeAt(16, vec2(t.mul(-0.5), t.mul(0.38)).sub(flow.mul(t).mul(0.8))), large = slopeAt(64, vec2(t.mul(0.9), t.mul(0.7)));
    const lean = small.mul(0.1).mul(falling(20, 160, far)).add(middle.mul(0.13).mul(falling(80, 700, far))).add(large.mul(0.07)).mul(calm.add(pace.mul(0.35))).toVar();
    const n = normalize(vec3(lean.x.negate(), 1, lean.y.negate())).toVar();
    // ---- What it reflects ----
    const away = view.negate().reflect(n).toVar(), dir = normalize(vec3(away.x, away.y.max(0.015), away.z)).toVar();
    const on = u.mirrorView.mul(vec4(p, 1)).toVar(), at = on.xy.div(on.w).mul(vec2(0.5, -0.5)).add(0.5), moved = vec2(lean.x.mul(view.z).sub(lean.y.mul(view.x)), lean.x.mul(view.x).add(lean.y.mul(view.z)).abs().mul(-1.6)).mul(0.55);
    const inPicture = texture(mirror.texture, at.add(moved).clamp(0.002, 0.998)).level(calm.mul(1.1)).rgb, sky = shading.airColour(dir);
    const fits = mirrored.mul(falling(3, 9, p.y.sub(level).abs())).mul(falling(MIRRORED * 0.75, MIRRORED, far));
    const reflected = mix(sky, inPicture, fits), facing = saturate(view.dot(n)), share = pow(facing.oneMinus(), 5).mul(0.98).add(0.02).toVar();
    // ---- What it is itself ----
    const murk = exp(depth.mul(-0.55)).oneMinus().toVar(), deep = smoothstep(1.5, 14, depth.add(noiseAt(p.xz, 128).g.mul(3)));
    const body = mix(lin(c.bed), mix(lin(c.shallow), lin(c.deep), deep), murk), sun = day.power.mul(day.light.y).mul(open).mul(shading.shadowNear(p, vec3(0, 1, 0)));
    const lit = body.mul(sun.mul(0.8).add(shading.ambient(vec3(0, 1, 0))).add(shading.lampsOn(p, n).mul(0.3))).toVar();
    // White water where it runs fast and shallow
    const foam = smoothstep(0.62, 0.8, noiseAt(p.xz.sub(flow.mul(t)), 8).g.mul(0.6).add(noiseAt(p.xz.sub(flow.mul(t).mul(0.8)), 32).r.mul(0.5))).mul(smoothstep(0.9, 2.2, pace)).mul(0.5).add(falling(0.03, 0.16, depth).mul(0.18).mul(noiseAt(p.xz, 4).g));
    lit.assign(mix(lit, sun.add(shading.ambient(vec3(0, 1, 0))).mul(0.62), saturate(foam)));
    const half = normalize(view.add(day.light)), spread = mix(900, 140, smoothstep(30, 900, far)), glint = day.power.mul(open).mul(pow(max(n.dot(half), 0), spread)).mul(spread.mul(0.012)).mul(share.add(0.06));
    return mix(lit, reflected, share).add(glint);
  });
  const material = shading.material('water', { shade: () => shade(), side: DoubleSide, height: float(0) });

  const index = new BufferAttribute(new Uint16Array(indexOf()), 1), group = new Group(), live = new Map(), spare = [], lists = new Map();
  group.name = 'water';
  function fresh() {
    const geometry = new BufferGeometry(), room = roomFor(), mesh = new Mesh(geometry, material);
    geometry.setAttribute('position', new BufferAttribute(room.place, 3).setUsage(DynamicDrawUsage));
    geometry.setAttribute('water', new BufferAttribute(room.water, 4).setUsage(DynamicDrawUsage));
    geometry.setIndex(index);
    geometry.boundingSphere = new Sphere(new Vector3(), 1);
    mesh.name = 'water';
    mesh.layers.set(GROUND_LAYER);
    group.add(mesh);
    return { mesh, room, geometry };
  }
  spare.push(fresh()); // so that there is water to draw in the first frame, wherever that is
  let asked = null, want = [], job = null, looking = null;
  function* survey(x, z) {
    const near = [];
    for (const { id } of plan.plotsNear(x, z, FAR)) {
      if (!lists.has(id)) {
        while (!plan.stepRoad(id)) yield;
        lists.set(id, waterOf(plan.road(id)));
        yield;
      }
      for (const piece of lists.get(id)) { const d = Math.hypot(piece.x - x, piece.z - z) - piece.reach; if (d < FAR) near.push({ piece, d }); }
    }
    if (lists.size > 200) for (const key of [...lists.keys()].slice(0, lists.size - 150)) lists.delete(key);
    near.sort((a, b) => a.d - b.d);
    const wanted = new Set(near.map(n => n.piece.key));
    for (const [key, have] of live) if (!wanted.has(key)) { have.mesh.visible = false; spare.push(have); live.delete(key); }
    want = near.filter(n => !live.has(n.piece.key) && job?.piece.key !== n.piece.key).map(n => n.piece);
  }
  const frustum = new Frustum(), seen = new Matrix4(), ball = new Sphere();
  return {
    group, live, material,
    get waiting() { return want.length + (looking || job ? 1 : 0); },
    work(x, z, enough) {
      if (!looking && (!asked || Math.hypot(x - asked.x, z - asked.z) > AGAIN)) { asked = { x, z }; looking = survey(x, z); }
      while (looking) { if (looking.next().done) looking = null; if (enough()) return false; }
      for (;;) {
        if (!job) {
          const piece = want.shift();
          if (!piece) return true;
          const have = spare.pop() ?? fresh();
          job = { piece, have, steps: growWater(piece, (px, pz) => source.ground(px, pz), have.room) };
        }
        if (job.steps.next().done) {
          const { piece, have } = job;
          for (const a of Object.values(have.geometry.attributes)) a.needsUpdate = true;
          have.geometry.boundingSphere.radius = piece.reach + 5;
          have.piece = piece;
          have.mesh.visible = true;
          live.set(piece.key, have);
          job = null;
        }
        if (enough()) return false;
      }
    },
    // Puts the pieces where they are drawn, and tells the mirror which water it's for: the nearest that `camera` sees
    place(origin, camera) {
      camera.updateMatrixWorld();
      frustum.setFromProjectionMatrix(seen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem);
      let best = MIRRORED, found = null;
      for (const { mesh, piece } of live.values()) {
        mesh.position.set(piece.x - origin.x, piece.y, piece.z - origin.z);
        mesh.updateMatrixWorld();
        const d = Math.max(0, Math.hypot(mesh.position.x - camera.position.x, mesh.position.z - camera.position.z) - piece.reach) + 150 / (1 + piece.half / 20);
        if (d < best && frustum.intersectsSphere(ball.set(mesh.position, piece.reach))) { best = d; found = piece.y; }
      }
      mirror.level = found;
      level.value = found ?? 0;
      mirrored.value = found === null ? 0 : 1;
    },
    dispose() { for (const { geometry } of [...live.values(), ...spare]) geometry.dispose(); material.dispose(); },
  };
}
