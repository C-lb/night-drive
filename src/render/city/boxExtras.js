// Faces of boxes that only some looks have. A look lists them in `boxes`, and only those
// become part of its shader.

import { Fn, If, abs, dot, float, floor, fract, max, min, mix, mod, positionWorld, saturate, select, sin, smoothstep, step, vec2, vec3 } from 'three/tsl';
import { KIND } from './content.js';
import { SCREENS } from './signLife.js';
import { TRAIN } from './viaduct.js';
import { falling, hash1, hash2, lin } from '../shading.js';

// Moves the carriages in the corner shader: each goes on by one length, and then the next
// one along takes its number. a.z is where it stands, dress.x its number. Returns a place.
export function trains(u, { dress, position }) {
  const steps = u.time.mul(TRAIN.speed / TRAIN.carriage), number = dress.x.mul(255), is = abs(dress.w.mul(255).sub(KIND.train)).lessThan(0.5);
  const inTrain = step(mod(number.sub(floor(steps)).add(TRAIN.slots * 1000), TRAIN.slots), TRAIN.long - 0.5);
  return select(is, vec3(position.x, position.y, position.z.add(fract(steps).mul(TRAIN.carriage))).mul(inTrain), position);
}

const bricks = (at, wide, high) => { // joints, and a tone for each brick
  const row = floor(at.y.div(high)), across = at.x.div(wide).add(row.mul(0.5)), cell = vec2(floor(across), row), f = vec2(fract(across), fract(at.y.div(high)));
  return { joint: max(step(f.x, 0.05), step(f.y, 0.14)), tone: hash2(mod(cell, 512).add(3.3)) };
};

const DRAW = {
  // Slow pictures in light, one after another, each for a quarter of a minute
  screen({ at, whole, seed, tint, front, colour, glow, u, far }) {
    const uv = at.div(whole).add(0.5).toVar(), wide = whole.x.div(whole.y), t = u.time.mul(0.12).add(seed.mul(40)).toVar(), q = vec2(uv.x.mul(wide), uv.y).toVar();
    const a = mix(vec3(0.02, 0.12, 0.5), vec3(0.75, 0.06, 0.32), step(0.5, tint.x)).toVar(), b = mix(vec3(0.05, 0.75, 0.8), vec3(1, 0.62, 0.14), step(0.5, tint.y)).toVar();
    const waves = () => { const w = sin(q.x.mul(3.2).add(t.mul(2)).add(sin(q.y.mul(4).add(t)).mul(0.8))).mul(0.12).add(q.y); return mix(mix(a, b, smoothstep(0.3, 0.75, w)), vec3(1, 0.97, 0.9), falling(0.015, 0.05, abs(fract(w.mul(4)).sub(0.5))).mul(0.4)); };
    const discs = () => {
      const c = mix(b.mul(0.35), a.mul(0.6), uv.y).toVar();
      for (const [n, r] of [0.36, 0.26, 0.17, 0.1].entries()) {
        const spot = vec2(sin(t.mul(0.5 + n * 0.17).add(n * 2.1)).mul(0.36).add(0.5).mul(wide), sin(t.mul(0.37 + n * 0.21).add(n * 1.3)).mul(0.28).add(0.5)), d = q.sub(spot).length();
        c.assign(mix(c, mix(b, vec3(1, 0.96, 0.88), n / 4), falling(r - 0.012, r, d)));
      }
      return c;
    };
    // Fish going by over sand, or lanterns: soft bodies on a gradient
    const drift = () => {
      const c = mix(a.mul(1.1), b.mul(0.55), uv.y.oneMinus().mul(uv.y.oneMinus())).toVar();
      for (const n of [0, 1, 2]) {
        const cell = 0.42 + n * 0.13, along = q.x.div(cell).add(t.mul(0.55 - n * 0.12)).add(n * 3.7), k = floor(along), y = hash1(k.mul(0.173).add(n)).mul(0.76).add(0.12).add(sin(t.mul(1.3).add(k)).mul(0.03)), d = vec2(fract(along).sub(0.5).mul(cell), uv.y.sub(y)).div(vec2(0.13 - n * 0.02, 0.055 - n * 0.008));
        const body = falling(0.85, 1, d.length()), tail = step(abs(d.y), d.x.sub(0.75).mul(1.1)).mul(step(d.x, 1.45));
        c.assign(mix(c, mix(vec3(1, 0.5, 0.2), vec3(1, 0.95, 0.85), hash1(k.mul(0.31).add(n * 7))), max(body, tail)));
      }
      return c;
    };
    const skyline = () => { const n = floor(q.x.mul(9).add(t.mul(0.6))), high = hash1(mod(n, 97).mul(0.113)).mul(0.5).add(0.12), sun = falling(0.19, 0.2, q.sub(vec2(wide.mul(0.62), 0.56)).length()); return mix(mix(mix(b, a, uv.y), vec3(1, 0.93, 0.8), sun), a.mul(0.12), step(uv.y, high)); };
    const show = u.time.mul(0.065).add(seed.mul(9)), now = mod(floor(show), 4), into = smoothstep(0.93, 1, fract(show));
    const scene = Fn(([k]) => {
      const c = vec3(0).toVar();
      If(k.lessThan(0.5), () => { c.assign(waves()); }).ElseIf(k.lessThan(1.5), () => { c.assign(discs()); }).ElseIf(k.lessThan(2.5), () => { c.assign(drift()); }).Else(() => { c.assign(skyline()); });
      return c;
    });
    const picture = scene(now).toVar();
    If(into.greaterThan(0.001), () => { picture.assign(mix(picture, scene(mod(now.add(1), 4)), into)); });
    // What it is doing (screenLife in signLife.js) is in the last part of its colour: dark, dim, stuck on one colour, and so on.
    const states = Object.values(SCREENS), split = n => ((states[n].byte + states[n + 1].byte) / 510) ** 2.2, of = pick => states.slice(0, -1).reduceRight((rest, state, n) => select(tint.z.lessThan(split(n)), pick(state), rest), float(pick(states.at(-1))));
    picture.assign(mix(picture, a, of(state => (state.plain ? 1 : 0))).mul(of(state => state.power)));
    // Rows of lamps, seen close up
    const grid = falling(0.3, 0.5, fract(at.div(0.055)).sub(0.5).length()).mul(0.7).add(0.62), panels = step(0.012, min(fract(at.x.div(1.28)), fract(at.y.div(1.28)))).mul(0.12).add(0.88);
    colour.assign(vec3(0.01));
    glow.assign(picture.mul(2.1).mul(mix(1, grid, falling(14, 40, far))).mul(panels).mul(front));
  },

  // Rows of cans and bottles behind a lit window, buttons and a hatch
  vending({ at, whole, seed, front, tint, colour, glow, far }) {
    const h = at.y.add(whole.y.mul(0.5)), window = step(abs(at.x), 0.43).mul(step(0.78, h)).mul(step(h, 1.7)), row = floor(h.sub(0.78).div(0.306)), col = floor(at.x.add(0.43).div(0.086));
    const f = vec2(fract(at.x.add(0.43).div(0.086)), fract(h.sub(0.78).div(0.306))), id = hash2(vec2(floor(col.div(2)).add(seed.mul(31)), row.add(seed.mul(7)))).toVar();
    const can = step(abs(f.x.sub(0.5)), 0.36).mul(step(0.24, f.y)).mul(step(f.y, id.mul(0.3).add(0.62))), hue = mix(mix(vec3(0.75, 0.05, 0.04), vec3(0.03, 0.3, 0.12), step(0.25, id)), mix(vec3(0.05, 0.16, 0.6), mix(vec3(0.75, 0.42, 0.04), vec3(0.6, 0.62, 0.6), step(0.8, id)), step(0.62, id)), step(0.45, id));
    const label = step(0.42, f.y).mul(step(f.y, 0.54)), button = step(f.y, 0.13).mul(step(0.03, f.y)).mul(step(abs(f.x.sub(0.5)), 0.3));
    const lamp = vec3(0.86, 0.95, 1), shown = mix(mix(lamp.mul(0.95), mix(hue, vec3(0.85), label.mul(0.7)).mul(0.9), can), mix(vec3(0.1, 0.7, 1), vec3(1, 0.12, 0.08), step(0.72, hash1(id.mul(9)))).mul(1.3), button);
    const picture = mix(shown, vec3(0.5, 0.55, 0.58), smoothstep(18, 45, far));
    const hatch = step(abs(at.x), 0.3).mul(step(0.18, h)).mul(step(h, 0.4)), slot = step(abs(at.x.sub(0.3)), 0.1).mul(step(0.5, h)).mul(step(h, 0.68)), head = step(1.72, h);
    colour.assign(mix(colour, vec3(0.015), hatch.max(slot).mul(front)));
    glow.assign(mix(tint.mul(0.5).mul(head), picture.mul(1.9), window).mul(front));
  },

  // Paper with ribs, brightest at its middle
  lantern({ at, whole, tint, view, n, colour, glow, onY }) {
    const rib = fract(at.y.div(0.045)).sub(0.5).abs().mul(0.5).add(0.72), side = saturate(abs(dot(view, n)));
    colour.mulAssign(0.4);
    glow.assign(tint.mul(rib).mul(side.mul(0.6).add(0.5)).mul(2.1).mul(onY.mul(0.4).oneMinus()));
    glow.addAssign(vec3(1, 0.5, 0.2).mul(falling(0, 0.5, abs(at.x).div(whole.x))).mul(0.35));
  },

  // Cloth in strips, with a pale round mark on every other one
  noren({ at, whole, seed, tint, colour, lit, shading, p, n }) {
    const strip = whole.x.div(floor(whole.x.div(0.42).add(0.5)).max(2)), across = at.x.add(whole.x.mul(0.5)).div(strip), k = floor(across), f = fract(across), below = step(at.y, whole.y.mul(0.28));
    const d = vec2(f.sub(0.5).mul(strip), at.y.add(0.05)).length(), mark = select(seed.greaterThan(0.5), step(d, 0.13), step(d, 0.14).mul(step(0.09, d))).mul(step(0.5, fract(k.mul(0.5).add(0.25))));
    colour.assign(mix(tint.mul(sin(at.x.mul(24).add(k)).mul(0.14).add(0.86)), vec3(0.75, 0.72, 0.64), mark.mul(0.9)));
    colour.mulAssign(max(step(0.035, f).mul(step(f, 0.965)), below.oneMinus()).mul(0.93).add(0.07));
    lit.addAssign(shading.lightAt(p.sub(n.mul(0.8))).mul(0.6));
  },

  brick({ at, colour, tint, dirt, far }) {
    const { joint, tone } = bricks(at, 0.23, 0.075), near = falling(8, 26, far);
    colour.assign(tint.mul(mix(1, tone.mul(0.55).add(0.72), near.mul(0.7).add(0.3))).mul(mix(1, 1.45, joint.mul(near).mul(0.5))).mul(dirt.r.mul(0.7).add(0.5)));
  },

  // A wall of brick with an arch in it: a ring of stones, and over the shop a dark round window
  arch({ at, whole, front, colour, tint, dirt, far, glow, seed }) {
    const { joint, tone } = bricks(at, 0.23, 0.075), near = falling(8, 30, far), wall = tint.mul(tone.mul(0.5).add(0.72)).mul(mix(1, 1.4, joint.mul(near).mul(0.5))).mul(dirt.r.mul(0.7).add(0.5)).toVar();
    const h = at.y.add(whole.y.mul(0.5)), over = h.sub(3.4), r = vec2(at.x.div(2.95), over.max(0).div(2.55)).length(), rim = vec2(at.x.div(3.45), over.max(0).div(3.05)).length();
    const angle = at.x.atan(over.max(0.01)), stones = step(0.09, fract(angle.mul(7.6))).mul(0.4).add(0.6), ring = step(1, r).mul(step(rim, 1)), inside = step(r, 1);
    const band = step(abs(h.sub(whole.y.sub(0.55))), 0.16).add(step(abs(h.sub(whole.y.sub(1.15))), 0.05));
    wall.assign(mix(wall, vec3(0.42, 0.37, 0.3).mul(stones).mul(dirt.g.mul(0.5).add(0.6)), ring));
    wall.assign(mix(wall, vec3(0.42, 0.37, 0.3).mul(dirt.g.mul(0.5).add(0.6)), band.min(1)));
    const bar = max(step(abs(fract(at.x.div(0.62).add(0.5)).sub(0.5)), 0.05), step(abs(h.sub(4.55)), 0.04)), pane = mix(vec3(0.012), vec3(0.06, 0.045, 0.03), bar);
    colour.assign(select(front.greaterThan(0.5), mix(wall, pane, inside), wall));
    glow.assign(vec3(1, 0.56, 0.22).mul(inside).mul(bar.oneMinus()).mul(front).mul(step(0.35, seed)).mul(falling(0, 2.6, over).mul(0.55).add(0.08)));
  },

  // A carriage: a band of lit windows, doors, and a stripe of colour
  train({ at, whole, front, onX, onY, colour, glow, seed }) {
    const h = at.y.add(whole.y.mul(0.5)), sides = onX, pane = step(abs(h.sub(2.05)), 0.46).mul(step(0.16, abs(fract(at.x.div(1.55)).sub(0.5)).mul(1.55).oneMinus().sub(0.12))), door = step(abs(fract(at.x.div(4.65)).sub(0.5)).mul(4.65), 0.62);
    const steel = vec3(0.5, 0.53, 0.55).mul(step(0.04, fract(h.div(0.3))).mul(0.12).add(0.88)).mul(mix(1, 0.8, door)), stripe = step(abs(h.sub(1.3)), 0.11).max(step(abs(h.sub(2.72)), 0.07));
    const people = step(0.62, hash2(floor(vec2(at.x.div(0.42), 1)).add(seed))).mul(step(h, 1.98)).mul(0.65);
    colour.assign(mix(mix(steel, vec3(0.02, 0.32, 0.36), stripe), vec3(0.01), pane.mul(sides)).mul(mix(1, 0.4, onY)));
    glow.assign(vec3(0.95, 1, 0.98).mul(pane).mul(sides).mul(people.oneMinus()).mul(2.3).add(vec3(1, 0.9, 0.7).mul(front).mul(step(abs(abs(at.x).sub(0.85)), 0.14)).mul(step(abs(h.sub(0.75)), 0.1)).mul(6)));
  },

  // Red lamps on the tops of towers, that breathe slowly and not all together
  beacon({ tint, seed, u, glow }) { glow.assign(tint.mul(sin(u.time.mul(1.9).add(floor(seed.mul(3)).mul(2.1))).mul(0.5).add(0.5).pow(2).mul(7).add(0.35))); },

  // Clipped green: leaves of several sizes over a dark inside, softer at the edges
  bush({ at, whole, seed, tint, far, colour, noiseAt, onY, shading, p, lit }) {
    const near = falling(14, 45, far), a = noiseAt(at.add(seed.mul(7)), 0.55), b = noiseAt(at.yx.add(seed.mul(13)), 0.23), clump = a.r.mul(0.6).add(b.g.mul(0.4)), leaf = smoothstep(0.32, 0.72, clump), rim = min(whole.x.mul(0.5).sub(abs(at.x)), whole.y.mul(0.5).sub(abs(at.y)));
    colour.assign(tint.mul(mix(float(0.75), leaf.mul(1.35).add(0.12), near)).mul(mix(vec3(1), vec3(1.25, 1.1, 0.6), b.r.mul(near).mul(0.5))).mul(smoothstep(-0.02, 0.09, rim.add(clump.sub(0.5).mul(0.12))).mul(0.6).add(0.4)).mul(mix(1, 1.25, onY)));
    lit.addAssign(shading.lightAt(p).mul(0.3));
  },

  // A roof of tiles, in rows down the slope
  tile({ at, tint, dirt, far, colour, onY }) {
    const near = falling(20, 70, far), wave = fract(at.x.div(0.3)).sub(0.5).abs().mul(2), row = fract(at.y.div(0.28));
    colour.assign(tint.mul(dirt.g.mul(0.4).add(0.6)).mul(mix(1, wave.mul(0.7).add(0.45).mul(row.mul(0.5).add(0.6)), near.mul(onY))));
  },

  glow({ tint, at, whole, glow }) { glow.assign(tint.mul(abs(at.y.div(whole.y)).mul(-0.5).add(1.15)).mul(1.5)); },
};

export function drawExtras(look, is, parts) {
  for (const name of look.boxes ?? []) If(is(KIND[name]), () => { DRAW[name](parts); });
}
