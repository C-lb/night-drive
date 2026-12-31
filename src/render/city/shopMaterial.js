// Shop fronts: an open shop one can see into, a rolled-down shutter, or the door to the flats.

import { Fn, If, abs, attribute, cameraPosition, clamp, dot, exp2, float, floor, fract, max, min, mix, normalize, positionWorld, pow, reflect, saturate, select, smoothstep, step, texture, varying, vec2, vec3 } from 'three/tsl';
import { falling, flat, hash1, hash2, lin, toLinear } from '../shading.js';

// The state is a number: its place in STATES (shopNames.js).
const HIGH = 3, SILL = 0.28, DEEP = 4.2, SHOW = 0.85; // metres

export function createShopMaterial(shading, interiors) {
  const { look, noiseAt, lightOn, seenAlong } = shading;
  const a = attribute('a', 'vec4'), b = attribute('b', 'vec4'), c = attribute('c', 'vec4'), tint = flat(toLinear(attribute('tint', 'vec4').xyz));
  const yaw = a.w, right = vec3(yaw.cos(), 0, yaw.sin().negate()), local = attribute('position', 'vec3');
  const position = a.xyz.add(right.mul(local.x.mul(b.x))).add(vec3(0, local.y.mul(b.y), 0));

  const shade = Fn(() => {
    const size = flat(b.xy), kind = flat(b.z), state = flat(b.w), seed = flat(c.x), at = varying(vec2(local.x.add(0.5), local.y)).mul(size).toVar(); // metres from the bottom left
    const n = varying(vec3(yaw.sin(), 0, yaw.cos())), t = varying(right), p = positionWorld, view = normalize(p.sub(cameraPosition)).toVar(), far = p.sub(cameraPosition).length();
    const lit = lightOn(p, n).toVar(), grime = noiseAt(at.add(seed.mul(40)), 6).toVar();
    const wall = tint.mul(grime.g.mul(0.24).add(noiseAt(at, 1.6).b.mul(0.2)).add(0.56)).mul(0.6).mul(step(0.05, fract(at.y.div(0.3))).mul(0.3).add(0.7)).toVar();
    // Splashed and scuffed near the ground, and run down from above
    wall.mulAssign(falling(0.05, 0.9, at.y.add(grime.r.mul(0.5))).mul(0.55).oneMinus().mul(noiseAt(vec2(at.x.add(seed.mul(40)), at.y.mul(0.1)), 5).a.mul(0.5).add(0.6)));
    // Above tall fronts: piers with sunk panels between them, and a ledge along the top
    const bays = max(floor(size.x.div(3.4).add(0.5)), 1), bay = size.x.div(bays), over = at.y.sub(4.3), rise = size.y.sub(4.3), aside = abs(fract(at.x.div(bay)).sub(0.5)).mul(bay), edge1 = bay.mul(0.5).sub(aside).sub(0.42), edge2 = min(over.sub(0.35), rise.sub(over).sub(0.6)), sunk = min(edge1, edge2);
    const relief = mix(mix(1.25, 0.35, step(0, sunk).mul(falling(0.05, 0.16, sunk))), mix(0.8, 0.62, smoothstep(0, 0.9, rise.sub(over).sub(0.6))), step(0.16, sunk)).mul(mix(1, 0.5, falling(0.02, 0.07, abs(rise.sub(over).sub(0.4)))));
    wall.mulAssign(mix(1, relief, step(0, over).mul(step(1.8, rise))));
    // The sunk panels of a tall front are windows of the floor over the lobby, some with a light on and most with a blind
    const upper = step(0.16, sunk).mul(step(0, over)).mul(step(1.8, rise)).toVar();
    const colour = wall.mul(lit).toVar(), pier = min(at.x, size.x.sub(at.x)), opening = step(0.16, pier).mul(step(at.y, HIGH));
    const wide = size.x.sub(0.32), spot = at.sub(vec2(0.16, 0));

    If(upper.greaterThan(0.5), () => {
      const which = floor(at.x.div(bay)), q = hash2(vec2(which.add(1.7), seed.mul(63))).toVar(), r = fract(q.mul(17.3)), along = fract(at.x.div(bay)), up = over.sub(0.51).div(max(rise.sub(1.27), 0.1));
      const bars = max(step(abs(fract(along.mul(3)).sub(0.5)), 0.022), step(abs(up.sub(0.3)), 0.018)), blind = step(r.mul(1.5), up).mul(step(0.18, fract(over.mul(11))).mul(0.45).add(0.55)), into = max(dot(view, n).negate(), 0.08), edge = pow(into.min(1).oneMinus(), 5).mul(0.85).add(0.07);
      const lamp = mix(lin(0xffdcae), lin(0xe6f0ff), step(0.55, fract(q.mul(5.1)))).mul(step(q, 0.3)).mul(r.mul(0.5).add(0.12)), inner = lamp.mul(mix(up.mul(0.5).add(0.35), float(0.8), blind)).add(vec3(0.24).mul(blind).mul(lit).mul(0.5));
      colour.assign(mix(inner.mul(edge.oneMinus()).add(seenAlong(p, reflect(view, n)).mul(edge)).mul(grime.a.mul(0.3).add(0.75)), tint.mul(0.35).mul(lit), bars));
    });
    If(opening.greaterThan(0.5).and(state.lessThan(0.5)), () => {
      const into = max(dot(view, n).negate(), 0.08), slide = vec2(dot(view, t), view.y).div(into).toVar();
      const side = select(slide.x.greaterThan(0), wide.sub(spot.x), spot.x).div(max(abs(slide.x), 0.001)), upDown = select(slide.y.greaterThan(0), float(HIGH).sub(spot.y), spot.y).div(max(abs(slide.y), 0.001));
      const hit = min(min(side, upDown), DEEP).toVar(), end = spot.add(slide.mul(hit)).toVar(), show = spot.add(slide.mul(SHOW));
      const corner = vec2(kind.mod(4), floor(kind.div(4)));
      const inPicture = q => corner.add(clamp(vec2(q.x.div(wide), float(1).sub(q.y.div(HIGH))), 0.006, 0.994)).div(4), blur = saturate(far.div(26)).mul(4).add(0.3);
      const back = texture(interiors, inPicture(end)).depth(0).level(blur).rgb, front = texture(interiors, inPicture(show)).depth(1).level(blur);
      const isBack = step(DEEP - 0.01, hit), isSide = step(side, upDown).mul(isBack.oneMinus()), up = step(0, slide.y).mul(isBack.oneMinus()).mul(isSide.oneMinus());
      const tone = texture(interiors, corner.add(vec2(0.5, 0.05)).div(4)).depth(0).level(6).rgb.mul(0.8).add(0.12);
      // The shelves go on along the sides.
      const sideWall = mix(tone, texture(interiors, inPicture(vec2(hit.div(DEEP).mul(wide), end.y))).depth(0).level(blur.add(0.6)).rgb, 0.8).mul(0.8), floorTile = mix(vec3(0.3, 0.28, 0.25), vec3(0.5, 0.48, 0.44), step(0.5, fract(end.x.add(floor(hit.mul(2)).mul(0.5)))));
      const tube = falling(0.1, 0.16, abs(fract(end.x.div(1.7)).sub(0.5)).mul(1.7)).mul(step(0.7, hit)).mul(step(hit, DEEP - 0.6)).mul(up);
      const seen = mix(mix(floorTile, vec3(0.62), up), sideWall, isSide), room = mix(seen, back, isBack).mul(hit.mul(-0.07).add(1.12)).toVar();
      const warm = mix(lin(0xffe4bc), lin(0xf0f6ff), step(0.45, hash1(seed.mul(3.1))));
      const inShow = step(0, show.x).mul(step(show.x, wide)).mul(step(0, show.y)).mul(step(show.y, HIGH)).mul(step(SHOW, hit));
      room.assign(mix(room, front.rgb.mul(1.1), front.a.mul(inShow)));
      const inner = room.mul(room).mul(warm).mul(hash1(seed.mul(13.3)).mul(1.9).add(0.9)).add(tube.mul(7));
      // Glass with thin frames, but food shops stand open to the street.
      const openAir = step(kind, look.interiors.openAir.length - 0.5).mul(step(0.4, hash1(seed.mul(7.7)))), pane = wide.div(max(floor(wide.div(1.25).add(0.5)), 1));
      const frame = max(step(abs(fract(spot.x.div(pane).add(0.5)).sub(0.5)).mul(pane), 0.03), max(step(abs(spot.y.sub(2.35)), 0.03), step(spot.y, SILL))).mul(openAir.oneMinus());
      const bounce = seenAlong(p, reflect(view, n)), edge = pow(into.min(1).oneMinus(), 5).mul(0.8).add(0.05).mul(openAir.oneMinus());
      colour.assign(mix(inner.mul(edge.oneMinus()).add(bounce.mul(edge)), mix(vec3(0.05), tint.mul(0.4), step(0.5, hash1(seed))).mul(lit), frame));
    });
    If(opening.greaterThan(0.5).and(abs(state.sub(1)).lessThan(0.5)), () => {
      const rib = fract(at.y.div(0.11)), shape = smoothstep(0, 0.35, rib).mul(falling(0.6, 1, rib)).mul(0.6).add(0.4), fade = saturate(far.div(40));
      const metal = mix(vec3(0.3, 0.32, 0.33), mix(lin(0x5f7f74), lin(0x8a7a64), hash1(seed.mul(5))), step(0.5, hash1(seed.mul(9)))).mul(mix(shape, float(0.7), fade)).mul(grime.a.mul(0.75).add(0.38)).mul(mix(vec3(1), vec3(0.62, 0.5, 0.38), saturate(grime.r.mul(1.7).sub(0.62)).mul(falling(0.2, 2.6, at.y).mul(0.7).add(0.3)))); // rust, most of it low down
      // Stuck-on bills: a heading and lines of print
      const sheet = spot.div(vec2(0.46, 0.64)), which = floor(sheet), on = fract(sheet), luck = hash2(which.add(seed.mul(17))), paper = step(0.8, luck).mul(step(abs(spot.y.sub(1.5)), 0.6)).mul(step(abs(on.x.sub(0.5)), 0.42)).mul(step(abs(on.y.sub(0.5)), 0.44));
      const line = floor(on.y.mul(16)), print = step(0.45, fract(on.y.mul(16))).mul(step(0.14, on.x)).mul(step(on.x, hash2(vec2(line, luck.mul(91))).mul(0.4).add(0.45))).mul(step(on.y, 0.66)), heading = step(0.72, on.y).mul(step(on.y, 0.86)).mul(step(abs(on.x.sub(0.5)), 0.33));
      const printed = mix(vec3(0.42, 0.38, 0.31), mix(vec3(0.3, 0.04, 0.03), vec3(0.05, 0.06, 0.1), step(0.9, luck)), max(print.mul(0.6), heading).mul(falling(8, 30, far)));
      colour.assign(mix(metal, printed, paper.mul(0.85)).mul(lit).add(seenAlong(p, reflect(view, n)).mul(0.05)));
    });
    If(opening.greaterThan(0.5).and(look.homes ? abs(state.sub(2)).lessThan(0.5) : state.greaterThan(1.5)), () => {
      // Steps going up behind a gate, under one cold tube
      const tread = floor(spot.y.div(0.18)), stair = mix(vec3(0.36, 0.42, 0.38), vec3(0.16, 0.18, 0.17), step(0.72, fract(spot.y.div(0.18)))).mul(exp2(tread.mul(-0.07))).mul(1.5);
      const gate = max(step(abs(fract(spot.x.div(0.13)).sub(0.5)), 0.09), step(abs(fract(spot.y.div(0.75)).sub(0.5)), 0.025)).mul(falling(12, 45, far));
      const door = step(abs(spot.x.sub(wide.mul(0.5))), 0.62).mul(step(spot.y, 2.5)), boxes = step(abs(spot.y.sub(1.45)), 0.4).mul(step(0.15, fract(spot.x.div(0.26)))).mul(step(0.18, fract(spot.y.div(0.18))));
      colour.assign(mix(mix(wall, vec3(0.32, 0.35, 0.34), boxes.mul(0.7)).mul(lit), mix(stair, vec3(0.1).mul(lit), gate), door));
    });
    // The front of a house: a door under a lamp, a window with frosted glass, or a garage
    if (look.homes) If(state.greaterThan(2.5), () => {
      const plain = tint.mul(grime.g.mul(0.3).add(0.62)).mul(step(0.03, fract(at.y.div(0.42))).mul(0.12).add(0.88)).toVar(), garage = step(4.2, size.x).mul(step(0.52, hash1(seed.mul(5.3)))), side = mix(float(0.24), float(0.76), step(0.5, hash1(seed.mul(3.7))));
      const x = at.x.div(size.x), door = step(abs(at.x.sub(side.mul(size.x))), 0.47).mul(step(at.y, 2.15)), rim = step(abs(at.x.sub(side.mul(size.x))), 0.54).mul(step(at.y, 2.22)).sub(door), other = at.x.sub(side.oneMinus().mul(size.x));
      const grain = step(0.1, fract(at.x.div(0.16))).mul(0.25).add(0.75), slot = step(abs(at.x.sub(side.mul(size.x)).add(0.2)), 0.06).mul(step(abs(at.y.sub(1.25)), 0.6)), wood = mix(lin(0x5a3a26), lin(0x4a5258), step(0.5, hash1(seed.mul(9.1)))).mul(grain);
      const wideWindow = step(abs(other), 0.85).mul(step(abs(at.y.sub(1.65)), 0.6)).mul(garage.oneMinus()), bar = max(step(abs(fract(other.div(0.14)).sub(0.5)), 0.1), step(abs(abs(at.y.sub(1.65)).sub(0.57)), 0.03)), shutter = step(abs(other), 1.35).mul(step(at.y, 2.4)).mul(garage), awake = step(0.42, hash1(seed.mul(7.9)));
      const base = step(at.y, 0.35), lamp = falling(0.02, 0.11, vec2(at.x.sub(side.mul(size.x)).sub(0.68), at.y.sub(1.95)).length());
      colour.assign(mix(plain, vec3(0.12), base.mul(0.7)).mul(lit));
      colour.assign(mix(colour, vec3(0.05).mul(lit), rim));
      colour.assign(mix(colour, wood.mul(lit).add(lin(0xffd9a0).mul(slot).mul(awake).mul(0.8)), door));
      colour.assign(mix(colour, mix(lin(0xffdfae).mul(awake.mul(0.75).add(0.03)).mul(grime.r.mul(0.4).add(0.7)), vec3(0.16).mul(lit), bar), wideWindow));
      colour.assign(mix(colour, mix(vec3(0.3, 0.32, 0.33), vec3(0.42, 0.4, 0.36), step(0.5, seed)).mul(step(0.14, fract(at.y.div(0.13))).mul(0.4).add(0.6)).mul(lit), shutter));
      colour.addAssign(lin(0xffd9a0).mul(lamp).mul(3.5));
      // Above: a second row of the same plain wall
      colour.mulAssign(mix(1, 0.7, step(x, 0.006)));
    });
    return colour;
  });
  return shading.material('shops', { position, shade });
}
