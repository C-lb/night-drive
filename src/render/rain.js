// Fine rain. Each drop is a thin streak, as long as it falls while a shutter is open, and
// it is only seen where a sign, a lamp or the car's own beam lights it.
//
// The drops fill a box round the camera that repeats, so they stay where they are in the
// world as the camera moves through them. They are drawn last, on the finished picture:
// anything that averages frames would smear them.

import { AdditiveBlending, DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, NodeMaterial, PlaneGeometry, Scene, Vector2, Vector3 } from 'three/webgpu';
import { Fn, attribute, cameraPosition, float, fract, min, mix, saturate, screenUV, smoothstep, step, uniform, varying, vec2, vec3, vec4 } from 'three/tsl';
import { makeRng } from '../drive/rng.js';
import { falling } from './shading.js';

export const BOX = { across: 24, up: 12 }; // metres; `across` fits into PERIOD a whole number of times
const MOST = 6000, FALL = 7.5, SHUTTER = 1 / 45; // drops, metres a second, seconds

// depthAt(uv) is how far away what is drawn there is, in metres.
export function createRain(shading, depthAt) {
  const { u, lightAt, beam, openAbove } = shading, rng = makeRng('rain'), plane = new PlaneGeometry(1, 1), geometry = new InstancedBufferGeometry();
  geometry.index = plane.index;
  geometry.setAttribute('position', plane.attributes.position);
  geometry.setAttribute('drop', new InstancedBufferAttribute(Float32Array.from({ length: MOST * 4 }, () => rng()), 4));

  const pixel = uniform(new Vector2()), drift = uniform(new Vector3()), drop = attribute('drop', 'vec4'), corner = attribute('position', 'vec3');
  const size = vec3(BOX.across, BOX.up, BOX.across), speed = drop.w.mul(0.5).add(0.75);
  const start = drop.xyz.mul(size).sub(vec3(0.5, FALL, 0.2).mul(u.time.mul(speed)).mod(size)), low = cameraPosition.sub(size.mul(0.5));
  const at = varying(fract(start.sub(low).div(size)).mul(size).add(low));
  const along = vec3(-0.5, -FALL, -0.2).mul(speed).sub(drift).mul(SHUTTER); // as the camera sees it
  const far = varying(at.sub(cameraPosition).length());
  const open = openAbove(start.sub(low).div(size).fract().mul(size).add(low));
  const lit = varying(lightAt(at).min(vec3(5)).add(beam(at, u.headTo.negate()).mul(0.35)));

  const vertex = Fn(() => {
    const a = u.projection.mul(vec4(at, 1)).toVar(), b = u.projection.mul(vec4(at.add(along), 1)).toVar();
    const way = b.xy.div(b.w).sub(a.xy.div(a.w)).div(pixel).toVar(), aside = vec2(way.y.negate(), way.x).div(way.length().max(0.001)).mul(pixel);
    const end = mix(a, b, corner.y.add(0.5)).toVar(), thick = float(4).div(far).clamp(1, 2.4);
    // Behind the camera or right in front of it: nowhere
    return mix(vec4(2, 2, 2, 1), vec4(end.xy.add(aside.mul(corner.x).mul(thick).mul(2).mul(end.w)), end.z, end.w), step(0.6, min(a.w, b.w)).mul(open));
  })();
  const material = new NodeMaterial();
  Object.assign(material, { name: 'rain', transparent: true, depthTest: false, depthWrite: false, fog: false, lights: false, blending: AdditiveBlending, side: DoubleSide, vertexNode: vertex });
  material.outputNode = Fn(() => {
    const seen = falling(0, 0.4, far.sub(depthAt(screenUV))), near = smoothstep(0.8, 2.5, far).mul(falling(8, BOX.across / 2, far)), ends = float(1).sub(varying(corner.y).abs().mul(2).pow(3));
    return vec4(saturate(lit.mul(0.5)).pow(vec3(0.55)).mul(0.85).mul(seen).mul(near).mul(ends), 1);
  })();
  const mesh = new Mesh(geometry, material), scene = new Scene(), was = new Vector3();
  mesh.frustumCulled = false;
  scene.add(mesh);
  let then = 0;

  return {
    // `drops`: how many, up to MOST. Draws onto what is there.
    render(renderer, camera, drops, w, h) {
      const now = u.time.value, dt = now - then, moved = was.subVectors(camera.position, was).length();
      if (dt > 0 && moved < 5) drift.value.copy(was).divideScalar(dt); else if (moved >= 5) drift.value.set(0, 0, 0);
      then = now;
      was.copy(camera.position);
      if (!drops) return;
      geometry.instanceCount = Math.min(drops, MOST);
      pixel.value.set(1 / w, 1 / h);
      const { autoClear } = renderer;
      renderer.autoClear = false;
      renderer.render(scene, camera);
      renderer.autoClear = autoClear;
    },
    dispose() { geometry.dispose(); material.dispose(); },
  };
}
