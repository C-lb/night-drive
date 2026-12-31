import { describe, expect, it } from 'vitest';
import { createCityNetwork } from '../src/drive/cityNetwork.js';
import { createCityPlan } from '../src/drive/cityPlan.js';
import { LENGTH, WIDTH } from '../src/drive/car.js';
import { wholePiece } from '../src/render/city/block.js';
import { KIND } from '../src/render/city/content.js';
import { CARS } from '../src/render/city/furniture.js';
import { lookOf } from '../src/render/city/looks/index.js';
import { hasRailway } from '../src/render/city/overhead.js';
import { arrowFor, streetsOf } from '../src/render/city/streets.js';
import { shopsOf } from '../src/render/city/shopNames.js';

const look = lookOf('hongkong');
const LOOKS = ['hongkong', 'tokyo'];
const HEADROOM = 5.4; // metres kept free over every lane

// The same look on a city that keeps right, so that nothing leans on Hong Kong's side.
const cities = [['hongkong', 1, 'hongkong'], ['hongkong', 77, 'hongkong'], ['newyork', 5, 'hongkong'], ['tokyo', 1, 'tokyo'], ['tokyo', 77, 'tokyo'], ['tokyo', 4, 'tokyo']];
const spots = [];
for (let i = -3; i < 5; i++) for (let j = -3; j < 5; j++) spots.push([i, j]);
const pieces = new Map();
function piecesOf(style, seed, name) {
  const key = `${style}/${seed}`, look = lookOf(name);
  if (!pieces.has(key)) {
    const plan = createCityPlan(seed, style);
    pieces.set(key, { plan, all: spots.map(([i, j]) => ({ i, j, content: wholePiece(plan, i, j, look) })) });
  }
  return pieces.get(key);
}

// The room a box takes: its corners, turned.
function reachOf({ x, y, z, sx, sy, sz, yaw, pitch = 0 }) {
  const c = Math.cos(yaw), s = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  const along = [Math.abs(c) * sx + Math.abs(s * sp) * sy + Math.abs(s * cp) * sz, Math.abs(cp) * sy + Math.abs(sp) * sz, Math.abs(s) * sx + Math.abs(c * sp) * sy + Math.abs(c * cp) * sz];
  return { x0: x - along[0] / 2, x1: x + along[0] / 2, y0: y - along[1] / 2, y1: y + along[1] / 2, z0: z - along[2] / 2, z1: z + along[2] / 2 };
}
// How far a point on the ground is from a box as it stands, turned: what's set across a
// corner reaches much less far than the square round it.
function gapTo(thing, x, z) {
  const { x0, x1, z0, z1 } = reachOf({ ...thing, yaw: 0 }), c = Math.cos(thing.yaw), s = Math.sin(thing.yaw), dx = x - thing.x, dz = z - thing.z;
  return Math.hypot(Math.max(0, Math.abs(c * dx - s * dz) - (x1 - x0) / 2), Math.max(0, Math.abs(s * dx + c * dz) - (z1 - z0) / 2));
}
const signBox = s => ({ ...s, sx: s.w, sy: s.h, sz: s.d });
const carBox = c => ({ ...c, y: 0.8, sx: CARS[c.kind].width, sy: 1.6, sz: CARS[c.kind].length });

// Every rectangle that cars drive on round a piece, in its own coordinates.
function drivenOn(plan, i, j) {
  const here = plan.junction(i, j), rects = [];
  for (let n = i - 1; n <= i + 2; n++) {
    const s = plan.streetX(n), x = s.centre - here.x, wide = s.median + s.lanes * s.laneWidth;
    for (const side of [-1, 1]) rects.push({ x0: x + Math.min(side * s.median, side * wide), x1: x + Math.max(side * s.median, side * wide), z0: -400, z1: 400 });
  }
  for (let n = j - 1; n <= j + 2; n++) {
    const s = plan.streetZ(n), z = s.centre - here.z, wide = s.median + s.lanes * s.laneWidth;
    for (const side of [-1, 1]) rects.push({ z0: z + Math.min(side * s.median, side * wide), z1: z + Math.max(side * s.median, side * wide), x0: -400, x1: 400 });
  }
  return rects;
}

describe.each(cities)('what stands in %s, seed %i, looking like %s', (style, seed, name) => {
  const { plan, all } = piecesOf(style, seed, name);
  const SLACK = 1e-6;

  it('leaves every lane free, with headroom', () => {
    const faults = [];
    for (const { i, j, content } of all) {
      const lanes = drivenOn(plan, i, j);
      const things = [...content.boxes, ...content.signs.map(signBox), ...content.cars.map(carBox)];
      for (const thing of things) {
        const r = reachOf(thing);
        if (r.y0 > HEADROOM) continue;
        if (lanes.some(l => r.x1 > l.x0 + SLACK && r.x0 < l.x1 - SLACK && r.z1 > l.z0 + SLACK && r.z0 < l.z1 - SLACK)) faults.push({ i, j, ...thing });
      }
    }
    expect(faults.slice(0, 3)).toEqual([]);
  });

  it('keeps clear of the ways round the corners', () => {
    const network = createCityNetwork(plan), faults = [];
    for (const { i, j, content } of all) {
      const here = plan.junction(i, j), low = [...content.boxes, ...content.signs.map(signBox), ...content.cars.map(carBox)].filter(thing => reachOf(thing).y0 < HEADROOM);
      for (const dir of ['+z', '-z', '+x', '-x']) {
        for (const next of network.segment(`lane/${i}/${j}/${dir}/0`).next) for (const p of network.segment(next).points) {
          const x = p.x - here.x, z = p.z - here.z, half = WIDTH / 2 + 0.25;
          if (low.some(thing => gapTo(thing, x, z) < half)) faults.push({ i, j, next, x, z });
        }
      }
    }
    expect(faults.slice(0, 3)).toEqual([]);
  });

  it('builds only behind the pavement, except high up', () => {
    for (const { content } of all) {
      const { bounds: b } = content;
      for (const wall of [...content.walls, ...content.shops]) {
        const reach = reachOf({ ...wall, y: wall.y + wall.h / 2, sx: wall.w, sy: wall.h, sz: 0 }), room = wall.y > 4 ? 0.3 : 2;
        expect(reach.x0).toBeGreaterThan(b.x0 + room);
        expect(reach.x1).toBeLessThan(b.x1 - room);
        expect(reach.z0).toBeGreaterThan(b.z0 + room);
        expect(reach.z1).toBeLessThan(b.z1 - room);
      }
    }
  });

  it('has no sign running into another', () => {
    const hits = [];
    for (const { content } of all) {
      const over = content.signs.filter(s => s.over).map(s => reachOf(signBox(s)));
      over.forEach((a, n) => over.slice(n + 1).forEach(b => {
        const hit = a.x1 > b.x0 && a.x0 < b.x1 && a.z1 > b.z0 && a.z0 < b.z1 && a.y1 > b.y0 && a.y0 < b.y1;
        if (hit) hits.push([a, b]);
      }));
    }
    expect(hits.slice(0, 2)).toEqual([]);
  });

  it('points its arrows where the lanes go', () => {
    const network = createCityNetwork(plan);
    let across = 0;
    for (const [i, j] of spots) for (const { street, ways } of streetsOf(plan, i, j)) for (const way of ways) {
      for (let k = 0; k < street.lanes; k++) {
        const lane = network.segment(`lane/${way.to.join('/')}/${way.dir}/${k}`);
        const real = lane.next.map(id => network.segment(id).turn).map(t => (t === 'straight' ? 'ahead' : t));
        expect([...arrowFor(plan, street, way.junction, k)].sort()).toEqual(real.sort());
        across += real.length > 2 ? 1 : 0;
        // and the lane ends at the stop line, on the side the markings think it does
        const end = lane.points.at(-1), here = plan.junction(i, j), [x, z] = [end.x - here.x, end.z - here.z];
        const [ox, oz] = way.dir[1] === 'z' ? [x, z] : [z, x];
        expect(oz).toBeCloseTo(way.end, 6);
        expect(Math.sign(ox)).toBe(way.side);
      }
    }
    expect(across).toBeGreaterThan(0);
  });

  it('shows No Turn signs exactly where a turn across is not allowed, and lights that exist', () => {
    const network = createCityNetwork(plan);
    for (const { i, j, content } of all) {
      const banned = streetsOf(plan, i, j).flatMap(r => r.ways).filter(w => !w.junction.crossTurns).length;
      expect(content.signs.filter(s => typeof s.board === 'string' && s.board.startsWith('no')).length).toBe(banned * 2);
      for (const { light } of content.signals) expect(['green', 'amber', 'red']).toContain(network.lightState(light, 12.3));
    }
  });
});

describe('the city as a whole', () => {
  it.each(LOOKS)('is the same every time in %s, whatever was built before', name => {
    const plan = createCityPlan(9, name), look = lookOf(name);
    wholePiece(plan, 3, 3, look);
    const again = JSON.stringify(wholePiece(createCityPlan(9, name), -2, 5, look));
    expect(JSON.stringify(wholePiece(plan, -2, 5, look)) === again).toBe(true);
  });

  it.each(LOOKS)('does not repeat itself within several minutes of driving in %s', name => {
    // 60 pieces in a row are over 7km. A stretch is three buildings side by side
    // (the arches under a railway are meant to be alike).
    const plan = createCityPlan(4, name), look = lookOf(name), seen = new Map(), signs = new Map();
    let stretches = 0, again = 0;
    for (let j = 0; j < 60; j++) {
      const { sites, signs: hung } = wholePiece(plan, 0, j, look), names = sites.filter(s => !s.arch).map(s => [s.type, s.face, s.tint, s.floors, Math.round(s.to - s.from)].join());
      for (let n = 2; n < names.length; n++) {
        const stretch = names.slice(n - 2, n + 1).join('|');
        stretches++;
        if (seen.has(stretch)) again++;
        seen.set(stretch, j);
      }
      for (const s of hung.filter(s => s.over && s.board !== 'noRight')) {
        const sign = [s.board, ...s.colours, Math.round(s.w * 2)].join();
        signs.set(sign, (signs.get(sign) ?? 0) + 1);
      }
    }
    expect(stretches).toBeGreaterThan(1000);
    expect(again / stretches).toBeLessThan(0.002);
    expect(Math.max(...signs.values())).toBeLessThan(30);
  });

  it('has every district and what makes each one itself', () => {
    const all = [1, 2, 3].flatMap(seed => {
      const plan = createCityPlan(seed, 'hongkong');
      return Array.from({ length: 49 }, (_, n) => wholePiece(plan, (n % 7) * 3, Math.floor(n / 7) * 3, { ...look, pockets: null })); // the pockets of neon are in cityNeon.test.js
    });
    const of = name => all.filter(c => c.bounds.district === name);
    const mean = (list, measure) => list.reduce((sum, c) => sum + measure(c), 0) / list.length;
    const height = c => Math.max(...c.walls.map(w => w.y + w.h)), over = c => c.signs.filter(s => s.over).length;
    for (const name of ['neon', 'offices', 'lowrise']) expect(of(name).length).toBeGreaterThan(0);
    expect(mean(of('neon'), over)).toBeGreaterThan(4 * mean(of('lowrise'), over));
    expect(mean(of('offices'), height)).toBeGreaterThan(110);
    expect(mean(of('lowrise'), c => c.sites.reduce((s, x) => s + x.height, 0) / c.sites.length)).toBeLessThan(25);
  });

  it('runs a railway through elevated districts, without gaps', () => {
    let runs = 0;
    for (const seed of [1, 2, 3]) {
      const plan = createCityPlan(seed, 'hongkong');
      for (let i = -8; i < 8; i++) for (let j = -8; j < 8; j++) {
        if (!hasRailway(plan, i, j, look)) continue;
        runs++;
        const { boxes } = wholePiece(plan, i, j, look), deck = boxes.find(b => b.kind === KIND.concrete && b.sz > 60 && b.y > 7);
        expect(deck.z - deck.sz / 2).toBeCloseTo(0, 6);
        expect(deck.z + deck.sz / 2).toBeCloseTo(plan.junction(i, j + 1).z - plan.junction(i, j).z, 6);
      }
    }
    expect(runs).toBeGreaterThan(20);
  });

  it('parks cars that fit their bays', () => {
    expect(LENGTH).toBeLessThan(6);
    for (const { width } of Object.values(CARS)) expect(width).toBeLessThanOrEqual(2);
  });

  it.each(LOOKS)('gives the meaning of every sign that is not in English, in %s', name => {
    const look = lookOf(name), { boards, shops, streets, directions, station } = look.signs;
    for (const { text, means, sub, subMeans } of boards) {
      if (/[^\x20-\x7e]/.test(text)) expect(means).not.toBe('');
      if (sub && /[^\x20-\x7e]/.test(sub)) expect(subMeans).toBeTruthy();
    }
    for (const { means } of shops) expect(means).toBeTruthy();
    for (const [, , means] of [...streets, ...directions, station]) expect(means).toBeTruthy();
  });
});

describe('pictures of fronts and shops', () => {
  it.each(LOOKS)('are there for all that the look of %s builds', name => {
    const plan = createCityPlan(1, name), look = lookOf(name), shops = shopsOf(look);
    expect(shops.length).toBeLessThanOrEqual(16);
    for (const [i, j] of [[0, 0], [2, -3], [-4, 2], [-5, -6]]) {
      const { walls, shops: fronts } = wholePiece(plan, i, j, look);
      for (const w of walls) expect(look.faces).toContain(w.face);
      for (const s of fronts) if (s.state === 'open') expect(shops).toContain(s.kind);
    }
  });
});
