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
export const PLAY_LIMIT = 17000; // ms from asking for a link to an answer, whatever happens. The page waits GIVE_UP, which is longer

// The app is named by a variable, and its words are written as raw codes. With a
// plain `tell application "Spotify"`, AppleScript fetches the app's vocabulary
// while compiling, which can start the app before any check has run.
const APP = '  set spot to "com.spotify.client"\n';
// Only this first look can tell that the app is not installed. The same error number
// later on just means that Spotify could not find something it was asked for.
const INSTALLED = `${APP}  try
    set here to application id spot is running
  on error number -1728
    return "missing"
  end try
`;
// An event sent to an app that has quit starts it again, so this stands before each one.
// What is left is Spotify quitting in the instant between this line and the event after it.
const STILL = '  if not (application id spot is running) then return "closed"\n';
const ask = event => `${STILL}  tell application id spot to ${event}\n`;
// Something Spotify may have no answer to. Without one the variable keeps its value.
const tryTo = event => `${STILL}  try\n    tell application id spot to ${event}\n  end try\n`;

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
${INSTALLED}  set {theLink, theName, theArtist, theAlbum, theArt, spent, total} to {"", "", "", "", "", 0, 0}
${ask('set s to «property pPlS»')}  if s is «constant ****kPSS» then return "stopped|0|0|||||"
  set theState to "playing"
  if s is «constant ****kPSp» then set theState to "paused"
${[['spent', '(«property pPos») * 1000'],
    ['theLink', '«property spur» of «property pTrk»'], ['theName', '«property pnam» of «property pTrk»'],
    ['theArtist', '«property pArt» of «property pTrk»'], ['theAlbum', '«property pAlb» of «property pTrk»'],
    ['theArt', '«property aUrl» of «property pTrk»'], ['total', '«property pDur» of «property pTrk»'],
  ].map(([name, value]) => tryTo(`set ${name} to ${value}`)).join('')}  set out to theState & "|" & whole(spent) & "|" & whole(total)
  repeat with part in {theLink, theName, theArtist, theAlbum, theArt}
    set out to out & "|" & codes(contents of part)
  end repeat
  return out
end run`;

const command = event => `on run argv
${INSTALLED}${ask(event)}  return "done"
end run`;
const TOGGLE = command('«event spfyPlPs»'), NEXT = command('«event spfyNext»'), PREVIOUS = command('«event spfyPrev»');
const PLAY = command('«event spfyPCtx» (item 1 of argv)');
const OPEN = `on run
${INSTALLED}  tell application id spot to launch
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
const missing = () => quiet({ available: false, running: false, problem: 'missing' });

const KINDS = { ad: 'advert', episode: 'podcast', local: 'local' };
const textFrom = codes => codes === '' ? '' : String.fromCodePoint(...codes.split(',').map(Number));

export function parseState(out) {
  const line = out.trim();
  if (line === 'closed') return closed();
  if (line === 'missing') return missing();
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
  return { '-1743': 'permission', '-600': 'closed', '-609': 'closed', '-1712': 'timeout' }[number] ?? 'failed';
}

const answerFor = problem => ({ ok: !problem, problem: problem ?? null });

export function createSpotify({ execFile = nodeExecFile, platform = process.platform, now = () => performance.now(),
  wait = ms => new Promise(resolve => setTimeout(resolve, ms)), timeout = TIMEOUT } = {}) {
  let last = Promise.resolve(); // the end of the queue: one osascript at a time
  let waiting = 0;              // commands in it
  let generation = 0;           // goes up with every command, so that older answers are not kept
  let reading = null, kept = null, freshFrom = -Infinity;

  // Resolves to {out} or {problem}, and never rejects, or everything after it in the queue
  // would fail too. It does not start if it might not be done by `until`.
  function run(script, values = [], until = Infinity) {
    const result = last.then(() => new Promise(resolve => {
      if (now() + timeout > until) return resolve({ problem: 'timeout' });
      try {
        execFile(OSASCRIPT, ['-e', script, ...values], { timeout, killSignal: 'SIGKILL' }, (error, stdout, stderr) => {
          if (error) resolve({ problem: problemOf({ code: error.code, killed: error.killed, stderr: error.stderr ?? stderr }) });
          else resolve({ out: stdout });
        });
      } catch { resolve({ problem: 'failed' }); }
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
    if (platform !== 'darwin') return missing();
    if (reading) return aged(await reading);
    if (kept && kept.at >= freshFrom && now() - kept.at < REUSE) return aged(kept);
    const asked = generation;
    const mine = reading = run(READ).then(({ out, problem }) => {
      const state = !problem ? parseState(out)
        : problem === 'closed' ? closed()
        : problem === 'missing' ? missing() : quiet({ problem });
      const answer = { state, at: now() };
      if (generation === asked) kept = answer;
      if (reading === mine) reading = null;
      return answer;
    });
    return aged(await mine);
  }

  async function send(script, values, until) {
    if (platform !== 'darwin') return answerFor('missing');
    if (waiting >= MOST_WAITING) return answerFor('busy');
    waiting++;
    generation++;
    reading = kept = null;
    const { out, problem } = await run(script, values, until);
    waiting--;
    freshFrom = now() + SETTLE;
    return answerFor(problem ?? (/^(?:closed|missing)$/.exec(out.trim())?.[0]));
  }

  // Starting the app can take longer than one osascript is allowed. It goes on
  // starting all the same, so that is no failure.
  async function open(until) {
    const answer = await send(OPEN, [], until);
    return answer.problem === 'timeout' ? answerFor(null) : answer;
  }

  async function playBy(until, uri) {
    const first = await send(PLAY, [uri], until);
    if (first.problem !== 'closed') return first;
    const opened = await open(until);
    if (!opened.ok) return opened;
    while (now() + timeout <= until) {
      await wait(500);
      const state = await read();
      if (state.problem === 'permission' || state.problem === 'missing') return answerFor(state.problem);
      if (!state.running || state.problem) continue;
      await wait(1000); // it answers a little before it is ready to play
      const played = await send(PLAY, [uri], until);
      return played.problem === 'timeout' ? answerFor('closed') : played;
    }
    return answerFor('closed');
  }

  // Answers within PLAY_LIMIT even when the queue is long. By then playBy starts
  // nothing more, so no song comes on after the page has been told that it failed.
  async function play(link) {
    const uri = parseLink(link);
    if (!uri) return answerFor('link');
    let alarm;
    const late = new Promise(resolve => { alarm = setTimeout(() => resolve(answerFor('closed')), PLAY_LIMIT); });
    const answer = await Promise.race([playBy(now() + PLAY_LIMIT, uri), late]);
    clearTimeout(alarm);
    return answer;
  }

  return { read, open: () => open(), play, toggle: () => send(TOGGLE), next: () => send(NEXT), previous: () => send(PREVIOUS) };
}
