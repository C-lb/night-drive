import { describe, expect, it } from 'vitest';
import { createCar } from '../src/drive/car.js';
import { createLand } from '../src/drive/land.js';
import { createPlanner } from '../src/drive/planner.js';
import { createTripNetwork } from '../src/drive/tripNetwork.js';
import { createTripPlan } from '../src/drive/tripPlan.js';

// Past a turn, and past the next choice of roads
describe('roads ahead', () => {
  it.each([['rockies', '9601', 200], ['pass', '9601', 150]])('are built a few at a time: %s %s', (landscape, seed, seconds) => {
    const plan = createTripPlan(seed, landscape), land = createLand(plan), real = createTripNetwork(plan);
    let built = 0, most = 0, all = 0;
    const network = { ...real, segment(id) { if (!real.has(id)) built++; return real.segment(id); } };
    const car = createCar(land.heightAt), planner = createPlanner(network, { seed: 1 }), from = network.start();
    car.reset(network.segment(from.id).points.find(p => p.s >= from.s));
    planner.engage(car.state);
    for (let n = 0; n < seconds * 60; n++) {
      built = 0;
      car.step(planner.update(1 / 60, n / 60, car.state, []), 1 / 60);
      all += built;
      if (n > 0) most = Math.max(most, built); // the first is made while the page loads
    }
    expect(all).toBeGreaterThan(20);
    expect(most).toBeLessThanOrEqual(6);
  }, 60000);
});
