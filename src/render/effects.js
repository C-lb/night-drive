// How much each part of the picture may cost, and the size of picture the machine can
// keep up with. Plain state: main.js passes it on to whatever draws.

// mirrorScale is each way; mirrorShare is how far off small things are still drawn in the
// reflection, against 1 in the scene itself; taps are looks at the reflection per pixel;
// rain is how many drops there are.
export const PRESETS = {
  low: { maxPixelRatio: 1, mirrorScale: 0.35, mirrorShare: 0.25, sceneShare: 0.7, taps: 5, rain: 1200, inscatter: 1, bloomLevels: 4 },
  medium: { maxPixelRatio: 1.25, mirrorScale: 0.5, mirrorShare: 0.4, sceneShare: 1, taps: 10, rain: 3000, inscatter: 1, bloomLevels: 5 },
  high: { maxPixelRatio: 1.5, mirrorScale: 0.7, mirrorShare: 0.7, sceneShare: 1.3, taps: 16, rain: 6000, inscatter: 1, bloomLevels: 6 },
};

// Returns {preset, settings, setPreset(name), onChange(fn)}. onChange returns a function
// that stops it.
export function createEffects(preset = 'medium') {
  const listeners = new Set();
  let current;
  function choose(name) {
    if (!Object.hasOwn(PRESETS, name)) throw new Error(`No preset is called ${name}.`);
    current = name;
  }
  choose(preset);
  return {
    get preset() { return current; },
    get settings() { return { ...PRESETS[current] }; },
    setPreset(name) { choose(name); for (const fn of listeners) fn({ ...PRESETS[current] }); },
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  };
}

const SMALLEST = 0.6, STEP = 0.1;
const SLOW = 18.5, ON_TIME = 17.3; // ms a frame, either side of 60Hz
const WINDOW = 2000; // ms of frames that a decision goes by
const AWAY = 250; // ms: a gap, unless there was another within the last WINDOW
const PATIENCE = 8000, MOST_PATIENCE = 60000; // ms on time before a bigger picture is tried
const TRIAL = 30000; // ms that a bigger picture has to last

// How much of its full size to draw the picture at, 0.6 to 1, each way.
//
// Frame times say when a picture is too big, but not when it could be bigger: a screen
// shows frames at its own beat however soon they are ready. So a bigger one is tried
// now and then, and each time that fails the next try waits twice as long, up to a minute.
//
//   scale                the size now
//   sample(ms, now)      once a frame, with how long it took and the time. Returns scale.
//   reset()              back to full size, when what is drawn has changed
export function createResolutionScaler() {
  const lowest = Math.round((1 - SMALLEST) / STEP);
  let steps = 0; // below full size
  let sum = 0, count = 0;
  let changed, patience;
  let trial; // when a bigger picture was tried, until it has lasted or failed
  let gap; // when the last gap ended
  const scale = () => 1 - steps * STEP;
  const reset = () => {
    steps = sum = count = 0;
    changed = trial = null;
    patience = PATIENCE;
    gap = -Infinity;
  };
  reset();

  function decide(ms, now) {
    changed ??= now;
    if (trial !== null && now - trial >= TRIAL) {
      trial = null;
      patience = PATIENCE;
    }
    if (ms > SLOW) {
      if (trial !== null) patience = Math.min(patience * 2, MOST_PATIENCE);
      trial = null;
      if (steps < lowest) {
        steps++;
        changed = now;
      }
    } else if (ms < ON_TIME && steps > 0 && now - changed >= patience) {
      steps--;
      changed = trial = now;
    }
  }

  return {
    get scale() { return scale(); },
    sample(ms, now) {
      const alone = ms > AWAY && now - ms - gap > WINDOW;
      if (ms > AWAY) gap = now;
      if (alone) return scale(); // the tab was away, or something held up one frame
      sum += ms;
      count++;
      if (sum >= WINDOW && count > 2) {
        decide(sum / count, now);
        sum = count = 0;
      }
      return scale();
    },
    reset,
  };
}
