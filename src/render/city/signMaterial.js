// Neon signs and lit boxes. The shapes come from signAtlas.js and the colours with each
// sign. A tube is white in the middle and coloured round it, and its glow lies on the
// panel behind.

import { Discard, Fn, If, abs, attribute, cameraPosition, float, floor, max, min, mix, normalize, positionWorld, reflect, saturate, select, smoothstep, step, texture, varying, vec2, vec3, vec4 } from 'three/tsl';
import { falling, flat, hash1, hash2, toLinear, turn } from '../shading.js';

export function createSignMaterial(shading, boards) {
  const { u, lightOn, seenAlong, noiseAt } = shading;
  const a = attribute('a', 'vec4'), b = attribute('b', 'vec4'), place = attribute('place', 'vec4'), first = attribute('first', 'vec4'), second = attribute('second', 'vec4'), third = attribute('third', 'vec4');
  const local = attribute('position', 'vec3'), facing = attribute('normal', 'vec3');
  const position = turn(local.mul(b.xyz), a.w, float(0)).add(a.xyz);

  const shade = Fn(() => {
    // Few values may pass from corners to pixels, so several share one.
    const more = flat(vec4(first.w.mul(255), second.w.mul(10), third.w.mul(255), b.w)), about = flat(vec3(a.x, a.x.add(a.z), a.w));
    const size = flat(b.xyz), wild = more.w.fract(), wear = floor(more.w).div(9), rect = flat(place), one = flat(toLinear(first.xyz)), two = flat(toLinear(second.xyz)), panel = flat(toLinear(third.xyz));
    const layer = more.x, power = more.y, dressed = floor(more.z.add(0.5)), edge = floor(dressed.div(3).add(0.01)), style = dressed.sub(edge.mul(3)), side = flat(facing), inside = varying(local).toVar(), p = positionWorld;
    const n = turn(side, about.z, float(0)), view = normalize(p.sub(cameraPosition)), face = abs(side.z);
    // Both faces read the right way round.
    const across = inside.x.mul(select(side.z.lessThan(0), -1, 1)).add(0.5), uv = mix(rect.xy, rect.zw, vec2(across, inside.y.oneMinus().sub(0.5)));
    const mask = texture(boards, uv).depth(layer.add(0.5).toInt()).toVar();
    // Some signs are only tubes on two rails, and some have rounded or cut corners.
    const at = inside.xy.mul(size.xy).toVar(), half = size.xy.mul(0.5), least = min(size.x, size.y), from = abs(at).sub(half).add(least.mul(0.2)), out = from.max(0).length().sub(least.mul(0.2));
    const rails = step(abs(abs(inside.y).sub(0.3)).mul(size.y), 0.035), bare = edge.greaterThan(0.5).and(edge.lessThan(1.5));
    If(bare.and(mask.r.max(mask.g).max(mask.b).add(rails).lessThan(0.25).or(face.lessThan(0.5).and(rails.lessThan(0.5)))), () => { Discard(); });
    If(edge.greaterThan(1.5).and(edge.lessThan(2.5)).and(out.greaterThan(0)).and(face.greaterThan(0.5)), () => { Discard(); });
    const lit = lightOn(p, n).toVar(), dirt = noiseAt(p.xy.add(p.zz), 6).g;

    // A few tubes are failing: they stutter, then hold for a while.
    const beat = floor(u.time.mul(14)), spell = hash1(floor(u.time.mul(0.45)).mul(0.013).add(wild));
    const steady = select(wild.greaterThan(0.001).and(spell.greaterThan(0.45)), step(0.4, hash1(beat.mul(0.0137).add(wild))).mul(0.85).add(0.1), 1).mul(power).mul(wear.mul(wear).mul(0.4).oneMinus()).toVar();
    // On old ones, a stretch of tube here and there is out.
    const dead = step(hash2(floor(at.div(0.62)).add(about.y)), wear.sub(0.62).mul(0.6)).mul(0.93).oneMinus();
    const rust = smoothstep(0.5, 0.95, noiseAt(vec2(at.x, at.y.mul(0.16)).add(about.x), 0.9).r.mul(0.75).add(falling(0, 0.3, half.sub(abs(at)).x.min(half.sub(abs(at)).y)).mul(0.45))).mul(smoothstep(0.35, 0.8, wear)); // runs down from the edges

    const tubes = style.greaterThan(0.5).and(style.lessThan(1.5)), ring = style.greaterThan(1.5);
    const colour = vec3(0).toVar();
    If(tubes, () => {
      const letter = mask.r.mul(0.2), line = mask.b, frame = mask.g, halo = mask.a, core = c => c.add(vec3(smoothstep(0.55, 1, line.max(frame)).mul(0.2)));
      const glow = core(one).mul(line.add(letter)).add(core(two).mul(frame)).add(mix(two, one, saturate(mask.r.mul(3).add(line).add(0.35))).mul(halo.mul(0.16)));
      colour.assign(panel.mul(lit).mul(dirt.mul(0.6).add(0.5)).add(glow.mul(steady).mul(dead)));
    }).Else(() => {
      const even = float(1).sub(abs(inside.y).mul(0.35)).mul(dirt.mul(0.35).add(0.75)), paper = panel.mul(even), done = mix(mix(paper, two, mask.g), one, saturate(mask.r.add(mask.b)));
      // A lamp behind an old box is out at one end, and its paper has gone brown.
      const lamps = smoothstep(-0.1, 0.35, inside.x.mul(select(wild.greaterThan(0), 1, -1)).add(0.62)), tired = mix(1, lamps.mul(0.75).add(0.25), step(0.75, wear));
      colour.assign(done.mul(mix(vec3(1), vec3(0.92, 0.74, 0.48), wear.mul(0.6))).mul(steady.mul(tired).add(lit.mul(0.6))));
    });
    colour.assign(mix(colour, vec3(0.12, 0.05, 0.025).mul(lit), rust.mul(0.85)));
    // A row of bulbs round the edge, running
    If(edge.greaterThan(2.5).and(face.greaterThan(0.5)), () => {
      const inset = half.sub(0.1), side = abs(at).sub(inset), onEnd = step(side.y, side.x), run = mix(at.x, at.y, onEnd), near = vec2(run.div(0.24).fract().sub(0.5).mul(0.24), max(side.x, side.y));
      const bulb = smoothstep(0.055, 0.02, near.length()), on = step(0.34, run.div(0.24).floor().div(3).add(u.time.mul(1.1)).fract());
      colour.addAssign(vec3(1, 0.7, 0.32).mul(bulb).mul(on.mul(3.2).add(0.12)));
    });
    // The thin sides: painted metal, brighter where a box is lit
    colour.assign(select(face.greaterThan(0.5), colour, vec3(0.06).mul(lit).add(select(tubes, vec3(0), panel.mul(steady).mul(0.12)))));
    // Round traffic signs are cut out of a square by leaving the corners dark.
    const corner = step(0.5, vec2(inside.x, inside.y).length()).mul(select(ring, 1, 0));
    return mix(colour, vec3(0.02).mul(lit), corner).add(seenAlong(p, reflect(view, n)).mul(0.03));
  });
  return shading.material('signs', { position, shade });
}
