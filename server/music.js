// The music helper: a Vite plugin that answers /music in both dev and preview.
//
// It can see what is playing and press buttons, so it only listens to the page it
// serves. Other sites open in the same browser can send requests here too, and a
// site can even point its own name at 127.0.0.1, hence the checks on every request.

import { createHash } from 'node:crypto';
import { artAddress, createSpotify } from './spotify.js';

const BODY_LIMIT = 2048;
const ART_LIMIT = 2 * 1024 * 1024;
const ART_TIMEOUT = 5000;
const REDIRECTS = 3;
const REMEMBERED = 8; // pictures

const LOOPBACK = /^(?:::1|(?:::ffff:)?127\.\d+\.\d+\.\d+)$/;
const COMMANDS = new Set(['toggle', 'next', 'previous', 'open', 'play']);

function allowed(req) {
  const { host = '', origin, 'sec-fetch-site': site } = req.headers;
  const name = /^(127\.0\.0\.1|localhost|\[::1\])(?::(\d+))?$/i.exec(host);
  if (!name || Number(name[2] ?? 80) !== req.socket.localPort) return false;
  if (!LOOPBACK.test(req.socket.remoteAddress ?? '')) return false;
  // Browsers leave Origin out of plain reads, so there Sec-Fetch-Site tells on another page.
  if (origin === undefined ? req.method === 'POST' : origin !== `http://${host.toLowerCase()}`) return false;
  return site === undefined || site === 'same-origin' || (site === 'none' && req.method !== 'POST');
}

function send(res, status, type, body, headers = {}) {
  res.statusCode = status;
  const all = { 'Content-Type': type, 'Cache-Control': 'no-store', 'Cross-Origin-Resource-Policy': 'same-origin', 'X-Content-Type-Options': 'nosniff', ...headers };
  for (const [name, value] of Object.entries(all)) res.setHeader(name, value);
  res.end(body);
}
const sendJson = (res, status, value, headers) => send(res, status, 'application/json; charset=utf-8', JSON.stringify(value), headers);

// The whole body as text, or null when it is over the limit.
async function readBody(req) {
  const parts = [];
  let size = 0;
  for await (const part of req) {
    size += part.length;
    if (size > BODY_LIMIT) return null;
    parts.push(part);
  }
  return Buffer.concat(parts).toString();
}

// Fetches pictures from Spotify's image host and keeps the last few.
export function createArt({ fetch = globalThis.fetch } = {}) {
  const kept = new Map(); // address -> promise of {type, body} or null

  async function load(address) {
    const signal = AbortSignal.timeout(ART_TIMEOUT);
    for (let hop = 0; hop <= REDIRECTS; hop++) {
      const response = await fetch(address, { redirect: 'manual', signal });
      const drop = async () => { await response.body?.cancel(); return null; };
      if (response.status >= 300 && response.status < 400) {
        await drop();
        const to = new URL(response.headers.get('location'), address);
        if (to.protocol !== 'https:' || !(address = artAddress(to.href))) return null;
        continue;
      }
      const type = /^image\/(?:jpeg|png|webp)\b/.exec(response.headers.get('content-type') ?? '')?.[0];
      if (!response.ok || !type || Number(response.headers.get('content-length')) > ART_LIMIT) return drop();
      const parts = [];
      let size = 0;
      for await (const part of response.body) {
        size += part.length;
        if (size > ART_LIMIT) return null; // leaving the loop cancels the rest
        parts.push(part);
      }
      return { type, body: Buffer.concat(parts) };
    }
    return null;
  }

  return {
    async get(address) {
      if (!address?.startsWith('https:') || artAddress(address) !== address) return null;
      if (!kept.has(address)) {
        kept.set(address, load(address).catch(() => null));
        if (kept.size > REMEMBERED) kept.delete(kept.keys().next().value);
      }
      const picture = await kept.get(address);
      if (!picture) kept.delete(address); // so that it can be tried again
      return picture;
    },
  };
}

export function createMusicHandler({ spotify = createSpotify(), art = createArt() } = {}) {
  // Pictures are asked for by a short key, never by address.
  const addresses = new Map();
  let current = null;

  function keyFor(address) {
    if (!address) return current = null;
    const key = createHash('sha256').update(address).digest('hex').slice(0, 16);
    addresses.delete(key);
    addresses.set(key, address);
    if (addresses.size > REMEMBERED) addresses.delete(addresses.keys().next().value);
    return current = key;
  }

  async function answer(req, res, name, query) {
    if (!allowed(req)) return sendJson(res, 403, { error: 'Not allowed' });
    const isCommand = COMMANDS.has(name);
    if (!isCommand && name !== '' && name !== 'art') return sendJson(res, 404, { error: 'No such address' });
    const method = isCommand ? 'POST' : 'GET';
    if (req.method !== method) return sendJson(res, 405, { error: `Use ${method}` }, { Allow: method });

    if (name === '') {
      const { artUrl, ...state } = await spotify.read();
      const key = keyFor(artUrl);
      return sendJson(res, 200, { ...state, art: key && `/music/art?v=${key}` });
    }
    if (name === 'art') {
      const key = new URLSearchParams(query).get('v');
      const picture = await art.get(addresses.get(key ?? current));
      if (!picture) return sendJson(res, 404, { error: 'No picture' });
      // Without a key it is whatever is playing now, which will not stay the same.
      return send(res, 200, picture.type, picture.body, key === null ? {} : { 'Cache-Control': 'private, max-age=3600' });
    }
    const body = await readBody(req);
    if (body === null) return sendJson(res, 413, { error: 'Too long' }, { Connection: 'close' });
    let result;
    if (name === 'play') {
      let uri;
      try { uri = JSON.parse(body)?.uri; } catch { /* the same as no link */ }
      result = await spotify.play(uri);
    } else result = await spotify[name]();
    sendJson(res, result.problem === 'link' ? 400 : result.problem === 'busy' ? 429 : 200, result);
  }

  return (req, res, next) => {
    const [, name, query] = /^\/music(?:\/([^?]*))?(?:\?(.*))?$/.exec(req.url) ?? [null, null];
    if (name === null) return next();
    answer(req, res, name ?? '', query).catch(() => {
      if (res.headersSent) res.destroy();
      else sendJson(res, 500, { error: 'The music helper failed' });
    });
  };
}

export function music(options) {
  const handler = createMusicHandler(options);
  const use = server => { server.middlewares.use(handler); };
  return { name: 'night-drive-music', configureServer: use, configurePreviewServer: use };
}
