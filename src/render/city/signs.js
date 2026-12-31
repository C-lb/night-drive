// Shop fronts and signs, and the light they throw.
//
// Signs that stick out from a wall share one record of what is taken on their side of the
// street, so that no two run into each other. Over the road they keep above
// look.signs.clearance, and never reach past the middle, where those opposite begin.

import { KIND } from './content.js';
import { diceFor } from './dice.js';
import { postRoom } from './furniture.js';
import { hasRailway, railwayLegs, takenOverhead } from './overhead.js';
import { aspectOf } from './signBoards.js';
import { dressFront, layoutOf } from './frontage.js';
import { screensOn, stack } from './stacks.js';
import { shopsOf } from './shopNames.js';
import { inPocket, pocketMood } from './pockets.js';
import { RAISED } from './streets.js';
import { lowBlades, onLegs } from './underRailway.js';
import { makeWay } from './wear.js';
import { createWordings, dealDrawings, saysOf } from './wordings.js';
import { linear } from './lightGrid.js';
import { askew, crowdOf, enliven } from './signLife.js';

const STEEL = 0x3c3e40;
const APART = 1.1, CLOSE = 0.75; // metres between two signs along the street, and where they crowd
export const FASCIA = { low: 3.05, height: 0.95 };

// `halfRoads` is half the width of the street on each side of the block.
export function* buildSigns(plan, i, j, look, content, sites, halfRoads, insets) {
  const quiet = look.districts[plan.block(i, j).district], taken = { '+z': [], '-z': [], '+x': [], '-x': [] };
  const room = roomFor(plan, i, j, look, content);
  const { boards, shops, drawings } = look.signs, numbered = shape => boards.flatMap((b, n) => (b.shape === shape ? [{ n, says: saysOf(b) }] : []));
  const wordings = createWordings(plan, i, j, [{ name: 'shop', corners: true, boards: shops.map((b, n) => ({ n, says: saysOf(b) })) }, { name: 'across', corners: true, boards: numbered('across') }, { name: 'up', boards: numbered('up') }, ...(look.signs.stack ? [{ name: 'tenant', boards: numbered('tenant') }] : [])]);
  const words = (name, site, x, z) => (site.cut ? wordings.corner(name, site.sides) : wordings.along(name, site.side, x, z));
  // A board for a place: {board, aspect}, with a drawing on it if all the words are taken.
  // Which drawing is settled once all signs hang (dealDrawings).
  const boardFor = ({ pick, chance }, shape, site, [x, , z]) => {
    const n = words(shape, site, x, z);
    if (n === null && chance(0.6)) return null;
    return n === null ? { board: `drawing/${pick(drawings)}`, aspect: 1 } : { board: n, aspect: aspectOf(boards[n]) };
  };
  // Under a railway neon hangs where it shows from the road (underRailway.js)
  const rail = look.overhead?.railway?.under, runs = rail ? { '-x': hasRailway(plan, i, j, look), '+x': hasRailway(plan, i + 1, j, look) } : {};
  const underOf = (side, lively) => (runs[side] ? rail[lively ? 'lively' : 'quiet'] : null), legsBy = side => (look.overhead.railway.road ? [] : railwayLegs(plan, side === '-x' ? i : i + 1, j, look).list.map(o => o.z));
  // Signs that light up. What each is doing is decided once they all hang (signLife.js).
  const hung = [];
  // First, as these are seen best and the words run out
  if (rail && hasRailway(plan, i, j, look)) {
    const d = diceFor(plan, `legs/${i}/${j}`), hang = (bare, dress) => { const sign = { ...bare, ...pickOf(dress), ...wear(d, dress, { flat: false }) }; content.signs.push(sign); hung.push({ sign, dress, side: '-x', crowd: 1, lit: true, strength: 1.15, glow: {} }); };
    onLegs(content, d, railwayLegs(plan, i, j, look, content.heightAt), z => underOf('-x', !quiet.pocket || ['-x', '+x'].some(s => inPocket(plan, i, j, look, s, [0, 0, z]))), { room, boardFor, dressOf: q => colours(q, look, 0.85), hang });
    yield;
  }
  for (const [n, site] of sites.entries()) {
    const d = diceFor(plan, `signs/${i}/${j}/${n}`);
    const side = site.side ?? site.sides[0], middle = site.frame.at((site.from + site.to) / 2, 0), lively = !!quiet.pocket && (site.sides ?? [side]).some(s => inPocket(plan, i, j, look, s, middle)), under = underOf(side, lively || !quiet.pocket), mood = under ? shownBelow(lively ? pocketMood(quiet) : quiet, under) : lively ? pocketMood(quiet) : quiet;
    const crowd = lively ? Math.max(1.5, crowdOf(plan, i, j, site)) : crowdOf(plan, i, j, site);
    const hang = (sign, dress, more = {}) => { content.signs.push(sign); hung.push({ sign, dress, side, crowd, lit: true, strength: mood.signs.strength ?? 1, glow: {}, ...more }); };
    content.lifted(site.lift ?? 0, () => {
      const own = diceFor(plan, `extras/${i}/${j}/${n}`), hue = hueOf(plan, i, j, look, site), home = site.hidden || (mood.homes && !site.arch && own.chance(mood.homes));
      if (look.frontage && !site.lobby) site.layout = layoutOf(diceFor(plan, `layout/${i}/${j}/${n}`), { ...site, home }, look, mood);
      const { layout = site } = site;
      layout.inset = diceFor(plan, `inset/${i}/${j}/${n}`);
      if (site.layout) backs(content, own, site, layout);
      if (home) homeFront(content, own, layout, look);
      else if (site.lobby) lobby(content, d, site);
      else shopFronts(content, d, layout, look, mood, words, hue, canopyRoom(site, look, insets), hang, crowd, room);
      if (site.hidden || site.arch) return;
      if (under && site.side && !home) {
        const low = diceFor(plan, `low/${i}/${j}/${n}`), [, , start] = site.frame.at(0, 0), way = Math.sign(site.frame.at(1, 0)[2] - start);
        lowBlades(content, low, layout, low.whole(under.low), { inset: insets[side], legs: legsBy(side).map(z => (z - start) * way), room, boardFor, dressOf: q => colours(q, look, mood.signs.neon + 0.2, hue), hang: (sign, dress) => hang({ ...sign, ...pickOf(dress), ...wear(low, dress, { flat: false }) }, dress) });
      }
      const clear = beside(site, taken[site.side]), at = !home && look.signs.stack && site.side ? stack(content, own, { ...site, canopy: layout.canopy }, look, mood, taken[site.side], room, words, hue, hang, crowd) : null;
      const covered = look.screens && screensOn(content, own, at ? { ...clear, from: Math.max(clear.from, at.from), to: Math.min(clear.to, at.to) } : clear, look, mood, room); // beside the stack
      if (home) return;
      if (site.side) blades(content, d, clear, look, mood, taken[site.side], insets[site.side], halfRoads[site.side], room, boardFor, hue, hang, crowd);
      if (!covered) wallSigns(content, d, clear, look, mood, boardFor, hue, hang, crowd, room);
    });
    yield;
  }
  dealDrawings(plan, i, j, drawings, hung.filter(h => typeof h.sign.board === 'string'));
  enliven(plan, i, j, look, content, hung, thrown);
  const onWalls = content.signs.filter(s => !(s.board >= boards.length && s.board < boards.length + shops.length)); // a shop's own is under all relief
  for (const { relief } of sites) {
    if (!relief?.length) continue;
    makeWay(content, relief, onWalls);
    yield;
  }
}

const shownBelow = (mood, { open, shopTubes }) => ({ ...mood, open: Math.max(mood.open, open), signs: { ...mood.signs, shopTubes, strength: 1.15 } });

// The room round a block that signs keep out of. What takenOverhead gives always counts. With
// look.signs.strict, so do posts, canopies, screens and every sign that hangs already, on
// whichever side, and signs on walls keep clear of them too.
//   hits([x, z], [rx, rz], low, high)  whether something is there; rx and rz are half its size
//   claim(…)                           the same place is taken from now on
function roomFor(plan, i, j, look, content) {
  const boxes = takenOverhead(plan, i, j, look, content.heightAt), { strict = false } = look.signs;
  if (strict) boxes.push(...postRoom(plan, i, j, look, content.heightAt));
  return {
    strict,
    hits: ([x, z], [rx, rz], low, high) => boxes.some(o => x + rx > o.x0 && x - rx < o.x1 && z + rz > o.z0 && z - rz < o.z1 && content.lift + high > o.y0 && content.lift + low < o.y1),
    claim([x, z], [rx, rz], low, high) { if (strict) boxes.push({ x0: x - rx, x1: x + rx, y0: content.lift + low, y1: content.lift + high, z0: z - rz, z1: z + rz }); },
  };
}
// Half of what a thing takes up along X and Z that is `wide` along its front and `deep` out from it
export const spanOf = ({ yaw }, wide, deep) => { const c = Math.abs(Math.cos(yaw)), s = Math.abs(Math.sin(yaw)); return [(wide * c + deep * s) / 2, (wide * s + deep * c) / 2]; };

// How far a canopy may reach. With look.canopyGap it ends that far from the kerb, short of the
// posts that stand there.
const canopyRoom = ({ side, sides = [side] }, { canopyGap }, insets) => (canopyGap ? Math.min(...sides.map(s => insets[s])) - canopyGap : Infinity);

// What is left of a front beside its outside stairs, which no sign may run into
function beside(site, taken) {
  const { stairs } = site;
  if (!stairs) return site;
  for (let s = stairs.from; s <= stairs.to; s += 0.8) taken.push({ s, near: 0, far: stairs.reach, low: 0, high: site.top + 2 });
  return stairs.end ? { ...site, to: stairs.from - 0.2 } : { ...site, from: stairs.to + 0.2 };
}

// The ground floor of a house or a block of flats: doors, windows and shutters
function homeFront(content, { rng, pick }, site, look) {
  const { frame, from, to, ground } = site, units = Math.max(1, Math.round((to - from) / 5)), wide = (to - from) / units;
  for (let n = 0; n < units; n++) {
    const s = from + (n + 0.5) * wide, [x, , z] = frame.at(s, 0), [a, , b] = frame.at(s, 0.9);
    content.shops.push({ x, y: RAISED, z, w: wide, h: ground, yaw: frame.yaw, kind: look.interiors.glazed[0], state: 'home', seed: rng(), tint: site.tint ?? pick(look.shopTints) });
    if (!site.hidden && rng() < 0.7) content.lights.push({ x: a, y: 2.3, z: b, colour: pick([0xffd9a0, 0xfff0d2, 0xffc98a]), power: 3.2, yaw: frame.yaw, wide: false });
  }
}

// Plain wall where there is no shop: behind outside stairs, and behind machines
function backs(content, { pick }, { frame, ground, tint }, { stairs, machines }) {
  for (const [part, colour] of [[stairs, tint], [machines, pick([0x1f4f9a, 0xa8281c, 0x1d6b4a, 0x2a2e36, 0x8a2a5c])]]) if (part) {
    const [x, , z] = frame.at(part.s, 0.03);
    content.box(KIND.ridged, colour, x, RAISED + ground / 2, z, part.wide, ground, 0.1, frame.yaw);
  }
}

// Boards are numbered as in atlas order: `boards`, then `shops`, then street names.
export const shopBoard = (look, n) => look.signs.boards.length + n;
export const streetBoard = (look, n) => look.signs.boards.length + look.signs.shops.length + n;

// `hue` is what most signs near here have (hueOf).
export function colours({ pick, chance }, look, share, hue) {
  const tubes = chance(share), { signs } = look, near = hue !== undefined && chance(signs.hues.share);
  if (!tubes) return boxed(look, pick(near ? alike(signs.boxes, ([face, , , light = face]) => light, hue) : signs.boxes));
  const [a, b] = pick(near ? alike(signs.neon, ([main]) => main, hue) : signs.neon);
  return { tubes, colours: [a, b, pick([0x16100f, 0x0d1418, 0x1c1310, 0x101812])], glow: a, second: b, power: signs.tubePower, pale: signs.pale.tubes };
}

// Red, blue and green light in equal parts make grey. With look.signs.hues = {every, share,
// list}, that share of the signs on both sides of a street is near one hue for `every`
// metres, then near another: so the road takes on a colour.
export function hueOf(plan, i, j, look, site) {
  const { hues } = look.signs;
  if (!hues) return undefined;
  const side = site.side ?? site.sides[0], { x, z } = plan.junction(i, j), at = site.frame.at((site.from + site.to) / 2, 0), alongZ = side[1] === 'x';
  const street = alongZ ? i + (side === '+x') : j + (side === '+z'), stretch = Math.floor((alongZ ? z + at[2] : x + at[0]) / hues.every);
  // Neighbours differ: each stretch is a step of its street's own way through the list.
  const { rng } = diceFor(plan, `hues/${side[1]}/${street}`), start = Math.floor(rng() * hues.list.length), n = hues.list.length;
  return hues.list[(((start + stretch) % n) + n) % n];
}
const hueOfColour = c => {
  const [r, g, b] = [c >> 16 & 255, c >> 8 & 255, c & 255], most = Math.max(r, g, b), wide = most - Math.min(r, g, b);
  return !wide ? 0 : ((most === r ? (g - b) / wide : most === g ? 2 + (b - r) / wide : 4 + (r - g) / wide) * 60 + 360) % 360;
};
const alike = (list, light, hue) => { const near = list.filter(o => Math.abs((hueOfColour(light(o)) - hue + 540) % 360 - 180) <= 40); return near.length ? near : list; };

const boxed = ({ signs }, [panel, a, b, glow = panel]) => ({ tubes: false, colours: [a, b, panel], glow, power: signs.boxPower, pale: signs.pale.boxes });

// The colour of what a sign throws: its letters and its lamps are mostly white, so what
// falls on the street is far paler than its panel (look.signs.pale). `hex` mixed with white in the light.
export function thrown(hex, pale) {
  const [r, g, b] = linear(hex), grey = Math.max(r, g, b) * pale, back = v => Math.round(255 * (v * (1 - pale) + grey) ** (1 / 2.2));
  return back(r) << 16 | back(g) << 8 | back(b);
}

// What the edge of a sign is like, and how old it looks, from 0 to 1
export const FRAMES = ['plain', 'open', 'round', 'bulbs'];
// Open ones have no back, so other signs would show between the letters of one that hangs
// out over the street: only those flat on a wall or a roof are open.
const wear = ({ rng }, { tubes }, { flat = true } = {}) => {
  const k = rng(), frame = tubes ? (k < 0.42 ? 'plain' : k < 0.72 ? (flat ? 'open' : k < 0.58 ? 'plain' : 'round') : k < 0.86 ? 'round' : 'bulbs') : k < 0.55 ? 'plain' : k < 0.85 ? 'round' : 'bulbs';
  return { frame, wear: rng() ** 1.7 };
};

// ---- At street level ----

function shopFronts(content, d, site, look, mood, words, hue, far, hang, crowd, room) {
  const { rng, chance, pick } = d, { frame, from, to, over, door: doorway } = site, w = to - from;
  const { strength: bright = 1 } = mood.signs, ground = site.ground, out = 0; // under an arcade the shops stay back
  const units = site.fronts ?? Math.max(1, Math.round(w / (3.8 + rng() * 1.4))), wide = w / units;
  const door = look.frontage || site.cut || units < 2 ? -1 : rng() < 0.5 ? 0 : units - 1; // the way up to the flats
  const covered = !over && chance(site.canopyShare), inset = site.inset;
  if (covered) canopy(content, d, site, far, room);
  if (doorway) upstairs(content, d, frame, doorway, ground, look);
  for (let n = 0; n < units; n++) {
    const s = from + (n + 0.5) * wide, isDoor = n === door, back = !isDoor && !over && !site.arch && !site.hidden && inset.chance(look.recessed ?? 0) ? 0.45 + inset.rng() * 0.5 : 0, [x, , z] = frame.at(s, out - back), rise = back ? Math.max(0, content.heightAt(x, z) - content.heightAt(frame.at(s, out)[0], frame.at(s, out)[2])) : 0; // uphill
    const shop = isDoor ? null : words('shop', site, x, z), { kind } = look.signs.shops[shop ?? 0], own = look.fronts?.[kind], open = shop !== null && (chance(mood.open * (crowd === 0 ? 0.5 : crowd < 1 ? 0.8 : 1)) || !!own?.always);
    content.shops.push({
      x, y: RAISED + rise, z, w: wide, h: ground, yaw: frame.yaw, kind, state: isDoor ? 'door' : open ? 'open' : 'shut', seed: rng(), tint: pick(look.shopTints),
    });
    if (back) recess(content, frame, s, wide, ground, back, site.tint, rise);
    if (isDoor) { doorLight(content, frame, s); continue; }
    if (shop === null) continue; // a shutter without a name
    const chain = own?.chains?.[shop % own.chains.length], dress = chain ? boxed(look, chain.sign) : colours(d, look, mood.signs.shopTubes ?? look.signs.shopTubes ?? 0.22, hue), lit = open || chance(0.35);
    const low = RAISED + Math.min(FASCIA.low, ground - FASCIA.height - 0.15), [fx, , fz] = frame.at(s, out + 0.14);
    const sign = { x: fx, y: low + FASCIA.height / 2, z: fz, w: wide - 0.12, h: FASCIA.height, d: 0.24, yaw: frame.yaw }, [gx, , gz] = frame.at(s, 0.9);
    hang({ ...sign, board: shopBoard(look, shop), ...pickOf(dress), over: false, cut: site.cut }, dress, { lit, kept: !!own?.always, strength: 0.8 * bright, glow: { x: gx, z: gz, wide: false } });
    if (open) {
      const [a, , c] = frame.at(s, 1.3);
      content.lights.push({ x: a, y: 1.5, z: c, colour: pick([0xfff0d2, 0xf2f8ff, 0xffe2b0]), power: (own?.power ?? mood.shopLight ?? 9) * bright, yaw: frame.yaw, wide: false });
      if (own) dressFront(content, d, own, frame, s, wide, sign.y + FASCIA.height / 2, chain);
    }
    if (!covered && !over && chance(look.awnings ?? 0.4)) awning(content, d, frame, s, wide, far);
  }
}
// A shop that stands back under the floors above: two cheeks, the beam over them, a ceiling and a step
function recess(content, frame, s, wide, ground, back, tint, rise) {
  const low = Math.min(FASCIA.low, ground - FASCIA.height - 0.15), put = (kind, colour, side, out, y, sx, sy, sz) => { const [x, , z] = frame.at(s + side, out); content.box(kind, colour, x, RAISED + y, z, sx, sy, sz, frame.yaw); };
  for (const side of [-1, 1]) put(KIND.concrete, tint, side * (wide / 2 - 0.07), -back / 2, ground / 2, 0.14, ground, back);
  put(KIND.concrete, tint, 0, -0.07, (low + ground) / 2, wide - 0.28, ground - low, 0.14);
  put(KIND.plain, 0x8a8782, 0, -back / 2 - 0.05, low + 0.03, wide - 0.28, 0.06, back - 0.1);
  put(KIND.concrete, 0x77756f, 0, -back / 2 - 0.15, (0.06 + rise - 1) / 2, wide - 0.02, 1.06 + rise, back + 0.3); // deep enough for a hill
}
// The way up to the floors above
function upstairs(content, { rng, pick }, frame, { s, wide }, ground, look) {
  const [x, , z] = frame.at(s, 0);
  content.shops.push({ x, y: RAISED, z, w: wide, h: ground, yaw: frame.yaw, kind: shopsOf(look)[0], state: 'door', seed: rng(), tint: pick(look.shopTints) });
  doorLight(content, frame, s);
}
function doorLight(content, frame, s) {
  const [x, y, z] = frame.at(s, 0.7, 2.9);
  content.lights.push({ x, y, z, colour: 0xdfffe8, power: 1.6, yaw: frame.yaw, wide: false });
}
const pickOf = ({ tubes, colours: list }) => ({ tubes, colours: list });

function canopy(content, { rng }, site, far, room) {
  const { frame, from, to, ground, tint } = site, reach = Math.min(far, 1.5 + rng() * 0.9), y = RAISED + ground, [x, , z] = frame.at((from + to) / 2, reach / 2);
  content.box(KIND.concrete, tint, x, y + 0.08, z, to - from, 0.22, reach, frame.yaw);
  room.claim([x, z], spanOf(frame, to - from, reach), y - 0.1, y + 0.2);
  if (room.strict) site.canopy = y + 0.2; // its top
  for (let s = from + 1.4; s < to - 0.8; s += 2.9) {
    const [a, , b] = frame.at(s, reach * 0.55);
    content.box(KIND.tube, 0xf4f8ff, a, y - 0.06, b, 1.2, 0.05, 0.07, frame.yaw);
  }
}

function awning(content, { pick, rng }, frame, s, w, room) {
  const reach = Math.min(room - 0.3, 1.2 + rng() * 0.7), slope = 0.32, [x, , z] = frame.at(s, 0.3 + Math.cos(slope) * reach / 2);
  content.box(KIND.canvas, pick([0x2f7d5a, 0xa8322a, 0x2d5f9c, 0xc9a13a, 0x7a7f84]), x, 2.95 + RAISED - Math.sin(slope) * reach / 2, z, w * 0.96, 0.04, reach, frame.yaw, slope);
}

function lobby(content, { rng }, site) {
  const { frame, from, to } = site, w = to - from, n = Math.max(1, Math.round(w / 9));
  for (let k = 0; k < n; k++) {
    const s = from + (k + 0.5) * w / n, [x, , z] = frame.at(s, 0), [a, , b] = frame.at(s, 2);
    content.shops.push({ x, y: RAISED, z, w: w / n, h: site.ground, yaw: frame.yaw, kind: 'lobby', state: 'open', seed: rng(), tint: 0x9aa0a4 });
    content.lights.push({ x: a, y: 3, z: b, colour: 0xffe9c8, power: 11, yaw: frame.yaw, wide: false });
  }
}

// ---- Sticking out ----

function blades(content, d, site, look, mood, taken, inset, halfRoad, room, boardFor, hue, hang, crowd) {
  const { rng, whole, chance } = d, { frame, from, to } = site, { signs } = look, crowded = crowd > 1, apart = crowded ? CLOSE : APART;
  const top = Math.min(site.top - 0.5, 27);
  const farthest = Math.min(inset + halfRoad * 0.94, inset + (signs.past ?? Infinity));
  for (let n = 0, count = Math.floor(whole(mood.signs.blades) * (to - from > 15 ? 2 : 1) * crowd + rng()); n < count; n++) {
    const tall = chance(mood.signs.tall ?? 0.5), about = from + 0.6 + rng() * (to - from - 1.2), found = boardFor(d, tall ? 'up' : 'across', site, frame.at(about, 0));
    if (!found) continue;
    const { board, aspect } = found;
    let w, h;
    if (tall && aspect < 1) { w = 1.05 + rng() * 0.75; h = w / aspect; if (h > top - 6) { h = top - 6; w = h * aspect; } } else {
      w = (2.2 + rng() * 4.2) * mood.signs.reach + 0.8; h = w / aspect; if (h > 3.6) { h = 3.6; w = h * aspect; }
    }
    if (h < 1) continue;
    for (let attempt = 0; attempt < (crowded ? 8 : 4); attempt++) {
      const s = Math.min(to - 0.6, Math.max(from + 0.6, about + (attempt ? (rng() - 0.5) * 8 : 0))), gap = site.over + 0.35 + rng() * 0.5 + (crowded ? rng() * Math.min(1, Math.max(0, 5 * mood.signs.reach + 0.8 - w)) : 0); // narrow ones may hang further out
      const near = gap, far = near + w, overRoad = far > inset;
      // Where the road is higher than the shop, the sign hangs higher too.
      const uphill = content.sloping && overRoad ? Math.max(0, ...[near, (near + far) / 2, far].map(o => { const [a, , b] = frame.at(s, o); return content.heightAt(a, b) - content.lift; })) * 1.1 : 0;
      const low = uphill + (overRoad ? signs.clearance : signs.overPavement + RAISED + (tall ? 0.9 : 1.6)), y = low + h / 2 + rng() * (crowded ? 1 : rng()) * Math.max(0, top - low - h);
      if (far > farthest || y + h / 2 > top + 1) { w = Math.max(0.8, Math.min(w * 0.8, farthest - near - 0.05)); h = w / aspect; continue; }
      const here = { s, near, far, low: content.lift + y - h / 2, high: content.lift + y + h / 2 };
      // Seen from down the street, signs may overlap; they only must not touch.
      if (taken.some(o => Math.abs(o.s - s) < apart && o.near < far + 0.3 && near < o.far + 0.3 && o.low < here.high + 0.4 && here.low < o.high + 0.4)) continue;
      const [x, , z] = frame.at(s, (near + far) / 2), lean = room.strict ? h * 0.02 : 0, half = Math.abs(Math.sin(frame.yaw)) > 0.5 ? [w / 2 + lean, 0.2] : [0.2, w / 2 + lean]; // it may hang askew
      if (room.hits([x, z], half, y - h / 2, y + h / 2)) continue;
      taken.push(here);
      room.claim([x, z], half, y - h / 2, y + h / 2);
      const dress = colours(d, look, mood.signs.neon, hue);
      const sign = { x, y, z, w, h, d: dress.tubes ? 0.22 : 0.34, yaw: frame.yaw + Math.PI / 2 };
      hang({ ...sign, board, ...pickOf(dress), ...wear(d, dress, { flat: false }), tilt: askew(d), over: overRoad }, dress);
      brackets(content, frame, s, near, far, y, h, site.over);
      break;
    }
  }
}

// The steel that holds a sign: two arms from the wall, and wires from above
function brackets(content, frame, s, near, far, y, h, from) {
  for (const up of [h / 2 + 0.08, -h / 2 - 0.05]) content.bar(KIND.metal, STEEL, frame.at(s, from, y + up), frame.at(s, far, y + up), 0.09);
  if (far - near < 1.6) return;
  const lift = Math.min(3, (far - near) * 0.6);
  for (const side of [-0.7, 0.7]) content.bar(KIND.metal, STEEL, frame.at(s + side, from, y + h / 2 + lift), frame.at(s, near + (far - near) * 0.8, y + h / 2 + 0.1), 0.035);
}

const blank = ({ pick }, look) => ({ board: `drawing/${pick(look.signs.drawings)}`, aspect: 1 });

// ---- Flat on the wall, and on the roof ----

function wallSigns(content, d, site, look, mood, boardFor, hue, hang, crowd, room) {
  const { rng, chance, pick } = d, { frame, from, to, out, bottom, top } = site, w = to - from;
  if (w > 3 && chance(mood.signs.wall * (0.35 + crowd * 0.55)) && top - bottom > 5) {
    const tall = !site.cut && chance(0.45), left = chance(0.5), { board, aspect } = boardFor(d, tall ? 'up' : 'across', site, frame.at(tall ? (left ? from + 1.2 : to - 1.2) : (from + to) / 2, 0)) ?? blank(d, look);
    const high = Math.min(tall ? top - bottom - 1.5 : 3.2, (tall ? 1.3 + rng() * 0.9 : Math.min(w * 0.86, 4 + rng() * 6) * Math.min(1, mood.signs.reach + 0.35)) / aspect), wide = high * aspect;
    const y = bottom + 0.7 + high / 2 + (chance(0.3) ? 3.2 : 0), reach = site.cages > 0 || site.units > 0.3 ? 1.05 : 0.45;
    const ends = [from + wide / 2 + 0.3, to - wide / 2 - 0.3], places = tall ? (left ? ends : ends.reverse()) : [(from + to) / 2], half = spanOf(frame, wide + 0.1, 0.35);
    const free = p => { const [x, , z] = frame.at(p, out + reach); return !room.hits([x, z], half, y - high / 2, y + high / 2); }, s = room.strict ? places.find(p => Math.abs(p - places[0]) < 3.5 && free(p)) : places[0]; // not far off, where the same words may be up
    if (s !== undefined && y + high / 2 < top) {
      const dress = colours(d, look, mood.signs.neon + 0.15), [x, , z] = frame.at(s, out + reach);
      const sign = { x, y, z, w: wide, h: high, d: 0.25, yaw: frame.yaw, cut: site.cut }, [a, , b] = frame.at(s, out + reach + 0.6);
      room.claim([x, z], half, y - high / 2, y + high / 2);
      hang({ ...sign, board, ...pickOf(dress), ...wear(d, dress), over: false }, dress, { glow: { x: a, z: b, share: 0.9 } });
      for (const side of [-0.35, 0.35]) content.bar(KIND.metal, STEEL, frame.at(s + side * wide, out, y), frame.at(s + side * wide, out + reach, y), 0.07);
    }
  }
  if (w > 7 && top < 45 && chance(mood.signs.roof)) {
    const { board, aspect } = boardFor(d, 'across', site, frame.at((from + to) / 2, 0)) ?? blank(d, look), high = Math.min(5, Math.min(w * 0.85, 13) / aspect), wide = high * aspect, y = top + 1.4 + high / 2, dress = colours(d, look, 0.8);
    const [x, , z] = frame.at((from + to) / 2, out - 0.8), sign = { x, y, z, w: wide, h: high, d: 0.3, yaw: frame.yaw };
    hang({ ...sign, board, ...pickOf(dress), ...wear(d, dress), cut: site.cut, over: false }, dress, { lamps: 1.15 });
    for (let k = 0; k <= 4; k++) {
      const s = (from + to) / 2 + (k / 4 - 0.5) * wide * 0.94;
      content.bar(KIND.metal, STEEL, frame.at(s, out - 1, top), frame.at(s, out - 1, y + high / 2), 0.11);
      content.bar(KIND.metal, STEEL, frame.at(s, out - 3.2, top), frame.at(s, out - 1, y + high * 0.3), 0.09);
    }
  }
}
