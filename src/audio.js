// All of the car's sound, made on the spot with Web Audio: a quiet engine, tyres on a wet
// road, the indicator's tick, and the chimes of FSD. It is mixed to sit well under music.
//
//   const audio = createAudio();
//   audio.resume()              on a key press or click: browsers allow no sound before one
//   audio.update({state, throttle, time, dt})   once a frame while driving
//   audio.chime(on)             FSD on, or off
//   audio.thud(speed)           a knock, with the speed it came at
//   audio.setPlaying(bool)      fades everything in, or out and to a stop
//   audio.setMuted(bool)

import { makeRng } from './drive/rng.js';
import { createMixer, createRelay } from './game/soundMix.js';

const LEVELS = { engine: 0.036, low: 0.075, high: 0.03, tick: 0.07, chime: 0.05, thud: 0.16 };
const GLIDE = 0.05;  // seconds a level takes to get most of the way to a new value
const FADE = 0.09, FADED = 700; // seconds; ms after which it is silent

// How strong each multiple of half the crank's speed is. The 4th is the cylinders firing.
// The high ones are what a laptop's speakers can play of it when it stands.
const HARMONICS = { 2: 0.2, 3: 0.06, 4: 0.7, 5: 0.06, 6: 0.2, 8: 0.36, 10: 0.1, 12: 0.2, 16: 0.2, 18: 0.07, 20: 0.16, 24: 0.14, 28: 0.08 };

// Builds the sound in any audio context, so that it can be rendered and measured as well
// as heard. Every function takes the time to do it at.
export function createSoundGraph(context, { dry = false } = {}) {
  const rng = makeRng('sound');
  const gainOf = (gain, to) => { const node = new GainNode(context, { gain }); node.connect(to); return node; };
  const filter = (type, frequency, Q, to) => { const node = new BiquadFilterNode(context, { type, frequency, Q }); node.connect(to); return node; };
  const limiter = new DynamicsCompressorNode(context, { threshold: -14, knee: 8, ratio: 12, attack: 0.003, release: 0.2 });
  limiter.connect(context.destination);
  const master = gainOf(0, limiter);

  // Hiss that is different in each ear. Two lengths, so that no loop is ever noticed.
  const noise = seconds => {
    const buffer = new AudioBuffer({ numberOfChannels: 2, length: Math.round(seconds * context.sampleRate), sampleRate: context.sampleRate });
    for (let channel = 0; channel < 2; channel++) { const data = buffer.getChannelData(channel); for (let i = 0; i < data.length; i++) data[i] = 2 * rng() - 1; }
    const source = new AudioBufferSourceNode(context, { buffer, loop: true });
    source.start();
    return source;
  };
  const hiss = noise(5.3), air = noise(7.1);
  // Slow swells, or holding one speed would drone.
  const sway = (frequency, amount, param) => {
    const node = new OscillatorNode(context, { frequency }), depth = new GainNode(context, { gain: amount });
    node.connect(depth).connect(param);
    node.start();
  };

  const engine = gainOf(0, master), body = filter('peaking', 150, 0.8, filter('highpass', 48, 0.6, engine)), muffler = filter('lowpass', 300, 0.4, body);
  body.gain.value = 5;
  const sizes = Array.from({ length: 29 }, (_, n) => HARMONICS[n] ?? 0), phases = sizes.map(() => rng() * 2 * Math.PI);
  const wave = new PeriodicWave(context, { real: sizes.map((s, n) => s * Math.cos(phases[n])), imag: sizes.map((s, n) => s * Math.sin(phases[n])) });
  const pistons = [[0, 0.7], [8, 0.3]].map(([detune, level]) => {
    const node = new OscillatorNode(context, { type: 'custom', periodicWave: wave, frequency: 7, detune });
    node.connect(gainOf(level, muffler));
    node.start();
    sway(0.23, 8, node.detune);
    return node;
  });

  const low = gainOf(0, master), high = gainOf(0, master);
  const rumble = gainOf(0.85, low), spray = gainOf(0.8, high);
  air.connect(filter('lowpass', 210, 0.4, rumble));
  // Rolled off twice, as much hiss from 2 kHz up is tiring.
  // On a dry road it is the wind: lower, and in gusts.
  const [least, most, over] = dry ? [190, 620, 1100] : [700, 1700, 2600];
  hiss.connect(filter('highpass', least, 0.4, filter('lowpass', most, 0.5, filter('lowpass', over, 0.5, spray))));
  sway(0.17, 0.12, rumble.gain);
  sway(0.11, 0.16, spray.gain);
  if (dry) sway(0.27, 0.13, spray.gain);

  const glide = (param, value, time, by = GLIDE) => param.setTargetAtTime(value, time, by);
  // Everything from createMixer()
  function set(mix, time) {
    for (const node of pistons) glide(node.frequency, mix.engine.pitch / 4, time);
    glide(muffler.frequency, mix.engine.cutoff, time);
    glide(engine.gain, mix.engine.gain * LEVELS.engine, time);
    glide(low.gain, mix.road.low * LEVELS.low, time, 0.12);
    glide(high.gain, mix.road.high * LEVELS.high, time, 0.12);
  }

  // Plays a source once: it rises, dies away and takes itself apart.
  function strike(source, { through = source, level, rise, fall, time }) {
    const envelope = gainOf(0, master);
    envelope.gain.setTargetAtTime(level, time, rise / 3);
    envelope.gain.setTargetAtTime(0, time + rise, fall / 5);
    through.connect(envelope);
    source.start(time);
    source.stop(time + rise + fall * 2);
    source.onended = () => envelope.disconnect();
  }
  function tick(high, time) {
    const source = new AudioBufferSourceNode(context, { buffer: hiss.buffer }), narrow = new BiquadFilterNode(context, { type: 'bandpass', frequency: high ? 2300 : 1650, Q: 5 });
    source.connect(narrow);
    strike(source, { through: narrow, level: LEVELS.tick * 3, rise: 0.002, fall: 0.03, time });
  }
  // Two soft notes: up when FSD takes the wheel, down when it hands it over
  function chime(on, time) {
    (on ? [523.25, 783.99] : [659.25, 440]).forEach((frequency, n) => {
      strike(new OscillatorNode(context, { frequency }), { level: LEVELS.chime, rise: 0.03, fall: 0.5, time: time + n * 0.14 });
      strike(new OscillatorNode(context, { frequency: frequency * 2 }), { level: LEVELS.chime * 0.14, rise: 0.02, fall: 0.25, time: time + n * 0.14 });
    });
  }
  function thud(strength, time) {
    const body = new OscillatorNode(context, { frequency: 88 });
    body.frequency.setTargetAtTime(44, time, 0.05);
    strike(body, { level: strength * LEVELS.thud, rise: 0.008, fall: 0.26, time });
    const crunch = new AudioBufferSourceNode(context, { buffer: air.buffer }), dull = new BiquadFilterNode(context, { type: 'lowpass', frequency: 600 });
    crunch.connect(dull);
    strike(crunch, { through: dull, level: strength * LEVELS.thud * 0.6, rise: 0.01, fall: 0.16, time });
  }
  return { set, tick, chime, thud, setVolume: (value, time) => glide(master.gain, value, time, FADE) };
}

export function createAudio({ dry = false, makeContext = () => new AudioContext({ latencyHint: 'interactive' }), makeGraph = createSoundGraph } = {}) {
  const mixer = createMixer({ dry }), relay = createRelay();
  let context = null, graph = null, playing = false, muted = false, broken = false, quiet = null;
  const heard = () => graph !== null && playing && !muted;

  // Fades towards how it should be, and stops the work altogether once silent.
  function settle() {
    if (!graph) return;
    clearTimeout(quiet);
    if (heard() && context.state !== 'running') context.resume().catch(() => {});
    graph.setVolume(heard() ? 1 : 0, context.currentTime);
    if (!heard()) quiet = setTimeout(() => { context.suspend().catch(() => {}); }, FADED);
  }

  return {
    get muted() { return muted; },
    get context() { return context; },
    resume() {
      // Browsers warn about sound set up before they allow it, and not every key does.
      if (graph || broken || globalThis.navigator?.userActivation?.hasBeenActive === false) return;
      try {
        context = makeContext();
        graph = makeGraph(context, { dry });
      } catch (error) {
        console.warn('There will be no sound.', error);
        broken = true;
        return;
      }
      settle();
    },
    update({ state, throttle, time, dt }) {
      const mix = mixer.mix(state, { throttle, dt }), click = relay(state.indicator, time);
      if (!heard()) return;
      graph.set(mix, context.currentTime);
      if (click) graph.tick(click === 'tick', context.currentTime);
    },
    chime(on) { if (heard()) graph.chime(on, context.currentTime); },
    thud(speed) { if (heard()) graph.thud(Math.min(1, 0.25 + speed / 12), context.currentTime); },
    setPlaying(on) { if (on !== playing) { playing = on; settle(); } },
    setMuted(on) { muted = on; settle(); },
  };
}
