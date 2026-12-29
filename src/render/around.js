// What the car's paint and glass reflect: the city round it, on the six sides of a small
// cube. One side is drawn each frame, and each remembers where it was drawn from, so that
// signs slide over the paint without jumping when their side is drawn again.

import { CubeRenderTarget, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, PerspectiveCamera, Vector3 } from 'three/webgpu';
import { Fn, abs, cubeTexture, max, mix, normalize, renderGroup, select, smoothstep, uniformArray, vec3 } from 'three/tsl';

// The way three's CubeCamera looks on WebGPU, side by side: [up, towards]. The third
// kind of side, downwards, is left out: the road is dark, and wet.
const SIDES = { 0: [[0, -1, 0], [-1, 0, 0]], 1: [[0, -1, 0], [1, 0, 0]], 2: [[0, 0, 1], [0, 1, 0]], 4: [[0, -1, 0], [0, 0, 1]], 5: [[0, -1, 0], [0, 0, -1]] };
const ORDER = [4, 1, 2, 5, 0];
const NEAR = 9; // metres to a typical thing reflected

export function createAround(size = 160) {
  const target = new CubeRenderTarget(size, { type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter });
  target.texture.name = 'output';
  const middles = Array.from({ length: 6 }, () => new Vector3()), centres = uniformArray(middles, 'vec3').setGroup(renderGroup), cameras = {};
  for (const [side, [up, to]] of Object.entries(SIDES)) {
    const camera = new PerspectiveCamera(-90, 1, 0.6, 420);
    camera.up.set(...up);
    camera.lookAt(...to);
    cameras[side] = camera;
  }
  let turn = 0;

  // The light that comes to p along -dir, `blur` levels soft
  const seen = Fn(([p, dir, blur]) => {
    const up = vec3(dir.x, abs(dir.y).max(0.02), dir.z).toVar(), size3 = abs(up).toVar(), most = max(size3.x, max(size3.y, size3.z));
    const side = select(size3.y.greaterThanEqual(most), 2, select(size3.x.greaterThanEqual(most), select(up.x.greaterThan(0), 1, 0), select(up.z.greaterThan(0), 4, 5)));
    const to = p.add(up.mul(NEAR)).sub(centres.element(side));
    const light = cubeTexture(target.texture, normalize(to)).level(blur).rgb.min(vec3(12));
    return light.mul(mix(0.3, 1, smoothstep(-0.06, 0.04, dir.y))); // downwards, off the wet road
  });

  return {
    seen, target,
    // Draws the next side, or all of them, from `at`.
    render(renderer, scene, at, all = false) {
      renderer.setMRT(null);
      for (let n = 0; n < (all ? ORDER.length : 1); n++) {
        const side = ORDER[turn = (turn + 1) % ORDER.length], camera = cameras[side];
        camera.position.copy(at);
        camera.updateMatrixWorld();
        middles[side].copy(at);
        renderer.setRenderTarget(target, side);
        renderer.render(scene, camera);
      }
    },
    shift({ x, z }) { for (const m of middles) { m.x -= x; m.z -= z; } },
    dispose: () => target.dispose(),
  };
}
