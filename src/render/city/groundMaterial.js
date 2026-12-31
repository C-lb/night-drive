// Wet road, pavement and paint.
//
// The road is made of small stones (roadTexture.js), and each one that is wet reflects the
// city in its own direction. So a sign is drawn out into a long broken streak of glints, and
// only where water stands is there a mirror. The reflection is read from a picture of the
// city upside down (mirror.js): several looks a pixel, each along the reflection off a
// slope that the stones there might have.

import { DoubleSide } from 'three/webgpu';
import { Fn, If, Loop, abs, attribute, cameraPosition, cos, dot, exp, float, floor, fract, interleavedGradientNoise, log, log2, max, min, mix, mod, normalize, positionWorld, pow, reflect, saturate, screenCoordinate, select, sin, smoothstep, sqrt, step, texture, varying, vec2, vec3, vec4 } from 'three/tsl';
import { MARK } from './content.js';
import { PERIOD } from './lightGrid.js';
import { COARSE, FINE, TILT } from './roadTexture.js';
import { falling, flat, hash2, lin } from '../shading.js';

const { asphalt, white, yellow, pavement, kerb, hatch, word, grate, tactile, limit, cover } = MARK;

// Patterns are laid from where the origin is, which jumps by PERIOD metres now and then, so
// each must fit into PERIOD a whole number of times.
export const SLAB = 0.4, SLABS = Math.round(PERIOD / SLAB), HATCH = 2.56, RING = 0.375;
const BRIGHTEST = 24; // of what a look at the reflection may bring, or single glints would flash
const RIPPLES = 18;   // metres from the eye that rings in the puddles are seen from

// wet: {puddles, damp}, how much water stands and how damp the rest is, 0 to 1
export function createGroundMaterial(shading, { mirror, words, road: surface, widths }) {
  const { u, look, noiseAt, lightOn, brakeGlow, beamAt, seenAlong, grain } = shading, style = look.streets, wet = { puddles: 0.5, damp: 0.8, ...style.wet };
  const other = interleavedGradientNoise(screenCoordinate.yx.add(u.frame.mul(3.7123)).add(41.7)); // a second roll of the dice

  // What the mirror shows of the point q, and 0 in alpha outside its picture
  const mirrored = Fn(([q, soft]) => {
    const on = u.mirrorView.mul(vec4(q, 1)), at = on.xy.div(on.w).mul(vec2(0.5, -0.5)).add(0.5).toVar(), edge = min(min(at.x, at.x.oneMinus()), min(at.y, at.y.oneMinus()));
    return vec4(texture(mirror, saturate(at)).level(soft).rgb.min(vec3(BRIGHTEST)), smoothstep(-0.004, 0.02, edge).mul(step(0, on.w)));
  });

  // The light off a surface at p that leans by `lean`, with stones that lean `spread` more
  // either way. Returns the light, and how much of it a flat surface would send back.
  const shining = Fn(([p, view, lean, spread]) => {
    const flatly = vec3(view.x, view.y.negate().max(0.02), view.z), at = u.mirrorView.mul(vec4(p.add(flatly.mul(40)), 1));
    // How far off is what is reflected? The mirror's alpha says how high it is.
    // Each look is shifted a little, or the edges of near things would show as steps.
    const high = texture(mirror, saturate(at.xy.div(at.w).mul(vec2(0.5, -0.5)).add(0.5).add(vec2(grain, other).sub(0.5).mul(vec2(0.006, 0.01))))).level(0).a, gone = high.max(0.05).div(flatly.y).clamp(0.4, 90).toVar();
    const soft = log2(spread.mul(26).add(1)).min(2.5), sum = vec3(0).toVar(), aside = vec3(0).toVar(), whole = float(0).toVar();
    Loop(u.taps, ({ i }) => {
      const far = sqrt(log(float(i).add(grain).div(float(u.taps)).max(0.02)).mul(-1.4)), way = fract(other.add(float(i).mul(0.618))).mul(6.2832);
      const slope = lean.add(vec2(cos(way), sin(way)).mul(far.mul(spread))), ray = reflect(view, normalize(vec3(slope.x.negate(), 1, slope.y.negate()))).toVar();
      ray.y.assign(abs(ray.y).max(0.015));
      const seen = mirrored(p.add(ray.mul(gone)), soft).toVar();
      sum.addAssign(seen.rgb.mul(seen.a));
      aside.addAssign(ray.mul(seen.a.oneMinus()));
      whole.addAssign(seen.a);
    });
    const missed = float(u.taps).sub(whole).div(float(u.taps)).toVar(), light = sum.div(float(u.taps)).toVar();
    If(missed.greaterThan(0.01), () => { light.addAssign(seenAlong(p, normalize(aside.add(vec3(0, 0.001, 0)))).mul(missed)); });
    return light;
  });

  // What stones at p send to the eye of a small lamp at `lamp` of brightness 1. The way they
  // lean has to be just right for it, so it breaks up into glints drawn out towards the eye.
  const glint = Fn(([p, view, lean, spread, lamp]) => {
    const to = lamp.sub(p), far = dot(to, to), half = normalize(normalize(to).sub(view)), off = half.xz.negate().div(half.y.max(0.05)).sub(lean), rough = spread.mul(spread).mul(2.5).add(0.05);
    return exp(dot(off, off).div(rough).negate()).div(rough.mul(4 * Math.PI)).mul(pow(dot(half, view).negate().oneMinus().max(0), 5).mul(0.96).add(0.04)).div(view.y.negate().max(0.1)).div(far.add(0.3)).min(4);
  });

  // Rings where drops fall into standing water: one in each square, over and over
  const rings = Fn(([p]) => {
    const lean = vec2(0).toVar();
    for (const [n, shift] of [0, 0.5].entries()) {
      const square = p.div(RING).add(shift), cell = floor(square), beat = u.time.mul(1.15).add(hash2(mod(cell, PERIOD / RING).add(n * 7.7))), turn = floor(beat), age = fract(beat);
      const middle = vec2(hash2(mod(cell, PERIOD / RING).add(turn.mul(1.7))), hash2(mod(cell, PERIOD / RING).add(turn.mul(2.3)).add(5.1))).mul(0.5).add(0.25), to = fract(square).sub(middle), d = to.length().mul(RING).toVar();
      const wave = d.sub(age.mul(0.16)).mul(120);
      lean.addAssign(to.div(d.div(RING).max(0.01)).mul(sin(wave)).mul(exp(wave.mul(wave).mul(-0.06))).mul(age.oneMinus().mul(age.oneMinus())).mul(0.1));
    }
    return lean;
  });

  const shade = Fn(() => {
    const mark = flat(attribute('mark', 'vec3').x), at = varying(attribute('mark', 'vec3').yz), p = positionWorld, on = p.xz.add(p.y).toVar(), is = k => abs(mark.sub(k)).lessThan(0.5);
    const big = noiseAt(p.xz, 48).toVar(), mid = noiseAt(p.xz, 12).toVar(), fine = noiseAt(on, 3).toVar(); // `on` moves up the side of a kerb too
    const stones = texture(surface.stones, on.div(FINE)).toVar(), mended = texture(surface.mendings, p.xz.div(COARSE)).toVar();
    const eye = cameraPosition.sub(p), far = eye.length().toVar(), view = eye.div(far).negate().toVar();

    const paved = is(pavement).or(is(kerb)).or(is(tactile)).toVar(), stoneColours = style.slabs ?? [0x67625b, 0x8a847b];
    // Where in its lane a place is: tyres have pressed two ruts into each
    const lie = attribute('lie', 'vec2'), across = varying(lie.x), where = flat(lie.y).toVar(), avenue = where.greaterThan(1.5);
    const of = key => select(avenue, widths.avenue[key], widths.street[key]), lane = of('laneWidth'), into = abs(across).sub(of('median')).toVar(), ways = select(avenue, where.sub(2), where).mul(10).round();
    const onRoad = step(0.05, where), inLanes = step(0, into).mul(step(into, lane.mul(ways))), aside = abs(abs(fract(into.div(lane)).sub(0.5)).mul(lane).sub(0.76)).toVar();
    const rut = falling(0.08, 0.42, aside).mul(inLanes).mul(onRoad).toVar(), gutter = smoothstep(-0.75, -0.05, into.sub(lane.mul(ways)).sub(of('shoulder'))).mul(onRoad).toVar();

    // Road: worn pale by tyres, dark where it was mended, and stained
    const tone = mix(lin(0x242527), lin(0x3d3e40), saturate(mid.g.mul(0.5).add(big.r.mul(0.35)).add(rut.mul(0.2)))).mul(stones.b.mul(0.9).add(0.55));
    const road = tone.mul(mended.g.mul(0.5).oneMinus()).mul(mended.r.mul(0.75).oneMinus()).mul(mended.a.mul(0.4).oneMinus()).toVar();
    const albedo = road.toVar(), ink = float(0).toVar();

    // Paving slabs, none quite level with the next
    const slab = p.xz.div(SLAB), number = mod(floor(slab), SLABS).toVar(), edge = min(fract(slab).x.min(fract(slab).x.oneMinus()), fract(slab).y.min(fract(slab).y.oneMinus()));
    const soften = far.mul(0.0035).add(0.02), gap = smoothstep(0, soften, edge).max(saturate(soften.mul(4).sub(0.4))).oneMinus().toVar(), odd = hash2(number).toVar();
    const stone = mix(lin(stoneColours[0]), lin(stoneColours[1]), odd).mul(gap.mul(0.5).oneMinus()).mul(fine.g.mul(0.6).add(0.45)).mul(stones.b.mul(0.35).add(0.8)).mul(smoothstep(0.55, 0.9, mid.g).mul(0.35).oneMinus());

    If(is(pavement), () => { albedo.assign(stone); });
    If(is(kerb), () => { albedo.assign(lin(style.kerbColour ?? 0x8d8a83).mul(fine.g.mul(0.7).add(0.35)).mul(fine.a.mul(0.4).add(0.65))); });
    // Paint wears off where tyres run, first from the tops of the stones.
    const wear = smoothstep(0.2, 0.52, fine.g.mul(0.42).add(mid.r.mul(0.42)).add(stones.b.oneMinus().mul(0.3)).sub(rut.mul(0.1)).sub(mended.r.mul(0.5)).sub(0.1)).toVar(), faint = fine.g.mul(0.35).add(0.6);
    const painted = colour => mix(road, lin(colour).mul(faint), ink.mul(0.86));
    If(is(white), () => { ink.assign(wear); albedo.assign(painted(style.lineColour)); });
    If(is(yellow), () => { ink.assign(wear); albedo.assign(painted(style.edgeColour)); });
    If(is(hatch), () => {
      const line = d => falling(0.055, 0.075, abs(fract(d.div(HATCH)).sub(0.5)).mul(HATCH).div(1.414));
      ink.assign(line(p.x.add(p.z)).max(line(p.x.sub(p.z))).mul(wear));
      albedo.assign(painted(style.edgeColour));
    });
    const lettered = texture(words, at).r.toVar();
    If(is(word), () => { ink.assign(lettered.mul(wear)); albedo.assign(painted(style.lineColour)); });
    // The speed limit, in the colour of the lines one mustn't cross
    if (style.limits) If(is(limit), () => { ink.assign(lettered.mul(wear)); albedo.assign(painted(style.edgeColour)); });
    if (style.tactile) If(is(tactile), () => {
      const stud = falling(0.3, 0.42, fract(at.div(0.075)).sub(0.5).length().mul(2)), near = falling(6, 16, far);
      albedo.assign(lin(style.tactile).mul(fine.g.mul(0.5).add(0.6)).mul(mix(1, stud.mul(0.5).add(0.7), near)));
    });
    If(is(grate), () => { albedo.assign(mix(vec3(0.002), vec3(0.05), step(0.4, fract(at.x.mul(6))))); });
    // An iron cover: a rim, and studs in rows
    const iron = float(0).toVar();
    If(is(cover), () => {
      const r = at.length(), stud = step(0.32, max(abs(fract(at.x.mul(4.5)).sub(0.5)), abs(fract(at.y.mul(4.5)).sub(0.5))));
      iron.assign(falling(0.97, 1, r));
      albedo.assign(mix(road.mul(0.6), vec3(0.055, 0.052, 0.05).mul(mix(1, stud.mul(0.6).add(0.5), falling(8, 22, far))).mul(step(abs(r.sub(0.88)), 0.025).mul(0.8).oneMinus()), iron));
    });

    // Water stands in ruts, along the kerb and where the road has sunk. Its edge runs between
    // the stones, whose tops stick out.
    const level = big.r.mul(0.5).add(mid.r.mul(0.34)).add(fine.r.mul(0.1)).add(rut.mul(0.075)).add(gutter.mul(0.15)).add(mended.b.mul(0.09)).sub(select(paved, gap.mul(-0.03).add(0.06).add(odd.mul(0.05)), 0));
    const brim = float(0.8 - wet.puddles * 0.4), pool = smoothstep(brim, brim.add(0.045), level.add(stones.b.oneMinus().mul(0.035))).mul(u.wet).toVar();
    const deep = smoothstep(brim.add(0.005), brim.add(0.035), level).toVar(); // small puddles are shallow: the stones under the water still break up what it mirrors
    // A puddle hardly wider than a stride is only damp road, or it would lie there as a dark blot.
    const round = noiseAt(p.xz, 12).level(6).r.sub(mid.r).mul(0.34).add(level), broad = smoothstep(brim.sub(0.015), brim.add(0.03), round).toVar();
    pool.mulAssign(broad.mul(0.9).add(0.1));
    const damp = saturate(smoothstep(0.25, 0.75, big.g.mul(0.55).add(mid.g.mul(0.3)).add(rut.mul(0.12)).add(level.mul(0.2))).mul(0.75).add(wet.damp - 0.35)).mul(u.wet).toVar();
    albedo.mulAssign(damp.mul(0.4).oneMinus().mul(pool.mul(0.1).oneMinus()));

    // The car keeps the light off the ground under it, and most of all where its wheels stand.
    const n = vec3(0, 1, 0), from = p.xz.sub(u.carAt.xz), along = dot(from, u.carTo), side = from.x.mul(u.carTo.y).sub(from.y.mul(u.carTo.x));
    const edgeOf = (a, b) => vec2(max(abs(along).sub(a), 0), max(abs(side).sub(b), 0)).length();
    const under = falling(-0.05, 0.42, edgeOf(1.6, 0.56)).mul(0.8), tyres = falling(0, 0.16, vec2(max(abs(abs(along).sub(1.2)).sub(0.12), 0), max(abs(abs(side).sub(0.755)).sub(0.07), 0)).length());
    const shaded = under.max(tyres.mul(0.95)).toVar(), lit = lightOn(p, n).mul(shaded.oneMinus()).add(brakeGlow(p, n).mul(shaded).mul(0.6)); // the tail lamps reach under the bumper

    // How the surface leans. What the picture has already averaged away comes back as spread.
    const tilt = stones.rg.mul(2).sub(1).mul(TILT), lost = stones.a.mul(2 * TILT * TILT).sub(tilt.dot(tilt)).max(0);
    const bumpy = mix(mix(float(0.36), float(0.15), damp), float(0.12), max(ink.mul(0.55), iron)).mul(mended.g.mul(0.45).add(mended.r.mul(0.5)).min(0.7).oneMinus()).mul(select(paved, 0.32, 1)).toVar(), wetter = pool.mul(mix(float(0.6), float(0.985), deep)).oneMinus().toVar();
    const lean = tilt.mul(bumpy).mul(wetter).add(select(is(pavement), vec2(odd.sub(0.5), hash2(number.add(9.1)).sub(0.5)).mul(0.014).mul(pool.oneMinus()), vec2(0))).toVar();
    If(pool.greaterThan(0.3).and(far.lessThan(RIPPLES)), () => { lean.addAssign(rings(p.xz).mul(pool).mul(falling(RIPPLES * 0.4, RIPPLES, far))); });
    const spread = sqrt(lost).mul(0.72).mul(bumpy).mul(wetter).add(mix(float(0.035), far.mul(0.0007).add(0.0025).min(0.03), pool.mul(deep))).toVar();

    // Water reflects little of what is seen from above and nearly all of what is seen at a slant.
    const slant = saturate(view.y.negate().add(spread.mul(0.55))).oneMinus(), film = mix(damp.mul(0.8).add(0.2), float(1), pool);
    // Close to the eye the film of water has gaps, or the road there would be one smooth cloud of colour.
    const patchy = smoothstep(0.36, 0.64, fine.r.add(mid.b).mul(0.5)).mul(0.85).add(0.4).mul(stones.b.oneMinus().mul(1.1).add(0.5)), broken = mix(float(1), patchy, falling(6, 20, far).mul(pool.oneMinus()).mul(select(paved, 0.2, 0.5)));
    const back = pow(slant, mix(float(3.2), float(5), pool)).mul(0.96).add(0.03).mul(film).mul(broken).mul(select(paved, 0.8, 1)).mul(shaded.mul(0.75).oneMinus());
    const mirrored = shining(p, view, lean, spread).toVar(), light = albedo.mul(lit).mul(back.oneMinus()).toVar();
    // Drops never leave standing water quite smooth, so where it mirrors something dark it still
    // holds a little of all that is lit round it. So does the road behind the car, which
    // mirrors the car's dark underside.
    const behind = falling(1, 2.6, abs(side)).mul(falling(2.5, 9, along.negate())).mul(smoothstep(1.5, 4, along.negate())), dull = behind.mul(0.8).max(pool.mul(deep.mul(broad).oneMinus()).mul(0.4)).toVar();
    If(dull.greaterThan(0.01), () => { mirrored.assign(mirrored.max(seenAlong(p, normalize(vec3(view.x, view.y.negate().add(0.35), view.z))).mul(dull))); });
    light.addAssign(mirrored.mul(back));
    // The car's own lamps. Its beam grazes the road and catches the sides of the stones that
    // face it, and its tail lamps leave two red streaks behind it.
    If(from.length().lessThan(60), () => {
      const bed = tilt.mul(bumpy).mul(-2.2), facing = dot(normalize(vec3(bed.x, 1, bed.y)), normalize(u.headAt.sub(p))).max(0).add(sqrt(lost).mul(0.36).mul(bumpy)).add(0.0175); // under water too
      light.addAssign(beamAt(p).mul(facing).mul(albedo.mul(1.2).add(0.02)).mul(pool.mul(0.45).oneMinus()));
      If(along.lessThan(-1.9), () => {
        const across = vec3(u.carTo.y, 0, u.carTo.x.negate()).mul(0.6);
        const red = glint(p, view, lean, spread, u.tailAt.add(across)).add(glint(p, view, lean, spread, u.tailAt.sub(across)));
        light.addAssign(vec3(1, 0.03, 0.015).mul(red.mul(film).mul(u.brake.mul(2.6).add(0.8)))).addAssign(brakeGlow(p, n).mul(stones.b.mul(0.09).add(0.02)));
      });
    });
    return light;
  });

  // Strips are laid in either direction along a street, so their corners go round either way.
  return shading.material('ground', { shade, side: DoubleSide });
}
