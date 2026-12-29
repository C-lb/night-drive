// Talks to the Spotify app on this Mac through AppleScript.
//
// The scripts below are fixed. The one thing that ever comes from outside, a
// link to play, is checked and then passed as an argument, never as script text.

import { execFile as nodeExecFile } from 'node:child_process';

const OSASCRIPT = '/usr/bin/osascript';
const TIMEOUT = 3000;     // ms for one osascript
const REUSE = 1000;       // ms for which an answer may be given again
const SETTLE = 1500;      // ms after a command in which Spotify may still describe the old track
const MOST_WAITING = 5;   // commands in the queue before more are turned away
const STARTING = 15000;   // ms to wait for Spotify to come up when a link is played

// The app is named by a variable, and its words are written as raw codes. With a
// plain `tell application "Spotify"`, AppleScript fetches the app's vocabulary
// while compiling, which can start the app before any check has run.
const APP = '  set spot to "com.spotify.client"\n';
const IF_RUNNING = `${APP}  if not (application id spot is running) then return "closed"\n`;

// Text is printed as character codes and numbers as whole numbers, so that nothing in
// a title can break the format and a comma for a decimal point does not matter.
export const READ = `on codes(value)
  if value is missing value then return ""
  set AppleScript's text item delimiters to ","
  return (id of (value as text)) as text
end codes
on whole(n)
  try
    return (n as integer) as text
  end try
  return "0"
end whole
on run
${IF_RUNNING}  set {theState, theLink, theName, theArtist, theAlbum, theArt, spent, total} to {"playing", "", "", "", "", "", 0, 0}
  tell application id spot
    set s to «property pPlS»
    if s is «constant ****kPSS» then
      set theState to "stopped"
    else
      if s is «constant ****kPSp» then set theState to "paused"
      try
        set spent to («property pPos») * 1000
      end try
      try
        set t to «property pTrk»
        try
          set theLink to «property spur» of t
        end try
        try
          set theName to «property pnam» of t
        end try
        try
          set theArtist to «property pArt» of t
        end try
        try
          set theAlbum to «property pAlb» of t
        end try
        try
          set theArt to «property aUrl» of t
        end try
        try
          set total to «property pDur» of t
        end try
      end try
    end if
  end tell
  set out to theState & "|" & whole(spent) & "|" & whole(total)
  repeat with part in {theLink, theName, theArtist, theAlbum, theArt}
    set out to out & "|" & codes(contents of part)
  end repeat
  return out
end run`;

const command = event => `on run
${IF_RUNNING}  tell application id spot to «event ${event}»
  return "done"
end run`;
const TOGGLE = command('spfyPlPs'), NEXT = command('spfyNext'), PREVIOUS = command('spfyPrev');
const PLAY = `on run argv
${IF_RUNNING}  tell application id spot to «event spfyPCtx» (item 1 of argv)
  return "done"
end run`;
const OPEN = `on run
${APP}  tell application id spot to launch
  return "done"
end run`;

const LINK = /^(?:spotify:(track|album|playlist|artist):|(?:https:\/\/)?open\.spotify\.com\/(?:intl-[a-z]{2,5}\/)?(track|album|playlist|artist)\/)([A-Za-z0-9]{22})(\/?(?:\?[^\s#]*)?)$/;

// The spotify: address for a link to a track, album, playlist or artist, or null.
export function parseLink(link) {
  if (typeof link !== 'string' || link.length > 1000) return null;
  const match = LINK.exec(link.trim());
  if (!match || (match[1] && match[4])) return null;
  return `spotify:${match[1] ?? match[2]}:${match[3]}`;
}

// The one host pictures may come from, as an https URL, or null.
export function artAddress(text) {
  let url;
  try { url = new URL(text); } catch { return null; }
  if (url.protocol === 'http:') url.protocol = 'https:';
  return url.origin === 'https://i.scdn.co' && !url.username && !url.password && url.pathname.length > 1 ? url.href : null;
}

const quiet = extra => ({ available: true, running: true, playing: false, kind: null, title: '', artist: '', album: '', artUrl: null,
  position: 0, duration: 0, problem: null, ...extra });
const closed = () => quiet({ running: false });

const KINDS = { ad: 'advert', episode: 'podcast', local: 'local' };
const textFrom = codes => codes === '' ? '' : String.fromCodePoint(...codes.split(',').map(Number));

export function parseState(out) {
  const line = out.trim();
  if (line === 'closed') return closed();
  const parts = line.split('|');
  if (parts.length !== 8 || !/^(playing|paused|stopped)$/.test(parts[0]) || !parts.slice(1, 3).every(n => /^-?\d+$/.test(n))) return quiet({ problem: 'failed' });
  let texts;
  try { texts = parts.slice(3).map(textFrom); } catch { return quiet({ problem: 'failed' }); }
  const [link, title, artist, album, art] = texts;
  const duration = Math.max(0, parts[2] / 1000), position = Math.max(0, parts[1] / 1000);
  return quiet({
    playing: parts[0] === 'playing',
    kind: link || title ? KINDS[link.split(':')[1]] ?? 'track' : null,
    title, artist, album, artUrl: artAddress(art),
    position: duration ? Math.min(position, duration) : position, duration,
  });
}

// What went wrong, going by the number AppleScript gives, since its words follow the system language.
function problemOf(error) {
  if (error.code === 'ENOENT') return 'missing';
  if (error.killed) return 'timeout';
  const number = /\((-\d+)\)\s*$/.exec(error.stderr ?? '')?.[1];
  return { '-1743': 'permission', '-1728': 'missing', '-600': 'closed', '-609': 'closed', '-1712': 'timeout' }[number] ?? 'failed';
}

const answerFor = problem => ({ ok: !problem, problem: problem ?? null });

export function createSpotify({ execFile = nodeExecFile, platform = process.platform, now = () => performance.now(),
  wait = ms => new Promise(resolve => setTimeout(resolve, ms)), timeout = TIMEOUT } = {}) {
  let last = Promise.resolve(); // the end of the queue: one osascript at a time
  let waiting = 0;              // commands in it
  let generation = 0;           // goes up with every command, so that older answers are not kept
  let reading = null, kept = null, freshFrom = -Infinity;

  // Resolves to {out} or {problem}, and never rejects.
  function run(script, ...values) {
    const result = last.then(() => new Promise(resolve => {
      execFile(OSASCRIPT, ['-e', script, ...values], { timeout, killSignal: 'SIGKILL' }, (error, stdout, stderr) => {
        if (error) resolve({ problem: problemOf({ code: error.code, killed: error.killed, stderr: error.stderr ?? stderr }) });
        else resolve({ out: stdout });
      });
    }));
    last = result;
    return result;
  }

  function aged({ state, at }) {
    if (!state.playing) return state;
    const position = state.position + (now() - at) / 1000;
    return { ...state, position: state.duration ? Math.min(position, state.duration) : position };
  }

  async function read() {
    if (platform !== 'darwin') return quiet({ available: false, running: false, problem: 'missing' });
    if (reading) return aged(await reading);
    if (kept && kept.at >= freshFrom && now() - kept.at < REUSE) return aged(kept);
    const asked = generation;
    const mine = reading = run(READ).then(({ out, problem }) => {
      const state = !problem ? parseState(out)
        : problem === 'closed' ? closed()
        : problem === 'missing' ? quiet({ available: false, running: false, problem }) : quiet({ problem });
      const answer = { state, at: now() };
      if (generation === asked) kept = answer;
      if (reading === mine) reading = null;
      return answer;
    });
    return aged(await mine);
  }

  async function send(script, ...values) {
    if (platform !== 'darwin') return answerFor('missing');
    if (waiting >= MOST_WAITING) return answerFor('busy');
    waiting++;
    generation++;
    reading = kept = null;
    const { out, problem } = await run(script, ...values);
    waiting--;
    freshFrom = now() + SETTLE;
    return answerFor(problem ?? (out.trim() === 'closed' ? 'closed' : null));
  }

  // Starting the app can take longer than one osascript is allowed. It goes on
  // starting all the same, so that is no failure.
  async function open() {
    const answer = await send(OPEN);
    return answer.problem === 'timeout' ? answerFor(null) : answer;
  }

  async function play(link) {
    const uri = parseLink(link);
    if (!uri) return answerFor('link');
    const first = await send(PLAY, uri);
    if (first.problem !== 'closed') return first;
    const opened = await open();
    if (!opened.ok) return opened;
    for (const until = now() + STARTING; now() < until;) {
      await wait(500);
      const state = await read();
      if (state.problem === 'permission' || state.problem === 'missing') return answerFor(state.problem);
      if (!state.running || state.problem) continue;
      await wait(1000); // it answers a little before it is ready to play
      return send(PLAY, uri);
    }
    return answerFor('closed');
  }

  return { read, open, play, toggle: () => send(TOGGLE), next: () => send(NEXT), previous: () => send(PREVIOUS) };
}
