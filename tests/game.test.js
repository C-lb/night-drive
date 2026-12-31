import { describe, expect, it } from 'vitest';
import { blinking, createFade, displayOf } from '../src/game/displayState.js';
import { addressFor, asked, choicesFor, CITIES, loadSettings, QUESTIONS, saveSettings, settle } from '../src/game/settings.js';
import { createStalk } from '../src/game/stalk.js';
import { finishedLooks } from '../src/render/city/looks/index.js';

const FIRST = { drive: 'city', landscape: 'rockies', city: 'hongkong', driver: 'fsd', streets: 'empty', quality: 'medium' };
const box = () => { const kept = new Map(); return { getItem: k => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) }; };

describe('settings', () => {
  it('start as the plan has them', () => expect(settle(null)).toEqual(FIRST));
  it('are remembered', () => {
    const store = box(), mine = { ...FIRST, driver: 'hand', quality: 'high' };
    expect(saveSettings(() => store, mine)).toBe(true);
    expect(loadSettings(() => store)).toEqual(mine);
  });
  it('go by the city in the address, where picking another puts it', () => {
    const store = { getItem: () => JSON.stringify({ city: 'hongkong', driver: 'hand', streets: 'light', quality: 'low' }) }, at = 'http://localhost:5320/?seed=3';
    expect(choicesFor(() => store, at).city).toBe('hongkong');
    expect(addressFor(at, 'tokyo')).toBe('http://localhost:5320/?seed=3&city=tokyo');
    expect(choicesFor(() => store, addressFor(at, 'tokyo'))).toEqual({ drive: 'city', city: 'tokyo', landscape: 'rockies', driver: 'hand', streets: 'light', quality: 'low' });
    expect(choicesFor(() => store, addressFor(at, 'atlantis')).city).toBe('hongkong');
  });
  it('go to a roadtrip and back by the address', () => {
    const store = box(), at = 'http://localhost:5320/?city=tokyo', trip = addressFor(at, 'tokyo', 'trip');
    expect(choicesFor(() => store, trip)).toMatchObject({ drive: 'trip', city: 'tokyo', landscape: 'rockies' });
    saveSettings(() => store, choicesFor(() => store, trip));
    expect(choicesFor(() => store, 'http://localhost:5320/').drive).toBe('trip');
    expect(choicesFor(() => store, addressFor(trip, 'hongkong')).drive).toBe('city');
    expect(asked('trip').map(q => q.name)).toEqual(['drive', 'landscape', 'driver', 'quality']); // no traffic there
  });
  it('work without storage, and with nonsense in it', () => {
    const refuse = () => { throw new Error('SecurityError'); };
    expect(saveSettings(refuse, FIRST)).toBe(false);
    expect(loadSettings(refuse)).toEqual(FIRST);
    const store = box();
    for (const text of ['{', 'null', '7', '{"city":"atlantis","quality":"high"}']) {
      store.setItem('night-drive', text);
      expect(loadSettings(() => store).city).toBe('hongkong');
    }
    expect(loadSettings(() => store).quality).toBe('high');
  });
  it('offer only cities that can be driven in', () => {
    const done = JSON.stringify(finishedLooks);
    for (const { value } of CITIES) expect(done).toContain(value);
    for (const { answers, first } of QUESTIONS) expect(answers.map(a => a.value)).toContain(first);
  });
});

describe('fading', () => {
  it('goes after 6 seconds without input, and comes back at a touch', () => {
    const fade = createFade();
    fade.touch(10);
    expect([10, 15.9, 16.1].map(t => fade.shown(t))).toEqual([true, true, false]);
    fade.touch(20);
    expect(fade.shown(20)).toBe(true);
  });
  it('stays while something is kept, and for 6 seconds after', () => {
    const fade = createFade();
    expect(fade.shown(100, true)).toBe(true);
    expect([105, 106.5].map(t => fade.shown(t))).toEqual([true, false]);
  });
});

describe('the driving display', () => {
  const session = { state: { speed: 13.4, indicator: null }, fsd: true, limit: 50 / 3.6, reason: 'Driving', nextTurn: null, time: 0, holding: false }, units = CITIES[0].speed;
  const shown = more => displayOf({ ...session, ...more }, units);
  it('has the speed and the limit in the city’s units', () => expect(shown()).toMatchObject({ speed: 48, unit: 'km/h', limit: 50, next: '' }));
  it('backs up without a minus', () => expect(shown({ state: { speed: -1.4 } }).speed).toBe(5));
  it('says the next turn and how far', () => {
    expect(shown({ nextTurn: { turn: 'left', distance: 123 } })).toMatchObject({ turn: 'left', next: 'Turn left in 120 m' });
    expect(shown({ nextTurn: { turn: 'right', distance: 1 } }).next).toBe('Turn right in 5 m');
    expect(shown({ nextTurn: { turn: 'right', distance: 0 } })).toMatchObject({ turn: 'right', next: '' });
  });
  it('has no turn of FSD’s when a person drives', () => expect(shown({ fsd: false, nextTurn: { turn: 'left', distance: 50 } })).toMatchObject({ turn: null, next: '', doing: 'Driving yourself' }));
  it('blinks in time with the car', () => {
    expect([0, 0.37, 0.39, 0.71, 0.73].map(t => blinking('left', t))).toEqual(['left', 'left', null, null, 'left']);
    expect(blinking(null, 0)).toBeNull();
  });
});

describe('the indicator stalk', () => {
  it('goes on, off again, and to the other side', () => {
    const stalk = createStalk(), on = () => stalk.follow({ heading: 0, steer: 0 });
    stalk.press('left', 0); expect(on()).toBe('left');
    stalk.press('right', 0); expect(on()).toBe('right');
    stalk.press('right', 0); expect(on()).toBeNull();
  });
  it.each([['left', 1], ['right', -1]])('springs back after a turn to the %s, over ±180° too', (way, sign) => {
    const stalk = createStalk();
    let heading = 3 * sign;
    stalk.press(way, heading);
    for (let n = 0; n < 15; n++) { heading += 0.1 * sign; heading = Math.atan2(Math.sin(heading), Math.cos(heading)); expect(stalk.follow({ heading, steer: 0.3 })).toBe(way); }
    expect(stalk.follow({ heading, steer: 0 })).toBeNull();
  });
});
