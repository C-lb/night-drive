// Shadows of the sun and the moon, in three parts:
//
//   close     round the car, fine enough for the car itself
//   wide      trees and what stands by the road, as far as shadows can be made out
//   hills     mountains on the land behind them, from a coarse map of heights: a ray towards
//             the light is tried against it, a step at a time
//
// The first two are pictures of how far things are from the light, each frame.

import { DataTexture, DataUtils, DepthTexture, HalfFloatType, LinearFilter, Matrix4, NearestFilter, NoColorSpace, NodeMaterial, OrthographicCamera, RedFormat, RenderTarget, Vector2, Vector3 } from 'three/webgpu';
import { Fn, If, cos, float, interleavedGradientNoise, max, min, mix, renderGroup, saturate, screenCoordinate, sin, smoothstep, step, texture, uniform, vec2, vec4 } from 'three/tsl';
import { SHADOW_LAYER } from '../lampShadow.js';

export { SHADOW_LAYER };
export const WIDE_LAYER = 3; // what is only in the wide picture
const HILLS = { across: 256, cell: 80, again: 1600 }; // metres from one height to the next, and to go before it is made anew
const LONG = 900;             // metres that a shadow's caster may be from the middle
const PICTURES = [{ size: 1024, half: 13, ahead: 1, soft: 0.05, layers: [SHADOW_LAYER] }, { size: 2048, half: 150, ahead: 118, soft: 0.34, layers: [SHADOW_LAYER, WIDE_LAYER] }];

export function createSunShadow() {
  const shared = value => uniform(value).setGroup(renderGroup), spin = shared(0), strength = shared(1);
  const parts = PICTURES.map(({ size, half, ahead, soft, layers }, n) => {
    const target = new RenderTarget(size, size, { count: 0 }), depth = new DepthTexture(size, size), camera = new OrthographicCamera(-half, half, half, -half, 0, 2 * LONG);
    Object.assign(depth, { name: `sun shadow ${n}`, minFilter: NearestFilter, magFilter: NearestFilter });
    target.depthTexture = depth;
    layers.forEach((layer, k) => (k ? camera.layers.enable(layer) : camera.layers.set(layer)));
    return { size, half, ahead, soft, target, depth, camera, view: shared(new Matrix4()), picture: texture(depth) };
  });

  // 1 where the light gets to p, 0 in a shadow
  const lookUp = ({ size, half, soft, view, picture }, looks) => (p, n) => {
    const at = view.mul(vec4(p.add(n.mul(2.2 * half / size + 0.01)), 1)).xyz.toVar(), uv = vec2(at.x.mul(0.5).add(0.5), at.y.mul(-0.5).add(0.5)).toVar(), lit = float(0).toVar();
    const turn = interleavedGradientNoise(screenCoordinate.xy.add(spin.mul(5.588238))).mul(6.2832).toVar();
    const inside = smoothstep(0.86, 1, max(at.x.abs(), at.y.abs())).oneMinus().toVar();
    If(inside.greaterThan(0), () => { for (let k = 0; k < looks; k++) {
      const angle = turn.add(k * 2.39996), r = Math.sqrt((k + 0.5) / looks) * soft / (2 * half);
      lit.addAssign(step(at.z.sub(0.00012 * half / 13), picture.sample(uv.add(vec2(cos(angle), sin(angle)).mul(r))).level(0).x));
    } });
    return { lit: lit.div(looks), inside };
  };
  const near = Fn(([p, n]) => {
    const out = float(1).toVar(), wide = lookUp(parts[1], 6)(p, n), close = lookUp(parts[0], 5);
    out.assign(mix(1, wide.lit, wide.inside));
    const here = parts[0].view.mul(vec4(p, 1)).xy.abs();
    If(max(here.x, here.y).lessThan(1), () => { const c = close(p, n); out.assign(min(out, mix(1, c.lit, c.inside))); });
    return mix(1, out, strength);
  });

  // ---- Hills ----
  const { across, cell } = HILLS, map = new DataTexture(new Uint16Array(across * across), across, across, RedFormat, HalfFloatType), corner = shared(new Vector2());
  Object.assign(map, { name: 'hills', colorSpace: NoColorSpace, minFilter: LinearFilter, magFilter: LinearFilter, generateMipmaps: false, needsUpdate: true });
  const heights = texture(map);
  const STEPS = Array.from({ length: 15 }, (_, n) => 150 * 1.32 ** n); // metres, 150 to 7300
  const tried = steps => Fn(([p, light]) => {
    const flat = light.xz.length().max(0.02).toVar(), way = light.xz.div(flat).toVar(), climb = light.y.div(flat).toVar(), least = float(1).toVar();
    for (const far of steps) {
      const at = p.xz.add(way.mul(far)).sub(corner).div(across * cell).toVar(), high = heights.sample(at).level(0).x;
      const inside = step(0.003, min(min(at.x, at.y), min(at.x.oneMinus(), at.y.oneMinus())));
      least.assign(min(least, mix(1, p.y.add(climb.mul(far)).sub(high).add(8).div(far).add(0.012).div(0.035), inside)));
    }
    return smoothstep(0, 1, saturate(least));
  });
  // hillsRoughly: with fewer steps, for the many small leaves and blades near the eye
  const hills = tried(STEPS), hillsRoughly = tried(STEPS.filter((_, n) => n % 3 === 0));

  // Makes the map of heights a row at a time.
  let middle = null, work = null, made = null;
  const room = new Uint16Array(across * across);
  function* survey(heightAt, x, z) {
    const x0 = Math.round(x / cell) * cell - across * cell / 2, z0 = Math.round(z / cell) * cell - across * cell / 2;
    for (let j = 0; j < across; j++) {
      for (let i = 0; i < across; i++) room[j * across + i] = DataUtils.toHalfFloat(heightAt(x0 + (i + 0.5) * cell, z0 + (j + 0.5) * cell));
      yield;
    }
    map.image.data.set(room);
    map.needsUpdate = true;
    made = { x: x0, z: z0 };
  }

  // Draws only how far off things are.
  function caster(position, mask) {
    const m = new NodeMaterial();
    Object.assign(m, { name: 'casts a shadow', fog: false, lights: false, colorWrite: false });
    if (position) m.positionNode = position;
    if (mask) m.maskNode = mask;
    return m;
  }

  const to = new Vector3(), up = new Vector3(0, 1, 0), right = new Vector3(), over = new Vector3(), at = new Vector3();
  let frame = 0;
  return {
    caster, near, hills, hillsRoughly, parts, strength,
    // Does some of the map around a place. True when it is all there.
    survey(heightAt, x, z, enough) {
      if (!middle || Math.hypot(x - middle.x, z - middle.z) > HILLS.again) { middle = { x, z }; work = survey(heightAt, x, z); }
      while (work) { if (work.next().done) work = null; if (enough()) break; }
      return !work;
    },
    // eye: {x, y, z, heading} in the drawn world; light: the way to it, [x, y, z]
    render(renderer, scene, eye, light, origin) {
      if (made) corner.value.set(made.x - origin.x, made.z - origin.z);
      spin.value = frame++ % 64;
      to.fromArray(light);
      right.crossVectors(up, to).normalize();
      over.crossVectors(to, right);
      renderer.setMRT(null);
      for (const { camera, half, size, ahead, view, target } of parts) {
        at.set(eye.x + Math.sin(eye.heading) * ahead, eye.y, eye.z + Math.cos(eye.heading) * ahead);
        // In whole texels, or edges would crawl.
        const texel = 2 * half / size, a = at.dot(right), b = at.dot(over);
        at.addScaledVector(right, Math.round(a / texel) * texel - a).addScaledVector(over, Math.round(b / texel) * texel - b);
        camera.position.copy(at).addScaledVector(to, LONG);
        camera.up.copy(over);
        camera.lookAt(at);
        camera.updateMatrixWorld();
        renderer.setRenderTarget(target);
        renderer.render(scene, camera);
        view.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      }
    },
    dispose() { for (const { target, depth } of parts) { target.dispose(); depth.dispose(); } map.dispose(); },
  };
}
