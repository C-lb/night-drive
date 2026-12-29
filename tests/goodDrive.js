import { expect } from 'vitest';

// The limits every drive has to keep, with or without traffic.
export function expectGoodDrive(seen, longestGap = 60) {
  const text = `${seen.style} ${seen.seed} ${JSON.stringify(seen.worst)}`;
  expect(seen.contacts, `contact, ${text}`).toBe(0);
  expect(seen.red, `red lights, ${text}`).toBe(0);
  expect(seen.stuck, `stuck, ${text}`).toBe(0);
  expect(seen.strayed, `strayed, ${text}`).toBe(0);
  expect(seen.silentChanges, `lane changes without a signal, ${text}`).toBe(0);
  expect(seen.offset, `lane offset, ${text}`).toBeLessThan(0.35);
  expect(seen.wobble, `wobble, ${text}`).toBeLessThan(0.3);
  expect(seen.pull, `pulling away, ${text}`).toBeLessThan(2);
  expect(seen.emptyBlinks, `blinker for nothing, ${text}`).toBe(0);
  // Harder braking only when something outside the car left no choice.
  expect(seen.needless, `braking hard for nothing, ${text}`).toEqual([]);
  if (!seen.hard.length) expect(seen.jerk, `jerk, ${text}`).toBeLessThan(3.5);
  // 8km/h: easing off a little for a short block is all right, slowing down is not.
  expect(seen.lost * 3.6, `slower before the blinker, ${text}`).toBeLessThan(8);
  expect(seen.sameWay, `turning the same way, ${text}`).toBeLessThanOrEqual(5);
  expect(seen.sideways, `sideways, ${text}`).toBeLessThan(2.5);
  expect(seen.over, `over the limit, ${text}`).toBeLessThan(0.2);
  expect(seen.turnFast, `turning too fast, ${text}`).toBeLessThan(0.2);
  expect(seen.turns.length, `turns, ${text}`).toBeGreaterThan(seen.driving / (longestGap + 6));
  expect(seen.unsignalled, `unsignalled, ${text}`).toBe(0);
  expect(seen.leastNotice, `blinker before slowing, ${text}`).toBeGreaterThan(3 - 0.05);
  expect(seen.slowestOff, `blinker off, ${text}`).toBeLessThan(2);
  expect(seen.blinkerFlicker, `flicker, ${text}`).toBe(0);
  expect(seen.shortestGap, `time between turns, ${text}`).toBeGreaterThan(25);
  expect(seen.longestGap, `time between turns, ${text}`).toBeLessThan(longestGap);
}
