// What Spotify is playing, and the small card that shows it, made as the car's radio.
//
// createMusic keeps the data and knows nothing of the page's looks. Anything can draw
// its `state`: the card does, and so can the screen in the car.

import './music.css';
import { createDotScreen, createReadout } from './dotDisplay.js';
import { element, icon, onChange } from './dom.js';

const EVERY = 2000;             // ms between answers
const AFTER_COMMAND = [300, 900]; // and the first two after a button, as Spotify takes a moment
export const GIVE_UP = 20000;   // ms to wait for the helper, or for Spotify to open. The helper's PLAY_LIMIT is shorter
const TRIES = 3;                // failures in a row before the helper counts as gone
const JUMP = 1;                 // seconds off before the position counts as changed

const NOTHING = { available: false, running: false, playing: false, kind: null, title: '', artist: '', album: '', art: null, duration: 0, problem: null };

// `state` is one lasting object: {available, running, playing, kind: 'track' | 'advert' |
// 'podcast' | 'local' | null, title, artist, album, art, position, duration, problem:
// 'permission' | 'timeout' | 'failed' | 'missing' | null, opening, changing}. Its position, in
// seconds, is always the present one. `changing` is true from next or previous until the answer.
export function createMusic({ fetch = (...args) => globalThis.fetch(...args), now = () => performance.now() } = {}) {
  let known = { position: 0, at: 0 }; // where the song was, and when
  const state = {
    ...NOTHING, opening: false, changing: false,
    get position() {
      const position = known.position + (state.playing ? Math.max(0, now() - known.at) / 1000 : 0);
      return state.duration ? Math.min(position, state.duration) : position;
    },
  };
  const listeners = new Set();
  let started = false, polling = false, timer = null, reading = null;
  let commands = 0, soon = [], misses = 0, silences = 0, openUntil = 0;

  function set({ position = state.position, ...changes }) {
    const jumped = Math.abs(position - state.position) > JUMP;
    let changed = jumped;
    known = { position, at: now() };
    for (const [name, value] of Object.entries(changes)) {
      if (state[name] === value) continue;
      state[name] = value;
      changed = true;
    }
    if (changed) for (const listener of [...listeners]) listener(state);
  }

  // Resolves to the response and its JSON, or throws.
  async function ask(path, options, signal) {
    const limit = new AbortController(), stop = () => limit.abort();
    const timeout = setTimeout(stop, GIVE_UP);
    signal?.addEventListener('abort', stop);
    try {
      const response = await fetch(path, { cache: 'no-store', ...options, signal: limit.signal });
      const isJson = response.headers.get('content-type')?.includes('application/json');
      return { status: response.status, body: isJson ? await response.json() : null };
    } finally { clearTimeout(timeout); }
  }

  function halt() {
    polling = false;
    clearTimeout(timer);
    reading?.abort();
    reading = null;
  }
  function gone() {
    halt();
    set({ ...NOTHING, position: 0, opening: false, changing: false });
  }
  function resume() {
    if (polling || !started || globalThis.document?.hidden) return;
    polling = true;
    misses = 0;
    if (!commands) read();
  }
  function later() {
    clearTimeout(timer);
    if (polling && !commands) timer = setTimeout(read, soon.shift() ?? EVERY);
  }

  async function read() {
    const mine = reading = new AbortController();
    let answer = null;
    try { answer = await ask('/music', {}, mine.signal); } catch { /* counted below */ }
    if (reading !== mine) return; // stopped, or a button was pressed meanwhile
    reading = null;
    if (answer && (answer.status === 403 || answer.status === 404 || !answer.body)) return gone();
    if (answer?.status !== 200) {
      if (++misses >= TRIES) return gone();
    } else {
      misses = 0;
      take(answer.body);
      if (!answer.body.available) return halt();
    }
    later();
  }

  function take(answer) {
    const silent = answer.problem === 'timeout' || answer.problem === 'failed';
    silences = silent ? silences + 1 : 0;
    const starting = state.opening && now() < openUntil;
    // One slow answer is no news. Two in a row are.
    if (silent && (starting || (silences < 2 && state.running && !state.problem))) return set({ changing: false });
    const { available, running, playing, kind = null, title, artist, album, art, duration, problem = null, position } = answer;
    set({ available, running, playing, kind, title, artist, album, art, duration, problem, position,
      changing: false, opening: starting && available && !running });
  }

  async function command(name, body) {
    commands++;
    clearTimeout(timer);
    reading?.abort(); // its answer would be from before the button
    reading = null;
    let result = { ok: false, problem: 'failed' };
    try {
      const answer = await ask(`/music/${name}`, { method: 'POST', ...(body && { body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } }) });
      if (typeof answer.body?.ok === 'boolean') result = answer.body;
    } catch { /* stays a failure */ }
    if (--commands === 0) {
      soon = [...AFTER_COMMAND];
      later();
    }
    return result;
  }

  const refusal = () => !state.available ? 'missing' : !state.running ? 'closed' : state.problem;
  function press(name, changes) {
    const problem = refusal();
    if (problem) return Promise.resolve({ ok: false, problem });
    set(changes());
    return command(name);
  }
  function opening() {
    openUntil = now() + GIVE_UP;
    set({ opening: true });
  }
  async function launch(name, body) {
    if (!state.available) return { ok: false, problem: 'missing' };
    if (!state.running) opening();
    const result = await command(name, body);
    if (!result.ok && state.opening) set({ opening: false });
    return result;
  }

  const onVisibility = () => { if (document.hidden) halt(); else resume(); };

  return {
    state,
    start() {
      if (!started) globalThis.document?.addEventListener('visibilitychange', onVisibility);
      started = true;
      resume();
    },
    stop() {
      started = false;
      globalThis.document?.removeEventListener('visibilitychange', onVisibility);
      halt();
    },
    // These resolve to {ok, problem} and never reject.
    toggle: () => press('toggle', () => ({ playing: !state.playing })),
    next: () => press('next', () => ({ position: 0, changing: true })),
    previous: () => press('previous', () => ({ position: 0, changing: true })),
    open: () => launch('open'),
    play: link => launch('play', { uri: link }),
    // Calls fn(state) when something changes, though not for the position moving on. Returns a way to stop.
    onChange(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}

// What the card should say: null for no card, {heading, brief, text, action} for a message
// (brief is the heading for the radio's window, under "Spotify"), or
// {title, detail, art, playing, canSkip} for something playing.
export function cardView(state) {
  if (!state.available) return null;
  if (state.opening) return { heading: 'Opening Spotify', brief: 'Opening', text: '', action: null };
  if (state.problem === 'permission') return { heading: 'macOS is blocking Spotify', brief: 'Blocked by macOS', action: null,
    text: 'Allow it in System Settings > Privacy & Security > Automation, under the app you started Night Drive from.' };
  if (state.problem) return { heading: 'Spotify isn’t answering', brief: 'Not answering', text: 'If macOS is asking for permission to control Spotify, allow it.', action: null };
  if (!state.running) return { heading: 'Spotify is closed', brief: 'Closed', text: '', action: 'open' };

  const { kind, title, artist, album, art, playing } = state;
  const shown = { art, playing, canSkip: true };
  if (kind === null) return { ...shown, title: 'Nothing playing', detail: '', canSkip: false };
  if (kind === 'advert') return { ...shown, title: 'Advert', detail: title === 'Advertisement' ? '' : title, canSkip: false };
  return { ...shown, title: title || 'Untitled track', detail: artist || album || (kind === 'local' ? 'Local file' : '') };
}

// The same for the radio's window: two lines, and whether there is a time to show.
export function faceOf(state) {
  const view = cardView(state);
  if (!view) return null;
  if (view.heading) return { lines: ['Spotify', view.brief], timed: false, playing: false, dim: false, duration: 0 };
  return { lines: [view.title, view.detail], timed: state.kind !== null, playing: view.playing, dim: state.changing, duration: state.duration };
}

const LINK_PROBLEMS = {
  link: 'That isn’t a Spotify link to a playlist, album, artist or track.',
  permission: 'macOS is blocking Spotify.',
  closed: 'Spotify didn’t open in time. Try again.',
};

export function createMusicCard(root, music) {
  const { state } = music;
  const key = (name, label, onclick, ...children) => element('button', { type: 'button', class: `music-key music-${name}`, title: label, 'aria-label': label, onclick }, ...children);

  // The window is a picture of text, so the text is here as well for whoever can't see it.
  const panel = element('canvas', { 'aria-hidden': 'true' });
  const title = element('div'), detail = element('div'), names = element('div', { class: 'music-unseen' }, title, detail);
  const glass = element('div', { class: 'music-window' }, panel, names);

  const heading = element('div', { class: 'music-unseen' }), says = element('div', { class: 'music-says' });
  const message = element('div', { role: 'status' }, heading, says);

  const input = element('input', { type: 'text', 'aria-label': 'Spotify link', placeholder: 'Playlist, album or track link', autocomplete: 'off', spellcheck: 'false',
    oninput: () => sayError('') });
  const submit = element('button', { type: 'submit', class: 'music-key' }, 'Play');
  const error = element('div', { class: 'music-error', role: 'alert' });
  const form = element('form', { class: 'music-form', hidden: true, onsubmit: playLink }, element('div', { class: 'music-field' }, input, submit), error);

  const previous = key('previous', 'Previous', () => music.previous(), icon('previous'));
  const toggle = key('toggle', 'Play', () => music.toggle(), icon('play'));
  const next = key('next', 'Next', () => music.next(), icon('next'));
  const open = element('button', { type: 'button', class: 'music-key music-open', onclick: () => music.open() }, 'Open Spotify');
  const linkButton = key('link', 'Play a Spotify link', () => showForm(form.hidden), icon('link'));
  const keys = element('div', { class: 'music-keys' }, previous, next, open, linkButton);

  const card = element('section', { class: 'music', 'aria-label': 'Car radio', hidden: true }, toggle, element('div', { class: 'music-side' }, glass, message, form, keys));
  root.append(card);

  // The keys drive the car, so typing stays in the field, a button keeps its own
  // Space and Enter, and a click leaves the focus where it was.
  card.addEventListener('keydown', event => {
    const typing = event.target === input;
    if (typing && event.key === 'Escape') showForm(false);
    if (typing || event.key === ' ' || event.key === 'Enter') event.stopPropagation();
  });
  card.addEventListener('mousedown', event => { if (event.target.closest('button')) event.preventDefault(); });

  function sayError(text) {
    error.textContent = text;
    error.hidden = !text;
    input.setAttribute('aria-invalid', String(!!text));
  }
  function showForm(shown) {
    form.hidden = !shown;
    linkButton.setAttribute('aria-expanded', String(shown));
    sayError('');
    if (shown) input.focus();
    else {
      input.value = '';
      input.blur();
      if (form.contains(document.activeElement)) document.activeElement.blur();
    }
  }
  async function playLink(event) {
    event.preventDefault();
    if (submit.disabled) return;
    if (!input.value.trim()) return input.focus();
    submit.disabled = true;
    submit.setAttribute('aria-busy', 'true');
    submit.textContent = 'Starting';
    const sent = input.value;
    const result = await music.play(sent);
    submit.disabled = false;
    submit.setAttribute('aria-busy', 'false');
    submit.textContent = 'Play';
    if (form.hidden || input.value !== sent) return; // closed or changed while waiting
    if (result.ok) showForm(false);
    else sayError(LINK_PROBLEMS[result.problem] ?? 'Spotify didn’t answer. Try again.');
  }

  // ---- The window ----
  const colours = getComputedStyle(card), lessMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const screen = createDotScreen(panel, { colour: colours.getPropertyValue('--lit'), faint: colours.getPropertyValue('--unlit'), size: parseFloat(colours.getPropertyValue('--dot')), still: () => lessMotion.matches });
  const readout = createReadout(screen, { position: () => state.position });
  // Its room is only known when the page has been laid out, or comes to be again. A new
  // pixel ratio, from zooming or another monitor, also resizes the page.
  let room = 0, fitting = null;
  const fit = () => { if (room && screen.fit(room, devicePixelRatio)) readout.refresh(); };
  // In the next frame, as a new height for the window would be a change of size during one.
  const sizes = new ResizeObserver(([entry]) => {
    room = entry.contentRect.width;
    cancelAnimationFrame(fitting);
    fitting = requestAnimationFrame(fit);
  });
  sizes.observe(glass);
  window.addEventListener('resize', fit);
  lessMotion.addEventListener('change', readout.refresh);
  // Whoever placed the card hides it or lets it fade.
  const look = () => readout.setSeen(!document.hidden && !card.hidden && !root.hidden && !root.hasAttribute('data-faded'));
  const fades = new MutationObserver(look);
  fades.observe(root, { attributes: true, attributeFilter: ['hidden', 'data-faded'] });
  document.addEventListener('visibilitychange', look);

  const setText = node => onChange(text => { node.textContent = text; });
  const show = { title: setText(title), detail: setText(detail), heading: setText(heading),
    hint: onChange(text => { glass.title = text; }),
    says: onChange(text => { says.textContent = text; says.hidden = !text; }),
    playing: onChange(playing => {
      toggle.title = playing ? 'Pause' : 'Play';
      toggle.setAttribute('aria-label', toggle.title);
      toggle.replaceChildren(icon(playing ? 'pause' : 'play'));
    }),
  };

  function render() {
    const view = cardView(state);
    card.hidden = !view;
    look();
    if (!view) return showForm(false);
    const isTrack = view.title !== undefined, canOpen = view.action === 'open';
    names.hidden = !isTrack;
    show.title(isTrack ? view.title : '');
    show.detail(isTrack ? view.detail : '');
    show.hint(isTrack ? [view.title, view.detail].filter(Boolean).join('\n') : '');
    show.heading(isTrack ? '' : view.heading);
    show.says(isTrack ? '' : view.text);
    show.playing(isTrack && view.playing);
    // Keys that can do nothing stay in their places, unlit.
    toggle.disabled = !isTrack;
    previous.disabled = next.disabled = !isTrack || !view.canSkip;
    linkButton.disabled = !isTrack && !canOpen;
    previous.hidden = next.hidden = canOpen;
    open.hidden = !canOpen;
    if (linkButton.disabled && !state.opening && !form.hidden) showForm(false);
    readout.show(faceOf(state));
  }

  sayError('');
  linkButton.setAttribute('aria-expanded', 'false');
  const off = music.onChange(render);
  render();

  return {
    element: card,
    // Brings the window up to date. It does this by itself whenever something on it changes.
    update: readout.tick,
    dispose() {
      off();
      readout.stop();
      sizes.disconnect();
      cancelAnimationFrame(fitting);
      fades.disconnect();
      window.removeEventListener('resize', fit);
      lessMotion.removeEventListener('change', readout.refresh);
      document.removeEventListener('visibilitychange', look);
      card.remove();
    },
  };
}
