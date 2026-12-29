// Which words hang where, so that none comes again soon on the same street.
//
// Each street has its own order of the boards. One half goes to one side of it, the other
// half to the other. Along a side they take turns, a stretch of a few metres each, and
// come round again only after CYCLE metres. The place alone decides, so pieces needn't
// know of each other.

import { diceFor } from './dice.js';

const CYCLE = 156;

function shuffled(list, rng) {
  const out = [...list];
  for (let n = out.length - 1; n > 0; n--) { const k = Math.floor(rng() * (n + 1)); [out[n], out[k]] = [out[k], out[n]]; }
  return out;
}

// decks: {name: [board numbers]}. Returns pick(name, side, x, z), with x and z from the
// piece's junction: a number, or null if everything for that place is already up.
export function createWordings(plan, i, j, decks) {
  const here = plan.junction(i, j), hands = {}, used = new Set();
  const street = { '-x': i, '+x': i + 1, '-z': j, '+z': j + 1 };
  const handOf = (name, side) => (hands[name + side] ??= (() => {
    const { rng } = diceFor(plan, `words/${name}/${side[1]}/${street[side]}`), order = shuffled(decks[name], rng), half = order.length >> 1;
    return side[0] === '+' ? order.slice(0, half) : order.slice(half, half * 2);
  })());
  return function pick(name, side, x, z, reach = 2) {
    const hand = handOf(name, side), along = side[1] === 'x' ? here.z + z : here.x + x, turn = Math.floor(along / (CYCLE / hand.length));
    for (let n = 0; n <= reach * 2; n++) {
      const board = hand[(((turn + (n % 2 ? (n + 1) / 2 : -n / 2)) % hand.length) + hand.length) % hand.length], key = `${side}${board}`;
      if (used.has(key)) continue;
      used.add(key);
      return board;
    }
    return null;
  };
}
