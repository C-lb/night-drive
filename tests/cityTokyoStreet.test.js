// What the eye would notice on a street of Tokyo, found by geometry.

import { describe, expect, it } from 'vitest';
import { createCityPlan } from '../src/drive/cityPlan.js';
import { wholePiece } from '../src/render/city/block.js';
import { KIND } from '../src/render/city/content.js';
import { nameOf } from '../src/render/city/furniture.js';
import { lookOf } from '../src/render/city/looks/index.js';
import { boardsOf } from '../src/render/city/signBoards.js';
import { streetBoard } from '../src/render/city/signs.js';
import { screenColours } from '../src/render/city/stacks.js';
import { streetsOf } from '../src/render/city/streets.js';

const look = lookOf('tokyo'), WIRE = 0x121315, POLE = 0x8d8e8a, FROM = -4, TO = 4;

// A few pieces round (0, 0), and everything within one piece of any of them, as solid boxes
// round piece (i, j)'s junction
function cityOf(seed, style = 'tokyo') {
  const plan = createCityPlan(seed, style), pieces = new Map();
  const get = (i, j) => { const key = `${i}/${j}`; if (!pieces.has(key)) pieces.set(key, { content: wholePiece(plan, i, j, lookOf(style)), at: plan.junction(i, j) }); return pieces.get(key); };
  const near = (i, j, list) => [-1, 0, 1].flatMap(a => [-1, 0, 1].flatMap(b => { const { content, at } = get(i + a, j + b), here = plan.junction(i, j), dx = at.x - here.x, dz = at.z - here.z; return list(content).map(o => ({ ...o, x: o.x + dx, z: o.z + dz })); }));
  const each = [];
  for (let i = FROM; i <= TO; i++) for (let j = FROM; j <= TO; j++) each.push([i, j]);
  return { plan, get, near, each };
}
const isWire = b => b.kind === KIND.dark && b.colour === WIRE && b.sy <= 0.07 && b.y > 4.5;
const solids = c => [
  ...c.signs.map(s => ({ what: `sign ${s.board}`, x: s.x, y: s.y, z: s.z, sx: s.w, sy: s.h, sz: s.d, yaw: s.yaw, pitch: 0 })),
  ...c.boxes.filter(b => !isWire(b)).map(b => ({ ...b, what: b.kind })),
  ...c.trees.map(t => ({ what: 'tree', x: t.x, y: 4.2 * t.size, z: t.z, sx: 3.2 * t.size, sy: 2.6 * t.size, sz: 3.2 * t.size, yaw: 0, pitch: 0 })),
];
// Whether the line from a to b passes through a turned box
function meets(a, b, o) {
  const c = Math.cos(o.yaw), s = Math.sin(o.yaw), cp = Math.cos(o.pitch), sp = Math.sin(o.pitch);
  const local = ([x, y, z]) => { const X = x - o.x, Y = y - o.y, Z = z - o.z, out = X * s + Z * c; return [X * c - Z * s, Y * cp + out * sp, out * cp - Y * sp]; };
  const p = local(a), q = local(b), half = [o.sx / 2, o.sy / 2, o.sz / 2];
  let from = 0, to = 1;
  for (let k = 0; k < 3; k++) {
    const d = q[k] - p[k];
    if (Math.abs(d) < 1e-9) { if (Math.abs(p[k]) > half[k]) return false; continue; }
    const t = (-half[k] - p[k]) / d, u = (half[k] - p[k]) / d;
    from = Math.max(from, Math.min(t, u)); to = Math.min(to, Math.max(t, u));
    if (from > to) return false;
  }
  return true;
}
const endsOf = b => { const c = Math.cos(b.pitch), d = [Math.sin(b.yaw) * c, -Math.sin(b.pitch), Math.cos(b.yaw) * c].map(v => v * b.sz / 2); return [[b.x - d[0], b.y - d[1], b.z - d[2]], [b.x + d[0], b.y + d[1], b.z + d[2]]]; };

// These go through millions of pairs, which takes a busy machine more than the usual 5 s.
describe.each([1, 31])('in Tokyo, seed %i', { timeout: 60_000 }, seed => {
  const city = cityOf(seed), { plan, get, near, each } = city;

  it('no cable passes through a sign, a screen, stairs, a tree or anything else but its poles', () => {
    const faults = []; let lines = 0, cables = 0;
    for (const [i, j] of each) {
      const wires = get(i, j).content.boxes.filter(isWire);
      if (!wires.length) continue;
      const others = near(i, j, solids).filter(o => o.y + o.sy / 2 + o.sz / 2 > 4.5 && !(o.kind === KIND.round && (o.colour === POLE || o.sx < 0.6)) && !(o.kind === KIND.metal && o.sx > 1.6 && o.sy < 0.1));
      for (const w of wires) {
        if (w.sy < 0.03) lines++; else cables++;
        const [a, b] = endsOf(w);
        for (const o of others) if (Math.hypot(o.x - w.x, o.z - w.z) < (w.sz + Math.hypot(o.sx, o.sz)) / 2 && meets(a, b, o)) faults.push(`${i}/${j} ${o.what}`);
      }
    }
    expect(cables).toBeGreaterThan(5000);
    expect(lines).toBeGreaterThan(600); // and there are still lines to the houses
    expect(faults.length, faults.slice(0, 5).join('; ')).toBe(0);
  });

  it('no post stands in the edge of a canopy or an awning', () => {
    const faults = []; let roofs = 0, looked = 0;
    const isRoof = b => (b.kind === KIND.concrete || b.kind === KIND.canvas) && b.y > 2.2 && b.y < 7 && b.sx > 1 && b.sy < 0.45 && b.sz > 1;
    const isPost = b => b.kind === KIND.round && b.pitch === 0 && b.sx < 0.5 && b.sy > 5 && b.y - b.sy / 2 < 0.5;
    for (const [i, j] of each) {
      const over = near(i, j, c => c.boxes.filter(isRoof)), posts = get(i, j).content.boxes.filter(isPost);
      roofs += get(i, j).content.boxes.filter(isRoof).length; looked += posts.length;
      for (const p of posts) for (const o of over) {
        const c = Math.cos(o.yaw), s = Math.sin(o.yaw), X = p.x - o.x, Z = p.z - o.z, thick = p.sx / 2;
        if (p.y + p.sy / 2 > o.y && Math.abs(X * c - Z * s) < o.sx / 2 + thick && Math.abs(X * s + Z * c) < Math.cos(o.pitch) * o.sz / 2 + thick) faults.push(`${i}/${j} post of ${p.sy} m in one that reaches ${o.sz.toFixed(2)}`);
      }
    }
    expect(roofs).toBeGreaterThan(100);
    expect(looked).toBeGreaterThan(1000);
    expect(faults.length, faults.slice(0, 5).join('; ')).toBe(0);
  });

  it('a light can be seen from every lane at the stop line, from the bonnet and from behind the car', () => {
    const hidden = []; let looked = 0;
    for (const [i, j] of each) {
      const things = near(i, j, c => solids(c).filter(o => o.y + (o.sy + o.sz) / 2 > 1)), signals = near(i, j, c => c.signals);
      for (const road of streetsOf(plan, i, j)) for (const way of road.ways) for (let k = 0; k < road.street.lanes; k++) {
        const across = way.side * (road.street.median + road.street.laneWidth * (road.street.lanes - k - 0.5));
        // [metres before the stop line, height, half of what it sees up and down, pitch]
        for (const [back, y, half, pitch] of [[1.2, 1.2, 32, 0.02], [8.8, 2.25, 29, -0.03]]) {
          looked++;
          const [x, z] = road.place(way.end - way.sign * back, across), eye = [x, y, z], lamps = signals.filter(s => s.light === `light/${way.to.join('/')}/${way.dir}`);
          const seen = lamp => lamps.filter(s => s.lamp === lamp).some(s => {
            const to = [s.x + Math.sin(s.yaw) * 0.05, s.y, s.z + Math.cos(s.yaw) * 0.05], dx = to[0] - x, dz = to[2] - z, ahead = (road.axis === 'z' ? dz : dx) * way.sign, aside = Math.abs(road.axis === 'z' ? dx : dz);
            if (ahead < 1 || Math.atan2(to[1] - y, ahead) - pitch > (half - 2) * Math.PI / 180 || aside / ahead > 0.85 || dx * Math.sin(s.yaw) + dz * Math.cos(s.yaw) > 0) return false;
            const mx = (x + to[0]) / 2, mz = (z + to[2]) / 2, long = Math.hypot(dx, dz) / 2;
            return !things.some(o => Math.hypot(o.x - mx, o.z - mz) < long + Math.hypot(o.sx, o.sz) / 2 && meets(eye, to, o));
          });
          if (!['red', 'amber', 'green'].every(seen)) hidden.push(`${i}/${j} ${way.dir} lane ${k} from ${y}`);
        }
      }
    }
    expect(looked).toBeGreaterThan(800);
    expect(hidden.length, hidden.slice(0, 6).join('; ')).toBe(0);
  });

  it('nothing stands in a pole, in front of a door, or in front of a machine, and no machine in front of a shop', () => {
    const faults = []; let machines = 0, doors = 0;
    const small = b => ([KIND.enamel, KIND.bush, KIND.crate].includes(b.kind) || (b.kind === KIND.round && b.sy < 1.3 && b.sx > 0.2)) && b.y - b.sy / 2 < 0.4 && b.sx * b.sz > 0.03;
    for (const [i, j] of each) {
      const { content } = get(i, j), block = content.bounds, posts = near(i, j, c => c.posts), ground = content.boxes.filter(b => small(b) || b.kind === KIND.vending);
      for (const b of ground) for (const p of posts) {
        const c = Math.cos(b.yaw), s = Math.sin(b.yaw), X = p.x - b.x, Z = p.z - b.z;
        if (Math.abs(X * c - Z * s) < b.sx / 2 + p.w / 2 && Math.abs(X * s + Z * c) < b.sz / 2 + p.w / 2 && p.w < 0.5 && Math.hypot(X, Z) > 0.02) faults.push(`post ${i}/${j} ${b.kind}`);
      }
      const facing = (shop, b, deep) => { const c = Math.cos(shop.yaw), s = Math.sin(shop.yaw), X = b.x - shop.x, Z = b.z - shop.z, out = X * s + Z * c, turn = Math.abs(Math.cos(b.yaw - shop.yaw)), wide = turn * b.sx + (1 - turn) * b.sz; return out > -0.2 && out < deep && Math.abs(X * c - Z * s) < (shop.w + wide) / 2 - 0.12; };
      const sells = ground.filter(b => b.kind === KIND.vending);
      machines += sells.length;
      for (const shop of content.shops) {
        if (shop.state === 'door') { doors++; for (const b of ground) if (facing(shop, b, 1.4)) faults.push(`door ${i}/${j} ${b.kind}`); }
        else if (shop.kind !== 'lobby') for (const b of sells) if (facing(shop, b, 1.4)) faults.push(`shop ${shop.state} ${i}/${j}`);
      }
      const [w, d] = [block.x1 - block.x0, block.z1 - block.z0];
      expect(w * d).toBeGreaterThan(0);
      for (const m of sells) for (const b of ground) if (b.kind !== KIND.vending && b.kind !== KIND.round && facing({ x: m.x, z: m.z, yaw: m.yaw, w: m.sx }, b, 4) && b.kind !== KIND.crate && b.sy > 0.5) faults.push(`machine ${i}/${j} ${b.kind}`);
    }
    expect(machines).toBeGreaterThan(60);
    expect(doors).toBeGreaterThan(150);
    expect(faults.length, [...new Set(faults)].slice(0, 6).join('; ')).toBe(0);
  });
});

describe.each(['tokyo', 'hongkong'])('the streets of %s', style => {
  it('have one name each, all along', () => {
    const own = lookOf(style), first = streetBoard(own, 0), count = own.signs.streets.length;
    for (const seed of [1, 7, 31]) {
      const { plan, get, each } = cityOf(seed, style), names = new Map();
      for (const [i, j] of each) {
        const { content } = get(i, j), b = content.bounds;
        for (const s of content.signs) {
          if (typeof s.board !== 'number' || s.board < first || s.board >= first + count || s.y > 4) continue;
          // A plate lies along the street that it names.
          const alongX = Math.abs(Math.cos(s.yaw)) > 0.5, k = alongX ? j + (s.z > (b.z0 + b.z1) / 2) : i + (s.x > (b.x0 + b.x1) / 2), street = `${alongX ? 'z' : 'x'}${k}`;
          if (!names.has(street)) names.set(street, new Set());
          names.get(street).add(s.board - first);
        }
      }
      expect(names.size).toBeGreaterThan(14);
      for (const [street, list] of names) expect([...list], `${street}, seed ${seed}`).toEqual([nameOf(plan, own, street[0], Number(street.slice(1)))]);
      for (let n = -20; n < 20; n++) {
        for (const axis of ['x', 'z']) expect(nameOf(plan, own, axis, n)).not.toBe(nameOf(plan, own, axis, n + 1));
        for (let m = -20; m < 20; m++) expect(nameOf(plan, own, 'x', n)).not.toBe(nameOf(plan, own, 'z', m));
      }
    }
  });
});

describe('the names on the stacks', () => {
  const tenants = look.signs.boards.filter(b => b.shape === 'tenant');
  it('start a new line only where a word starts', () => {
    const wrapped = tenants.filter(t => t.break);
    expect(wrapped.length).toBeGreaterThan(150);
    for (const t of wrapped) {
      const letters = [...t.text], second = letters.slice(t.break).join('');
      expect(t.break).toBeGreaterThan(0);
      expect(second.length, t.text).toBeGreaterThan(0);
      expect(second, t.text).not.toMatch(/^[ーぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮヵヶ、。・」』）)んンを]/u);
      // A run of katakana is one word, except for these of two words each.
      expect(/[ァ-ヺー]$/u.test(letters.slice(0, t.break).join('')) && /^[ァ-ヺー]/u.test(second) && !['ミニ', 'ボード', 'インド', 'スペイン', 'イタリア'].includes(letters.slice(0, t.break).join('')) ? `${t.text} at ${t.break}` : '').toBe('');
    }
  });
  it('without a chosen break fit on one line', () => {
    for (const t of tenants) if (!t.break) expect([...t.text].length, t.text).toBeLessThanOrEqual(6);
  });
});

it('light from a screen has the colours of its pictures', () => {
  const thrown = Array.from({ length: 200 }, (_, n) => screenColours(n * 83777 % 0xffffff)).flat(), strong = c => { const v = [c >> 16 & 255, c >> 8 & 255, c & 255]; return Math.max(...v) - Math.min(...v); };
  expect(new Set(thrown).size).toBe(4);
  for (const c of thrown) expect(strong(c)).toBeGreaterThan(90);
});

it('no two convenience stores of one name look different, and none has the colours of a real chain', () => {
  const { chains } = look.fronts.konbini, green = c => { const [r, g, b] = [c >> 16, c >> 8 & 255, c & 255]; return g > r * 1.3 && g > b * 1.2; }, blue = c => { const [r, g, b] = [c >> 16, c >> 8 & 255, c & 255]; return b > g * 1.6 && b > r * 2.2; }, warm = c => { const [r, g, b] = [c >> 16, c >> 8 & 255, c & 255]; return r > 180 && b < 90 && g < 210; };
  const boards = boardsOf(look), seen = new Map();
  for (const chain of chains) for (const c of [...chain.stripes, ...chain.sign]) expect(green(c) || blue(c) || warm(c), c.toString(16)).toBe(false);
  const { get, each } = cityOf(1);
  for (const [i, j] of each) for (const s of get(i, j).content.signs) if (boards[s.board]?.kind === 'konbini') { if (!seen.has(s.board)) seen.set(s.board, new Set()); seen.get(s.board).add(s.colours.join()); }
  expect(seen.size).toBeGreaterThan(5);
  for (const looks of seen.values()) expect(looks.size).toBe(1);
});
