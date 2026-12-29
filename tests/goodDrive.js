import { expect } from 'vitest';

// How much harder than the steady braking that would just do. The brake takes a
// moment to come on, and what is lost then has to be made up.
const MARGIN = { share: 1.3, extra: 0.75 };
const AROUND = { before: 1, after: 0.5 }; // seconds round hard braking, from coming on to letting go, in which a jolt belongs to it

// What the planner may call each thing the harness sees.
const NAMES = {
  'a car in front': ['a car in front'],
  'a car across the way': ['someone crossing', 'a car in front'],
  'a light that has just changed': ['a light that changed late', 'a red light'],
};

// Everything wrong with the hard braking of a drive: for no reason, harder than
// the reason needs, or for another reason than the car gave. And any jolt apart from it.
export function brakingFaults({ hard, jolts }) {
  const faults = [];
  for (const { t, brake, needed, cause, said } of hard) {
    const at = `${t}s: ${brake.toFixed(2)} m/s²`;
    if (!cause) { faults.push(`${at} for nothing (said: ${said})`); continue; }
    const most = needed * MARGIN.share + MARGIN.extra;
    if (brake > most) faults.push(`${at} for ${cause}, which needed ${needed.toFixed(2)}`);
    if (!NAMES[cause].includes(said)) faults.push(`${at} for ${cause}, but it said ${said}`);
  }
  for (const { t, jerk } of jolts) {
    if (!hard.some(h => t > h.t - AROUND.before && t < h.end + AROUND.after)) faults.push(`${t}s: a jolt of ${jerk.toFixed(1)} m/s³`);
  }
  return faults;
}

// Seconds of driving between two turns. Nearly always under 60; these are the
// longest in days of driving, with room for one more (77 and 96).
export const LONGEST_GAP = { empty: 80, traffic: 100 };

// Turns in a row the same way. Six is rare, and only where there are few streets to choose from.
export const SAME_WAY = { newyork: 6, chongqing: 6 };

// The limits every drive has to keep, with or without traffic.
export function expectGoodDrive(seen, longestGap = LONGEST_GAP.empty) {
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
  // Harder braking only when something outside the car left no choice, and then no harder than it takes.
  expect(brakingFaults(seen), `braking, ${text}`).toEqual([]);
  // 8km/h: easing off a little for a short block is all right, slowing down is not.
  expect(seen.lost * 3.6, `slower before the blinker, ${text}`).toBeLessThan(8);
  expect(seen.sameWay, `turning the same way, ${text}`).toBeLessThanOrEqual(SAME_WAY[seen.style] ?? 5);
  expect(seen.sideways, `sideways, ${text}`).toBeLessThan(2.5);
  expect(seen.over, `over the limit, ${text}`).toBeLessThan(0.2);
  expect(seen.turnFast, `turning too fast, ${text}`).toBeLessThan(0.2);
  expect(seen.turns.length, `turns, ${text}`).toBeGreaterThan(seen.driving / 66);
  expect(seen.unsignalled, `unsignalled, ${text}`).toBe(0);
  expect(seen.leastNotice, `blinker before slowing, ${text}`).toBeGreaterThan(3 - 0.05);
  expect(seen.slowestOff, `blinker off, ${text}`).toBeLessThan(2);
  expect(seen.blinkerFlicker, `flicker, ${text}`).toBe(0);
  expect(seen.shortestGap, `time between turns, ${text}`).toBeGreaterThan(25);
  expect(seen.longestGap, `time between turns, ${text}`).toBeLessThan(longestGap);
}
