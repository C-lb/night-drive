// What the car should sound like, worked out from its state. audio.js plays it.

import { BLINK, LIT } from './displayState.js';

const clamp01 = v => Math.max(0, Math.min(1, v));
const lerp = (a, b, t) => a + (b - a) * t;

const TOPS = [5, 9.5, 14, 19.5, 27]; // m/s at which each gear is let go of
const DOWN = 0.86;                   // and this much of the gear below's, on the way down
const IDLE = 0.24, SETTLE = 6;       // revs standing still, of 1; how fast they follow, per second
const FAST = 17;                     // m/s at which the road is at its loudest
const WINDY = 31;                    // and the wind, on a dry one

// mix(state, {throttle, dt}) returns levels from 0 to 1, and pitches in Hz:
//   engine {pitch, gain, cutoff}   pitch is how often a cylinder fires
//   road   {low, high}             the tyres' rumble, and the hiss of water, or of the wind if it is `dry`
export function createMixer({ dry = false } = {}) {
  let gear = 0, revs = IDLE, load = 0;
  return {
    mix({ speed }, { throttle, dt }) {
      const v = Math.abs(speed);
      while (gear < TOPS.length - 1 && v > TOPS[gear]) gear++;
      while (gear > 0 && v < TOPS[gear - 1] * DOWN) gear--;
      const want = Math.max(IDLE, 0.85 * v / TOPS[gear]), ease = 1 - Math.exp(-SETTLE * dt);
      revs += (want - revs) * ease;
      load += (throttle - load) * ease;
      const rolling = clamp01(v / FAST);
      return {
        engine: { pitch: 110 * revs, gain: lerp(0.4, 1, load) * lerp(0.7, 1, revs), cutoff: 180 + 260 * revs + 320 * load },
        road: { low: rolling ** 0.8, high: dry ? clamp01(v / WINDY) ** 2 : rolling ** 1.4 },
      };
    },
  };
}

// The indicator's relay: 'tick' as the lamp comes on, 'tock' as it goes out, else null.
export function createRelay() {
  let was = false;
  return (indicator, time) => {
    const lit = Boolean(indicator) && time % BLINK < LIT, now = lit === was ? null : lit ? 'tick' : indicator ? 'tock' : null;
    was = lit;
    return now;
  };
}
