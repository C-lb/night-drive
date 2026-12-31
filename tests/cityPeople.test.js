// People on the pavements and lamps far away: only with other cars about, and never on the road

import { describe, expect, it } from 'vitest';
import { createCityPlan } from '../src/drive/cityPlan.js';
import { keptOf, wholePiece } from '../src/render/city/block.js';
import { sidesOf } from '../src/render/city/content.js';
import { gapsIn, standingBy } from '../src/render/city/freeRoom.js';
import { lookOf } from '../src/render/city/looks/index.js';
import { farLamps, lifeRound, placeOf } from '../src/render/city/people.js';

const LOOKS = ['hongkong', 'tokyo'], BODY = 0.3, TIMES = Array.from({ length: 60 }, (_, n) => n * 7.3 + 1000 * (n % 4));
const pieces = name => { const plan = createCityPlan(1, name); return Array.from({ length: 36 }, (_, n) => [(n % 6) - 3, Math.floor(n / 6) - 3]).map(([i, j]) => ({ plan, i, j, content: wholePiece(plan, i, j, lookOf(name)) })); };

describe.each(LOOKS)('people in %s', name => {
  const all = pieces(name);

  it('are a few, some of them walking and some standing', () => {
    const people = all.flatMap(p => p.content.people);
    expect(people.length / all.length).toBeGreaterThan(1.5);
    expect(people.length / all.length).toBeLessThan(12);
    expect(people.some(p => p.way) && people.some(p => !p.way)).toBe(true);
  });

  it('never step onto a road, whatever the time', () => {
    for (const { content: { people, bounds: b } } of all) for (const person of people) for (const time of TIMES) {
      const { x, z } = placeOf(person, time);
      expect(Math.min(x - b.x0, b.x1 - x, z - b.z0, b.z1 - z), `${x}, ${z} at ${time}`).toBeGreaterThan(0.6);
    }
  });

  it('walk through nothing that stands there', () => {
    for (const { content } of all) {
      const sides = Object.values(sidesOf(content.bounds)).map(frame => ({ frame, things: standingBy(content, frame, 8) }));
      for (const person of content.people) for (const time of TIMES.slice(0, 20)) {
        const { x, z } = placeOf(person, time);
        for (const { frame, things } of sides) {
          const [ox, , oz] = frame.at(0, 0), s = (x - ox) * Math.cos(frame.yaw) - (z - oz) * Math.sin(frame.yaw), d = -(x - ox) * Math.sin(frame.yaw) - (z - oz) * Math.cos(frame.yaw);
          if (d > 0 && d < 8) expect(things.filter(t => t.s0 < s + BODY && t.s1 > s - BODY && t.d0 < d + BODY && t.d1 > d - BODY)).toEqual([]);
        }
      }
    }
  });

  it('never meet in the same place', () => {
    for (const { content: { people } } of all) for (const [n, one] of people.entries()) for (const other of people.slice(n + 1)) for (let time = 0; time < 240; time += 0.6) {
      const a = placeOf(one, time), b = placeOf(other, time);
      expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(0.6);
    }
  });

  it('turn round bit by bit, without a jump', () => {
    for (const person of all.flatMap(p => p.content.people).filter(p => p.way).slice(0, 12)) {
      let last = placeOf(person, 0), turned = 0;
      for (let time = 1 / 60; time < 120; time += 1 / 60) {
        const now = placeOf(person, time), turn = Math.abs(Math.atan2(Math.sin(now.yaw - last.yaw), Math.cos(now.yaw - last.yaw)));
        expect(turn).toBeLessThan(0.05);
        expect(Math.hypot(now.x - last.x, now.z - last.z)).toBeLessThan(0.03);
        expect(now.gone - last.gone).toBeGreaterThanOrEqual(0);
        expect(now.gone - last.gone).toBeLessThan(0.05);
        turned += turn;
        last = now;
      }
      expect(turned).toBeGreaterThan(3);
    }
  });

  it('are the same for the same seed, and stay with the piece when it has been drawn', () => {
    const { plan, i, j, content } = all[7];
    expect(wholePiece(plan, i, j, lookOf(name)).people).toEqual(content.people);
    expect(keptOf(content).people).toBe(content.people);
  });

  it('have lamps far down the street, in the lanes and never near', () => {
    const { plan } = all[0], street = plan.streetX(2), eye = { x: street.centre + 2, z: 340, heading: 0 };
    let seen = 0;
    for (let time = 0; time < 300; time += 5) for (const l of farLamps(plan, eye, time)) {
      seen++;
      expect(l.z - eye.z).toBeGreaterThan(200);
      expect(Math.abs(l.x - street.centre)).toBeLessThan(street.halfWidth);
      // Those that drive on the car's side show red
      expect(l.red).toBe(Math.sign(l.x - street.centre) === (plan.style.side === 'left' ? 1 : -1));
    }
    expect(seen).toBeGreaterThan(100);
  });
});

it('finds the room between things', () => {
  const thing = (s0, s1, d0, d1) => ({ s0, s1, d0, d1 });
  expect(gapsIn([thing(5, 6, 0, 3), thing(8, 9, 0, 0.5)], 2, 0.5, 0, 20)).toEqual([[0, 4.5], [6.5, 20]]);
});

it('is all for "Light traffic", and an empty city has nobody', () => {
  const { plan, content } = pieces('tokyo')[0], eye = { x: plan.streetX(2).centre, z: 340, heading: 0 }, at = streets => lifeRound(streets, plan, content.people, eye, 50);
  expect(at('light').people.length).toBe(content.people.length);
  expect(at('light').people.length * at('light').lamps.length).toBeGreaterThan(0);
  for (const streets of ['empty', undefined]) expect(at(streets)).toEqual({ people: [], lamps: [] });
});
