// What stands on the ground gets a dark foot, and what hangs over the street keeps the rain off

import { NodeMaterial } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { createCityPlan } from '../src/drive/cityPlan.js';
import { wholePiece } from '../src/render/city/block.js';
import { KIND, createContent } from '../src/render/city/content.js';
import { lookOf } from '../src/render/city/looks/index.js';
import { BRIGHTEST } from '../src/render/city/signLife.js';
import { feetOf, roofsOf } from '../src/render/city/standing.js';
import { RAISED } from '../src/render/city/streets.js';
import { createCarShadows, createTrees, leavesAt } from '../src/render/city/things.js';

const box = (kind, x, bottom, z, sx, sy, sz, more = {}) => ({ kind, x, y: bottom + sy / 2, z, sx, sy, sz, yaw: 0, pitch: 0, ...more });
const having = (...boxes) => Object.assign(createContent(), { boxes });

describe('feet', () => {
  it('are given to what stands on the pavement, and darker the broader it is', () => {
    const feet = feetOf(having(box(KIND.plain, 0, RAISED, 0, 1, 1.8, 0.8), box(KIND.plain, 5, RAISED, 0, 0.1, 3, 0.1)));
    expect(feet.map(f => [f.x, f.w, f.l])).toEqual([[0, 1, 0.8], [5, 0.1, 0.1]]);
    expect(feet[0].dark).toBeGreaterThan(feet[1].dark + 0.2);
  });

  it('are not given to what hangs, shines, or stands inside something bigger', () => {
    expect(feetOf(having(box(KIND.plain, 0, 2, 0, 1, 1, 1), box(KIND.tube, 5, RAISED, 0, 1, 1, 1)))).toEqual([]);
    expect(feetOf(having(box(KIND.plain, 0.2, RAISED, 0, 0.3, 1, 0.3), box(KIND.plain, 0, RAISED, 0, 1, 1, 1)))).toHaveLength(1);
  });

  it.each([0.8, -0.8])('go under the lower end of a bar that leans by %s', pitch => {
    const long = 4, y = RAISED + Math.sin(0.8) * long / 2;
    const [foot] = feetOf(having({ kind: KIND.plain, x: 0, y, z: 0, sx: 0.1, sy: 0.05, sz: long, yaw: 0, pitch }));
    // The box shader turns +z down for a positive pitch.
    expect(foot.z).toBeCloseTo(Math.sign(pitch) * Math.cos(0.8) * long / 2, 5);
  });

  it('go under posts, and along the foot of houses but not of what is above them', () => {
    const post = { x: 3, z: 4, yaw: 0.5, w: 0.3, l: 0.2 }, round = { x: 8, z: 4, w: 0.2 }, front = { x: 0, y: RAISED, z: 0, w: 6, h: 3, yaw: Math.PI / 2 };
    const feet = feetOf(Object.assign(createContent(), { posts: [post, round], shops: [front], walls: [{ ...front, x: 20 }, { ...front, x: 40, y: RAISED + 3 }] }));
    expect(feet.map(f => [f.x, f.z, f.w, f.l])).toEqual([[3, 4, 0.3, 0.2], [8, 4, 0.2, 0.2], [-0.38, expect.closeTo(0), 5.7, 0.8], [19.62, expect.closeTo(0), 5.7, 0.8]]);
  });

  it.each(['tokyo', 'hongkong'])('go under every post and every front of a street of %s', name => {
    const piece = wholePiece(createCityPlan(1, name), 0, 0, lookOf(name)), fronts = [...piece.shops, ...piece.walls].filter(w => Math.abs(w.y - RAISED) < 0.05);
    const under = (x, z, room) => piece.feet.some(f => { const dx = x - f.x, dz = z - f.z, c = Math.cos(f.yaw), s = Math.sin(f.yaw); return Math.abs(dx * c - dz * s) <= f.w / 2 + room && Math.abs(dx * s + dz * c) <= f.l / 2 + room; });
    expect(piece.posts.length).toBeGreaterThan(5);
    expect(fronts.length).toBeGreaterThan(5);
    for (const { x, z } of piece.posts) expect(under(x, z, 0.01), `post at ${x}, ${z}`).toBe(true);
    for (const { x, z, w, yaw } of fronts) expect(piece.feet.some(f => f.l === 0.8 && f.yaw === yaw && Math.abs(f.w - w + 0.3) < 1e-9 && Math.hypot(f.x - x, f.z - z) < 0.39), `front at ${x}, ${z}`).toBe(true);
  });

  it.each(['tokyo', 'hongkong'])('are found all along a street of %s, at the height of the ground', name => {
    const piece = wholePiece(createCityPlan(1, name), 0, 0, lookOf(name));
    expect(piece.feet.length).toBeGreaterThan(40);
    for (const f of piece.feet) expect([f.x, f.y, f.z, f.yaw, f.w, f.l, f.dark].every(Number.isFinite)).toBe(true);
  });
});

describe('shadows under cars', () => {
  const shading = { material: () => new NodeMaterial() }, car = x => ({ x, z: 0, yaw: 0, kind: 'saloon' }), drawn = ({ mesh, lists }) => Array.from({ length: mesh.geometry.instanceCount }, (_, n) => lists.a.array[n * 4]);

  it('are never missing from cars that drive, however many are parked', () => {
    const shadows = createCarShadows(shading), parked = Array.from({ length: shadows.room * 2 }, (_, n) => car(1000 + n));
    shadows.set({ driving: [car(1), car(2), car(3)], parked });
    expect(drawn(shadows)).toHaveLength(shadows.room);
    expect(drawn(shadows)).toEqual(expect.arrayContaining([1, 2, 3]));
  });

  // As far as city.js looks for parked cars
  it.each(['tokyo', 'hongkong'])('are enough for all that are parked near a junction of %s', name => {
    const plan = createCityPlan(5, name), look = lookOf(name), pieces = [];
    for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) pieces.push({ ...plan.junction(i, j), ...wholePiece(plan, i, j, look) });
    const parked = pieces.filter(p => Math.hypot(Math.max(p.x, -p.x - p.bounds.x1, 0), Math.max(p.z, -p.z - p.bounds.z1, 0)) < 260).flatMap(p => p.cars), shadows = createCarShadows(shading);
    shadows.set({ driving: [], parked });
    expect(parked.length).toBeGreaterThan(120);
    expect(drawn(shadows)).toHaveLength(parked.length);
  });
});

describe('roofs', () => {
  it('are what is wide and overhead, but neither low things nor the train', () => {
    const roofs = roofsOf(having(box(KIND.plain, 0, 5, 0, 8, 0.5, 30), box(KIND.plain, 0, 1, 0, 3, 0.2, 3), box(KIND.plain, 0, 5, 0, 0.3, 0.3, 20), box(KIND.train, 0, 7, 0, 3, 3, 19)));
    expect(roofs).toEqual([{ x: 0, z: 0, yaw: 0, w: 8, l: 30, high: 5.5 }]);
  });
});

it.each(['tokyo', 'hongkong'])('no sign in %s is brighter than a packed one can say', name => {
  const plan = createCityPlan(1, name), look = lookOf(name);
  for (let i = -3; i <= 3; i++) for (let j = -1; j <= 1; j++) for (const { power } of wholePiece(plan, i, j, look).signs) expect(power).toBeLessThanOrEqual(BRIGHTEST);
});

describe('trees', () => {
  // As createShading() gives it, but nothing is drawn here.
  const shading = { material: () => new NodeMaterial(), caster: () => new NodeMaterial() };

  it('go from leaves to cards over some metres, each being in both lists meanwhile', () => {
    expect([10, 42, 60].map(leavesAt)).toEqual([1, 0.5, 0]);
    const trees = createTrees(shading), [near, far] = trees.meshes, at = z => ({ x: 0, z, yaw: 1, size: 1, share: 1 });
    trees.set([at(10), at(42), at(60)], { x: 0, z: 0 });
    expect([near, far].map(m => m.geometry.instanceCount)).toEqual([2, 2]);
    expect(near.geometry.getAttribute('b').array[4 + 2]).toBe(0.5);
    expect(far.geometry.getAttribute('b').array[2]).toBe(0.5);
    trees.dispose();
  });
});
