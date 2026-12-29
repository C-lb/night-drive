import { execFile as realExecFile } from 'node:child_process';
import { describe, expect, test, vi } from 'vitest';
import { createSpotify, parseLink, parseState, PLAY_LIMIT, READ } from '../server/spotify.js';
import { GIVE_UP } from '../src/ui/music.js';

const codes = text => [...text].map(c => c.codePointAt(0)).join(',');
// What the read script prints for a track.
const printed = ({ state = 'playing', position = 61500, duration = 200000, link = 'spotify:track:0000000000000000000001',
  title = 'Glass Harbour', artist = 'The Placeholders', album = 'Made Up', art = 'https://i.scdn.co/image/abc123' } = {}) =>
  [state, position, duration, ...[link, title, artist, album, art].map(codes)].join('|') + '\n';
const failure = (code, extra = {}) => Object.assign(new Error('Command failed'),
  { code: 1, stderr: `12:34: execution error: Spotify got an error: words in any language (${code})`, ...extra });
const tick = () => new Promise(resolve => setImmediate(resolve));

// Stands in for execFile. Each call waits until it is answered, or uses `reply`.
function stand(reply = null) {
  const calls = [];
  const execFile = (file, args, options, done) => {
    const call = { file, args, options, script: args[1], answer: (out, error = null) => { call.answered = true; done(error, out ?? '', error?.stderr ?? ''); } };
    calls.push(call);
    const now = reply?.(call, calls.length);
    if (now instanceof Error) queueMicrotask(() => call.answer('', now));
    else if (now !== undefined && now !== null) queueMicrotask(() => call.answer(now));
  };
  return { calls, execFile };
}
function make(reply, options = {}) {
  const clock = { t: 0 };
  const stub = stand(reply);
  const waits = [];
  const spotify = createSpotify({ execFile: stub.execFile, platform: 'darwin', now: () => clock.t,
    wait: async ms => { waits.push(ms); clock.t += ms; }, ...options });
  return { ...stub, spotify, clock, waits };
}

describe('what Spotify says', () => {
  test('a track, in seconds, with its art', () => {
    expect(parseState(printed())).toEqual({ available: true, running: true, playing: true, kind: 'track', title: 'Glass Harbour',
      artist: 'The Placeholders', album: 'Made Up', artUrl: 'https://i.scdn.co/image/abc123', position: 61.5, duration: 200, problem: null });
    expect(parseState(printed({ state: 'paused' })).playing).toBe(false);
  });
  test('titles with quotes, newlines, tabs, separators and emoji come through whole', () => {
    for (const title of ['She said "go" \\ \'now\'', 'two\nlines\r\nand\ttabs', 'a|b,c|', '👩‍👩‍👧 é 夜景 \u0000', '  spaced  ', '7'])
      expect(parseState(printed({ title })).title).toBe(title);
  });
  test('closed', () => {
    expect(parseState('closed\n')).toMatchObject({ available: true, running: false, playing: false, title: '', artUrl: null, problem: null });
  });
  test('stopped, with nothing loaded', () => {
    const nothing = parseState(printed({ state: 'stopped', position: 0, duration: 0, link: '', title: '', artist: '', album: '', art: '' }));
    expect(nothing).toMatchObject({ running: true, playing: false, kind: null, title: '', duration: 0, problem: null });
  });
  test('an advert, a podcast and a local file with no art', () => {
    expect(parseState(printed({ link: 'spotify:ad:000000012c', title: '', artist: '', album: '', art: '' })))
      .toMatchObject({ kind: 'advert', title: '', artUrl: null, playing: true });
    expect(parseState(printed({ link: 'spotify:episode:0000000000000000000001', artist: '', album: 'A Show' })))
      .toMatchObject({ kind: 'podcast', artist: '', album: 'A Show' });
    expect(parseState(printed({ link: 'spotify:local:a:b:c:200', art: '' }))).toMatchObject({ kind: 'local', artUrl: null });
  });
  test('art is taken only from the one image host', () => {
    expect(parseState(printed({ art: 'http://i.scdn.co/image/abc' })).artUrl).toBe('https://i.scdn.co/image/abc');
    for (const art of ['https://i.scdn.co.evil.test/image/a', 'https://evil.test/i.scdn.co/', 'file:///etc/passwd', 'https://u:p@i.scdn.co/image/a',
      'https://i.scdn.co:444/image/a', 'nonsense', 'http://127.0.0.1/x'])
      expect(parseState(printed({ art })).artUrl).toBe(null);
  });
  test('a position past the end, and output that makes no sense', () => {
    expect(parseState(printed({ position: 900000 })).position).toBe(200);
    for (const out of ['', 'playing|1', 'playing|x|2|||||', printed().replace('playing', 'dancing'), 'playing|1|2|99999999999||||'])
      expect(parseState(out)).toMatchObject({ available: true, playing: false, problem: 'failed' });
  });
});

describe('running osascript', () => {
  test('goes straight to osascript, with a script that names the app only at run time', async () => {
    const { spotify, calls } = make(() => printed());
    await spotify.read();
    expect(calls).toHaveLength(1);
    expect(calls[0].file).toBe('/usr/bin/osascript');
    expect(calls[0].args).toEqual(['-e', READ]);
    expect(calls[0].options).toMatchObject({ timeout: 3000, killSignal: 'SIGKILL' });
    expect(calls[0].options.shell).toBeFalsy();
  });
  test('no script can start Spotify by being compiled, and all but the opening one look whether it is running before every event', async () => {
    const { spotify, calls } = make(() => printed());
    await spotify.read();
    for (const command of ['toggle', 'next', 'previous', 'open']) await spotify[command]();
    await spotify.play('spotify:track:0000000000000000000001');
    const scripts = [...new Set(calls.map(call => call.script))];
    expect(scripts).toHaveLength(6);
    expect(scripts.filter(script => /\b(launch|activate|run script|reopen)\b/.test(script))).toHaveLength(1);
    for (const script of scripts) {
      // A literal app in a tell block makes AppleScript load its words while compiling, which can launch it.
      expect(script).not.toMatch(/application (id )?"/);
      if (/\blaunch\b/.test(script)) continue;
      const lines = script.split('\n').map(line => line.trim()).filter(line => line !== 'try');
      const events = lines.flatMap((line, i) => line.startsWith('tell ') ? [i] : []);
      expect(events.length).toBeGreaterThan(0);
      expect(events.length).toBeLessThanOrEqual(8);
      for (const i of events) {
        expect(lines[i]).toMatch(/^tell application id spot to /); // one event, not a block of them
        expect(lines[i - 1]).toBe('if not (application id spot is running) then return "closed"');
      }
    }
  });
  test('permission refused, in whatever language', async () => {
    const { spotify } = make(() => failure(-1743));
    expect(await spotify.read()).toMatchObject({ available: true, running: true, playing: false, problem: 'permission' });
    expect(await spotify.toggle()).toEqual({ ok: false, problem: 'permission' });
  });
  test('not installed, and not a Mac', async () => {
    const none = make(() => 'missing\n');
    expect(await none.spotify.read()).toMatchObject({ available: false, running: false, problem: 'missing' });
    expect(await none.spotify.next()).toEqual({ ok: false, problem: 'missing' });
    const { spotify, calls } = make(() => printed(), { platform: 'linux' });
    expect(await spotify.read()).toMatchObject({ available: false });
    expect(await spotify.toggle()).toEqual({ ok: false, problem: 'missing' });
    expect(calls).toHaveLength(0);
    const gone = make(() => Object.assign(new Error('spawn'), { code: 'ENOENT' }));
    expect(await gone.spotify.read()).toMatchObject({ available: false });
  });
  test('something Spotify cannot find is a passing failure, not a missing app', async () => {
    const { spotify } = make(() => failure(-1728));
    expect(await spotify.read()).toMatchObject({ available: true, running: true, problem: 'failed' });
    expect(await spotify.next()).toEqual({ ok: false, problem: 'failed' });
  });
  test('only the running check itself says that the app is missing', async () => {
    const { spotify, calls } = make(() => printed());
    await spotify.read(); await spotify.next(); await spotify.open();
    for (const { script } of calls) {
      expect(script.match(/"missing"/g)).toHaveLength(1);
      expect(script).toMatch(/try\n\s*set here to application id spot is running\n\s*on error number -1728\n\s*return "missing"\n\s*end try/);
    }
  });
  test('an execFile that throws is one failure, not the end of the music', async () => {
    let broken = true;
    const spotify = createSpotify({ platform: 'darwin', execFile: (file, args, options, done) => {
      if (broken) throw new Error('spawn EAGAIN');
      done(null, args[1] === READ ? printed() : 'done\n', '');
    } });
    for (let i = 0; i < 7; i++) expect(await spotify.next()).toEqual({ ok: false, problem: 'failed' });
    expect(await spotify.read()).toMatchObject({ available: true, problem: 'failed' });
    broken = false;
    expect(await spotify.next()).toEqual({ ok: true, problem: null });
    expect((await spotify.read()).title).toBe('Glass Harbour');
  });
  test('quitting halfway through reads as closed', async () => {
    for (const code of [-600, -609]) expect(await make(() => failure(code)).spotify.read()).toMatchObject({ available: true, running: false, problem: null });
  });
  test('anything else is a failure that says nothing of the details', async () => {
    expect(await make(() => failure(-10000)).spotify.read()).toMatchObject({ problem: 'failed', running: true });
  });
  test('an osascript that hangs is killed and reported', async () => {
    const spotify = createSpotify({ platform: 'darwin', timeout: 80, execFile: (file, args, options, done) => realExecFile('/bin/sleep', ['20'], options, done) });
    const from = Date.now();
    expect(await spotify.read()).toMatchObject({ available: true, running: true, problem: 'timeout' });
    expect(Date.now() - from).toBeLessThan(2000);
  });
});

describe('sharing one osascript', () => {
  test('reads at the same time share one answer', async () => {
    const { spotify, calls } = make();
    const both = [spotify.read(), spotify.read(), spotify.read()];
    await tick();
    expect(calls).toHaveLength(1);
    calls[0].answer(printed());
    for (const state of await Promise.all(both)) expect(state.title).toBe('Glass Harbour');
  });
  test('an answer under a second old is used again, moved on by its age', async () => {
    const { spotify, calls, clock } = make(() => printed());
    clock.t = 5000;
    await spotify.read();
    clock.t += 900;
    expect((await spotify.read()).position).toBeCloseTo(62.4);
    expect(calls).toHaveLength(1);
    clock.t += 200;
    await spotify.read();
    expect(calls).toHaveLength(2);
  });
  test('a paused answer is not moved on', async () => {
    const { spotify, clock } = make(() => printed({ state: 'paused' }));
    clock.t = 5000;
    await spotify.read();
    clock.t += 900;
    expect((await spotify.read()).position).toBe(61.5);
  });
  test('never two at once, in the order they came, and a read after a command is a new one', async () => {
    const { spotify, calls } = make();
    const answers = [spotify.read(), spotify.next(), spotify.read(), spotify.toggle()];
    for (let i = 0; i < 4; i++) {
      await tick(); await tick();
      expect(calls).toHaveLength(i + 1);
      calls[i].answer(calls[i].script === READ ? printed({ title: `T${i}` }) : 'done\n');
    }
    const [before, next, after, toggle] = await Promise.all(answers);
    expect([before.title, next, after.title, toggle]).toEqual(['T0', { ok: true, problem: null }, 'T2', { ok: true, problem: null }]);
  });
  test('nothing is reused just after a command', async () => {
    const { spotify, calls, clock } = make(() => printed());
    clock.t = 5000;
    await spotify.read();
    await spotify.next();
    await spotify.read();
    clock.t += 300;
    await spotify.read();
    expect(calls.filter(call => call.script === READ)).toHaveLength(3);
  });
  test('an answer asked for before a command is not reused while the command runs', async () => {
    const { spotify, calls } = make();
    const before = spotify.read(), next = spotify.next();
    await tick();
    calls[0].answer(printed({ title: 'Old' }));
    await before; await tick();
    const during = spotify.read();
    calls[1].answer('done\n');
    await next; await tick();
    calls[2].answer(printed({ title: 'New' }));
    expect((await during).title).toBe('New');
  });
  test('a failed call does not block the next', async () => {
    const { spotify } = make((call, n) => n === 1 ? failure(-10000) : printed());
    await spotify.toggle();
    expect((await spotify.read()).title).toBe('Glass Harbour');
  });
  test('a pile of commands is cut short', async () => {
    const { spotify, calls } = make();
    const all = Array.from({ length: 12 }, () => spotify.next());
    const refused = await Promise.race([all[11], tick().then(() => null)]);
    expect(refused).toEqual({ ok: false, problem: 'busy' });
    for (let i = 0; i < calls.length; i++) { calls[i].answer('done\n'); await tick(); await tick(); }
    expect((await Promise.all(all)).filter(r => r.ok).length).toBe(calls.length);
    expect(calls.length).toBeLessThan(12);
  });
  test('commands to a closed Spotify say so', async () => {
    expect(await make(() => 'closed\n').spotify.next()).toEqual({ ok: false, problem: 'closed' });
  });
});

describe('playing a link', () => {
  const uri = 'spotify:playlist:0000000000000000000001';
  test('the link goes in as an argument, never into the script', async () => {
    const { spotify, calls } = make(() => 'done\n');
    expect(await spotify.play(uri)).toEqual({ ok: true, problem: null });
    expect(calls).toHaveLength(1);
    expect(calls[0].args).toHaveLength(3);
    expect(calls[0].args[2]).toBe(uri);
    expect(calls[0].script).not.toContain(uri);
    expect(calls[0].script).toContain('item 1 of argv');
  });
  test('something that is not a link never gets near osascript', async () => {
    const { spotify, calls } = make(() => 'done\n');
    expect(await spotify.play('spotify:track:x" & quit')).toEqual({ ok: false, problem: 'link' });
    expect(calls).toHaveLength(0);
  });
  test('when closed it opens Spotify, waits until it answers, then plays', async () => {
    let open = false, reads = 0;
    const { spotify, calls } = make(call => {
      if (/\blaunch\b/.test(call.script)) { open = true; return 'done\n'; }
      if (call.script === READ) return open && ++reads > 2 ? printed({ state: 'stopped' }) : 'closed\n';
      return open && reads > 2 ? 'done\n' : 'closed\n';
    });
    expect(await spotify.play(uri)).toEqual({ ok: true, problem: null });
    expect(calls.filter(call => /\blaunch\b/.test(call.script))).toHaveLength(1);
    expect(calls.at(-1).args[2]).toBe(uri);
  });
  test('and gives up if it never does', async () => {
    const { spotify, clock } = make(() => 'closed\n');
    expect(await spotify.play(uri)).toEqual({ ok: false, problem: 'closed' });
    expect(clock.t).toBeLessThan(20000);
  });
  test('the answer always comes before the page stops waiting, and nothing plays after it', async () => {
    expect(PLAY_LIMIT).toBeLessThanOrEqual(GIVE_UP - 2000);
    vi.useFakeTimers();
    try {
      // The slowest start: every osascript takes all of its 3 seconds, and other presses are ahead in the queue.
      for (const ahead of [0, 4]) for (const upAfter of [Infinity, 9000, 11000, 12500, 14000]) {
        const from = Date.now(), started = [];
        const execFile = (file, args, options, done) => {
          started.push({ at: Date.now() - from, plays: args.length > 2 });
          setTimeout(() => {
            const up = Date.now() - from >= upAfter;
            done(null, /\blaunch\b/.test(args[1]) ? 'done\n' : !up ? 'closed\n' : args[1] === READ ? printed({ state: 'stopped' }) : 'done\n', '');
          }, 2990);
        };
        const spotify = createSpotify({ execFile, platform: 'darwin', now: () => Date.now() });
        for (let i = 0; i < ahead; i++) spotify.next();
        let answered = null, result = null;
        spotify.play(uri).then(answer => { answered = Date.now() - from; result = answer; });
        await vi.advanceTimersByTimeAsync(60000);
        expect(answered).toBeLessThanOrEqual(PLAY_LIMIT);
        expect(started.filter(call => call.plays && call.at + 2990 > answered)).toEqual([]);
        if (!result.ok) expect(result.problem).toBe('closed');
      }
    } finally { vi.useRealTimers(); }
  });
});

describe('links', () => {
  const id = '4uLU6hMCjMI75M1A2tKUQC';
  test('the kinds that can be played', () => {
    for (const kind of ['track', 'album', 'playlist', 'artist']) {
      const uri = `spotify:${kind}:${id}`;
      for (const link of [uri, `https://open.spotify.com/${kind}/${id}`, `https://open.spotify.com/${kind}/${id}?si=ab_c-1&x=%20`,
        `https://open.spotify.com/intl-pt/${kind}/${id}`, `  open.spotify.com/${kind}/${id}/\n`]) expect(parseLink(link)).toBe(uri);
    }
  });
  test('and everything else is refused', () => {
    for (const link of ['', null, 7, {}, [`spotify:track:${id}`], `spotify:episode:${id}`, `spotify:track:${id}x`, 'spotify:track:short', `spotify:track:${id}\nquit`,
      `http://evil.test/open.spotify.com/track/${id}`, `https://open.spotify.com.evil.test/track/${id}`, `https://open.spotify.com@evil.test/track/${id}`,
      `https://open.spotify.com/track/${id}/../x`, `https://open.spotify.com/user/x`, `javascript:spotify:track:${id}`, `-e spotify:track:${id}`,
      `spotify:track:${id}" & do shell script "x`, `https://open.spotify.com/track/${id}?` + 'a'.repeat(5000)]) expect(parseLink(link)).toBe(null);
  });
});

// The real osascript, on text of our own and without Spotify: do odd titles survive it?
test.skipIf(process.platform !== 'darwin')('text survives AppleScript itself', async () => {
  const titles = ['She said "go" \\ \'now\'', 'two\nlines\r\nand\ttabs', 'a|b,c', '👩‍👩‍👧 é 夜景', 'x', ''];
  const script = READ.slice(0, READ.indexOf('on run')) + `on run argv
    set out to "playing|" & whole(12.5 * 1000) & "|" & whole(200000)
    repeat with t in argv
      set out to out & "|" & codes(contents of t)
    end repeat
    return out
  end run`;
  for (const title of titles) {
    const out = await new Promise((resolve, reject) => realExecFile('/usr/bin/osascript', ['-e', script, '', title, title, '', ''],
      (error, stdout) => error ? reject(error) : resolve(stdout)));
    expect(parseState(out)).toMatchObject({ title, artist: title, position: 12.5, duration: 200, problem: null });
  }
}, 20000);
