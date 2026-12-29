// Which words hang where, so that none comes again soon on the same street, whatever kind
// of sign it is on.
//
// Each street has its own order of the boards. One half goes to one side of it, the other
// half to the other. Along a side they take turns, a stretch of a few metres each, and
// come round again only after CYCLE metres. Words that both a shop and a hanging sign
// could have go to one kind of sign on each street.
//
// A cut corner is seen from two streets, so its words are chosen first: the junctions take
// turns in a pattern where none shares any with the next two along either street. The
// streets then leave those words out near the corner.
//
// The place alone decides, so pieces needn't know of each other.

import { diceFor } from './dice.js';

const CYCLE = 170;
const APART = 125; // metres before the same words come again
const SLACK = { shop: 0.5, corner: 7 }, MOVED = 5; // how far a sign may end up from where it is taken to be
const TURNS = 5;   // junction (i, j) has turn i + 2j, which differs from all of the next two
const CORNERS = 4;

function shuffled(list, rng) {
  const out = [...list];
  for (let n = out.length - 1; n > 0; n--) { const k = Math.floor(rng() * (n + 1)); [out[n], out[k]] = [out[k], out[n]]; }
  return out;
}
const wrap = (n, count) => ((n % count) + count) % count;

// The boards of the corners of the whole city: {name: [a board for each turn and corner]}
function cornerHands(plan, decks) {
  const taken = new Set(), hands = {};
  for (const { name, boards } of decks) {
    const free = shuffled(boards, diceFor(plan, `words/corners/${name}`).rng).filter(({ text }) => !taken.has(text)).slice(0, TURNS * CORNERS);
    for (const { text } of free) taken.add(text);
    hands[name] = free;
  }
  return hands;
}

// decks: [{name, corners, boards: [{n, text}]}], where `corners` says that cut corners have
// such signs. Returns
//   along(name, side, x, z)     for a front on one street
//   corner(name, [side, side])  for a cut corner between two
// with x and z from the piece's junction. Both give a board's number, or null if
// everything for that place is already up.
export function createWordings(plan, i, j, decks) {
  const here = plan.junction(i, j), hands = {}, used = new Set(), streets = { '-x': i, '+x': i + 1, '-z': j, '+z': j + 1 };
  const corners = cornerHands(plan, decks.filter(d => d.corners));
  const atCorner = (name, a, b, right, far) => corners[name][wrap(a + 2 * b, TURNS) * CORNERS + (right ? 1 : 0) + (far ? 2 : 0)];

  const handOf = (name, side) => (hands[name + side] ??= (() => {
    const { rng } = diceFor(plan, `words/${side[1]}/${streets[side]}`), kinds = new Map();
    for (const deck of decks) for (const { text } of deck.boards) kinds.set(text, [...(kinds.get(text) ?? []), deck.name]);
    for (const [text, names] of kinds) kinds.set(text, names[Math.floor(rng() * names.length)]);
    const order = shuffled(decks.find(d => d.name === name).boards.filter(({ text }) => kinds.get(text) === name), diceFor(plan, `words/${name}/${side[1]}/${streets[side]}`).rng), half = order.length >> 1;
    return side[0] === '+' ? order.slice(0, half) : order.slice(half, half * 2);
  })());

  // What the corners near this piece say, by the street they are seen from: [{text, along}]
  const near = {};
  const cornersBy = side => (near[side] ??= (() => {
    const alongZ = side[1] === 'x', street = streets[side], list = [];
    for (let k = (alongZ ? j : i) - 2; k <= (alongZ ? j : i) + 3; k++) {
      const [a, b] = alongZ ? [street, k] : [k, street], centre = plan.junction(a, b)[alongZ ? 'z' : 'x'], half = (alongZ ? plan.streetZ(b) : plan.streetX(a)).halfWidth;
      for (const right of [false, true]) for (const far of [false, true]) for (const name in corners) {
        const board = atCorner(name, a, b, right, far);
        if (board) list.push({ text: board.text, along: centre + ((alongZ ? far : right) ? 1 : -1) * (half + 5) });
      }
    }
    return list;
  })());

  return {
    along(name, side, x, z) {
      const hand = handOf(name, side), along = side[1] === 'x' ? here.z + z : here.x + x, each = CYCLE / hand.length, turn = Math.floor(along / each);
      const [from, to] = side[1] === 'x' ? [here.z, plan.junction(i, j + 1).z] : [here.x, plan.junction(i + 1, j).x];
      // No further from its own place than keeps it APART from the next time round
      const reach = (CYCLE - APART) / 2 - (SLACK[name] ?? MOVED);
      for (let n = 0; n < hand.length; n++) {
        const slot = turn + (n % 2 ? (n + 1) / 2 : -n / 2), { n: board, text } = hand[wrap(slot, hand.length)];
        const middle = (slot + 0.5) * each;
        if (Math.abs(middle - along) > reach) break;
        if (middle < from || middle >= to) continue; // the piece past the junction takes those
        if (used.has(side + text) || cornersBy(side).some(c => c.text === text && Math.abs(c.along - along) < APART + SLACK.corner)) continue;
        used.add(side + text);
        return board;
      }
      return null;
    },
    corner(name, sides) {
      const x = sides.find(s => s[1] === 'x'), z = sides.find(s => s[1] === 'z'), key = `${name}${x}${z}`;
      if (used.has(key)) return null;
      used.add(key);
      return atCorner(name, streets[x], streets[z], x === '-x', z === '-z')?.n ?? null;
    },
  };
}
