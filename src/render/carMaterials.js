// What the car is made of: deep wet paint, glass, and lamps that work.

import { Matrix4 } from 'three/webgpu';
import { Fn, attribute, cameraPosition, mix, modelWorldMatrix, normalize, positionLocal, positionWorld, reflect, saturate, smoothstep, step, uniform, varying, vec3, vec4 } from 'three/tsl';
import { WHEEL_RADIUS } from '../drive/car.js';
import { lin } from './shading.js';

const PAINT = 0x6e0a12;

export function createCarMaterials(shading) {
  const { lightOn, seenByCar, noiseAt, u } = shading, blinkLeft = uniform(0), blinkRight = uniform(0);
  const before = uniform(new Matrix4()).onObjectUpdate(({ object }) => object.userData.before ?? object.matrixWorld);
  const moved = before.mul(vec4(positionLocal, 1)).xyz, facing = attribute('normal', 'vec3');

  // A little light from the sky and from behind the eye, or the car would be a black shape
  // wherever the street is dark.
  const least = (n, view) => vec3(0.07, 0.075, 0.095).mul(n.y.mul(0.45).add(0.55)).add(vec3(0.15, 0.145, 0.15).mul(saturate(view.dot(n).negate())));

  const make = (name, look, blur = 1.5) => shading.material(`car ${name}`, {
    moved,
    shade: Fn(() => {
      const p = positionWorld, n = normalize(varying(modelWorldMatrix.mul(vec4(facing, 0)).xyz)).toVar(), view = normalize(p.sub(cameraPosition)).toVar(), at = varying(positionLocal);
      const edge = saturate(view.dot(n).negate()).oneMinus().pow(5), along = reflect(view, n);
      // Close to the road the car sees mostly the dark under it.
      const low = smoothstep(0.1, 0.75, at.y).mul(0.75).add(0.25);
      return look({ p, n, at, edge, lit: lightOn(p, n).mul(low).add(least(n, view)).toVar(), seen: seenByCar(p, along, blur).toVar() });
    }),
  });

  const materials = {
    paint: make('paint', ({ p, n, at, edge, lit, seen }) => {
      const drops = noiseAt(at.xz.add(at.yy).mul(1), 0.35).b, bead = smoothstep(0.72, 0.86, drops).mul(smoothstep(0.35, 0.8, n.y));
      return lin(PAINT).mul(lit).mul(0.95).add(seen.mul(edge.mul(0.75).add(0.075)).mul(bead.mul(1.2).add(1)));
    }),
    glass: make('glass', ({ edge, lit, seen }) => vec3(0.004, 0.005, 0.006).add(lit.mul(0.008)).add(seen.mul(edge.mul(0.8).add(0.1))), 0.5),
    trim: make('trim', ({ edge, lit, seen }) => vec3(0.045).mul(lit).add(seen.mul(edge.mul(0.25).add(0.025))), 3),
    // Black rubber, with the shoulders between tread and wall worn a little lighter: that
    // line shows the shape of the tyre where the road under the car is as dark as it is.
    tyre: make('tyre', ({ at, edge, lit, seen }) => {
      const out = at.yz.length().sub(WHEEL_RADIUS - 0.02).abs(), across = at.x.abs().sub(0.078).abs();
      const shoulder = smoothstep(0.006, 0.02, out.max(across)).oneMinus(), tread = smoothstep(0.5, 0.95, facing.x.abs().oneMinus());
      return vec3(mix(mix(0.032, 0.06, tread), 0.14, shoulder)).mul(lit).add(seen.mul(edge.mul(0.2).add(0.012)));
    }, 4),
    rim: make('rim', ({ edge, lit, seen }) => vec3(0.42, 0.43, 0.45).mul(lit).add(seen.mul(edge.mul(0.5).add(0.3)))),
    plates: make('plates', ({ lit }) => lin(0xf0e6b8).mul(lit).mul(0.8).add(0.02)),
    lights: make('lights', ({ lit, seen }) => lin(0xfff4e2).mul(u.head.mul(9)).add(vec3(0.3).mul(lit)).add(seen.mul(0.3))),
    tail: make('tail', ({ at, lit, seen }) => vec3(1, 0.002, 0.001).mul(u.brake.mul(0.95).add(0.2)).mul(at.y.mul(260).sin().mul(0.3).add(0.85)).add(vec3(0.2, 0.01, 0.01).mul(lit)).add(seen.mul(0.1))),
    // Left is +X.
    blinkers: make('blinkers', ({ at, lit, seen }) => vec3(1, 0.24, 0.004).mul(mix(blinkRight, blinkLeft, step(0, at.x)).mul(2.6)).add(vec3(0.35, 0.13, 0.03).mul(lit)).add(seen.mul(0.1))),
  };
  return {
    materials,
    set({ braking: on, blink }) {
      u.brake.value = on ? 1 : 0;
      blinkLeft.value = blink === 'left' ? 1 : 0;
      blinkRight.value = blink === 'right' ? 1 : 0;
    },
  };
}
