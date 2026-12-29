// Who has the wheel, from real key presses through input.js to the session.
import { beforeEach, describe, expect, it } from 'vitest';
import { createCityPlan } from '../src/drive/cityPlan.js';
import { createSession } from '../src/game/session.js';
import { createInput } from '../src/input.js';

const DT = 1 / 120, plan = createCityPlan('1', 'hongkong');
let window, input, session;
const key = (type, code) => window.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), { code, key: code, repeat: false }));
const down = code => key('keydown', code), up = code => key('keyup', code);
const run = seconds => { for (let t = 0; t < seconds; t += DT) session.step(DT, input.read(DT)); };
const F = () => session.setFsd(!session.fsd, input.read(0));

beforeEach(() => {
  window = Object.assign(new EventTarget(), { document: Object.assign(new EventTarget(), { hidden: false }) });
  input = createInput(window);
  input.setDriving(true);
  session = createSession({ plan, seed: '1' });
  run(6);
  F(); // by hand
  run(0.3);
});

const W = 'KeyW', S = 'KeyS', D = 'KeyD', A = 'KeyA';
const mixes = [[], [W], [S], [D], [W, S], [W, D], [S, D], [W, S, D]];

describe('switching FSD on with keys held', () => {
  it.each(mixes.map(m => [m.join('+') || 'nothing', m]))('%s: goes on driving, held or let go of in any order', (_, held) => {
    held.forEach(down); run(0.4); F(); run(1);
    expect(session.fsd).toBe(true);
    for (const code of held) { up(code); run(0.03); expect(session.fsd).toBe(true); }
    run(1);
    expect(session.fsd).toBe(true);
  });
  // Pressed after F, with what was held before still down, let go of just before, or long before
  const later = mixes.flatMap(held => [[S, 'KeyS'], [D, 'KeyD'], [A, 'KeyA'], ['ArrowDown', 'ArrowDown']].flatMap(([code]) => ['down', 0.02, 0.06, 1].map(gap => [held, code, gap])));
  it.each(later.map(([held, code, gap]) => [held.join('+') || 'nothing', gap, code, held]))('%s held, let go of for %s: %s takes over at once', (_, gap, code, held) => {
    held.forEach(down); run(0.4); F(); run(0.1);
    if (gap !== 'down' || held.includes(code)) { held.forEach(up); if (gap !== 'down') run(gap); }
    down(code); run(DT);
    // Two keys to steer with, one either way, go nowhere, but that is a hand on the wheel too.
    expect(session.fsd).toBe(false);
  });
  it.each(mixes.map(m => [m.join('+') || 'nothing', m]))('%s held: the throttle never takes over', (_, held) => {
    held.forEach(down); run(0.4); F(); up(W); run(0.1); down(W); run(1);
    expect(session.fsd).toBe(true);
  });
  it('brakes for as long as the brake is held, with the wheel still turned from before', () => {
    down(D); run(0.3); F(); up(D); run(0.06); down(S);
    const { speed } = session.state;
    run(1);
    expect(session.state.speed).toBeLessThan(Math.max(0.01, speed - 5));
  });
  it('a tap between two steps counts', () => {
    down(S); up(S); // F was off: this one is over
    F(); run(0.2);
    expect(session.fsd).toBe(true);
    down(S); up(S); run(DT);
    expect(session.fsd).toBe(false);
  });
  it('keys pressed while a screen is open don’t', () => {
    F(); run(0.2);
    input.setDriving(false); down(S); run(0.1); up(S); input.setDriving(true); run(0.2);
    expect(session.fsd).toBe(true);
  });
});
