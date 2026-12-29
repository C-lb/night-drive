// Shadows from one street lamp: the one nearest the car. What the lamp gives is already in
// the light grid (city/lightGrid.js), so a shadow takes that much away again, and what is
// lit straight on gets a little more.
//
// The lamp looks straight down. A place on the ground is then as far from the middle of
// the picture as it is from the foot of the lamp, whatever the direction.

import { DepthTexture, NearestFilter, NodeMaterial, PerspectiveCamera, RenderTarget, Vector3 } from 'three/webgpu';
import { Fn, If, cos, dot, float, interleavedGradientNoise, min, mix, normalize, renderGroup, saturate, screenCoordinate, sin, step, texture, uniform, vec2 } from 'three/tsl';
import { linear, reachOf, SOFT } from './city/lightGrid.js';

export const SHADOW_LAYER = 2;
const NEAR = 0.45, WIDE = 2.5; // metres; half the picture's width at 1 m below the lamp
const LOOKS = 6;
const CLOSER = 4;              // metres another lamp must be nearer by to take over
const FADE = 0.28;             // seconds, out and in again

export function createLampShadow(size = 1024) {
  const target = new RenderTarget(size, size, { count: 0 }), depth = new DepthTexture(size, size), camera = new PerspectiveCamera(2 * Math.atan(WIDE) * 180 / Math.PI, 1, NEAR, 12);
  Object.assign(depth, { name: 'lamp shadow', minFilter: NearestFilter, magFilter: NearestFilter });
  target.depthTexture = depth;
  camera.layers.set(SHADOW_LAYER);
  const shared = (...args) => uniform(...args).setGroup(renderGroup);
  const at = shared(new Vector3(0, -500, 0)), colour = shared(new Vector3()), power = shared(30), reach = shared(20), share = shared(0), far = shared(12), turnBy = shared(0);
  const picture = texture(depth);
  let lamp = null, weight = 0, fresh = true;

  // light: what the grid gives at p, `from` the place it was read, n the way p faces,
  // strength the streets' light
  const shaded = Fn(([light, p, from, n, strength]) => {
    const out = light.toVar(), to = at.sub(from), d2 = dot(to, to).toVar();
    If(share.greaterThan(0.001).and(d2.lessThan(reach.mul(reach))), () => {
      const edge = d2.div(reach.mul(reach)).oneMinus(), own = min(colour.mul(power.div(d2.add(SOFT)).mul(edge).mul(edge).mul(strength)), light.mul(0.94)).toVar();
      const down = at.y.sub(p.y).toVar(), open = float(1).toVar(), straight = saturate(dot(n, normalize(at.sub(p)))).toVar();
      const spot = p.add(n.mul(0.05)), below = at.y.sub(spot.y).toVar(), uv = spot.xz.sub(at.xz).div(below.max(0.1).mul(2 * WIDE)).add(0.5).toVar();
      const inside = step(0, uv.x).mul(step(uv.x, 1)).mul(step(0, uv.y)).mul(step(uv.y, 1));
      If(down.greaterThan(NEAR).and(inside.greaterThan(0.5)), () => {
        const deep = q => float(NEAR).mul(far).div(far.sub(picture.sample(q).level(0).x.mul(far.sub(NEAR)))); // metres below the lamp
        const spin = interleavedGradientNoise(screenCoordinate.xy.add(turnBy.mul(5.588238))).mul(6.2832).toVar(), disc = (k, count) => { const a = spin.add(k * 2.39996), r = Math.sqrt((k + 0.5) / count); return vec2(cos(a), sin(a)).mul(r); };
        // The further the thing is from its shadow, the softer the shadow.
        const gap = float(0).toVar(), found = float(0.001).toVar();
        for (let k = 0; k < 3; k++) { const d = deep(uv.add(disc(k, 3).mul(0.012))).toVar(), hit = step(d, below.sub(0.05)); gap.addAssign(below.sub(d).mul(hit)); found.addAssign(hit); }
        const soft = gap.div(found).div(below).mul(0.028).add(0.0016).min(0.016).toVar(), lit = float(0).toVar();
        for (let k = 0; k < LOOKS; k++) lit.addAssign(step(below.sub(0.045), deep(uv.add(disc(k, LOOKS).mul(soft)))));
        open.assign(lit.div(LOOKS));
      });
      // On the ground, what hides the lamp hides much of the signs' light too.
      const rest = light.sub(own.mul(share)).mul(open.oneMinus().mul(saturate(n.y)).mul(edge).mul(share).mul(0.6).oneMinus());
      out.assign(rest.add(own.mul(share).mul(open).mul(mix(0.5, 2.6, straight))));
    });
    return out;
  });

  // Draws only how far off things are. `position` is that of the thing's own material.
  function caster(position) {
    const m = new NodeMaterial();
    Object.assign(m, { name: 'casts a shadow', fog: false, lights: false, colorWrite: false });
    if (position) m.positionNode = position;
    return m;
  }

  return {
    shaded, caster, target, camera, share,
    get lamp() { return lamp; },
    // lamps: [{x, y, z, colour, power}], from the origin of what is drawn, like `car`
    aim(lamps, car, dt, frame) {
      const ahead = { x: car.x + car.sin * 4, z: car.z + car.cos * 4 }, off = l => Math.hypot(l.x - ahead.x, l.z - ahead.z);
      let best = null;
      for (const l of lamps) if (!best || off(l) < off(best)) best = l;
      const now = lamp && lamps.find(l => Math.hypot(l.x - lamp.x, l.z - lamp.z) < 0.5), change = best && (!now || off(best) + CLOSER < off(now));
      if (change && (weight <= 0 || !now || fresh)) { lamp = best; weight = fresh ? 1 : 0; fresh = false; } else weight = Math.min(1, Math.max(0, weight + (change || !best ? -dt : dt) / FADE));
      share.value = weight * weight * (3 - 2 * weight);
      turnBy.value = frame % 64;
      if (!lamp || !best) { share.value = 0; return false; }
      at.value.set(lamp.x, lamp.y, lamp.z);
      colour.value.set(...linear(lamp.colour));
      power.value = lamp.power;
      reach.value = reachOf(lamp.power);
      camera.position.copy(at.value);
      camera.up.set(0, 0, -1);
      camera.lookAt(lamp.x, lamp.y - 1, lamp.z);
      far.value = camera.far = lamp.y + 1.5;
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      return share.value > 0;
    },
    shift({ x, z }) { if (lamp) lamp = { ...lamp, x: lamp.x - x, z: lamp.z - z }; },
    // The car has jumped: no fading in
    cut() { fresh = true; },
    render(renderer, scene) {
      renderer.setMRT(null);
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
    },
    dispose() { target.dispose(); depth.dispose(); },
  };
}
