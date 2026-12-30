import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { cardView, createMusic, createMusicCard, faceOf } from '../src/ui/music.js';
import { createPage } from './page.js';

const SONG = { available: true, running: true, playing: true, kind: 'track', title: 'Glass Harbour', artist: 'The Placeholders', album: 'Made Up',
  art: '/music/art?v=1', position: 10, duration: 200, problem: null };
const json = (value, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } });

let page, server, music;
beforeEach(() => {
  vi.useFakeTimers();
  page = Object.assign(new EventTarget(), { hidden: false });
  vi.stubGlobal('document', page);
  // A stand-in helper: `server.state` is the truth, and `server.reply` can take over.
  server = { state: { ...SONG }, asked: [], reply: null };
  server.fetch = vi.fn(async (url, options = {}) => {
    const call = { url, method: options.method ?? 'GET', body: options.body, signal: options.signal };
    server.asked.push(call);
    const taken = server.reply?.(call);
    if (taken) return taken;
    return url === '/music' ? json(server.state) : json({ ok: true, problem: null });
  });
  music = createMusic({ fetch: server.fetch, now: () => Date.now() });
});
afterEach(() => { music.stop(); vi.useRealTimers(); vi.unstubAllGlobals(); });

const pass = ms => vi.advanceTimersByTimeAsync(ms);
const reads = () => server.asked.filter(call => call.url === '/music').length;
const setHidden = hidden => { page.hidden = hidden; page.dispatchEvent(new Event('visibilitychange')); };

describe('polling', () => {
  test('every 2 seconds, from the start until it is stopped', async () => {
    expect(music.state.available).toBe(false);
    music.start(); music.start();
    await pass(0);
    expect(reads()).toBe(1);
    expect(music.state).toMatchObject({ available: true, title: 'Glass Harbour', playing: true });
    await pass(6100);
    expect(reads()).toBe(4);
    music.stop();
    await pass(10000);
    expect(reads()).toBe(4);
  });
  test('not while the tab is hidden, and at once when it is back', async () => {
    music.start();
    await pass(100);
    setHidden(true);
    await pass(60000);
    expect(reads()).toBe(1);
    setHidden(false);
    await pass(0);
    expect(reads()).toBe(2);
    await pass(2000);
    expect(reads()).toBe(3);
  });
  test('started in a hidden tab it waits', async () => {
    page.hidden = true;
    music.start();
    await pass(10000);
    expect(reads()).toBe(0);
    setHidden(false);
    await pass(0);
    expect(reads()).toBe(1);
  });
  test('never a second read before the first is answered', async () => {
    server.reply = () => new Promise(() => {});
    music.start();
    await pass(9000);
    expect(reads()).toBe(1);
  });
  test('without a helper it stops: a 404, a page of HTML, or a refusal', async () => {
    for (const reply of [() => new Response('', { status: 404 }), () => new Response('<p>', { headers: { 'content-type': 'text/html' } }), () => json({ error: 'Not allowed' }, 403)]) {
      const from = reads();
      server.reply = reply;
      music.start();
      await pass(30000);
      expect(reads()).toBe(from + 1);
      expect(cardView(music.state)).toBe(null);
      music.stop();
    }
  });
  test('a helper that goes away is given a few tries, then the card goes', async () => {
    music.start();
    await pass(100);
    server.reply = () => Promise.reject(new TypeError('offline'));
    await pass(2000);
    expect(music.state.available).toBe(true);
    await pass(30000);
    expect(music.state.available).toBe(false);
    expect(reads()).toBe(4);
    server.reply = null;
    setHidden(false);
    await pass(0);
    expect(music.state.available).toBe(true);
  });
  test('one slow answer from Spotify keeps the song on the card, two do not', async () => {
    music.start();
    await pass(0);
    server.state = { ...SONG, title: '', playing: false, problem: 'timeout' };
    await pass(2000);
    expect(music.state).toMatchObject({ title: 'Glass Harbour', problem: null });
    await pass(2000);
    expect(music.state.problem).toBe('timeout');
    server.state = { ...SONG };
    await pass(2000);
    expect(music.state).toMatchObject({ title: 'Glass Harbour', problem: null });
  });
});

describe('position', () => {
  test('moves on by itself between answers, and stops at the end', async () => {
    music.start();
    await pass(0);
    const { state } = music;
    expect(state.position).toBeCloseTo(10);
    await pass(1500);
    expect(state.position).toBeCloseTo(11.5);
    server.state = { ...SONG, position: 199.5 };
    await pass(2400);
    expect(state.position).toBe(200);
  });
  test('stands still when paused', async () => {
    server.state.playing = false;
    music.start();
    await pass(1700);
    expect(music.state.position).toBe(10);
  });
});

describe('buttons', () => {
  beforeEach(async () => { music.start(); await pass(100); });

  test('play or pause shows at once, then the truth takes over', async () => {
    music.toggle();
    expect(music.state.playing).toBe(false);
    const at = music.state.position;
    expect(server.asked.at(-1)).toMatchObject({ url: '/music/toggle', method: 'POST' });
    await pass(200);
    expect(music.state.position).toBe(at);
    await pass(200); // Spotify did not pause after all
    expect(music.state.playing).toBe(true);
  });
  test('an answer asked for before the press does not undo it', async () => {
    let late;
    server.reply = call => call.url === '/music' ? new Promise(resolve => { late = resolve; }) : null;
    await pass(2000);
    music.toggle();
    late(json(SONG));
    await pass(50);
    expect(music.state.playing).toBe(false);
  });
  test('next and previous go to the start and wait for the new title', async () => {
    for (const name of ['next', 'previous']) {
      music[name]();
      expect(music.state).toMatchObject({ changing: true });
      expect(music.state.position).toBeLessThan(1);
      server.state = { ...SONG, title: `After ${name}`, position: 0 };
      await pass(500);
      expect(music.state).toMatchObject({ changing: false, title: `After ${name}` });
    }
  });
  test('pressed quickly, each one is sent and nothing is read until the last is done', async () => {
    const from = reads();
    const done = [];
    server.reply = call => call.url === '/music/next' ? new Promise(resolve => done.push(() => resolve(json({ ok: true, problem: null })))) : null;
    music.next(); music.next(); music.next();
    done[0](); done[1]();
    await pass(5000);
    expect(done).toHaveLength(3);
    expect(reads()).toBe(from);
    done[2]();
    await pass(400);
    expect(reads()).toBe(from + 1);
  });
  test('reads twice soon after, as Spotify can be slow to change', async () => {
    const from = reads();
    music.next();
    await pass(1500);
    expect(reads()).toBe(from + 2);
  });
  test('a command that fails settles back and does not throw', async () => {
    server.reply = call => call.method === 'POST' ? Promise.reject(new TypeError('offline')) : null;
    expect(await music.toggle()).toMatchObject({ ok: false });
    await pass(500);
    expect(music.state.playing).toBe(true);
  });
  test('do nothing with no helper or a closed Spotify', async () => {
    server.state = { ...SONG, running: false, playing: false, title: '' };
    await pass(2000);
    const from = server.asked.length;
    for (const name of ['toggle', 'next', 'previous']) expect(await music[name]()).toEqual({ ok: false, problem: 'closed' });
    expect(server.asked.length).toBe(from);
  });
  test('stopping during a command leaves nothing running', async () => {
    music.next();
    music.stop();
    const from = reads();
    await pass(10000);
    expect(reads()).toBe(from);
  });
});

describe('opening and links', () => {
  test('opening shows at once, lasts through a slow start, and ends with the first answer', async () => {
    server.state = { ...SONG, running: false, playing: false, title: '', art: null };
    music.start();
    await pass(0);
    expect(cardView(music.state)).toMatchObject({ heading: 'Spotify is closed', action: 'open' });
    music.open();
    expect(cardView(music.state).heading).toBe('Opening Spotify');
    await pass(3000);
    expect(cardView(music.state).heading).toBe('Opening Spotify');
    server.state = { ...SONG, problem: 'timeout' };
    await pass(4000);
    expect(cardView(music.state).heading).toBe('Opening Spotify');
    server.state = SONG;
    await pass(2000);
    expect(cardView(music.state).title).toBe('Glass Harbour');
  });
  test('and gives up if it never comes', async () => {
    server.state = { ...SONG, running: false, playing: false };
    music.start();
    await pass(0);
    music.open();
    await pass(30000);
    expect(cardView(music.state)).toMatchObject({ heading: 'Spotify is closed', action: 'open' });
  });
  test('a link is sent as JSON, and a bad one comes back as such', async () => {
    music.start();
    await pass(0);
    expect(await music.play(' a "link" ')).toEqual({ ok: true, problem: null });
    expect(JSON.parse(server.asked.at(-1).body)).toEqual({ uri: ' a "link" ' });
    server.reply = call => call.url === '/music/play' ? json({ ok: false, problem: 'link' }, 400) : null;
    expect(await music.play('x')).toEqual({ ok: false, problem: 'link' });
    expect(music.state).toMatchObject({ opening: false, title: 'Glass Harbour' });
  });
});

describe('telling others', () => {
  test('of changes and jumps, not of every answer', async () => {
    const heard = vi.fn();
    const off = music.onChange(heard);
    music.start();
    await pass(0);
    expect(heard).toHaveBeenCalledTimes(1);
    const from = Date.now();
    server.reply = call => call.url === '/music' ? json({ ...SONG, position: 10 + (Date.now() - from) / 1000 }) : null;
    await pass(8000);
    expect(heard).toHaveBeenCalledTimes(1);
    server.reply = () => json({ ...SONG, position: 120 });
    await pass(2000);
    expect(heard).toHaveBeenCalledTimes(2);
    off();
    server.reply = () => json({ ...SONG, title: 'Other' });
    await pass(2000);
    expect(heard).toHaveBeenCalledTimes(2);
  });
});

describe('what the card says', () => {
  const view = change => cardView({ ...SONG, opening: false, changing: false, ...change });
  test('a track', () => {
    expect(view()).toMatchObject({ title: 'Glass Harbour', detail: 'The Placeholders', art: '/music/art?v=1', playing: true, canSkip: true });
  });
  test('an advert, which cannot be skipped', () => {
    expect(view({ kind: 'advert', title: '', artist: '', art: null })).toMatchObject({ title: 'Advert', detail: '', art: null, canSkip: false });
    expect(view({ kind: 'advert', title: 'Placeholder Tea' })).toMatchObject({ title: 'Advert', detail: 'Placeholder Tea' });
  });
  test('a podcast goes by its show', () => {
    expect(view({ kind: 'podcast', artist: '', album: 'A Made Up Show' }).detail).toBe('A Made Up Show');
  });
  test('a file with no details', () => {
    expect(view({ kind: 'local', title: '', artist: '', album: '', art: null })).toMatchObject({ title: 'Untitled track', detail: 'Local file' });
  });
  test('nothing loaded', () => {
    expect(view({ kind: null, title: '', artist: '', album: '', art: null, playing: false })).toMatchObject({ title: 'Nothing playing', canSkip: false });
  });
  test('no permission, and no answer', () => {
    expect(view({ problem: 'permission' })).toMatchObject({ heading: 'macOS is blocking Spotify', action: null });
    expect(view({ problem: 'permission' }).text).toContain('System Settings > Privacy & Security > Automation');
    for (const problem of ['timeout', 'failed']) expect(view({ problem }).heading).toBe('Spotify isn’t answering');
  });
  test('no helper', () => { expect(view({ available: false })).toBe(null); });
});

describe('what the radio lights up', () => {
  const face = change => faceOf({ ...SONG, opening: false, changing: false, ...change });
  test('a track: title, artist and time', () => {
    expect(face()).toEqual({ lines: ['Glass Harbour', 'The Placeholders'], timed: true, playing: true, dim: false, duration: 200 });
    expect(face({ playing: false })).toMatchObject({ timed: true, playing: false });
  });
  test('the old names go dim at once while the track is changing', () => {
    expect(face({ changing: true })).toMatchObject({ lines: ['Glass Harbour', 'The Placeholders'], dim: true });
  });
  test('adverts, podcasts and local files by what is known of them', () => {
    expect(face({ kind: 'advert', title: 'Placeholder Tea', artist: '' })).toMatchObject({ lines: ['Advert', 'Placeholder Tea'], timed: true });
    expect(face({ kind: 'podcast', title: 'Part One', artist: '', album: 'A Made Up Show' }).lines).toEqual(['Part One', 'A Made Up Show']);
    expect(face({ kind: 'local', title: '', artist: '', album: '' }).lines).toEqual(['Untitled track', 'Local file']);
  });
  test('no time when nothing is loaded', () => {
    expect(face({ kind: null, title: '', artist: '', album: '', playing: false })).toMatchObject({ lines: ['Nothing playing', ''], timed: false });
  });
  test('Spotify and what is the matter with it, and never an old song or time', () => {
    const says = change => { const { lines, timed, playing, dim } = face(change); expect({ timed, playing, dim }).toEqual({ timed: false, playing: false, dim: false }); return lines; };
    expect(says({ running: false })).toEqual(['Spotify', 'Closed']);
    expect(says({ running: false, opening: true })).toEqual(['Spotify', 'Opening']);
    expect(says({ problem: 'permission' })).toEqual(['Spotify', 'Blocked by macOS']);
    for (const problem of ['timeout', 'failed']) expect(says({ problem })).toEqual(['Spotify', 'Not answering']);
  });
  test('nothing without a helper', () => { expect(face({ available: false })).toBe(null); });
});

describe('the card on a page', () => {
  let sheet, root, card, screen;
  beforeEach(async () => {
    sheet = createPage(page);
    root = sheet.element('div');
    music.start();
    await pass(0);
    card = createMusicCard(root, music);
    screen = sheet.canvases.find(canvas => card.element.contains(canvas));
    sheet.resize(card.element, 250);
    await pass(50);
  });
  afterEach(() => { card.dispose(); });
  const draws = async ms => { const from = screen.drawn; await pass(ms); return screen.drawn - from; };

  test('draws the time once a second', async () => {
    expect(screen.drawn).toBeGreaterThan(0);
    expect(await draws(5000)).toBe(5);
  });
  test('not while the tab is hidden, though the song goes on, and at once when it is back', async () => {
    // Only the card is told, as the music stops asking by itself
    page.hidden = true; page.dispatchEvent(new Event('visibilitychange'));
    expect(await draws(5000)).toBe(0);
    page.hidden = false;
    const from = screen.drawn;
    page.dispatchEvent(new Event('visibilitychange'));
    expect(screen.drawn).toBe(from + 1);
  });
  test('not while the interface has faded or is hidden', async () => {
    for (const name of ['data-faded', 'hidden']) {
      root.toggleAttribute(name, true);
      expect(await draws(5000)).toBe(0);
      const from = screen.drawn;
      root.toggleAttribute(name, false);
      expect(screen.drawn).toBe(from + 1);
      expect(await draws(3000)).toBe(3);
    }
  });
  test('nothing runs or listens after it is taken away', async () => {
    music.stop();
    card.dispose();
    expect(root.children).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(0);
    page.dispatchEvent(new Event('visibilitychange'));
    root.toggleAttribute('data-faded', true); root.toggleAttribute('data-faded', false);
    expect(await draws(5000)).toBe(0);
  });
  test('the title and artist are there as text, and keys that can do nothing are off', async () => {
    const text = () => card.element.textContent, keys = () => sheet.all(card.element, 'button').filter(key => !key.hidden && !key.closed);
    expect(text()).toContain('Glass Harbour');
    expect(text()).toContain('The Placeholders');
    expect(keys().map(key => [key.getAttribute('aria-label'), key.disabled])).toEqual([['Pause', false], ['Previous', false], ['Next', false], ['Play a Spotify link', false]]);
    server.state = { ...SONG, problem: 'permission' };
    await pass(2000);
    expect(text()).toContain('System Settings > Privacy & Security > Automation');
    expect(text()).not.toContain('Glass Harbour');
    expect(keys().every(key => key.disabled)).toBe(true);
  });
  test('while a link is being sent its key says so, and is marked as busy', async () => {
    const [field] = sheet.all(card.element, 'input'), [form] = sheet.all(card.element, 'form'), send = sheet.all(form, 'button')[0];
    sheet.all(card.element, 'button').find(key => key.getAttribute('aria-label') === 'Play a Spotify link').dispatchEvent(new Event('click'));
    let answer;
    server.reply = call => call.url === '/music/play' ? new Promise(resolve => { answer = resolve; }) : null;
    field.value = 'a link';
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    expect([send.textContent, send.disabled, send.getAttribute('aria-busy')]).toEqual(['Starting', true, 'true']);
    answer(json({ ok: false, problem: 'link' }, 400));
    await pass(0);
    expect([send.textContent, send.disabled, send.getAttribute('aria-busy')]).toEqual(['Play', false, 'false']);
    expect(card.element.textContent).toContain('That isn’t a Spotify link');
  });
});
