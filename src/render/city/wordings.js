// Which words hang where, so that none comes again soon on the same street, whatever kind
// of sign it is on.
//
// Each street has its own order of the boards. One half goes to one side of it, the other
// half to the other. Along a side they take turns, a stretch of a few metres each, and
// come round again only after CYCLE metres. Where several boards say the same, in their main
// line or in a second line that isn't in Latin letters, each street uses one of them.
//
// A cut corner is seen from two streets, so its words are chosen first: the junctions take
// turns in a pattern where none shares any with the next two along either street. The
// streets then leave those words out near the corner.
//
// The place alone decides, so pieces needn't know of each other.

import { diceFor } from './dice.js';

const CYCLE = 170;
const APART = 125; // metres before the same words come again
const SLACK = { shop: 0.5, tenant: 0.5, corner: 7 }, MOVED = 5; // how far a sign may end up from where it is taken to be
const TURNS = 5;   // junction (i, j) has turn i + 2j, which differs from all of the next two
const CORNERS = 4;

function shuffled(list, rng) {
  const out = [...list];
  for (let n = out.length - 1; n > 0; n--) { const k = Math.floor(rng() * (n + 1)); [out[n], out[k]] = [out[k], out[n]]; }
  return out;
}
const eastern = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;
export const saysOf = ({ text, sub }) => (sub && eastern.test(sub) ? [text, sub] : [text]);

// Lists of boards that share words, each with those it shares them with
function alike(decks) {
  const groups = new Set(), of = new Map(); // words: their group
  for (const { name, boards } of decks) for (const { n, says } of boards) {
    const group = { boards: [{ name, n }], words: [...says] };
    for (const other of new Set(says.map(w => of.get(w)).filter(Boolean))) {
      group.boards.unshift(...other.boards);
      group.words.push(...other.words);
      groups.delete(other);
    }
    for (const w of group.words) of.set(w, group);
    groups.add(group);
  }
  return [...groups].map(g => g.boards);
}
const wrap = (n, count) => ((n % count) + count) % count;

// The boards of the corners of the whole city: {name: [a board for each turn and corner]}
function cornerHands(plan, decks) {
  const taken = new Set(), hands = {};
  for (const { name, boards } of decks) {
    const free = shuffled(boards, diceFor(plan, `words/corners/${name}`).rng).filter(({ says }) => {
      if (says.some(w => taken.has(w))) return false;
      for (const w of says) taken.add(w);
      return true;
    });
    hands[name] = free.slice(0, TURNS * CORNERS);
    for (const { says } of free.slice(TURNS * CORNERS)) for (const w of says) taken.delete(w);
  }
  return hands;
}

// decks: [{name, corners, boards: [{n, says}]}], where `corners` says that cut corners have
// such signs. Returns
//   along(name, side, x, z)     for a front on one street
//   corner(name, [side, side])  for a cut corner between two
// with x and z from the piece's junction. Both give a board's number, or null if
// everything for that place is already up.
export function createWordings(plan, i, j, decks) {
  const here = plan.junction(i, j), hands = {}, used = new Set(), streets = { '-x': i, '+x': i + 1, '-z': j, '+z': j + 1 };
  const groups = alike(decks), corners = cornerHands(plan, decks.filter(d => d.corners));
  const atCorner = (name, a, b, right, far) => corners[name][wrap(a + 2 * b, TURNS) * CORNERS + (right ? 1 : 0) + (far ? 2 : 0)];

  const handOf = (name, side) => (hands[name + side] ??= (() => {
    const { rng } = diceFor(plan, `words/${side[1]}/${streets[side]}`), chosen = new Set();
    for (const boards of groups) { const one = boards[Math.floor(rng() * boards.length)]; chosen.add(`${one.name}/${one.n}`); }
    const order = shuffled(decks.find(d => d.name === name).boards.filter(({ n }) => chosen.has(`${name}/${n}`)), diceFor(plan, `words/${name}/${side[1]}/${streets[side]}`).rng), half = order.length >> 1;
    return side[0] === '+' ? order.slice(0, half) : order.slice(half, half * 2);
  })());

  // What the corners near this piece say, by the street they are seen from: [{says, along}]
  const near = {};
  const cornersBy = side => (near[side] ??= (() => {
    const alongZ = side[1] === 'x', street = streets[side], list = [];
    for (let k = (alongZ ? j : i) - 2; k <= (alongZ ? j : i) + 3; k++) {
      const [a, b] = alongZ ? [street, k] : [k, street], centre = plan.junction(a, b)[alongZ ? 'z' : 'x'], half = (alongZ ? plan.streetZ(b) : plan.streetX(a)).halfWidth;
      for (const right of [false, true]) for (const far of [false, true]) for (const name in corners) {
        const board = atCorner(name, a, b, right, far);
        if (board) list.push({ says: board.says, along: centre + ((alongZ ? far : right) ? 1 : -1) * (half + 5) });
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
        const slot = turn + (n % 2 ? (n + 1) / 2 : -n / 2), { n: board, says } = hand[wrap(slot, hand.length)];
        const middle = (slot + 0.5) * each;
        if (Math.abs(middle - along) > reach) break;
        if (middle < from || middle >= to) continue; // the piece past the junction takes those
        const key = `${name}/${side}/${board}`;
        if (used.has(key) || cornersBy(side).some(c => c.says.some(w => says.includes(w)) && Math.abs(c.along - along) < APART + SLACK.corner)) continue;
        used.add(key);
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

// ---- Drawings ----

// Where the words have run out a drawing hangs instead, and there are few of them. As with
// words, each street has them in an order of its own, one half for each side, and they take
// turns along it: that keeps pieces apart that don't know of each other. Within a piece one
// that hangs already comes again within SAME metres only if there is no better.
const SAME = 40, ROUND = 50; // metres; a side goes through its half in ROUND
// `hung` lists {sign, side} for the signs with a drawing, and the `board` of each is set. Those
// over the road choose first, as they are the ones seen from the car.
export function dealDrawings(plan, i, j, drawings, hung) {
  const here = plan.junction(i, j), streets = { '-x': i, '+x': i + 1, '-z': j, '+z': j + 1 }, done = [];
  for (const { sign, side } of [...hung].sort((p, q) => q.sign.over - p.sign.over)) {
    const order = shuffled(drawings, diceFor(plan, `drawings/${side[1]}/${streets[side]}`).rng), half = order.length >> 1;
    const turn = (side[1] === 'x' ? here.z + sign.z : here.x + sign.x) / ROUND * half - 0.5;
    const costs = order.map((name, k) => {
      const n = side[0] === '+' ? k : k - half, off = wrap(n - turn, half), near = done.filter(o => o.name === name).map(o => Math.hypot(o.sign.x - sign.x, o.sign.z - sign.z)).filter(far => far < SAME);
      return Math.min(off, half - off) + (n < 0 || n >= half ? half / 2 : 0) + near.reduce((sum, far) => sum + 4 + (SAME - far) / 10, 0);
    });
    const name = order[costs.indexOf(Math.min(...costs))];
    done.push({ name, sign });
    sign.board = `drawing/${name}`;
  }
}
