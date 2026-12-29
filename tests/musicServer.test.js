import http from 'node:http';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { createServer, preview } from 'vite';
import { createArt, createMusicHandler, music } from '../server/music.js';
import config from '../vite.config.js';

const closers = [];
afterEach(async () => { for (const close of closers.splice(0)) await close(); });

const STATE = { available: true, running: true, playing: true, kind: 'track', title: 'Glass Harbour', artist: 'The Placeholders', album: 'Made Up',
  artUrl: 'https://i.scdn.co/image/abc', position: 1, duration: 2, problem: null };
const standIn = (state = STATE) => {
  const ok = () => vi.fn(async () => ({ ok: true, problem: null }));
  return { read: vi.fn(async () => state), toggle: ok(), next: ok(), previous: ok(), open: ok(), play: ok() };
};
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
const picture = (body = PNG, headers = {}, status = 200) => new Response(status < 300 ? body : null, { status, headers: { 'content-type': 'image/png', ...headers } });

async function serve(spotify = standIn(), fetch = vi.fn(async () => picture())) {
  const handler = createMusicHandler({ spotify, art: createArt({ fetch }) });
  const server = http.createServer((req, res) => handler(req, res, () => { res.statusCode = 299; res.end('passed on'); }));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  closers.push(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
  return { spotify, fetch, port: server.address().port };
}
// Node's own http, since fetch will not let us set Host or Origin.
function ask(port, method, path, { headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const request = http.request({ host: '127.0.0.1', port, method, path, headers: { host: `127.0.0.1:${port}`, ...headers } }, response => {
      const parts = [];
      response.on('data', part => parts.push(part));
      response.on('end', () => {
        const bytes = Buffer.concat(parts);
        let json = null;
        try { json = JSON.parse(bytes.toString()); } catch { /* not JSON */ }
        resolve({ status: response.statusCode, headers: response.headers, bytes, json });
      });
    });
    request.on('error', reject);
    request.end(body);
  });
}
const own = port => ({ origin: `http://127.0.0.1:${port}` });
const untouched = spotify => { for (const fn of Object.values(spotify)) expect(fn).not.toHaveBeenCalled(); };

describe('answers', () => {
  test('GET /music has the agreed fields and keeps the picture address to itself', async () => {
    const { port } = await serve();
    const { status, json, headers } = await ask(port, 'GET', '/music');
    expect(status).toBe(200);
    expect(json).toMatchObject({ available: true, running: true, playing: true, kind: 'track', title: 'Glass Harbour', artist: 'The Placeholders',
      album: 'Made Up', position: 1, duration: 2, problem: null });
    expect(json.art).toMatch(/^\/music\/art\?v=\w+$/);
    expect(json).not.toHaveProperty('artUrl');
    expect(headers['cache-control']).toBe('no-store');
    expect(headers['cross-origin-resource-policy']).toBe('same-origin');
    expect(headers['x-content-type-options']).toBe('nosniff');
  });
  test('each button reaches its command', async () => {
    const { port, spotify } = await serve();
    for (const name of ['toggle', 'next', 'previous', 'open']) {
      expect(await ask(port, 'POST', `/music/${name}`, { headers: own(port) })).toMatchObject({ status: 200, json: { ok: true } });
      expect(spotify[name]).toHaveBeenCalledTimes(1);
    }
    await ask(port, 'POST', '/music/play', { headers: own(port), body: '{"uri":"spotify:track:x"}' });
    expect(spotify.play).toHaveBeenCalledWith('spotify:track:x');
  });
  test('a bad link is a 400', async () => {
    const spotify = standIn();
    spotify.play = vi.fn(async () => ({ ok: false, problem: 'link' }));
    const { port } = await serve(spotify);
    for (const body of ['{"uri":"x"}', '{}', 'null'])
      expect(await ask(port, 'POST', '/music/play', { headers: own(port), body })).toMatchObject({ status: 400, json: { ok: false, problem: 'link' } });
    expect(await ask(port, 'POST', '/music/play', { headers: own(port), body: '{oops' })).toMatchObject({ status: 400 });
  });
  test('a body over the cap is refused', async () => {
    const { port, spotify } = await serve();
    expect((await ask(port, 'POST', '/music/play', { headers: own(port), body: 'x'.repeat(5000) })).status).toBe(413);
    expect((await ask(port, 'POST', '/music/play', { headers: { ...own(port), 'transfer-encoding': 'chunked' }, body: 'x'.repeat(5000) })).status).toBe(413);
    untouched(spotify);
  });
  test('the wrong method, unknown routes, and paths that are not ours', async () => {
    const { port, spotify } = await serve();
    expect((await ask(port, 'GET', '/music/next')).status).toBe(405);
    expect((await ask(port, 'POST', '/music', { headers: own(port) })).status).toBe(405);
    expect((await ask(port, 'GET', '/music/quit')).status).toBe(404);
    expect((await ask(port, 'GET', '/music/constructor')).status).toBe(404);
    for (const path of ['/', '/musical', '/src/ui/music.js']) expect((await ask(port, 'GET', path)).status).toBe(299);
    untouched(spotify);
  });
  test('a command that throws is a plain 500', async () => {
    const spotify = standIn();
    spotify.read = async () => { throw new Error('secret path'); };
    const { port } = await serve(spotify);
    const answer = await ask(port, 'GET', '/music');
    expect(answer.status).toBe(500);
    expect(answer.bytes.toString()).not.toContain('secret');
  });
});

describe('other sites', () => {
  test('a foreign Host is refused, whatever it asks', async () => {
    const { port, spotify } = await serve();
    for (const host of ['evil.test', `evil.test:${port}`, '127.0.0.1', `127.0.0.1:${port + 1}`, `localhost.evil.test:${port}`, `127.0.0.1:${port}@evil.test`, `0.0.0.0:${port}`, ''])
      for (const [method, path] of [['GET', '/music'], ['GET', '/music/art'], ['POST', '/music/next']])
        expect((await ask(port, method, path, { headers: { host, origin: `http://${host}` } })).status).toBe(403);
    untouched(spotify);
  });
  test('all three names for this machine work', async () => {
    const { port } = await serve();
    for (const host of [`127.0.0.1:${port}`, `localhost:${port}`, `LOCALHOST:${port}`, `[::1]:${port}`]) {
      expect((await ask(port, 'GET', '/music', { headers: { host } })).status).toBe(200);
      expect((await ask(port, 'POST', '/music/next', { headers: { host, origin: `http://${host.toLowerCase()}` } })).status).toBe(200);
    }
  });
  test('a POST needs our own Origin', async () => {
    const { port, spotify } = await serve();
    for (const origin of [undefined, 'null', 'http://evil.test', `https://127.0.0.1:${port}`, `http://127.0.0.1:${port + 1}`, `http://localhost:${port}`, `http://127.0.0.1:${port}.evil.test`])
      for (const path of ['/music/toggle', '/music/open', '/music/play'])
        expect((await ask(port, 'POST', path, { headers: origin ? { origin } : {}, body: '{"uri":"x"}' })).status).toBe(403);
    untouched(spotify);
  });
  test('reads from another page are refused too, without asking Spotify', async () => {
    const { port, spotify } = await serve();
    for (const headers of [{ origin: 'http://evil.test' }, { origin: `http://localhost:${port + 1}` }, { 'sec-fetch-site': 'cross-site' }, { 'sec-fetch-site': 'same-site' }])
      for (const path of ['/music', '/music/art']) expect((await ask(port, 'GET', path, { headers })).status).toBe(403);
    untouched(spotify);
    for (const site of ['same-origin', 'none']) expect((await ask(port, 'GET', '/music', { headers: { 'sec-fetch-site': site } })).status).toBe(200);
  });
  test('a connection from another machine is refused even with the right headers', async () => {
    const spotify = standIn();
    const handler = createMusicHandler({ spotify, art: createArt({ fetch: vi.fn() }) });
    for (const [remoteAddress, status] of [['192.168.1.9', 403], ['::ffff:10.0.0.2', 403], [undefined, 403], ['::ffff:127.0.0.1', 200], ['::1', 200]]) {
      const res = { headers: {}, setHeader() {}, end() { this.done(); } };
      const finished = new Promise(resolve => { res.done = resolve; });
      handler({ method: 'GET', url: '/music', headers: { host: '127.0.0.1:5320' }, socket: { remoteAddress, localPort: 5320 } }, res, () => {});
      await finished;
      expect(res.statusCode).toBe(status);
    }
  });
});

describe('album art', () => {
  const current = async port => (await ask(port, 'GET', '/music')).json.art;
  test('comes from the image host, once', async () => {
    const { port, fetch } = await serve();
    const art = await current(port);
    const answer = await ask(port, 'GET', art);
    expect(answer).toMatchObject({ status: 200, headers: { 'content-type': 'image/png' } });
    expect(answer.headers['cross-origin-resource-policy']).toBe('same-origin');
    expect(answer.bytes.equals(PNG)).toBe(true);
    await ask(port, 'GET', art);
    expect((await ask(port, 'GET', '/music/art')).status).toBe(200);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0][0]).toBe('https://i.scdn.co/image/abc');
    expect(fetch.mock.calls[0][1]).toMatchObject({ redirect: 'manual' });
  });
  test('may be kept under its own key, but not as "whatever is playing"', async () => {
    const { port } = await serve();
    expect((await ask(port, 'GET', await current(port))).headers['cache-control']).toBe('private, max-age=3600');
    expect((await ask(port, 'GET', '/music/art')).headers['cache-control']).toBe('no-store');
  });
  test('an address from the request is never fetched', async () => {
    const { port, fetch } = await serve();
    expect((await ask(port, 'GET', '/music/art')).status).toBe(404); // nothing has played yet
    await current(port);
    expect((await ask(port, 'GET', '/music/art?v=https://evil.test/')).status).toBe(404);
    expect(fetch).not.toHaveBeenCalled();
  });
  test('no art, no address', async () => {
    const { port } = await serve(standIn({ ...STATE, artUrl: null }));
    expect(await current(port)).toBe(null);
    expect((await ask(port, 'GET', '/music/art')).status).toBe(404);
  });
  const fetchArt = fetch => createArt({ fetch }).get('https://i.scdn.co/image/abc');
  test('only the image host is ever asked', async () => {
    const fetch = vi.fn(async () => picture());
    for (const url of ['http://i.scdn.co/image/a', 'https://evil.test/a', 'https://i.scdn.co.evil.test/a', 'https://i.scdn.co:8443/a', 'https://a@i.scdn.co/a', 'nope'])
      expect(await createArt({ fetch }).get(url)).toBe(null);
    expect(fetch).not.toHaveBeenCalled();
  });
  test('redirects are followed on the same host and nowhere else', async () => {
    const to = location => vi.fn(async url => url.endsWith('/abc') ? picture(null, { location }, 302) : picture());
    expect(await fetchArt(to('/image/other'))).toMatchObject({ type: 'image/png' });
    for (const location of ['https://evil.test/x', 'http://i.scdn.co/x', '//evil.test/x', 'http://127.0.0.1:5320/music/art']) {
      const fetch = to(location);
      expect(await fetchArt(fetch)).toBe(null);
      expect(fetch).toHaveBeenCalledTimes(1);
    }
    const loop = vi.fn(async () => picture(null, { location: '/image/abc' }, 302));
    expect(await fetchArt(loop)).toBe(null);
    expect(loop.mock.calls.length).toBeLessThan(6);
  });
  test('2MB is the most, declared or not', async () => {
    const MB2 = 2 * 1024 * 1024;
    let sent = 0;
    const endless = () => new ReadableStream({ pull(c) { sent += 65536; c.enqueue(new Uint8Array(65536)); } });
    expect(await fetchArt(async () => picture(endless()))).toBe(null);
    expect(sent).toBeLessThan(MB2 + 65536 * 4);
    expect(await fetchArt(async () => picture(PNG, { 'content-length': String(MB2 + 1) }))).toBe(null);
    expect((await fetchArt(async () => picture(new Uint8Array(MB2)))).body.length).toBe(MB2);
  });
  test('only pictures, and a failure is just no picture', async () => {
    expect(await fetchArt(async () => picture('<script>', { 'content-type': 'text/html' }))).toBe(null);
    expect(await fetchArt(async () => picture('<svg/>', { 'content-type': 'image/svg+xml' }))).toBe(null);
    expect(await fetchArt(async () => picture(null, {}, 404))).toBe(null);
    expect(await fetchArt(async () => { throw new Error('offline'); })).toBe(null);
  });
});

describe('in Vite', () => {
  test('the app listens on this machine only, on 5320', () => {
    for (const part of [config.server, config.preview]) expect(part).toEqual({ host: '127.0.0.1', port: 5320, strictPort: false });
    expect(config.plugins.flat().map(plugin => plugin.name)).toContain('night-drive-music');
  });
  test('dev and preview both answer, and both refuse a page on another port', async () => {
    const root = mkdtempSync(join(tmpdir(), 'night-drive-'));
    writeFileSync(join(root, 'index.html'), '<p>hello');
    const where = { host: '127.0.0.1', port: 0 };
    const common = { configFile: false, root, logLevel: 'silent', build: { outDir: root } };
    const dev = await createServer({ ...common, plugins: [music({ spotify: standIn() })], server: { ...where, ws: false }, optimizeDeps: { noDiscovery: true } });
    await dev.listen();
    closers.push(() => dev.close());
    const built = await preview({ ...common, plugins: [music({ spotify: standIn() })], preview: where });
    closers.push(() => built.close());
    for (const { httpServer } of [dev, built]) {
      const { port, address } = httpServer.address();
      expect(address).toBe('127.0.0.1');
      expect(await ask(port, 'GET', '/music')).toMatchObject({ status: 200, json: { title: 'Glass Harbour' } });
      const other = await ask(port, 'GET', '/music', { headers: { origin: 'http://localhost:1' } });
      expect(other.status).toBe(403);
      expect(other.bytes.toString()).not.toContain('Glass');
      expect((await ask(port, 'GET', '/music', { headers: { host: 'evil.test' } })).status).toBe(403);
      expect((await ask(port, 'POST', '/music/next', { headers: own(port) })).json).toEqual({ ok: true, problem: null });
    }
  });
});
