// The road and its banks, cut into pieces of about PIECE metres. No three in here.
//
// A piece is ROWS rows of points across the road: the asphalt and gravel, which are level, and
// on either side the bank down or up to the land, as far as VERGE metres. Every piece
// has the same number of points, so that their room on the graphics card can be used again.

import { REACH } from '../../drive/tripPlan.js';
import { at, halfWidth } from '../../drive/tripPlaces.js';
import { roofed } from './roadThings.js';
import { nearestOn } from '../../drive/roadIndex.js';

export const PIECE = 128, ROWS = 33;
export const VERGE = 26, LEVEL = 1.2;    // metres from the edge of the road; and level ground beside it, as in land.js
const BANK = [LEVEL, 2.6, 4.6, 7, 10, 13.5, 17.5, 21.5, VERGE], SIDE = BANK.length;
export const ACROSS = SIDE * 2 + 1, POINTS = ROWS * ACROSS;
const TUCK = 0.4;                       // how far a road stops short of its edge on a bridge
export const NONE = 99; // where there is no other bend, no tree and no water

export function piecesOf(road) {
  const from = REACH, long = road.length - 2 * REACH, count = Math.max(1, Math.ceil(long / PIECE)), list = [];
  for (let n = 0; n < count; n++) {
    const a = from + long * n / count, b = from + long * (n + 1) / count, p = at(road, (a + b) / 2);
    list.push({ key: `${road.id}/${n}`, road, from: a, to: b, x: p.x, y: p.y, z: p.z });
  }
  return list;
}
export function piecesOver(junction, style) {
  const { lane, shoulder } = style.road;
  return junction.links.flatMap((link, e) => {
    const count = Math.ceil(link.length / PIECE), line = { ...link, y: null };
    return Array.from({ length: count }, (_, n) => {
      const a = link.length * n / count, b = link.length * (n + 1) / count, m = Math.round((a + b) / 2 / link.step);
      return { key: `${junction.id}+${e}/${n}`, junction, link: line, others: junction.links.filter(l => l !== link), half: lane + shoulder, from: a, to: b, x: link.x[m], y: junction.y, z: link.z[m] };
    });
  });
}
const onLink = (link, y, s) => {
  const u = Math.min(link.last, Math.max(0, s / link.step)), n = Math.min(link.last - 1, Math.floor(u)), t = u - n, mix = list => list[n] + (list[n + 1] - list[n]) * t;
  return { x: mix(link.x), y, z: mix(link.z), heading: mix(link.heading) };
};

export const overHole = (road, s, more = 0) => [...road.bridges, ...road.tunnels].some(({ from, to }) => s > from - more && s < to + more);

// Where along the road the rows lie. The banks end where a tunnel or a bridge begins, so there are two rows at
// that very place, one with banks and one without: a bank that ended between two rows would cut across the mouth.
export function rowsOf({ road, from, to }) {
  const rows = Array.from({ length: ROWS }, (_, r) => from + (to - from) * r / (ROWS - 1));
  if (!road) return rows;
  for (const hole of [...road.bridges, ...road.tunnels]) for (const end of [hole.from, hole.to]) {
    if (end < from + 0.1 || end > to - 0.1) continue;
    const r = Math.min(ROWS - 3, Math.max(1, rows.findLastIndex(s => s <= end)));
    rows[r] = end - 0.01;
    rows[r + 1] = end + 0.01;
  }
  return rows;
}
const intoTunnel = (road, s) => { for (const { from, to } of road.tunnels) if (s >= from && s <= to) return Math.min(s - from, to - s); return NONE; };

// For each point: place (from the middle of the piece), lie (metres left of the middle of the road, along it, and
// to its edge on the left and on the right), others (metres left of the other bends of a junction) and land
// (tree cover, or below nothing how much of a roof there is; metres above water, or under a roof metres from the end of the tunnel; the valley's height), and the slope there, along x and z.
export function* growRoad(piece, source, out) {
  const { road, link } = piece, box = { low: Infinity, high: -Infinity };
  const rows = rowsOf(piece), bridges = road?.bridges ?? [];
  for (let r = 0; r < ROWS; r++) {
    const s = rows[r], p = link ? onLink(link, piece.y, s) : at(road, s), cos = Math.cos(p.heading), sin = Math.sin(p.heading);
    const left = link ? piece.half : halfWidth(road, s, 1), right = link ? piece.half : halfWidth(road, s, -1), hole = road && overHole(road, s), first = hole && (r > 0 && !overHole(road, rows[r - 1]) && s - rows[r - 1] < 0.1 || r < ROWS - 1 && !overHole(road, rows[r + 1]) && rows[r + 1] - s < 0.1);
    const bridge = bridges.some(b => s > b.from && s < b.to); // the kerb covers its edge there (roadThings.js)
    const grade = link ? 0 : (at(road, s + 2).y - at(road, s - 2).y) / 4;
    for (let c = 0; c < ACROSS; c++) {
      const k = c - SIDE, n = r * ACROSS + c, past = bridge ? -TUCK : null, off = k === 0 ? 0 : k < 0 ? -(right + (past ?? BANK[hole && !first ? 0 : -k - 1])) : left + (past ?? BANK[hole && !first ? 0 : k - 1]);
      const x = p.x + off * cos, z = p.z - off * sin, bank = Math.abs(k) > 1 && !hole, y = bank ? source.ground(x, z) : first && !bridge && Math.abs(k) > 1 ? p.y - 3 : p.y; // the edge of the bank goes down there, not across the opening
      out.place.set([x - piece.x, y - piece.y, z - piece.z], n * 3);
      out.lie.set([off, s, left, right], n * 4);
      out.others[n * 2] = link ? nearestOn(piece.others[0], x, z).left : NONE;
      out.others[n * 2 + 1] = link ? nearestOn(piece.others[1], x, z).left : NONE;
      out.land.set(bank && !(road && roofed(road, s)) ? [source.trees(x, z, y, 4), source.water(x, z, y, 4), source.valley(x, z)] : [road ? -roofed(road, s) : 0, road ? intoTunnel(road, s) : NONE, p.y], n * 3);
      out.slope.set([grade * sin, grade * cos], n * 2);
      box.low = Math.min(box.low, y);
      box.high = Math.max(box.high, y);
    }
    // How the bank leans, from its neighbours across the road
    for (let c = 0; c < ACROSS; c++) {
      const n = r * ACROSS + c, k = Math.abs(c - SIDE), a = Math.max(0, c - 1), b = Math.min(ACROSS - 1, c + 1);
      if (k < 1 || hole) continue;
      const offA = out.lie[(r * ACROSS + a) * 4], offB = out.lie[(r * ACROSS + b) * 4], across = (out.place[(r * ACROSS + b) * 3 + 1] - out.place[(r * ACROSS + a) * 3 + 1]) / Math.max(0.1, offB - offA);
      out.slope[n * 2] += across * cos;
      out.slope[n * 2 + 1] -= across * sin;
    }
    yield;
  }
  return box;
}
export const roomFor = () => ({ place: new Float32Array(POINTS * 3), lie: new Float32Array(POINTS * 4), others: new Float32Array(POINTS * 2), land: new Float32Array(POINTS * 3), slope: new Float32Array(POINTS * 2) });
export function indexOf() {
  const list = [];
  for (let r = 0; r < ROWS - 1; r++) for (let c = 0; c < ACROSS - 1; c++) { const a = r * ACROSS + c, b = a + ACROSS; list.push(a, a + 1, b, a + 1, b + 1, b); }
  return list;
}

// How far down the grid of the land has to be so that it stays under the road and its banks. cell: metres between its points
export function sunk(near, y, cell) {
  if (near.distance > 48) return 0;
  const { road, s, left } = near;
  if (overHole(road, s, 2)) return 0;
  const edge = halfWidth(road, s, left > 0 ? 1 : -1) + LEVEL, wide = cell < 12 ? VERGE - LEVEL - 1.45 * cell : Math.max(8, cell * 0.75);
  return near.distance < edge + wide ? Math.max(1.5, cell * 0.25) : 0;
}
