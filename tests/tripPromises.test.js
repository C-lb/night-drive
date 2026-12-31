// What a roadtrip promises, each checked where it would go wrong unseen.
import { describe, expect, it, vi } from 'vitest';
import { CELL, growGround } from '../src/drive/massif.js';
import { at, beside, halfWidth, widestIn } from '../src/drive/tripPlaces.js';
import { createActions } from '../src/game/actions.js';
import { createInput } from '../src/input.js';
import { createClock } from '../src/render/trip/day.js';
import { CELLS, LEVELS } from '../src/render/trip/landGrid.js';
import { growRoad, overHole, piecesOf, POINTS, roomFor } from '../src/render/trip/roadPieces.js';
import { finish, openWorld } from './help/trip.js';

const world = openWorld('1');

describe('the land that is drawn', () => {
  it('stays under the road, whatever the size of its cells', () => {
    const { plan, source } = world, above = [];
    for (const { size, range } of LEVELS) {
      const cell = size / CELLS;
      if (cell > 40) continue;
      // As the graphics card draws it: each square of the grid is two triangles, cut from the lowest corner.
      const drawn = (x, z) => {
        const i = Math.floor(x / cell), j = Math.floor(z / cell), u = x / cell - i, v = z / cell - j, h = (a, b) => source.ground((i + a) * cell, (j + b) * cell, cell);
        return u > v ? h(0, 0) + (h(1, 0) - h(0, 0)) * u + (h(1, 1) - h(1, 0)) * v : h(0, 0) + (h(0, 1) - h(0, 0)) * v + (h(1, 1) - h(0, 1)) * u;
      };
      for (const id of ['1/-1/0', '1/-1/2']) {
        const road = plan.road(id);
        for (let s = 260; s < road.length - 260; s += 37) {
          if (overHole(road, s, 30)) continue;
          for (const side of [1, -1]) for (const share of [0, 0.5, 1]) {
            const p = beside(road, s, side * share * halfWidth(road, s, side)), over = drawn(p.x, p.z) - at(road, s).y;
            if (over > -0.05) above.push([id, cell, s, side * share, over.toFixed(2), range]);
          }
        }
      }
    }
    expect(above).toEqual([]);
  });
});

describe('a bridge', () => {
  const road = world.plan.road('1/-1/0'), [bridge] = road.bridges, middle = (bridge.from + bridge.to) / 2;
  it('has a road that ends under its kerbs, with nothing green beside it', () => {
    for (const piece of piecesOf(road).filter(p => p.to > bridge.from && p.from < bridge.to)) {
      const room = roomFor();
      finish(growRoad(piece, world.source, room));
      for (let n = 0; n < POINTS; n++) {
        const [off, s, left, right] = room.lie.subarray(n * 4, n * 4 + 4);
        if (s > bridge.from && s < bridge.to) expect(Math.abs(off)).toBeLessThan((off > 0 ? left : right) - 0.2);
      }
    }
  });
  it('has no grass and no shrubs on its deck', () => {
    const wide = widestIn(road, bridge) + 1.5;
    for (let s = bridge.from - 1; s < bridge.to + 1; s += 3) for (let left = -wide; left <= wide; left += 0.5) {
      const p = beside(road, s, left);
      expect(world.source.grass(p.x, p.z)).toBe(0);
      expect(world.source.verge(p.x, p.z).grows).toBe(0);
    }
    const p = beside(road, middle - 300, halfWidth(road, middle - 300, 1) + 8);
    expect(world.source.verge(p.x, p.z).grows).toBe(1);
  });
});

describe('mountains', () => {
  // A valley floor that goes round them
  const floor = Array.from({ length: 240 }, (_, n) => { const t = n / 240 * 2 * Math.PI; return { x: 3000 * Math.sin(t), z: 3000 * Math.cos(t), y: 0, r: 30, inX: -Math.sin(t), inZ: -Math.cos(t) }; });
  it.each([1, 2, 3])('have no crests like a saw (%i)', seed => {
    const { h, count } = finish(growGround({ middle: { x: 0, z: 0 }, reach: 3600, floor, shape: { foot: 500, steep: 0.9, drain: 0.35, height: 1200 }, aims: [], seed }));
    const teeth = [], sharp = [];
    for (let n = 0; n < h.length; n++) {
      const x = (n % count - count / 2) * CELL, z = (Math.floor(n / count) - count / 2) * CELL;
      if (Math.hypot(x, z) > 2300) continue;
      const beside4 = [h[n - 1], h[n + 1], h[n - count], h[n + count]];
      teeth.push(h[n] - Math.max(...beside4));
      sharp.push(h[n] - beside4.reduce((a, b) => a + b) / 4);
    }
    for (const list of [teeth, sharp]) list.sort((a, b) => b - a);
    expect(Math.max(...h)).toBeGreaterThan(600);
    expect(teeth[20]).toBeLessThan(5);      // metres that a node stands out over all beside it
    expect(sharp[Math.floor(sharp.length / 100)]).toBeLessThan(24); // and over their average
  });
});

describe('streets and time', () => {
  it('has no other cars, even if light traffic was chosen for a city', () => {
    const makeTraffic = vi.fn(() => ({ cars: [{}], update() {} }));
    const session = world.session({ makeTraffic });
    session.setStreets('light');
    expect(session.streets).toBe('empty');
    expect(session.cars).toEqual([]);
    expect(makeTraffic).not.toHaveBeenCalled();
  });
  function press(key, trip) {
    const heard = {}, document = { addEventListener() {} }, window = { document, addEventListener: (name, fn) => { heard[name] = fn; } }, clock = createClock(), said = [];
    const input = createInput(window), actions = createActions({ trip, stage: { clock }, display: { say: words => said.push(words) } });
    for (const [name, fn] of Object.entries(actions)) input.onAction(name, fn);
    input.setDriving(true);
    return { clock, said, press: () => heard.keydown({ key, code: `Key${key.toUpperCase()}`, preventDefault() {} }) };
  }
  it('holds the time of day with T, and lets it run on with T again', () => {
    const { clock, said, press: t } = press('t', true), from = clock.seconds;
    t();
    clock.step(5);
    expect(clock.seconds).toBe(from);
    t();
    clock.step(5);
    expect(clock.seconds).toBe(from + 5);
    expect(said).toEqual(['Time of day held', 'Time of day runs on']);
  });
  it('does nothing with T in a city', () => {
    const { said, press: t } = press('t', false);
    t();
    expect(said).toEqual([]);
  });
});
