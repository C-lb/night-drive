// Wet road, pavement and paint. The reflection is a picture of the city upside down
// (mirror.js), read several times up and down the screen so that it smears towards the
// eye as it does on a wet street, and more where the surface is rough.

import { DoubleSide } from 'three/webgpu';
import { Fn, If, Loop, abs, attribute, cameraPosition, clamp, dot, float, floor, fract, max, min, mix, mod, positionWorld, pow, saturate, screenUV, select, smoothstep, step, texture, varying, vec2, vec3 } from 'three/tsl';
import { MARK } from './content.js';
import { PERIOD } from './lightGrid.js';
import { falling, flat, hash2, lin } from '../shading.js';

const { asphalt, white, yellow, pavement, kerb, hatch, word, grate, tactile } = MARK;

// Patterns are laid from where the origin is, which jumps by PERIOD metres now and then, so
// each must fit into PERIOD a whole number of times.
export const SLAB = 0.4, SLABS = Math.round(PERIOD / SLAB), HATCH = 2.56, PATCH = 6;

export function createGroundMaterial(shading, { mirror, words }) {
  const { u, look, noiseAt, lightOn, brakeGlow, grain } = shading, style = look.streets;

  const mirrored = Fn(([uv, rough, slope, low, seed]) => {
    // The first look says how high the thing reflected is, and so how blurred it should be.
    const first = texture(mirror, uv).level(0), high = first.a.max(0.02), beyond = high.div(slope), spread = saturate(beyond.div(low.add(beyond))).mul(rough).toVar();
    const sum = first.rgb.min(vec3(9)).mul(0.6).toVar(), weight = float(0.6).toVar();
    Loop(u.taps, ({ i }) => {
      const at = float(i).add(seed).div(float(u.taps)), away = at.mul(2).sub(1), k = float(1).sub(abs(away).mul(0.75));
      const wander = fract(seed.mul(7.13).add(float(i).mul(0.618))).sub(0.5);
      const spot = uv.add(vec2(wander.mul(0.05), away.mul(0.3).sub(abs(away).mul(0.04))).mul(spread));
      sum.addAssign(texture(mirror, clamp(spot, 0.002, 0.998)).level(spread.mul(5).min(3)).rgb.min(vec3(9)).mul(k));
      weight.addAssign(k);
    });
    return sum.div(weight);
  });

  const shade = Fn(() => {
    const mark = flat(attribute('mark', 'vec3').x), at = varying(attribute('mark', 'vec3').yz), p = positionWorld, is = k => abs(mark.sub(k)).lessThan(0.5);
    const big = noiseAt(p.xz, 48).toVar(), mid = noiseAt(p.xz, 12).toVar(), fine = noiseAt(p.xz, 3).toVar(), grit = noiseAt(p.xz, 0.75).toVar();

    const paved = is(pavement).or(is(kerb)), painted = is(white).or(is(yellow)).or(is(hatch)).or(is(word));
    // Road: patches from digging, tyre-worn lanes, grit
    const patch = smoothstep(0.62, 0.66, noiseAt(floor(p.xz.div(PATCH)).mul(PATCH), 384).level(0).g).toVar(), worn = mid.g.mul(0.5).add(big.r.mul(0.5));
    const road = mix(lin(0x3a3b3e), lin(0x545457), worn).mul(grit.b.mul(0.7).add(0.62)).mul(patch.mul(0.35).oneMinus());
    const albedo = road.toVar(), ink = float(0).toVar();

    // Paving slabs, 0.4 by 0.4 m
    const slab = p.xz.div(SLAB), edge = min(fract(slab).x.min(fract(slab).x.oneMinus()), fract(slab).y.min(fract(slab).y.oneMinus()));
    const soften = p.sub(cameraPosition).length().mul(0.0035).add(0.02);
    const joint = mix(float(0.55), float(1), smoothstep(0, soften, edge).max(saturate(soften.mul(4).sub(0.4))));
    const stone = mix(lin(0x67625b), lin(0x8a847b), hash2(mod(floor(slab), SLABS))).mul(joint).mul(fine.g.mul(0.5).add(0.6));

    If(is(pavement), () => { albedo.assign(stone); });
    If(is(kerb), () => { albedo.assign(lin(0x8d8a83).mul(fine.g.mul(0.5).add(0.6))); });
    // Paint wears off where tyres run over it.
    const wear = smoothstep(0.18, 0.5, fine.g.mul(0.6).add(mid.r.mul(0.5)));
    If(is(white), () => { ink.assign(wear); albedo.assign(mix(road, lin(style.lineColour), wear.mul(0.88))); });
    If(is(yellow), () => { ink.assign(wear); albedo.assign(mix(road, lin(style.edgeColour), wear.mul(0.88))); });
    If(is(hatch), () => {
      const line = d => falling(0.055, 0.075, abs(fract(d.div(HATCH)).sub(0.5)).mul(HATCH).div(1.414));
      ink.assign(line(p.x.add(p.z)).max(line(p.x.sub(p.z))).mul(wear));
      albedo.assign(mix(road, lin(style.edgeColour), ink.mul(0.85)));
    });
    const painting = texture(words, at).r.toVar();
    If(is(word), () => { ink.assign(painting.mul(wear)); albedo.assign(mix(road, lin(style.lineColour), ink.mul(0.88))); });
    If(is(grate), () => { albedo.assign(mix(vec3(0.004), vec3(0.09), step(0.4, fract(at.x.mul(6))))); });

    // Water: everywhere damp, standing in the low places and along the kerb
    const pool = smoothstep(0.52, 0.66, big.r.mul(0.62).add(mid.r.mul(0.38))).mul(u.wet).mul(select(paved, 0.55, 1)).toVar();
    const damp = mix(0.55, 1, big.g).mul(u.wet);
    albedo.mulAssign(damp.mul(0.35).oneMinus().mul(pool.mul(0.35).oneMinus()));

    const n = vec3(0, 1, 0), eye = cameraPosition.sub(p), far = eye.length(), slope = eye.y.div(far).max(0.02).toVar();
    // The car keeps the light off the ground under it, and most of all where its wheels stand.
    const from = p.xz.sub(u.carAt.xz), along = dot(from, u.carTo), side = from.x.mul(u.carTo.y).sub(from.y.mul(u.carTo.x));
    const edgeOf = (a, b) => vec2(max(abs(along).sub(a), 0), max(abs(side).sub(b), 0)).length();
    const under = falling(-0.05, 0.3, edgeOf(1.6, 0.56)).mul(0.5), tyres = falling(0, 0.16, vec2(max(abs(abs(along).sub(1.2)).sub(0.12), 0), max(abs(abs(side).sub(0.755)).sub(0.07), 0)).length());
    const shaded = under.max(tyres.mul(0.9)).toVar(), lit = lightOn(p, n).mul(shaded.oneMinus()).add(brakeGlow(p, n).mul(shaded)); // the tail lamps reach under the bumper

    const rough = mix(mix(float(0.62), float(0.38), damp), float(0.05), pool).add(grit.b.sub(0.5).mul(0.1)).mul(ink.mul(0.2).add(1));
    const ripple = vec2(fine.g.sub(0.5), mid.g.sub(0.5)).mul(mix(0.022, 0.004, pool));
    const back = mirrored(vec2(screenUV.x.oneMinus(), screenUV.y).add(ripple), rough, slope, far, grain);
    const fresnel = pow(slope.oneMinus(), 4.2), shine = mix(mix(0.05, 0.5, fresnel), mix(0.1, 0.95, fresnel), pool).mul(damp.mul(0.5).add(0.5)).mul(select(paved, 0.62, 1))
      .mul(falling(0.2, 1.6, edgeOf(1.7, 0.5)).mul(0.6).oneMinus()); // the wheels break up the water, so the dark tail of the car doesn't stand in it
    return albedo.mul(lit).mul(shine.mul(0.5).oneMinus()).add(back.mul(shine).mul(shaded.mul(0.35).oneMinus()));
  });

  // Strips are laid in either direction along a street, so their corners go round either way.
  return shading.material('ground', { shade, side: DoubleSide });
}
