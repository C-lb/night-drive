import { describe, expect, it } from 'vitest';
import { beside } from '../src/drive/tripPlaces.js';
import { FADE } from '../src/game/session.js';
import { boxAt } from '../src/game/hits.js';
import { openWorld } from './help/trip.js';

const world = openWorld('1'), DT = 1 / 120, KMH = 3.6;

// A person leaves the car `left` metres beside the road and hands it to FSD.
function handOver({ id = '1/-1/0', s, left, turn, speed = 0 }, more, seconds = 60, meanwhile = () => {}) {
  const road = world.plan.road(id), events = [];
  let session = null;
  world.build(road, s);
  session = world.session({ onEvent: (name, value) => events.push({ name, value, time: session?.time }), ...more });
  const p = beside(road, s, left);
  session.setFsd(false);
  session.put({ x: p.x, z: p.z, heading: p.heading + turn, speed });
  events.length = 0;
  session.setFsd(true);
  const drive = { session, events, jump: 0, back: null, slowest: Infinity, fastestOff: 0, leftAt: null };
  for (let n = 1; n <= seconds / DT; n++) {
    const { x, z } = session.state;
    meanwhile(session, n * DT);
    session.step(DT);
    const { state } = session, off = Math.abs(session.network.nearest(state.x, state.z, state.heading).offset);
    drive.jump = Math.max(drive.jump, Math.hypot(state.x - x, state.z - z));
    if (off > 6) drive.fastestOff = Math.max(drive.fastestOff, Math.abs(state.speed));
    if (drive.back === null && off < 0.6 && state.speed * KMH > 80) drive.back = n * DT;
    else if (drive.back !== null) drive.slowest = Math.min(drive.slowest, state.speed * KMH);
  }
  return drive;
}
const names = events => events.map(e => e.name);

describe('FSD drives back to the road', () => {
  it.each([
    ['the petrol forecourt', { s: 4575, left: -14, turn: 0 }], ['the forecourt, facing away', { s: 4575, left: -14, turn: 3 }], ['far back on the forecourt', { s: 4575, left: -22, turn: 1.5 }],
    ['a viewpoint', { s: 2240, left: 11, turn: 0 }], ['a viewpoint, facing the lake', { s: 2240, left: 11, turn: 2 }],
    ['a meadow', { id: '1/-1/2', s: 954, left: 30, turn: 1 }], ['a meadow, facing the wrong way', { s: 900, left: -25, turn: 2.5 }], ['far out in a meadow', { s: 1800, left: 40, turn: 0 }],
    ['the verge', { s: 700, left: -12, turn: 1 }], ['the verge on the wrong side', { s: 900, left: 9, turn: -0.6 }], ['the verge, still rolling', { s: 900, left: 9, turn: 0.3, speed: 9 }],
  ])('from %s', (_, place) => {
    const { session, events, jump, back, slowest, fastestOff } = handOver(place);
    expect(names(events)).toEqual(['fsd']);
    expect(session.counts.puts).toBe(0);
    expect(session.counts.fsdHits).toBe(0);
    expect(jump).toBeLessThan(0.45); // no more than it goes in one step at speed
    expect(fastestOff).toBeLessThan(9.5);
    expect(back).toBeLessThan(45);
    expect(slowest).toBeGreaterThanOrEqual(80);
  }, 60000);

  it('and hands over to a person at any time', () => {
    const { session, events } = handOver({ s: 900, left: -25, turn: 2.5 }, {}, 12, (s, time) => { if (time > 5) s.setFsd(false); });
    expect(names(events)).toEqual(['fsd', 'hand']);
    expect(session.fsd).toBe(false);
    expect(session.counts.puts).toBe(0);
  });
});

describe('FSD is put back on the road, with a fade', () => {
  const ring = (x, z) => Array.from({ length: 24 }, (_, n) => { const t = n / 24 * 2 * Math.PI; return boxAt(x + 9 * Math.sin(t), z + 9 * Math.cos(t), t + Math.PI / 2, 0.5, 2.6); });
  const meadow = beside(world.plan.road('1/-1/0'), 900, -25), closed = ring(meadow.x, meadow.z);
  it.each([
    ['more than 80 m from it', { s: 900, left: 300, turn: 1 }, {}],
    ['where dense forest is in between', { s: 900, left: 60, turn: 0.8 }, {}],
    ['where there is a wall all round it', { s: 900, left: -25, turn: 2.5 }, { solidsNear: () => closed }],
  ])('%s', (_, place, more) => {
    const { session, events, back, slowest } = handOver(place, more, 40);
    expect(names(events).filter(n => n !== 'fsd')).toEqual(['leaving', 'moved']);
    const [leaving, moved] = ['leaving', 'moved'].map(name => events.find(e => e.name === name));
    expect(moved.value).toBe(true);
    expect(moved.time - leaving.time).toBeGreaterThan(FADE - 0.05);
    expect(session.counts.puts).toBe(1);
    if (!more.solidsNear) { expect(back).toBeLessThan(35); expect(slowest).toBeGreaterThanOrEqual(80); }
  }, 60000);
  it('not if a person takes over before that', () => {
    const { session, events } = handOver({ s: 900, left: 300, turn: 1 }, {}, 3, (s, time) => { if (time > 0.2) s.setFsd(false); });
    expect(names(events)).toContain('leaving');
    expect(names(events)).not.toContain('moved');
    expect(session.counts.puts).toBe(0);
  });
});

describe('what stops a car in the country', () => {
  const road = world.plan.road('1/-1/0'), { land } = world;
  const lake = Array.from({ length: 60 }, (_, n) => beside(road, 1800, 30 + n * 3)).find(p => land.waterAt(p.x, p.z) !== null && land.waterAt(p.x, p.z) - land.groundAt(p.x, p.z) > 1);
  const cliffs = [];
  for (let x = -4000; x < 4000 && cliffs.length < 5; x += 70) for (let z = -4000; z < 4000 && cliffs.length < 5; z += 70) {
    const rise = (dx, dz) => land.groundAt(x + dx, z + dz) - land.groundAt(x - dx, z - dz);
    if (Math.hypot(rise(2, 0), rise(0, 2)) / 4 > 1.3 && Math.hypot(rise(5, 0), rise(0, 5)) / 10 > 1.3 && land.roadAt(x, z).distance > 30) cliffs.push({ x, z });
  }
  it('deep water and cliffs', () => {
    expect(cliffs.length).toBeGreaterThan(2);
    world.live.clear();
    for (const p of [lake, ...cliffs]) expect(world.solidsNear(p.x, p.z).filter(solid => solid.reach > 2 && Math.hypot(solid.x - p.x, solid.z - p.z) < 4).length).toBeGreaterThan(0);
  });
  it('so a person can\u2019t drive into a lake', () => {
    world.build(road, 1800);
    const session = world.session(), p = beside(road, 1800, 14), wet = () => { const { x, z } = session.state, level = land.waterAt(x, z); return level === null ? 0 : level - land.groundAt(x, z); };
    session.setFsd(false);
    session.put({ x: p.x, z: p.z, heading: Math.atan2(lake.x - p.x, lake.z - p.z), speed: 5 });
    let deepest = 0;
    for (let n = 0; n < 120 * 12; n++) { session.step(DT, { throttle: 0.5, brake: 0, steer: 0 }); deepest = Math.max(deepest, wet()); }
    expect(session.counts.handHits).toBeGreaterThan(0);
    expect(deepest).toBeLessThan(0.8);
  });
});
