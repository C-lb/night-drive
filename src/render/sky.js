// The night above the town: cloud lit from below, and far-off hills and towers.

import { BackSide, Mesh, SphereGeometry } from 'three/webgpu';
import { Fn, abs, atan, cameraPosition, float, floor, fract, mix, normalize, positionLocal, positionWorld, smoothstep, step, vec2, vec3 } from 'three/tsl';
import { hash1, hash2, lin } from './shading.js';

export function createSky(shading) {
  const { airColour, noiseAt, look: { sky } } = shading;
  const shade = Fn(() => {
    const dir = normalize(positionWorld.sub(cameraPosition)).toVar(), up = dir.y.max(0.001), round = atan(dir.x, dir.z).div(6.28318).add(0.5).toVar();
    const base = airColour(dir).toVar();
    const spot = dir.xz.div(up.add(0.22)), cloud = noiseAt(spot.mul(0.9), 3).level(1).r.mul(0.65).add(noiseAt(spot.mul(1.1).add(0.3), 0.9).level(1).g.mul(0.35));
    base.assign(mix(base, lin(sky.cloud), smoothstep(0.35, 0.8, cloud).mul(smoothstep(0.03, 0.3, dir.y)).mul(0.75)));
    // Hills, then two rows of towers with lit windows, each paler with distance
    const hill = noiseAt(vec2(round.mul(8), 0.31), 4).level(0).r.mul(sky.hills.height);
    const onHill = step(up, hill), lamp = step(0.9965, hash2(floor(vec2(round.mul(1500), up.mul(420))))).mul(sky.hills.lights);
    base.assign(mix(base, mix(lin(sky.hills.colour), airColour(dir), 0.72).add(lin(0xffd9a0).mul(lamp)), onHill));
    for (const [count, tall, fade, seed] of [[260, 0.75, 0.62, 3.1], [150, 1, 0.45, 7.7]]) {
      const at = round.mul(count), n = floor(at), high = hash1(n.mul(0.0173).add(seed)).pow(2).mul(sky.skyline * tall).add(0.012), wide = hash1(n.mul(0.031).add(seed)).mul(0.35).add(0.6);
      const inTower = step(up, high).mul(step(abs(fract(at).sub(0.5)).mul(2), wide));
      const cell = floor(vec2(fract(at).mul(7), up.mul(330))), window = step(0.72, hash2(cell.add(n.mul(3.7)))).mul(smoothstep(0, 0.02, up));
      const wall = mix(vec3(0.004, 0.005, 0.009), airColour(dir), fade).add(mix(lin(0xffdca8), lin(0xd8ecff), hash1(n.mul(0.077))).mul(window).mul(0.1));
      base.assign(mix(base, wall, inTower));
    }
    return base;
  });
  const material = shading.material('sky', { position: positionLocal.mul(1500).add(cameraPosition), shade, side: BackSide, air: false, depthWrite: false, height: float(400) });
  const mesh = new Mesh(new SphereGeometry(1, 48, 24), material);
  Object.assign(mesh, { name: 'sky', frustumCulled: false, renderOrder: 10 });
  return mesh;
}
