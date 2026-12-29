// One piece of the city: junction (i, j), the two streets leading on from it and the
// block between them, all of it worked out from the seed. Coordinates are metres from the
// junction's middle, so they stay small however far away the piece is.
//
// A generator, so that the work can be spread over many frames. It returns the content.

import { buildBuildings, pavements } from './buildings.js';
import { createContent } from './content.js';
import { buildFurniture } from './furniture.js';
import { buildOverhead } from './overhead.js';
import { buildSigns } from './signs.js';
import { blockBounds, buildStreets, streetsOf } from './streets.js';
import { diceFor } from './dice.js';

export function* buildPiece(plan, i, j, look) {
  const content = createContent(), bounds = blockBounds(plan, i, j);
  yield* buildStreets(plan, i, j, look, content);
  const sites = yield* buildBuildings(plan, i, j, look, content, bounds);
  const halfRoads = {
    '-x': plan.streetX(i).halfWidth, '+x': plan.streetX(i + 1).halfWidth, '-z': plan.streetZ(j).halfWidth, '+z': plan.streetZ(j + 1).halfWidth,
  };
  yield* buildSigns(plan, i, j, look, content, sites, halfRoads, pavements(plan, i, j, look));
  yield* buildFurniture(plan, i, j, look, content, sites, bounds);
  yield* buildOverhead(plan, i, j, look, content);
  steam(plan, i, j, look, content);
  return Object.assign(content, { sites, bounds });
}

function steam(plan, i, j, look, content) {
  const { rng, chance } = diceFor(plan, `steam/${i}/${j}`);
  for (const road of streetsOf(plan, i, j)) if (chance(look.streets.steam)) {
    const side = rng() < 0.5 ? -1 : 1, [x, z] = road.place(road.from + rng() * (road.to - road.from), side * (road.street.halfWidth - 0.4));
    content.steam.push({ x, z, seed: rng() });
  }
}

// Runs a piece to its end at once, for tests.
export function wholePiece(plan, i, j, look) {
  const work = buildPiece(plan, i, j, look);
  for (;;) {
    const { done, value } = work.next();
    if (done) return value;
  }
}
