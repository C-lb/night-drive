// What hangs on the front of an open shop, by its kind. look.fronts[kind] is
//   {always, power, lanterns: [colours], cloth: [colours],
//    chains: [{stripes: [two or three colours], sign: [face, letters, frame, light]}, …]}
// Every name belongs to one of the chains, and looks the same wherever it is.

import { KIND } from './content.js';
import { RAISED } from './streets.js';

const HEAD = 2.5; // metres above the pavement, where cloth and lanterns hang from

// How a ground floor is shared out, for looks with `frontage: {door, unit}` in metres: the way
// up to the floors above, a wall with machines that sell drinks, what is behind outside stairs,
// and shops in the rest. A front hidden behind a railway gets no machines. Returns {from, to, fronts, door, machines, stairs}; the last three are
// {s, wide}, or missing.
export function layoutOf({ rng, chance, whole }, site, look, mood) {
  const { door: doorway, unit } = look.frontage, layout = { ...site }, { stairs } = site;
  let { from, to } = site;
  const take = (wide, end) => { const s = end ? to - wide / 2 : from + wide / 2; if (end) to -= wide; else from += wide; return { s, wide }; };
  layout.door = layout.machines = layout.stairs = undefined;
  if (stairs) layout.stairs = take((stairs.end ? to - stairs.from : stairs.to - from) + 0.1, stairs.end);
  const end = stairs ? !stairs.end : rng() < 0.5, home = site.home;
  if (!site.cut && !site.arch) {
    if (!stairs && !home && !site.corner && to - from > doorway + 2.6) layout.door = take(doorway, end);
    const count = chance(mood.clutter?.machines ?? 0) && !site.hidden ? Math.min(whole([1, 3]), Math.floor((to - from - 3) / 1.06)) : 0;
    if (count > 0) layout.machines = { ...take(count * 1.06 + 0.3, !end), count };
  }
  return Object.assign(layout, { from, to, fronts: Math.max(1, Math.round((to - from) / (unit * (0.85 + rng() * 0.3)))) });
}

// Metres of wall between the edge of a front and the door that shopMaterial.js draws on it.
// The door of a house is on the one side or the other.
export const besideDoor = ({ state, w }) => (state === 'door' ? w / 2 - 0.62 : state === 'home' ? w * 0.24 - 0.54 : w / 2);

// Whether a box by the wall is in front of the door that leads upstairs
export const atDoor = (shops, { x, z, sx, sz }) => shops.some(q => {
  if (q.state !== 'door' || Math.abs(q.x - x) + Math.abs(q.z - z) > 6) return false;
  const side = (x - q.x) * Math.cos(q.yaw) - (z - q.z) * Math.sin(q.yaw), out = (x - q.x) * Math.sin(q.yaw) + (z - q.z) * Math.cos(q.yaw);
  return out > 0 && out < 1.2 && Math.abs(side) < 0.62 + Math.hypot(sx, sz) / 2;
});

export function dressFront(content, { rng, pick }, { lanterns, cloth }, frame, s, wide, top, chain) {
  const put = (kind, colour, side, out, y, sx, sy, sz) => { const [x, , z] = frame.at(s + side, out); content.box(kind, colour, x, RAISED + y, z, sx, sy, sz, frame.yaw); };
  if (cloth) {
    const w = Math.min(wide * 0.62, 2.6);
    put(KIND.noren, pick(cloth), 0, 0.2, HEAD - 0.36, w, 0.72, 0.03);
    put(KIND.metal, 0x6a5238, 0, 0.2, HEAD + 0.02, w + 0.3, 0.04, 0.04);
  }
  if (lanterns) {
    const colour = pick(lanterns), row = rng() < 0.45, count = row ? Math.floor((wide - 0.6) / 0.52) : 1, y = row ? 2.72 : 2.02, side = rng() < 0.5 ? -1 : 1;
    for (let n = 0; n < count; n++) lantern(content, frame, row ? s + (n - (count - 1) / 2) * 0.52 : s + side * (wide / 2 - 0.42), 0.46, RAISED + y, row ? 0.8 : 1.25, colour);
    const [x, , z] = frame.at(row ? s : s + side * (wide / 2 - 0.42), 0.8);
    content.lights.push({ x, y: y - 0.2, z, colour: 0xff5a26, power: row ? 5 : 3.4, yaw: frame.yaw, wide: true });
  }
  if (chain) {
    const each = 0.13;
    chain.stripes.forEach((colour, n) => put(KIND.glow, colour, 0, 0.17, top - RAISED + 0.03 + (n + 0.5) * each, wide, each, 0.3));
  }
}

// A paper lantern: three rings between two dark caps
export function lantern(content, frame, s, out, y, size, colour) {
  const [x, , z] = frame.at(s, out), put = (kind, tint, up, w, h) => content.box(kind, tint, x, y + up * size, z, w * size, h * size, w * size, frame.yaw);
  // Two boxes across each other make eight sides.
  const ring = (up, w, h) => { for (const turn of [0, Math.PI / 4]) content.box(KIND.lantern, colour, x, y + up * size, z, w * size, h * size, w * size, frame.yaw + turn); };
  ring(0, 0.34, 0.26);
  for (const side of [-1, 1]) { ring(side * 0.17, 0.28, 0.1); put(KIND.dark, 0x15110e, side * 0.25, 0.2, 0.05); }
}
