// What neon the player sees ahead along the way FSD drives, found by geometry: from the camera
// behind the car, and past whatever is large enough to hide a sign.

import { createCityPlan } from '../src/drive/cityPlan.js';
import { wholePiece } from '../src/render/city/block.js';
import { buildingLine, pavements } from '../src/render/city/buildings.js';
import { lookOf } from '../src/render/city/looks/index.js';
import { giving } from '../src/render/city/signLife.js';
import { blockBounds } from '../src/render/city/streets.js';
import { drive } from './driving.js';

export const AHEAD = 120;      // metres
export const PLENTY = 10;      // signs seen at once
const SIDEWAYS = Math.tan(0.5); // half the picture's width at 1440x900 is 28 degrees
const SMALLEST = 0.012;        // metres across for each metre away: about 16 of the picture's 900 rows
const DIMMEST = 2.5;           // power: tubes that work have 9
const EVERY = 0.5;             // seconds
const CAMERA = { back: 9.25, up: 2.55 }; // metres, as VIEWS.chase in render/camera.js
const HIDES = [2, 0.8];        // metres: the longest and the second longest side of a box that hides things

export function neonAround(seed, style) {
  const plan = createCityPlan(seed, style), look = lookOf(style), pieces = new Map(), walls = new Map();
  const cached = (map, make) => (i, j) => { const key = `${i}/${j}`; if (!map.has(key)) map.set(key, make(i, j)); return map.get(key); };
  // Lit tubes, and what may hide them, in the world
  const pieceOf = cached(pieces, (i, j) => {
    const at = plan.junction(i, j), { signs, boxes } = wholePiece(plan, i, j, look);
    return {
      signs: signs.filter(s => s.tubes && s.power * giving({ letters: 4, ...s }, s)[0] >= DIMMEST)
        .map(s => ({ x: s.x + at.x, y: s.y, z: s.z + at.z, h: s.h, size: Math.sqrt(s.w * s.h), nx: Math.sin(s.yaw), nz: Math.cos(s.yaw), over: s.over })),
      // Decks, beams, canopies, legs, footbridges. What is pitched is an awning or a stay.
      boxes: boxes.filter(b => { const [p, q] = [b.sx, b.sy, b.sz].sort((m, n) => n - m); return !b.pitch && p > HIDES[0] && q > HIDES[1]; })
        .map(b => ({ x: b.x + at.x, y: b.y, z: b.z + at.z, cos: Math.cos(b.yaw), sin: Math.sin(b.yaw), half: [b.sx / 2, b.sy / 2, b.sz / 2], round: Math.hypot(b.sx, b.sz) / 2 })),
    };
  });
  const houses = cached(walls, (i, j) => {
    const at = plan.junction(i, j), line = buildingLine(blockBounds(plan, i, j), pavements(plan, i, j, look));
    return { x0: line.x0 + at.x + 1, x1: line.x1 + at.x - 1, z0: line.z0 + at.z + 1, z1: line.z1 + at.z - 1 };
  });
  // Whether the way from `o` over `v` goes through a box round the origin, whose half sizes are given
  const through = (o, v, half) => {
    let from = 0, to = 1;
    for (let k = 0; k < o.length; k++) {
      if (Math.abs(v[k]) < 1e-9) { if (Math.abs(o[k]) > half[k]) return false; continue; }
      const t = (-half[k] - o[k]) / v[k], u = (half[k] - o[k]) / v[k];
      from = Math.max(from, Math.min(t, u)); to = Math.min(to, Math.max(t, u));
    }
    return from < to;
  };
  return {
    plan,
    // How many lit neon signs can be made out from behind a car
    ahead({ x, z, heading }) {
      const { i, j } = plan.blockAt(x, z), sin = Math.sin(heading), cos = Math.cos(heading), near = [], eye = { x: x - sin * CAMERA.back, y: CAMERA.up, z: z - cos * CAMERA.back };
      for (let a = i - 2; a <= i + 2; a++) for (let b = j - 2; b <= j + 2; b++) near.push([a, b]);
      const signs = [];
      for (const [a, b] of near) for (const s of pieceOf(a, b).signs) {
        const dx = s.x - x, dz = s.z - z, along = dx * sin + dz * cos, aside = Math.abs(dx * cos - dz * sin), far = Math.hypot(dx, dz);
        if (along < 5 || along > AHEAD || aside > along * SIDEWAYS || s.y / along > 0.6) continue;
        const facing = -(dx * s.nx + dz * s.nz) / far; // blades have two faces, the rest one
        if ((s.over ? Math.abs(facing) : facing) < 0.1 || s.size * Math.sqrt(Math.abs(facing)) / far < SMALLEST) continue;
        signs.push(s);
      }
      const boxes = near.flatMap(([a, b]) => pieceOf(a, b).boxes.filter(q => {
        const dx = q.x - eye.x, dz = q.z - eye.z, along = dx * sin + dz * cos;
        return along > -q.round && along < AHEAD + 15 + q.round && Math.abs(dx * cos - dz * sin) < 90 + q.round;
      })), blocks = near.map(([a, b]) => houses(a, b));
      const shows = (s, y) => {
        const v = [(s.x - eye.x) * 0.97, (y - eye.y) * 0.97, (s.z - eye.z) * 0.97]; // up to just before it
        if (blocks.some(h => through([eye.x - (h.x0 + h.x1) / 2, eye.z - (h.z0 + h.z1) / 2], [v[0], v[2]], [(h.x1 - h.x0) / 2, (h.z1 - h.z0) / 2]))) return false;
        return !boxes.some(b => { const dx = eye.x - b.x, dz = eye.z - b.z; return through([dx * b.cos - dz * b.sin, eye.y - b.y, dx * b.sin + dz * b.cos], [v[0] * b.cos - v[2] * b.sin, v[1], v[0] * b.sin + v[2] * b.cos], b.half); });
      };
      return signs.filter(s => shows(s, s.y - 0.35 * s.h) || shows(s, s.y + 0.35 * s.h)).length;
    },
  };
}

// Ten minutes of FSD: {share of the time with plenty, longest stretch without in seconds, counts}
export function neonOnDrive({ seed, style, minutes = 10 }) {
  const city = neonAround(seed, style), counts = [];
  let next = 0;
  drive({ style, seed, minutes, each({ time, state }) {
    if (time < next) return;
    next += EVERY;
    counts.push({ time, count: city.ahead(state), district: city.plan.district(state.x, state.z), x: state.x, z: state.z, heading: state.heading });
  } });
  let longest = 0, run = 0, at = 0;
  for (const c of counts) { run = c.count >= PLENTY ? 0 : run + EVERY; if (run > longest) { longest = run; at = c.time; } }
  return { share: counts.filter(c => c.count >= PLENTY).length / counts.length, longest, at, counts };
}
