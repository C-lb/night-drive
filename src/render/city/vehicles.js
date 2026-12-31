// The other cars: parked ones, and any that drive. Their shapes are in vehicleShapes.js.
// There are two lists for each kind, one for cars near the eye and one with fewer corners
// for the rest, and one material for all.

import { DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, Vector3 } from 'three/webgpu';
import { Discard, Fn, If, abs, attribute, cameraPosition, dFdx, dFdy, float, floor, fract, max, mix, mod, normalize, positionWorld, reflect, saturate, select, sign, smoothstep, step, texture, uniform, varying, vec2, vec3 } from 'three/tsl';
import { indexed } from '../carShapes.js';
import { falling, flat, leaning, lin, toLinear, turn } from '../shading.js';
import { plateOf } from '../plates.js';
import { nameIn, paintMarks, plateIn, signIn } from './vehicleMarks.js';
import { PART, shapeOf } from './vehicleShapes.js';

export { PART, shapeOf };

const NEAR = 34, CHANGE = 4; // metres. Over the last few the two sorts are drawn together, grain by grain.
const FAR = 0.25;            // added to the parts of the simpler sort, to tell it by
const BLINK = 8;              // steeper than any road
const LIGHT = new Set(['kei', 'keivan', 'keitruck']), LIGHT_PLATE = 4; // and to the marks on their plates
const PLATE_KINDS = 14, NAME_KINDS = 6, EACH = PLATE_KINDS * NAME_KINDS; // what fits in a byte with three sorts of lights. The red car's plate is left out.

const bytes = colour => [colour >> 16 & 255, colour >> 8 & 255, colour & 255];

// livery: {paints, coats by kind: [{paint, roof, name}]}, from the look. name counts from 1.
export function createVehicles(shading, livery, { room = 260 } = {}) {
  const { lightOn, seenByCar, grain, look, u } = shading, a = attribute('a', 'vec4'), dress = attribute('dress', 'vec4'), lid = attribute('lid', 'vec4'), local = attribute('position', 'vec3'), facing = attribute('normal', 'vec3'), third = attribute('mark', 'vec3');
  // lean: up to the left and ahead, then metres gone ahead and radians turned since the last frame.
  // BLINK is added to the first while the left indicator is lit, and taken off for the right one.
  const lean = attribute('lean', 'vec4'), blink = lean.x.div(BLINK).round(), stood = leaning(local, vec2(lean.x.sub(blink.mul(BLINK)), lean.y)), place = turn(stood, a.w, float(0)).add(a.xyz), was = turn(stood, a.w.sub(lean.w), float(0)).add(a.xyz).sub(vec3(a.w.sin(), 0, a.w.cos()).mul(lean.z));
  const marks = paintMarks(look), part = flat(third.z), mark = varying(third.xy);

  const eyeAt = uniform(new Vector3()), changed = flat(smoothstep(NEAR - CHANGE, NEAR, a.xz.sub(eyeAt.xz).length()).mul(eyeAt.y)); // y is 1 if there is an eye
  const { firm, light } = plateOf(look), blank = lin(plateOf(look).back);

  const shade = Fn(() => {
    const simple = step(FAR / 2, fract(part));
    Discard(mix(changed.sub(grain), grain.sub(changed), simple).greaterThan(0));
    const p = positionWorld, n = normalize(varying(turn(facing, a.w, float(0)))).toVar(), view = normalize(p.sub(cameraPosition)).toVar(), at = varying(local), is = k => abs(part.sub(k)).lessThan(0.5);
    const paint = flat(toLinear(mix(dress.xyz, lid.xyz, step(0.5, abs(third.z.sub(PART.roof))).mul(step(0.5, abs(third.z.sub(PART.boxArt)))).oneMinus()))), bits = flat(floor(dress.w.mul(255).add(0.5))), lights = floor(bits.add(0.5).div(EACH)), name = mod(floor(bits.add(0.5).div(PLATE_KINDS)), NAME_KINDS), number = mod(bits, PLATE_KINDS).add(1);
    const lit = lightOn(p, n).mul(smoothstep(0.05, 0.8, at.y).mul(0.75).add(0.25)).toVar(), along = reflect(view, n), edge = saturate(view.dot(n).negate()).oneMinus().pow(5).toVar();
    // Far from the car there's only a smooth glow to reflect, so there is a little less of it.
    const away = smoothstep(16, 34, p.sub(u.carAt).length());
    const seen = seenByCar(p, along, select(is(PART.glass), 0.6, 1.4)).mul(mix(0.3, 1, smoothstep(-0.7, -0.05, along.y))).toVar(), coat = edge.mul(mix(0.8, 0.6, away)).add(0.055).toVar();
    const small = max(dFdx(mark).length(), dFdy(mark).length()).toVar(); // how much of a mark one pixel spans
    const colour = paint.mul(lit.mul(0.6)).mul(coat.oneMinus()).add(seen.mul(coat)).toVar();
    If(is(PART.glass), () => {
      // Behind it the front seats and whoever drives, dark against what comes in beyond them
      const eye = varying(turn(cameraPosition.sub(a.xyz), a.w.negate(), float(0)).sub(local)), to = normalize(eye).negate(), deep = float(0.1).sub(at.z).div(select(abs(to.z).lessThan(0.05), 0.05, to.z)), q = at.add(to.mul(saturate(deep).mul(1.6)));
      const seat = falling(0.17, 0.22, abs(abs(q.x).sub(0.36))).mul(falling(0.12, 0.2, q.y.sub(1.0))), through = falling(0.5, 0.9, abs(q.x)).mul(seat.oneMinus());
      colour.assign(vec3(0.004, 0.0045, 0.006).add(lit.mul(0.006)).add(seenByCar(p, to, 4).mul(through).mul(0.04)).add(seen.mul(edge.mul(0.85).add(0.075))));
    });
    If(is(PART.dark), () => {
      const slot = step(0.5, mark.x).mul(smoothstep(0.04, 0.12, abs(flat(lean.z)))); // in a wheel that turns, too fast to see
      colour.assign(mix(vec3(0.02).mul(lit).add(seen.mul(edge.mul(0.3).add(0.02))), vec3(0.24, 0.245, 0.255).mul(lit).add(seen.mul(0.16)), slot.mul(0.8)));
    });
    If(is(PART.tyre), () => { colour.assign(vec3(0.035).mul(lit).add(seen.mul(edge.mul(0.1)))); });
    If(is(PART.rim), () => { colour.assign(vec3(0.24, 0.245, 0.255).mul(lit).add(seen.mul(0.16))); });
    If(is(PART.art).or(is(PART.boxArt)), () => { const ink = texture(marks, nameIn(mark, name.sub(1).max(0))), there = ink.a.mul(step(0.5, name)); colour.assign(mix(paint, ink.rgb, there).mul(lit.mul(0.6)).mul(coat.oneMinus()).add(seen.mul(coat))); });
    If(is(PART.plate), () => {
      const small = step(LIGHT_PLATE - 0.5, mark.x), at = vec2(mark.x.sub(small.mul(LIGHT_PLATE)), mark.y), face = texture(marks, plateIn(at, number)).rgb.toVar(), ink = saturate(face.r.div(blank.r)).oneMinus();
      if (light) face.assign(mix(face, mix(lin(light.back), lin(light.ink), ink), small));
      if (firm) face.assign(mix(face, mix(lin(firm.back), lin(firm.ink), ink), step(0.5, name).mul(small.oneMinus())));
      colour.assign(face.mul(lit.mul(0.8).add(vec3(0.3, 0.28, 0.24).mul(step(0.5, lights)).mul(step(at.x, 1.5)))).add(seen.mul(edge.mul(0.5).add(0.02))));
    });
    If(is(PART.sign), () => { colour.assign(texture(marks, signIn(mark)).rgb.mul(step(0.5, lights).mul(2.4).add(lit.mul(0.6))).add(seen.mul(coat))); });
    // Lamps. marks run from the outer edge inwards, and up.
    const blinking = step(0.5, flat(blink).mul(sign(at.x))).toVar();
    If(is(PART.front), () => {
      const amber = step(mark.x, 0.17), bowl = vec2(mark.x.sub(0.56).mul(1.7), mark.y.sub(0.5)).length(), ribs = mix(step(0.5, fract(mark.x.mul(16))).mul(0.3).add(0.75), float(0.9), smoothstep(0.02, 0.05, small));
      const lens = mix(vec3(0.3).mul(mix(1, 0.45, falling(0.4, 0.46, bowl))), vec3(0.34, 0.1, 0.006), amber).mul(ribs).mul(lit.add(seen.mul(0.5))), on = step(0.5, lights);
      colour.assign(lens.add(lin(0xfff0dc).mul(on).mul(amber.oneMinus()).mul(falling(0.12, 0.42, bowl).mul(15).add(0.8))).add(vec3(1, 0.26, 0.006).mul(amber).mul(on.mul(0.1).add(blinking.mul(ribs).mul(4)))).add(seen.mul(coat)));
    });
    If(is(PART.back), () => {
      const red = step(0.46, mark.y), amber = step(mark.x, 0.6).mul(red.oneMinus()), white = red.add(amber).oneMinus(), frame = smoothstep(0.02, 0.05, abs(mark.y.sub(0.46))).mul(smoothstep(0.02, 0.05, abs(mark.x.sub(0.6)).add(red)));
      const cell = fract(mark.mul(vec2(9, 7))).sub(0.5).length(), dots = mix(falling(0.2, 0.42, cell).mul(1.9).add(0.25), float(0.85), smoothstep(0.03, 0.08, small)), on = step(0.5, lights), braking = step(1.5, lights);
      const lens = vec3(0.2, 0.006, 0.004).mul(red).add(vec3(0.3, 0.085, 0.005).mul(amber)).add(vec3(0.34).mul(white)).mul(lit.add(seen.mul(0.4)));
      colour.assign(lens.add(vec3(1, 0.014, 0.007).mul(red).mul(dots).mul(on.mul(1.3).add(braking.mul(5)))).add(vec3(1, 0.2, 0.004).mul(amber).mul(dots).mul(blinking.mul(3.5))).mul(frame).add(seen.mul(coat)));
    });
    return colour;
  });
  const material = shading.material('vehicles', { position: place, moved: was, shade, share: flat(lid.w) }), casting = shading.caster(place);

  const kinds = ['taxi', 'saloon', 'hatch', 'van', 'minibus', ...(livery.more ?? [])], pools = {}, meshes = [], casters = [];
  const listOf = Kind => new InstancedBufferAttribute(new Kind(room * 4), 4, Kind === Uint8Array).setUsage(DynamicDrawUsage);
  for (const kind of kinds) {
    const [near, far] = [false, true].map(less => { const { position, normal, mark: at, part: ids } = shapeOf(kind, livery.shapes?.[kind], less, plateOf(look).size); return { position: [3, position], normal: [3, normal], mark: [3, ids.flatMap((id, n) => [at[n * 2] + (id === PART.plate && LIGHT.has(kind) ? LIGHT_PLATE : 0), at[n * 2 + 1], id + (less ? FAR : 0)])] }; });
    const shapes = [near, far].map(lists => indexed(lists, new InstancedBufferGeometry())), shadow = shapes[1];
    pools[kind] = shapes.map((geometry, n) => {
      const lists = { a: listOf(Float32Array), dress: listOf(Uint8Array), lid: listOf(Uint8Array), lean: listOf(Float32Array) }, casts = n ? geometry : new InstancedBufferGeometry();
      if (!n) { casts.setIndex(shadow.index); for (const key of ['position', 'normal', 'mark']) casts.setAttribute(key, shadow.getAttribute(key)); } // the simple shape is enough for a shadow
      for (const of of new Set([geometry, casts])) { for (const [key, list] of Object.entries(lists)) of.setAttribute(key, list); of.instanceCount = 0; }
      const label = `cars ${kind}${n ? ' far' : ''}`, mesh = new Mesh(geometry, material);
      meshes.push(Object.assign(mesh, { name: label, frustumCulled: false }));
      casters.push(Object.assign(new Mesh(casts, casting), { name: `${label} shadow`, frustumCulled: false }));
      return { lists, geometry, casts, count: 0 };
    });
  }
  const all = Object.values(pools).flat(), coatOf = {};
  for (const kind of kinds) coatOf[kind] = livery.coats?.[kind] ?? livery.paints.map(paint => ({ paint }));

  return {
    meshes, casters,
    // cars: [{x, y, z, yaw, kind, seed, share, lights: 0 off, 1 on, 2 braking, lean, went}]. `share` is
    // how far it has come out of the haze, and `went` [metres ahead, radians] since the last frame.
    // blink: 'left' or 'right' while that indicator is lit. eye: {x, z}, beside which they are drawn in full.
    set(cars, eye) {
      for (const pool of all) pool.count = 0;
      eyeAt.value.set(eye?.x ?? 0, eye ? 1 : 0, eye?.z ?? 0);
      for (const { x, y = 0, z, yaw, kind, seed, share = 1, lights = 0, lean: [tilt, climb] = [0, 0], went = [0, 0], blink = null } of cars) {
        const away = eye ? Math.hypot(x - eye.x, z - eye.z) : 0;
        const coats = coatOf[kind], { paint, roof = paint, name = 0 } = coats[Math.floor(seed * coats.length)], number = Math.floor(seed * 1021) % PLATE_KINDS;
        pools[kind].forEach((pool, simple) => {
          if (pool.count >= room || (simple ? away < NEAR - CHANGE : away > NEAR)) return;
          const n = pool.count++ * 4, { lists } = pool;
          lists.a.array.set([x, y, z, yaw], n);
          lists.lean.array.set([tilt + (blink === 'left' ? BLINK : blink === 'right' ? -BLINK : 0), climb, ...went], n);
          lists.dress.array.set([...bytes(paint), lights * EACH + name * PLATE_KINDS + number], n);
          lists.lid.array.set([...bytes(roof), Math.round(share * 255)], n);
        });
      }
      for (const { lists, geometry, casts, count } of all) {
        geometry.instanceCount = casts.instanceCount = count;
        if (count) for (const list of Object.values(lists)) { list.clearUpdateRanges(); list.addUpdateRange(0, count * 4); list.needsUpdate = true; }
      }
    },
    dispose() { for (const { geometry, casts } of all) { geometry.dispose(); casts.dispose(); } material.dispose(); casting.dispose(); marks.dispose(); },
  };
}
