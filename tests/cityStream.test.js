import { describe, expect, it } from 'vitest';
import { createCityNetwork } from '../src/drive/cityNetwork.js';
import { createCityPlan } from '../src/drive/cityPlan.js';
import { wholePiece } from '../src/render/city/block.js';
import { ACROSS, createLightGrid, PERIOD, wrapped } from '../src/render/city/lightGrid.js';
import { lookOf } from '../src/render/city/looks/index.js';
import { createPacked, pack, roomOf, STEPS } from '../src/render/city/pack.js';
import { nextOrigin, wantedPieces, weightOf } from '../src/render/city/pieces.js';
import { boardsOf } from '../src/render/city/signBoards.js';
import { createStream } from '../src/render/city/stream.js';
import { createFlight } from '../src/render/flight.js';

const look = lookOf('hongkong'), plan = createCityPlan(1, 'hongkong');
const SLOTS_FOR_PIECES = 71; // city.js: SLOTS - 1
const run = steps => { for (;;) { const { done, value } = steps.next(); if (done) return value; } };
const box = { layer: 0, u0: 0, v0: 0, u1: 1, v1: 1 };

describe('light in the streets', () => {
  it('leaves nothing behind when a piece is taken away', () => {
    const grid = createLightGrid(), a = wholePiece(plan, 0, 0, look).lights, b = wholePiece(plan, 1, 0, look).lights;
    grid.add(a, 10.3, -7.1);
    const before = grid.cells.slice();
    expect(grid.empty).toBe(false);
    grid.add(b, 138.7, -7.1);
    grid.add(b, 138.7, -7.1, -1);
    expect(grid.cells).toEqual(before);
    grid.add(a, 10.3, -7.1, -1);
    expect(grid.empty).toBe(true);
  });

  it('is the same one period further on, and covers the edge of the grid', () => {
    const light = [{ x: 0, y: 4, z: 0, yaw: 0, power: 6, colour: 0xff4060, wide: true }], here = createLightGrid(), there = createLightGrid();
    const changed = here.add(light, 1, 1);
    there.add(light, 1 + PERIOD * 3, 1 - PERIOD * 2);
    expect(there.cells).toEqual(here.cells);
    const parts = wrapped(changed), cells = parts.reduce((n, p) => n + p.w * p.d, 0);
    expect(parts).toHaveLength(4);
    expect(cells).toBe((changed.x1 - changed.x0 + 1) * (changed.z1 - changed.z0 + 1));
    for (const p of parts) { expect(p.x + p.w).toBeLessThanOrEqual(ACROSS); expect(p.z + p.d).toBeLessThanOrEqual(ACROSS); }
  });
});

describe('packing for the graphics card', () => {
  it.each(['hongkong', 'tokyo'])('has room for every piece of %s', name => {
    const look = lookOf(name), to = createPacked(look);
    for (const seed of [1, 5]) {
      const city = createCityPlan(seed, name);
      for (let n = 0; n < 60; n++) {
        const count = run(pack(wholePiece(city, n * 3 % 41 - 20, n * 7 % 37 - 18, look), to, () => box, look));
        expect(count.lost).toBe(0);
        expect(count.boxes).toBeLessThanOrEqual(roomOf(look).boxes);
      }
    }
  });

  it('has room for the fullest pieces of ten cities', () => {
    // The two fullest of the 18 by 18 blocks in the middle of seeds 1 to 9 and 23
    for (const [seed, i, j] of [[9, 5, 5], [7, 1, 7]]) {
      const count = run(pack(wholePiece(createCityPlan(seed, 'hongkong'), i, j, look), createPacked(look), () => box, look));
      expect(count.lost).toBe(0);
    }
  });

  it('leaves out more the further off, but never the big things', () => {
    const content = wholePiece(plan, 2, 1, look), { steps, boxes } = run(pack(content, createPacked(look), () => box, look));
    expect(steps[0]).toBe(boxes);
    expect(steps).toHaveLength(STEPS.length);
    for (let n = 1; n < steps.length; n++) expect(steps[n]).toBeLessThanOrEqual(steps[n - 1]);
    expect(steps[7]).toBeLessThan(boxes * 0.4); // beyond 210 m
  });

  it.each(['hongkong', 'tokyo'])('knows a board for every sign in %s', name => {
    const look = lookOf(name), plan = createCityPlan(1, name), boards = boardsOf(look), names = new Set(boards.map(b => b.id).filter(Boolean));
    for (let n = 0; n < 40; n++) for (const { board } of wholePiece(plan, n % 7, n % 11, look).signs) {
      expect(typeof board === 'string' ? names.has(board) : Boolean(boards[board]), String(board)).toBe(true);
    }
  });
});

describe('which pieces to have', () => {
  it('fits in the slots wherever one is and whichever way one looks', () => {
    let most = 0;
    for (let n = 0; n < 200; n++) most = Math.max(most, wantedPieces(plan, { x: n * 37.7, z: n * -53.1, heading: n * 0.7 }).length);
    expect(most).toBeLessThanOrEqual(SLOTS_FOR_PIECES);
  });

  it('starts with the piece underfoot, and looks further along the street than back', () => {
    const eye = { x: plan.streetX(0).centre, z: 60, heading: 0 }, all = wantedPieces(plan, eye);
    expect(all[0].weight).toBe(0);
    expect(weightOf(plan, 0, 3, eye)).toBeLessThan(weightOf(plan, 0, -3, eye));
    expect(all.some(w => w.i === 0 && w.j === 3)).toBe(true);
  });

  it('moves the origin only in whole periods, and not back and forth', () => {
    let origin = { x: 0, z: 0 }, moves = 0;
    for (let x = 0; x < 60_000; x += 5) {
      const next = nextOrigin(origin, { x, z: -x / 3 }, PERIOD);
      if (next !== origin) { moves++; origin = next; }
      expect(Math.abs(x - origin.x)).toBeLessThanOrEqual(PERIOD * 0.75);
      expect(origin.x % PERIOD).toBeCloseTo(0);
      expect(origin.z % PERIOD).toBeCloseTo(0);
    }
    expect(moves).toBeLessThan(60);
    const edge = PERIOD * 0.76, over = nextOrigin({ x: 0, z: 0 }, { x: edge, z: 0 }, PERIOD);
    expect(nextOrigin(over, { x: edge - 40, z: 0 }, PERIOD)).toBe(over);
  });
});

describe('streaming', () => {
  function rig({ cost = 1, parts = 4 } = {}) {
    let now = 0;
    const live = new Set(), seen = { shown: 0, hidden: 0 };
    const stream = createStream(plan, {
      * build(i, j) { for (let n = 0; n < parts; n++) { now += cost; yield; } return `${i}/${j}`; },
      show({ made }) { expect(live.has(made)).toBe(false); live.add(made); seen.shown++; },
      hide({ made }) { expect(live.delete(made)).toBe(true); seen.hidden++; },
      most: SLOTS_FOR_PIECES, clock: () => now,
    });
    return { stream, live, seen };
  }

  it('keeps to its time in every frame', () => {
    const { stream } = rig();
    for (let n = 0; n < 2000; n++) expect(stream.update({ x: 0, z: n * 0.4, heading: 0 }, 2.5)).toBeLessThanOrEqual(3);
  });

  it('frees everything it leaves behind, over an hour of driving', () => {
    const { stream, live, seen } = rig({ cost: 0.4 });
    for (let n = 0; n < 60 * 60 * 10; n++) {
      stream.update({ x: 4, z: n * 1.67, heading: 0 }, 6);
      if (n % 500 === 0) expect(live.size).toBeLessThanOrEqual(SLOTS_FOR_PIECES);
    }
    expect(seen.shown).toBeGreaterThan(1000);
    expect(live.size).toBe(stream.shown.size);
    stream.clear();
    expect(live.size).toBe(0);
    expect(seen.shown).toBe(seen.hidden);
  });

  it('has the street ahead ready long before one gets there', () => {
    const { stream } = rig({ cost: 0.8, parts: 5 }); // slower than it was measured to be
    const at = z => ({ x: plan.streetX(0).centre, z, heading: 0 });
    run(stream.fill(at(0)));
    for (let n = 0; n < 60 * 120; n++) {
      const eye = at(n / 60 * 25);
      stream.update(eye, 2.5);
      const { i, j } = plan.blockAt(eye.x + 1, eye.z + 330);
      expect(stream.shown.has(`${i},${j}`), `${i},${j} at frame ${n}`).toBe(true);
    }
  });
});

describe('the flight', () => {
  it('glides without a jump, the same way each time', () => {
    const network = createCityNetwork(plan), a = createFlight(network, plan), b = createFlight(network, plan);
    let last = { ...a.eye };
    for (let n = 0; n < 60 * 180; n++) {
      a.step(1 / 60);
      b.step(1 / 60);
      expect(Math.hypot(a.eye.x - last.x, a.eye.z - last.z)).toBeLessThan(0.35);
      expect(Math.abs(Math.atan2(Math.sin(a.eye.heading - last.heading), Math.cos(a.eye.heading - last.heading)))).toBeLessThan(0.06);
      last = { ...a.eye };
    }
    expect(a.eye).toEqual(b.eye);
  });
});
