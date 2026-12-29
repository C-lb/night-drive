import { describe, expect, test } from 'vitest';
import { planRejoin, towardsLane } from '../src/drive/rejoin.js';

describe('getting back into a lane', () => {
  test('steers towards the lane from either side, and back from pointing away', () => {
    expect(towardsLane(3, 0)).toBeLessThan(0);      // it is to the left: bend right
    expect(towardsLane(-3, 0)).toBeGreaterThan(0);
    expect(towardsLane(0, 0.5)).toBeLessThan(0);
    expect(towardsLane(0, 0)).toBeCloseTo(0, 9);
  });

  test('drives straight in when there is space', () => {
    expect(planRejoin({ left: 2, off: 0.1, room: 80 }).back).toBe(0);
    expect(planRejoin({ left: -6, off: 0.4, room: Infinity }).back).toBe(0);
  });

  test('backs up when a stop line is too close, or when it points the wrong way', () => {
    expect(planRejoin({ left: 1.5, off: 0.2, room: 4 }).back).toBeGreaterThan(4);
    expect(planRejoin({ left: 1, off: 2, room: 60 }).back).toBeGreaterThan(0);
  });

  test('left and right are the same', () => {
    const a = planRejoin({ left: 1, off: 1.9, room: 60 }), b = planRejoin({ left: -1, off: -1.9, room: 60 });
    expect(a.cost).toBeCloseTo(b.cost, 6);
  });
});
