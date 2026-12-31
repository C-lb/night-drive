// Fronts of buildings. The wall is a picture (facades.js) in the building's own colour;
// behind its glass is a room, worked out from the direction one looks in.

import { Fn, If, abs, attribute, cameraPosition, dot, floor, fract, max, min, mix, normalize, positionWorld, pow, reflect, saturate, select, smoothstep, step, texture, uniformArray, varying, vec2, vec3 } from 'three/tsl';
import { Vector4 } from 'three/webgpu';
import { falling, flat, hash1, hash2, lin, toLinear } from '../shading.js';
import { linear } from './lightGrid.js';

export function createWallMaterial(shading, facades) {
  const { look, noiseAt, lightOn, aloft, seenAlong } = shading;
  const a = attribute('a', 'vec4'), b = attribute('b', 'vec4'), c = attribute('c', 'vec4'), tint = flat(toLinear(attribute('tint', 'vec4').xyz));
  const yaw = a.w, right = vec3(yaw.cos(), 0, yaw.sin().negate()), local = attribute('position', 'vec3');
  const position = a.xyz.add(right.mul(local.x.mul(b.x))).add(vec3(0, local.y.mul(b.y), 0));

  // Colours of room light with the share of rooms up to and including each
  const kinds = Object.entries(look.windows), whole = kinds.reduce((sum, [, w]) => sum + w, 0);
  let sum = 0;
  const lamps = uniformArray(kinds.map(([hex, w]) => new Vector4(...linear(Number(hex)), (sum += w) / whole)));
  const lampOf = Fn(([r]) => {
    const colour = vec3(1).toVar();
    for (let n = kinds.length - 1; n >= 0; n--) colour.assign(select(r.lessThanEqual(lamps.element(n).w), lamps.element(n).xyz, colour));
    return colour;
  });

  const shade = Fn(() => {
    const cells = flat(b.zw), size = flat(b.xy), more = flat(c), seed = more.y, rate = more.z, grime = more.w, face = more.x;
    const at = varying(vec2(local.x.add(0.5), local.y)).mul(cells).toVar(), cell = floor(at).toVar(), inside = fract(at).toVar();
    const n = varying(vec3(yaw.sin(), 0, yaw.cos())), t = varying(right), p = positionWorld, view = normalize(p.sub(cameraPosition)).toVar(), far = p.sub(cameraPosition).length().toVar();
    const shift = floor(vec2(hash1(seed), hash1(seed.add(0.37))).mul(4));
    const picture = texture(facades, vec2(at.x.add(shift.x), at.y.negate().add(shift.y)).div(4)).depth(face.add(0.5).toInt()).toVar(), glass = picture.a;

    // The wall, with rain and soot run down it
    const across = p.x.mul(t.x).add(p.z.mul(t.z)), dirt = noiseAt(vec2(across, p.y), 24), streak = noiseAt(vec2(across, p.y.mul(0.35)), 12).a;
    const soot = saturate(dirt.r.mul(0.9).add(streak.mul(0.8)).sub(0.45)).mul(grime);
    // Long stains where water runs off ledges and sills, and tiles that have faded unevenly
    const run = noiseAt(vec2(across, p.y.mul(0.07)), 6).a, stains = smoothstep(0.42, 0.85, run.mul(0.75).add(dirt.g.mul(0.4))).mul(grime.mul(0.6).add(0.25)), faded = noiseAt(vec2(across, p.y), 8).r.mul(0.5).add(0.72);
    const wall = picture.rgb.mul(tint).mul(stains.mul(0.62).oneMinus()).mul(faded).mul(mix(vec3(1), lin(0x6e6250).mul(1.4), soot)).mul(0.6);
    const lit = lightOn(p, n).toVar();
    const colour = wall.mul(lit).toVar();

    If(glass.greaterThan(0.02), () => {
      const office = step(4.5, face), tall = size.y.div(cells.y), wide = size.x.div(cells.x);
      // Offices are lit several bays at a time, homes one by one.
      const group = mix(cell, vec2(floor(cell.x.div(5)), cell.y), office), r = hash2(group.add(seed.mul(57.3))).toVar(), q = hash2(cell.add(seed.mul(91.7))).toVar(), s = fract(q.mul(7.31)), v = fract(q.mul(13.7));
      const floorLit = hash1(cell.y.mul(0.137).add(seed)), chance = mix(rate, rate.mul(floorLit.mul(1.2).add(0.3)), office);
      const on = step(r, chance).mul(step(q, mix(1, 0.94, office)));

      const into = max(dot(view, n).negate(), 0.08), slide = vec2(dot(view, t), view.y).div(into).toVar(); // metres sideways for each metre in
      const deep = mix(3.4, 6, office), from = vec2(inside.x, inside.y).mul(vec2(wide, tall));
      const wall1 = select(slide.x.greaterThan(0), wide.sub(from.x), from.x).div(max(abs(slide.x), 0.001)), wall2 = select(slide.y.greaterThan(0), tall.sub(from.y), from.y).div(max(abs(slide.y), 0.001));
      const hit = min(min(wall1, wall2), deep), end = from.add(slide.mul(hit)).div(vec2(wide, tall));
      const ceiling = step(wall2, wall1).mul(step(wall2, deep)).mul(step(0, slide.y)), floorSeen = step(wall2, wall1).mul(step(wall2, deep)).mul(step(slide.y, 0));
      const paint = mix(vec3(0.75, 0.72, 0.66), vec3(0.62, 0.68, 0.6), s).mul(mix(1, 0.55, step(0.8, v)));
      const things = step(hash2(floor(end.mul(vec2(5, 4))).add(cell)), 0.34).mul(step(end.y, 0.72)).mul(ceiling.oneMinus()); // furniture, as shapes
      const strip = falling(0.05, 0.1, abs(fract(hit.div(1.8)).sub(0.5))).mul(ceiling).mul(office); // ceiling lights
      const inRoom = paint.mul(mix(1, 0.42, floorSeen)).mul(mix(1, 1.25, ceiling)).mul(mix(1, 0.3, things)).mul(end.y.mul(0.65).add(0.4)).mul(hit.div(deep).mul(-0.35).add(1)).add(strip.mul(2.4));
      // Curtains and blinds
      const drawn = step(0.52, s).mul(office.oneMinus()), folds = inside.x.mul(wide).mul(26).sin().mul(0.13).add(0.8), open = step(v.mul(0.75), abs(inside.x.sub(0.5)).mul(2));
      const cloth = mix(vec3(0.85, 0.66, 0.46), vec3(0.62, 0.72, 0.74), v).mul(folds).mul(0.62), blind = step(v.mul(1.7), inside.y.oneMinus()).oneMinus().mul(office).mul(step(0.5, s));
      // Somebody at home, here and there: a shape before the lamp, softer on a curtain
      const stands = from.x.sub(wide.mul(v.mul(0.5).add(0.25))), up = from.y, head = vec2(stands, up.sub(1.58)).length(), body = max(abs(stands).sub(0.21), up.sub(1.38));
      const someone = max(falling(0.1, 0.15, head), falling(-0.03, 0.05, body)).mul(step(fract(q.mul(29.3)), 0.13)).mul(office.oneMinus());
      const near = mix(mix(inRoom, cloth, drawn.mul(max(open, step(0.86, s)))).mul(someone.mul(0.82).oneMinus()), vec3(0.6), blind);
      const plain = mix(vec3(0.52, 0.48, 0.42), vec3(0.6), office); // far off, only its average
      const room = mix(near, plain, smoothstep(70, 170, far)).mul(lampOf(fract(r.mul(17.3)))).mul(mix(0.14, 1.12, pow(v, 1.5))).mul(1.15);

      // By no lamp of its own, a curtain or blind still takes on the light of the street, and some panes are papered over
      const kind = fract(q.mul(53.7)), papered = step(kind, 0.07).mul(step(fract(at.x.mul(2)), 0.98)), hung = max(drawn.mul(max(open, step(0.86, s))), blind);
      const still = mix(cloth.mul(0.34), vec3(0.3, 0.29, 0.26).mul(step(0.22, fract(from.y.mul(9))).mul(0.4).add(0.6)), blind).mul(hung).mul(mix(0.5, 1.2, kind)), sheet = mix(vec3(0.34, 0.31, 0.25), vec3(0.2, 0.24, 0.28), step(0.035, kind));
      const behind = mix(mix(still.mul(lit).mul(0.75), room, on), sheet.mul(lit).mul(0.8).add(room.mul(on).mul(0.12)), papered);
      const bounce = seenAlong(p, reflect(view, n)), edge = pow(into.min(1).oneMinus(), 5).mul(0.9).add(0.06), dusty = streak.mul(grime).mul(0.4);
      colour.assign(mix(colour, behind.mul(dusty.oneMinus()).add(vec3(0.004, 0.005, 0.007)).mul(edge.oneMinus()).add(bounce.mul(edge)).add(aloft(p).mul(q.mul(0.34).add(0.08))).add(lit.mul(dusty.mul(0.05))), glass));
    });
    return colour;
  });
  return shading.material('walls', { position, shade });
}
