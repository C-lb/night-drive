import { describe, expect, test } from 'vitest';
import { AXLE, LOCK, createCar, pedalsFor, steerFor } from '../src/drive/car.js';

const DT = 1 / 120;
const controls = (over = {}) => ({ throttle: 0, brake: 0, steer: 0, indicator: null, ...over });
const drive = (car, seconds, over, each) => {
  for (let n = 0; n < seconds / DT; n++) {
    car.step(controls(typeof over === 'function' ? over(n * DT) : over), DT);
    each?.(car.state);
  }
  return car.state;
};
const at = (speed, heading = 0) => {
  const car = createCar();
  car.reset({ x: 0, z: 0, heading, speed });
  return car;
};
// Sideways acceleration, from how the heading and speed really change.
function watchTurn() {
  let before = null;
  const seen = { most: 0, rate: 0 };
  let last = null;
  return Object.assign(seen, { see(s) {
    if (before !== null) {
      const now = s.speed * (s.heading - before) / DT;
      seen.most = Math.max(seen.most, Math.abs(now));
      if (last !== null) seen.rate = Math.max(seen.rate, Math.abs(now - last) / DT);
      last = now;
    }
    before = s.heading;
  } });
}

describe('car', () => {
  test('has the shape of a CarState, and stands where it is put', () => {
    const car = createCar();
    car.reset({ x: 3, z: -4, heading: 1 });
    expect(car.state).toMatchObject({ x: 3, y: 0, z: -4, heading: 1, pitch: 0, roll: 0, speed: 0, steer: 0, brake: 0, indicator: null });
    expect(car.state).toHaveProperty('wheelSpin');
    const before = { ...car.state };
    drive(car, 5);
    expect(car.state).toEqual(before);
  });

  test('pulls away to 50km/h without hurry or delay, and keeps under 200km/h', () => {
    const car = at(0);
    let time = 0;
    while (car.state.speed < 50 / 3.6) { car.step(controls({ throttle: 1 }), DT); time += DT; }
    expect(time).toBeGreaterThan(3);
    expect(time).toBeLessThan(6);
    expect(car.state.x).toBeCloseTo(0, 9);
    expect(drive(car, 300, { throttle: 1 }).speed).toBeLessThan(200 / 3.6);
  });

  test('stops under full braking, and stays there however long the brake is held', () => {
    const car = at(50 / 3.6);
    drive(car, 3, { brake: 1 });
    expect(car.state.speed).toBe(0);
    expect(car.state.z).toBeGreaterThan(10);
    expect(car.state.z).toBeLessThan(20);
    const z = car.state.z;
    drive(car, 20, { brake: 1 });
    expect(car.state.z).toBe(z);
  });

  test('told not to reverse, no brake ever backs it up, whatever came before', () => {
    const car = at(0);
    drive(car, 1);
    for (const brake of [0.02, 0.3, 1, 0, 0.005, 0.3]) drive(car, 5, { brake, reverse: false });
    expect(car.state).toMatchObject({ z: 0, speed: 0, brake: 0.3 });
    // Taken over while it is backing up by hand, the brake stops it and holds it.
    drive(car, 2, { brake: 1 });
    drive(car, 1);
    drive(car, 2, { brake: 1 });
    expect(car.state.speed).toBeLessThan(-1);
    drive(car, 3, { brake: 0.3, reverse: false });
    const { z } = car.state;
    drive(car, 30, { brake: 0.3, reverse: false });
    expect(car.state).toMatchObject({ z, speed: 0 });
  });

  test('told to reverse, the brake pedal backs it up, once it has stopped', () => {
    const car = at(5);
    drive(car, 0.5, { brake: 0.5, reverse: true });
    expect(car.state.speed).toBeGreaterThan(0);
    expect(car.state.speed).toBeLessThan(4);
    expect(drive(car, 4, { brake: 0.5, reverse: true }).speed).toBeLessThan(-1);
  });

  test('backs up when the brake is pressed again after stopping, and stops on the throttle', () => {
    const car = at(5);
    drive(car, 3, { brake: 1 });
    drive(car, 0.3);
    const { z } = car.state;
    drive(car, 2, { brake: 1 });
    expect(car.state.speed).toBeLessThan(-1);
    expect(car.state.speed).toBeGreaterThan(-6);
    expect(car.state.z).toBeLessThan(z - 1);
    drive(car, 4, { throttle: 1 });
    expect(car.state.speed).toBeGreaterThan(1);
  });

  test('a brake that lifts for only an instant at a standstill does not mean reverse', () => {
    const car = at(5);
    drive(car, 3, { brake: 0.5 });
    const { z } = car.state;
    for (let n = 0; n < 5; n++) { drive(car, 0.1); drive(car, 1, { brake: 0.3 }); }
    expect(car.state.z).toBe(z);
  });

  test('steer +1 turns right, which is towards -X when facing +Z, and the wheels say so', () => {
    const car = at(5);
    drive(car, 1, { steer: 1, throttle: 0.1 });
    expect(car.state.x).toBeLessThan(-0.3);
    expect(car.state.heading).toBeLessThan(-0.2);
    expect(car.state.steer).toBeGreaterThan(0.1);
  });

  test('a key held down steers in smoothly, never past 4 m/s² sideways at any speed', () => {
    for (const speed of [2, 5, 9, 14, 20, 28]) {
      const car = at(speed), turn = watchTurn();
      drive(car, 3, () => ({ steer: 1, ...pedalsFor(0, car.state.speed) }), turn.see);
      expect(turn.most, `${speed}`).toBeLessThan(4.1);
      if (speed >= 9) expect(turn.most).toBeGreaterThan(2.5);
      expect(turn.rate, `${speed}`).toBeLessThan(15);
      expect(Math.abs(car.state.steer)).toBeLessThanOrEqual(LOCK + 1e-9);
    }
  });

  test('let go, it runs straight again within a second and does not swing past', () => {
    const car = at(14);
    drive(car, 1, { steer: -1, ...pedalsFor(0, 14) });
    let past = 0;
    drive(car, 1, pedalsFor(0, 14), s => { past = Math.max(past, s.steer); });
    expect(Math.abs(car.state.steer)).toBeLessThan(0.002);
    expect(past).toBeLessThan(1e-6);
    const { heading } = car.state;
    drive(car, 2, pedalsFor(0, 14));
    expect(Math.abs(car.state.heading - heading)).toBeLessThan(0.002);
  });

  test('drives a circle of the size its wheels ask for, without sliding', () => {
    const car = at(4);
    const steer = steerFor(1 / 12, 4); // to the left, 12m from the rear axle to the middle
    drive(car, 3, () => ({ steer, ...pedalsFor(0, car.state.speed) }));
    const points = [];
    drive(car, 25, () => ({ steer, ...pedalsFor(0, car.state.speed) }), s => points.push([s.x, s.z]));
    const xs = points.map(p => p[0]), zs = points.map(p => p[1]);
    const width = Math.max(...xs) - Math.min(...xs), depth = Math.max(...zs) - Math.min(...zs);
    const across = 2 * Math.hypot(12, AXLE);
    expect(width).toBeCloseTo(across, 1);
    expect(depth).toBeCloseTo(across, 1);
  });

  test('pedalsFor gives the acceleration asked for', () => {
    for (const speed of [1, 8, 16, 27]) for (const want of [-2.5, -1, -0.2, 0, 0.5, 1.5]) {
      const car = at(speed);
      drive(car, 0.6, () => pedalsFor(want, car.state.speed));
      const from = car.state.speed;
      drive(car, 0.1, () => pedalsFor(want, car.state.speed));
      if (car.state.speed > 0) expect((car.state.speed - from) / 0.1, `${want} at ${speed}`).toBeCloseTo(want, 1);
    }
  });

  test('easing off gently does not light the brake lights', () => {
    expect(pedalsFor(-0.3, 14).brake).toBe(0);
    expect(pedalsFor(-1, 14).brake).toBeGreaterThan(0.05);
  });

  test('the body dips under braking, squats pulling away, and leans out of a turn, all slightly', () => {
    const car = at(14);
    let lean = 0;
    const see = s => { lean = Math.max(lean, Math.abs(s.pitch), Math.abs(s.roll)); };
    expect(drive(car, 0.7, { brake: 0.5 }, see).pitch).toBeLessThan(-0.005);
    drive(car, 3, { brake: 1 }, see);
    expect(drive(car, 0.8, { throttle: 1 }, see).pitch).toBeGreaterThan(0.005);
    // A left turn throws it to the right: the left side comes up, which is positive.
    expect(drive(at(12), 0.8, { steer: -1 }, see).roll).toBeGreaterThan(0.005);
    drive(at(28), 5, t => ({ steer: Math.sin(t * 5) > 0 ? 1 : -1, brake: Math.sin(t * 3) > 0 ? 1 : 0 }), see);
    expect(lean).toBeLessThan(0.09);
  });

  test('one long step is the same as several of 1/120s', () => {
    const a = at(8), b = at(8), c = controls({ steer: 0.4, throttle: 0.5 });
    for (let n = 0; n < 60; n++) a.step(c, 1 / 30);
    for (let n = 0; n < 240; n++) b.step(c, 1 / 120);
    for (const key of Object.keys(a.state)) if (typeof a.state[key] === 'number') expect(a.state[key]).toBeCloseTo(b.state[key], 6);
  });

  test('stands on the ground it is given, nose up going uphill', () => {
    const car = createCar((x, z) => 0.1 * z + 0.05 * x);
    car.reset({ x: 0, z: 10, heading: 0 });
    expect(car.state.y).toBeCloseTo(1, 6);
    expect(car.state.pitch).toBeCloseTo(Math.atan(0.1), 3);
    expect(car.state.roll).toBeCloseTo(Math.atan(0.05), 3); // +X is the left side
    drive(car, 4, { throttle: 0.5 });
    expect(car.state.y).toBeCloseTo(0.1 * car.state.z + 0.05 * car.state.x, 6);
  });

  test('nonsense in the controls does no lasting harm', () => {
    const car = at(5);
    car.step({ throttle: NaN, brake: undefined, steer: Infinity }, DT);
    drive(car, 1, { throttle: 5, steer: -9 });
    for (const value of Object.values(car.state)) if (typeof value === 'number') expect(Number.isFinite(value)).toBe(true);
    expect(car.state.speed).toBeLessThan(12);
  });

  test('its wheels roll as far as it goes, and its blinker is the one asked for', () => {
    const car = at(10);
    drive(car, 1, () => ({ ...pedalsFor(0, car.state.speed), indicator: 'left' }));
    expect(car.state.wheelSpin * 0.33).toBeCloseTo(car.state.z, 1);
    expect(car.state.indicator).toBe('left');
  });
});
