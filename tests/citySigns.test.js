// What signs are doing: out, half dead, failing, dim or strong, and the light that goes with it

import { describe, expect, it } from 'vitest';
import { createCityPlan } from '../src/drive/cityPlan.js';
import { wholePiece } from '../src/render/city/block.js';
import { lookOf } from '../src/render/city/looks/index.js';
import { tagOf } from '../src/render/city/pack.js';
import { boardsOf } from '../src/render/city/signBoards.js';
import { createLightGrid } from '../src/render/city/lightGrid.js';
import { beatOf, CHANNELS, createFollower, DEAL, FAULT, giving, kindOf, LARGEST, mayBreak, mayGo, screenLife, SCREENS, TILT } from '../src/render/city/signLife.js';
import { KIND } from '../src/render/city/content.js';
import { diceFor } from '../src/render/city/dice.js';
import { screenColours } from '../src/render/city/stacks.js';

const cities = ['tokyo', 'hongkong'], seen = {};
const blocksOf = name => (seen[name] ??= (() => {
  const plan = createCityPlan(1, name), look = lookOf(name), list = [];
  for (let i = -5; i <= 5; i++) for (let j = -5; j <= 5; j++) if (plan.block(i, j).district === 'neon') list.push({ i, j, content: wholePiece(plan, i, j, look) });
  return list;
})());
const signsOf = name => blocksOf(name).flatMap(b => b.content.signs).filter(s => s.fault !== undefined);
const levelOf = (look, s) => s.power / (s.tubes ? look.signs.tubePower : look.signs.boxPower) / (look.districts.neon.signs.strength ?? 1);

describe.each(cities)('the signs of %s', name => {
  const look = lookOf(name), signs = signsOf(name), share = test => signs.filter(test).length / signs.length;

  it('are uneven: some out, some half dead, a few failing', () => {
    expect(signs.length).toBeGreaterThan(2000);
    expect(share(s => s.fault === FAULT.out)).toBeGreaterThan(0.12);
    expect(share(s => s.fault === FAULT.out)).toBeLessThan(0.25);
    expect(share(s => s.fault > FAULT.out)).toBeGreaterThan(0.07);
    expect(share(s => s.fault > FAULT.out)).toBeLessThan(0.18);
    expect(share(s => s.channel >= 0)).toBeGreaterThan(0.015);
    expect(share(s => s.channel >= 0)).toBeLessThan(0.08);
    for (const fault of Object.values(FAULT)) expect(signs.some(s => s.fault === fault), `fault ${fault}`).toBe(true);
  });

  it('are a few strong ones among many dim ones', () => {
    const lit = signs.filter(s => s.fault !== FAULT.out).map(s => levelOf(look, s)).sort((p, q) => p - q), at = p => lit[Math.floor(p * (lit.length - 1))];
    expect(at(0.9) / at(0.1)).toBeGreaterThan(6);
    expect(at(0.99) / at(0.5)).toBeGreaterThan(3);
    expect(lit.filter(v => v > 2).length / lit.length).toBeLessThan(0.15);
  });

  it('crowd in some places and leave others almost bare', () => {
    const counts = [];
    for (const { content: { signs: all, bounds: b } } of blocksOf(name)) for (const [side, x] of [['x', b.x0], ['x', b.x1], ['z', b.z0], ['z', b.z1]]) {
      const [along, across] = side === 'x' ? ['z', 'x'] : ['x', 'z'], list = all.filter(s => s.fault !== undefined && s.fault !== FAULT.out && Math.abs(s[across] - x) < 4 && s.y > 4.6 && s.y < 20);
      for (let from = b[`${along}0`]; from + 12 <= b[`${along}1`]; from += 12) counts.push(list.filter(s => s[along] >= from && s[along] < from + 12).length);
    }
    const mean = counts.reduce((p, q) => p + q, 0) / counts.length, spread = Math.sqrt(counts.reduce((p, q) => p + (q - mean) ** 2, 0) / counts.length);
    expect(spread / mean).toBeGreaterThan(0.75);
    expect(counts.filter(n => !n).length / counts.length).toBeGreaterThan(0.12);
    expect(counts.filter(n => n >= 5).length / counts.length).toBeGreaterThan(0.2);
  });

  it('throw the light that they give, and none if they are out', () => {
    let checked = 0;
    for (const { content: { signs: all, lights } } of blocksOf(name)) for (const s of all) {
      if (s.fault === undefined || s.w < 1.6) continue; // tenants share a light
      const here = lights.filter(l => Math.abs(l.y - s.y) < 1e-6 && Math.hypot(l.x - s.x, l.z - s.z) < 0.9 && !l.lamp);
      if (s.fault === FAULT.out) { expect(s.power).toBe(0); expect(here).toEqual([]); continue; }
      if (here.length !== 1) continue;
      const dress = s.tubes ? [look.signs.tubePower, 4.4] : [look.signs.boxPower, 4.6], turns = s.channel >= 0 && kindOf(s.channel) === 'turns' ? 0.6 : 1;
      const [main] = giving({ ...s, letters: [...(boardsOf(look)[s.board]?.text ?? '')].length }, s), thrown = Math.sqrt(s.w * s.h) * dress[1] * s.power / dress[0] * main * turns;
      expect(here[0].power / thrown).toBeGreaterThan(0.75);
      expect(here[0].power / thrown).toBeLessThan(1.05);
      expect(here[0].channel).toBe(s.channel >= 0 && ['stutter', 'start'].includes(kindOf(s.channel)) ? s.channel : undefined);
      checked++;
    }
    expect(checked).toBeGreaterThan(500);
  });

  it('keep time with nobody near them, and large ones never flash', () => {
    const own = new Map(blocksOf(name).map(({ i, j, content }) => [`${i}/${j}`, content.signs.map(s => s.channel).filter(c => c >= 0)]));
    for (const [key, list] of own) {
      const [i, j] = key.split('/').map(Number);
      expect(new Set(list).size).toBe(list.length);
      for (const [x, z] of [[1, 0], [0, 1], [1, 1], [1, -1]]) for (const c of own.get(`${i + x}/${j + z}`) ?? []) expect(list).not.toContain(c);
    }
    for (const s of signs) if (s.channel >= 0) expect(s.w * s.h).toBeLessThanOrEqual(LARGEST);
  });

  it('lose no letter that would leave a bad word', () => {
    const boards = boardsOf(look);
    for (const s of signs) {
      const board = boards[s.board];
      if (s.fault === FAULT.letter) expect(mayGo(board)).toContain(s.which - (board.icon ? 1 : 0));
      if (board && [FAULT.side, FAULT.lamp].includes(s.fault)) expect(mayBreak(board)).toBe(true);
    }
  });
});

// There are few drawings, for where the words have run out, and no two of one kind should be seen together
it.each([['tokyo', 0.06], ['hongkong', 0.07]])('hardly any sign over the road in %s has a twin within 40 m', (name, most) => {
  const look = lookOf(name);
  let twins = 0, count = 0;
  for (const seed of [1, 3, 8]) {
    const plan = createCityPlan(seed, name), all = [];
    for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) if (plan.block(i, j).district === 'neon') {
      const { x, z } = plan.junction(i, j);
      for (const s of wholePiece(plan, i, j, look).signs) if (s.over && s.fault !== undefined) all.push({ board: s.board, x: x + s.x, z: z + s.z });
    }
    count += all.length;
    twins += all.filter(s => all.some(o => o !== s && o.board === s.board && Math.hypot(o.x - s.x, o.z - s.z) < 40)).length;
  }
  expect(count).toBeGreaterThan(3000);
  expect(twins / count).toBeLessThan(most);
}, 60000);

describe('broken signs', () => {
  it('know which words must stay whole', () => {
    expect(mayGo({ shape: 'up', text: 'くすり' })).toEqual([1, 2]);
    expect(mayGo({ shape: 'up', text: '麻雀耍樂' })).toEqual([]);
    expect(mayGo({ shape: 'up', text: '時計' })).toEqual([]);
    for (const sub of ['SHOES', 'PEARL GLASSES']) expect(mayBreak({ text: '靴', sub }), sub).toBe(false);
    expect(mayBreak({ text: '夜空', sub: 'NIGHT SKY MUSIC' })).toBe(false);
    expect(mayBreak({ shape: 'up', text: 'くすり' })).toBe(false);
    expect(mayBreak({ shape: 'up', text: '花火' })).toBe(false);
    expect(mayBreak({ text: '木馬', sub: 'WOODEN HORSE' })).toBe(true);
    // Also where the word is only part of a sign
    expect(mayGo({ shape: 'up', text: 'くすりの小箱' })).toEqual([1, 2, 3, 4, 5]);
    expect(mayGo({ shape: 'up', text: '跌打中醫' })).toEqual([]);
    for (const text of ['くすりの小箱', '焼き鳥ちょうちん', '塩ラーメン', '跌打中醫']) for (const shape of ['shop', 'tenant', 'across']) expect(mayBreak({ shape, text }), text).toBe(false);
    for (const sub of ['BUTTER COOKIES', 'BUTTONS & CLOTH', 'DRUGSTORE', 'PAINT & LADDERS']) expect(mayBreak({ text: '夜空', sub }), sub).toBe(false);
    expect(mayBreak({ shape: 'tenant', text: '喫茶つばめ' })).toBe(true);
    // And in each line of those drawn on two: 焼き鳥 above まんぷく
    const { boards } = lookOf('tokyo').signs, full = boards.find(b => b.text === '焼き鳥まんぷく');
    expect(full.break).toBe(3);
    expect(mayBreak(full)).toBe(false);
    expect(mayBreak({ shape: 'tenant', text: '寿司しりとり', break: 2 })).toBe(false);
    expect(mayBreak({ shape: 'tenant', text: '喫茶つばめ', break: 2 })).toBe(true);
  });

  it('come back from the one number that they are packed into', () => {
    const s = { wear: 0.95, channel: CHANNELS - 1, fault: 6, which: 15, tilt: 8 }, tag = tagOf(s);
    expect(Math.fround(tag)).toBe(tag);
    const digit = (from, count) => Math.floor(tag / from) % count, C = CHANNELS + 1;
    expect([digit(1, 10), digit(10, C) - 1, digit(10 * C, 8), digit(80 * C, 16), digit(1280 * C, 17) - 8]).toEqual([9, s.channel, 6, 15, 8]);
  });
});

// How Tokyo hangs its signs: by many hands, over many years, and still clear of everything
describe('the layout of signs in Tokyo', () => {
  const look = lookOf('tokyo'), boards = boardsOf(look), shapeOf = s => boards[s.board]?.shape ?? 'drawing';
  const near = (p, q, far) => Math.hypot(p.x - q.x, p.z - q.z) < far;
  // The plates of each stack, from below: at most 8, one above the other
  const stacks = blocksOf('tokyo').flatMap(({ content }) => {
    const list = [];
    for (const s of content.signs.filter(s => shapeOf(s) === 'tenant').sort((p, q) => p.y - q.y)) {
      const own = list.find(l => l.some(p => near(p, s, 1.2) && Math.abs(Math.sin(p.yaw - s.yaw)) < 0.1));
      if (own) own.push(s); else list.push([s]);
    }
    return list;
  });
  const plates = stacks.flat();

  it('has plates of many sizes, some loose and some gone', () => {
    const tall = stacks.filter(l => l.length > 3), uneven = tall.filter(l => Math.max(...l.map(s => s.w)) / Math.min(...l.map(s => s.w)) > 1.1), loose = plates.filter(s => s.tilt);
    expect(tall.length).toBeGreaterThan(200);
    expect(uneven.length / tall.length).toBeGreaterThan(0.8);
    expect(tall.filter(l => l.some((s, n) => n && s.y - l[n - 1].y > 1.5 * Math.max(s.h, l[n - 1].h) + 0.3)).length / tall.length).toBeGreaterThan(0.15);
    expect(loose.length / plates.length).toBeGreaterThan(0.1);
    expect(loose.length / plates.length).toBeLessThan(0.4);
    for (const l of tall) for (const [n, s] of l.entries()) if (n) { // a loose one doesn't reach into the next
      const low = l[n - 1], reach = p => p.h / 2 + Math.abs(p.tilt) * TILT * p.w / 2;
      expect(s.y - reach(s)).toBeGreaterThan(low.y + reach(low) - 0.05);
    }
  });

  it('has plates that are lit each on its own account', () => {
    // One landlord lit a stack before: then hardly any plate is four times as bright as the next
    const pairs = stacks.flatMap(l => l.slice(1).map((s, n) => [s, l[n]])).filter(p => p.every(s => s.power > 0 && !s.fault)).map(p => p.map(s => levelOf(look, s)));
    expect(pairs.length).toBeGreaterThan(500);
    expect(pairs.filter(p => Math.max(...p) / Math.min(...p) > 4).length / pairs.length).toBeGreaterThan(0.2);
    expect(plates.filter(s => s.fault === FAULT.out).length / plates.length).toBeGreaterThan(0.2);
  });

  it('has several signs over the pavement at most fronts, and still leaves gaps', () => {
    const out = signsOf('tokyo').filter(s => ['up', 'across', 'drawing'].includes(shapeOf(s)));
    expect(out.length / blocksOf('tokyo').length).toBeGreaterThan(85);
    const counts = blocksOf('tokyo').flatMap(({ content: { signs, bounds: b } }) => [['z', 'x', b.x0], ['z', 'x', b.x1], ['x', 'z', b.z0], ['x', 'z', b.z1]].flatMap(([along, across, at]) => {
      const list = signs.filter(s => s.fault !== undefined && s.fault !== FAULT.out && shapeOf(s) !== 'shop' && s.y < 20 && Math.abs(s[across] - at) < 4);
      return Array.from({ length: Math.floor((b[`${along}1`] - b[`${along}0`]) / 12) }, (_, n) => list.filter(s => s[along] >= b[`${along}0`] + n * 12 && s[along] < b[`${along}0`] + n * 12 + 12).length);
    }));
    expect(counts.filter(n => !n).length / counts.length).toBeGreaterThan(0.18);
  });

  it.each([5, 7])('has failing signs large enough to be seen from the car (seed %i)', seed => {
    // On the 9 by 9 blocks in the middle
    const plan = createCityPlan(seed, 'tokyo'), all = [];
    for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) if (plan.block(i, j).district === 'neon') all.push(...wholePiece(plan, i, j, look).signs);
    const large = all.filter(s => s.channel >= 0 && kindOf(s.channel) !== 'buzz' && s.over && s.w * s.h > 1.5);
    expect(large.length).toBeGreaterThanOrEqual(8);
  });

  // Both as boxes that may be turned about any axis; how far one is inside the other
  const axes = ({ yaw, pitch = 0, roll = 0 }) => {
    const [c, s, C, S, k, r] = [Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch), Math.cos(roll), Math.sin(roll)], x = [c, 0, -s], y = [s * S, C, c * S];
    return [x.map((v, n) => v * k + y[n] * r), y.map((v, n) => v * k - x[n] * r), [s * C, -S, c * C]];
  };
  const dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2], cross = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
  const inside = (p, q) => {
    const P = axes(p), Q = axes(q), d = [q.x - p.x, q.y - p.y, q.z - p.z], half = (o, own, a) => [o.sx, o.sy, o.sz].reduce((sum, v, n) => sum + v / 2 * Math.abs(dot(own[n], a)), 0);
    let least = Infinity;
    for (const a of [...P, ...Q, ...P.flatMap(u => Q.map(v => cross(u, v)))]) { const long = Math.hypot(...a); if (long > 1e-4) least = Math.min(least, (half(p, P, a) + half(q, Q, a) - Math.abs(dot(d, a))) / long); }
    return least;
  };

  it.each([1, 3])('keeps every sign clear of the others, and of stairs, wires, lamps, lights and lorries (seed %i)', seed => {
    const plan = createCityPlan(seed, 'tokyo'), made = new Map(), faults = [];
    const get = (i, j) => { const key = `${i}/${j}`; if (!made.has(key)) made.set(key, wholePiece(plan, i, j, look)); return made.get(key); };
    const boardOf = s => ({ x: s.x, y: s.y, z: s.z, sx: s.w, sy: s.h, sz: s.d, yaw: s.yaw, roll: (s.tilt ?? 0) * TILT, sign: shapeOf(s), over: s.over, low: s.low, roof: s.d === 0.3 }); // on a roof it stands among tanks and huts
    // Steel of stairs, posts, lamps and lights; what holds a sign up may of course touch it
    const solid = b => ![KIND.unit, KIND.glow].includes(b.kind) && b.colour !== 0x3c3e40 && b.colour !== 0x4b4640 && !(b.kind === KIND.round && b.sy > 10 && b.sx < 0.2 && ![0x8d8e8a].includes(b.colour));
    let checked = 0;
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) {
      if (plan.block(i, j).district !== 'neon') continue;
      const { x: ox, z: oz } = plan.junction(i, j), others = [];
      for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) {
        const { x, z } = plan.junction(i + a, j + b), there = get(i + a, j + b), move = o => ({ ...o, x: o.x + x - ox, z: o.z + z - oz });
        others.push(...there.boxes.filter(solid).map(move)); if (a || b) others.push(...there.signs.filter(s => s.fault !== undefined).map(boardOf).map(move));
      }
      const own = get(i, j).signs.filter(s => s.fault !== undefined).map(boardOf);
      for (const [n, s] of own.entries()) {
        if (s.sign === 'shop' || s.roof) continue;
        const long = Math.hypot(s.sx, s.sy) / 2;
        // Those that hang low by an elevated road end over the pavement, and have to clear people only
        if (s.low) { const b = get(i, j).bounds, half = Math.abs(Math.cos(s.yaw)) * s.sx / 2, deep = Math.abs(Math.sin(s.yaw)) * s.sx / 2; expect(s.y - s.sy / 2, 'height over the pavement').toBeGreaterThan(3); expect(Math.min(s.x - half - b.x0, b.x1 - s.x - half, s.z - deep - b.z0, b.z1 - s.z - deep), 'metres from the kerb').toBeGreaterThan(0.2); }
        else if (s.sign !== 'tenant' && s.over) expect(s.y - s.sy / 2 - Math.abs(Math.sin(s.roll)) * s.sx / 2, 'height over the road').toBeGreaterThan(4.5);
        for (const o of [...others, ...own.slice(n + 1)]) if (Math.hypot(o.x - s.x, o.z - s.z) < long + Math.hypot(o.sx, o.sz) / 2 && Math.abs(o.y - s.y) < long + (o.sy + o.sz) / 2 && inside(s, o) > 0.03) faults.push(`${i}/${j} ${s.sign} at ${s.x.toFixed(1)}, ${s.y.toFixed(1)}, ${s.z.toFixed(1)} in ${o.sign ?? Object.keys(KIND).find(k => KIND[k] === o.kind)} ${(o.colour ?? 0).toString(16)}`);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(1000);
    expect(faults).toEqual([]);
  }, 60000);
});

describe('the big screens of Tokyo', () => {
  const look = lookOf('tokyo'), screens = blocksOf('tokyo').flatMap(({ content }) => content.boxes.filter(b => b.kind === KIND.screen).map(box => ({ box, state: Object.values(SCREENS).find(s => s.byte === (box.colour & 255)), content })));

  it('are not all on', () => {
    expect(screens.length).toBeGreaterThan(20);
    for (const s of screens) expect(s.state).toBeDefined();
    const d = diceFor(createCityPlan(1, 'tokyo'), 'test'), drawn = Array.from({ length: 2000 }, () => screenLife(d, look.signs.life.screens)), share = name => drawn.filter(s => s === SCREENS[name]).length / 2000;
    for (const [name, least, most] of [['off', 0.1, 0.25], ['dim', 0.15, 0.35], ['stuck', 0.06, 0.2], ['on', 0.25, 0.5], ['bright', 0.05, 0.2]]) { expect(share(name), name).toBeGreaterThan(least); expect(share(name), name).toBeLessThan(most); }
  });

  it('throw the light that they give', () => {
    for (const { box, state, content } of screens) {
      const [nx, nz] = [Math.sin(box.yaw), Math.cos(box.yaw)], lights = content.lights.filter(l => Math.abs(l.y - (box.y - box.sy * 0.25)) < 1e-6 && Math.abs((l.x - box.x) * nx + (l.z - box.z) * nz - 1.07) < 0.01 && Math.abs((l.x - box.x) * nz - (l.z - box.z) * nx) < box.sx * 0.3);
      expect(lights.length).toBe(state.power ? 2 : 0);
      const colours = screenColours(box.colour);
      for (const [n, l] of lights.entries()) {
        expect(l.power / Math.sqrt(box.sx * box.sy) / (look.screens.power ?? 3)).toBeCloseTo(state.power, 6);
        expect(l.colour).toBe(colours[state.plain ? 0 : n]);
        expect(l.channel).toBeUndefined(); // none of them flash
      }
    }
  });
});

describe('the light of a failing sign', () => {
  it('goes up and down with it, and leaves nothing behind', () => {
    const { content } = blocksOf('hongkong').find(b => b.content.lights.some(l => l.channel !== undefined)), sign = content.lights.find(l => l.channel !== undefined);
    const beats = new Array(CHANNELS).fill(1), grid = createLightGrid(), follower = createFollower(grid, beats), place = [Math.round(sign.x / 4 - 0.5), Math.max(0, Math.round(sign.y / 3.5 - 0.5)), Math.round(sign.z / 4 - 0.5)];
    const seen = () => grid.at(...place).reduce((p, q) => p + q, 0), shining = follower.show([sign], 0, 0), full = seen(), eye = { x: sign.x, z: sign.z };
    expect(full).toBeGreaterThan(0.1);
    beats[sign.channel] = 0.08;
    follower.follow([shining], eye);
    expect(seen()).toBeLessThan(full * 0.1);
    beats[sign.channel] = 1;
    follower.follow([shining], { x: 1000, z: 0 });
    expect(seen()).toBeLessThan(full * 0.1); // too far off to matter
    follower.follow([shining], eye);
    expect(seen()).toBeCloseTo(full, 6);
    beats[sign.channel] = 0.5;
    follower.hide(shining);
    expect(grid.empty).toBe(true);
  });
});

describe('rhythms', () => {
  it('flash at most three times in any second', () => {
    const RATE = 120;
    for (let c = 0; c < CHANNELS; c++) {
      if (kindOf(c) === 'turns') continue;
      let last = beatOf(c, 0), way = 0;
      const turns = []; // times at which it starts to go the other way, by a tenth or more
      for (let n = 1; n < 400 * RATE; n++) {
        const v = beatOf(c, n / RATE);
        if (Math.abs(v - last) < 0.1 * Math.max(v, last)) continue;
        if (Math.sign(v - last) !== way) { turns.push(n / RATE); way = Math.sign(v - last); }
        last = v;
      }
      for (let n = 6; n < turns.length; n++) expect(turns[n] - turns[n - 6], `channel ${c}`).toBeGreaterThan(1); // a flash is two changes
    }
  });

  it('are never the same, and never regular', () => {
    const lines = Array.from({ length: CHANNELS }, (_, c) => Array.from({ length: 600 }, (_, n) => (beatOf(c, n / 10) > 0.5 ? 1 : 0)).join(''));
    const flashing = lines.filter((_, c) => ['stutter', 'start'].includes(kindOf(c)));
    expect(new Set(flashing).size).toBe(flashing.length);
    expect(DEAL * 4).toBe(CHANNELS);
    expect(beatOf(3, 1234.5)).toBe(beatOf(3, 1234.5));
  });
});
