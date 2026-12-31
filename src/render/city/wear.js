// What a front has besides its windows: piers and bands that stand out from the wall,
// balconies with fronts of their own, ducts, wiring, hoods over windows and rails on the roof.
//
// Each is a share from 0 to 1 in a building type (looks/): `piers`, `balconies`, `ducts`,
// `wiring`, `hoods`, `changed` (of the bays), `railed`, and `fins` if a front has them, and `attic` for a top floor that stands back.
// All of it is over the ground floor, so it is in nobody's way.

import { KIND } from './content.js';
import { TILT } from './signLife.js';

const HIGH = 14; // floors that anybody looks at from the road

// The front `span` is as in buildings.js. Returns its boxes in lists of
// what goes together, for makeWay().
export function wear(content, { rng, between, chance, pick }, span, kind) {
  const { frame, from, to, out, bottom, top, floor, bay, tint, cut } = span, w = to - from, floors = Math.round((top - bottom) / floor), bays = Math.max(1, Math.round(w / bay)), step = w / bays, relief = [];
  let group = null;
  const put = (type, colour, s, reach, y, sx, sy, sz, pitch = 0) => {
    const [x, , z] = frame.at(s, out + reach);
    content.box(type, colour, x, y, z, sx, sy, sz, frame.yaw, pitch);
    const box = content.boxes.at(-1);
    if (group) group.push(box); else relief.push([box]);
  };
  const mid = (from + to) / 2, darker = shade(tint, 0.72 + rng() * 0.2), paler = shade(tint, 1.06);

  // A band over the shops and one under the roof, with a drip of shadow below each
  const deep = 0.14 + rng() * 0.2;
  put(KIND.concrete, darker, mid, deep / 2, bottom + 0.1, w, 0.34, deep);
  if (top - bottom > 5) { put(KIND.concrete, paler, mid, deep * 0.4, top - 0.2, w, 0.26, deep * 0.8); }

  if (kind.piers && (cut || chance(kind.piers))) {
    const wide = 0.16 + rng() * 0.26, reach = 0.1 + rng() * 0.16, every = bays > 8 ? 2 : 1;
    for (let n = 0; n <= bays; n += every) put(KIND.concrete, darker, Math.min(to - wide / 2, Math.max(from + wide / 2, from + n * step)), reach / 2, (bottom + top) / 2, wide, top - bottom, reach);
  }

  if (kind.balconies && chance(kind.balconies)) {
    const reach = span.ledge[1], solid = rng() < 0.55, colour = solid ? paler : pick([0x8b9190, 0x5f6668, 0xb9bdba]), high = Math.min(floors, HIGH);
    for (let f = 0; f < high; f++) {
      const y = bottom + f * floor;
      put(KIND.concrete, tint, mid, reach / 2, y, w - 0.04, 0.16, reach);
      if (solid) put(KIND.concrete, colour, mid, reach - 0.05, y + 0.55, w - 0.04, 1, 0.09);
      else { put(KIND.metal, colour, mid, reach - 0.04, y + 1.08, w - 0.04, 0.06, 0.06); put(KIND.metal, colour, mid, reach - 0.04, y + 0.2, w - 0.04, 0.04, 0.04); for (let s = from + 0.1; f < 3 && s < to; s += 0.44) put(KIND.metal, colour, s, reach - 0.04, y + 0.62, 0.03, 0.9, 0.03); }
      for (let n = 0; n <= bays; n += 2) put(KIND.enamel, 0xa9adab, Math.min(to - 0.05, Math.max(from + 0.05, from + n * step)), reach / 2, y + floor * 0.45, 0.05, floor * 0.82, reach - 0.1);
      for (let n = 0; n < bays && f < 8; n++) if (rng() < 0.2) put(pick([KIND.cloth, KIND.cloth, KIND.unit]), pick([0xc9cdd2, 0x8a3b3b, 0x3d5f8a, 0xc7b27c, 0xb8bab4]), from + (n + 0.3 + rng() * 0.4) * step, reach * 0.55, y + 0.95 + rng() * 0.3, 0.7, 0.62, 0.08 + 0.2 * rng());
    }
  }

  if (kind.hoods) {
    const colour = pick([0x6f7a78, 0x7c5a48, 0x4c5a62, 0x8a8478]), high = Math.min(floors, 9);
    for (let f = 0; f < high; f++) for (let n = 0; n < bays; n++) if (rng() < kind.hoods) put(KIND.ridged, colour, from + (n + 0.5) * step, 0.2, bottom + f * floor + floor * 0.83, step * 0.86, 0.05, 0.46, 0.3);
  }

  // Bays that somebody has changed: louvres, plates, a compressor on its bracket with a pipe down, a box of flowers
  if (kind.changed) for (let f = 0; f < Math.min(floors, 9); f++) {
    const y = bottom + f * floor;
    for (let n = 0; n < bays; n++) {
      if (rng() >= kind.changed) continue;
      const s = from + (n + 0.5) * step, what = rng();
      relief.push(group = []);
      if (what < 0.24) { put(KIND.ridged, pick([0x7f8788, 0x6a6f70, 0x9a9488]), s, 0.05, y + floor * 0.55, step * 0.7, floor * 0.5, 0.1); }
      else if (what < 0.38) put(KIND.enamel, pick([0x8f8a7e, 0x59666e, 0x7b4f42, 0xa9a698]), s, 0.04, y + floor * 0.55, step * 0.72, floor * 0.56, 0.08);
      else if (what < 0.85) {
        const a = s + (rng() - 0.5) * step * 0.4, w1 = Math.min(0.86, step * 0.8), up = y + 0.5;
        put(KIND.unit, pick([0xc9c6bb, 0xb7b6ae, 0xa6a294]), a, 0.3, up, w1, 0.58, 0.4);
        put(KIND.metal, 0x4b4640, a, 0.27, up - 0.33, w1 * 0.9, 0.05, 0.5);
        put(KIND.round, 0xa29d90, a + w1 * 0.42, 0.06, up - 0.33 - floor * 0.5, 0.06, floor, 0.06);
      } else { put(KIND.metal, 0x4c5254, s, 0.2, y + floor * 0.24, step * 0.7, 0.3, 0.34); put(KIND.cloth, pick([0x3d5a34, 0x8a3b3b, 0xb8b2a0]), s, 0.24, y + floor * 0.33, step * 0.5, 0.24, 0.24); }
    }
    group = null;
  }
  // Fins between the bays of a glass front, and its floors' edges
  if (kind.fins) {
    const reach = 0.16 + rng() * 0.26, colour = shade(tint, 0.55 + rng() * 0.5), every = pick([1, 1, 2]);
    for (let n = 0; n <= bays; n += every) put(KIND.metal, colour, Math.min(to - 0.05, Math.max(from + 0.05, from + n * step)), reach / 2, (bottom + top) / 2, 0.07, top - bottom, reach);
    for (let f = 1; f < Math.min(floors, 5); f++) put(KIND.metal, darker, mid, 0.09, bottom + f * floor, w, 0.22, 0.18);
  }

  // A kitchen's duct: out of the wall over the shop, up the front, and over the roof
  if (!cut && kind.ducts && w > 4 && chance(kind.ducts)) {
    relief.push(group = []);
    const wide = 0.34 + rng() * 0.2, s = rng() < 0.5 ? from + 0.5 + wide / 2 : to - 0.5 - wide / 2, y0 = bottom + 0.5, y1 = top + 0.9 + rng() * 1.2, steel = pick([0x8f9698, 0x7d8486, 0x9a9488]);
    put(KIND.metal, steel, s, 0.12 + wide / 2, (y0 + y1) / 2, wide, y1 - y0, wide);
    for (let y = y0 + 1.2; y < Math.min(y1, y0 + 30); y += 2.4) put(KIND.metal, 0x5c6264, s, 0.1 + wide / 2, y, wide + 0.07, 0.07, wide + 0.12);
    put(KIND.unit, steel, s, 0.14 + wide * 0.75, y0, wide + 0.42, 0.62, wide * 1.5);
    put(KIND.metal, 0x5c6264, s, 0.3 + wide / 2, y1, wide + 0.16, 0.16, wide + 0.5);
    group = null;
  }

  // Cables along the wall that nobody took away, with a box where they part
  if (kind.wiring && chance(kind.wiring)) {
    const y = bottom + 0.4 + rng() * 0.5, black = 0x15171a, lines = 1 + Math.floor(rng() * 3);
    for (let n = 0; n < lines; n++) put(KIND.dark, black, mid, 0.06, y + n * 0.07, w - 0.2, 0.025, 0.03);
    const parts = 1 + Math.floor(w / 6);
    for (let n = 0; n < parts; n++) {
      const s = from + 0.4 + rng() * (w - 0.8), long = Math.min(top - y, floor * (0.8 + rng() * 2.6));
      put(KIND.dark, black, s, 0.06, y + long / 2, 0.03, long, 0.03);
      put(KIND.enamel, pick([0x9aa09c, 0xb5b2a6, 0x6e7674]), s, 0.12, y + 0.05, 0.34, 0.44, 0.2);
    }
  }
  return relief;
}

const GAP = 0.05, SHORTEST = 0.3; // metres: round a sign, and of what is left beside it

// Takes the relief away where a sign hangs: a pier or a band ends above and below it or on
// either side, and what is small goes altogether. `signs` are those of the piece.
export function makeWay(content, relief, signs) {
  const gone = new Set();
  for (const group of relief) {
    let parts = group;
    for (const sign of signs) {
      const { x, z, yaw, sx, sz } = group[0], far = (sx + sz + sign.w + sign.h + sign.d) / 2 + 1;
      if (Math.abs(sign.x - x) > far || Math.abs(sign.z - z) > far) continue;
      const cos = Math.cos(yaw), sin = Math.sin(yaw), turn = sign.yaw - yaw, c = Math.abs(Math.cos(turn)), n = Math.abs(Math.sin(turn)), lean = Math.abs(sign.tilt ?? 0) * TILT;
      const wide = sign.w * Math.cos(lean) + sign.h * Math.sin(lean), half = [(wide * c + sign.d * n) / 2, (sign.h * Math.cos(lean) + sign.w * Math.sin(lean)) / 2, (wide * n + sign.d * c) / 2];
      const off = b => { const a = sign.x - b.x, e = sign.z - b.z; return [a * cos - e * sin, sign.y - b.y, a * sin + e * cos]; };
      const meets = b => { const d = off(b); const p = Math.abs(Math.cos(b.pitch)), q = Math.abs(Math.sin(b.pitch)); return [b.sx, b.sy * p + b.sz * q, b.sz * p + b.sy * q].every((size, k) => Math.abs(d[k]) < size / 2 + half[k] - 0.01); };
      if (!parts.some(meets)) continue;
      if (group.length > 1 || Math.max(sx, group[0].sy) < 1.2 || group[0].pitch) { parts = []; break; }
      parts = parts.flatMap(b => {
        if (!meets(b)) return [b];
        const k = b.sy > b.sx ? 1 : 0, d = off(b)[k], long = k ? b.sy : b.sx;
        return [[-long / 2, d - half[k] - GAP], [d + half[k] + GAP, long / 2]].filter(([a, e]) => e - a > SHORTEST).map(([a, e]) => {
          const m = (a + e) / 2;
          return k ? content.partOf(b, { y: b.y + m, sy: e - a }) : content.partOf(b, { x: b.x + m * cos, z: b.z - m * sin, sx: e - a });
        });
      });
    }
    if (parts === group) continue;
    for (const box of group) gone.add(box);
    content.boxes.push(...parts);
  }
  if (gone.size) content.boxes = content.boxes.filter(box => !gone.has(box));
}

// A rail round the edge of a flat roof: posts, and two bars
export function railRoof(content, frame, s0, s1, out, y) {
  const colour = 0x7d8486, w = s1 - s0, n = Math.max(1, Math.round(w / 2.2));
  const put = (s, up, sx, sy) => { const [x, , z] = frame.at(s, out - 0.12); content.box(KIND.metal, colour, x, y + up, z, sx, sy, 0.05, frame.yaw); };
  for (const up of [0.55, 1.05]) put((s0 + s1) / 2, up, w, 0.05);
  for (let k = 0; k <= n; k++) put(s0 + w * k / n, 0.52, 0.05, 1.05);
}

export const shade = (hex, by) => [16, 8, 0].reduce((sum, at) => sum | Math.min(255, Math.round((hex >> at & 255) * by)) << at, 0);
