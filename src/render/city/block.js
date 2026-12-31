// One piece of the city: junction (i, j), the two streets leading on from it and the
// block between them, all of it worked out from the seed. Coordinates are metres from the
// junction's middle, so they stay small however far away the piece is.
//
// A generator, so that the work can be spread over many frames. It returns the content.

import { buildBuildings, pavements } from './buildings.js';
import { createContent, LEVEL } from './content.js';
import { buildFurniture } from './furniture.js';
import { buildDoorsteps } from './doorsteps.js';
import { buildOverhead } from './overhead.js';
import { peopleOf } from './people.js';
import { buildSigns } from './signs.js';
import { blockBounds, buildStreets, streetsOf } from './streets.js';
import { diceFor } from './dice.js';
import { feetOf, roofsOf } from './standing.js';

//
// heightAt(x, z) is the height of the ground in the world.
export function* buildPiece(plan, i, j, look, heightAt = LEVEL) {
  const here = plan.junction(i, j), content = createContent(heightAt === LEVEL ? LEVEL : (x, z) => heightAt(here.x + x, here.z + z)), bounds = blockBounds(plan, i, j);
  yield* buildStreets(plan, i, j, look, content);
  const sites = yield* buildBuildings(plan, i, j, look, content, bounds);
  const halfRoads = {
    '-x': plan.streetX(i).halfWidth, '+x': plan.streetX(i + 1).halfWidth, '-z': plan.streetZ(j).halfWidth, '+z': plan.streetZ(j + 1).halfWidth,
  };
  yield* buildSigns(plan, i, j, look, content, sites, halfRoads, pavements(plan, i, j, look));
  yield* buildFurniture(plan, i, j, look, content, sites, bounds);
  yield* buildOverhead(plan, i, j, look, content);
  steam(plan, i, j, look, content);
  yield;
  yield* buildDoorsteps(plan, i, j, look, content, bounds);
  const people = yield* peopleOf(plan, i, j, look, content, bounds);
  return Object.assign(content, { sites, bounds, people, feet: feetOf(content), roofs: roofsOf(content) });
}

// What the city needs of a piece after its boxes and signs have gone to the graphics card.
// `posts` and `cars` also stop the player's car (solids.js).
export function keptOf({ bounds, lights, feet, roofs, posts, cars, trees, steam, signals, people }) {
  return { bounds, posts, cars, people, planted: trees, puffs: steam, lamps: signals, standing: feet, roofs, street: lights.filter(l => l.lamp) };
}

function steam(plan, i, j, look, content) {
  const { rng, chance } = diceFor(plan, `steam/${i}/${j}`);
  for (const road of streetsOf(plan, i, j)) if (chance(look.streets.steam)) {
    const side = rng() < 0.5 ? -1 : 1, [x, z] = road.place(road.from + rng() * (road.to - road.from), side * (road.street.halfWidth - 0.4));
    content.on(x, z, () => content.steam.push({ x, z, seed: rng() }));
  }
}

// Runs a piece to its end at once, for tests.
export function wholePiece(plan, i, j, look, heightAt) {
  const work = buildPiece(plan, i, j, look, heightAt);
  for (;;) {
    const { done, value } = work.next();
    if (done) return value;
  }
}
