import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createInput } from '../src/input.js';

const DT = 1 / 120;
let window, input, now;
const key = (type, code, more = {}) => {
  const event = Object.assign(new Event(type, { cancelable: true }), { code, key: code.replace('Key', '').toLowerCase(), repeat: false, ...more });
  if (more.on) Object.defineProperty(event, 'target', { value: { closest: selector => (selector.split(', ').some(s => more.on === s) ? {} : null) } });
  window.dispatchEvent(event);
  return event;
};
const down = (code, more) => key('keydown', code, more), up = (code, more) => key('keyup', code, more);
const hold = seconds => { for (let t = 0; t < seconds; t += DT) now = input.read(DT); return now; };

beforeEach(() => {
  window = Object.assign(new EventTarget(), { document: Object.assign(new EventTarget(), { hidden: false }) });
  input = createInput(window);
  input.setDriving(true);
});

describe('driving keys', () => {
  it.each([['KeyW', 'KeyS', 'KeyA', 'KeyD'], ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']])('%s %s %s %s drive', (w, s, a, d) => {
    down(w); expect(hold(0.1).throttle).toBe(1); up(w);
    down(s); expect(hold(0.1)).toMatchObject({ throttle: 0, brake: 1 }); up(s);
    down(a); expect(hold(1).steer).toBe(-1); up(a);
    down(d); expect(hold(1).steer).toBe(1); up(d);
    expect(hold(1)).toMatchObject({ throttle: 0, brake: 0, steer: 0 });
  });
  it('says which way the keys are at once, and counts presses of the brake and the wheel', () => {
    down('KeyD'); down('KeyD', { repeat: true }); down('KeyW');
    expect(input.read(DT)).toMatchObject({ turning: 1, presses: { brake: 0, steer: 1 } });
    up('KeyD'); down('KeyS'); up('KeyS');
    const { turning, steer, presses } = input.read(0);
    expect([turning, presses]).toEqual([0, { brake: 1, steer: 1 }]);
    expect(steer).toBeGreaterThan(0); // the wheel takes a moment
  });
  it('turns the wheel gradually', () => {
    down('KeyD');
    expect(input.read(DT).steer).toBeLessThan(0.05);
    expect(hold(0.2).steer).toBeLessThan(0.7);
  });
  it('lets go of everything when the window loses the focus or the tab is hidden', () => {
    down('KeyW'); down('KeyA'); hold(0.5);
    window.dispatchEvent(new Event('blur'));
    expect(input.read(DT)).toMatchObject({ throttle: 0, brake: 0, steer: 0 });
    down('KeyW');
    window.document.hidden = true;
    window.document.dispatchEvent(new Event('visibilitychange'));
    expect(input.read(DT).throttle).toBe(0);
  });
  it('lets go when Cmd is, as no keyup comes for keys let go of under it', () => {
    down('KeyW'); up('MetaLeft', { key: 'Meta' });
    expect(input.read(DT).throttle).toBe(0);
  });
  it('does nothing while a screen is open, but counts what is still held after', () => {
    input.setDriving(false);
    expect(down('KeyW').defaultPrevented).toBe(false);
    expect(hold(0.2).throttle).toBe(0);
    input.setDriving(true);
    expect(hold(0.2).throttle).toBe(1);
  });
  it('leaves arrows to a radio button, and everything to a field', () => {
    down('ArrowUp', { on: 'input[type=radio]' });
    down('KeyW', { on: 'textarea' });
    expect(hold(0.1).throttle).toBe(0);
  });
});

describe('the other keys', () => {
  const heard = name => { const fn = vi.fn(); input.onAction(name, fn); return fn; };
  it.each([['KeyF', 'fsd'], ['KeyC', 'camera'], ['KeyR', 'lane'], ['KeyH', 'hideUi'], ['KeyM', 'mute'], ['Escape', 'pause'], ['Space', 'play'], ['Comma', 'previous'], ['Period', 'next']])('%s is %s, once a press', (code, name) => {
    const fn = heard(name);
    down(code); down(code, { repeat: true });
    expect(fn).toHaveBeenCalledTimes(1);
  });
  it('indicates with Q and E', () => {
    const fn = heard('indicate');
    down('KeyQ'); down('KeyE');
    expect(fn.mock.calls).toEqual([['left'], ['right']]);
  });
  it('leaves shortcuts of the browser alone', () => {
    const fn = heard('lane');
    expect(down('KeyR', { metaKey: true }).defaultPrevented).toBe(false);
    expect(fn).not.toHaveBeenCalled();
  });
  it('leaves Space to a button that has the focus', () => {
    const fn = heard('play');
    down('Space', { on: 'button' });
    expect(fn).not.toHaveBeenCalled();
  });
  it('keeps only music, sound and pause while a screen is open', () => {
    const [camera, mute, play] = [heard('camera'), heard('mute'), heard('play')];
    input.setDriving(false);
    down('KeyC'); down('KeyM'); down('Space');
    expect([camera, mute, play].map(f => f.mock.calls.length)).toEqual([0, 1, 1]);
  });
  it('says that there was a key, whatever it was', () => {
    const fn = vi.fn();
    input.onAny(fn);
    down('Tab');
    expect(fn).toHaveBeenCalled();
  });
});
