// What a piece of the city contains, before it is turned into anything to draw. Plain
// lists, so that the tests can check them. Places are in metres from the middle of the
// piece's junction (see block.js).
//
// YAW turns a thing's front, its local +Z, towards heading `yaw`. Seen from the front,
// its local +X is on the right.
//
//   boxes   {x, y, z, sx, sy, sz, yaw, pitch, colour, kind}  x, y, z is the centre
//   walls   {x, y, z, w, h, yaw, bays, floors, face, seed, lit, tint, grime}  bottom centre
//   shops   {x, y, z, w, h, yaw, kind, state, seed, tint}  bottom centre
//   signs   {x, y, z, w, h, d, yaw, board, tubes, colours: [a, b, panel], power, frame, wear, over,
//           and from signLife.js fault, which, channel, tilt}  centre
//   lights  {x, y, z, colour, power, yaw, wide}  what falls on whatever is near; wide: all round; `channel`: goes as that failing sign does;
//           y is above the ground there, and `ground` is how high that is
//   ground  triangles: corners [x, y, z], marks [kind, u, v] and lies [metres from the middle of
//           the street, which street] (streets.js)
//   cars, trees, steam   {x, z, yaw, …}; cars also `lean`, [to their left, ahead], metres a metre
//   posts   {x, z, yaw, w, l}  poles and legs on the pavement, for other things to keep clear of
//   feet, roofs   worked out from all of this at the end (standing.js)
//   signals {x, y, z, yaw, light, arrow}  the lamps of a traffic light, for signals.js

// How the box shader dresses a box. The numbers are part of the shader (materials.js).
export const KIND = {
  plain: 0, round: 1, unit: 2, metal: 3, bamboo: 4, netting: 5, tube: 6, canvas: 7, concrete: 8, lamp: 9,
  crate: 10, leaves: 11, cloth: 12, cage: 13, ridged: 14, roof: 15, edge: 16, fence: 17, dark: 18, enamel: 19, panel: 20,
  // Only drawn in looks that list them in `boxes` (boxExtras.js)
  screen: 21, vending: 22, lantern: 23, noren: 24, brick: 25, arch: 26, train: 27, beacon: 28, glow: 29, tile: 30, bush: 31,
};

export const MARK = { asphalt: 0, white: 1, yellow: 2, pavement: 3, kerb: 4, hatch: 5, word: 6, grate: 7, tactile: 8, limit: 9, cover: 10 };

// The ground of a flat city
export const LEVEL = () => 0;
const OFF = 0.02;     // metres that a triangle of the ground may miss the hill by; it is cut in two while it does
const TOUCHING = 0.3; // metres above the road, under which a thing stands on the ground
const LISTS = ['boxes', 'walls', 'shops', 'signs', 'lights', 'signals', 'cars', 'trees', 'steam', 'posts'];

// heightAt(x, z) is how high the ground is, with x and z from the piece's junction.
//
// Everything is placed as if the ground were flat, in groups that stand on one spot:
// on(x, z, build) lifts all that `build` adds by the height there.
export function createContent(heightAt = LEVEL) {
  const content = {
    boxes: [], walls: [], shops: [], signs: [], lights: [], cars: [], trees: [], steam: [], signals: [], posts: [],
    ground: { corners: [], marks: [], lies: [] },
  };
  const sloping = heightAt !== LEVEL;

  // What stands on the ground reaches down to it, or up from it, wherever that is.
  function settle(box) {
    const low = box.y - box.sy / 2 - content.lift, ground = heightAt(box.x, box.z);
    if (box.base) { delete box.base; return; } // knows its own depth
    if (low > TOUCHING || Math.abs(box.pitch) > 0.05) return;
    const bottom = ground + low, top = box.y + box.sy / 2;
    if (top - bottom < box.sy * 0.5 || Math.abs(ground - content.lift) < 0.01) return;
    box.y = (top + bottom) / 2;
    box.sy = top - bottom;
  }
  function corner(kind, [x, y, z], uv) {
    content.ground.corners.push(x, sloping ? y + heightAt(x, z) : y, z);
    content.ground.marks.push(kind, ...uv);
  }
  function lay(kind, points, uvs) {
    if (sloping) {
      const far = (a, b) => Math.hypot(points[a][0] - points[b][0], points[a][2] - points[b][2]);
      const n = [0, 1, 2].reduce((best, k) => (far(k, (k + 1) % 3) > far(best, (best + 1) % 3) ? k : best), 0), m = (n + 1) % 3, o = (n + 2) % 3;
      const missing = shares => { const at = k => shares.reduce((sum, v, q) => sum + v * points[q][k], 0); return Math.abs(heightAt(at(0), at(2)) - shares.reduce((sum, v, q) => sum + v * heights[q], 0)); };
      const heights = points.map(q => heightAt(q[0], q[2])), between = v => [0, 1, 2].map(q => (q === n ? 1 - v : q === m ? v : 0));
      if (far(n, m) > 1 && [[1 / 3, 1 / 3, 1 / 3], between(0.25), between(0.5), between(0.75)].some(v => missing(v) > OFF)) {
        const half = (p, q) => p.map((v, k) => (v + q[k]) / 2), at = half(points[n], points[m]), uv = half(uvs[n], uvs[m]);
        lay(kind, [points[n], at, points[o]], [uvs[n], uv, uvs[o]]);
        lay(kind, [at, points[m], points[o]], [uv, uvs[m], uvs[o]]);
        return;
      }
    }
    points.forEach((p, n) => corner(kind, p, uvs[n]));
  }

  const level = new WeakMap(); // boxes as they would be in a flat city
  return Object.assign(content, {
    levelOf: box => level.get(box) ?? box,
    // A piece of a box, with `change` for what is different
    partOf(box, change) {
      const part = { ...box, ...change }, was = level.get(box);
      if (was) level.set(part, { y: was.y + part.y - box.y, sy: part.sy });
      return part;
    },
    heightAt, sloping, lift: 0,
    lifted(lift, build) {
      if (!sloping) return build();
      const from = LISTS.map(name => content[name].length), before = content.lift;
      content.lift = lift;
      const result = build();
      LISTS.forEach((name, k) => {
        for (const thing of content[name].slice(from[k])) {
          if (name === 'boxes' && !level.has(thing)) level.set(thing, { y: thing.y, sy: thing.sy });
          if (name === 'lights') { thing.ground = heightAt(thing.x, thing.z); thing.y = Math.max(0.3, thing.y + lift - thing.ground); continue; }
          if (name === 'cars' || name === 'trees' || name === 'steam' || name === 'posts') { thing.y = heightAt(thing.x, thing.z); continue; }
          thing.y += lift;
          if (name === 'boxes') settle(thing);
        }
      });
      content.lift = before;
      return result;
    },
    on(x, z, build) { return content.lifted(heightAt(x, z), build); },
    box(kind, colour, x, y, z, sx, sy, sz, yaw = 0, pitch = 0) {
      content.boxes.push({ kind, colour, x, y, z, sx, sy, sz, yaw, pitch });
    },
    // A bar of thickness t from a to b, each [x, y, z].
    bar(kind, colour, a, b, t, wide = t) {
      const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], flat = Math.hypot(dx, dz);
      content.boxes.push({
        kind, colour, x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, z: (a[2] + b[2]) / 2,
        sx: wide, sy: t, sz: Math.hypot(flat, dy), yaw: flat > 1e-6 ? Math.atan2(dx, dz) : 0, pitch: -Math.atan2(dy, flat),
      });
    },
    // Four corners [x, z] going round, with [u, v] for each.
    flat(kind, y, corners, uvs) {
      for (const three of [[0, 1, 2], [0, 2, 3]]) lay(kind, three.map(n => [corners[n][0], y, corners[n][1]]), three.map(n => (uvs ? uvs[n] : [0, 0])));
    },
    triangle(kind, a, b, c, uvs = [[0, 0], [0, 0], [0, 0]]) {
      lay(kind, [a, b, c], uvs);
    },
  });
}

// A straight line to put things along, such as one side of a block. It starts at (x, z)
// and faces `yaw`. s runs along it, to the right for someone looking at its front; out
// is towards the road.
export function createFrame(x, z, yaw, length) {
  const nx = Math.sin(yaw), nz = Math.cos(yaw);
  return {
    yaw, length,
    at: (s, out, y = 0) => [x + nz * s + nx * out, y, z - nx * s + nz * out],
  };
}

// The four sides of a rectangle, looking outwards.
export const sidesOf = ({ x0, z0, x1, z1 }) => ({
  '+z': createFrame(x0, z1, 0, x1 - x0),
  '+x': createFrame(x1, z1, Math.PI / 2, z1 - z0),
  '-z': createFrame(x1, z0, Math.PI, x1 - x0),
  '-x': createFrame(x0, z0, -Math.PI / 2, z1 - z0),
});
