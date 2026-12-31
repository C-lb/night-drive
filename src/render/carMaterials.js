// What the car is made of: red paint under a clear coat, glass one can see through, rubber,
// metal, rain standing on all of it, and lamps with something behind their lenses.

import { AddEquation, CustomBlending, Matrix4, OneFactor, OneMinusSrcAlphaFactor, ZeroFactor } from 'three/webgpu';
import { Fn, abs, attribute, cameraPosition, cross, dFdx, dFdy, dot, float, floor, fract, max, min, mix, modelWorldMatrix, modelWorldMatrixInverse, normalize, positionLocal, positionWorld, pow, reflect, saturate, select, sign, sin, smoothstep, step, texture, uniform, varying, vec2, vec3, vec4 } from 'three/tsl';
import { AXLE, WHEEL_RADIUS } from '../drive/car.js';
import { HEAD_LAMP, TAIL_LAMP } from './carBody.js';
import { BEADS, createBeads, slopeOf } from './carRain.js';
import { createPlates } from './plates.js';
import { falling, hash1, lin } from './shading.js';

const PAINT = 0xa00a10;
// The clock says 2:17. For each figure the bars that are lit: top, middle, bottom, then the
// upper left, upper right, lower left and lower right.
const CLOCK = [[0.38, '1110110'], [0.6, '0000101'], [0.76, '1000101']];
const RED = vec3(1, 0.012, 0.006), AMBER = vec3(1, 0.26, 0.006);

export function createCarMaterials(shading) {
  const { lightOn, lightAt, seenByCar, brakeGlow, u, look } = shading, blinkLeft = uniform(0), blinkRight = uniform(0), backing = uniform(0);
  const before = uniform(new Matrix4()).onObjectUpdate(({ object }) => object.userData.before ?? object.matrixWorld);
  const moved = before.mul(vec4(positionLocal, 1)).xyz, facing = attribute('normal', 'vec3'), rain = createBeads(), plates = createPlates(look);

  const at = varying(positionLocal), mark = varying(attribute('mark', 'vec2')), local = varying(facing), p = positionWorld;
  const eye = varying(modelWorldMatrixInverse.mul(vec4(cameraPosition, 1)).xyz.sub(positionLocal)); // towards it, in the car's own axes
  const outwards = n => normalize(modelWorldMatrix.mul(vec4(n, 0)).xyz);

  // How much a clear surface sends back: little straight on, nearly all of it at a slant
  const mirrorLike = (cosine, least) => pow(saturate(cosine).oneMinus(), 5).mul(1 - least).add(least);
  // What the car sees along dir. The road close to it is dark, as the car itself stands there.
  const seen = (dir, blur) => seenByCar(p, dir, blur).mul(mix(0.3, 1, smoothstep(-0.75, -0.08, dir.y)));

  // The drops at a place on the car, by its metres on the side it faces: their slope as a
  // direction in the car's axes, and how much of the place they cover
  const drops = look.dry ? () => vec4(0) : Fn(([where, n]) => {
    const wet = texture(rain, where.div(BEADS)), slope = slopeOf(wet), size = abs(n), up = vec3(0, slope.y, 0);
    const side = select(size.x.greaterThan(size.y).and(size.x.greaterThan(size.z)), up.add(vec3(0, 0, slope.x)), select(size.y.greaterThan(size.z), vec3(slope.x, 0, slope.y), up.add(vec3(slope.x, 0, 0))));
    return vec4(side, wet.b);
  });

  const nearby = (from, to) => falling(from, to, cameraPosition.distance(p)); // drops are for those who stand close

  // The light of the streets on the car, without its own tail lamps, which can't shine on it
  const high = p.y.sub(u.carAt.y), ahead = p.xz.sub(u.carAt.xz).dot(u.carTo); // of a place on it, wheels too
  const streetLight = n => lightOn(p, n).sub(brakeGlow(p, n)).max(0).mul(smoothstep(0, 0.6, high).mul(0.65).add(0.35));
  // What the wet road under its tail throws back at the tyres and the floor: street light, and the red of its lamps
  const fromRoad = n => lightAt(p.add(vec3(u.carTo.x, -0.4, u.carTo.y).mul(-1.6))).mul(1.6).add(vec3(1, 0.05, 0.02).mul(u.brake.mul(1.2).add(0.3))).mul(falling(-2.1, -0.9, ahead)).mul(falling(0.1, 0.62, high)).mul(saturate(dot(n.xz, u.carTo).negate().mul(0.8).add(0.2)));

  const make = (name, shade, extra) => shading.material(`car ${name}`, { moved, shade: Fn(() => {
    const n = normalize(local).toVar(), world = outwards(n).toVar(), view = normalize(p.sub(cameraPosition)).toVar();
    return shade({ n, world, view, slant: view.dot(world).negate() });
  }), ...extra });

  // What the road throws up: a thin film low on the body, thicker behind each wheel. 0 to 1
  const film = Fn(() => {
    const cloud = shading.noiseAt(at.zy, 1.3).toVar(), streak = shading.noiseAt(vec2(at.z.mul(0.35), at.y), 0.4).g, y = at.y.add(cloud.r.sub(0.5).mul(0.22)).toVar();
    const spray = [AXLE, -AXLE].map(z => { const back = float(z).sub(at.z); return smoothstep(0.3, 0.4, back).mul(falling(0.4, 1.05, back.add(y.mul(0.5)))).mul(falling(0.34, 0.72, y)); });
    return saturate(falling(0.24, 0.62, y).mul(0.5).add(spray[0].add(spray[1]).mul(0.6))).mul(streak.mul(0.6).add(0.55)).mul(look.dry ? 0.35 : 1);
  });

  // Red paint. The colour sits deep and answers softly to what is round the car, and the
  // clear coat on top shows the signs and lamps as they are.
  const paint = ({ n, world, view, slant }) => {
    const wet = drops(mark, n).mul(nearby(3, 9)).toVar(), coat = mirrorLike(slant, 0.055), deep = lin(PAINT), lit = streetLight(world).toVar();
    const soft = seen(reflect(view, world), 3.6), sharp = seen(reflect(view, world), 0.3);
    const lamp = abs(at.x).sub(0.6), glow = falling(-1.75, -1.6, at.z).mul(float(0.0035).div(lamp.mul(lamp).mul(0.35).add(at.y.sub(0.71).pow(2)).add(0.012))); // from its lamps, through the edge of the lens
    // A drop darkens the paint round its foot and catches what is above it on its upper side.
    const bead = wet.a.mul(0.3).oneMinus(), glint = pow(saturate(wet.y), 3).mul(lit.mul(0.16).add(soft.mul(0.3)));
    const dirt = film().toVar(), colour = deep.mul(lit.mul(0.42).add(soft.mul(0.42)).add(RED.mul(glow).mul(u.brake.mul(2).add(0.3)))).mul(coat.oneMinus());
    return mix(colour, vec3(0.062, 0.054, 0.047).mul(lit), dirt.mul(0.75)).mul(bead).add(sharp.mul(coat).mul(dirt.mul(0.75).oneMinus()).mul(bead)).add(glint);
  };

  // Behind a lens: where the eye's line meets what lies `deep` metres under it. `way` is
  // the lamp's own direction outwards along the car.
  const behind = (n, deep, back) => {
    const to = normalize(eye), side = cross(n, vec3(0, 1, 0)).mul(sign(at.x)).mul(back ? 1 : -1), into = max(dot(to, n), 0.3);
    return mark.sub(vec2(dot(to, side), to.y).mul(deep).div(into));
  };
  const inBox = (q, x0, x1, y0, y1, soft = 0.0015) => smoothstep(x0, x0 + soft, q.x).mul(falling(x1 - soft, x1, q.x)).mul(smoothstep(y0, y0 + soft, q.y)).mul(falling(y1 - soft, y1, q.y));
  // Rows of light-emitting diodes, evened out where they are too small to be told apart
  const diodes = (q, pitch, size) => {
    const cell = q.div(pitch), d = fract(cell).sub(0.5).mul(pitch).length(), small = max(dFdx(q).length(), dFdy(q).length()).toVar(), mean = Math.PI * size * size / (pitch * pitch);
    return mix(falling(size * 0.6, float(size).mul(1.25).add(small.mul(0.6)), d).add(falling(0, pitch * 0.62, d).mul(0.12)), float(mean * 1.3 + 0.05), smoothstep(pitch * 0.28, pitch * 0.62, small));
  };
  // The ribs moulded into a reflector, which catch the light of the street one by one
  const facets = (q, size) => { const f = fract(q.div(size)).sub(0.5), fade = smoothstep(size * 0.25, size * 0.7, max(dFdx(q).length(), dFdy(q).length())); return mix(abs(f.x).add(abs(f.y)).mul(1.1).add(0.35), float(0.9), fade); };

  const HIGH = TAIL_LAMP.high - TAIL_LAMP.low, EDGE = 0.011;
  // Its long upper band is the tail light, and shines brighter when it brakes. Under that,
  // from the middle outwards: reversing light, indicator and brake light.
  const tail = ({ n, world, view, slant }) => {
    const q = behind(n, 0.02, true).toVar(), top = mark, side = step(0, at.x), blink = mix(blinkRight, blinkLeft, side), street = streetLight(world).add(seen(world, 4).mul(0.6)).toVar();
    const band = [0.1, HIGH - EDGE], row = [EDGE, 0.086], cells = [[EDGE, 0.1], [0.11, 0.222], [0.232, 0.57]];
    const within = (box, from) => inBox(q, box[0], box[1], from[0], from[1], 0.003).mul(inBox(top, box[0] - 0.002, box[1] + 0.002, from[0] - 0.002, from[1] + 0.002));
    const running = within([EDGE, 0.57], band), clear = within(cells[0], row), amber = within(cells[1], row), brake = within(cells[2], row);
    const ribs = facets(q, 0.011), dot2 = diodes(q.sub(vec2(0, 0.003)), 0.0175, 0.0048).toVar(), fine = diodes(q.sub(vec2(0.002, 0.0045)), 0.0145, 0.0044).toVar();
    const glass = vec3(0.16, 0.004, 0.003).mul(running.add(brake)).add(vec3(0.3, 0.085, 0.004).mul(amber)).add(vec3(0.34, 0.35, 0.36).mul(clear)).mul(street).mul(ribs);
    const shone = RED.mul(running.mul(dot2.mul(u.brake.mul(6).add(1.3)).add(u.brake.mul(0.6).add(0.06))))
      .add(RED.mul(brake).mul(u.brake.mul(fine.mul(11).add(1.1)).add(fine.mul(0.1)).add(0.035)))
      .add(AMBER.mul(amber).mul(blink).mul(fine.mul(9).add(1.1)))
      .add(vec3(1, 0.93, 0.82).mul(clear).mul(backing).mul(ribs.mul(3.5)));
    const wet = drops(vec2(mark.x, mark.y), n), rough = normalize(world.add(outwards(wet.xyz.add(vec3(0, 1e-5, 0))).mul(wet.xyz.length().mul(0.8))));
    return vec3(0.004).add(glass).add(shone.mul(wet.a.mul(0.25).add(1))).add(seen(reflect(view, rough), 0.5).mul(mirrorLike(slant, 0.045)));
  };

  const FRONT = HEAD_LAMP.high - HEAD_LAMP.low;
  // Seen from the middle outwards: high beam, low beam, and the indicator round the corner
  const head = ({ n, world, view, slant }) => {
    const q = behind(n, 0.035, false).toVar(), blink = mix(blinkRight, blinkLeft, step(0, at.x)), street = streetLight(world).add(seen(reflect(view, world), 3)).toVar(), mid = FRONT / 2;
    const cell = (x0, x1) => inBox(q, x0, x1, 0.008, FRONT - 0.008, 0.004).mul(inBox(mark, x0 - 0.002, x1 + 0.002, 0.006, FRONT - 0.006));
    const lampOf = x => { const d = q.sub(vec2(x, mid)).length(); return { bulb: falling(0.012, 0.034, d), bowl: falling(0.036, 0.04, d) }; };
    const low = lampOf(0.215), high = lampOf(0.085), box = cell(0.008, 0.292), amber = cell(0.302, 0.47), ribs = facets(q, 0.013);
    const chrome = vec3(0.34).mul(street).mul(mix(ribs, float(0.35), low.bowl.max(high.bowl))).mul(box);
    const shone = lin(0xfff0dc).mul(u.head).mul(box).mul(low.bulb.mul(26).add(low.bowl.mul(4)).add(high.bowl.mul(0.5)).add(high.bulb.mul(1.2)).add(0.35));
    return vec3(0.004).add(chrome).add(shone).add(vec3(0.3, 0.09, 0.005).mul(street).mul(ribs).mul(amber)).add(AMBER.mul(amber).mul(blink.mul(6).add(u.head.mul(0.12))).mul(ribs)).add(seen(reflect(view, world), 0.6).mul(mirrorLike(slant, 0.05)));
  };

  // Water on a window: beads, the few that have grown heavy and run down, and on the back
  // one the fan that its wiper keeps clear. Returns the slope and how much water there is.
  const running = look.dry ? () => vec3(0) : Fn(([where]) => {
    const lane = where.x.div(0.052), id = floor(lane), chance = hash1(id.add(3.7)), turn = u.time.mul(chance.mul(0.05).add(0.022)).add(chance.mul(17)), age = fract(turn), path = hash1(id.add(floor(turn).mul(7.3)));
    const head = age.mul(age).mul(0.62).negate().add(0.42), up = where.y.sub(head), sway = sin(where.y.mul(38).add(path.mul(20))).mul(0.0025).add(sin(where.y.mul(91).add(path.mul(9))).mul(0.0012));
    const off = fract(lane).sub(0.5).mul(0.052).sub(path.sub(0.5).mul(0.03)).sub(sway), there = step(0.45, path);
    const drop = falling(0.0022, 0.0042, vec2(off, up.mul(0.6)).length()), trail = falling(0.001, 0.0026, abs(off)).mul(step(0, up)).mul(falling(0.02, 0.3, up)).mul(0.55);
    return vec3(off.div(0.004).mul(drop.max(trail)), drop.max(trail).mul(there), falling(0.004, 0.006, abs(off)).mul(step(0, up)).mul(falling(0.1, 0.34, up)).mul(there));
  });
  const glassy = ({ n, world, view }) => {
    const back = step(at.z, -1.2).mul(step(0.4, abs(n.z))), where = vec2(at.x, at.y.sub(1).mul(1.4)), pivot = where.sub(vec2(-0.15, 0)), far = pivot.length();
    const swept = back.mul(smoothstep(0.1, 0.112, far)).mul(falling(0.4, 0.408, far)).mul(smoothstep(-0.05, 0.04, pivot.y)).toVar();
    const wet = drops(mark, n).toVar(), run = running(where).mul(back).mul(swept.oneMinus()).toVar(), kept = swept.mul(0.93).oneMinus().mul(run.z.mul(0.85).oneMinus()).toVar();
    const lean = wet.xyz.mul(kept).add(vec3(run.x.mul(0.7), run.y.mul(0.3), 0)).toVar(), rough = normalize(world.add(outwards(lean.add(vec3(0, 1e-5, 0))).mul(lean.length()))).toVar(), water = wet.a.mul(kept).max(run.y).toVar();
    const sharp = seen(reflect(view, rough), 0.2).mul(mirrorLike(rough.dot(view).negate(), 0.075));
    // A drop is a small lens: it shows the lights beyond it, upside down.
    const through = seen(normalize(view.add(outwards(lean.add(vec3(0, 1e-5, 0))).mul(lean.length()).mul(-0.9))), 2.5).mul(water).mul(0.16);
    // Away from the wiper's fan the glass is a little misted.
    const mist = seen(world, 5).mul(back).mul(swept.oneMinus()).mul(0.012);
    return vec4(sharp.add(through).add(mist), water.mul(0.35).add(0.3));
  };

  const glass = (() => {
    const shown = Fn(() => { const n = normalize(local).toVar(), world = outwards(n).toVar(), view = normalize(p.sub(cameraPosition)).toVar(); return glassy({ n, world, view }); })().toVar();
    return Object.assign(shading.material('car glass', { moved, shade: () => shown.rgb, alpha: () => shown.a, transparent: true, depthWrite: false, air: false }), {
      premultipliedAlpha: true, blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
      blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor, // alpha is the height above the road, for the reflection
    });
  })();

  const materials = {
    paint: make('paint', paint), glass,
    trim: make('trim', ({ world, view, slant }) => vec3(0.02, 0.02, 0.022).mul(streetLight(world)).add(vec3(0.05).mul(fromRoad(world))).add(seen(reflect(view, world), 2.6).mul(mirrorLike(slant, 0.03)).mul(0.55))),
    // Only what comes in through the windows, most of it on the dashboard and, from behind, on
    // the backs of the seats; and the dials' own light on the driver's side. From close by it's
    // darker, as the eye is used to the street; from further off the seats would be lost.
    cabin: make('cabin', ({ n, world }) => {
      const dials = at.sub(vec3(-0.36, 0.9, 0.5)), far = smoothstep(4.5, 9, cameraPosition.distance(p)), light = lightAt(p.add(vec3(0, 0.4, 0))).mul(saturate(world.y).mul(1.6).add(0.35)).mul(smoothstep(0.45, 1.05, at.y)).mul(smoothstep(0.1, 0.55, at.z).mul(2.5).add(1).add(saturate(n.z.negate()).mul(falling(-0.5, 0.2, at.z)).mul(6))).mul(mix(0.45, 1, far));
      return vec3(0.08, 0.08, 0.086).mul(light.add(vec3(0.5, 0.2, 0.06).mul(float(0.005).div(dials.dot(dials).add(0.03)))));
    }),
    dials: make('dials', () => {
      const dial = x => { const d = mark.sub(vec2(x, 0.5)).mul(vec2(3.1, 1)), r = d.length(), tick = step(0.55, fract(d.x.atan(d.y).mul(3.2))); return falling(0.02, 0.05, abs(r.sub(0.36))).mul(tick).add(falling(0.012, 0.03, abs(d.x.add(d.y.mul(0.6)))).mul(step(r, 0.32)).mul(step(0, d.y)).mul(2)); };
      const clock = step(1.5, mark.x), q = vec2(mark.x.sub(2).mul(3.54), mark.y), bar = (x, y, w, h) => step(abs(q.x.sub(x)), w).mul(step(abs(q.y.sub(y)), h)); // both in heights of the display
      const figures = CLOCK.flatMap(([across, lit]) => { const x = across * 3.54; return [[x, 0.76, 0.1, 0.025], [x, 0.5, 0.1, 0.025], [x, 0.24, 0.1, 0.025], [x - 0.13, 0.63, 0.025, 0.1], [x + 0.13, 0.63, 0.025, 0.1], [x - 0.13, 0.37, 0.025, 0.1], [x + 0.13, 0.37, 0.025, 0.1]].filter((_, k) => lit[k] === '1'); });
      const digits = [...figures, [1.73, 0.6, 0.025, 0.03], [1.73, 0.4, 0.025, 0.03]].reduce((sum, at) => sum.max(bar(...at)), float(0)).mul(nearby(3, 7)); // from further away they'd be dots that float
      return mix(vec3(1, 0.36, 0.07).mul(dial(0.27).add(dial(0.73))).mul(1.5), vec3(0.1, 0.75, 0.5).mul(digits).mul(0.2), clock).add(0.002);
    }),
    // Black rubber, worn paler on the shoulders, with cuts across the tread and ribs on the wall
    tyre: make('tyre', ({ world, view, slant }) => {
      const r = at.yz.length(), angle = at.y.atan(at.z).div(2 * Math.PI), x = abs(at.x), tread = smoothstep(WHEEL_RADIUS - 0.02, WHEEL_RADIUS - 0.01, r);
      const cut = step(0.86, fract(angle.mul(64).add(x.mul(9)))).mul(step(0.05, x)).add(step(0.9, fract(angle.mul(64).sub(at.x.mul(14)))).mul(step(x, 0.042))), groove = step(r, WHEEL_RADIUS - 0.003).mul(step(x, 0.055));
      const ring = falling(0.0012, 0.003, abs(r.sub(0.268))).add(falling(0.0012, 0.003, abs(r.sub(0.301)))), ribs = step(0.5, fract(angle.mul(110))).mul(step(0.283, r)).mul(step(r, 0.294));
      const colour = mix(float(0.05).add(ring.mul(0.04)).add(ribs.mul(0.014)), mix(0.07, 0.01, cut.max(groove)), tread);
      return vec3(colour).mul(1.3).mul(streetLight(world).add(fromRoad(world))).add(seen(reflect(view, world), 3.4).mul(mirrorLike(slant, 0.03)).mul(mix(0.5, cut.max(groove).mul(0.8).oneMinus(), tread)));
    }),
    rim: make('rim', ({ world, view, slant }) => vec3(0.3, 0.305, 0.315).mul(streetLight(world)).add(vec3(0.62, 0.63, 0.66).mul(seen(reflect(view, world), 2.4)).mul(mirrorLike(slant, 0.4)))),
    disc: make('disc', ({ world, view }) => { const r = at.yz.length(); return vec3(0.09, 0.085, 0.08).mul(streetLight(world)).add(seen(reflect(view, world), 3).mul(0.3)).mul(sin(r.mul(2400)).mul(0.1).add(0.9)).mul(step(0.076, r).mul(0.8).add(0.2)); }),
    metal: make('metal', ({ world, view }) => vec3(0.16, 0.155, 0.15).mul(streetLight(world).add(fromRoad(world))).add(seen(reflect(view, world), 4).mul(0.22)).mul(smoothstep(0.029, 0.0325, vec2(abs(at.x).sub(0.5), at.y.sub(0.25)).length()).mul(0.96).add(0.04))), // sooty inside
    // The door mirrors show the street behind, in glass that bulges a little
    mirror: make('mirror', ({ n, view }) => seen(reflect(view, outwards(normalize(n.add(vec3(mark.x.mul(sign(at.x)).mul(-0.06), mark.y.mul(0.05), 0))))), 0.15).mul(0.42).mul(falling(0.75, 1.15, max(abs(mark.x), abs(mark.y))).mul(0.6).add(0.4)).add(0.002)),
    plates: make('plates', ({ world, view, slant }) => texture(plates, mark).rgb.mul(streetLight(world).mul(0.8).add(vec3(0.45, 0.42, 0.36).mul(step(at.z, 0)).mul(smoothstep(0.55, 0.85, at.y).mul(0.8).add(0.2)))).add(seen(reflect(view, world), 2.5).mul(mirrorLike(slant, 0.03)))),
    lights: make('lights', head),
    tail: make('tail', tail),
    stop: make('stop', () => { const q = vec2(mark.x.sub(3), mark.y.sub(1.312)); return RED.mul(diodes(q.add(vec2(0, 0.008)), 0.016, 0.0048).mul(u.brake.mul(12)).add(u.brake.mul(1.2)).add(0.012)); }),
    blinkers: make('blinkers', ({ world, view, slant }) => vec3(0.3, 0.09, 0.005).mul(streetLight(world)).add(AMBER.mul(mix(blinkRight, blinkLeft, step(0, at.x)).mul(3))).add(seen(reflect(view, world), 1).mul(mirrorLike(slant, 0.045)))),
    reflectors: make('reflectors', ({ world, view, slant }) => vec3(0.3, 0.006, 0.004).mul(streetLight(world)).mul(facets(at.xy, 0.007)).add(seen(reflect(view, world), 1).mul(mirrorLike(slant, 0.045)))),
  };
  materials.caliper = materials.trim;
  return {
    materials,
    set({ braking, blink, reversing = false }) {
      u.brake.value = braking ? 1 : 0;
      backing.value = reversing ? 1 : 0;
      blinkLeft.value = blink === 'left' ? 1 : 0;
      blinkRight.value = blink === 'right' ? 1 : 0;
    },
  };
}
