// Who has the wheel, from real key presses through input.js to the session.
import { beforeEach, describe, expect, it } from 'vitest';
import { createCityPlan } from '../src/drive/cityPlan.js';
import { makeRng } from '../src/drive/rng.js';
import { createSession } from '../src/game/session.js';
import { createInput } from '../src/input.js';

const DT = 1 / 120, plan = createCityPlan('1', 'hongkong');
let window, input, session;
const key = (type, code, repeat = false) => window.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), { code, key: code, repeat }));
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
  it('A and D held together are let go of one by one, and either pressed again takes over', () => {
    down(A); down(D); run(0.3); F(); run(0.1);
    up(A); run(0.3);
    expect(session.fsd).toBe(true);
    up(D); run(0.3);
    expect(session.fsd).toBe(true);
    down(A); run(DT);
    expect(session.fsd).toBe(false);
  });
  it.each([A, D])('%s pressed again takes over, with the other still held from before', code => {
    down(A); down(D); run(0.3); F(); run(0.1);
    up(code); run(0.1); down(code); run(DT);
    expect(session.fsd).toBe(false);
  });
});

// Leaves the drive for a moment, by Esc, another window or another tab
const pause = during => { input.setDriving(false); during(); input.setDriving(true); };
const elsewhere = during => { window.dispatchEvent(new Event('blur')); during(); };
const hidden = during => { window.document.hidden = true; window.document.dispatchEvent(new Event('visibilitychange')); during(); window.document.hidden = false; };
describe('keys and the pause screen', () => {
  it.each([S, D])('%s let go of and pressed again there, and still down after it, takes over', code => {
    down(code); run(0.2); F(); run(0.1);
    pause(() => { up(code); down(code); });
    run(DT);
    expect(session.fsd).toBe(false);
  });
  it.each([S, D])('%s held all the way from before F doesn’t', code => {
    down(code); run(0.2); F(); run(0.1);
    pause(() => key('keydown', code, true));
    key('keydown', code, true);
    run(0.5);
    expect(session.fsd).toBe(true);
  });
  it.each([S, D])('%s tapped there doesn’t', code => {
    F(); run(0.2);
    pause(() => { down(code); up(code); });
    run(0.2);
    expect(session.fsd).toBe(true);
  });
});
describe.each([['another window', elsewhere], ['another tab', hidden]])('keys and %s', (_, leave) => {
  it('let go of there: FSD goes on, and a press after it takes over', () => {
    down(S); run(0.2); F(); run(0.1);
    leave(() => {}); run(0.2);
    expect(session.fsd).toBe(true);
    down(S); run(DT);
    expect(session.fsd).toBe(false);
  });
  it('down on coming back, which only shows by its repeating: that could be a new press, so it counts', () => {
    down(S); run(0.2); F(); run(0.1);
    leave(() => {}); key('keydown', S, true); run(DT);
    expect(session.fsd).toBe(false);
  });
});

it('in any order of keys, F, R, Esc and leaving, the hands are on exactly when a press since F is down', () => {
  const rng = makeRng('any order'), pick = list => list[Math.floor(rng() * list.length)];
  const keys = [W, S, A, D, 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'], takes = code => code !== W && code !== 'ArrowUp';
  let checked = 0;
  for (let n = 0; n < 400; n++) {
    const pressed = new Map(); // key: whether it went down since F
    let driving = true, log = '';
    input.clear(); input.setDriving(true); session.setFsd(true, input.read(0));
    for (let k = 0; k < 14; k++) {
      const what = pick(['down', 'down', 'down', 'up', 'up', 'F', 'esc', 'leave', 'R', 'repeat']), code = pick(keys);
      let tapped = false;
      if (what === 'down' && !pressed.has(code)) { down(code); pressed.set(code, true); tapped = driving && takes(code); if (rng() < 0.3) { up(code); pressed.delete(code); } }
      if (what === 'up' && pressed.has(code)) { up(code); pressed.delete(code); }
      if (what === 'repeat' && pressed.has(code)) key('keydown', code, true);
      if (what === 'F' && driving) { F(); if (session.fsd) for (const c of pressed.keys()) pressed.set(c, false); }
      if (what === 'esc') { driving = !driving; input.setDriving(driving); }
      if (what === 'leave') { pick([elsewhere, hidden])(() => {}); pressed.clear(); }
      if (what === 'R') session.toLane();
      log += ` ${what} ${code}`;
      if (!driving) continue;
      const before = session.fsd, wanted = tapped || [...pressed].some(([c, since]) => since && takes(c));
      run(pick([DT, 0.05]));
      if (before) { expect(session.fsd, log).toBe(!wanted); checked++; }
    }
  }
  expect(checked).toBeGreaterThan(1000);
});
