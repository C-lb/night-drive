// The whole program, main.js, with only what draws and the screens left out: after the
// graphics device is lost the drive stays stopped and silent, whatever is pressed.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const made = vi.hoisted(() => ({}));
vi.mock('../src/ui/interface.css', () => ({}));
vi.mock('../src/render/renderer.js', () => ({ createRenderer: async () => ({ ok: true, renderer: (made.renderer = {}) }) }));
vi.mock('../src/render/city/city.js', () => ({ paintCity: function* () {} }));
vi.mock('../src/render/solids.js', () => ({ createSolids: () => () => [] }));
vi.mock('../src/stage.js', () => ({
  createStage: () => ({
    city: { stream: { shown: new Map(), waiting: 0 }, fill: function* () {} }, effects: { setPreset() {} }, scaler: { reset() {} }, view: { mode: 'chase', setMode() {} },
    remember() {}, cut() {}, fit: () => false, draw() {},
  }),
}));
vi.mock('../src/ui/display.js', () => ({ createDisplay: () => (made.display = { away: false, cards: {}, show() {}, touch() {}, say() {}, update() {}, setAway(on) { this.away = on; } }) }));
vi.mock('../src/ui/fade.js', () => ({ createFade: () => ({ shown: false, out() {}, in() {} }) }));
vi.mock('../src/ui/startScreen.js', () => ({ createStartScreen: (_, { onStart, choices }) => { made.start = () => onStart(choices); return { show() {}, hide() {} }; } }));
vi.mock('../src/ui/pauseScreen.js', () => ({ createPauseScreen: (_, options) => { Object.assign(made, options); return { show() {}, hide() {} }; } }));
vi.mock('../src/ui/music.js', () => ({ createMusic: () => ({ start() {}, toggle() {}, previous() {}, next() {} }), createMusicCard() {} }));

const silent = { setTargetAtTime() {} };
class Node { constructor() { for (const k of ['gain', 'frequency', 'detune', 'Q']) this[k] = { ...silent }; } connect(to) { return to; } disconnect() {} start() {} stop() {} }
class Context {
  constructor() { made.context = this; Object.assign(this, { state: 'running', sampleRate: 1000, currentTime: 0, destination: {} }); }
  async resume() { this.state = 'running'; }
  async suspend() { this.state = 'suspended'; }
}
const element = () => ({ hidden: false, dataset: {}, textContent: '', addEventListener() {}, focus() {}, replaceChildren(...c) { this.children = c; }, querySelector: () => element() });

let frames = [], clock = 0, page;
const frame = (n = 1) => { for (; n > 0; n--) { clock += 16; const now = frames; frames = []; for (const fn of now) fn(clock); } };
const wait = () => vi.advanceTimersByTimeAsync(1000);
const press = (code, key = code) => { for (const type of ['keydown', 'keyup']) page.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), { code, key })); };
const hide = hidden => { document.hidden = hidden; document.dispatchEvent(new Event('visibilitychange')); };
const now = () => [window.__drive.mode, made.context.state];

beforeAll(async () => {
  vi.useFakeTimers();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const parts = new Map();
  page = new EventTarget();
  vi.stubGlobal('window', page);
  vi.stubGlobal('document', Object.assign(new EventTarget(), {
    hidden: false, activeElement: null, body: { removeAttribute() {} }, createElement: element,
    querySelector(name) { if (!parts.has(name)) parts.set(name, element()); return parts.get(name); },
  }));
  page.document = document;
  vi.stubGlobal('location', { search: '', href: 'http://localhost/', reload() {} });
  vi.stubGlobal('localStorage', { getItem: () => null, setItem() {} });
  vi.stubGlobal('requestAnimationFrame', fn => frames.push(fn));
  vi.stubGlobal('cancelAnimationFrame', id => { frames[id - 1] = () => {}; });
  vi.stubGlobal('AudioContext', Context);
  for (const name of ['GainNode', 'OscillatorNode', 'AudioBufferSourceNode', 'BiquadFilterNode', 'DynamicsCompressorNode']) vi.stubGlobal(name, Node);
  vi.stubGlobal('PeriodicWave', class {});
  vi.stubGlobal('AudioBuffer', class { constructor({ length }) { this.data = new Float32Array(length); } getChannelData() { return this.data; } });
  await import('../src/main.js');
  for (let n = 0; n < 20 && !window.__drive?.ready; n++) { await wait(); frame(2); }
});
afterAll(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('losing the graphics device', () => {
  it('first, all these keys do work: the drive sounds, and stops for a hidden tab and for Esc', async () => {
    expect(window.__drive.mode).toBe('start');
    made.start();
    press('KeyC', 'c');
    frame(5);
    expect(now()).toEqual(['driving', 'running']);
    hide(true); await wait();
    expect(now()).toEqual(['driving', 'suspended']);
    hide(false); await wait();
    expect(now()).toEqual(['driving', 'running']);
    press('Escape'); await wait();
    expect(now()).toEqual(['paused', 'suspended']);
    press('Escape'); await wait();
    expect(now()).toEqual(['driving', 'running']);
  });
  it('stops the drive and the sound', async () => {
    made.renderer.onDeviceLost({ message: 'made up' });
    await wait();
    expect(now()).toEqual(['stopped', 'suspended']);
    expect(document.querySelector('#panel').hidden).toBe(false);
    expect(document.querySelector('#interface').hidden).toBe(true);
  });
  const anything = {
    'a tab switch': () => { hide(true); hide(false); },
    'Esc': () => press('Escape'),
    'Esc again': () => press('Escape'),
    'M': () => press('KeyM', 'm'),
    'M again': () => press('KeyM', 'm'),
    'F': () => press('KeyF', 'f'),
    'a click': () => page.dispatchEvent(new Event('pointerdown')),
    'the buttons of the screens': () => { made.onResume(); made.onLeave(); made.start(); },
  };
  it.each(Object.keys(anything))('%s doesn’t start it again', async name => {
    const { time } = window.__drive;
    anything[name]();
    expect(now()).toEqual(['stopped', 'suspended']);
    frame(5); await wait();
    expect(now()).toEqual(['stopped', 'suspended']);
    expect(window.__drive.time).toBe(time);
    expect(document.querySelector('#interface').hidden).toBe(true);
  });
});
