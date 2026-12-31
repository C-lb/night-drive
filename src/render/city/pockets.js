// Neon outside the neon districts: a run of bars and small signs along a quieter street, then
// the dark again. At 80 km/h a district lasts half a minute, so every street has its share.
//
// A street has a pocket about every look.pockets.every metres, each somewhere else in its
// stretch, of its own length, and now and then on one side only, though never twice running. What a front in one is like is in the
// district's `pocket`, laid over the rest of its mood.

import { diceFor } from './dice.js';

const FRAYED = 14; // metres at each end where only some of the fronts belong to it

// The pocket of one stretch of a street: {from, to, side}, side being 0 for both
function pocketIn(plan, { every, length }, axis, street, n) {
  const { rng, between } = diceFor(plan, `pocket/${axis}/${street}/${n}`), long = between(length), from = n * every + (0.08 + rng() * 0.84) * (every - long * 0.6), roll = rng();
  return { from, to: from + long, side: n % 2 === 0 || roll < 0.5 ? 0 : roll < 0.75 ? 1 : -1 };
}

// Whether a place on one side of a block is in one: `side` as in content.js, `at` [x, , z] from the piece's junction
export function inPocket(plan, i, j, look, side, at) {
  const rule = look.pockets;
  if (!rule) return false;
  const alongZ = side[1] === 'x', { x, z } = plan.junction(i, j), street = (alongZ ? i : j) + (side[0] === '+'), along = alongZ ? z + at[2] : x + at[0], n = Math.floor(along / rule.every);
  // The block on the +X side of a street has it at its -X side.
  const own = side[0] === '-' ? 1 : -1;
  for (const k of [n - 1, n]) {
    const { from, to, side: only } = pocketIn(plan, rule, side[1], street, k), edge = Math.min(along - from, to - along);
    if (edge < 0 || (only && only !== own)) continue;
    if (edge > FRAYED || diceFor(plan, `pocket edge/${side}/${street}/${Math.floor(along / 5)}`).rng() < 0.3 + 0.7 * edge / FRAYED) return true;
  }
  return false;
}

// The mood of a district inside a pocket
const moods = new WeakMap();
export function pocketMood(mood) {
  if (!mood.pocket) return mood;
  if (!moods.has(mood)) moods.set(mood, { ...mood, ...mood.pocket, signs: { ...mood.signs, ...mood.pocket.signs } });
  return moods.get(mood);
}
