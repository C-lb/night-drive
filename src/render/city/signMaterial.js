// Neon signs and lit boxes. The shapes come from signAtlas.js and the colours with each
// sign. A tube is white in the middle and coloured round it, and its glow lies on the
// panel behind.

import { Discard, Fn, If, abs, attribute, cameraPosition, dot, float, floor, max, min, mix, normalize, positionWorld, reflect, saturate, select, smoothstep, step, texture, uniformArray, varying, vec2, vec3, vec4 } from 'three/tsl';
import { BRIGHTEST, CHANNELS, FAULT, KINDS, LARGEST, TILT } from './signLife.js';
import { falling, flat, hash1, hash2, toLinear, turn } from '../shading.js';

// `beats` are the rhythms of failing signs (signLife.js), CHANNELS numbers that city.js keeps.
export function createSignMaterial(shading, boards, beats) {
  const { u, lightOn, seenAlong, noiseAt } = shading;
  const a = attribute('a', 'vec4'), b = attribute('b', 'vec4'), place = attribute('place', 'vec4'), first = attribute('first', 'vec4'), second = attribute('second', 'vec4'), third = attribute('third', 'vec4');
  const local = attribute('position', 'vec3'), facing = attribute('normal', 'vec3');
  // Five numbers in one (tagOf in pack.js)
  const digit = (from, count) => { const v = floor(b.w.add(0.5).div(from)); return v.sub(floor(v.div(count).add(0.0001)).mul(count)); };
  const wearOf = digit(1, 10), channel = digit(10, CHANNELS + 1), broken = digit(10 * (CHANNELS + 1), 8), where = digit(80 * (CHANNELS + 1), 16), askew = digit(1280 * (CHANNELS + 1), 17).sub(8).mul(TILT);
  const kind = channel.sub(1).max(0).mod(KINDS.length), is = name => KINDS.reduce((sum, k, n) => (k === name ? sum.add(step(abs(kind.sub(n)), 0.1)) : sum), float(0)).mul(step(0.5, channel));
  const beat = select(channel.greaterThan(0.5), uniformArray(beats, 'float').element(channel.sub(1).max(0).toInt()).toFloat(), 1), sized = local.mul(b.xyz);
  const position = turn(vec3(sized.xy.add(vec2(sized.y.negate(), sized.x).mul(askew)), sized.z), a.w, float(0)).add(a.xyz);

  const shade = Fn(() => {
    // Few values may pass from corners to pixels, so several share one.
    const more = flat(vec4(first.w.mul(255), second.w.mul(second.w).mul(BRIGHTEST), third.w.mul(255), wearOf)), about = flat(vec3(a.x, a.x.add(a.z), a.w));
    const size = flat(b.xyz), wear = more.w.div(9), state = flat(vec4(broken, where, select(is('turns').greaterThan(0.5), 1, beat), select(is('turns').greaterThan(0.5), beat, -1))), failing = flat(is('start')), rect = flat(place), one = flat(toLinear(first.xyz)), two = flat(toLinear(second.xyz)), panel = flat(toLinear(third.xyz));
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

    // What this sign is doing: signLife.js decides, and throws its light on the street to match.
    const fault = state.x, spot = state.y, steady = state.z.mul(power).toVar(), has = f => step(abs(fault.sub(f)), 0.1);
    const tall = size.y.greaterThan(size.x.mul(1.2)), letterAt = half.y.sub(at.y).div(size.x).sub(0.18).div(0.96).toVar(), along = select(size.x.greaterThan(size.y), inside.x, inside.y);
    // One letter of a tall sign is out. The glow round it goes softly, so that no edge shows where there is no tube.
    const works = k => has(FAULT.letter).mul(step(abs(k.sub(spot)), 0.1)).mul(0.97).oneMinus(), own = floor(letterAt), within = letterAt.sub(own);
    // In turns, one letter after another comes up, then all together for a moment.
    const count = state.w.mod(spot.add(2).max(1)), turns = k => select(state.w.lessThan(-0.5), 1, select(count.greaterThanEqual(spot), 1, step(abs(k.sub(count)), 0.1).mul(0.6).add(0.4)));
    // No two lengths of tube have the same age.
    const age = k => hash2(vec2(k, about.y)).mul(0.42).add(0.62), look = k => works(k).mul(turns(k)).mul(age(k));
    const tubeWorks = select(tall, look(own), noiseAt(vec2(at.x.mul(0.35), about.y), 1).r.mul(0.6).add(0.55)).toVar();
    const next = own.add(select(within.greaterThan(0.5), 1, -1)), haloWorks = select(tall, mix(look(own), look(next), falling(0, 0.28, min(within, within.oneMinus())).mul(0.5)), 1).toVar();
    // Half of the frame, or all of it, is out.
    const rim = smoothstep(0.1, 0.26, min(half.x.sub(abs(at.x)), half.y.sub(abs(at.y))).div(least)), way = select(spot.mod(2).greaterThan(0.5), 1, -1), over = select(spot.lessThan(1.5), at.x, at.y).mul(way);
    const gone = has(FAULT.border).mul(select(spot.greaterThan(3.5), 1, smoothstep(-0.03, 0.03, over))), edgeAge = hash2(vec2(select(abs(at.x).div(half.x).greaterThan(abs(at.y).div(half.y)), at.x.sign().add(3), at.y.sign().add(7)), about.y)).mul(0.35).add(0.7);
    const frameWorks = mix(1, rim.mul(0.95).add(0.05), gone).mul(edgeAge).toVar();
    // Tubes that have worn out, or that try to start, only glow dull red at their ends.
    const weak = has(FAULT.ends).max(failing.mul(falling(0.1, 0.4, state.z))), tips = smoothstep(0.36, 0.5, abs(along)), dull = weak.mul(tips).mul(step(0.01, power));
    const rust = smoothstep(0.5, 0.95, noiseAt(vec2(at.x, at.y.mul(0.16)).add(about.x), 0.9).r.mul(0.75).add(falling(0, 0.3, half.sub(abs(at)).x.min(half.sub(abs(at)).y)).mul(0.45))).mul(smoothstep(0.35, 0.8, wear)); // runs down from the edges

    const tubes = style.greaterThan(0.5).and(style.lessThan(1.5)), ring = style.greaterThan(1.5);
    const colour = vec3(0).toVar();
    If(tubes, () => {
      const letter = mask.r.mul(0.2), line = mask.b, frame = mask.g, halo = mask.a, core = c => c.add(vec3(smoothstep(0.55, 1, line.max(frame)).mul(0.2)));
      const glow = core(one).mul(line.add(letter)).mul(tubeWorks).add(core(two).mul(frame).mul(frameWorks)).add(mix(two, one, saturate(mask.r.mul(3).add(line).add(0.35))).mul(halo.mul(0.16)).mul(haloWorks.mul(frameWorks))).mul(weak.mul(0.98).oneMinus());
      const glass = line.max(frame), dim = vec3(1, 0.16, 0.04).mul(glass.mul(0.9).add(halo.mul(0.1))).mul(dull);
      // Tubes that are off are pale glass on their panel.
      colour.assign(panel.mul(lit).mul(dirt.mul(0.6).add(0.5)).add(vec3(0.42).mul(lit).mul(glass)).add(glow.mul(steady)).add(dim));
    }).Else(() => {
      const even = float(1).sub(abs(inside.y).mul(0.35)).mul(dirt.mul(0.35).add(0.75)), paper = panel.mul(even), pale = smoothstep(0.25, 0.8, dot(panel, vec3(0.2126, 0.7152, 0.0722)));
      // Letters on a pale panel are ink: they let little light through. The strongest lamps are
      // held back, most of all behind white panels, or colour and letters would burn out alike.
      const ink = mix(1, 0.3, pale), done = mix(mix(paper, two.mul(ink), mask.g), one.mul(ink), saturate(mask.r.add(mask.b))), calm = steady.div(steady.mul(pale.mul(0.07).add(0.15)).add(1));
      // Lamps in a row behind the paper, none as bright or as white as the next. One may be dead, or all
      // of one side, or the lamps have worn out but for their ends.
      const row = max(size.x, size.y).div(1.1).round().clamp(2, 8), lampAt = along.add(0.5).mul(row).sub(0.5), before = floor(lampAt), after = smoothstep(0.15, 0.85, lampAt.sub(before));
      const lamp = k => { const n = k.clamp(0, row.sub(1)).toVar(); return vec2(hash2(vec2(n, about.y)).mul(0.5).add(0.62).mul(has(FAULT.lamp).mul(step(abs(n.sub(spot)), 0.1)).mul(0.93).oneMinus()), hash2(vec2(n.add(9), about.y))); };
      const near = mix(lamp(before), lamp(before.add(1)), after).toVar(), side = smoothstep(-0.12, 0.1, inside.x.mul(select(spot.greaterThan(0.5), 1, -1))), corners = smoothstep(0, 0.32, half.sub(abs(at)).div(least).x.min(half.sub(abs(at)).div(least).y)).mul(0.3).add(0.72);
      const tired = near.x.mul(corners).mul(mix(1, side.mul(0.94).add(0.06), has(FAULT.side))).mul(weak.mul(0.97).oneMinus()).mul(mix(vec3(1, 0.86, 0.68), vec3(0.9, 0.97, 1), near.y)).add(vec3(1, 0.42, 0.16).mul(dull).mul(0.35).div(calm.add(0.05)).mul(step(0.01, power)));
      colour.assign(done.mul(mix(vec3(1), vec3(0.92, 0.74, 0.48), wear.mul(0.6))).mul(calm.mul(tired).add(lit.mul(0.34))));
    });
    colour.assign(mix(colour, vec3(0.12, 0.05, 0.025).mul(lit), rust.mul(0.85)));
    // A row of bulbs round the edge, running, each sign at its own pace; those of large ones stay on
    If(edge.greaterThan(2.5).and(face.greaterThan(0.5)), () => {
      const inset = half.sub(0.1), side = abs(at).sub(inset), onEnd = step(side.y, side.x), run = mix(at.x, at.y, onEnd), near = vec2(run.div(0.24).fract().sub(0.5).mul(0.24), max(side.x, side.y));
      const bulb = smoothstep(0.055, 0.02, near.length()), on = step(0.34, run.div(0.24).floor().div(3).add(select(size.x.mul(size.y).greaterThan(LARGEST), 0, u.time.mul(hash2(vec2(5, about.y)).mul(0.5).add(0.6)))).fract()).mul(step(0.01, power));
      colour.addAssign(vec3(1, 0.7, 0.32).mul(bulb).mul(on.mul(3.2).add(0.12)));
    });
    // The thin sides: painted metal, brighter where a box is lit
    colour.assign(select(face.greaterThan(0.5), colour, vec3(0.06).mul(lit).add(select(tubes, vec3(0), panel.mul(steady).mul(weak.oneMinus()).mul(0.12)))));
    // Round traffic signs are cut out of a square by leaving the corners dark.
    const corner = step(0.5, vec2(inside.x, inside.y).length()).mul(select(ring, 1, 0));
    return mix(colour, vec3(0.02).mul(lit), corner).add(seenAlong(p, reflect(view, n)).mul(0.03));
  });
  return shading.material('signs', { position, shade });
}
