// The judge of the test drives has to be able to say no.
import { describe, expect, test } from 'vitest';
import { LENGTH } from '../src/drive/car.js';
import { drive } from './driving.js';
import { brakingFaults } from './goodDrive.js';

const braking = { t: 60, end: 63, brake: 3.2, needed: 2.85, cause: 'a car in front', said: 'a car in front' };
const faults = (change = {}, jolts = []) => brakingFaults({ hard: [{ ...braking, ...change }], jolts });

describe('the judge of the braking', () => {
  test('accepts braking about as hard as its cause needs', () => {
    expect(faults()).toEqual([]);
    expect(faults({ needed: 5, brake: 7 })).toEqual([]);
  });

  test('has a ceiling: 7.5 where 2.85 would do is a fault', () => {
    expect(faults({ brake: 7.5 })).toHaveLength(1);
    expect(faults({ brake: 4.95 })).toHaveLength(1);
  });

  test('wants a cause, and the one the car gave', () => {
    expect(faults({ cause: null, needed: 0 })).toHaveLength(1);
    expect(faults({ said: null })).toHaveLength(1);
    expect(faults({ said: 'a red light' })).toHaveLength(1);
    expect(faults({ cause: 'a light that has just changed', said: 'a light that changed late' })).toEqual([]);
  });

  test('forgives a jolt that belongs to hard braking, and no other', () => {
    expect(faults({}, [{ t: 59.6, jerk: 9 }, { t: 63.3, jerk: 5 }])).toEqual([]);
    expect(faults({}, [{ t: 40, jerk: 4 }])).toHaveLength(1);
    expect(faults({}, [{ t: 66, jerk: 4 }])).toHaveLength(1);
    expect(brakingFaults({ hard: [], jolts: [{ t: 10, jerk: 4 }] })).toHaveLength(1);
  });

  // Every 40 seconds or so a car is suddenly there, standing or slow, near but not
  // too near to stop for.
  test.each(['hongkong', 'newyork', 'chongqing'])('finds real emergencies in order in %s', style => {
    const other = { x: 0, z: 1e6, heading: 0, speed: 0 };
    let from = 30, count = 0;
    const createTraffic = () => ({
      cars: [other],
      update(dt, time, state) {
        const { x, z, heading, speed } = state, sin = Math.sin(heading), cos = Math.cos(heading);
        if (time > from + 9) { other.z = 1e6; from += 40; }
        if (time > from && other.z > 1e5 && Math.abs(sin * cos) < 0.001) {
          const ahead = LENGTH + 4 + speed / 5 + speed * speed / 12 + count % 5 * 3;
          Object.assign(other, { x: x + sin * ahead, z: z + cos * ahead, heading, speed: count++ % 2 * 3 });
        }
        other.x += Math.sin(other.heading) * other.speed * dt;
        other.z += Math.cos(other.heading) * other.speed * dt;
      },
    });
    const seen = drive({ style, seed: 5, minutes: 20, cars: 1, createTraffic });
    expect(seen.contacts).toBe(0);
    expect(seen.hard.length).toBeGreaterThan(5);
    // A car appearing out of nowhere is a jolt in itself, hard braking or not.
    expect(brakingFaults({ ...seen, jolts: seen.jolts.filter(j => j.t % 40 < 30) })).toEqual([]);
  });
});
