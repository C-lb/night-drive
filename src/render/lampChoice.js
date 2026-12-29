// Which street lamp casts the shadows: the one nearest the car. The shadow fades out, the
// lamp changes, and the new one's shadow fades in.
//
// The ground right under the lamp is also drawn brighter than the light grid has it. That
// light mustn't come and go with the shadow, so it passes over slowly from the last lamp to
// the new one, and the two shares always make one.

const CLOSER = 4;     // metres another lamp must be nearer by to take over
const FADE = 0.28;    // seconds for a shadow to come or go
const PASS = 0.7;     // seconds for the light to pass over
const smooth = w => w * w * (3 - 2 * w), step = (w, by) => Math.min(1, Math.max(0, w + by));

export function createLampChoice() {
  let lamp = null, last = null, shade = 0, passed = 1, fresh = true;
  return {
    get lamp() { return lamp; },
    // lamps: [{x, y, z, ...}]; car: {x, z, sin, cos} of where it heads. Returns the lamp,
    // how much of its shadow and brightness there is, and the same brightness for the last.
    aim(lamps, car, dt) {
      const ahead = { x: car.x + car.sin * 4, z: car.z + car.cos * 4 }, off = l => Math.hypot(l.x - ahead.x, l.z - ahead.z);
      let best = null;
      for (const l of lamps) if (!best || off(l) < off(best)) best = l;
      const now = lamp && lamps.find(l => Math.hypot(l.x - lamp.x, l.z - lamp.z) < 0.5), change = best && (!now || off(best) + CLOSER < off(now));
      if (fresh && best) { lamp = best; last = null; shade = passed = 1; fresh = false; } else if (change && (shade <= 0 || !now) && passed >= 1) { last = lamp; lamp = best; shade = passed = 0; } else {
        shade = step(shade, (change || !best ? -dt : dt) / FADE);
        passed = step(passed, dt / PASS);
      }
      const bright = lamp ? smooth(passed) : 0;
      return { lamp, shadow: lamp && best ? smooth(shade) : 0, bright, last, lastBright: lamp ? 1 - bright : 0 };
    },
    shift({ x, z }) { [lamp, last] = [lamp, last].map(l => l && { ...l, x: l.x - x, z: l.z - z }); },
    // The car has jumped: no fading in
    cut() { fresh = true; },
  };
}
