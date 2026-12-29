// A camera gliding along the streets at a steady speed, for ?fly and for measuring.

import { createPath } from '../drive/path.js';
import { makeRng } from '../drive/rng.js';

export function createFlight(network, plan, { speed = 60 / 3.6 } = {}) {
  const rng = makeRng(`${plan.seed}/flight`), path = createPath(), eye = { x: 0, y: 2.3, z: 0, heading: 0, pitch: 0.075, fov: 60 };
  let u = 0, rate = speed;
  const extend = () => {
    for (;;) {
      const part = path.parts.at(-1);
      if (part && path.end > u + 80) return;
      if (!part) { path.reset(network.segment(network.start().id)); continue; }
      const ways = part.seg.next.map(network.segment), on = ways.filter(w => w.turn === 'straight'), off = ways.filter(w => w.turn !== 'straight');
      const from = off.length && rng() < 0.22 ? off : on.length ? on : ways;
      path.add(from[Math.floor(rng() * from.length)]);
    }
  };
  const settle = () => {
    extend();
    const here = path.at(u), { x, z } = here, to = path.at(u + 9);
    Object.assign(eye, { x, z, heading: Math.atan2(to.x - x, to.z - z) });
  };
  settle();
  return { eye, get travelled() { return u; }, set speed(v) { rate = v; }, step(dt) { u += rate * dt; path.forget(u - 1); settle(); } };
}
