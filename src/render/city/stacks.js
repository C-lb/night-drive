// Signs that go up a narrow building: one for each floor's tenant, one above the other at
// the edge of its front. And big screens on the walls of bigger ones.

import { KIND } from './content.js';
import { TENANT } from './signBoards.js';
import { colours, FASCIA, spanOf } from './signs.js';
import { RAISED } from './streets.js';
import { screenLife, TILT } from './signLife.js';

const STEEL = 0x3c3e40, GAP = 0.05;

// How the plate of one floor hangs in its place of `w` by `h`: {size, aside, up, tilt}, or null
// if it has come down. A loose one has lost a bolt: it hangs from one upper corner, and its
// other end sags as far as there is room.
function plateIn({ rng, chance }, { small, least, gone, loose }, w, h) {
  if (chance(gone)) return null;
  const size = chance(small) ? least + rng() * (0.98 - least) : 1, spare = 1 - size, aside = (rng() - 0.5) * w * spare, up = (rng() - 0.5) * h * spare * 0.7;
  if (!chance(loose)) return { size, aside, up, tilt: 0 };
  const room = Math.min(8, Math.floor((h * spare / 2 + up + GAP / 2) / (w * size * TILT))), steps = room < 1 ? 0 : Math.ceil(rng() ** 1.4 * room);
  return { size, aside, up: up - steps * TILT * w * size / 2, tilt: chance(0.5) ? steps : -steps };
}

// look.signs.stack: {width, most, plates}. Returns what it leaves of the front, as {from, to}.
// mood.signs.stack is the share of fronts that have one.
export function stack(content, d, site, look, mood, taken, room, words, hue, hang, crowd) {
  const { rng, chance, between, whole } = d, { frame, from, to, over, stairs } = site, rule = look.signs.stack;
  if (!chance((mood.signs.stack ?? 0) * (crowd === 0 ? 0.25 : crowd < 1 ? 0.9 : 1)) || to - from < 3) return null;
  const right = stairs ? !stairs.end : chance(0.5), near = over + 0.14, long = Math.abs(Math.sin(frame.yaw)) > 0.5, base = Math.max(look.signs.overPavement + RAISED + 0.75, (site.canopy || 0) + 0.1, room.strict ? FASCIA.low + FASCIA.height + RAISED + 0.45 : 0);
  // Beside poles there is only room for a narrow one, and with `strict` it may go to the other end.
  const inTheWay = (w, s) => { const [x, , z] = frame.at(s, near + w / 2), half = long ? [w / 2, 0.2] : [0.2, w / 2]; return room.hits([x, z], half, base, site.top + 0.6); };
  const any = between(rule.width), ends = [to - 0.35, from + 0.35], tried = (right ? ends : ends.reverse()).slice(0, room.strict && !stairs ? 2 : 1).flatMap(s => [[any, s], [rule.width[0], s]]);
  const [w, s] = tried.find(([w, s]) => !inTheWay(w, s) && !(room.strict && taken.some(o => Math.abs(o.s - s) < 1.1 && o.near < near + w + 0.2 && o.low < content.lift + site.top + 0.6 && content.lift + base < o.high))) ?? [];
  if (!w) return null;
  const h = w / TENANT, far = near + w;
  const low = base, floors = Math.floor((site.top + 0.6 - low) / (h + GAP)), count = Math.min(rule.most, floors, whole([Math.min(4, floors), rule.most]));
  if (count < 2) return null;
  const high = low + count * (h + GAP), [x, , z] = frame.at(s, near + w / 2);
  if (taken.some(o => Math.abs(o.s - s) < 1.1 && o.near < far + 0.2 && o.low < content.lift + high && content.lift + low < o.high)) return null;
  taken.push({ s, near, far, low: content.lift + low, high: content.lift + high });
  room.claim([x, z], long ? [w / 2, 0.2] : [0.2, w / 2], low, high);
  const yaw = frame.yaw + Math.PI / 2, [px, , pz] = frame.at(s, 0);
  for (let k = 0; k < count; k++) {
    const y = low + (k + 0.5) * (h + GAP), board = words('tenant', site, px, pz), dress = colours(d, look, mood.signs.stackTubes ?? rule.tubes ?? 0.1, hue), sign = { x, y, z, w, h, d: 0.26, yaw };
    const plate = rule.plates ? plateIn(d, rule.plates, w, h) : { size: 1, aside: 0, up: 0, tilt: 0 };
    // What a plate that doesn't fill its place is held by, or was
    if (!plate || plate.size < 0.92) content.box(KIND.metal, STEEL, x, y, z, 0.05, 0.06, w, frame.yaw);
    if (!plate) continue;
    // A floor to let has a bare panel.
    if (board === null) { content.box(KIND.enamel, 0xb9bcbb, x, y, z, w, h, 0.24, yaw); continue; }
    if (rule.plates) { const [px, , pz] = frame.at(s, near + w / 2 + plate.aside); Object.assign(sign, { x: px, y: y + plate.up, z: pz, w: w * plate.size, h: h * plate.size, tilt: plate.tilt }); }
    hang({ ...sign, board, tubes: dress.tubes, colours: dress.colours, frame: 'plain', wear: rng() ** 3 * 0.9, over: far > 2.2 }, dress, { stack: `${px.toFixed(1)}/${pz.toFixed(1)}`, stacked: `${px.toFixed(1)}/${pz.toFixed(1)}/${Math.floor(k / 3)}` });
  }
  // The steel it hangs on
  for (const out of [near - 0.03, far + 0.03]) { const [a, , b] = frame.at(s, out); content.box(KIND.metal, STEEL, a, (low + high) / 2, b, 0.06, high - low + 0.1, 0.3, yaw - Math.PI / 2); }
  for (let y = low; y <= high + 0.1; y += (high - low) / 2) content.bar(KIND.metal, STEEL, frame.at(s, over - 0.05, y), frame.at(s, near + 0.1, y), 0.1);
  return s > (from + to) / 2 ? { from, to: s - 0.3 } : { from: s + 0.3, to };
}

// The two colours of a screen's pictures, as `screen` in boxExtras.js has them from the colour of its box
const hexOf = c => c.reduce((n, v) => n * 256 + Math.round(255 * (v / Math.max(...c)) ** (1 / 2.2)), 0);
export function screenColours(seed) {
  const [x, y] = [16, 8].map(n => ((seed >> n & 255) / 255) ** 2.2), one = (a, b, v) => (v < 0.5 ? a : b);
  return [one([0.02, 0.12, 0.5], [0.75, 0.06, 0.32], x), one([0.05, 0.75, 0.8], [1, 0.62, 0.14], y)].map(hexOf);
}

// look.screens: {on: [building types], cut, flat, power}, how often on a cut corner and on a front.
// Returns whether the front has one.
export function screensOn(content, { rng, chance }, site, look, mood, room) {
  const rule = look.screens, { frame, from, to, out, bottom, top, cut, type } = site, w = to - from;
  if (!mood.screens || !rule.on.includes(type) || w < 4 || top - bottom < 9 || !chance((cut ? rule.cut : rule.flat) * mood.screens)) return false;
  const wide = Math.min(w - 0.9, cut ? 11 : 9 + rng() * 5), high = Math.min(top - bottom - 2.5, wide * (cut ? 0.7 + rng() * 0.45 : 0.56)), y = bottom + 1.6 + high / 2 + rng() * Math.min(5, Math.max(0, top - bottom - high - 3)), s = (from + to) / 2;
  const put = (kind, colour, reach, sx, sy, sz) => { const [x, , z] = frame.at(s, out + reach); content.box(kind, colour, x, y, z, sx, sy, sz, frame.yaw); };
  const [px, , pz] = frame.at(s, out + 0.25), place = [[px, pz], spanOf(frame, wide + 0.5, 0.6), y - high / 2 - 0.25, y + high / 2 + 0.25];
  if (room.hits(...place)) return false; // a sign of the next house is in the way
  put(KIND.dark, 0x14161a, 0.16, wide + 0.5, high + 0.5, 0.3);
  // The last two digits of its colour say what it is doing.
  const { byte, power, plain } = screenLife({ rng }, look.signs.life.screens), seed = Math.floor(rng() * 0xffff) * 256 + byte, thrown = screenColours(seed);
  put(KIND.screen, seed, 0.33, wide, high, 0.1);
  room.claim(...place);
  if (power) for (const [n, side] of [-0.28, 0.28].entries()) { const [x, , z] = frame.at(s + side * wide, out + 1.4); content.lights.push({ x, y: y - high * 0.25, z, colour: thrown[plain ? 0 : n], power: Math.sqrt(wide * high) * (rule.power ?? 3) * power, yaw: frame.yaw, wide: false }); }
  return true;
}
