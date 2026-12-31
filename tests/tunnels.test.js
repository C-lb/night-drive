import { describe, expect, it } from 'vitest';
import { WIDTH, createCar } from '../src/drive/car.js';
import { createLand } from '../src/drive/land.js';
import { createTripNetwork } from '../src/drive/tripNetwork.js';
import { createTripPlan } from '../src/drive/tripPlan.js';
import { at, beside, halfWidth, mouthOf } from '../src/drive/tripPlaces.js';
import { isClear } from '../src/game/hits.js';
import { createSession } from '../src/game/session.js';
import { createLandSource } from '../src/render/trip/landSource.js';
import { createObstacles } from '../src/render/trip/obstacles.js';
import { ACROSS, growRoad, piecesOf, roomFor, rowsOf } from '../src/render/trip/roadPieces.js';
import { DEEP, stretch, stretchesOf, survey, widest } from '../src/render/trip/roadThings.js';

const finish = steps => { let step; do step = steps.next(); while (!step.done); return step.value; };
const worlds = ['1', '3', '7'].map(seed => {
  const plan = createTripPlan(seed, 'rockies'), land = createLand(plan), source = createLandSource(plan, land), roads = plan.plotsNear(0, 0, seed === '7' ? 18000 : 9000).map(({ id }) => plan.road(id)), live = new Map();
  const build = (road, s) => { const facts = finish(survey(road, land, source)); for (const piece of stretchesOf(road)) if (!s || Math.abs((piece.from + piece.to) / 2 - s) < 500) live.set(piece.key, { piece, solids: finish(stretch(piece, facts, land, seed)).solids }); };
  return { seed, plan, land, source, tunnels: roads.flatMap(road => road.tunnels.map(tunnel => ({ road, tunnel }))), crossings: roads.flatMap(road => road.places.filter(p => p.kind === 'wildlifeCrossing').map(place => ({ road, place }))), live, build, solidsNear: createObstacles(land, live) };
});

describe.each(worlds)('tunnels of seed $seed', ({ plan, land, source, tunnels, crossings, live, build, solidsNear }) => {
  const upright = (car, road, s) => { const p = at(road, s); return Math.abs(car.state.roll) < 0.15 && Math.abs(car.state.pitch - Math.atan(-(at(road, s + 2).y - at(road, s - 2).y) / 4)) < 0.4 && Math.abs(car.state.y - p.y) < 0.4; };

  it('there are some', () => { expect(tunnels.length).toBeGreaterThan(0); });
  it('stand a car upright all along both walls, out of both mouths and with half of it in the wall', () => {
    const car = createCar(land.heightAt), wrong = [];
    for (const { road, tunnel } of tunnels) for (let s = tunnel.from - 8; s <= tunnel.to + 8; s += 1) for (const side of [1, -1]) for (const more of [-WIDTH / 2, 0, WIDTH / 2]) for (const turn of [0, 0.3, -0.3]) {
      const p = beside(road, s, side * (mouthOf(widest(road, tunnel)) + more));
      car.reset({ ...p, heading: p.heading + turn });
      if (!upright(car, road, s)) wrong.push([road.id, s, side, more, car.state.y - at(road, s).y, car.state.roll]);
    }
    expect(wrong.slice(0, 5)).toEqual([]);
  });
  it('have a wall along the whole of both sides, and nothing in the way inside', () => {
    for (const { road, tunnel } of tunnels.slice(0, 3)) {
      build(road, (tunnel.from + tunnel.to) / 2);
      const m = mouthOf(widest(road, tunnel));
      for (let s = tunnel.from + 0.5; s < tunnel.to; s += 1) for (const side of [1, -1]) {
        for (const out of [m - WIDTH / 2 + 0.1, m, m + 3]) { const p = beside(road, s, side * out); expect(isClear(p, solidsNear(p.x, p.z))).toBe(false); }
        const p = beside(road, s, side * (m - WIDTH / 2 - 0.15));
        expect(isClear(p, solidsNear(p.x, p.z))).toBe(true);
      }
      // Beside the arch stands a wall too, as far as it is drawn.
      for (const [s, way] of [[tunnel.from, 1], [tunnel.to, -1]]) for (const side of [1, -1]) for (let out = m; out < m + 9; out += 1) { const p = beside(road, s + way * 0.5, side * out); expect(isClear(p, [...live.values()].flatMap(l => l.solids))).toBe(false); }
      live.clear();
    }
  });
  it('keep a car that is driven into their walls, or into the wall round a mouth, on the road', () => {
    for (const { road, tunnel } of tunnels.slice(0, 2)) {
      build(road, (tunnel.from + tunnel.to) / 2);
      for (const s of [tunnel.from - 45, tunnel.from - 25, tunnel.from + 5, (tunnel.from + tunnel.to) / 2, tunnel.to - 60]) for (const steer of [0.05, -0.05, 0.12, -0.12, 0.3, -0.3]) {
        const session = createSession({ plan, seed: 1, makeNetwork: () => createTripNetwork(plan), heightAt: land.heightAt, start: createTripNetwork(plan).start(), solidsNear });
        session.setFsd(false);
        session.put({ ...beside(road, s, -2), speed: 24 });
        let most = 0;
        for (let n = 0; n < 120 * 5; n++) {
          session.step(1 / 120, { throttle: 0.6, brake: 0, steer: n < 200 ? steer : 0 });
          const { state } = session, near = land.roadAt(state.x, state.z), inside = near.s > tunnel.from && near.s < tunnel.to;
          if (inside) most = Math.max(most, Math.abs(state.roll), Math.abs(state.y - near.y) / 4, near.distance > mouthOf(widest(road, tunnel)) ? 1 : 0);
        }
        expect(most, `${road.id} ${s} ${steer}`).toBeLessThan(0.2);
      }
      live.clear();
    }
  }, 120000);
  it('leave the walls of a crossing for animals just as safe', () => {
    const car = createCar(land.heightAt);
    for (const { road, place } of crossings) for (let s = place.s - DEEP; s <= place.s + DEEP; s += 2) for (const side of [1, -1]) {
      const p = beside(road, s, side * (mouthOf(widest(road, place)) - WIDTH / 2));
      car.reset(p);
      expect(Math.abs(car.state.roll), `${road.id} ${s}`).toBeLessThan(0.25);
    }
  });
  it('are open: no bank of the road and no blade of grass in the arch', () => {
    const out = roomFor();
    for (const { road, tunnel } of tunnels.slice(0, 4)) for (const piece of piecesOf(road)) {
      if (piece.to < tunnel.from - 5 || piece.from > tunnel.to + 5) continue;
      finish(growRoad(piece, source, out));
      const rows = rowsOf(piece), half = widest(road, tunnel);
      for (const end of [tunnel.from, tunnel.to]) if (end > piece.from + 0.1 && end < piece.to - 0.1) for (const more of [-0.011, 0.011]) expect(rows.some(s => Math.abs(s - end - more) < 0.002)).toBe(true);
      rows.forEach((s, r) => {
        expect(r === 0 || s > rows[r - 1]).toBe(true);
        for (let c = 0; c < ACROSS; c++) {
          const n = r * ACROSS + c, off = out.lie[n * 4], rise = out.place[n * 3 + 1] + piece.y - at(road, s).y;
          if (Math.abs(off) < half + 1 && s > tunnel.from - 8 && s < tunnel.to + 8) expect(rise).toBeLessThan(0.3);
          if (s > tunnel.from && s < tunnel.to && Math.abs(off) > half + 1.3) expect(rise).toBeLessThan(-2);
        }
      });
      for (let s = tunnel.from; s < tunnel.to; s += 1) for (let l = -half - 1; l <= half + 1; l += 0.5) { const p = beside(road, s, l); expect(source.grass(p.x, p.z)).toBe(0); }
    }
  });
  it('are led to by a cutting that meets the road on both sides', () => {
    for (const { road, tunnel } of tunnels) for (const s of [tunnel.from - 3, tunnel.to + 3]) for (const side of [1, -1]) {
      const p = beside(road, s, side * (halfWidth(road, s, side) + 1));
      expect(Math.abs(land.groundAt(p.x, p.z) - at(road, s).y)).toBeLessThan(0.3);
    }
  });
});
