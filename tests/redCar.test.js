import { beforeAll, describe, expect, it } from 'vitest';
import { AXLE, LENGTH, WHEEL_RADIUS, WIDTH } from '../src/drive/car.js';
import { bodyParts, bumpers, house, hull, hullFacing, mirrorCase, openings, rowsAt, TAIL_LAMP } from '../src/render/carBody.js';
import { BEADS, beads } from '../src/render/carRain.js';
import { numbersOf } from '../src/render/carShapes.js';
import { curve, reach, round } from '../src/render/carSkin.js';
import { TYRE, wheelParts } from '../src/render/carWheel.js';
import { NUMBERS } from '../src/render/plates.js';

const OUTER = ['paint', 'trim', 'glass', 'lights', 'tail', 'stop', 'blinkers', 'reflectors', 'plates', 'metal', 'mirror'];
let body, wheel, numbers;
beforeAll(() => {
  body = bodyParts();
  wheel = wheelParts();
  numbers = Object.fromEntries(Object.entries({ ...body, ...wheel }).map(([name, shapes]) => [name, numbersOf(shapes)]));
});
const extent = (names, k) => { let low = Infinity, high = -Infinity; for (const name of names) numbers[name].position.forEach((v, n) => { if (n % 3 === k) { low = Math.min(low, v); high = Math.max(high, v); } }); return [low, high]; };

describe('the red car', () => {
  it('has finite numbers and normals one long', () => {
    for (const { position, normal, mark } of Object.values(numbers)) {
      expect([position, normal, mark].every(list => list.every(Number.isFinite))).toBe(true);
      for (let n = 0; n < normal.length; n += 3) expect(Math.abs(Math.hypot(normal[n], normal[n + 1], normal[n + 2]) - 1)).toBeLessThan(1e-3);
    }
  });

  it('turns every triangle the way its normals face', () => {
    for (const { position: p, normal: q } of Object.values(numbers)) {
      let wrong = 0;
      for (let n = 0; n < p.length; n += 9) {
        const u = [0, 1, 2].map(k => p[n + 3 + k] - p[n + k]), v = [0, 1, 2].map(k => p[n + 6 + k] - p[n + k]), c = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
        if (c.reduce((sum, value, k) => sum + value * (q[n + k] + q[n + 3 + k] + q[n + 6 + k]), 0) < -1e-9) wrong++;
      }
      expect(wrong).toBe(0);
    }
  });

  it('fits the box the driving uses, and stands on its wheels', () => {
    const [back, front] = extent(OUTER, 2), [right, left] = extent(['paint', 'lights', 'tail'], 0), [low] = extent(['paint', 'trim', 'metal'], 1);
    expect(front).toBeLessThanOrEqual(LENGTH / 2);
    expect(back).toBeGreaterThanOrEqual(-LENGTH / 2);
    expect(front - back).toBeGreaterThan(LENGTH - 0.25);
    expect(left).toBeCloseTo(-right, 5);
    expect(left).toBeLessThan(WIDTH / 2 + 0.1); // the mirrors
    expect(low).toBeGreaterThan(0.12);
    let widest = 0;
    for (let z = -1.9; z < 2; z += 0.05) for (let y = 0.25; y < 0.9; y += 0.05) widest = Math.max(widest, reach(hull, [0, y, z], [1, 0, 0]));
    expect(widest * 2).toBeLessThanOrEqual(WIDTH);
    const radii = numbers.tyre.position.map((_, n, all) => (n % 3 ? 0 : Math.hypot(all[n + 1], all[n + 2])));
    expect(Math.max(...radii.slice(0, 30000))).toBeCloseTo(WHEEL_RADIUS, 3);
  });

  it('is open over the wheels, where the driving puts them', () => {
    const { position } = numbers.paint;
    for (let n = 0; n < position.length; n += 3) {
      const [x, y, z] = position.slice(n, n + 3);
      if (Math.abs(x) > 0.747 - TYRE.half && Math.abs(x) < 0.86) expect(Math.hypot(y - WHEEL_RADIUS, Math.abs(z) - AXLE)).toBeGreaterThan(WHEEL_RADIUS + 0.02);
    }
  });

  it('faces outwards all over its body', () => {
    for (const [from, dir] of [[[0, 0.6, 0], [1, 0, 0]], [[0, 0.6, -1.4], [0, 0, -1]], [[0, 0.6, 1.4], [0, 0, 1]], [[0, 0.7, 1.5], [0, 1, 0]]]) {
      const far = reach(hull, from, dir), facing = hullFacing(from.map((v, k) => v + dir[k] * far));
      expect(facing.reduce((sum, v, k) => sum + v * dir[k], 0)).toBeGreaterThan(0.85);
    }
  });

  // Where they jump from one column to the next, the light on the panels breaks.
  it('is looked at along rows that run on without a jump', () => {
    const widthAt = z => reach(hull, [0, 0.6, z], [1, 0, 0]);
    let before = rowsAt(-1.32, widthAt(-1.32));
    for (let z = -1.315; z <= 1.2; z += 0.005) {
      const rows = rowsAt(z, widthAt(z));
      rows.forEach((y, n) => expect(Math.abs(y - before[n]), `row ${n} at ${z.toFixed(3)}`).toBeLessThan(0.0045));
      rows.slice(1).forEach((y, n) => expect(y).toBeGreaterThan(rows[n]));
      before = rows;
    }
  });

  it('has mirrors with their glass outside the case all over', () => {
    const { position: p } = numbers.mirror, back = [];
    for (let n = 0; n < p.length; n += 3) if (p[n] > 0 && numbers.mirror.normal[n + 2] < -0.9) back.push(mirrorCase(p[n], p[n + 1], p[n + 2]));
    expect(back.length).toBeGreaterThan(20);
    expect(Math.min(...back)).toBeGreaterThan(0.001);
  });

  // Through any window: what the eye meets inside must be of the cabin.
  it('shows nothing of its underside through the windows', () => {
    const lists = ['glass', 'paint', 'trim', 'cabin', 'dials'].flatMap(name => { const p = numbers[name].position; return Array.from({ length: p.length / 9 }, (_, n) => ({ name, at: [0, 3, 6].map(k => p.slice(n * 9 + k, n * 9 + k + 3)) })); });
    const minus = (a, b) => a.map((v, k) => v - b[k]), cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a.reduce((sum, v, k) => sum + v * b[k], 0);
    const sides = lists.map(({ name, at: [a, b, c] }) => ({ name, a, u: minus(b, a), v: minus(c, a) }));
    const wrong = [];
    let inside = 0;
    for (const [eye, z, across] of [[[0, 2.55, -10], -1.5, 1], [[0, 3.45, -10], -1.5, 1], [[-0.35, 1.75, -3.6], -1.5, 1], [[-1.3, 0.75, -6.2], -1.5, 1], [[-4, 1.6, -0.4], 0, 0], [[2.6, 1.5, 5.6], 0.5, 1]]) for (let s = -0.95; s <= 0.95; s += 0.1) for (let y = 0.98; y < 1.26; y += 0.045) {
      const dir = minus(across ? [s * 0.55, y, z] : [-0.7, y, s], eye), met = [];
      for (const { name, a, u, v } of sides) {
        const h = cross(dir, v), det = dot(u, h);
        if (Math.abs(det) < 1e-12) continue;
        const from = minus(eye, a), i = dot(from, h) / det;
        if (i < 0 || i > 1) continue;
        const q = cross(from, u), j = dot(dir, q) / det, t = dot(v, q) / det;
        if (j >= 0 && i + j <= 1 && t > 0) met.push({ name, t });
      }
      met.sort((p, q) => p.t - q.t);
      if (met[0]?.name !== 'glass') continue;
      inside++;
      const next = met.find(({ name }) => name !== 'glass');
      if (next?.name === 'trim' && eye[1] + dir[1] * next.t < 0.8) wrong.push([eye, 'meets', eye.map((v, k) => (v + dir[k] * next.t).toFixed(2))].join(' '));
    }
    expect(inside).toBeGreaterThan(200);
    expect(wrong).toEqual([]);
  });

  // The cabin stays inside. Trim may lie on the paint, up to THICK, or hang in the air, but no
  // piece of it may run from deep in the car, as floors and walls do, to the outside.
  it('has nothing from inside sticking out through its paint', () => {
    const STEP = 0.02, DEEP = 0.07, THICK = 0.005, wrong = [];
    for (const name of ['cabin', 'dials', 'trim']) body[name].forEach((shape, which) => {
      let most = 0, where;
      for (let n = 0; n < shape.length; n += 9) {
        const [a, b, c] = [0, 3, 6].map(k => shape.slice(n + k, n + k + 3)), count = Math.ceil(Math.max(...[[a, b], [b, c], [c, a]].map(([p, q]) => Math.hypot(...p.map((v, k) => v - q[k])))) / STEP) || 1;
        const points = [];
        for (let i = 0; i <= count; i++) for (let j = 0; i + j <= count; j++) points.push(a.map((v, k) => v + ((b[k] - v) * i + (c[k] - v) * j) / count));
        const out = points.map(p => Math.min(hull(...p), house(...p), bumpers(...p))), furthest = Math.max(...out);
        if (furthest > most && (name !== 'trim' || (furthest > THICK && Math.min(...out) < -DEEP))) [most, where] = [furthest, points[out.indexOf(furthest)]];
      }
      if (where) wrong.push(`${name} ${which}, ${(most * 1000).toFixed(1)} mm out at ${where.map(v => v.toFixed(2))}`);
    });
    expect(wrong).toEqual([]);
  });

  // Every part is one-sided, so a wall that is missing, or turned away, shows the street.
  describe('seen with the street behind it', () => {
    const minus = (a, b) => a.map((v, k) => v - b[k]);
    let faces;
    beforeAll(() => {
      faces = Object.keys(body).flatMap(name => { const p = numbers[name].position; return Array.from({ length: p.length / 9 }, (_, n) => { const [a, b, c] = [0, 3, 6].map(k => p.slice(n * 9 + k, n * 9 + k + 3)), u = minus(b, a), v = minus(c, a); return { name, glass: name === 'glass', a, u, v, x: u[1] * v[2] - u[2] * v[1], y: u[2] * v[0] - u[0] * v[2], z: u[0] * v[1] - u[1] * v[0] }; }); });
    });
    // What a ray meets first, and how often it goes through a window before that
    function look([ex, ey, ez], [dx, dy, dz]) {
      let first = null, best = Infinity;
      const panes = [];
      for (const { name, glass, a, u, v, x, y, z } of faces) {
        const det = -(dx * x + dy * y + dz * z);
        if (glass ? Math.abs(det) < 1e-12 : det < 1e-12) continue;
        const fx = ex - a[0], fy = ey - a[1], fz = ez - a[2], t = (fx * x + fy * y + fz * z) / det;
        if (t <= 0 || t >= best) continue;
        const qx = fy * dz - fz * dy, qy = fz * dx - fx * dz, qz = fx * dy - fy * dx, i = (v[0] * qx + v[1] * qy + v[2] * qz) / det, j = -(u[0] * qx + u[1] * qy + u[2] * qz) / det;
        if (i < 0 || j < 0 || i + j > 1) continue;
        if (glass) panes.push(t); else [first, best] = [name, t];
      }
      const through = panes.filter(t => t < best).map(t => [ex + dx * t, ey + dy * t, ez + dz * t]);
      return { first, panes: through.length, clear: through.some(p => openings(p) < -0.01) }; // clear: well inside a window's rubber
    }
    const leaks = ({ first, clear }) => !first && !clear;
    const named = list => list.map(p => p.map(v => v.toFixed(2)).join(' '));

    it('lets the driver see out through its windows only', () => {
      const gaps = [];
      for (const eye of [[-0.36, 1.15, 0], [0.36, 1.15, 0], [0, 1.2, 0.3]]) {
        for (let x = -0.72; x <= 0.72; x += 0.02) for (let y = 0.7; y < 1; y += 0.008) if (leaks(look(eye, minus([x, y, 0.93], eye)))) gaps.push([...eye, x, y, 0.93]);
        for (let turn = 0; turn < 6.28; turn += 0.13) for (let up = -1.2; up < 1.3; up += 0.13) { const dir = [Math.sin(turn) * Math.cos(up), Math.sin(up), Math.cos(turn) * Math.cos(up)]; if (leaks(look(eye, dir))) gaps.push([...eye, ...dir]); }
      }
      expect(named(gaps)).toEqual([]);
    });

    it('can be seen through from outside by way of two windows only', () => {
      const gaps = [];
      for (const eye of [[2.2, 1.5, 0.2], [-2.2, 1.5, 0.2], [2, 1.7, -1.5], [1.6, 1.5, 2.6], [-1.6, 1.5, 2.6], [0, 2.5, 3.5], [0, 2.5, -4], [-3, 1.1, -3]]) for (let x = -0.75; x <= 0.75; x += 0.05) for (let y = 0.84; y < 1; y += 0.02) for (const z of [0.6, 0.75, 0.83, 0.92]) {
        const at = [x, y, z], dir = minus(at, eye);
        if (Math.min(hull(...at), house(...at)) > -0.03) continue;
        const { first, panes } = look(eye, dir);
        if (!first && panes < 2) gaps.push([...eye, ...at]);
      }
      expect(named(gaps)).toEqual([]);
    });

    it('has closed arches over its wheels', () => {
      const wrong = [];
      for (const side of [1, -1]) for (const end of [AXLE, -AXLE]) for (const slope of [-0.1, 0, 0.1]) for (let y = 0.3; y < 0.72; y += 0.02) for (let z = -0.36; z <= 0.36; z += 0.03) {
        const { first } = look([side * 4, y + slope * 4, end + z], [-side * 4, -slope * 4, 0]);
        if (!first) wrong.push([side, slope, y, end + z]);
      }
      expect(named(wrong)).toEqual([]);
    });
  });

  it('has marks across its tail lamps', () => {
    const { mark } = numbers.tail, across = mark.filter((_, n) => n % 2 === 0), up = mark.filter((_, n) => n % 2);
    expect(Math.min(...across)).toBeCloseTo(0, 1);
    expect(Math.max(...across)).toBeGreaterThan(0.5);
    expect(Math.max(...up)).toBeCloseTo(TAIL_LAMP.high - TAIL_LAMP.low, 2);
  });
});

describe('the tools it is made with', () => {
  it('rounds an edge without going past either side', () => {
    expect(round(-1, 0, 0.1)).toBeCloseTo(0, 9);
    expect(round(0, 0, 0.1)).toBeGreaterThan(0);
    expect(round(-0.5, -0.4, 0.1)).toBe(-0.4);
  });
  it('draws a curve through its points, and straight on past them', () => {
    const f = curve([0, 1], [1, 3], [2, 2]);
    expect([0, 1, 2].map(f)).toEqual([1, 3, 2].map(v => expect.closeTo(v, 9)));
    expect(f(-1) + f(1e-6) - 2 * f(-0.5)).toBeCloseTo(0, 4);
  });
  it('spreads beads that cover part of the surface, the same each time', () => {
    const data = beads(128), covered = data.filter((v, n) => n % 4 === 2 && v > 128).length / (128 * 128);
    expect(BEADS).toBeGreaterThan(0.1);
    expect(covered).toBeGreaterThan(0.08);
    expect(covered).toBeLessThan(0.5);
    expect(beads(128)).toEqual(data);
  });
});

describe('number plates', () => {
  it('are ones that nobody was ever given', () => {
    for (const all of Object.values(NUMBERS)) {
      expect(all).toHaveLength(15);
      expect(new Set(all.map(n => n.join(' '))).size).toBe(15);
    }
    for (const [, group, kana, number] of NUMBERS.tokyo) {
      expect(group).toBe('000');
      expect('おしへん').toContain(kana); // never used on a plate
      expect(number.startsWith('00-')).toBe(true);
    }
    for (const [letters, number] of NUMBERS.hongkong) {
      expect(letters).toMatch(/[IOQ]/); // left out, as they look like numbers
      expect(number.startsWith('0')).toBe(true);
    }
  });
});
