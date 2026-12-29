import { describe, expect, it } from 'vitest';
import { LENGTH, WIDTH } from '../src/drive/car.js';
import { createCityNetwork } from '../src/drive/cityNetwork.js';
import { createCityPlan } from '../src/drive/cityPlan.js';
import { boxAt, carBox, isClear, keepOut, meet, overlap, solidOf } from '../src/game/hits.js';
import { wholePiece } from '../src/render/city/block.js';
import { lookOf } from '../src/render/city/looks/index.js';
import { hasRailway } from '../src/render/city/overhead.js';
import { createSolids } from '../src/render/solids.js';

const pose = (x, z, heading = 0, speed = 0) => ({ x, z, heading, speed });

describe('shapes that touch', () => {
  it('says how deep, and the way out', () => {
    const a = boxAt(0, 0, 0, 2, 4), b = boxAt(1.8, 0, 0, 2, 4), t = overlap(a, b);
    expect(t.depth).toBeCloseTo(0.2);
    expect(t.x).toBeCloseTo(-1);
    expect(overlap(a, boxAt(2.1, 0, 0, 2, 4))).toBeNull();
  });
  it('uses the car’s own length and width, however it is turned', () => {
    const post = (x, z) => [boxAt(x, z, 0, 0.2, 0.2)];
    expect(isClear(pose(0, 0), post(0, LENGTH / 2 + 0.11))).toBe(true);
    expect(isClear(pose(0, 0), post(0, LENGTH / 2 + 0.09))).toBe(false);
    expect(isClear(pose(0, 0, Math.PI / 2), post(0, WIDTH / 2 + 0.11))).toBe(true);
    expect(isClear(pose(0, 0, Math.PI / 2), post(0, WIDTH / 2 + 0.09))).toBe(false);
  });
});

describe('meeting something solid', () => {
  const wall = [solidOf([[-20, 5], [20, 5], [20, 30], [-20, 30]])], edge = 5 - LENGTH / 2;
  it('is a hit when driven into', () => {
    expect(meet(pose(0, edge - 0.05, 0, 8), pose(0, edge + 0.02, 0, 8), wall)).toEqual({ hit: true });
    expect(meet(pose(0, edge - 0.05, 0, 0.5), pose(0, edge + 0.001, 0, 0.5), wall)).toEqual({ hit: true });
  });
  it('lets a car that touches drive off, but no further in', () => {
    expect(meet(pose(0, edge + 0.3), pose(0, edge + 0.28), wall)).toBeNull();
    expect(meet(pose(0, edge + 0.3), pose(0, edge + 0.32), wall)).toEqual({ hit: true });
  });
  it('slides along a wall beside it at walking pace, and not faster', () => {
    const z = 5 - WIDTH / 2, along = Math.PI / 2, push = meet(pose(0, z - 0.001, along, 1), pose(0, z + 0.01, along, 1), wall);
    expect(push.z).toBeCloseTo(-0.0101, 3);
    expect(isClear(pose(0, z + 0.01 + push.z, along), wall)).toBe(true);
    expect(meet(pose(0, z - 0.001, along, 6), pose(0, z + 0.01, along, 6), wall)).toEqual({ hit: true });
  });
});

describe('keeping the camera out', () => {
  const block = [solidOf([[0, 0], [40, 0], [40, 40], [0, 40]])];
  it('leaves it alone where there is room', () => expect(keepOut(-3, 10, 0.6, block)).toEqual([-3, 10]));
  it('moves it out by the shortest way, whichever way round the shape is drawn', () => {
    for (const shapes of [block, [solidOf([...block[0].points].reverse())]]) {
      expect(keepOut(3, 10, 0.6, shapes)[0]).toBeCloseTo(-0.6);
      expect(keepOut(-0.2, 10, 0.6, shapes)[0]).toBeCloseTo(-0.6);
      const [x, z] = keepOut(-0.1, -0.1, 0.6, shapes);
      expect(Math.hypot(x, z)).toBeCloseTo(0.6);
    }
  });
});

describe('what is solid in the city', () => {
  const plan = createCityPlan('1', 'hongkong'), look = lookOf('hongkong'), network = createCityNetwork(plan), shown = new Map();
  for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) shown.set(`${i},${j}`, { made: { ...plan.junction(i, j), ...pick(wholePiece(plan, i, j, look)) } });
  const near = createSolids(plan, look, shown);
  function pick({ posts, cars }) { return { posts, cars }; }

  it('has every block, a railway’s legs, columns under buildings and parked cars', () => {
    const block = plan.block(0, 0), { x: x0, z: z0 } = plan.junction(0, 0);
    expect(isClear(pose((block.x0 + block.x1) / 2, block.z0 + 10), near((block.x0 + block.x1) / 2, block.z0 + 10))).toBe(false);
    let legs = 0, parked = 0, columns = 0;
    for (const { made } of shown.values()) {
      for (const p of made.posts) if (p.w === 0.95) { legs++; expect(isClear(pose(made.x + p.x, made.z + p.z), near(made.x + p.x, made.z + p.z))).toBe(false); }
      for (const c of made.cars) { parked++; expect(isClear(pose(made.x + c.x, made.z + c.z, c.yaw), near(made.x + c.x, made.z + c.z))).toBe(false); }
    }
    for (let z = z0 - 100; z < z0 + 100; z += 5) for (let x = x0 - 100; x < x0 + 100; x += 5) columns += near(x, z).filter(s => Math.abs(s.reach - 0.5 * Math.SQRT1_2) < 1e-6).length;
    expect([legs, parked, columns].every(n => n > 10)).toBe(true);
    expect([...shown.keys()].some(k => hasRailway(plan, ...k.split(',').map(Number), look))).toBe(true);
  });

  it('leaves every lane and every way over a junction clear', () => {
    let looked = 0;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      for (const dir of ['+x', '-x', '+z', '-z']) for (let lane = 0; lane < 4; lane++) {
        let seg;
        try { seg = network.segment(`lane/${i}/${j}/${dir}/${lane}`); } catch { continue; }
        for (const s of [seg, ...seg.next.map(network.segment)]) for (const p of s.points) {
          const at = pose(p.x + 1.3 * Math.sin(p.heading), p.z + 1.3 * Math.cos(p.heading), p.heading);
          looked++;
          if (!isClear(at, near(at.x, at.z))) throw new Error(`Something stands in ${s.id} at ${p.s}`);
        }
      }
    }
    expect(looked).toBeGreaterThan(500);
  });
});
