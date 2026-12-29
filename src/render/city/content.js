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
//   signs   {x, y, z, w, h, d, yaw, board, tubes, colours: [a, b, panel], power, flicker, frame, wear, over}  centre
//   lights  {x, y, z, colour, power, yaw, wide}  what falls on whatever is near; wide: all round
//   ground  triangles: corners [x, y, z] and marks [kind, u, v]
//   cars, trees, steam   {x, z, yaw, …}
//   posts   {x, z, yaw, w, l}  what stands on the pavement, for the dark round its foot
//   signals {x, y, z, yaw, light, arrow}  the lamps of a traffic light, for signals.js

// How the box shader dresses a box. The numbers are part of the shader (materials.js).
export const KIND = {
  plain: 0, round: 1, unit: 2, metal: 3, bamboo: 4, netting: 5, tube: 6, canvas: 7, concrete: 8, lamp: 9,
  crate: 10, leaves: 11, cloth: 12, cage: 13, ridged: 14, roof: 15, edge: 16, fence: 17, dark: 18, enamel: 19, panel: 20,
};

export const MARK = { asphalt: 0, white: 1, yellow: 2, pavement: 3, kerb: 4, hatch: 5, word: 6, grate: 7, tactile: 8 };

export function createContent() {
  const content = {
    boxes: [], walls: [], shops: [], signs: [], lights: [], cars: [], trees: [], steam: [], signals: [], posts: [],
    ground: { corners: [], marks: [] },
  };
  return Object.assign(content, {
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
      const { ground } = content;
      for (const n of [0, 1, 2, 0, 2, 3]) {
        ground.corners.push(corners[n][0], y, corners[n][1]);
        ground.marks.push(kind, ...(uvs ? uvs[n] : [0, 0]));
      }
    },
    triangle(kind, a, b, c, uvs = [[0, 0], [0, 0], [0, 0]]) {
      [a, b, c].forEach((p, n) => {
        content.ground.corners.push(...p);
        content.ground.marks.push(kind, ...uvs[n]);
      });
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
