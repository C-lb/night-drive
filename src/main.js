// Starts everything: checks for WebGPU, paints the pictures, builds the streets round the
// car, and then runs the drive. The car drives itself behind the start screen. ?fly flies
// a camera down the streets instead.
//
// ?seed=, ?quality=low|medium|high and ?scale= (a fixed picture size, 0.6 to 1) are for testing.

import { createAudio } from './audio.js';
import { createCityPlan } from './drive/cityPlan.js';
import { displayOf } from './game/displayState.js';
import { createSession } from './game/session.js';
import { addressFor, choicesFor, CITIES, saveSettings } from './game/settings.js';
import { createInput } from './input.js';
import { createPanel } from './panel.js';
import { paintCity } from './render/city/city.js';
import { lookOf } from './render/city/looks/index.js';
import { PRESETS } from './render/effects.js';
import { createFlight } from './render/flight.js';
import { startLoop } from './render/loop.js';
import { createRenderer } from './render/renderer.js';
import { createSolids } from './render/solids.js';
import { createStage } from './stage.js';
import { exposeDrive } from './testing.js';
import { createDisplay } from './ui/display.js';
import { createMusic, createMusicCard } from './ui/music.js';
import { createPauseScreen } from './ui/pauseScreen.js';
import { createStartScreen } from './ui/startScreen.js';
import './ui/interface.css';

const BROWSERS = 'Night Drive needs WebGPU. It works in current Chrome or Edge on Windows, macOS, ChromeOS and Android, in Safari 26 or later, and in Firefox 141 or later on Windows.';
const STILL = 40; // frames to draw after a pause, until the picture has settled

const params = new URLSearchParams(location.search);
const panel = createPanel(document.querySelector('#panel'), { document, reload: () => location.reload() });
const breathe = () => new Promise(resolve => { setTimeout(resolve); });
const percent = share => `${Math.round(share * 100)}%`;

// Runs long work in short pieces, so that the page can draw and answer. Gives up when
// something has gone wrong meanwhile.
async function finish(work, tell) {
  let last = performance.now();
  for (;;) {
    const { done, value } = work.next();
    if (done) return value;
    if (panel.over) throw new Error('Loading was stopped.');
    if (performance.now() - last > 30) { tell(value); await breathe(); last = performance.now(); }
  }
}

async function start() {
  const made = await createRenderer(document.querySelector('#view'));
  if (!made.ok) return panel.fail('This browser can\u2019t show the city', `${BROWSERS} ${made.reason}`, 'Try again');
  const { renderer } = made, audio = createAudio(), interfaceRoot = document.querySelector('#interface');
  let running = null, mode = null; // null, 'start', 'driving', 'paused', or 'stopped' for good
  const stopped = () => {
    running?.();
    mode = 'stopped';
    audio.setPlaying(false);
    interfaceRoot.hidden = true;
    document.body.removeAttribute('data-faded');
    panel.fail('The drive stopped', 'Something went wrong while drawing. Reload to start again.');
  };
  renderer.onDeviceLost = info => { console.error('The graphics device was lost.', info); stopped(); };

  const storage = () => localStorage;
  let choices = choicesFor(storage, location.href);
  const city = CITIES.find(c => c.value === choices.city), seed = params.get('seed') ?? '1', look = lookOf(city.value), plan = createCityPlan(seed, city.value);
  const asked = params.get('quality'), qualityOf = wanted => (asked in PRESETS ? asked : wanted);
  const pictures = await finish(paintCity(look), share => panel.say(`Painting signs and shop fronts, ${percent(share)}`));
  let session = null;
  const stage = createStage({ renderer, plan, look, pictures, quality: qualityOf(choices.quality), fixedScale: Number(params.get('scale')) || null, lightState: (id, time) => session.network.lightState(id, time) });
  const solids = createSolids(plan, look, stage.city.stream.shown);
  stage.solids = solids;
  session = createSession({ plan, seed, solidsNear: solids, onEvent });
  stage.remember(session.state, session.cars);

  // ---- What is going on ----
  const input = createInput(window), music = createMusic(), flight = createFlight(session.network, plan);
  const display = createDisplay(interfaceRoot, { onFsd: toggleFsd, onPause: () => go('paused') });
  const startScreen = createStartScreen(interfaceRoot, { choices, onStart: begin, onCity: visit }), pauseScreen = createPauseScreen(interfaceRoot, { onResume: () => go('driving'), onLeave: () => go('start') });
  createMusicCard(display.cards, music);
  let flying = params.has('fly'), spot = null, override = null, timeScale = 1, busy = false, last = null, still = 0;

  function go(next) {
    if (mode === 'stopped') return;
    startScreen.hide();
    pauseScreen.hide();
    display.show();
    if (next === 'start') {
      startScreen.show({ ...choices, driver: mode === null || session.fsd ? choices.driver : 'hand' });
      session.setFsd(true, input.read(0)); // it drives behind the screen
    }
    if (next === 'paused') pauseScreen.show();
    mode = next;
    if (next === 'driving') document.activeElement?.blur();
    interfaceRoot.dataset.mode = next;
    input.setDriving(next === 'driving');
    still = 0;
    last = null;
    display.touch();
    settleSound();
  }
  function settleSound() { audio.setPlaying(mode === 'driving' && !document.hidden); }

  // Another city has other streets, signs and lights, so the page starts again with it.
  function visit(answers) {
    saveSettings(storage, answers);
    location.replace(addressFor(location.href, answers.city));
  }
  function begin(answers) {
    choices = answers;
    saveSettings(storage, choices);
    stage.effects.setPreset(qualityOf(choices.quality));
    stage.scaler.reset();
    session.setStreets(choices.streets);
    session.setFsd(choices.driver === 'fsd', input.read(0));
    go('driving');
  }
  function toggleFsd() { session.setFsd(!session.fsd, input.read(0)); }

  function onEvent(name, value) {
    if (name === 'moved') { stage.cut(); if (value && mode === 'driving') display.say('Back in the lane'); return; }
    if (name === 'hit') { audio.thud(value); return; }
    if (mode === 'driving') { audio.chime(name === 'fsd'); display.touch(); }
  }

  const actions = {
    fsd: toggleFsd,
    lane() { session.toLane(); display.say('Back in the lane'); },
    camera() { stage.view.setMode(stage.view.mode === 'chase' ? 'low' : 'chase'); },
    indicate: way => session.indicate(way),
    hideUi() { display.setAway(!display.away); if (display.away) display.say('Display hidden. Press H to show it.'); },
    mute() { audio.setMuted(!audio.muted); display.say(audio.muted ? 'Car sound off' : 'Car sound on'); },
    pause() { if (mode === 'driving') go('paused'); else if (mode === 'paused') go('driving'); },
    play: () => music.toggle(), previous: () => music.previous(), next: () => music.next(),
  };
  for (const [name, fn] of Object.entries(actions)) input.onAction(name, fn);
  const woken = () => { display.touch(); audio.resume(); };
  input.onAny(woken);
  window.addEventListener('pointerdown', woken);
  window.addEventListener('wheel', () => display.touch(), { passive: true });
  window.addEventListener('pointermove', event => { if (event.movementX || event.movementY) display.touch(); });
  document.addEventListener('visibilitychange', settleSound);

  // ---- The loop ----
  // Faster than life takes more steps and not longer ones, so that it drives the same.
  function update(dt) {
    if (mode === 'paused' || timeScale === 0 || busy) return;
    const parts = Math.ceil(timeScale), step = dt * timeScale / parts;
    stage.remember(session.state, session.cars);
    for (let n = 0; n < parts; n++) session.step(step, override ?? input.read(step));
  }

  const eyeOf = () => spot ?? (flying ? flight.eye : null);
  function draw(alpha) {
    const now = performance.now(), dt = last === null ? 0 : (now - last) / 1000, paused = mode === 'paused', moved = paused ? 0 : Math.min(dt, 0.1) * timeScale;
    last = now;
    if (busy) return;
    if (!paused) audio.update({ state: session.state, throttle: session.controls.throttle, time: session.time, dt: moved });
    display.update(displayOf(session, city.speed), now / 1000, mode !== 'driving');
    if (stage.fit()) still = 0;
    if (paused && still++ > STILL) return; // the picture stays as it is
    if (flying) flight.step(moved);
    stage.draw({ state: session.state, cars: session.cars, streets: session.streets, time: session.time, alpha, dt, moved, spot: eyeOf(), flying });
  }

  const fill = () => finish(stage.city.fill(eyeOf() ?? session.state), share => panel.say(`Building streets, ${percent(share)}`));
  // Jumps to a place and has everything there ready before it is seen.
  async function arrive() {
    busy = true;
    stage.remember(session.state, session.cars);
    await fill();
    stage.cut();
    last = null;
    still = 0;
    busy = false;
  }

  exposeDrive({
    renderer, plan, stage, session, flight, audio, music, display, begin, go,
    get mode() { return mode; },
    get timeScale() { return timeScale; },
    set timeScale(value) { timeScale = value; },
    drive(controls) { override = controls; },
    fly(on) { flying = on; },
    see(place) { spot = place; return arrive(); },
    put(place) { busy = true; session.put(place); return arrive(); },
  });

  await fill();
  stage.cut();
  panel.say('Almost there');
  await breathe();
  if (panel.over) return undefined;
  running = startLoop(update, draw, stopped);
  // The first frames compile every shader, so keep the message until they are done.
  requestAnimationFrame(() => requestAnimationFrame(() => {
    if (!panel.done()) return;
    if (!flying) { go('start'); music.start(); }
    window.__drive.ready = true;
  }));
  return undefined;
}

start().catch(error => {
  console.error(error);
  panel.fail('The city didn\u2019t load', 'Something went wrong while getting it ready. Reload to try again.');
});
