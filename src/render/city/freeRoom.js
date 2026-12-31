// What stands on the pavement along one side of a block, and where there is room between.
// `back` is metres from the kerb towards the houses, and s runs along the side's frame.

const HEAD = 2.1, STEP = 0.32; // metres: what is wholly above or below these is in nobody's way

// As {s0, s1, d0, d1}: along the kerb, and back from it
export function standingBy(content, frame, width) {
  const [ox, , oz] = frame.at(0, 0), sin = Math.sin(frame.yaw), cos = Math.cos(frame.yaw), list = [];
  const add = (x, z, yaw, w, l) => {
    const s = (x - ox) * cos - (z - oz) * sin, d = -(x - ox) * sin - (z - oz) * cos, turn = yaw - frame.yaw, c = Math.abs(Math.cos(turn)), n = Math.abs(Math.sin(turn)), a = (w * c + l * n) / 2, b = (w * n + l * c) / 2;
    if (d + b > 0 && d - b < width && s + a > 0 && s - a < frame.length) list.push({ s0: s - a, s1: s + a, d0: d - b, d1: d + b });
  };
  for (const box of content.boxes) {
    const { x, z, sx, sz, yaw, pitch } = box, { y, sy } = content.levelOf(box);
    const d = -(x - ox) * sin - (z - oz) * cos;
    if (d < -5 || d > width + 5) continue; // most of them, on other sides or in the house
    const c = Math.abs(Math.cos(pitch)), n = Math.abs(Math.sin(pitch)), high = (sy * c + sz * n) / 2;
    if (y - high < HEAD && y + high > STEP) add(x, z, yaw, sx, sz * c + sy * n);
  }
  for (const { x, z, yaw = 0, w, l = w } of content.posts) add(x, z, yaw, w, l);
  for (const { x, z } of content.trees) add(x, z, 0, 0.5, 0.5);
  return list;
}

// Stretches [from, to] of the line `back` from the kerb where something `half` wide each way fits
export function gapsIn(things, back, half, from, to) {
  const inWay = things.filter(t => t.d0 < back + half && t.d1 > back - half).sort((a, b) => a.s0 - b.s0), gaps = [];
  let s = from;
  for (const t of inWay) { if (t.s0 - half > s) gaps.push([s, Math.min(to, t.s0 - half)]); s = Math.max(s, t.s1 + half); }
  if (s < to) gaps.push([s, to]);
  return gaps.filter(([a, b]) => b - a > 0);
}
