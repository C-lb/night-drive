// Shop fronts and signs, and the light they throw.
//
// Signs that stick out from a wall share one record of what is taken on their side of the
// street, so that no two run into each other. Over the road they keep above
// look.signs.clearance, and never reach past the middle, where those opposite begin.

import { KIND } from './content.js';
import { diceFor } from './dice.js';
import { takenOverhead } from './overhead.js';
import { aspectOf } from './signBoards.js';
import { RAISED } from './streets.js';
import { createWordings, saysOf } from './wordings.js';

const STEEL = 0x3c3e40;
const APART = 1.1; // metres between two signs along the street
export const FASCIA = { low: 3.05, height: 0.95 };

// `halfRoads` is half the width of the street on each side of the block.
export function* buildSigns(plan, i, j, look, content, sites, halfRoads, insets) {
  const mood = look.districts[plan.block(i, j).district], taken = { '+z': [], '-z': [], '+x': [], '-x': [] };
  const blocked = takenOverhead(plan, i, j, look, content.heightAt);
  const { boards, shops, drawings } = look.signs, numbered = shape => boards.flatMap((b, n) => (b.shape === shape ? [{ n, says: saysOf(b) }] : []));
  const wordings = createWordings(plan, i, j, [{ name: 'shop', corners: true, boards: shops.map((b, n) => ({ n, says: saysOf(b) })) }, { name: 'across', corners: true, boards: numbered('across') }, { name: 'up', boards: numbered('up') }]);
  const words = (name, site, x, z) => (site.cut ? wordings.corner(name, site.sides) : wordings.along(name, site.side, x, z));
  // A board for a place: {board, aspect}, with a drawing on it if all the words are taken
  const boardFor = ({ pick, chance }, shape, site, [x, , z]) => {
    const n = words(shape, site, x, z);
    if (n === null && chance(0.6)) return null;
    return n === null ? { board: `drawing/${pick(drawings)}`, aspect: 1 } : { board: n, aspect: aspectOf(boards[n]) };
  };
  for (const [n, site] of sites.entries()) {
    const d = diceFor(plan, `signs/${i}/${j}/${n}`);
    content.lifted(site.lift ?? 0, () => {
      if (site.lobby) lobby(content, d, site);
      else shopFronts(content, d, site, look, mood, words);
      if (site.side) blades(content, d, site, look, mood, taken[site.side], insets[site.side], halfRoads[site.side], blocked, boardFor);
      wallSigns(content, d, site, look, mood, boardFor);
    });
    yield;
  }
}

// Boards are numbered as in atlas order: `boards`, then `shops`, then street names.
export const shopBoard = (look, n) => look.signs.boards.length + n;
export const streetBoard = (look, n) => look.signs.boards.length + look.signs.shops.length + n;

function colours({ pick, chance }, look, share) {
  const tubes = chance(share), { signs } = look;
  if (!tubes) {
    const [panel, a, b, glow = panel] = pick(signs.boxes);
    return { tubes, colours: [a, b, panel], glow, power: signs.boxPower };
  }
  const [a, b] = pick(signs.neon);
  return { tubes, colours: [a, b, pick([0x16100f, 0x0d1418, 0x1c1310, 0x101812])], glow: a, second: b, power: signs.tubePower };
}

function shine(content, sign, dress, { wide = true, yaw = sign.yaw, strength = 1 } = {}) {
  const power = Math.sqrt(sign.w * sign.h) * (dress.tubes ? 4.4 : 4.6) * strength;
  content.lights.push({ x: sign.x, y: sign.y, z: sign.z, colour: dress.glow, power, yaw, wide });
  if (dress.second !== undefined && dress.second !== dress.glow) content.lights.push({ x: sign.x, y: sign.y - sign.h * 0.3, z: sign.z, colour: dress.second, power: power * 0.4, yaw, wide });
}

// What the edge of a sign is like, and how old it looks, from 0 to 1
export const FRAMES = ['plain', 'open', 'round', 'bulbs'];
// Open ones have no back, so other signs would show between the letters of one that hangs
// out over the street: only those flat on a wall or a roof are open.
const wear = ({ rng }, { tubes }, { flat = true } = {}) => {
  const k = rng(), frame = tubes ? (k < 0.42 ? 'plain' : k < 0.72 ? (flat ? 'open' : k < 0.58 ? 'plain' : 'round') : k < 0.86 ? 'round' : 'bulbs') : k < 0.55 ? 'plain' : k < 0.85 ? 'round' : 'bulbs';
  return { frame, wear: rng() ** 1.7 };
};

const flicker = ({ rng }) => (rng() < 0.05 ? 0.3 + rng() * 0.7 : 0);

// ---- At street level ----

function shopFronts(content, d, site, look, mood, words) {
  const { rng, chance, pick } = d, { frame, from, to, over } = site, w = to - from;
  const { strength: bright = 1 } = mood.signs, ground = site.ground, out = 0; // under an arcade the shops stay back
  const units = Math.max(1, Math.round(w / (3.8 + rng() * 1.4))), wide = w / units;
  const door = site.cut || units < 2 ? -1 : rng() < 0.5 ? 0 : units - 1; // the way up to the flats
  const covered = !over && chance(site.canopyShare);
  if (covered) canopy(content, d, site);
  for (let n = 0; n < units; n++) {
    const s = from + (n + 0.5) * wide, [x, , z] = frame.at(s, out), isDoor = n === door;
    const shop = isDoor ? null : words('shop', site, x, z), open = shop !== null && chance(mood.open), { kind } = look.signs.shops[shop ?? 0];
    content.shops.push({
      x, y: RAISED, z, w: wide, h: ground, yaw: frame.yaw, kind, state: isDoor ? 'door' : open ? 'open' : 'shut', seed: rng(), tint: pick(look.shopTints),
    });
    if (isDoor) {
      const [a, b, c] = frame.at(s, 0.7, 2.9);
      content.lights.push({ x: a, y: b, z: c, colour: 0xdfffe8, power: 1.6, yaw: frame.yaw, wide: false });
      continue;
    }
    if (shop === null) continue; // a shutter without a name
    const dress = colours(d, look, 0.22), lit = open || chance(0.35);
    const low = RAISED + Math.min(FASCIA.low, ground - FASCIA.height - 0.15), [fx, , fz] = frame.at(s, out + 0.14);
    const sign = { x: fx, y: low + FASCIA.height / 2, z: fz, w: wide - 0.12, h: FASCIA.height, d: 0.24, yaw: frame.yaw };
    content.signs.push({ ...sign, board: shopBoard(look, shop), ...pickOf(dress), power: lit ? dress.power * 0.8 * bright : 0.06, flicker: flicker(d), over: false, cut: site.cut });
    if (lit) shine(content, { ...sign, x: frame.at(s, 0.9)[0], z: frame.at(s, 0.9)[2] }, dress, { wide: false, strength: 0.8 * bright });
    if (open) {
      const [a, , c] = frame.at(s, 1.3);
      content.lights.push({ x: a, y: 1.5, z: c, colour: pick([0xfff0d2, 0xf2f8ff, 0xffe2b0]), power: 9 * bright, yaw: frame.yaw, wide: false });
    }
    if (!covered && !over && chance(0.4)) awning(content, d, frame, s, wide);
  }
}
const pickOf = ({ tubes, colours: list }) => ({ tubes, colours: list });

function canopy(content, { rng }, { frame, from, to, ground, tint }) {
  const reach = 1.5 + rng() * 0.9, y = RAISED + ground, [x, , z] = frame.at((from + to) / 2, reach / 2);
  content.box(KIND.concrete, tint, x, y + 0.08, z, to - from, 0.22, reach, frame.yaw);
  for (let s = from + 1.4; s < to - 0.8; s += 2.9) {
    const [a, , b] = frame.at(s, reach * 0.55);
    content.box(KIND.tube, 0xf4f8ff, a, y - 0.06, b, 1.2, 0.05, 0.07, frame.yaw);
  }
}

function awning(content, { pick, rng }, frame, s, w) {
  const reach = 1.2 + rng() * 0.7, slope = 0.32, [x, , z] = frame.at(s, 0.3 + Math.cos(slope) * reach / 2);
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

function blades(content, d, site, look, mood, taken, inset, halfRoad, blocked, boardFor) {
  const { rng, whole, chance } = d, { frame, from, to } = site, { signs } = look, { strength: bright = 1 } = mood.signs;
  const top = Math.min(site.top - 0.5, 27);
  const farthest = inset + halfRoad * 0.94;
  for (let n = 0, count = whole(mood.signs.blades) * (to - from > 15 ? 2 : 1); n < count; n++) {
    const tall = chance(0.5), about = from + 0.6 + rng() * (to - from - 1.2), found = boardFor(d, tall ? 'up' : 'across', site, frame.at(about, 0));
    if (!found) continue;
    const { board, aspect } = found;
    let w, h;
    if (tall && aspect < 1) { w = 1.05 + rng() * 0.75; h = w / aspect; if (h > top - 6) { h = top - 6; w = h * aspect; } } else {
      w = (2.2 + rng() * 4.2) * mood.signs.reach + 0.8; h = w / aspect; if (h > 3.6) { h = 3.6; w = h * aspect; }
    }
    if (h < 1) continue;
    for (let attempt = 0; attempt < 4; attempt++) {
      const s = Math.min(to - 0.6, Math.max(from + 0.6, about + (attempt ? (rng() - 0.5) * 8 : 0))), gap = site.over + 0.35 + rng() * 0.5;
      const near = gap, far = near + w, overRoad = far > inset;
      // Where the road is higher than the shop, the sign hangs higher too.
      const uphill = content.sloping && overRoad ? Math.max(0, ...[near, (near + far) / 2, far].map(o => { const [a, , b] = frame.at(s, o); return content.heightAt(a, b) - content.lift; })) * 1.1 : 0;
      const low = uphill + (overRoad ? signs.clearance : signs.overPavement + RAISED + (tall ? 0.9 : 1.6)), y = low + h / 2 + rng() * rng() * Math.max(0, top - low - h);
      if (far > farthest || y + h / 2 > top + 1) { w = Math.max(0.8, Math.min(w * 0.8, farthest - near - 0.05)); h = w / aspect; continue; }
      const here = { s, near, far, low: content.lift + y - h / 2, high: content.lift + y + h / 2 };
      // Seen from down the street, signs may overlap; they only must not touch.
      if (taken.some(o => Math.abs(o.s - s) < APART && o.near < far + 0.3 && near < o.far + 0.3 && o.low < here.high + 0.4 && here.low < o.high + 0.4)) continue;
      const [x, , z] = frame.at(s, (near + far) / 2), long = Math.abs(Math.sin(frame.yaw)) > 0.5; // reaching out along X
      const rx = long ? w / 2 : 0.2, rz = long ? 0.2 : w / 2;
      if (blocked.some(o => x + rx > o.x0 && x - rx < o.x1 && z + rz > o.z0 && z - rz < o.z1 && here.high > o.y0 && here.low < o.y1)) continue;
      taken.push(here);
      const dress = colours(d, look, mood.signs.neon);
      const sign = { x, y, z, w, h, d: dress.tubes ? 0.22 : 0.34, yaw: frame.yaw + Math.PI / 2 };
      content.signs.push({ ...sign, board, ...pickOf(dress), ...wear(d, dress, { flat: false }), power: dress.power * bright, flicker: flicker(d), over: overRoad });
      shine(content, sign, dress, { strength: bright });
      hang(content, frame, s, near, far, y, h, site.over);
      break;
    }
  }
}

// The steel that holds a sign: two arms from the wall, and wires from above
function hang(content, frame, s, near, far, y, h, from) {
  for (const up of [h / 2 + 0.08, -h / 2 - 0.05]) content.bar(KIND.metal, STEEL, frame.at(s, from, y + up), frame.at(s, far, y + up), 0.09);
  if (far - near < 1.6) return;
  const lift = Math.min(3, (far - near) * 0.6);
  for (const side of [-0.7, 0.7]) content.bar(KIND.metal, STEEL, frame.at(s + side, from, y + h / 2 + lift), frame.at(s, near + (far - near) * 0.8, y + h / 2 + 0.1), 0.035);
}

const blank = ({ pick }, look) => ({ board: `drawing/${pick(look.signs.drawings)}`, aspect: 1 });

// ---- Flat on the wall, and on the roof ----

function wallSigns(content, d, site, look, mood, boardFor) {
  const { rng, chance, pick } = d, { frame, from, to, out, bottom, top } = site, w = to - from, { strength: bright = 1 } = mood.signs;
  if (w > 3 && chance(mood.signs.wall) && top - bottom > 5) {
    const tall = !site.cut && chance(0.45), left = chance(0.5), { board, aspect } = boardFor(d, tall ? 'up' : 'across', site, frame.at(tall ? (left ? from + 1.2 : to - 1.2) : (from + to) / 2, 0)) ?? blank(d, look);
    const high = Math.min(tall ? top - bottom - 1.5 : 3.2, (tall ? 1.3 + rng() * 0.9 : Math.min(w * 0.86, 4 + rng() * 6) * Math.min(1, mood.signs.reach + 0.35)) / aspect), wide = high * aspect;
    const s = tall ? (left ? from + wide / 2 + 0.3 : to - wide / 2 - 0.3) : (from + to) / 2, y = bottom + 0.7 + high / 2 + (chance(0.3) ? 3.2 : 0);
    if (y + high / 2 < top) {
      const reach = site.cages > 0 || site.units > 0.3 ? 1.05 : 0.45, dress = colours(d, look, mood.signs.neon + 0.15), [x, , z] = frame.at(s, out + reach);
      const sign = { x, y, z, w: wide, h: high, d: 0.25, yaw: frame.yaw, cut: site.cut };
      content.signs.push({ ...sign, board, ...pickOf(dress), ...wear(d, dress), power: dress.power * bright, flicker: flicker(d), over: false });
      const [a, , b] = frame.at(s, out + reach + 0.6);
      shine(content, { ...sign, x: a, z: b }, dress, { strength: 0.9 * bright });
      for (const side of [-0.35, 0.35]) content.bar(KIND.metal, STEEL, frame.at(s + side * wide, out, y), frame.at(s + side * wide, out + reach, y), 0.07);
    }
  }
  if (w > 7 && top < 45 && chance(mood.signs.roof)) {
    const { board, aspect } = boardFor(d, 'across', site, frame.at((from + to) / 2, 0)) ?? blank(d, look), high = Math.min(5, Math.min(w * 0.85, 13) / aspect), wide = high * aspect, y = top + 1.4 + high / 2, dress = colours(d, look, 0.8);
    const [x, , z] = frame.at((from + to) / 2, out - 0.8), sign = { x, y, z, w: wide, h: high, d: 0.3, yaw: frame.yaw };
    content.signs.push({ ...sign, board, ...pickOf(dress), ...wear(d, dress), cut: site.cut, power: dress.power * 1.15 * bright, flicker: flicker(d), over: false });
    shine(content, sign, dress, { strength: bright });
    for (let k = 0; k <= 4; k++) {
      const s = (from + to) / 2 + (k / 4 - 0.5) * wide * 0.94;
      content.bar(KIND.metal, STEEL, frame.at(s, out - 1, top), frame.at(s, out - 1, y + high / 2), 0.11);
      content.bar(KIND.metal, STEEL, frame.at(s, out - 3.2, top), frame.at(s, out - 1, y + high * 0.3), 0.09);
    }
  }
}
