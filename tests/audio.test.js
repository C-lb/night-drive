import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAudio, createSoundGraph } from '../src/audio.js';
import { createMixer, createRelay } from '../src/game/soundMix.js';

describe('how the car sounds', () => {
  const settled = (speed, throttle = 0.2) => { const mixer = createMixer(); let mix; for (let n = 0; n < 200; n++) mix = mixer.mix({ speed }, { throttle, dt: 0.05 }); return mix; };
  it('stands with a low engine and a silent road', () => {
    const { engine, road } = settled(0, 0);
    expect(engine.pitch).toBeLessThan(35);
    expect(road).toEqual({ low: 0, high: 0 });
  });
  it('stays within bounds at every speed, and never revs high', () => {
    for (let v = -4; v < 40; v += 0.5) {
      const { engine, road } = settled(v);
      expect(engine.pitch).toBeLessThan(150);
      for (const level of [engine.gain, road.low, road.high]) { expect(level).toBeGreaterThanOrEqual(0); expect(level).toBeLessThanOrEqual(1); }
    }
  });
  it('doesn’t hunt between gears at a steady speed', () => {
    const mixer = createMixer(), heard = new Set();
    for (let n = 0; n < 400; n++) { const { engine } = mixer.mix({ speed: 9.5 + 0.3 * Math.sin(n / 5) }, { throttle: 0.2, dt: 0.05 }); if (n > 200) heard.add(Math.round(engine.pitch / 15)); }
    expect(heard.size).toBeLessThan(3);
  });
});

describe('the indicator’s relay', () => {
  it('ticks and tocks once each a blink, and not when it is switched off', () => {
    const relay = createRelay(), heard = [];
    for (let t = 0; t < 1.43; t += 0.01) { const c = relay('left', t); if (c) heard.push(c); }
    expect(heard).toEqual(['tick', 'tock', 'tick', 'tock']);
    relay('left', 1.45);
    expect(relay(null, 1.46)).toBeNull();
  });
});

describe('when there is sound', () => {
  let context, graph, audio;
  beforeEach(() => {
    vi.useFakeTimers();
    context = { state: 'suspended', currentTime: 0, resume: vi.fn(async () => {}), suspend: vi.fn(async () => {}) };
    graph = { set: vi.fn(), tick: vi.fn(), chime: vi.fn(), thud: vi.fn(), setVolume: vi.fn() };
    audio = createAudio({ makeContext: vi.fn(() => context), makeGraph: () => graph });
  });
  afterEach(() => vi.useRealTimers());
  const update = () => audio.update({ state: { speed: 5, indicator: null }, throttle: 0, time: 1, dt: 0.01 });

  it('is none before a key or a click', () => {
    audio.setPlaying(true); update(); audio.chime(true);
    expect(graph.chime).not.toHaveBeenCalled();
    expect(audio.context).toBeNull();
    audio.resume(); update(); audio.chime(true);
    expect(graph.set).toHaveBeenCalled();
    expect(graph.chime).toHaveBeenCalledWith(true, 0);
  });
  it('fades out and stops working while paused or muted', () => {
    audio.setPlaying(true); audio.resume();
    audio.setPlaying(false);
    expect(graph.setVolume).toHaveBeenLastCalledWith(0, 0);
    vi.advanceTimersByTime(1000);
    expect(context.suspend).toHaveBeenCalledTimes(1);
    audio.setMuted(true); audio.setPlaying(true);
    expect(graph.setVolume).toHaveBeenLastCalledWith(0, 0);
    audio.setMuted(false);
    expect(graph.setVolume).toHaveBeenLastCalledWith(1, 0);
  });
  it('is simply missing where a browser can’t make it', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    audio = createAudio({ makeContext: () => { throw new Error('no'); } });
    audio.setPlaying(true); audio.resume(); audio.resume(); update(); audio.chime(true); audio.setMuted(true);
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });
});

describe('the sounds that are played once', () => {
  // Stands in for Web Audio: remembers who is connected to whom, and the loudest each level gets.
  let sources, gains;
  class Param { constructor(value) { this.value = this.most = value; } setTargetAtTime(v) { this.most = Math.max(this.most, v); return this; } }
  class Node {
    constructor(_, options = {}) { this.to = new Set(); for (const k of ['gain', 'frequency', 'detune', 'Q']) this[k] = new Param(options[k] ?? 0); Object.assign(this, { buffer: options.buffer, start: vi.fn(), stop: vi.fn() }); }
    connect(to) { this.to.add(to); return to; }
    disconnect() { this.to.clear(); }
  }
  const Source = class extends Node { constructor(...a) { super(...a); sources.push(this); } };
  const Gain = class extends Node { constructor(...a) { super(...a); gains.push(this); } };
  const reaches = (node, end) => node === end || [...(node.to ?? [])].some(n => reaches(n, end));
  let context, graph, standing;
  beforeEach(() => {
    sources = []; gains = [];
    vi.stubGlobal('GainNode', Gain); vi.stubGlobal('OscillatorNode', Source); vi.stubGlobal('AudioBufferSourceNode', Source);
    vi.stubGlobal('BiquadFilterNode', Node); vi.stubGlobal('DynamicsCompressorNode', Node); vi.stubGlobal('PeriodicWave', class {});
    vi.stubGlobal('AudioBuffer', class { constructor({ length }) { this.data = new Float32Array(length); } getChannelData() { return this.data; } });
    context = { sampleRate: 1000, destination: {} };
    graph = createSoundGraph(context);
    standing = sources.length;
    gains = [];
  });
  afterEach(() => vi.unstubAllGlobals());

  it.each([['tick', 1], ['chime', 4], ['thud', 2]])('%s stops, and nothing of it stays connected', (name, count) => {
    for (let n = 0; n < 5; n++) graph[name](1, n);
    const played = sources.slice(standing);
    expect(played).toHaveLength(5 * count);
    for (const source of played) {
      expect(reaches(source, context.destination)).toBe(true);
      expect(source.stop.mock.calls[0][0]).toBeGreaterThan(source.start.mock.calls[0][0]);
      source.onended();
      expect(reaches(source, context.destination)).toBe(false);
    }
  });
  it('are soft: the chime under 0.06 of full scale, the hardest knock under 0.2, and a light one softer', () => {
    const loudest = play => { gains = []; play(); return Math.max(...gains.map(g => g.gain.most)); };
    expect(loudest(() => graph.chime(true, 0))).toBeLessThan(0.06);
    expect(loudest(() => graph.thud(1, 0))).toBeLessThan(0.2);
    expect(loudest(() => graph.thud(0.25, 0))).toBeLessThan(0.05);
    expect(loudest(() => graph.tick(true, 0))).toBeLessThan(0.25); // of hiss, before a narrow filter
  });
});
