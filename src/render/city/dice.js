// Choices from a random stream, in the forms that the looks use.

import { makeRng } from '../../drive/rng.js';

export function dice(rng) {
  const between = ([low, high]) => low + rng() * (high - low);
  return {
    rng, between,
    whole: ([low, high]) => low + Math.floor(rng() * (high - low + 1)),
    chance: share => rng() < share,
    pick: list => list[Math.floor(rng() * list.length)],
    // A key of {key: weight}. Number keys come back as text.
    weigh(weights) {
      let left = rng() * Object.values(weights).reduce((a, b) => a + b, 0);
      for (const [key, weight] of Object.entries(weights)) if ((left -= weight) < 0) return key;
      return Object.keys(weights).at(-1);
    },
  };
}

// For a named part of a city: the same name always gives the same choices.
export const diceFor = (plan, name) => dice(makeRng(`${plan.seed}/${plan.style.id}/look/${name}`));
