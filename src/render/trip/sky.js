// The sky over the roadtrip: clear air, high broken cloud, the sun and the moon, stars, and
// on some nights the northern lights.

import { BackSide, Mesh, SphereGeometry } from 'three/webgpu';
import { Fn, If, abs, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, cross, exp, float, floor, fract, max, mix, normalize, positionLocal, positionWorld, sin, smoothstep, step, vec2, vec3, vec4 } from 'three/tsl';
import { falling, hash2 } from '../shading.js';

const FAR = 26000; // metres
const STARS = 105;  // cells from overhead to the horizon

export function createTripSky(shading) {
  const { airColour, noiseAt, day, u } = shading;

  // Cloud on a sheet overhead: how much there is at a place. Long torn streaks and some heaped banks
  const cloudAt = at => {
    const bend = noiseAt(at.mul(0.7), 7).level(0).rg.sub(0.5).mul(0.9), q = vec2(at.x.mul(0.8).add(at.y.mul(0.6)), at.y.mul(0.8).sub(at.x.mul(0.6)).mul(1.8)).add(bend);
    const large = noiseAt(q, 9).level(0).r, middle = noiseAt(q.add(3.1), 2.6).level(0).r, small = noiseAt(q, 1.1).level(0).g, fine = noiseAt(q, 0.36).level(0).g;
    return large.mul(0.5).add(middle.mul(0.28)).add(small.mul(0.15)).add(fine.mul(0.07));
  };

  // Each star is a soft dot somewhere in its own cell, never smaller than a pixel.
  const starlight = Fn(([dir]) => {
    const p = dir.xz.div(dir.y.max(0).add(1)).mul(STARS).toVar(), cell = floor(p).toVar(), pixel = p.fwidth().length().mul(0.4).toVar();
    const kind = hash2(cell.add(17.3)).toVar(), spot = vec2(hash2(cell.add(3.7)), hash2(cell.add(41.9))).mul(0.6).add(0.2), away = fract(p).sub(spot).length();
    const size = max(pixel, kind.pow(9).mul(0.03).add(0.03)).toVar(), bright = kind.pow(22).mul(2.4).add(0.05).mul(step(0.4, kind));
    return mix(vec3(1, 0.82, 0.66), vec3(0.72, 0.85, 1), hash2(cell.add(8.1))).mul(bright).mul(exp(away.div(size).pow(2).negate())).mul(float(0.04).div(size).pow(2).min(1));
  });

  // Curtains of light, low in the north: folds that drift, bright at the foot and fading upwards
  const aurora = Fn(([dir]) => {
    const sum = vec3(0).toVar(), away = dir.xz.div(dir.y.add(0.16)).toVar();
    for (const [offset, share] of [[0, 1], [0.35, 0.55]]) {
      const at = away.add(offset * 3), fold = noiseAt(vec2(at.x.mul(0.16).add(u.time.mul(0.0016)), offset), 1).level(0).r.sub(0.5).mul(3.4).add(sin(at.x.mul(0.8).add(u.time.mul(0.03))).mul(0.25));
      const over = at.y.sub(1.7 + offset).add(fold), curtain = exp(abs(over).mul(-1.5)).mul(smoothstep(-0.25, 0.12, over)), rays = noiseAt(vec2(at.x.mul(0.9).add(over.mul(0.1)), u.time.mul(0.01)), 2).level(0).g.mul(0.9).add(0.35);
      sum.addAssign(mix(vec3(0.05, 0.5, 0.2), vec3(0.24, 0.1, 0.42), smoothstep(0.1, 1.3, over)).mul(curtain).mul(rays).mul(share));
    }
    return sum.mul(smoothstep(0.03, 0.14, dir.y)).mul(falling(0.35, 0.75, dir.y)).mul(0.13);
  });

  const shade = Fn(() => {
    const dir = normalize(positionWorld.sub(cameraPosition)).toVar(), air = airColour(dir).toVar(), base = air.toVar(), up = dir.y.max(0);
    const sheet = dir.xz.div(up.add(0.13)).add(u.time.mul(0.0009)).toVar(), here = cloudAt(sheet).toVar(), cover = smoothstep(0.5, 0.74, here).mul(smoothstep(0.01, 0.17, dir.y)).toVar();
    const light = day.light.xz.div(day.light.xz.length().max(0.01)), thick = cloudAt(sheet.add(light.mul(0.12))).toVar(), lit = here.sub(thick).mul(4.2).add(0.6).clamp();
    const off = dir.dot(day.sun).oneMinus(), near = exp(off.mul(-3.5)), cloud = mix(day.shade, day.bright, lit).add(day.glow.mul(near).mul(cover.oneMinus()).mul(1.8)).add(vec3(0.045, 0.066, 0.1).mul(exp(dir.dot(day.moon).oneMinus().mul(-9)).mul(1.6).add(0.12)).mul(day.moonlit));
    base.assign(mix(base, cloud, cover.mul(0.8)));
    base.addAssign(day.disc.mul(exp(dir.distance(day.sun).div(0.0068).pow(2).negate())).mul(smoothstep(-0.006, 0.003, dir.y)).mul(cover.mul(0.75).oneMinus()));
    If(day.stars.greaterThan(0.001), () => {
      const open = cover.oneMinus().mul(day.stars).mul(smoothstep(0.01, 0.2, dir.y)).toVar();
      const side = normalize(cross(day.moon, vec3(0, 1, 0))), top = cross(side, day.moon), face = vec2(dir.dot(side), dir.dot(top)).div(0.0125).toVar(), disc = falling(0.94, 1.06, face.length()).mul(smoothstep(0.5, 0.9, dir.dot(day.moon))).toVar();
      const milky = exp(dir.dot(normalize(vec3(0.62, 0.38, -0.68))).div(0.2).pow(2).negate()).mul(noiseAt(dir.xz.mul(1.4).add(dir.y), 1).level(0).r.add(noiseAt(dir.xz.mul(2.1).sub(dir.y), 0.6).level(0).g.mul(0.6)).sub(0.35).max(0));
      base.addAssign(starlight(dir).add(vec3(0.013, 0.016, 0.024).mul(milky)).mul(open).mul(disc.oneMinus()));
      base.addAssign(aurora(dir).mul(day.stars).mul(cover.mul(0.7).oneMinus()));
      const seas = smoothstep(0.42, 0.62, noiseAt(face.mul(0.42).add(0.7), 2.4).level(0).r).mul(0.45).oneMinus();
      base.assign(mix(base, vec3(1.5, 1.56, 1.6).mul(seas).mul(smoothstep(-0.95, -0.2, face.x.add(face.y.mul(0.3)))).add(0.02), disc.mul(day.moonlit)));
    });
    return base;
  });
  // Behind everything, however far a camera sees
  const at = positionLocal.mul(FAR).add(cameraPosition), vertex = Fn(() => { const clip = cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(positionWorld, 1)).toVar(); return vec4(clip.xy, clip.w.mul(0.9999995), clip.w); })();
  const material = shading.material('sky', { position: at, vertex, shade, side: BackSide, air: false, depthWrite: false, height: float(400) });
  const mesh = new Mesh(new SphereGeometry(1, 48, 24), material);
  Object.assign(mesh, { name: 'sky', frustumCulled: false, renderOrder: 10 });
  return mesh;
}
