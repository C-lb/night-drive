// How light and air work, for every material: light from the grid of coloured cells
// (city/lightGrid.js), the sky's faint light, the car's own lamps, and the haze.
//
// Places in the shaders are metres from the origin of what is drawn, which main.js moves
// along with the car in steps of the grid's period. So patterns that follow a place have
// to repeat within that period.

import { Matrix4, NodeMaterial, Vector2, Vector3 } from 'three/webgpu';
import { Fn, abs, cameraPosition, clamp, dot, exp, float, fract, interleavedGradientNoise, max, min, mix, mrt, normalize, positionWorld, pow, renderGroup, saturate, screenCoordinate, sin, smoothstep, texture, texture3D, uniform, varying, vec2, vec3, vec4 } from 'three/tsl';
import { CELL_UP, linear, PERIOD, UP } from './city/lightGrid.js';

export { PERIOD };
export const lin = hex => vec3(...linear(hex));
// An instance's colour, stored as it is written in the looks
export const toLinear = Fn(([c]) => pow(c, vec3(2.2)));
export const flat = node => varying(node).setInterpolation('flat', 'first');
// 1 below `low` and 0 above `high`. WGSL doesn't promise smoothstep the other way round.
export const falling = (low, high, v) => smoothstep(low, high, v).oneMinus();
export const hash1 = Fn(([a]) => fract(sin(a.mul(91.3458)).mul(4745.5453)));
export const hash2 = Fn(([a]) => fract(sin(dot(a, vec2(12.9898, 78.233))).mul(4375.5453)));

export function createShading({ look, light, noise, around, lamp }) {
  const { sky } = look;
  // One buffer for all of them, sent once a render and not for every object
  const shared = (...args) => uniform(...args).setGroup(renderGroup);
  const u = {
    time: shared(0), frame: shared(0), mirror: shared(0), // 1 while the reflection is drawn
    projection: shared(new Matrix4()), before: shared(new Matrix4()), // the camera's, without its jitter, now and a frame ago
    headAt: shared(new Vector3(0, -100, 0)), headTo: shared(new Vector3(0, 0, 1)), head: shared(1),
    tailAt: shared(new Vector3(0, -100, 0)), brake: shared(0), carAt: shared(new Vector3(0, -100, 0)), carTo: shared(new Vector2(0, 1)),
    haze: shared(sky.haze), wet: shared(1), inscatter: shared(1), taps: shared(6, 'int'),
    street: shared(sky.street ?? 0.5), ambient: shared(1), // how strong the streets' light and the sky's are
  };

  const grain = interleavedGradientNoise(screenCoordinate.xy.add(u.frame.mul(5.588238)));
  const noiseAt = (at, period) => texture(noise, at.div(period));

  const cells = texture3D(light), inGrid = p => vec3(p.x.div(PERIOD), p.y.div(CELL_UP * UP), p.z.div(PERIOD));
  const lightAt = p => cells.sample(inGrid(p)).level(0).rgb.mul(u.street);

  const airColour = Fn(([dir]) => mix(lin(sky.low), lin(sky.high), pow(saturate(dir.y.mul(1.5)), 0.55)));

  // The car's lamps: a wide low beam with a sharp top
  const beam = Fn(([p, n]) => {
    const to = p.sub(u.headAt).toVar(), along = dot(to, u.headTo).toVar(), right = vec3(u.headTo.z.negate(), 0, u.headTo.x);
    const side = dot(to, right).div(max(along, 0.1)), up = to.y.div(max(along, 0.1));
    const shape = exp(side.mul(side).mul(-5)).mul(falling(-0.03, 0.035, up)).mul(smoothstep(-0.42, -0.1, up).mul(0.9).add(0.1));
    const far = dot(to, to), facing = saturate(dot(n, normalize(to).negate()));
    return lin(0xfff3e0).mul(shape.mul(smoothstep(0.2, 1.4, along)).mul(facing).mul(float(1150).div(far.add(40))).mul(falling(25, 75, along)).mul(u.head));
  });
  // Gone within a few metres behind the bumper: they are small lamps, and there is other light.
  const brakeGlow = Fn(([p, n]) => {
    const to = u.tailAt.sub(p).toVar(), far = dot(to, to), behind = dot(vec2(u.carTo.x, u.carTo.y), to.xz.div(pow(far, 0.5)));
    return vec3(1, 0.07, 0.02).mul(u.brake.mul(0.75).add(0.25)).mul(saturate(dot(n, normalize(to)).mul(0.8).add(0.2))).mul(saturate(behind.mul(1.5).add(0.75))).mul(float(3.2).div(far.add(0.9))).mul(exp(far.mul(-0.5)));
  });

  // The town's glow in the haze round tall buildings, above the light of the streets
  const aloft = p => lin(sky.low).mul(smoothstep(12, 45, p.y)).mul(sky.aloft ?? 0);

  // What reaches a surface at p that faces n
  const lightOn = Fn(([p, n]) => {
    const fromSky = mix(lin(sky.ambient.down), lin(sky.ambient.up), n.y.mul(0.5).add(0.5)).add(aloft(p));
    const from = p.add(n.mul(1.7)).toVar(), all = lightAt(from).toVar();
    // The lights of many signs add up to beige. On walls some of what they share, which is
    // white, is left out, so that the strongest colour shows.
    const white = min(all.x, min(all.y, all.z)).mul(abs(n.y).oneMinus()).mul(sky.vivid ?? 0);
    return lamp.shaded(all.sub(white).mul(white.div(max(all.x, max(all.y, all.z)).add(0.001)).add(1)), p, from, n, u.street).add(fromSky.mul(u.ambient)).add(beam(p, n)).add(brakeGlow(p, n));
  });

  // What a shiny surface at p sees along dir: lights near it and further on, and the sky
  const seenAlong = Fn(([p, dir]) => {
    const near = lightAt(p.add(dir.mul(5))), mid = lightAt(p.add(dir.mul(13))), far = lightAt(p.add(dir.mul(28)));
    return near.mul(0.32).add(mid.mul(0.3)).add(far.mul(0.22)).add(airColour(dir).mul(smoothstep(-0.1, 0.4, dir.y)).mul(0.6));
  });

  // The same for things close to the car, which see real reflections
  const seenByCar = Fn(([p, dir, blur]) => mix(around.seen(p, dir, blur), seenAlong(p, dir), smoothstep(16, 34, p.sub(u.carAt).length())));

  // The air between p and the eye, with the light of the streets caught in it
  const throughAir = Fn(([colour, p, share]) => {
    const to = p.sub(cameraPosition).toVar(), far = to.length().toVar(), dir = to.div(far).toVar();
    const clear = exp(far.mul(u.haze).negate().mul(far.mul(u.haze).mul(0.55).add(0.75))).toVar();
    const reach = far.min(100), caughtAt = n => lightAt(cameraPosition.add(dir.mul(reach.mul(grain.add(n).div(3)))));
    const caught = caughtAt(0).add(caughtAt(1)).add(caughtAt(2)).div(3);
    const air = airColour(dir).toVar();
    const seen = mix(air, colour, clear).add(caught.min(vec3(2)).mul(reach.mul(0.0024)).mul(u.inscatter));
    return mix(air, seen, share);
  });

  // `appear` lets a piece of the city come out of the haze: main.js sets it for each mesh.
  const appear = uniform(1).onObjectUpdate(({ object }) => object.userData.appear ?? 1);

  // `shade` returns the surface's light, before the air. Alpha is the height above the
  // road, for the reflection to know how far things are from it.
  // `share` takes the place of `appear` for things that share one mesh.
  function material(name, { position, shade, side, transparent = false, alpha, air = true, share = appear, moved, vertex, depthWrite = true, height = positionWorld.y } = {}) {
    const m = new NodeMaterial();
    Object.assign(m, { name, transparent, depthWrite, fog: false, lights: false });
    if (side !== undefined) m.side = side;
    if (position) m.positionNode = position;
    if (vertex) m.vertexNode = vertex;
    m.outputNode = Fn(() => {
      const colour = shade().toVar(), done = air ? throughAir(colour, positionWorld, share) : colour;
      return vec4(clamp(done, 0, 60), alpha ? alpha() : height);
    })();
    if (moved) m.mrtNode = mrt({ velocity: motionOf(moved) });
    return m;
  }

  // How far a pixel has moved on the screen since the last frame, in parts of it
  const motionOf = before => {
    const now = varying(u.projection.mul(vec4(positionWorld, 1))), then = varying(u.before.mul(vec4(before, 1)));
    return now.xy.div(now.w).sub(then.xy.div(then.w)).mul(vec2(0.5, -0.5));
  };

  return { u, look, grain, noiseAt, lightAt, lightOn, brakeGlow, aloft, seenAlong, seenByCar, airColour, throughAir, beam, appear, material, caster: lamp.caster, motion: motionOf(positionWorld) };
}

// Turns [x, y, z] about X by pitch and then about Y by yaw, as in city/content.js
// Stands a thing on sloping ground. lean: metres up for each metre to its left, and ahead
export const leaning = (p, lean) => vec3(p.x, p.y.add(p.x.mul(lean.x)).add(p.z.mul(lean.y)), p.z);

export const turn = Fn(([p, yaw, pitch]) => {
  const c = pitch.cos(), s = pitch.sin(), y = p.y.mul(c).sub(p.z.mul(s)), z = p.y.mul(s).add(p.z.mul(c)), cy = yaw.cos(), sy = yaw.sin();
  return vec3(p.x.mul(cy).add(z.mul(sy)), y, z.mul(cy).sub(p.x.mul(sy)));
});
