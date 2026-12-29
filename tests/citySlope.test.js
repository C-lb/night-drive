import { describe, expect, it } from 'vitest';
import { createCityPlan } from '../src/drive/cityPlan.js';
import { wholePiece } from '../src/render/city/block.js';
import { KIND } from '../src/render/city/content.js';
import { lookOf } from '../src/render/city/looks/index.js';
import { hasRailway } from '../src/render/city/overhead.js';

const look = lookOf('hongkong'), plan = createCityPlan(1, 'hongkong');
const RAIL = 0x8b9190;
// The same thing on the slope: a slope lifts things and never moves them sideways
const twins = boxes => {
  const found = new Map(), key = b => [b.kind, b.colour, b.x, b.z, b.sx, b.sz, b.yaw].join();
  for (const b of boxes) found.set(key(b), [...(found.get(key(b)) ?? []), b]);
  return b => found.get(key(b))?.shift();
};
const level = () => 0, STEEP = 0.17;
// A made-up hillside: up to 17 in 100, and not the same slope anywhere
const hill = (x, z) => 0.07 * x - 0.05 * z + 3.2 * Math.sin(x / 80) * Math.cos(z / 95);
const spots = [[-4, 1], [0, 0], [-2, 3], [1, -4], [3, -3], [-1, -5], [5, 2], [-6, 2], [-3, 5], [6, -1], [6, -4]];
const pairs = spots.map(([i, j]) => {
  const { x, z } = plan.junction(i, j);
  const sloped = wholePiece(plan, i, j, look, hill);
  return { i, j, h: (a, b) => hill(x + a, z + b), flat: wholePiece(plan, i, j, look, level), sloped };
});
const least = b => Math.max(b.sx, b.sz) / 2 * STEEP;

describe('placing on a slope', () => {
  it('covers streets with a railway, bridges and every district', () => {
    expect(new Set(pairs.map(p => p.flat.bounds.district)).size).toBe(4);
    expect(pairs.filter(p => hasRailway(plan, p.i, p.j, look) && p.h(0, 60) > 10).length).toBeGreaterThan(0); // uphill, where a deck left at 0 would be buried
  });
  it('changes nothing in a flat city', () => {
    const { ground: a, boxes: p, ...one } = wholePiece(plan, 0, 0, look), { ground: b, boxes: q, ...two } = pairs[1].flat;
    const same = v => JSON.stringify(v, (key, value) => (['sloping', 'ground', 'lean', 'y'].includes(key) && (value === 0 || typeof value !== 'number') ? undefined : value));
    expect(same(two) === same(one)).toBe(true);
    const but = list => JSON.stringify(list.filter(x => x.colour !== RAIL)); // fences have a rail for each panel
    expect(but(q) === but(p)).toBe(true);
    expect(b.corners.length).toBe(a.corners.length);
  });
  it('stands on the ground whatever stood on it', () => {
    const faults = [];
    let standing = 0;
    for (const { flat, sloped, h } of pairs) {
      const twin = twins(sloped.boxes);
      for (const f of flat.boxes) {
        const low = f.y - f.sy / 2;
        if (low > 0.3 || Math.abs(f.pitch) > 0.05 || (f.colour === RAIL && f.sy < 0.07)) continue; // rails follow the slope
        const s = twin(f);
        if (!s) { faults.push({ missing: true, ...f }); continue; }
        standing++;
        const ground = h(s.x, s.z), gap = s.y - s.sy / 2 - ground - low, sunk = (f.y + f.sy / 2) - (s.y + s.sy / 2 - ground);
        if (gap > least(f) + 0.02 || sunk > least(f) + 0.1) faults.push({ gap, sunk, ...f });
      }
    }
    expect(standing).toBeGreaterThan(2000);
    expect(faults.length, JSON.stringify(faults.slice(0, 4))).toBe(0);
  });
  it('keeps things together: what touched a post still does', () => {
    let lamps = 0;
    for (const { flat, sloped } of pairs) {
      const twin = twins(sloped.boxes), both = flat.boxes.map(f => [f, twin(f)]);
      both.forEach(([f, s], n) => {
        if (f.kind !== KIND.lamp || f.sy > 0.055 || !s) return;
        const pole = both.slice(0, n).findLast(([b]) => b.kind === KIND.round && b.sy > 6);
        if (!pole || Math.hypot(pole[0].x - f.x, pole[0].z - f.z) > 5) return;
        lamps++;
        const over = (a, b) => a.y - (b.y + b.sy / 2);
        expect(over(s, pole[1])).toBeCloseTo(over(f, pole[0]), 6);
      });
    }
    expect(lamps).toBeGreaterThan(50);
  });
  it('has no gap under a building, and no shop below the pavement', () => {
    for (const { sloped, h } of pairs) for (const s of sloped.shops) for (const side of [-1, 1]) {
      const at = side * (s.w / 2 - 0.05), back = 0.15, x = s.x + Math.cos(s.yaw) * at - Math.sin(s.yaw) * back, z = s.z - Math.sin(s.yaw) * at - Math.cos(s.yaw) * back, ground = h(x, z) + 0.15;
      expect(s.y).toBeGreaterThan(ground - 0.05);
      if (s.y - ground < 0.05) continue;
      const held = sloped.boxes.some(b => b.kind === KIND.concrete && b.y + b.sy / 2 > s.y - 0.02 && b.y - b.sy / 2 < ground && Math.hypot(b.x - x, b.z - z) < Math.hypot(b.sx, b.sz) / 2 + 0.05);
      expect(held).toBe(true);
    }
  });
  it('lays the road, kerbs and paint on the slope', () => {
    for (const { flat, sloped, h } of pairs) {
      // What is flat at its own height: the height of each corner above the hill is one of the flat city's
      const levels = new Set(flat.ground.corners.filter((_, n) => n % 3 === 1).map(y => y.toFixed(4))), b = sloped.ground.corners;
      expect(b.length / 3).toBeLessThan(9000);
      for (let n = 0; n < b.length; n += 9) {
        const over = [0, 3, 6].map(k => b[n + k + 1] - h(b[n + k], b[n + k + 2]));
        for (const v of over) expect(v).toBeLessThan(0.2);
        const x = (b[n] + b[n + 3] + b[n + 6]) / 3, z = (b[n + 2] + b[n + 5] + b[n + 8]) / 3; // between the corners too
        expect(Math.abs((b[n + 1] + b[n + 4] + b[n + 7]) / 3 - h(x, z) - (over[0] + over[1] + over[2]) / 3)).toBeLessThan(0.021);
        if (over.every(v => Math.abs(v - over[0]) < 1e-6)) expect([...levels].some(l => Math.abs(l - over[0]) < 1e-3)).toBe(true);
      }
    }
  });
  it('parks cars and plants trees on it, leaning as it does', () => {
    for (const { sloped, h } of pairs) {
      for (const c of sloped.cars) {
        expect(c.y).toBeCloseTo(h(c.x, c.z), 6);
        for (const along of [-2, 2]) expect(Math.abs(c.y + c.lean[1] * along - h(c.x + Math.sin(c.yaw) * along, c.z + Math.cos(c.yaw) * along))).toBeLessThan(0.02);
      }
      for (const name of ['trees', 'steam', 'posts']) for (const t of sloped[name]) expect(t.y).toBeCloseTo(h(t.x, t.z), 6);
    }
  });
  it('keeps headroom over the road', () => {
    for (const { i, j, sloped, h } of pairs) {
      const faults = [], x = plan.streetX(i), z = plan.streetZ(j), wide = s => s.median + s.lanes * s.laneWidth;
      const over = (px, pz, hung) => Math.abs(px) < (hung ? x.halfWidth : wide(x)) || Math.abs(pz) < (hung ? z.halfWidth : wide(z)); // signs hang over parked cars too
      const things = [...sloped.boxes, ...sloped.signs.map(s => ({ ...s, sx: s.w, sy: s.h, sz: s.d, pitch: 0, hung: s.over }))];
      for (const b of things) for (const a of [-0.5, 0, 0.5]) for (const c of [-0.5, 0, 0.5]) {
        const u = a * b.sx, v = c * b.sz * Math.cos(b.pitch), px = b.x + Math.cos(b.yaw) * u + Math.sin(b.yaw) * v, pz = b.z - Math.sin(b.yaw) * u + Math.cos(b.yaw) * v;
        if (!over(px, pz, b.hung) || b.colour === RAIL || Math.abs(b.y + b.sy / 2 - 0.5 - h(px, pz)) < 0.8) continue; // fences stand between the lanes
        const room = b.y - b.sy / 2 - c * b.sz * Math.sin(b.pitch) - h(px, pz);
        if (room < (b.hung && !b.round ? look.signs.clearance - 0.05 : 5.3)) faults.push({ i, j, room, over: h(px, pz), ...b });
      }
      expect(faults.length, JSON.stringify(faults.slice(0, 3))).toBe(0);
    }
  });
  it('hangs signs clear of a road that is higher than the shops', () => {
    const { x, z } = plan.junction(0, 0), end = plan.junction(1, 1), ridge = (a, b) => -0.4 * Math.min(Math.abs(a - x), Math.abs(b - z), Math.abs(end.x - a), Math.abs(end.z - b));
    const hung = wholePiece(plan, 0, 0, look, ridge).signs.filter(s => s.over && !s.round);
    expect(hung.length).toBeGreaterThan(20);
    for (const s of hung) for (const a of [-0.5, 0, 0.5]) {
      const px = s.x + Math.cos(s.yaw) * a * s.w, pz = s.z - Math.sin(s.yaw) * a * s.w;
      expect(s.y - s.h / 2 - ridge(x + px, z + pz)).toBeGreaterThan(look.signs.clearance - 0.05);
    }
  });
  it('gives lights their height above the ground they shine on', () => {
    for (const { sloped, h } of pairs) sloped.lights.forEach(l => {
      expect(l.ground).toBeCloseTo(h(l.x, l.z), 6);
      expect(l.y).toBeGreaterThan(0);
    });
  });
});
