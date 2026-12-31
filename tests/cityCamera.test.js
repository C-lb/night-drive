// The chase view has to stay out of everything that stands along the streets, in turns too.

import { describe, expect, it } from 'vitest';
import { createCityPlan } from '../src/drive/cityPlan.js';
import { createCamera } from '../src/render/camera.js';
import { wholePiece } from '../src/render/city/block.js';
import { CARS } from '../src/render/city/furniture.js';
import { lookOf } from '../src/render/city/looks/index.js';
import { drive } from './driving.js';

const ROOM = 0.3; // metres of air round the lens

describe('the chase view', () => {
  it.each([['tokyo', 1], ['tokyo', 2], ['hongkong', 1], ['hongkong', 2]])('stays clear of what stands in %s, seed %i', (style, seed) => {
    const plan = createCityPlan(seed, style), look = lookOf(style), pieces = new Map(), view = createCamera(), faults = [];
    // Solid things of a piece near the ground, in the world
    const solids = (i, j) => {
      const key = `${i}/${j}`;
      if (!pieces.has(key)) {
        const { boxes, cars, walls, shops } = wholePiece(plan, i, j, look), at = plan.junction(i, j), moved = o => ({ ...o, x: o.x + at.x, z: o.z + at.z });
        const front = f => ({ x: f.x - Math.sin(f.yaw) * 3, y: f.y + f.h / 2, z: f.z - Math.cos(f.yaw) * 3, sx: f.w, sy: f.h, sz: 6, yaw: f.yaw, what: 'house' }); // a front has its house behind it
        pieces.set(key, [
          ...boxes.filter(b => b.y - b.sy / 2 < 4.5 && Math.min(b.sx, b.sy) > 0.05).map(b => ({ ...b, what: `box ${b.kind}` })),
          ...cars.map(c => ({ x: c.x, y: 1, z: c.z, sx: CARS[c.kind].width, sy: 2, sz: CARS[c.kind].length, yaw: c.yaw, what: c.kind })),
          ...[...walls, ...shops].map(front),
        ].map(moved));
      }
      return pieces.get(key);
    };
    const inside = ({ x, y, z }, o) => {
      const dx = x - o.x, dz = z - o.z, c = Math.cos(o.yaw), s = Math.sin(o.yaw);
      return Math.abs(dx * c - dz * s) < o.sx / 2 + ROOM && Math.abs(y - o.y) < o.sy / 2 + ROOM && Math.abs(dx * s + dz * c) < o.sz / 2 + ROOM;
    };
    let last = 0, n = 0;
    drive({ style, seed, minutes: 4, each: ({ time, state, seg }) => {
      view.update(state, { x: 0, z: 0 }, time - last);
      last = time;
      if (n++ % 6) return;
      const { x, y, z } = view.camera.position, [, i, j] = seg.id.split('/').map(Number);
      for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) for (const o of solids(a, b)) if (Math.abs(o.x - x) < 25 && Math.abs(o.z - z) < 25 && inside({ x, y, z }, o)) faults.push(`${o.what} at ${o.x.toFixed(1)}, ${o.y.toFixed(1)}, ${o.z.toFixed(1)} after ${time.toFixed(0)} s`);
    } });
    expect(n).toBeGreaterThan(1000);
    expect([...new Set(faults)].slice(0, 5)).toEqual([]);
  }, 120000);
});
