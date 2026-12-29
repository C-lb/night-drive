// What the car is made of: deep wet paint, glass, and lamps that work.

import { Matrix4 } from 'three/webgpu';
import { Fn, attribute, cameraPosition, mix, modelWorldMatrix, normalize, positionLocal, positionWorld, reflect, saturate, select, smoothstep, step, uniform, varying, vec3, vec4 } from 'three/tsl';
import { lin } from './shading.js';

const PAINT = 0x8f1418;

export function createCarMaterials(shading) {
  const { lightOn, seenAlong, noiseAt, u } = shading, blinkLeft = uniform(0), blinkRight = uniform(0);
  const before = uniform(new Matrix4()).onObjectUpdate(({ object }) => object.userData.before ?? object.matrixWorld);
  const moved = before.mul(vec4(positionLocal, 1)).xyz, facing = attribute('normal', 'vec3');

  const make = (name, look) => shading.material(`car ${name}`, {
    moved,
    shade: Fn(() => {
      const p = positionWorld, n = normalize(varying(modelWorldMatrix.mul(vec4(facing, 0)).xyz)).toVar(), view = normalize(p.sub(cameraPosition)).toVar(), at = varying(positionLocal);
      const edge = saturate(view.dot(n).negate()).oneMinus().pow(5), along = reflect(view, n);
      // Close to the road the car sees mostly the dark under it.
      const low = smoothstep(0.1, 0.75, at.y).mul(0.75).add(0.25);
      return look({ p, n, at, edge, lit: lightOn(p, n).mul(low).toVar(), seen: seenAlong(p, along).mul(select(along.y.lessThan(-0.05), 0.45, 1)).toVar() });
    }),
  });

  const materials = {
    paint: make('paint', ({ p, n, at, edge, lit, seen }) => {
      const drops = noiseAt(at.xz.add(at.yy).mul(1), 0.35).b, bead = smoothstep(0.72, 0.86, drops).mul(smoothstep(0.35, 0.8, n.y));
      return lin(PAINT).mul(lit).mul(0.95).add(seen.mul(edge.mul(0.8).add(0.09)).mul(bead.mul(1.4).add(1)));
    }),
    glass: make('glass', ({ edge, lit, seen }) => vec3(0.004, 0.005, 0.006).add(lit.mul(0.008)).add(seen.mul(edge.mul(0.8).add(0.1)))),
    trim: make('trim', ({ edge, lit, seen }) => vec3(0.016).mul(lit).add(seen.mul(edge.mul(0.25).add(0.025)))),
    tyre: make('tyre', ({ edge, lit, seen }) => vec3(0.011).mul(lit).add(seen.mul(edge.mul(0.15).add(0.01)))),
    rim: make('rim', ({ edge, lit, seen }) => vec3(0.42, 0.43, 0.45).mul(lit).add(seen.mul(edge.mul(0.5).add(0.3)))),
    plates: make('plates', ({ lit }) => lin(0xf0e6b8).mul(lit).mul(0.8).add(0.02)),
    lights: make('lights', ({ lit, seen }) => lin(0xfff4e2).mul(u.head.mul(14)).add(vec3(0.3).mul(lit)).add(seen.mul(0.3))),
    tail: make('tail', ({ lit, seen }) => vec3(1, 0.02, 0.012).mul(u.brake.mul(9).add(1.5)).add(vec3(0.2, 0.01, 0.01).mul(lit)).add(seen.mul(0.1))),
    // Left is +X.
    blinkers: make('blinkers', ({ at, lit, seen }) => vec3(1, 0.3, 0.015).mul(mix(blinkRight, blinkLeft, step(0, at.x)).mul(10)).add(vec3(0.35, 0.13, 0.03).mul(lit)).add(seen.mul(0.1))),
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
