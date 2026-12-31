// Light and air on the roadtrip: the sun or the moon, the sky all round, the car's own lamps,
// and the haze that makes far things pale. It gives the same as createShading() in
// ../shading.js, so the car and the picture's finish work with either.
//
// Places in the shaders are metres from the origin of what is drawn, which moves with the
// car in steps of PERIOD. So patterns that follow a place repeat within that.

import { Data3DTexture, Vector3, Vector4 } from 'three/webgpu';
import { Fn, If, cameraPosition, clamp, dot, exp, float, max, mix, normalize, positionWorld, pow, renderGroup, saturate, smoothstep, uniform, varying, vec3 } from 'three/tsl';
import { AXLE } from '../../drive/car.js';
import { TRACK_HALF } from '../carModel.js';
import { createShading, falling, lin } from '../shading.js';

export const PERIOD = 2048;
const HAZE = { near: 5.2e-5, falls: 1100, most: [0.72, 0.92, 1.3] }; // per metre at the valley's floor, metres up it takes to thin out, and how much more of the blue goes
const CAVE = [1, 0.93, 0.81]; // lamps in tunnels
const SKYLIGHT = 1.45; // how much more of it than a sky without clouds would send
const MAIN_BEAM = { far: [90, 280], top: 0.03, high: 0.16, carry: 22 }; // nobody comes the other way; see lampBeam() there
const BEAM = { power: 78, soft: 26, far: [140, 380] }, SLANT = 0.36;
const CLOUDS = { size: 2048, drift: 7 }; // metres, and metres a second

export function createTripShading({ look, noise, around, shadow }) {
  const shared = value => uniform(value).setGroup(renderGroup), dark = new Data3DTexture(new Uint8Array(4), 1, 1, 1);
  dark.needsUpdate = true;
  const base = createShading({ look, light: dark, noise, around, lamp: { shaded: light => light, caster: shadow.caster }, headlights: MAIN_BEAM }), { u, brakeGlow, noiseAt } = base;

  const paint = Object.fromEntries(['zenith', 'middle', 'away', 'towards', 'glow', 'disc', 'bright', 'shade', 'skylight'].map(name => [name, shared(new Vector3())]));
  const day = { ...paint, sun: shared(new Vector3(0, 1, 0)), moon: shared(new Vector3(0, 1, 0)), light: shared(new Vector3(0, 1, 0)), power: shared(new Vector3()), bounce: shared(new Vector3()), moonlit: shared(0), stars: shared(0), lamps: shared(0), haze: shared(1), roof: shared(0), cave: shared(new Vector3()), ground: shared(new Vector4(0, 0, 0, 0)) };

  // Clear air in a direction. Below the horizon it stays the same.
  const airColour = Fn(([dir]) => {
    const up = dir.y.max(0).toVar(), level = dir.xz.div(dir.xz.length().max(1e-4)).dot(day.sun.xz.div(day.sun.xz.length().max(1e-4))), facing = level.mul(0.5).add(0.5).toVar();
    const low = mix(day.away, day.towards, facing.mul(facing).mul(facing)), clear = mix(day.zenith, day.middle, exp(up.mul(-3.4)));
    const off = dir.dot(day.sun).oneMinus().toVar(), glow = exp(off.mul(-5)).mul(0.4).add(exp(off.mul(-45)).mul(0.7)).add(exp(off.mul(-500)).mul(1.4));
    const byMoon = dir.dot(day.moon).oneMinus().toVar(), halo = exp(byMoon.mul(-6)).mul(0.5).add(exp(byMoon.mul(-70))).add(exp(byMoon.mul(-900)).mul(2));
    return mix(clear, low, exp(up.mul(-8))).add(day.glow.mul(glow)).add(vec3(0.013, 0.021, 0.036).mul(halo).mul(day.moonlit));
  });

  // The air between p and the eye
  const throughAir = Fn(([colour, p]) => {
    const to = p.sub(cameraPosition).toVar(), far = to.length().toVar(), dir = to.div(far).toVar(), middle = p.y.add(cameraPosition.y).mul(0.5).max(0);
    const thick = far.mul(HAZE.near).mul(day.haze).mul(exp(middle.div(-HAZE.falls)).mul(0.9).add(0.1)).toVar();
    const clear = exp(vec3(...HAZE.most).mul(thick).negate()).toVar();
    return mix(airColour(normalize(vec3(dir.x, dir.y.max(0.02), dir.z))).mul(0.92), colour, clear);
  });

  // The shadows of clouds, some of them half through
  const underCloud = p => { const at = p.xz.add(p.y.mul(day.light.xz.div(day.light.y.max(0.25)).negate())).add(u.time.mul(CLOUDS.drift)); return smoothstep(0.6, 0.75, noiseAt(at, CLOUDS.size).level(1).r).mul(0.62).oneMinus(); };

  // How much of the sun gets to p: hills, clouds and, close by, whatever stands there. Hills and
  // clouds change so slowly over the ground that vertices are enough.
  const openTo = p => varying(shadow.hills(p, day.light).mul(underCloud(p)));
  const openRoughly = p => varying(shadow.hillsRoughly(p, day.light).mul(underCloud(p)));
  const sunOn = (p, n, open = openTo(p)) => day.power.mul(saturate(dot(n, day.light))).mul(open).mul(shadow.near(p, n));

  // What reaches a surface at p that faces n. `sky`: how much of the sky it sees
  const ambient = (n, sky = float(1)) => mix(day.bounce, day.skylight, n.y.mul(0.5).add(0.5)).mul(sky);
  // Below the lamps of a tunnel, `s` metres along its road
  const caveLight = s => vec3(...CAVE).mul(s.div(12).fract().sub(0.5).abs().mul(2).mul(Math.PI).cos().oneMinus().mul(0.09).add(0.27));
  // The car's headlights at p, on a surface that faces n. Main beams light the road much further ahead than close by, and
  // a road is met at such a slant that real lamps are many times stronger there. SLANT makes up for that, or the
  // grass, which stands up, would be white where the asphalt is still black.
  const beam = Fn(([p, n]) => {
    const out = vec3(0).toVar();
    If(u.head.greaterThan(0), () => {
    const to = p.sub(u.headAt).toVar(), far = to.length().max(0.1).toVar(), along = dot(to, u.headTo).toVar(), right = vec3(u.headTo.z.negate(), 0, u.headTo.x);
    const side = dot(to, right).div(max(along, 0.1)), up = to.y.div(max(along, 0.1)), slant = dot(n, to).div(far).negate();
    const shape = exp(side.mul(side).mul(-4.5)).mul(falling(0.05, 0.3, up)).mul(smoothstep(-0.34, -0.05, up).mul(0.88).add(0.12)).mul(smoothstep(0.4, 3, along));
    const facing = saturate(slant).mul(1 - SLANT).add(smoothstep(-0.06, 0.015, slant).mul(SLANT));
    out.assign(lin(0xfff3e0).mul(shape).mul(facing).mul(float(BEAM.power).div(far.add(BEAM.soft))).mul(falling(...BEAM.far, along)).mul(u.head));
    });
    return out;
  });
  // The car's own; a roof over it is told by setRoof()
  const lightOn = Fn(([p, n]) => sunOn(p, n).add(ambient(n).mul(day.roof.mul(0.95).oneMinus())).add(day.cave.mul(n.y.mul(0.4).add(0.6))).add(beam(p, n)).add(brakeGlow(p, n)));
  const lampsOn = (p, n) => beam(p, n).add(brakeGlow(p, n));

  // The sky can't get in under the car, nor close beside it.
  const underCar = Fn(([p]) => {
    const to = p.sub(u.carAt).toVar(), along = to.xz.dot(u.carTo).abs().sub(2.05), aside = to.x.mul(u.carTo.y).sub(to.z.mul(u.carTo.x)).abs().sub(0.78), out = max(vec3(along, aside, 0), 0).length(), into = max(along, aside).min(0);
    return exp(out.mul(-2.6)).mul(0.72).add(into.mul(-0.4).min(0.2)).mul(smoothstep(0.7, 0.1, to.y.abs())).oneMinus();
  });

  // Where a tyre stands no light gets in at all, of the sun or of lamps. 1 away from the car.
  const underTyres = Fn(([p]) => {
    const to = p.sub(u.carAt).toVar(), along = to.xz.dot(u.carTo).abs().sub(AXLE).toVar(), aside = to.x.mul(u.carTo.y).sub(to.z.mul(u.carTo.x)).abs().sub(TRACK_HALF).toVar();
    const tight = exp(vec3(along.abs().sub(0.07).max(0).div(0.15), aside.abs().sub(0.08).max(0).div(0.075), 0).length().pow(2).negate()), wide = exp(vec3(along.div(0.42), aside.div(0.24), 0).length().pow(2).negate());
    return tight.mul(0.62).add(wide.mul(0.33)).mul(smoothstep(0.3, 0.06, to.y.abs())).oneMinus();
  });

  // Light for what asks only how bright it is somewhere, such as the inside of the car
  const lightAt = () => day.skylight.mul(0.5).add(day.power.mul(0.06)).mul(day.roof.mul(0.95).oneMinus()).add(day.cave.mul(0.35));
  const seenAlong = (p, dir) => mix(day.bounce, airColour(dir), smoothstep(-0.05, 0.12, dir.y));
  const sunGlint = Fn(([dir, blur]) => { const tight = mix(float(2600), 60, saturate(blur.div(2.5))); return day.power.mul(pow(max(dir.dot(day.light), 0), tight)).mul(tight.mul(0.006)); });
  const seenByCar = Fn(([p, dir, blur]) => around.seen(p, dir, blur).add(sunGlint(dir, blur).mul(shadow.near(p, dir))));

  // In little light an eye sees hardly any colour, and what it sees is blue.
  // Not so for the car, which is the only thing with `moved`: its red has to stay.
  const byNight = Fn(([colour]) => { const grey = dot(colour, vec3(0.25, 0.6, 0.15)); return mix(colour, vec3(0.78, 0.98, 1.3).mul(grey), exp(grey.mul(-16)).mul(day.moonlit).mul(0.72)); });

  const appear = float(1);
  function material(name, { shade, air = true, ...rest }) {
    return base.material(name, { ...rest, air: false, shade: () => { const colour = shade(); return air ? clamp(throughAir(rest.moved ? colour : byNight(colour), positionWorld), 0, 60) : colour; } });
  }

  return {
    ...base, day, airColour, throughAir, openTo, openRoughly, caveLight, sunOn, ambient, lightOn, lampsOn, beam, underCar, underTyres, shadowNear: shadow.near, lightAt, seenAlong, seenByCar, appear, material, caughtAlong: () => vec3(0),
    setRoof({ dark, lit, s }) {
      const far = Math.abs((s / 12 - Math.floor(s / 12)) - 0.5) * 2, bright = lit ? 0.09 * (1 - Math.cos(far * Math.PI)) + 0.27 : 0;
      day.roof.value = dark;
      day.cave.value.set(...CAVE.map(c => c * bright));
      u.head.value = Math.max(u.head.value, dark > 0.9 ? 1 : 0);
    },
    // moment: from dayAt() in day.js
    setDay(moment) {
      for (const name in paint) paint[name].value.fromArray(moment.colours[name]);
      for (const name of ['sun', 'moon', 'light', 'power']) day[name].value.fromArray(moment[name]);
      // What the land throws back up: its own dull green-brown in the sun, and some sky
      const { power, light } = moment, sky = moment.colours.skylight.map(c => c * SKYLIGHT);
      day.skylight.value.fromArray(sky);
      day.bounce.value.set(...[0.085, 0.08, 0.05].map((c, i) => c * power[i] * light[1] + sky[i] * 0.22));
      day.moonlit.value = moment.moonlit;
      day.stars.value = moment.stars;
      day.lamps.value = moment.lamps;
      u.head.value = moment.lamps;
    },
  };
}
