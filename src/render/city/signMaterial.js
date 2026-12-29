// Neon signs and lit boxes. The shapes come from signAtlas.js and the colours with each
// sign. A tube is white in the middle and coloured round it, and its glow lies on the
// panel behind.

import { Fn, If, abs, attribute, cameraPosition, float, floor, mix, normalize, positionWorld, reflect, saturate, select, smoothstep, step, texture, varying, vec2, vec3 } from 'three/tsl';
import { flat, hash1, toLinear, turn } from '../shading.js';

export function createSignMaterial(shading, boards) {
  const { u, lightOn, seenAlong, noiseAt } = shading;
  const a = attribute('a', 'vec4'), b = attribute('b', 'vec4'), place = attribute('place', 'vec4'), first = attribute('first', 'vec4'), second = attribute('second', 'vec4'), third = attribute('third', 'vec4');
  const local = attribute('position', 'vec3'), facing = attribute('normal', 'vec3');
  const position = turn(local.mul(b.xyz), a.w, float(0)).add(a.xyz);

  const shade = Fn(() => {
    const size = flat(b.xyz), wild = flat(b.w), rect = flat(place), one = flat(toLinear(first.xyz)), two = flat(toLinear(second.xyz)), panel = flat(toLinear(third.xyz));
    const layer = flat(first.w.mul(255)), power = flat(second.w.mul(10)), style = flat(third.w.mul(255)), side = flat(facing), inside = varying(local).toVar(), p = positionWorld;
    const n = turn(side, flat(a.w), float(0)), view = normalize(p.sub(cameraPosition)), face = abs(side.z);
    // Both faces read the right way round.
    const across = inside.x.mul(select(side.z.lessThan(0), -1, 1)).add(0.5), uv = mix(rect.xy, rect.zw, vec2(across, inside.y.oneMinus().sub(0.5)));
    const mask = texture(boards, uv).depth(layer.add(0.5).toInt()).toVar();
    const lit = lightOn(p, n).toVar(), dirt = noiseAt(p.xy.add(p.zz), 6).g;

    // A few tubes are failing: they stutter, then hold for a while.
    const beat = floor(u.time.mul(14)), spell = hash1(floor(u.time.mul(0.45)).mul(0.013).add(wild));
    const steady = select(wild.greaterThan(0.001).and(spell.greaterThan(0.45)), step(0.4, hash1(beat.mul(0.0137).add(wild))).mul(0.85).add(0.1), 1).mul(power).toVar();

    const tubes = style.greaterThan(0.5).and(style.lessThan(1.5)), ring = style.greaterThan(1.5);
    const colour = vec3(0).toVar();
    If(tubes, () => {
      const letter = mask.r.mul(0.2), line = mask.b, frame = mask.g, halo = mask.a, core = c => c.add(vec3(smoothstep(0.55, 1, line.max(frame)).mul(0.2)));
      const glow = core(one).mul(line.add(letter)).add(core(two).mul(frame)).add(mix(two, one, saturate(mask.r.mul(3).add(line).add(0.35))).mul(halo.mul(0.16)));
      colour.assign(panel.mul(lit).mul(dirt.mul(0.6).add(0.5)).add(glow.mul(steady)));
    }).Else(() => {
      const even = float(1).sub(abs(inside.y).mul(0.35)).mul(dirt.mul(0.35).add(0.75)), paper = panel.mul(even), done = mix(mix(paper, two, mask.g), one, saturate(mask.r.add(mask.b)));
      colour.assign(done.mul(steady.add(lit.mul(0.6))));
    });
    // The thin sides: painted metal, brighter where a box is lit
    colour.assign(select(face.greaterThan(0.5), colour, vec3(0.06).mul(lit).add(select(tubes, vec3(0), panel.mul(steady).mul(0.12)))));
    // Round traffic signs are cut out of a square by leaving the corners dark.
    const corner = step(0.5, vec2(inside.x, inside.y).length()).mul(select(ring, 1, 0));
    return mix(colour, vec3(0.02).mul(lit), corner).add(seenAlong(p, reflect(view, n)).mul(0.03));
  });
  return shading.material('signs', { position, shade });
}
