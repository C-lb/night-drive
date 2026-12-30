import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { clockOf, createReadout, firstRound, isRightToLeft, scrollAt, segmentsLit, shorten, toDots } from '../src/ui/dotDisplay.js';

describe('pictures to dots', () => {
  const dots = (...pixels) => [...toDots(Uint8ClampedArray.from(pixels.flat()))];
  test('a dot is off, dim, bright or full, by how much of it the letter covers', () => {
    expect(dots([255, 255, 255, 0], [255, 255, 255, 20], [255, 255, 255, 90], [255, 255, 255, 150], [255, 255, 255, 255])).toEqual([0, 0, 1, 2, 3]);
  });
  test('an emoji keeps its shape: its dark parts are dimmer than its bright ones, and not gone', () => {
    const [yellow, black] = dots([255, 220, 60, 255], [10, 10, 10, 255]);
    expect(yellow).toBe(3);
    expect(black).toBe(1);
    // Red body, pale window, dark tyre
    expect(dots([214, 40, 40, 255], [190, 225, 240, 255], [40, 40, 48, 255])).toEqual([2, 3, 1]);
    // Brown eyes and a tongue in a yellow face
    expect(dots([255, 205, 70, 255], [100, 60, 20, 255], [230, 90, 90, 255])).toEqual([3, 1, 2]);
  });
  test('a dark emoji on its own is as bright as any other, and white letters beside one stay as they are', () => {
    expect(dots([214, 40, 40, 255], [90, 20, 20, 255])).toEqual([3, 2]);
    expect(dots([214, 40, 40, 255], [255, 255, 255, 150])).toEqual([3, 2]);
  });
  test('pure black is dim, beside a colour and on its own', () => {
    expect(dots([255, 220, 60, 255], [0, 0, 0, 255])).toEqual([3, 1]);
    expect(dots([0, 0, 0, 255], [0, 0, 0, 255], [0, 0, 0, 0])).toEqual([1, 1, 0]);
  });
});

describe('the time and the line', () => {
  test('elapsed time, with hours for a long podcast', () => {
    expect([0, 9.9, 62, 725, 3723].map(clockOf)).toEqual(['0:00', '0:09', '1:02', '12:05', '1:02:03']);
    expect([NaN, -1, undefined].map(clockOf)).toEqual(['0:00', '0:00', '0:00']);
  });
  test('the line is full only at the end, and empty without a length', () => {
    expect(segmentsLit(0, 200, 40)).toBe(0);
    expect(segmentsLit(100, 200, 40)).toBe(20);
    expect(segmentsLit(199, 200, 40)).toBe(39);
    expect(segmentsLit(200, 200, 40)).toBe(40);
    expect(segmentsLit(300, 200, 40)).toBe(40);
    expect(segmentsLit(100, 0, 40)).toBe(0);
  });
});

describe('scrolling', () => {
  const REST = 4000, STEP = 1000 / 30;
  test('not at all when everything fits', () => {
    for (const ms of [0, 5000, 1e6]) expect(scrollAt(ms, [0, 0])).toEqual({ offsets: [0, 0], wait: Infinity });
  });
  test('waits, goes by once at an even pace, and waits again', () => {
    const at = ms => scrollAt(ms, [90, 0]);
    expect(at(0)).toEqual({ offsets: [0, 0], wait: REST });
    expect(at(REST - 1000)).toEqual({ offsets: [0, 0], wait: 1000 });
    expect(at(REST)).toEqual({ offsets: [0, 0], wait: 0 });
    for (const dots of [1, 2, 30, 89]) expect(at(REST + dots * STEP + 1)).toEqual({ offsets: [dots, 0], wait: 0 });
    const end = REST + 90 * STEP;
    expect(at(end + 1).offsets).toEqual([0, 0]);
    expect(at(end + 1).wait).toBeCloseTo(REST - 1);
    expect(at(end + REST + 10 * STEP + 1).offsets).toEqual([10, 0]);
  });
  test('two long lines take turns', () => {
    const second = REST + 90 * STEP + REST;
    expect(scrollAt(second + 5 * STEP + 1, [90, 60])).toEqual({ offsets: [0, 5], wait: 0 });
    for (let ms = 0; ms < 60000; ms += 50) expect(Math.min(...scrollAt(ms, [90, 60]).offsets)).toBe(0);
  });
  test('the first round is over when the last long line has gone by', () => {
    expect(firstRound([0, 0])).toBe(0);
    expect(firstRound([90, 0])).toBeCloseTo(REST + 90 * STEP);
    expect(firstRound([90, 60])).toBeCloseTo(2 * REST + 150 * STEP);
  });
  test('with less motion a long text is shortened to what fits', () => {
    const fits = text => text.length <= 10;
    expect(shorten('Short', fits)).toBe('Short');
    expect(shorten('Lanterns on the Water', fits)).toBe('Lanterns…');
    expect(shorten('海边的灯火一直亮到天明', fits)).toBe('海边的灯火一直亮到…');
    expect(shorten('🌙🌙🌙🌙🌙🌙', fits)).toBe('🌙🌙🌙🌙…'); // never half a character
  });
  test('Hebrew and Arabic run the other way', () => {
    expect(['שלום', '12 مرحبا', 'Hello שלום', '月', ''].map(isRightToLeft)).toEqual([true, true, false, false, false]);
  });
});

describe('when it is drawn', () => {
  let screen, readout, position, travels;
  const face = { lines: ['Glass Harbour', 'The Placeholders'], timed: true, playing: true, dim: false, duration: 200 };
  const pass = ms => vi.advanceTimersByTimeAsync(ms);
  const drawn = () => screen.draw.mock.calls.length, last = () => screen.draw.mock.calls.at(-1)[0];
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('requestAnimationFrame', fn => setTimeout(fn, 16));
    vi.stubGlobal('cancelAnimationFrame', id => clearTimeout(id));
    travels = [0, 0];
    const start = performance.now();
    position = () => 10 + (performance.now() - start) / 1000;
    screen = { segments: 40, write: vi.fn((lines, widest, settled) => [travels[0], settled ? 0 : travels[1]]), draw: vi.fn() };
    readout = createReadout(screen, { position: () => position() });
  });
  afterEach(() => { readout.stop(); vi.useRealTimers(); vi.unstubAllGlobals(); });

  test('at once when told, then once a second for the time', async () => {
    readout.show(face);
    expect(drawn()).toBe(1);
    expect(last()).toMatchObject({ offsets: [0, 0], clock: '0:10', playing: true, lit: 2 });
    await pass(10050); // each second a moment after it begins
    expect(drawn()).toBe(11);
    expect(last().clock).toBe('0:20');
  });
  test('not again for the same thing', () => {
    readout.show(face); readout.show({ ...face, lines: [...face.lines] }); readout.tick();
    expect(drawn()).toBe(1);
    expect(screen.write).toHaveBeenCalledTimes(1);
  });
  test('a press shows at once', () => {
    readout.show(face);
    readout.show({ ...face, playing: false });
    expect(drawn()).toBe(2);
    expect(last().playing).toBe(false);
    position = () => 0;
    readout.show({ ...face, dim: true });
    expect(last()).toMatchObject({ dim: true, clock: '0:00', lit: 0 });
  });
  test('paused, and with nothing to scroll, it sleeps', async () => {
    position = () => 10;
    readout.show({ ...face, playing: false });
    expect(vi.getTimerCount()).toBe(0);
    readout.show({ ...face, playing: true, timed: false });
    expect(last()).toMatchObject({ clock: '', lit: null });
    expect(vi.getTimerCount()).toBe(0);
  });
  test('a long title is drawn once for each dot it moves, and not while it waits', async () => {
    travels = [90, 0];
    position = () => 10;
    readout.show({ ...face, playing: false });
    await pass(3900);
    expect(drawn()).toBe(1);
    await pass(3300);
    expect(drawn()).toBeGreaterThan(88);
    expect(drawn()).toBeLessThanOrEqual(92);
    const after = drawn();
    await pass(3500);
    expect(drawn()).toBe(after);
  });
  test('a new title starts from its beginning, and pausing does not send it back', async () => {
    travels = [90, 0];
    readout.show(face);
    await pass(5000);
    expect(last().offsets[0]).toBeGreaterThan(20);
    readout.show({ ...face, playing: false });
    expect(last().offsets[0]).toBeGreaterThan(20);
    readout.show({ ...face, lines: ['Another', ''] });
    expect(last().offsets[0]).toBe(0);
  });
  test('nothing at all while it cannot be seen, and it is right again at once', async () => {
    travels = [90, 0];
    readout.show(face);
    readout.setSeen(false);
    expect(vi.getTimerCount()).toBe(0);
    const before = drawn();
    readout.show({ ...face, lines: ['Meanwhile', ''] });
    await pass(60000);
    expect(drawn()).toBe(before);
    readout.setSeen(true);
    expect(drawn()).toBe(before + 1);
    expect(last()).toMatchObject({ clock: '1:10', offsets: [0, 0] });
  });
  test('a new size writes the lines again', () => {
    readout.refresh();
    expect(drawn()).toBe(0);
    readout.show(face);
    readout.refresh();
    expect(screen.write).toHaveBeenCalledTimes(2);
    expect(drawn()).toBe(2);
  });
  test('the room kept for the time goes by how long the song is', () => {
    const widest = () => screen.write.mock.calls.at(-1)[1];
    readout.show(face);
    expect(widest()).toBe('0:00');
    readout.show({ ...face, duration: 4000 });
    expect(widest()).toBe('0:00:00');
    readout.show({ ...face, duration: 0 }); // not known, so by the time so far
    expect(widest()).toBe('0:00');
    readout.show({ ...face, timed: false });
    expect(widest()).toBe('');
  });
  test('with no known length the room grows when the time needs it', async () => {
    readout.show({ ...face, duration: 0 });
    const writes = screen.write.mock.calls.length;
    await pass(580000);
    expect(screen.write.mock.calls.length).toBe(writes);
    await pass(11000);
    expect(screen.write.mock.calls.length).toBe(writes + 1);
    expect(screen.write.mock.calls.at(-1)[1]).toHaveLength(5);
  });
  test('it sleeps at the end of a song, and never hurries before it', async () => {
    const start = performance.now(), ticks = vi.fn(() => Math.min(198 + (performance.now() - start) / 1000, 199.9996));
    position = ticks;
    readout.show({ ...face, duration: 199.9996 });
    await pass(2500);
    expect(ticks.mock.calls.length).toBeLessThan(6);
    expect(vi.getTimerCount()).toBe(0);
    position = () => 9.99999; // stuck just short of a second
    ticks.mockClear();
    const still = vi.fn(() => 9.99999);
    position = still;
    readout.show({ ...face, duration: 200 });
    await pass(1000);
    expect(still.mock.calls.length).toBeLessThan(25);
  });
  test('a long artist goes by once for each song, and then rests, shortened', async () => {
    travels = [0, 60];
    position = () => 10;
    const paused = { ...face, playing: false }, settled = () => screen.write.mock.calls.at(-1)[2];
    readout.show(paused);
    expect(settled()).toBe(false);
    await pass(5000);
    expect(last().offsets[1]).toBeGreaterThan(20);
    await pass(2000);
    expect(settled()).toBe(true);
    expect(last().offsets).toEqual([0, 0]);
    expect(vi.getTimerCount()).toBe(0);
    // Still so when the display comes back, or changes size
    readout.setSeen(false); readout.setSeen(true); readout.refresh();
    expect(settled()).toBe(true);
    readout.show({ ...paused, lines: ['The Next Song', face.lines[1]] });
    expect(settled()).toBe(false);
  });
  test('while a long title goes on, in turns', async () => {
    travels = [90, 60];
    position = () => 10;
    readout.show({ ...face, playing: false });
    await pass(60000);
    const moved = screen.draw.mock.calls.map(([frame]) => frame.offsets);
    expect(moved.filter(([, artist]) => artist === 30)).toHaveLength(1);
    expect(moved.filter(([title]) => title === 45).length).toBeGreaterThan(5);
  });
  test('and nothing is left running after it stops', async () => {
    readout.show(face);
    readout.stop();
    expect(vi.getTimerCount()).toBe(0);
  });
});
