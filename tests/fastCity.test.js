// The city at 80km/h without a stop: half an hour at a time, in every style, on streets
// it has all to itself and among other cars.
import { describe, expect, test } from 'vitest';
import { createTraffic } from '../src/drive/traffic.js';
import { expectGoodDrive } from './goodDrive.js';
import { driveSteadily } from './steady.js';

const STYLES = ['hongkong', 'newyork', 'tokyo', 'chongqing', 'sanfrancisco'];
const LIGHT_TRAFFIC = 24; // cars, as in the game

function expectSteady(seen) {
  const text = `${seen.style} ${seen.seed} ${JSON.stringify({ ...seen.straight, corner: seen.slowestCorner })}`;
  expectGoodDrive(seen);
  expect(seen.stops, `stops, ${text}`).toBe(0);
  expect(seen.stopped, `standing, ${text}`).toBe(0);
  expect(seen.brake, `braking, ${text}`).toBeLessThan(2.5);
  expect(seen.slowestCorner, `slowest corner, ${text}`).toBeGreaterThan(20);
  expect(seen.straight.share, `share of straights, ${text}`).toBeGreaterThan(0.6);
  expect(seen.mean, `km/h on average, ${text}`).toBeGreaterThan(68);
}

describe.each(STYLES)('half an hour in %s without a stop', style => {
  test.each(['fast-1', 'fast-2', 'fast-3', 'fast-4'])('streets empty, seed %s', seed => {
    const seen = driveSteadily({ style, seed, minutes: 30 });
    expectSteady(seen);
    expect(seen.straight.slowest, JSON.stringify(seen.straight)).toBeGreaterThan(80);
  }, 60000);

  test.each(['fast-5', 'fast-6'])('light traffic, seed %s', seed => {
    const seen = driveSteadily({ style, seed, minutes: 30, cars: LIGHT_TRAFFIC, createTraffic });
    expectSteady(seen);
    expect(seen.straight.over80, JSON.stringify(seen.straight)).toBe(1);
    expect(seen.straight.slowest, JSON.stringify(seen.straight)).toBeGreaterThan(80);
  }, 120000);
});

test('nobody who is there at the start turns in ahead of the car', () => {
  const seen = driveSteadily({ style: 'newyork', seed: 'g2', minutes: 2, cars: LIGHT_TRAFFIC, createTraffic });
  expect(seen.straight.slowest, JSON.stringify(seen.straight)).toBeGreaterThan(80);
}, 60000);
