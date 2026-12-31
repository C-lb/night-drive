import { describe, expect, it } from 'vitest';
import { createCityNetwork } from '../src/drive/cityNetwork.js';
import { createCityPlan } from '../src/drive/cityPlan.js';
import { wholePiece } from '../src/render/city/block.js';
import { KIND, MARK } from '../src/render/city/content.js';
import { CARS } from '../src/render/city/furniture.js';
import { lookOf } from '../src/render/city/looks/index.js';
import { hasRailway } from '../src/render/city/overhead.js';
import { ROOM, roomOf } from '../src/render/city/pack.js';
import { PERIOD } from '../src/render/city/lightGrid.js';
import { boardsOf } from '../src/render/city/signBoards.js';
import { scrambled, streetsOf, wordsOf } from '../src/render/city/streets.js';
import { hasViaduct, TRAIN } from '../src/render/city/viaduct.js';

const look = lookOf('tokyo'), seeds = [1, 7, 77];
const all = seeds.flatMap(seed => {
  const plan = createCityPlan(seed, 'tokyo');
  return Array.from({ length: 144 }, (_, n) => ({ plan, i: n % 12 - 6, j: Math.floor(n / 12) - 6 })).map(p => ({ ...p, content: wholePiece(p.plan, p.i, p.j, look) }));
});
const texts = [...look.signs.boards.flatMap(b => [b.text, b.sub]), ...look.signs.shops.flatMap(s => [s.text, s.sub]), ...[...look.signs.streets, ...look.signs.directions, look.signs.station].map(s => s[0])].filter(Boolean);

describe('the words of Tokyo', () => {
  it('use Japanese forms, not Traditional or Simplified Chinese ones', () => {
    // Each of these has another form in Japan, such as 麵 麺, 藥 薬, 圖 図
    const chinese = [...'麵藥圖學樂壽廣國會櫻賣讀證處館鐵點氣眞濱澤邊寫眾單總縣豐龍體醫燒雞蘇鹽飯'].filter(c => !'館飯'.includes(c)), simplified = [...'面条药图学乐广国厅书门车东鸡烧盐'].filter(c => !'面条学国'.includes(c));
    expect(texts.filter(t => [...chinese, ...simplified].some(c => t.includes(c)))).toEqual([]);
    expect(look.signs.lang).toBe('ja');
  });

  it('leave out what the brief rules out', () => {
    expect(texts.filter(t => /スナック|クラブ|ラウンジ|キャバ|ホスト|マッサージ|麻雀|パチンコ|スロット|カジノ|遊技|雀荘|無料案内|組$|死|葬|菊/.test(t))).toEqual([]);
  });

  it('all have a meaning in English, and no two names are the same', () => {
    const { boards, shops, streets, directions, station } = look.signs, latin = /^[\x20-\x7e\u00c0-\u00ff’]+$/;
    for (const b of [...boards, ...shops]) {
      if (!b.means && /^[\x20-\x7e]+$/.test(b.text)) continue; // English already
      expect(b.means, b.text).toMatch(latin);
      expect(b.means.trim().length, b.text).toBeGreaterThan(2);
      if (b.sub && /[^\x20-\x7e\u00c0-\u00ff’]/.test(b.sub)) expect(b.subMeans, b.sub).toMatch(latin);
    }
    for (const s of [...streets, ...directions, station]) expect(s[1], s[0]).toMatch(latin);
    for (const list of [boards.filter(b => b.shape === 'tenant'), shops]) for (const key of ['text', 'means']) expect(new Set(list.map(t => t[key])).size, key).toBe(list.length);
    expect(boards.filter(b => b.shape === 'tenant').length).toBeGreaterThan(200);
  });
});

describe('the roads of Tokyo', () => {
  // What is painted on a piece's roads in words, arrows and numbers: {word, x, z}
  const painted = ({ ground: { corners, marks } }) => {
    const words = wordsOf(look), rows = Math.ceil(words.length / 4), list = [];
    for (let n = 0; n < marks.length / 3; n += 6) { // two triangles for each
      const kind = marks[n * 3];
      if (kind !== MARK.word && kind !== MARK.limit) continue;
      const mean = (from, k) => [0, 1, 2, 5].reduce((s, c) => s + from[(n + c) * 3 + k], 0) / 4, word = words[Math.floor(mean(marks, 1) * 4) + 4 * Math.floor(mean(marks, 2) * rows)];
      list.push({ word, limit: kind === MARK.limit, x: mean(corners, 0), z: mean(corners, 2) });
    }
    return list;
  };

  it('have the speed that the network allows painted in each lane, and no other', () => {
    const seen = new Set(); let lanes = 0;
    for (const { plan, i, j, content } of all.slice(0, 144)) {
      const network = createCityNetwork(plan), numbers = painted(content).filter(p => p.limit), used = new Set();
      for (const { street, ways, place } of streetsOf(plan, i, j)) for (const way of ways) for (let k = 0; k < street.lanes; k++) {
        const across = way.side * (street.median + (street.lanes - k - 0.5) * street.laneWidth), [low, high] = [way.start, way.end].sort((a, b) => a - b), alongZ = way.dir[1] === 'z';
        const mine = numbers.filter(p => Math.abs((alongZ ? p.x : p.z) - across) < 0.3 && (alongZ ? p.z : p.x) > low && (alongZ ? p.z : p.x) < high);
        expect(place(0, across)[alongZ ? 0 : 1]).toBe(across);
        if (high - low > 60) { lanes++; expect(mine.length).toBe(1); }
        for (const p of mine) { used.add(p); seen.add(p.word); expect(Number(p.word) / 3.6).toBeCloseTo(network.segment(`lane/${way.to.join('/')}/${way.dir}/${k}`).limit, 1); }
      }
      expect(used.size).toBe(numbers.length);
    }
    expect(lanes).toBeGreaterThan(500);
    expect([...seen].sort()).toEqual(['80', '90']);
  });

  it('never say stop, and have a light for every way into a junction instead', () => {
    const words = new Set();
    for (const { content } of all) for (const p of painted(content)) words.add(p.word);
    expect([...words].sort()).toEqual(['80', '90', 'ahead', 'aheadLeft', 'aheadRight', 'bicycle', 'left', 'right'].filter(w => words.has(w)));
    expect(words.has('ahead')).toBe(true);
    for (const { content, plan, i, j } of all.slice(0, 144)) {
      const lights = new Set(content.signals.map(s => s.light));
      for (const { ways } of streetsOf(plan, i, j)) for (const way of ways) expect(lights.has(`light/${way.to.join('/')}/${way.dir}`), `${i}/${j} ${way.dir}`).toBe(true);
    }
  });

  it('may be crossed from corner to corner at some junctions, not most', () => {
    const share = all.filter(({ plan, i, j }) => scrambled(plan, i, j, look)).length / all.length;
    expect(share).toBeGreaterThan(0.04);
    expect(share).toBeLessThan(0.4);
  });

  it('have lights that lie down, red nearest the middle of the road', () => {
    for (const { content } of all.slice(0, 60)) {
      const groups = new Map();
      for (const s of content.signals) {
        const key = [s.light, s.yaw.toFixed(3), s.size.toFixed(2), s.y.toFixed(2)].join();
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(s);
      }
      for (const set of groups.values()) {
        const at = s => s.x * Math.cos(s.yaw) - s.z * Math.sin(s.yaw), [red, amber, green] = ['red', 'amber', 'green'].map(lamp => set.filter(s => s.lamp === lamp).map(at).sort((a, b) => a - b));
        expect(red.length).toBe(green.length);
        red.forEach((r, n) => { expect(r).toBeGreaterThan(amber[n]); expect(amber[n]).toBeGreaterThan(green[n]); }); // left to right: green, amber, red
      }
    }
  });
});

describe('what hangs and stands in Tokyo', () => {
  it('no sign reaches over a lane', () => {
    const past = [], boards = boardsOf(look), edge = 1.5; // the lanes of a street begin 1.6 m from the kerb
    for (const { content } of all) for (const s of content.signs) {
      if (typeof s.board !== 'number' || boards[s.board].shape === 'way') continue; // signs that show the way hang from gantries
      if (s.leg) { expect(s.w).toBeLessThan(1.1); continue; } // on the legs of the elevated road, and no broader than they are
      if (s.beam) { expect(s.y - s.h / 2).toBeGreaterThan(7); continue; }
      const { bounds: b } = content, half = Math.abs(Math.cos(s.yaw)) * s.w / 2 + Math.abs(Math.sin(s.yaw)) * s.d / 2, deep = Math.abs(Math.sin(s.yaw)) * s.w / 2 + Math.abs(Math.cos(s.yaw)) * s.d / 2;
      if (s.x - half < b.x0 - edge || s.x + half > b.x1 + edge || s.z - deep < b.z0 - edge || s.z + deep > b.z1 + edge) past.push(s);
    }
    expect(past.slice(0, 2)).toEqual([]);
  });

  it('most narrow neon buildings have a stack of tenants of their own', () => {
    const boards = boardsOf(look), counts = [];
    for (const { content } of all) if (content.bounds.district === 'neon') for (const { type, frame, from, to, side, hidden, arch } of content.sites) {
      if (!/akkyo/.test(type) || !side || hidden || arch || to - from < 3) continue;
      const [ox, , oz] = frame.at(0, 0), nx = Math.sin(frame.yaw), nz = Math.cos(frame.yaw);
      counts.push(content.signs.filter(s => {
        if (boards[s.board]?.shape !== 'tenant') return false;
        const X = s.x - ox, Z = s.z - oz, along = X * nz - Z * nx, out = X * nx + Z * nz;
        return along > from && along < to && out > 0 && out < 3;
      }).length);
    }
    expect(counts.length).toBeGreaterThan(200);
    expect(counts.filter(n => n >= 3).length / counts.length).toBeGreaterThan(0.6);
  });

  it('small cars fit between the lane and the kerb', () => {
    const { kinds, kerb } = look.streets.parked;
    for (const { plan } of [all[0]]) for (let i = -6; i < 6; i++) {
      const { shoulder, class: name } = plan.streetX(i);
      if (name !== 'avenue') for (const kind of Object.keys(kinds)) expect(CARS[kind].width + kerb).toBeLessThan(shoulder);
    }
  });

  it('has vending machines, lanterns, noren, bicycles and poles where they belong', () => {
    const per = (name, kind) => { const list = all.filter(p => p.content.bounds.district === name); return list.reduce((s, p) => s + p.content.boxes.filter(b => b.kind === kind).length, 0) / list.length; };
    for (const name of ['neon', 'elevated', 'lowrise']) expect(per(name, KIND.vending)).toBeGreaterThan(1);
    expect(per('neon', KIND.screen)).toBeGreaterThan(per('lowrise', KIND.screen));
    expect(per('neon', KIND.lantern)).toBeGreaterThan(4);
    expect(per('elevated', KIND.noren)).toBeGreaterThan(1);
    expect(per('lowrise', KIND.tile)).toBeGreaterThan(20);
  });
});

describe('the railways of Tokyo', () => {
  it('run on without a gap from one piece to the next', () => {
    let joined = 0;
    for (const { plan, i, j, content } of all) {
      if (!hasViaduct(plan, i, j, look) || !hasViaduct(plan, i, j + 1, look)) continue;
      const long = plan.junction(i, j + 1).z - plan.junction(i, j).z, next = wholePiece(plan, i, j + 1, look), end = Math.max(...content.boxes.filter(b => b.kind === KIND.arch).map(b => b.z + b.sx / 2)), begin = long + Math.min(...next.boxes.filter(b => b.kind === KIND.arch).map(b => b.z - b.sx / 2));
      const spans = content.boxes.filter(b => b.y > 5 && b.y < 9.5 && b.z - b.sz / 2 < end + 0.6 && b.z + b.sz / 2 > begin - 0.6 && b.sx > 5);
      expect(spans.length, `${i}/${j}`).toBeGreaterThan(0);
      joined++;
    }
    expect(joined).toBeGreaterThan(8);
  });

  it('never share a street with the road on legs', () => {
    let roads = 0;
    for (const { plan, i, j } of all) { const road = hasRailway(plan, i, j, look); roads += road; expect(road && hasViaduct(plan, i, j, look)).toBe(false); }
    expect(roads).toBeGreaterThan(10);
  });

  it('have trains whose way repeats with the coordinates', () => {
    const round = TRAIN.carriage * TRAIN.slots;
    expect(PERIOD / round).toBeCloseTo(Math.round(PERIOD / round), 6);
  });
});

it('has room to spare on the graphics card', () => {
  const room = roomOf(look), most = { boxes: 0, walls: 0, shops: 0, signs: 0, corners: 0 };
  for (const { content: c } of all) for (const [k, n] of Object.entries({ boxes: c.boxes.length, walls: c.walls.length, shops: c.shops.length, signs: c.signs.length, corners: c.ground.corners.length / 3 })) most[k] = Math.max(most[k], n);
  for (const k of Object.keys(most)) expect(most[k], k).toBeLessThan(room[k] * 0.9);
  expect(ROOM.boxes).toBe(7600); // Hong Kong's own room is as it was
  expect(MARK.limit).toBe(9);
});
