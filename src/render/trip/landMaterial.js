// What the land looks like: grass, forest floor, scree, rock in its layers, snow, and the
// gravel and wet stones along water. Everything follows from where a place is, how
// steep it is and what grows there, so pieces of land meet without a seam.
//
// All patterns repeat within PERIOD metres (light.js), because the origin moves by that.

import { Fn, If, abs, cameraPosition, dFdx, dFdy, float, max, mix, normalize, pow, saturate, smoothstep, texture, vec2, vec3 } from 'three/tsl';
import { falling, lin } from '../shading.js';

// colours: see looks/rockies.js. snow: metres above the valley.
export function createLandPaint(shading, detail, { colours: c, snow }) {
  const { noiseAt, day } = shading,  turf = (at, size) => texture(detail.turf, at.div(size));
  const lean = t => t.rg.sub(0.5).mul(2);

  // The colour of grass, without its relief: greener in some places, straw in others
  const grassAt = Fn(([p]) => {
    const large = noiseAt(p.xz, 1024), middle = noiseAt(p.xz, 128), small = noiseAt(p.xz, 16);
    return mix(lin(c.grass), lin(c.straw), saturate(large.r.mul(0.7).add(middle.r.mul(0.6)).add(small.g.mul(0.3)).sub(0.42).mul(2.2)).mul(0.8));
  });

  // p: the place; slope: metres up for each along x and z; cover: how thick the trees stand; shore:
  // metres above the water next to it; valley: how high the valley lies. Returns the light it sends.
  const land = Fn(([p, slope, cover, shore, valley, open]) => {
    const far = cameraPosition.distance(p).toVar(), near = falling(60, 260, far).toVar(), mid = falling(700, 2600, far).toVar();
    const n0 = normalize(vec3(slope.x.negate(), 1, slope.y.negate())).toVar(), steep = n0.y.oneMinus().toVar(), up = p.y.sub(valley).toVar();
    const large = noiseAt(p.xz, 1024).toVar(), middle = noiseAt(p.xz, 128).toVar(), small = noiseAt(p.xz, 16).toVar();

    // ---- Rock: its relief is laid on from the side it faces ----
    const sideX = pow(abs(n0.x), 3), sideZ = pow(abs(n0.z), 3), top = pow(n0.y, 4), all = sideX.add(sideZ).add(top);
    // Most of the picture is level ground, which needs none of it. How fast it changes across the
    // picture has to be asked before the choice.
    const px = dFdx(p).toVar(), pz = dFdy(p).toVar(), highs = float(0.5).toVar(), rubbleHigh = float(0.5).toVar(), nRock = n0.toVar();
    const rock = (axes, size) => texture(detail.rock, p[axes].div(size)).grad(px[axes].div(size), pz[axes].div(size));
    const relief = size => {
      const a = rock('zy', size).toVar(), b = rock('xy', size).toVar(), t = rock('xz', size).toVar(), wx = sideX.div(all), wz = sideZ.div(all), wy = top.div(all);
      return { lean: vec3(lean(b).x.mul(wz).add(lean(t).x.mul(wy)), lean(a).y.mul(wx).add(lean(b).y.mul(wz)), lean(a).x.mul(wx).add(lean(t).y.mul(wy))), high: a.b.mul(wx).add(b.b.mul(wz)).add(t.b.mul(wy)) };
    };
    If(steep.greaterThan(0.055).or(up.greaterThan(330)).or(shore.lessThan(2.8)), () => {
      const giant = relief(1024), broad = relief(256), close = relief(32), fine = relief(4);
      highs.assign(giant.high.mul(0.5).add(broad.high.mul(0.35)).add(close.high.mul(0.15)));
      rubbleHigh.assign(broad.high);
      nRock.assign(normalize(n0.sub(giant.lean.mul(1.05)).sub(broad.lean.mul(0.85).mul(mid.mul(0.6).add(0.4))).sub(close.lean.mul(0.7).mul(mid)).sub(fine.lean.mul(0.45).mul(near))));
    });
    // Layers of stone, a little tilted, some pale and some dark
    const layer = p.y.add(p.x.mul(0.12)).add(large.r.mul(90)).toVar(), bands = noiseAt(vec2(layer.mul(1.6), p.x.add(p.z).mul(0.03)), 512).g.mul(0.6).add(noiseAt(vec2(layer.mul(2), p.x.sub(p.z).mul(0.06)), 128).g.mul(0.4)).toVar();
    const stone = mix(lin(c.rockDark), lin(c.rock), smoothstep(0.3, 0.68, bands)).toVar();
    stone.assign(mix(stone, lin(c.rockWarm), smoothstep(0.5, 0.72, large.g).mul(0.55)));
    stone.mulAssign(highs.mul(0.95).add(0.42));

    // ---- Soft ground ----
    const lumps = turf(p.xz, 64).toVar(), tufts = turf(p.xz, 8).toVar(), blades = turf(p.zx, 2).toVar();
    const nSoft = normalize(n0.sub(vec3(lean(lumps).x, 0, lean(lumps).y).mul(0.32).mul(mid)).sub(vec3(lean(tufts).x, 0, lean(tufts).y).mul(0.45).mul(near)).sub(vec3(lean(blades).y, 0, lean(blades).x).mul(0.4).mul(falling(8, 45, far)))).toVar();
    const grass = grassAt(p).mul(tufts.b.mul(0.8).add(0.55)).mul(blades.b.mul(near).mul(0.5).add(near.mul(-0.25)).add(1)).toVar();
    // On slopes further off, where no blade can be seen, it is a patchwork of low bushes, grass and bare spots.
    const wild = smoothstep(0.012, 0.05, steep).mul(smoothstep(120, 420, far)).toVar(), brush = turf(p.xz, 128).toVar(), patches = brush.b.mul(0.55).add(lumps.a.mul(0.45)).add(middle.g.sub(0.5).mul(0.6)).toVar();
    grass.assign(mix(grass, mix(mix(lin(c.straw).mul(0.62), lin(c.grass).mul(0.8), smoothstep(0.22, 0.45, patches)), lin(c.wood).mul(0.75), smoothstep(0.42, 0.66, patches)).mul(lumps.b.mul(0.6).add(0.62)), wild));
    const floor = mix(lin(c.needles), lin(c.moss), smoothstep(0.35, 0.7, middle.r)).mul(tufts.b.mul(0.7).add(0.55));
    // Beyond the trees that are drawn, the wood is a colour with a rough top.
    const woods = smoothstep(0.24, 0.5, cover.add(middle.g.sub(0.5).mul(0.35))).toVar(), away = smoothstep(260, 900, far).toVar(), crowns = turf(p.xz, 64);
    const canopy = mix(lin(c.woodDark), lin(c.wood), crowns.b.mul(0.8).add(large.g.mul(0.4)).clamp()).mul(crowns.a.mul(0.9).add(0.35));
    const soft = mix(grass, mix(floor, canopy, away), woods).toVar();
    // Above the last trees the grass grows thin and grey.
    soft.assign(mix(soft, lin(c.alpine).mul(tufts.b.mul(0.7).add(0.6)), smoothstep(520, 820, up.add(large.g.sub(0.5).mul(300))).mul(woods.oneMinus())));
    const normal = mix(nSoft, normalize(n0.sub(vec3(lean(crowns).x, 0, lean(crowns).y).mul(1.1))), woods.mul(away)).toVar();

    // ---- Loose stones, on slopes under rock and along water ----
    const pebbles = texture(detail.gravel, p.xz.div(4)).toVar(), rubble = mix(lin(c.scree), lin(c.screeDark), rubbleHigh.mul(0.7).add(small.g.mul(0.5)).clamp()).mul(mix(1, pebbles.b.mul(0.7).add(pebbles.a.mul(0.5)).add(0.25), near)).toVar();
    rubble.mulAssign(mix(1, brush.b.mul(0.55).add(lumps.a.mul(0.5)).add(rubbleHigh.mul(0.5)).add(0.12), wild));
    const loose = smoothstep(0.16, 0.24, steep.add(patches.sub(0.4).mul(0.14).mul(wild)).add(highs.sub(0.5).mul(0.18)).add(smoothstep(300, 900, up).mul(0.1))).mul(woods.oneMinus().mul(0.75).add(0.25)).toVar();
    const bank = falling(0.7, 1.9, shore.add(middle.g.sub(0.5).mul(1.6))).mul(falling(0.3, 0.5, steep)).toVar();
    const colour = mix(mix(soft, rubble, loose), mix(lin(c.gravel), lin(c.gravelDark), pebbles.a.mul(0.6).add(small.g.mul(0.5)).clamp()).mul(pebbles.b.mul(0.5).add(0.6)), bank).toVar();
    normal.assign(normalize(mix(normal, nRock, max(loose.mul(0.6), bank.mul(0.3)))));

    // Cliffs
    // Ledges run level across a face: each layer that wears away less stands out as a step.
    const ledge = noiseAt(vec2(layer, p.x.add(p.z).mul(0.045)), 128).g.mul(0.6).add(noiseAt(vec2(layer.mul(1.3), p.x.sub(p.z).mul(0.09)), 64).g.mul(0.4)).sub(0.5).toVar(), high = smoothstep(450, 1000, up).toVar();
    const bare = smoothstep(0.24, 0.35, steep.add(highs.sub(0.5).mul(0.24)).add(ledge.mul(high).mul(0.3)).add(high.mul(0.1))).toVar();
    colour.assign(mix(colour, stone, bare));
    normal.assign(normalize(mix(normal, nRock, bare)));

    // Snow lies where it is high, but not where it is too steep, longer in hollows and out of the sun.
    const cold = up.add(large.g.sub(0.5).mul(340)).add(highs.sub(0.5).mul(-260)).add(n0.z.mul(110)).toVar();
    const holds = falling(0.17, 0.27, steep.add(highs.sub(0.5).mul(0.34)).add(ledge.mul(0.55)).sub(smoothstep(200, 1100, cold.sub(snow)).mul(0.09)));
    const white = smoothstep(snow - 60, snow + 130, cold).mul(holds).toVar(), nSnow = normalize(mix(n0, nRock, 0.45));
    colour.assign(mix(colour, vec3(0.83, 0.86, 0.9), white));
    normal.assign(normalize(mix(normal, nSnow, white)));

    // Wet at the water's edge, and dark under it
    const wet = falling(0.05, 0.4, shore.add(small.g.sub(0.5).mul(0.3)));
    colour.mulAssign(wet.mul(0.5).oneMinus());

    // Hollows see less sky. Under trees there is less of everything.
    const sky = mix(1, highs.mul(0.9).add(0.45).min(1), max(bare, loose)).mul(woods.mul(away.oneMinus()).mul(0.4).oneMinus()).mul(mix(1, crowns.b.mul(0.7).add(0.35), woods.mul(away)));
    return colour.mul(shading.sunOn(p, normal, open).mul(mix(1, crowns.b.mul(0.8).add(0.4), woods.mul(away))).add(shading.ambient(normal, sky)).add(shading.lampsOn(p, normal)));
  });
  return Object.assign((...at) => land(...at), { grass: grassAt });
}
