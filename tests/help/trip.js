// A roadtrip without a picture: its land and roads, and everything that stops a car near a place.
import { createLand } from '../../src/drive/land.js';
import { createTripNetwork } from '../../src/drive/tripNetwork.js';
import { createTripPlan } from '../../src/drive/tripPlan.js';
import { createSession } from '../../src/game/session.js';
import { createLandSource } from '../../src/render/trip/landSource.js';
import { createObstacles } from '../../src/render/trip/obstacles.js';
import { padAt, stretch, stretchesOf, survey } from '../../src/render/trip/roadThings.js';
import { TILES, TREE, mostIn, plant } from '../../src/render/trip/treePlaces.js';

export const finish = steps => { let step; do step = steps.next(); while (!step.done); return step.value; };

export function openWorld(seed) {
  const plan = createTripPlan(seed, 'rockies'), land = createLand(plan), source = createLandSource(plan, land), live = new Map(), facts = new Map(), tiles = new Map(), { size } = TILES.near;
  function treesOn(i, j) {
    const key = `${i},${j}`;
    if (!tiles.has(key)) {
      const room = new Float32Array(mostIn('near') * TREE), { count } = finish(plant('near', i, j, seed, source, room));
      tiles.set(key, Array.from({ length: count }, (_, n) => [room[n * TREE] + i * size, 0, room[n * TREE + 2] + j * size, 1]));
    }
    return tiles.get(key);
  }
  function trees(x, z, far) {
    const found = [];
    for (let i = Math.floor((x - far) / size); i <= Math.floor((x + far) / size); i++) for (let j = Math.floor((z - far) / size); j <= Math.floor((z + far) / size); j++) found.push(...treesOn(i, j).filter(t => Math.hypot(t[0] - x, t[2] - z) < far));
    return found;
  }
  const obstacles = createObstacles(land, live);
  return {
    plan, land, source, live, trees,
    solidsNear: (x, z) => obstacles(x, z, trees),
    // Builds what stands along a road near one place, and nothing else.
    build(road, s, far = 400) {
      live.clear();
      facts.set(road.id, finish(survey(road, land, source)));
      for (const piece of stretchesOf(road)) if (Math.abs((piece.from + piece.to) / 2 - s) < far) live.set(piece.key, { piece, solids: finish(stretch(piece, facts.get(road.id), land, seed)).solids });
    },
    floorAt(x, z) { const near = land.roadAt(x, z), known = facts.get(near.road.id); return (known && padAt(near.road, known.pads, near.s, near.left)) ?? land.heightAt(x, z); },
    session(more = {}) { return createSession({ plan, seed: 1, makeNetwork: () => createTripNetwork(plan), heightAt: this.floorAt, start: createTripNetwork(plan).start(), tooFar: 80, solidsNear: this.solidsNear, ...more }); },
  };
}
