// The night above the town: cloud lit from below, and far-off hills and towers.

import { BackSide, Mesh, SphereGeometry } from 'three/webgpu';
import { Fn, abs, atan, cameraPosition, float, floor, fract, max, mix, normalize, positionLocal, positionWorld, smoothstep, step, vec2, vec3 } from 'three/tsl';
import { falling, hash1, hash2, lin } from './shading.js';

export function createSky(shading) {
  const { airColour, caughtAlong, noiseAt, look: { sky } } = shading;
  const shade = Fn(() => {
    const dir = normalize(positionWorld.sub(cameraPosition)).toVar(), up = dir.y.max(0.001), round = atan(dir.x, dir.z).div(6.28318).add(0.5).toVar();
    const base = airColour(dir).toVar();
    const spot = dir.xz.div(up.add(0.22)), cloud = noiseAt(spot.mul(0.9), 3).level(1).r.mul(0.65).add(noiseAt(spot.mul(1.1).add(0.3), 0.9).level(1).g.mul(0.35));
    base.assign(mix(base, lin(sky.cloud), smoothstep(0.35, 0.8, cloud).mul(smoothstep(0.03, 0.3, dir.y)).mul(0.5)));
    // Hills, then two rows of towers with lit windows, each paler with distance
    const hill = noiseAt(vec2(round.mul(8), 0.31), 4).level(0).r.mul(sky.hills.height);
    const onHill = step(up, hill), lamp = step(0.9965, hash2(floor(vec2(round.mul(1500), up.mul(420))))).mul(sky.hills.lights);
    base.assign(mix(base, mix(lin(sky.hills.colour), airColour(dir), 0.72).add(lin(0xffd9a0).mul(lamp)), onHill));
    for (const [count, tall, fade, seed] of [[260, 0.75, 0.86, 3.1], [150, 1, 0.76, 7.7]]) {
      const at = round.mul(count), n = floor(at), high = hash1(n.mul(0.0173).add(seed)).pow(2).mul(sky.skyline * tall).add(0.012), wide = hash1(n.mul(0.031).add(seed)).mul(0.35).add(0.6);
      const inTower = step(up, high).mul(step(abs(fract(at).sub(0.5)).mul(2), wide));
      const cell = floor(vec2(fract(at).mul(7), up.mul(330))), window = step(0.72, hash2(cell.add(n.mul(3.7)))).mul(smoothstep(0, 0.02, up));
      const wall = mix(vec3(0.004, 0.005, 0.009), airColour(dir), fade).add(mix(lin(0xffdca8), lin(0xd8ecff), hash1(n.mul(0.077))).mul(window).mul(0.1));
      base.assign(mix(base, wall, inTower));
    }
    // The town goes on below the horizon, out of sight.
    if (sky.below) base.assign(mix(base, airColour(dir), falling(-0.02, 0.012, dir.y)));
    // A tower of steel lattice, lit from below, with two lookouts
    if (sky.tower) {
      const { at, tall, colour } = sky.tower, x = fract(round.sub(at).add(0.5)).sub(0.5).mul(6.28318), h = up.div(tall), slim = h.oneMinus().max(0);
      const half = slim.pow(2.4).mul(0.21).add(slim.mul(0.045)).add(0.006).mul(tall), over = abs(x).div(half), leg = smoothstep(0.62, 0.72, over), brace = step(abs(fract(h.mul(26)).sub(0.5).abs().mul(2).sub(over)), 0.2), floors = step(fract(h.mul(26)), 0.14);
      const lookout = step(abs(h.sub(0.46)), 0.022).mul(step(abs(x), tall * 0.075)).max(step(abs(h.sub(0.72)), 0.014).mul(step(abs(x), tall * 0.036)));
      const mast = step(abs(x), tall * 0.006).mul(step(1, h)).mul(step(h, 1.12)), steel = max(max(leg, brace.mul(0.75)), floors.mul(0.7)).mul(step(over, 1)).mul(step(h, 1)), arch = step(0.055, h).max(step(0.6, over));
      base.assign(mix(base, lin(colour).mul(h.mul(-0.5).add(1.15)), steel.mul(arch).mul(0.85)));
      base.assign(mix(base, vec3(1, 0.86, 0.66), lookout));
      base.assign(mix(base, vec3(1, 0.1, 0.05), mast.mul(0.7)));
    }
    return base.add(caughtAlong(dir, float(100))); // or a gap between misty houses would be darker than they are
  });
  const material = shading.material('sky', { position: positionLocal.mul(1500).add(cameraPosition), shade, side: BackSide, air: false, depthWrite: false, height: float(400) });
  const mesh = new Mesh(new SphereGeometry(1, 48, 24), material);
  Object.assign(mesh, { name: 'sky', frustumCulled: false, renderOrder: 10 });
  return mesh;
}
