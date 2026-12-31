// Everything built from boxes: air conditioners, pipes, bamboo, railings, crates and more.
// The kind says what is drawn on its faces (KIND in content.js).

import { Fn, If, abs, attribute, cameraPosition, dot, float, floor, fract, max, min, mix, normalize, positionWorld, reflect, saturate, select, smoothstep, step, varying, vec2, vec3 } from 'three/tsl';
import { drawExtras, trains } from './boxExtras.js';
import { KIND } from './content.js';
import { falling, flat, hash1, hash2, lin, toLinear, turn } from '../shading.js';

export function createBoxMaterial(shading) {
  const { noiseAt, lightOn, seenAlong } = shading;
  const a = attribute('a', 'vec4'), b = attribute('b', 'vec4'), dress = attribute('dress', 'vec4'), local = attribute('position', 'vec3'), facing = attribute('normal', 'vec3');
  const still = turn(local.mul(b.xyz), a.w, b.w).add(a.xyz), position = shading.look.boxes?.includes('train') ? trains(shading.u, { dress, position: still }) : still;

  const shade = Fn(() => {
    const kind = flat(dress.w.mul(255)), tint = flat(toLinear(dress.xyz)).toVar(), size = flat(b.xyz), yaw = flat(a.w), pitch = flat(b.w), side = flat(facing);
    const inside = varying(local.mul(b.xyz)).toVar(), seed = flat(fract(a.x.mul(3.7).add(a.z.mul(5.1)).add(a.y.mul(1.3)))), p = positionWorld, is = k => abs(kind.sub(k)).lessThan(0.5);
    const view = normalize(p.sub(cameraPosition)), far = p.sub(cameraPosition).length();
    // Places on a face: across it and up it, from its middle, in metres
    const onX = abs(side.x), onY = abs(side.y), at = mix(mix(inside.xy, inside.zy, onX), inside.xz, onY).toVar(), whole = mix(mix(size.xy, size.zy, onX), size.xz, onY).toVar();
    const front = step(0.5, side.z), close = falling(12, 60, far).toVar();

    // Poles are rounded by their normals alone.
    const round = is(KIND.round).or(is(KIND.bamboo)), long = select(size.y.greaterThan(max(size.x, size.z)), vec3(0, 1, 0), select(size.x.greaterThan(size.z), vec3(1, 0, 0), vec3(0, 0, 1)));
    const bent = inside.div(size).mul(long.oneMinus());
    const n = turn(select(round, normalize(bent.add(vec3(0.0001))), side), yaw, pitch).toVar(), lit = lightOn(p, n).toVar();
    const dirt = noiseAt(at.add(seed.mul(30)), 3).toVar(), colour = tint.mul(dirt.g.mul(0.22).add(dirt.b.mul(0.2)).add(0.66)).toVar(), glow = vec3(0).toVar(), shine = float(0.05).toVar();

    If(is(KIND.unit), () => {
      // An air conditioner: slats, and a fan behind its grille
      const r = at.sub(vec2(whole.x.mul(-0.14), 0)).length().div(whole.y.mul(0.4)), rings = smoothstep(0.3, 0.6, abs(fract(r.mul(6)).sub(0.5)).mul(2));
      const fan = mix(vec3(0.02), colour.mul(0.55), mix(float(0.35), rings, close)), face = mix(mix(colour, fan, step(r, 1)), colour.mul(0.45), step(0.6, fract(at.y.mul(22))).mul(step(whole.x.mul(0.26), at.x)).mul(close));
      const slats = mix(colour, colour.mul(0.4), step(0.55, fract(at.y.mul(18))).mul(step(abs(at.y), whole.y.mul(0.36))).mul(close));
      colour.assign(select(front.greaterThan(0.5), face, slats).mul(mix(1, 0.55, saturate(at.y.div(whole.y).negate().add(dirt.a.sub(0.5))))));
    });
    If(is(KIND.metal), () => { shine.assign(0.16); });
    If(is(KIND.bamboo), () => { const along = dot(inside, long); colour.mulAssign(step(0.05, fract(along.div(0.42).add(seed))).mul(0.45).add(0.6)); });
    If(is(KIND.netting), () => {
      const weave = max(step(0.82, fract(at.x.div(0.06))), step(0.82, fract(at.y.div(0.06)))), fold = at.x.mul(3).add(dirt.r.mul(5)).sin().mul(0.2).add(0.8);
      colour.assign(tint.mul(fold).mul(mix(float(0.8), weave.mul(0.7).add(0.55), close)));
      lit.addAssign(shading.lightAt(p.sub(n.mul(2))).mul(0.5)); // light comes through it
    });
    If(is(KIND.tube), () => { glow.assign(tint.mul(5.5)); });
    If(is(KIND.edge), () => { glow.assign(tint.mul(3)); });
    If(is(KIND.lamp), () => { glow.assign(tint.mul(mix(7, 2.4, step(0, side.y)))); });
    If(is(KIND.canvas), () => { const stripe = step(0.5, fract(at.x.div(0.5))); colour.assign(mix(tint, vec3(0.6, 0.58, 0.52), stripe.mul(step(0.45, seed))).mul(dirt.r.mul(0.5).add(0.55))); lit.addAssign(shading.lightAt(p.sub(vec3(0, 1.5, 0))).mul(0.35)); });
    If(is(KIND.concrete).or(is(KIND.roof)), () => { colour.mulAssign(dirt.a.mul(0.3).add(0.72).mul(noiseAt(at.add(seed.mul(17)), 9).r.mul(0.5).add(0.68))); });
    If(is(KIND.roof), () => {
      // Wet felt under the glow of the clouds, with water standing on it
      const pool = smoothstep(0.5, 0.62, noiseAt(at.add(seed.mul(41)), 7).r);
      colour.mulAssign(mix(1, 0.4, pool));
      lit.addAssign(lin(shading.look.sky.low).mul(0.7));
      shine.assign(mix(0.06, 0.5, pool));
    });
    If(is(KIND.crate), () => { const slat = step(0.22, fract(at.y.div(0.11))), ends = step(abs(at.x), whole.x.mul(0.44)); colour.mulAssign(mix(1, 0.18, slat.oneMinus().mul(ends).mul(onY.oneMinus()))); });
    If(is(KIND.leaves), () => { const leaf = hash2(floor(at.div(0.07)).add(seed)); colour.assign(mix(vec3(dot(tint, vec3(0.3, 0.6, 0.1))), tint, 0.45).mul(leaf.mul(0.95).add(0.3))); });
    If(is(KIND.cloth), () => { colour.mulAssign(at.x.mul(18).sin().mul(0.2).add(0.8)); lit.addAssign(shading.lightAt(p.sub(n.mul(2))).mul(0.4)); });
    If(is(KIND.cage), () => {
      // Window bars, with what people keep behind them
      const bars = max(step(0.86, fract(at.x.div(0.11))), step(0.9, fract(at.y.div(0.3)))), stuff = floor(at.div(vec2(0.3, 0.24))), thing = hash2(stuff.add(seed.mul(9)));
      const kept = mix(vec3(0.015), mix(vec3(0.3, 0.12, 0.08), vec3(0.1, 0.22, 0.2), hash1(thing)), step(0.6, thing).mul(step(at.y, whole.y.mul(0.12))));
      colour.assign(mix(mix(kept, tint, 0.4), mix(kept, tint, bars), close));
    });
    If(is(KIND.ridged), () => { colour.mulAssign(mix(float(0.75), fract(at.x.div(0.16)).mul(6.283).sin().mul(0.3).add(0.7), close)); colour.assign(mix(colour, lin(0x7a4424), smoothstep(0.55, 0.8, dirt.r).mul(0.7))); });
    If(is(KIND.enamel).or(is(KIND.panel)), () => { shine.assign(0.1); colour.mulAssign(step(0.02, min(whole.x.mul(0.5).sub(abs(at.x)), whole.y.mul(0.5).sub(abs(at.y)))).mul(0.3).add(0.7)); });
    If(is(KIND.dark), () => { colour.mulAssign(0.6); });
    drawExtras(shading.look, is, { u: shading.u, shading, noiseAt, at, whole, front, onX, onY, seed, tint, dirt, view, far, n, p, colour, glow, lit });
    return colour.mul(lit).add(glow).add(seenAlong(p, reflect(view, n)).mul(shine));
  });
  return shading.material('boxes', { position, shade });
}
