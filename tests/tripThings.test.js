import { describe, expect, it } from 'vitest';
import { createLand } from '../src/drive/land.js';
import { createTripPlan } from '../src/drive/tripPlan.js';
import { at, beside, halfWidth } from '../src/drive/tripPlaces.js';
import { createLandSource } from '../src/render/trip/landSource.js';
import { ACROSS, growRoad, piecesOf, roomFor } from '../src/render/trip/roadPieces.js';
import { LONG, crossingAt, moundAt, padAt, padsOf, roofed, stretch, stretchesOf, survey } from '../src/render/trip/roadThings.js';
import { TILES, TREE, countFrom, mostIn, plant, reachOf } from '../src/render/trip/treePlaces.js';

const finish = steps => { let step; do step = steps.next(); while (!step.done); return step.value; };
const plan = createTripPlan('1', 'rockies'), land = createLand(plan), source = createLandSource(plan, land);
const first = plan.road('1/-1/0'), second = plan.road('1/-1/2');

describe('along the road', () => {
  const facts = finish(survey(first, land, source));
  it('has rails on both sides of a bridge', () => {
    for (const { from, to } of first.bridges) for (const side of [1, -1]) expect(facts.rails.some(r => r.side === side && r.from <= from && r.to >= to)).toBe(true);
  });
  it('has no rail across a lay-by', () => {
    for (const p of facts.pads) for (const r of facts.rails) if (r.side === p.side) expect(r.to <= p.from || r.from >= p.to).toBe(true);
  });
  it('keeps every solid thing off the asphalt', () => {
    for (const road of [first, second]) {
      const known = road === first ? facts : finish(survey(road, land, source));
      for (const piece of stretchesOf(road)) for (const solid of finish(stretch(piece, known, land, '1')).solids) {
        const near = land.roadAt(solid.x, solid.z);
        if (near.road.id !== road.id) continue;
        expect(near.distance).toBeGreaterThan(halfWidth(road, near.s, Math.sign(near.left)));
      }
    }
  });
  it('makes a stretch the same each time, with no broken numbers', () => {
    const piece = stretchesOf(first)[1], a = finish(stretch(piece, facts, land, '1')), b = finish(stretch(piece, facts, land, '1'));
    expect(piece.to - piece.from).toBeLessThanOrEqual(LONG);
    expect([...a.points].every(Number.isFinite)).toBe(true);
    expect(a.points).toEqual(b.points);
  });
  it('has level lay-bys beside the road, and none on the other side', () => {
    const pad = padsOf(first)[0], out = halfWidth(first, pad.s, pad.side) + 4;
    expect(Math.abs(padAt(first, [pad], pad.s, pad.side * out) - at(first, pad.s).y)).toBeLessThan(0.1);
    expect(padAt(first, [pad], pad.s, -pad.side * out)).toBeNull();
  });
});

describe('over the road', () => {
  it('a crossing is high over the middle and meets the land at its ends', () => {
    expect(crossingAt(4, 0, 0, 0)).toBeGreaterThan(6);
    expect(Math.abs(crossingAt(4, 60, 0, 1) - 1)).toBeLessThan(0.7);
    expect(Math.abs(crossingAt(4, 0, 60, 1) - 1)).toBeLessThan(0.7);
  });
  it('has earth only near a crossing', () => {
    const { s } = first.places.find(p => p.kind === 'wildlifeCrossing');
    expect(moundAt({ road: first, s, left: 12 }, at(first, s).y)).toBeGreaterThan(at(first, s).y + 5);
    expect(moundAt({ road: first, s: s + 100, left: 12 }, 0)).toBeNull();
  });
  it('is dark in a tunnel only', () => {
    const [t] = second.tunnels;
    expect(roofed(second, (t.from + t.to) / 2)).toBe(1);
    expect(roofed(second, t.from - 20)).toBe(0);
  });
});

describe('the road itself', () => {
  it('lies at the height the car drives at', () => {
    const out = roomFor(), piece = piecesOf(first)[3];
    finish(growRoad(piece, source, out));
    for (let r = 0; r < 33; r += 4) {
      const n = (r * ACROSS + (ACROSS - 1) / 2) * 3, x = out.place[n] + piece.x, z = out.place[n + 2] + piece.z;
      expect(out.place[n + 1] + piece.y).toBeCloseTo(land.heightAt(x, z), 1);
    }
  });
});

describe('trees', () => {
  const { size } = TILES.near, p = beside(first, 250, 60), i = Math.floor(p.x / size), j = Math.floor(p.z / size), room = new Float32Array(mostIn('near') * TREE), made = finish(plant('near', i, j, '1', source, room));
  it('stand off the road, and in no rows', () => {
    expect(made.count).toBeGreaterThan(50);
    const places = Array.from({ length: made.count }, (_, n) => [room[n * TREE] + i * size, room[n * TREE + 2] + j * size]);
    for (const [x, z] of places) { const near = land.roadAt(x, z); expect(near.distance).toBeGreaterThan(halfWidth(near.road, near.s, Math.sign(near.left)) + 3); }
    expect(new Set(places.map(([x]) => x.toFixed(1))).size).toBeGreaterThan(made.count * 0.6);
  });
  it('go one by one as a tile gets further off', () => {
    let last = made.count;
    for (let d = 0; d <= TILES.near.reach; d += 20) { const n = countFrom('near', made.ranks, made.count, d); expect(n).toBeLessThanOrEqual(last); last = n; }
    expect(last).toBe(0);
    expect(reachOf('near', 0)).toBe(TILES.near.reach);
  });
});
