// The time of day on the roadtrip: where the sun and the moon stand, and the colours of the
// sky and of all light that comes from it. Nothing here draws; sky.js and light.js do.
//
// One day takes DAY seconds and begins in late afternoon. It isn't an even clock: the hours
// when the light changes get more of it than noon and midnight do.
//
// Colours are radiances. Night is far brighter beside the day than in life, as it is in
// films, or there would be nothing to see but the headlights.

export const DAY = 1200; // seconds
const degrees = Math.PI / 180;

// [minutes, the sun's height in degrees], round and round
const COURSE = [[0, 23], [2, 16], [4, 7.5], [5.5, 1.5], [7, -5], [8.5, -12], [10.5, -24], [12.5, -14], [14, -6], [15.5, 0.5], [17, 9], [18.5, 25]];
const MINUTES = DAY / 60;
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = t => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

export function sunHeight(seconds) {
  const at = ((seconds / 60 % MINUTES) + MINUTES) % MINUTES, count = COURSE.length;
  const get = n => { const turns = Math.floor(n / count), [m, h] = COURSE[n - turns * count]; return [m + turns * MINUTES, h]; };
  let n = count - 1;
  while (COURSE[n][0] > at) n--;
  const [t0, h0] = get(n - 1), [t1, h1] = get(n), [t2, h2] = get(n + 1), [t3, h3] = get(n + 2);
  // A curve through the four, with no more swing than its neighbours have
  const slope = (a, ha, b, hb, c, hc) => { const p = (hb - ha) / (b - a), q = (hc - hb) / (c - b); return p * q <= 0 ? 0 : 2 * p * q / (p + q); };
  const m1 = slope(t0, h0, t1, h1, t2, h2), m2 = slope(t1, h1, t2, h2, t3, h3), d = t2 - t1, u = (at - t1) / d, u2 = u * u, u3 = u2 * u;
  return h1 * (2 * u3 - 3 * u2 + 1) + m1 * d * (u3 - 2 * u2 + u) + h2 * (3 * u2 - 2 * u3) + m2 * d * (u3 - u2);
}

// zenith, middle   the sky overhead, and further down
// away, towards    just above the horizon, on the far side from the sun and under it
// glow, disc       round the sun, and the sun itself
// bright, shade    clouds, on the side that faces the sun and the other
// skylight         what comes down from all of it on level ground
// sunlight         the sun's light, square on
const NAMES = ['zenith', 'middle', 'away', 'towards', 'glow', 'disc', 'bright', 'shade', 'skylight', 'sunlight'];
const key = (height, ...colours) => ({ height, colours: Object.fromEntries(NAMES.map((name, i) => [name, colours[i]])) });
const KEYS = [
  key(30, [0.05, 0.15, 0.42], [0.14, 0.31, 0.64], [0.4, 0.56, 0.78], [0.62, 0.7, 0.82], [0.42, 0.36, 0.28], [160, 145, 120], [1.5, 1.46, 1.4], [0.5, 0.58, 0.72], [0.34, 0.43, 0.62], [4.7, 4.2, 3.45]),
  key(16, [0.044, 0.135, 0.4], [0.14, 0.3, 0.62], [0.42, 0.54, 0.75], [0.86, 0.78, 0.66], [0.6, 0.45, 0.28], [160, 135, 95], [1.5, 1.36, 1.18], [0.44, 0.52, 0.68], [0.29, 0.38, 0.57], [4.7, 3.75, 2.55]),
  key(8, [0.038, 0.115, 0.35], [0.14, 0.27, 0.56], [0.44, 0.48, 0.66], [1.3, 0.86, 0.48], [0.8, 0.5, 0.22], [150, 110, 62], [1.4, 1.08, 0.82], [0.36, 0.42, 0.58], [0.25, 0.31, 0.48], [4.5, 2.8, 1.35]),
  key(3, [0.031, 0.09, 0.28], [0.14, 0.21, 0.44], [0.42, 0.36, 0.5], [1.55, 0.72, 0.27], [0.95, 0.44, 0.13], [120, 62, 22], [1.25, 0.66, 0.46], [0.27, 0.28, 0.42], [0.23, 0.245, 0.38], [3.9, 1.75, 0.55]),
  key(0, [0.022, 0.06, 0.2], [0.11, 0.13, 0.31], [0.3, 0.23, 0.37], [1.4, 0.46, 0.14], [0.8, 0.26, 0.06], [60, 17, 3.5], [0.95, 0.36, 0.3], [0.17, 0.165, 0.27], [0.185, 0.185, 0.3], [2.2, 0.62, 0.13]),
  key(-4, [0.0115, 0.032, 0.115], [0.046, 0.064, 0.18], [0.095, 0.1, 0.2], [0.6, 0.2, 0.11], [0.2, 0.05, 0.02], [0, 0, 0], [0.3, 0.13, 0.17], [0.062, 0.066, 0.125], [0.1, 0.112, 0.195], [0, 0, 0]),
  key(-8, [0.0046, 0.0135, 0.05], [0.0145, 0.028, 0.084], [0.03, 0.045, 0.1], [0.125, 0.07, 0.095], [0.02, 0.008, 0.01], [0, 0, 0], [0.05, 0.045, 0.082], [0.017, 0.024, 0.05], [0.042, 0.055, 0.105], [0, 0, 0]),
  key(-14, [0.0014, 0.0043, 0.0155], [0.0032, 0.0088, 0.027], [0.0072, 0.0145, 0.034], [0.0095, 0.016, 0.035], [0, 0, 0], [0, 0, 0], [0.0125, 0.02, 0.037], [0.0036, 0.007, 0.0155], [0.019, 0.029, 0.056], [0, 0, 0]),
];
const MOONLIGHT = [0.085, 0.13, 0.205];

export function paletteAt(height) {
  const last = KEYS.length - 1, n = height >= KEYS[0].height ? 0 : height <= KEYS[last].height ? last - 1 : KEYS.findIndex(k => height > k.height) - 1;
  const a = KEYS[n], b = KEYS[n + 1], share = Math.max(0, Math.min(1, (a.height - height) / (a.height - b.height)));
  // By equal ratios, as the eye has it, except where one of them is nothing
  return Object.fromEntries(NAMES.map(name => [name, a.colours[name].map((c, i) => { const d = b.colours[name][i]; return c && d ? c * (d / c) ** share : lerp(c, d, share); })]));
}

// Everything about a moment: `bearing` is where the sun stands at second 0, as a heading.
//   sun, moon      the ways to them, [x, y, z]
//   light, power   the way to whichever of them gives the light now, and its light square on
//   moonlit        0 by day to 1 by night, for the moon and what it lights
//   stars, lamps   how much of them there is to see: 0 to 1. Lamps are headlights and windows
//   exposure       what a camera would be set to
export function dayAt(seconds, bearing = 0) {
  const height = sunHeight(seconds), turn = bearing - (seconds % DAY) / DAY * 2 * Math.PI, high = height * degrees, colours = paletteAt(height);
  const way = (heading, up) => [Math.sin(heading) * Math.cos(up), Math.sin(up), Math.cos(heading) * Math.cos(up)];
  const moonlit = smooth((-6 - height) / 5), sun = way(turn, high), moon = way(bearing - 0.9 - 0.5 * ((seconds % DAY) / DAY - 0.5), 38 * degrees);
  const night = height < -4, shine = night ? MOONLIGHT.map(c => c * moonlit) : colours.sunlight;
  return {
    height, colours, sun, moon, moonlit, power: shine,
    light: night ? moon : way(turn, Math.max(high, 1.2 * degrees)), // shadows can't be longer than that
    stars: smooth((-5 - height) / 7), lamps: smooth((3.5 - height) / 4),
    exposure: lerp(lerp(0.92, 1.12, smooth((9 - height) / 12)), 1.7, smooth((-3 - height) / 9)),
  };
}

// The clock: runs with the drive, unless it is held.
export function createClock(seconds = 0) {
  let held = false;
  return {
    get seconds() { return seconds; },
    set seconds(value) { seconds = ((value % DAY) + DAY) % DAY; },
    get held() { return held; },
    hold(on = !held) { held = on; return held; },
    step(dt) { if (!held) this.seconds = seconds + dt; },
  };
}
// What to call an hour
export function hourName(seconds) {
  const height = sunHeight(seconds), rising = sunHeight(seconds + 5) > height;
  if (height < -10) return 'night';
  if (height < 0) return rising ? 'dawn' : 'dusk';
  if (height < 6) return rising ? 'sunrise' : 'sunset';
  return rising ? 'morning' : 'afternoon';
}
