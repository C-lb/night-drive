import { describe, expect, it } from 'vitest';
import { createClock, DAY, dayAt, hourName, paletteAt, sunHeight } from '../src/render/trip/day.js';

describe('a day on the roadtrip', () => {
  it('goes from late afternoon through sunset, night and dawn in 20 minutes', () => {
    expect(DAY).toBe(1200);
    const names = [];
    for (let t = 0; t < DAY; t += 5) { const name = hourName(t); if (name !== names.at(-1)) names.push(name); }
    expect(names).toEqual(['afternoon', 'sunset', 'dusk', 'night', 'dawn', 'sunrise', 'morning', 'afternoon']);
  });
  it('never jumps, not even where a day ends', () => {
    for (let t = 0; t < DAY; t++) {
      expect(Math.abs(sunHeight(t + 1) - sunHeight(t))).toBeLessThan(0.25);
      const a = dayAt(t), b = dayAt(t + 1);
      for (const name of ['exposure', 'stars', 'lamps', 'moonlit']) expect(Math.abs(a[name] - b[name])).toBeLessThan(0.06);
      for (const name in a.colours) a.colours[name].forEach((c, i) => expect(Math.abs(c - b.colours[name][i])).toBeLessThan(name === 'disc' ? 4 : 0.08));
      a.power.forEach((c, i) => expect(Math.abs(c - b.power[i])).toBeLessThan(0.08)); // the sun hands over to the moon in the dark
    }
  });
  it('has its light above the horizon always, and lamps and stars only when it is dark', () => {
    for (let t = 0; t < DAY; t += 3) {
      const { light, height, stars, lamps, moonlit } = dayAt(t, 1);
      expect(light[1]).toBeGreaterThan(0.015);
      expect(Math.hypot(...light)).toBeCloseTo(1, 5);
      if (height > 5) expect([stars, lamps, moonlit]).toEqual([0, 0, 0]);
      if (height < -13) expect([stars, lamps, moonlit]).toEqual([1, 1, 1]);
    }
    expect(paletteAt(90)).toEqual(paletteAt(30));
  });
  it('stands still while it is held, and can be set', () => {
    const clock = createClock(1190);
    clock.step(20);
    expect(clock.seconds).toBeCloseTo(10);
    expect(clock.hold()).toBe(true);
    clock.step(20);
    expect(clock.seconds).toBeCloseTo(10);
    expect(clock.hold()).toBe(false);
    clock.seconds = -5;
    expect(clock.seconds).toBe(DAY - 5);
  });
});
