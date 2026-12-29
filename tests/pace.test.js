import { describe, expect, test } from 'vitest';
import { createPacer, slowingDistance } from '../src/drive/pace.js';

const DT = 1 / 60;
// A point that does exactly what the pacer says. rules(pacer, v, x, t) sets each frame's demands.
function run(v, seconds, rules, a0 = 0) {
  const pacer = createPacer(), out = [];
  let x = 0, a = a0;
  pacer.reset(a0);
  for (let t = 0; t < seconds; t += DT) {
    pacer.begin(v);
    rules(pacer, v, x, t);
    const next = pacer.step(DT);
    out.push({ t, x, v, a: next, jerk: (next - a) / DT, reason: pacer.reason });
    a = next;
    const to = Math.max(0, v + a * DT);
    x += (v + to) / 2 * DT;
    v = to;
  }
  return out;
}
const most = (list, f) => Math.max(...list.map(f));

describe('slowingDistance', () => {
  test('is what stepping the same braking through time gives', () => {
    for (const [v, a, to, brake] of [[16, 0, 0, 2], [14, 0.8, 5, 2], [6, -0.5, 5, 2], [9, -2.4, 3, 1.5], [10, 1.5, 9.5, 2]]) {
      const J = 1.3;
      let best = Infinity;
      // The shortest of all "brake at up to b, then let go in time" runs that end at `to`.
      let u = v, acc = a, x = 0;
      for (let n = 0; n < 1e6 && !(u <= to + 1e-3 && acc >= -0.05); n++) {
        const letGo = acc < 0 && u - to <= acc * acc / (2 * J);
        acc = letGo ? Math.min(0, acc + J * 1e-3) : acc < -brake ? Math.min(-brake, acc + J * 1e-3) : Math.max(-brake, acc - J * 1e-3);
        u += acc * 1e-3; x += u * 1e-3;
        if (u <= to) break;
      }
      best = x;
      expect(slowingDistance(v, a, to, brake, J), `${[v, a, to, brake]}`).toBeCloseTo(best, 0);
    }
    expect(slowingDistance(5, 0, 8, 2, 1.3)).toBe(0);
  });
});

describe('pacer', () => {
  test('pulls away and settles at the limit without going over it', () => {
    const out = run(0, 40, p => p.cruise(14));
    expect(out.at(-1).v).toBeCloseTo(14, 1);
    expect(most(out, s => s.v)).toBeLessThan(14.01);
    expect(most(out, s => s.a)).toBeLessThanOrEqual(2);
    expect(most(out, s => Math.abs(s.jerk))).toBeLessThanOrEqual(1.5 + 1e-6);
  });

  test('stops where asked, softly, without a second push on the brake', () => {
    for (const v of [4, 9, 14, 17]) {
      const goal = 130, out = run(v, 60, (p, u, x) => { p.cruise(v); p.reach('line', 0, goal - x, 2, 'stop'); });
      expect(out.at(-1).v).toBe(0);
      expect(Math.abs(out.at(-1).x - goal), `${v}`).toBeLessThan(0.6);
      expect(most(out, s => -s.a)).toBeLessThan(2.15);
      expect(most(out, s => Math.abs(s.jerk))).toBeLessThanOrEqual(1.5 + 1e-6);
      expect(-out.findLast(s => s.v > 0).a).toBeLessThan(0.4); // no jolt at the end
      // One squeeze: harder, then softer, never harder again.
      const slowing = out.filter(s => s.a < -0.1 && s.v > 0.5), peak = slowing.findIndex(s => s.a === Math.min(...slowing.map(q => q.a)));
      for (let n = peak + 1; n < slowing.length; n++) expect(slowing[n].a).toBeGreaterThan(slowing[n - 1].a - 0.06);
    }
  });

  test('is down to a turn speed by the turn, and not long before', () => {
    const out = run(14, 20, (p, u, x) => { p.cruise(x < 100 ? 14 : 5); if (x < 100) p.reach('turn', 5, 100 - x, 2, 'turn'); });
    const there = out.find(s => s.x >= 100);
    expect(there.v).toBeLessThan(5.1);
    expect(out.find(s => s.x >= 92).v).toBeGreaterThan(5);
    expect(most(out, s => -s.a)).toBeLessThan(2.15);
  });

  test('brakes harder only when it has to, and then does', () => {
    const out = run(14, 15, (p, u, x) => { p.cruise(14); p.reach('line', 0, 25 - x, 2, 'stop', { emergency: 'a test' }); });
    expect(out.at(-1).x).toBeLessThan(25.8);
    expect(most(out, s => -s.a)).toBeGreaterThan(3);
  });

  test('never brakes over 2.5 without a cause, and names the cause while it does', () => {
    for (const emergency of [null, 'a test']) {
      const pacer = createPacer(), said = new Set();
      let v = 14, room = 25, hardest = 0;
      for (let n = 0; n < 60 * 10; n++) {
        pacer.begin(v);
        pacer.reach('line', 0, room, 2, 'stop', { emergency });
        const a = pacer.step(DT);
        if (a < -2.5) said.add(pacer.emergency);
        hardest = Math.max(hardest, -a);
        const next = Math.max(0, v + a * DT);
        room -= (v + next) / 2 * DT;
        v = next;
      }
      if (emergency) expect([...said]).toEqual([emergency]);
      else expect(hardest).toBeLessThan(2.5);
    }
  });

  test('follows a slower car at a steady gap', () => {
    const out = run(14, 60, (p, u, x, t) => { p.cruise(14); p.follow(60 + 8 * t - x, 8, 'gap'); });
    const gaps = out.map(s => 60 + 8 * s.t - s.x);
    expect(Math.min(...gaps)).toBeGreaterThan(10);
    expect(out.at(-1).v).toBeCloseTo(8, 1);
    expect(most(out, s => -s.a)).toBeLessThan(2.5);
    expect(out.at(-1).reason).toBe('gap');
  });

  test('stops behind a car that brakes as hard as it can', () => {
    for (const hard of [2.5, 8]) {
      let lead = { x: 30, v: 14 };
      const out = run(14, 20, (p, u, x) => {
        lead.v = Math.max(0, lead.v - hard * DT); lead.x += lead.v * DT;
        p.cruise(14); p.follow(lead.x - x, lead.v, 'gap', 'a test');
      });
      expect(out.at(-1).v).toBe(0);
      expect(lead.x - out.at(-1).x).toBeGreaterThan(1.5);
      expect(lead.x - out.at(-1).x).toBeLessThan(6);
    }
  });

  test('braking for a standing car is no harder than it has to be, and never a jolt', () => {
    for (const [speed, gap, allowed] of [[13.5, 60, 2.2], [13.5, 45, 2.5], [13.5, 35, 3.6], [10, 30, 2.3]]) {
      const pacer = createPacer();
      let v = speed, left = gap, hardest = 0, before = [], jerk = 0;
      for (let n = 0; n < 60 * 25; n++) {
        pacer.begin(v);
        pacer.follow(left, 0, '', 'a test');
        const a = pacer.step(DT);
        before.push(a);
        if (before.length > 13) before.shift();
        jerk = Math.max(jerk, Math.abs(a - before[0]) / 0.2);
        hardest = Math.max(hardest, -a);
        const next = Math.max(0, v + a * DT);
        left -= (v + next) / 2 * DT;
        v = next;
      }
      expect(hardest, `${speed} ${gap}`).toBeLessThan(allowed);
      expect(jerk, `${speed} ${gap}`).toBeLessThan(6);
      expect(v).toBeLessThan(0.05);
      expect(left).toBeGreaterThan(1.5);
    }
  });

  test('a late stop starts quickly but still lets go gently', () => {
    for (const [speed, room] of [[12, 32], [14, 42], [8, 16]]) {
      const pacer = createPacer();
      let v = speed, left = room, before = [], easing = 0;
      for (let n = 0; n < 60 * 15; n++) {
        pacer.begin(v);
        pacer.reach('line', 0, left, 2.3, '', { emergency: 'a test' });
        const a = pacer.step(DT);
        before.push(a);
        if (before.length > 13) before.shift();
        easing = Math.max(easing, (a - before[0]) / 0.2);
        const next = Math.max(0, v + a * DT);
        left -= (v + next) / 2 * DT;
        v = next;
      }
      expect(easing, `${speed} ${room}`).toBeLessThan(3.5);
      expect(v).toBeLessThan(0.02);
      expect(left).toBeGreaterThan(-0.7); // of the metre kept in front of a line
    }
  });
});
