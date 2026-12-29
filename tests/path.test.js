import { describe, expect, test } from 'vitest';
import { createCityPlan } from '../src/drive/cityPlan.js';
import { createCityNetwork } from '../src/drive/cityNetwork.js';
import { createMeetings, createPath } from '../src/drive/path.js';

const net = createCityNetwork(createCityPlan('path', 'hongkong'));
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

describe('path', () => {
  const lane = net.segment('lane/0/0/+z/0');
  const turn = lane.next.find(id => net.segment(id).turn === 'left');
  const fresh = () => {
    const path = createPath();
    path.reset(lane, 10);
    path.add(net.segment(turn));
    path.add(net.segment(net.segment(turn).next[0]));
    return path;
  };

  test('runs on from segment to segment, smoothly in place, heading and curvature', () => {
    const path = fresh(), length = path.end;
    let last = null;
    for (let u = 10; u < length; u += 0.25) {
      const p = { ...path.at(u) };
      if (last) {
        expect(Math.hypot(p.x - last.x, p.z - last.z)).toBeCloseTo(0.25, 2);
        const turned = wrap(p.heading - last.heading);
        expect(Math.abs(turned / 0.25 - (p.curvature + last.curvature) / 2)).toBeLessThan(0.02);
        expect(Math.abs(p.curvature - last.curvature)).toBeLessThan(0.025);
      }
      last = p;
    }
    const start = path.at(10);
    expect(start.x).toBeCloseTo(lane.points[0].x, 9);
    expect(start.z).toBeCloseTo(lane.points[0].z + 10, 9);
  });

  test('says how far along and how far left of it a place is', () => {
    const path = fresh();
    for (const u of [15, 40, 104, 112, 125]) for (const left of [-1.5, 0, 2]) {
      const p = { ...path.at(u) };
      const found = path.project(p.x + left * Math.cos(p.heading), p.z - left * Math.sin(p.heading), u - 1);
      expect(found.u).toBeCloseTo(u, 1);
      expect(found.left).toBeCloseTo(left, 1);
    }
  });

  test('blends from beside the lane onto it, starting along the way the car points', () => {
    const path = fresh();
    path.blend(20, 60, 3.2, 0.2);
    const base = { ...path.at(20, true) }, a = { ...path.at(20) };
    expect(Math.hypot(a.x - base.x, a.z - base.z)).toBeCloseTo(3.2, 6);
    expect(a.x).toBeGreaterThan(base.x); // left of +Z is +X
    expect(wrap(a.heading - base.heading)).toBeCloseTo(Math.atan(0.2), 6);
    expect(path.at(80).x).toBeCloseTo(base.x, 9);
    let last = a;
    for (let u = 20.25; u < 81; u += 0.25) {
      const p = { ...path.at(u) };
      expect(wrap(Math.atan2(p.x - last.x, p.z - last.z) - (p.heading + last.heading) / 2)).toBeCloseTo(0, 3);
      last = p;
    }
  });

  test('forgets what is behind and can be sent another way ahead', () => {
    const path = fresh();
    path.cutAfter(20);
    expect(path.parts.map(p => p.seg.id)).toEqual([lane.id]);
    path.add(net.segment(lane.next[0]));
    expect(path.at(lane.length + 3).heading).toBeCloseTo(0, 9);
    path.forget(lane.length + 5);
    expect(path.parts[0].seg.id).toBe(lane.next[0]);
    expect(path.at(lane.length + 3).z).toBeCloseTo(lane.points[0].z + lane.length + 3, 6);
  });
});

describe('meetings', () => {
  const sharedUntil = createMeetings(net);
  test('ways that cross share ground up to where they cross, parallel ones none', () => {
    const north = net.segment('cross/1/1/+z/straight/0'), east = net.segment('cross/1/1/+x/straight/0');
    const south = net.segment('cross/1/1/-z/straight/0');
    const meet = sharedUntil(east.id, north.id);
    expect(meet).toBeGreaterThan(5);
    expect(meet).toBeLessThan(east.length - 3);
    expect(sharedUntil(south.id, north.id)).toBe(-1);
  });
  test('a turn off the same lane shares its start; one into the same lane shares its end', () => {
    const lane = net.segment('lane/1/1/+z/0'), straight = net.segment(lane.next[0]);
    const turn = net.segment(lane.next.find(id => net.segment(id).turn === 'left'));
    expect(sharedUntil(turn.id, straight.id)).toBeGreaterThan(3);
    expect(sharedUntil(turn.id, straight.id)).toBeLessThan(turn.length - 3);
    const crossing = `cross/1/1/+x/straight/0`;
    expect(sharedUntil(turn.id, crossing)).toBeCloseTo(turn.length, 6);
  });
});
