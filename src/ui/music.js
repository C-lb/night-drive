// What Spotify is playing, and the small card that shows it.
//
// createMusic keeps the data and knows nothing of the page's looks. Anything can draw
// its `state`: the card does, and so can the screen in the car.

import './music.css';
import { element, icon, onChange } from './dom.js';

const EVERY = 2000;             // ms between answers
const AFTER_COMMAND = [300, 900]; // and the first two after a button, as Spotify takes a moment
export const GIVE_UP = 20000;   // ms to wait for the helper, or for Spotify to open. The helper's PLAY_LIMIT is shorter
const TRIES = 3;                // failures in a row before the helper counts as gone
const PICTURE_AGAIN = 4000;     // ms before a picture that failed is tried once more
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

// What the card should say: null for no card, {heading, text, action} for a message, or
// {title, detail, art, playing, canSkip} for something playing.
export function cardView(state) {
  if (!state.available) return null;
  if (state.opening) return { heading: 'Opening Spotify', text: '', action: null };
  if (state.problem === 'permission') return { heading: 'macOS is blocking Spotify', action: null,
    text: 'Allow it in System Settings > Privacy & Security > Automation, under the app you started Night Drive from.' };
  if (state.problem) return { heading: 'Spotify isn’t answering', text: 'If macOS is asking for permission to control Spotify, allow it.', action: null };
  if (!state.running) return { heading: 'Spotify is closed', text: '', action: 'open' };

  const { kind, title, artist, album, art, playing } = state;
  const shown = { art, playing, canSkip: true };
  if (kind === null) return { ...shown, title: 'Nothing playing', detail: '', canSkip: false };
  if (kind === 'advert') return { ...shown, title: 'Advert', detail: title === 'Advertisement' ? '' : title, canSkip: false };
  return { ...shown, title: title || 'Untitled track', detail: artist || album || (kind === 'local' ? 'Local file' : '') };
}

const LINK_PROBLEMS = {
  link: 'That isn’t a Spotify link to a playlist, album, artist or track.',
  permission: 'macOS is blocking Spotify.',
  closed: 'Spotify didn’t open in time. Try again.',
};

// Shows pictures in an <img>, which is hidden while there is none. One that fails is tried once more.
export function keepPicture(img) {
  let address = null, tried = false, timer = null;
  img.addEventListener('load', () => { img.hidden = false; });
  img.addEventListener('error', () => {
    img.hidden = true;
    if (tried || !address) return;
    tried = true;
    timer = setTimeout(() => { img.src = address; }, PICTURE_AGAIN);
  });
  return {
    show(next) {
      clearTimeout(timer);
      address = next;
      tried = false;
      if (address) img.src = address;
      else { img.removeAttribute('src'); img.hidden = true; }
    },
    dispose() {
      clearTimeout(timer);
      address = null;
    },
  };
}

export function createMusicCard(root, music) {
  const { state } = music;
  const button = (kind, label, onclick, ...children) => element('button', { type: 'button', class: kind, title: label, 'aria-label': label, onclick }, ...children);

  const art = element('img', { alt: '', hidden: true }), picture = keepPicture(art);
  const title = element('div', { class: 'music-title', dir: 'auto' }), detail = element('div', { class: 'music-detail', dir: 'auto' });
  const previous = button('music-icon', 'Previous', () => music.previous(), icon('previous'));
  const toggle = button('music-icon', 'Play', () => music.toggle(), icon('play'));
  const next = button('music-icon', 'Next', () => music.next(), icon('next'));
  const linkButton = button('music-icon music-quiet music-link', 'Play a Spotify link', () => showForm(form.hidden), icon('link'));
  const bar = element('div');
  const buttons = element('div', { class: 'music-buttons' }, previous, toggle, next);
  const track = element('div', {},
    element('div', { class: 'music-row' }, element('div', { class: 'music-art' }, icon('music'), art),
      element('div', { class: 'music-main' }, element('div', { class: 'music-names' }, title, detail), buttons)),
    element('div', { class: 'music-progress', 'aria-hidden': 'true' }, bar));

  const heading = element('div', { class: 'music-heading' }), says = element('div', { class: 'music-says' });
  const open = element('button', { type: 'button', class: 'music-text', onclick: () => music.open() }, 'Open');
  const actions = element('div', { class: 'music-buttons' }, open);
  const message = element('div', { class: 'music-message' }, element('div', { role: 'status' }, heading, says), actions);

  const input = element('input', { type: 'text', 'aria-label': 'Spotify link', placeholder: 'Playlist, album or track link', autocomplete: 'off', spellcheck: 'false',
    oninput: () => sayError('') });
  const submit = element('button', { type: 'submit', class: 'music-text' }, 'Play');
  const error = element('div', { class: 'music-error', role: 'alert' });
  const form = element('form', { class: 'music-form', hidden: true, onsubmit: playLink }, element('div', { class: 'music-field' }, input, submit), error);

  const card = element('section', { class: 'music', 'aria-label': 'Music', hidden: true }, track, message, form);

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
    submit.textContent = 'Starting';
    const sent = input.value;
    const result = await music.play(sent);
    submit.disabled = false;
    submit.textContent = 'Play';
    if (form.hidden || input.value !== sent) return; // closed or changed while waiting
    if (result.ok) showForm(false);
    else sayError(LINK_PROBLEMS[result.problem] ?? 'Spotify didn’t answer. Try again.');
  }

  const setText = node => onChange(text => { node.textContent = text; });
  const setLong = node => onChange(text => { node.textContent = text; node.title = text; });
  const show = { title: setLong(title), detail: setLong(detail), heading: setText(heading),
    says: onChange(text => { says.textContent = text; says.hidden = !text; }),
    art: onChange(picture.show),
    playing: onChange(playing => {
      toggle.title = playing ? 'Pause' : 'Play';
      toggle.setAttribute('aria-label', toggle.title);
      toggle.replaceChildren(icon(playing ? 'pause' : 'play'));
    }),
    progress: onChange(share => { bar.style.transform = `scaleX(${share})`; }),
    // The link button goes wherever the buttons are.
    home: onChange(home => { home?.append(linkButton); if (!home) linkButton.remove(); }),
  };

  // Moves the progress line on. The card does this by itself twice a second.
  function update() {
    if (!card.hidden) show.progress(state.duration ? Math.round(state.position / state.duration * 1000) / 1000 : 0);
  }

  let timer = null;
  function render() {
    const view = cardView(state);
    card.hidden = !view;
    clearInterval(timer);
    if (!view) return showForm(false);
    const isTrack = view.title !== undefined;
    track.hidden = !isTrack;
    message.hidden = isTrack;
    card.toggleAttribute('data-changing', state.changing);
    if (isTrack) {
      show.title(view.title);
      show.detail(view.detail);
      show.art(view.art);
      show.playing(view.playing);
      previous.disabled = next.disabled = !view.canSkip;
      show.home(buttons);
      if (view.playing) timer = setInterval(update, 500);
    } else {
      show.heading(view.heading);
      show.says(view.text);
      actions.hidden = !view.action;
      show.home(view.action ? actions : null);
      if (!view.action && !state.opening && !form.hidden) showForm(false);
    }
    update();
  }

  sayError('');
  linkButton.setAttribute('aria-expanded', 'false');
  root.append(card);
  const off = music.onChange(render);
  render();

  return {
    element: card,
    update,
    dispose() {
      off();
      clearInterval(timer);
      picture.dispose();
      card.remove();
    },
  };
}
