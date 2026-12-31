// Where it goes: half an hour at a time, because one drive says little. Most have
// no stretch of street twice within 10 minutes, and a few have five or more.
import { describe, expect, test } from 'vitest';
import { drive } from './driving.js';
import { GAPS, SAME_WAY } from './goodDrive.js';

const SEEDS = Array.from({ length: 12 }, (_, n) => 31 + n);
// Percent of stretches seen again within 10 minutes. New York and Chongqing have
// few streets to choose from.
const MOST = { hongkong: 1, tokyo: 1, sanfrancisco: 1, newyork: 4, chongqing: 4 };

describe('the way it goes', () => {
  test.each(Object.entries(MOST))('does not wander in circles in %s', (style, most) => {
    const drives = SEEDS.map(seed => drive({ style, seed, minutes: 30 })), sum = key => drives.reduce((all, seen) => all + seen[key], 0);
    expect(sum('stretches')).toBeGreaterThan(1100);
    expect(100 * sum('repeats') / sum('stretches')).toBeLessThan(most);
    expect(Math.max(...drives.map(seen => seen.sameWay))).toBeLessThanOrEqual(SAME_WAY[style] ?? 5);
    // One to two minutes between turns, and mostly under a minute and a half.
    const gaps = drives.flatMap(seen => seen.turns.map(turn => turn.sinceLast)).filter(gap => gap !== null);
    expect(gaps.filter(gap => gap > 100).length / gaps.length).toBeLessThan(0.05);
    expect(Math.min(...gaps)).toBeGreaterThan(GAPS.shortest);
    expect(Math.max(...gaps)).toBeLessThan(GAPS.longest);
  }, 60000);
});
