// Where things meet the ground, for the soft dark round their feet, and what keeps the rain
// off the street. Both are worked out from the boxes of a finished piece, so that whatever
// is built stands firmly without saying so.

import { KIND } from './content.js';
import { RAISED } from './streets.js';

const NEAR = 0.1;                    // metres off the ground at which a thing still stands on it
const THIN = 0.045, LOW = 0.12;      // narrower or lower than this and it has no foot to speak of
const SHINING = new Set([KIND.lamp, KIND.tube, KIND.edge, KIND.glow]);
const ROOF = 1.1, OVERHEAD = 2.2, TOP = 16; // metres: how wide each way at least, and how high up

// Darker round what is broad, as it hides more of the sky and the signs
const darkOf = (w, l) => 0.42 + 0.4 * Math.min(1, Math.min(w, l) / 0.5);

// Feet as {x, y, z, yaw, w, l, dark}. y is the height of the ground, as in content.posts.
export function feetOf(content) {
  const { boxes, shops, walls, posts, heightAt } = content, feet = [];
  const inside = (x, z) => feet.some(f => { const dx = x - f.x, dz = z - f.z, c = Math.cos(f.yaw), s = Math.sin(f.yaw); return Math.abs(dx * c - dz * s) < f.w / 2 && Math.abs(dx * s + dz * c) < f.l / 2; });
  const add = (x, z, yaw, w, l, dark = darkOf(w, l)) => { if (!inside(x, z)) feet.push({ x, y: heightAt(x, z), z, yaw, w, l, dark }); };
  const stands = (x, z, bottom) => Math.abs(bottom - heightAt(x, z) - RAISED) < NEAR;

  const found = posts.map(({ x, z, yaw = 0, w, l = w }) => [x, z, yaw, w, l]);
  for (const { kind, x, y, z, sx, sy, sz, yaw, pitch } of boxes) {
    if (SHINING.has(kind)) continue;
    if (Math.abs(pitch) < 0.05) {
      if (Math.min(sx, sz) > THIN && sy > LOW && stands(x, z, y - sy / 2)) found.push([x, z, yaw, sx, sz]);
      continue;
    }
    // A bar that leans, such as the side of a stair: only its lower end
    const long = Math.sign(pitch) * Math.cos(pitch) * sz / 2, a = x + Math.sin(yaw) * long, b = z + Math.cos(yaw) * long;
    if (sx > THIN && stands(a, b, y - Math.abs(Math.sin(pitch)) * sz / 2)) found.push([a, b, yaw, sx, 0.2]);
  }
  for (const f of found.sort((p, q) => q[3] * q[4] - p[3] * p[4])) add(...f);
  // Along the foot of a house, the greater part of it under the house
  for (const { x, y, z, w, yaw } of [...shops, ...walls]) if (stands(x, z, y)) feet.push({ x: x - Math.sin(yaw) * 0.38, y: heightAt(x, z), z: z - Math.cos(yaw) * 0.38, yaw, w: w - 0.3, l: 0.8, dark: 0.6 });
  return feet;
}

// Decks and canopies as {x, z, yaw, w, l, high}, high being the height of their top
export function roofsOf({ boxes, heightAt }) {
  return boxes.filter(({ kind, x, y, z, sx, sy, sz, pitch }) => {
    const low = y - sy / 2 - heightAt(x, z);
    return kind !== KIND.netting && kind !== KIND.train && Math.min(sx, sz) >= ROOF && low > OVERHEAD && low < TOP && Math.abs(pitch) < 0.12;
  }).map(({ x, y, z, sx, sy, sz, yaw }) => ({ x, z, yaw, w: sx, l: sz, high: y + sy / 2 }));
}
