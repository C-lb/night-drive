// Neon that shows from under a railway: small boards that hang low, between the shops and
// the canopies, tall ones on the legs, and broad ones on the beams across the road. What
// hangs higher is hidden by the deck from everybody below. The signs are marked `low`, `leg` or `beam`.
//
// look.overhead.railway.under says how many: {quiet, lively}, each {low, legs, beams, shopTubes,
// open}, quiet being what a street has between its pockets of neon (pockets.js).

import { KIND } from './content.js';
import { RAISED } from './streets.js';

const STEEL = 0x3c3e40, LOW = 3.15; // metres over the pavement, clear of umbrellas and awnings
const TALLEST = 1.5;

// Along one front, from the wall out: `inset` is how wide the pavement is, `legs` where legs stand along the frame
export function lowBlades(content, d, site, count, { inset, legs, room, boardFor, dressOf, hang }) {
  const { rng } = d, { frame, from, to, ground } = site, high = Math.min(TALLEST, ground - 0.15 - LOW), taken = [], alongX = Math.abs(Math.cos(frame.yaw)) > 0.5;
  for (let n = 0; n < count && high > 0.8; n++) {
    const s = from + 0.5 + rng() * Math.max(0, to - from - 1), found = taken.every(o => Math.abs(o - s) > 2.6) && boardFor(d, 'across', site, frame.at(s, 0));
    if (!found) continue;
    const near = 0.35 + rng() * 0.25, h = Math.min(high * (0.72 + rng() * 0.28), (inset - 0.35 - near) / found.aspect), w = h * found.aspect;
    if (h < 0.6 || (near + w > inset - 1.6 && legs.some(o => Math.abs(o - s) < 0.95))) continue;
    const [x, , z] = frame.at(s, near + w / 2), y = RAISED + LOW + h / 2 + rng() * (high - h), half = alongX ? [0.2, w / 2] : [w / 2, 0.2];
    if (room.hits([x, z], half, y - h / 2, y + h / 2)) continue;
    room.claim([x, z], half, y - h / 2, y + h / 2);
    taken.push(s);
    const dress = dressOf(d);
    hang({ x, y, z, w, h, d: dress.tubes ? 0.18 : 0.26, yaw: frame.yaw + Math.PI / 2, board: found.board, over: true, low: true }, dress);
    content.bar(KIND.metal, STEEL, frame.at(s, 0, y + h / 2 + 0.05), frame.at(s, near + w, y + h / 2 + 0.05), 0.06);
  }
}

// On the legs and beams of the piece's own railway, as railwayLegs() gives them, and `shareAt`
// {legs, beams} at a place along the street.
export function onLegs(content, d, { feet, leg, beam, list }, shareAt, { room, boardFor, dressOf, hang }) {
  const { rng, chance } = d, site = { side: '-x', cut: false }, under = beam.y - beam.high / 2;
  for (const [n, { z, lift }] of list.entries()) {
    const share = shareAt(z);
    for (const x of feet) {
      if (!chance(share.legs)) continue;
      const way = chance(0.5) ? 1 : -1, found = boardFor(d, 'up', site, [x, 0, z]);
      if (!found || found.aspect >= 1) continue;
      const w = Math.min(leg.w - 0.08, (under - 2.6) * found.aspect), h = w / found.aspect, dress = dressOf(d), y = RAISED + 2.45 + h / 2 + rng() * Math.max(0, under - 2.6 - h), at = z + way * (leg.l / 2 + 0.11);
      content.on(x, z, () => {
        room.claim([x, at], [w / 2, 0.15], y - h / 2, y + h / 2);
        hang({ x, y, z: at, w, h, d: 0.2, yaw: way > 0 ? 0 : Math.PI, board: found.board, over: false, leg: true }, dress);
      });
    }
    if (n === 0 || n === list.length - 1) continue; // not by the junctions, where the traffic lights are
    for (const way of [1, -1]) {
      if (!chance(share.beams)) continue;
      const about = (rng() - 0.5) * beam.half * 1.1, found = boardFor(d, 'across', site, [about, 0, z]);
      if (!found || found.aspect < 1.5) continue;
      const h = Math.min(beam.high - 0.04, beam.half / found.aspect), w = h * found.aspect, dress = dressOf(d), out = beam.half - w / 2 - 0.3, x = Math.max(-out, Math.min(out, about));
      content.lifted(lift, () => hang({ x, y: beam.y, z: z + way * (beam.deep / 2 + 0.1), w, h, d: 0.18, yaw: way > 0 ? 0 : Math.PI, board: found.board, over: false, beam: true }, dress));
    }
  }
}
