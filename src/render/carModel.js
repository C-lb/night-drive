// The car: an original boxy hatchback made from code, in street trim.
//
// Built facing +Z with +X on its left and the origin on the ground between the
// wheels, to match the car state. Parts are merged into one mesh per material,
// named after the part: paint, glass, trim, lights, tail, blinkers, and on each wheel
// tyre and rim. What comes in pairs is drawn on the left and mirrored.

import { Group, Matrix4, Mesh } from 'three/webgpu';
import { AXLE as REACH, WHEEL_RADIUS } from '../drive/car.js';
import { block, both, box, geometryOf, grid, plane, raised, rectangle, rounded, sheet, slab, turned } from './carShapes.js';
import { createCarMaterials } from './carMaterials.js';
import { SHADOW_LAYER } from './lampShadow.js';

const AXLE = { front: REACH, rear: REACH }, TRACK_HALF = 0.755;

const clamp01 = v => Math.max(0, Math.min(1, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = t => clamp01(t) ** 2 * (3 - 2 * clamp01(t));
const steps = (n, make) => Array.from({ length: n + 1 }, (_, i) => make(i / n));

// ---- The body's surfaces ----

const SILL = 0.27;
const HALF_WIDTH = 0.835;
const NOSE = 1.975, TAIL = -1.93;
const ARCH = { y: 0.37, radius: 0.42 };

// Half the width at the widest, drawn in towards both ends.
const half = z => HALF_WIDTH - 0.05 * Math.max(0, (z - 1.2) / 0.78) ** 2 - 0.035 * Math.max(0, (-z - 1.2) / 0.73) ** 2;
// Height of the edge between the sides and the top.
const shoulder = z => (z > 0.86 ? 0.9 - 0.145 * ((z - 0.86) / 1.1) ** 1.6 : 0.9 + 0.03 * clamp01((0.86 - z) / 2.7));
// The nose leans back, and the tail forwards.
const lean = ([x, y, z]) => [x, y,
  z - 0.15 * (y - 0.34) * smooth((z - 1.5) / 0.4) + 0.1 * (y - 0.36) * smooth((-1.5 - z) / 0.4)];

// The left side, by height and distance along.
const flank = (y, z, h = 0) => lean([
  half(z) - 0.03 * Math.max(0, (0.5 - y) / 0.23) ** 1.5 - 0.035 * Math.max(0, (y - 0.58) / 0.34) ** 1.5 + h, y, z]);

// The top, by distance along and across. The bonnet has a raised middle.
const deckHeight = (x, z) => {
  const across = x / (half(z) - 0.09);
  const dome = 0.022 * smooth((0.62 - Math.abs(across)) / 0.14) * smooth((1.8 - z) / 0.12) * smooth((z - 0.9) / 0.06);
  return shoulder(z) + 0.03 * (1 - across ** 2) + dome;
};
const deck = (z, x, h = 0) => lean([x, deckHeight(x, z) + h, z]);

const nose = plane(lean([0, 0.34, NOSE]), [1, 0, 0], [0, 0.989, -0.148]);
const tail = plane(lean([0, 0.36, TAIL]), [-1, 0, 0], [0, 0.995, 0.0995]);
const ground = plane([0, 0, 0], [0, 0, 1], [1, 0, 0]); // along, then across
const across = plane([0, 0, 0], [0, 1, 0], [0, 0, 1]); // up, then along, facing left

// The cabin: four flat sides leaning in from the belt to the roof.
const CABIN = {
  belt: { y: 0.89, half: 0.755, front: 0.86, back: -1.8 },
  roof: { y: 1.36, half: 0.615, front: 0.2, back: -1.45 },
};
const cabinAt = y => {
  const t = (y - CABIN.belt.y) / (CABIN.roof.y - CABIN.belt.y);
  return Object.fromEntries(['half', 'front', 'back'].map(k => [k, lerp(CABIN.belt[k], CABIN.roof[k], t)]));
};
const RISE = CABIN.roof.y - CABIN.belt.y;
const unit = (y, z) => [0, y / Math.hypot(y, z), z / Math.hypot(y, z)];
const windscreen = plane([0, CABIN.belt.y, CABIN.belt.front], [1, 0, 0], unit(RISE, CABIN.roof.front - CABIN.belt.front));
const hatch = plane([0, CABIN.belt.y, CABIN.belt.back], [-1, 0, 0], unit(RISE, CABIN.roof.back - CABIN.belt.back));
const cabinSide = (y, z, h = 0) => [cabinAt(y).half + h * 0.958, y + h * 0.285, z];

// The roof's height by the distance in from its nearest edge.
const ROOF_STEPS = [[0.07, 1.41], [0.2, 1.424], [0.38, 1.435], [0.6, 1.44]];
const roof = (z, x, h = 0) => {
  const { half: side, front, back } = CABIN.roof;
  const inside = Math.min(side - Math.abs(x), front - z, z - back);
  const i = Math.max(1, ROOF_STEPS.findIndex(([d], k) => k > 0 && (inside <= d || k === ROOF_STEPS.length - 1)));
  const [[d0, y0], [d1, y1]] = [ROOF_STEPS[i - 1], ROOF_STEPS[i]];
  return [x, lerp(y0, y1, clamp01((inside - d0) / (d1 - d0))) + h, z];
};

// ---- Its parts ----

const TO_SHOULDER = [0, 0.14, 0.3, 0.45, 0.6, 0.74, 0.87, 1];
const TO_MIDDLE = [0.96, 0.8, 0.7, 0.62, 0.55, 0.48, 0.25, 0];

// Sides, bonnet and both ends, as cross sections from one end to the other. The lower
// edge goes up over the wheels.
function shell() {
  const arch = centre => [
    [centre - ARCH.radius, SILL],
    ...steps(16, t => [centre - ARCH.radius * Math.cos(t * Math.PI), ARCH.y + ARCH.radius * Math.sin(t * Math.PI)]),
    [centre + ARCH.radius, SILL],
  ];
  const lower = [
    [TAIL, 0.35], [TAIL + 0.015, 0.34], [TAIL + 0.045, 0.33], ...arch(-AXLE.rear),
    [-0.45, SILL], [0, SILL], [0.45, SILL], ...arch(AXLE.front),
    [1.8, 0.29], [NOSE - 0.045, 0.32], [NOSE - 0.015, 0.33], [NOSE, 0.34],
  ];
  const sections = lower.map(([z, low]) => {
    const end = Math.min(NOSE - z, z - TAIL), tuck = 0.05 * Math.max(0, 1 - end / 0.045) ** 1.5; // rounds the corners
    const top = shoulder(z), side = TO_SHOULDER.map(t => flank(lerp(low, top - 0.035, t), z, -tuck));
    const [x] = side.at(-1), edge = half(z) - 0.09;
    return [
      ...side, lean([x - 0.01, top - 0.012, z]), lean([x - 0.032, top + 0.001, z]),
      ...TO_MIDDLE.map(t => deck(z, Math.min(edge * t, x - 0.045))),
    ];
  });
  const end = section => section.map(p => [p, [0, p[1], p[2]]]);
  const left = [
    grid(sections.map(s => [...s])), grid(end(sections.at(-1)).map(([p, q]) => [q, p])), grid(end(sections[0])),
  ];
  return both(left.flat());
}

// A rounded lip round each wheel arch, standing out as far as the tyres.
const FLARE = [[0.078, -0.014], [0.066, 0.018], [0.045, 0.05], [0.018, 0.066], [0, 0.063], [-0.012, 0.045], [-0.012, -0.05]];
function flare(centre) {
  const ribs = steps(22, t => {
    const angle = lerp(-0.24, Math.PI + 0.24, t);
    return FLARE.map(([out, h]) => {
      const y = ARCH.y + (ARCH.radius + out) * Math.sin(angle), z = centre + (ARCH.radius + out) * Math.cos(angle);
      const base = lerp(HALF_WIDTH + 0.004, flank(y, z)[0], smooth((out - 0.045) / 0.03));
      return [base + h, y, z];
    });
  });
  const cap = (rib, back) => rib.slice(2).flatMap((p, i) => (back ? [rib[0], p, rib[i + 1]] : [rib[0], rib[i + 1], p]).flat());
  return [...grid(ribs), ...cap(ribs[0], false), ...cap(ribs.at(-1), true)];
}
// The inside of the arch, seen past the wheel.
const liner = centre => grid(steps(12, t => {
  const angle = Math.PI * (1 - t), y = ARCH.y + (ARCH.radius + 0.004) * Math.sin(angle), z = centre + (ARCH.radius + 0.004) * Math.cos(angle);
  return [[0.5, y, z], [0.83, y, z]];
}));

function cabin() {
  const ring = ({ half: side, front, back }, y, inside = 0) => {
    const r = Math.max(0.004, 0.07 - inside), x = side - inside, z0 = back + inside, z1 = front - inside;
    const corner = (a, b, from) => steps(4, t => {
      const angle = from + t * Math.PI / 2;
      return [a + r * Math.sin(angle), y, b + r * Math.cos(angle)];
    });
    const ringed = [
      ...corner(x - r, z1 - r, 0), ...corner(x - r, z0 + r, Math.PI / 2),
      ...corner(r - x, z0 + r, Math.PI), ...corner(r - x, z1 - r, -Math.PI / 2),
    ];
    return [...ringed, ringed[0]].reverse();
  };
  const top = CABIN.roof, [inmost, peak] = ROOF_STEPS.at(-1);
  const walls = grid([
    ring(CABIN.belt, CABIN.belt.y - 0.03), ring(CABIN.belt, CABIN.belt.y), ring(top, top.y),
    ring(top, 1.387, 0.012), ring(top, 1.402, 0.035), ...ROOF_STEPS.map(([inside, y]) => ring(top, y, inside)),
  ].map(r => r.reverse()));
  const ridge = ring(top, peak, inmost); // which leaves a slit down the middle
  const [xs, zs] = [0, 2].map(k => ridge.map(p => p[k]));
  return [...walls, ...sheet((z, x) => [x, peak, z],
    [[Math.min(...zs), Math.min(...xs)], [Math.max(...zs), Math.min(...xs)], [Math.max(...zs), Math.max(...xs)], [Math.min(...zs), Math.max(...xs)]], 0)];
}

const WINDOWS = [
  [windscreen, [[-0.655, 0.05], [0.655, 0.05], [0.535, 0.755], [-0.535, 0.755]], 0.05],
  [hatch, [[-0.63, 0.07], [0.63, 0.07], [0.53, 0.52], [-0.53, 0.52]], 0.06],
];
const SIDE_WINDOWS = [
  [cabinSide, [[0.93, -0.3], [1.325, -0.3], [1.325, 0.125], [0.93, 0.68]], 0.035],
  [cabinSide, [[0.93, -1.3], [1.325, -1.17], [1.325, -0.385], [0.93, -0.385]], 0.045],
];
const seal = ([surface, outline, radius]) =>
  raised(surface, rounded(outline, radius), [[-0.004, 0.001], [0, 0.009], [0.012, 0.009], [0.018, 0.002]], { open: true });
const pane = ([surface, outline, radius]) => raised(surface, rounded(outline, radius), [[0.014, 0.004]]);

function buildParts() {
  const { front, rear } = AXLE;
  const line = (surface, a, b, wide = 0.006, n = 8) => { // a shut line
    const u = b[0] - a[0], v = b[1] - a[1], length = Math.hypot(u, v), s = -v / length * wide, t = u / length * wide;
    return sheet(surface, [[a[0] + s, a[1] + t], [a[0] - s, a[1] - t], [b[0] - s, b[1] - t], [b[0] + s, b[1] + t]], 0.003, 1, n);
  };
  const bar = (surface, w, h, a, b, height, bevel = 0.006, low = 0) => slab(surface, rectangle(w, h, a, b), low, height, bevel);
  // Seen from the side: a lip that carries the roof on past the back window, and the plates that end it
  const spoiler = [[1.355, -1.44], [1.392, -1.6], [1.404, -1.675], [1.422, -1.68], [1.436, -1.6], [1.438, -1.4], [1.425, -1.3], [1.36, -1.36]];
  const plate = [[1.2, -1.5], [1.3, -1.6], [1.404, -1.68], [1.424, -1.685], [1.436, -1.6], [1.43, -1.4], [1.36, -1.4], [1.22, -1.45]];

  const paint = [
    shell(), cabin(),
    both([
      flare(front), flare(-rear),
      // Mirrors
      block([[0.74, 0.92, 0.62], [0.94, 0.935, 0.57], [0.94, 0.935, 0.52], [0.74, 0.92, 0.52],
        [0.76, 0.99, 0.6], [0.92, 1.035, 0.55], [0.92, 1.035, 0.52], [0.76, 1.0, 0.52]]),
    ].flat()),
    slab(plane([-0.57, 0, 0], [0, 1, 0], [0, 0, 1]), spoiler, 0, 1.14, 0.004), both(slab(plane([0.565, 0, 0], [0, 1, 0], [0, 0, 1]), plate, 0, 0.022, 0.005)),
  ];

  const glass = [...WINDOWS.map(pane), both(SIDE_WINDOWS.flatMap(pane))];

  const bumper = (inner, corner, outer) => [[inner, 0.8], [corner, 0.795], [outer - Math.sign(outer) * 0.02, 0.66], [outer, 0.4],
    [outer, -0.4], [outer - Math.sign(outer) * 0.02, -0.66], [corner, -0.795], [inner, -0.8]];
  const trim = [
    ...WINDOWS.map(seal), both(SIDE_WINDOWS.flatMap(seal)),
    slab(ground, bumper(1.78, 1.97, 2.075), 0.315, 0.475, 0.022),
    slab(ground, bumper(-1.75, -1.93, -2.02), 0.335, 0.515, 0.022),
    bar(nose, 1.46, 0.205, 0, 0.262, 0.006, 0.004), // behind the grille and headlights
    ...[0.19, 0.223, 0.256, 0.289, 0.322].map(up => bar(nose, 0.76, 0.012, 0, up, 0.022, 0.003)),
    bar(tail, 1.0, 0.012, 0, 0.215, 0.012, 0.003), bar(tail, 0.16, 0.028, 0, 0.4, 0.022), // tailgate shut line and handle
    // Underneath, and the floor out to the sills
    box(1.1, 0.5, 3.5, 0, 0.52, 0), box(1.58, 0.05, 1.64, 0, 0.3, 0), box(1.4, 0.05, 0.24, 0, 0.36, 1.8), box(1.4, 0.05, 0.22, 0, 0.36, -1.79),
    turned(plane([-0.5, 0.3, -1.9], [-1, 0, 0], [0, 1, 0]), [[0.038, 0], [0.038, 0.16], [0.03, 0.16], [0.028, 0.06], [0, 0.06]], 14), // exhaust
    // Wipers and an aerial
    bar(windscreen, 0.5, 0.014, 0.3, 0.075, 0.022, 0.004, 0.01), bar(windscreen, 0.5, 0.014, -0.28, 0.075, 0.022, 0.004, 0.01),
    bar(hatch, 0.4, 0.014, 0.06, 0.1, 0.022, 0.004, 0.01),
    block([[-0.4, 1.4, 0.02], [-0.39, 1.4, 0.02], [-0.39, 1.4, 0.01], [-0.4, 1.4, 0.01], [-0.4, 1.68, -0.13], [-0.396, 1.68, -0.13], [-0.396, 1.68, -0.134], [-0.4, 1.68, -0.134]]),
    line(deck, [0.95, -0.7], [0.95, 0.7]), line(roof, [0.12, -0.5], [0.12, 0.5], 0.004),
    both([
      liner(front), liner(-rear),
      line(flank, [0.33, 0.73], [0.862, 0.73]), line(flank, [0.33, -0.36], [0.862, -0.36]), line(flank, [0.33, -0.36], [0.33, 0.73]), // the door
      line(cabinSide, [0.92, -0.343], [1.36, -0.343], 0.006, 1),
      line(deck, [0.95, 0.7], [1.93, 0.64]), // the bonnet
      slab(flank, rectangle(0.028, 0.15, 0.8, -0.24), 0, 0.022, 0.006), // door handle
      slab(across, [[0.245, -0.82], [0.33, -0.82], [0.33, 0.82], [0.245, 0.82]], 0.76, 0.835, 0.012), // sills
      sheet(plane([0.845, 0.982, 0.52], [-1, 0, 0], [0, 1, 0]), rectangle(0.13, 0.06), 0.002), // mirror glass
      raised(nose, rounded(rectangle(0.31, 0.175, 0.555, 0.262), 0.02), [[0, 0.004], [0.002, 0.026], [0.012, 0.03], [0.018, 0.014]], { open: true }),
      raised(tail, rounded(rectangle(0.31, 0.25, 0.575, 0.345), 0.02), [[0, 0], [0.002, 0.024], [0.01, 0.028]]),
    ].flat()),
  ];

  const lights = [
    both([
      raised(nose, rounded(rectangle(0.2, 0.14, 0.61, 0.262), 0.012), [[0, 0.01], [0.004, 0.02], [0.03, 0.024]]),
    ].flat()),
  ];
  const tailLens = (w, a) => raised(tail, rounded(rectangle(w, 0.215, a, 0.345), 0.01), [[0, 0.024], [0.003, 0.034], [0.014, 0.038]]);
  const tails = [both(tailLens(0.135, 0.648)), bar(hatch, 0.34, 0.022, 0, 0.545, 0.012, 0.004)]; // and one high up
  const blinkers = [both([
    raised(nose, rounded(rectangle(0.068, 0.14, 0.467, 0.262), 0.012), [[0, 0.01], [0.004, 0.02], [0.02, 0.023]]),
    tailLens(0.075, 0.475), slab(flank, rectangle(0.07, 0.035, 0.66, 0.86), 0, 0.012, 0.004),
  ].flat())];
  const plates = [bar(tail, 0.46, 0.105, 0, 0.285, 0.014), slab(plane([0, 0.395, 2.075], [1, 0, 0], [0, 1, 0]), rectangle(0.42, 0.095), 0, 0.012, 0.004)];

  return Object.fromEntries(Object.entries({ paint, glass, trim, lights, tail: tails, blinkers, plates })
    .map(([name, shapes]) => [name, geometryOf(shapes)]));
}

// A wheel round the X axis, its face towards +X.
function buildWheel() {
  const R = WHEEL_RADIUS, face = plane([0, 0, 0], [0, 1, 0], [0, 0, 1]);
  const around = (n, make) => Array.from({ length: n }, (_, i) => {
    const turn = i * 2 * Math.PI / n, c = Math.cos(turn), s = Math.sin(turn);
    return make((a, b, h) => face(a * c - b * s, a * s + b * c, h)); // a runs out from the hub
  });
  const spokes = around(8, at => block([
    at(0.04, -0.03, 0.03), at(0.04, 0.03, 0.03), at(0.21, 0.024, 0.045), at(0.21, -0.024, 0.045),
    at(0.04, -0.016, 0.078), at(0.04, 0.016, 0.078), at(0.21, 0.011, 0.09), at(0.21, -0.011, 0.09),
  ]));
  return {
    tyre: geometryOf([
      turned(face, [[0.2, -0.1], [0.27, -0.106], [0.3, -0.1], [R - 0.012, -0.085], [R - 0.004, -0.06], [R - 0.004, 0.06],
        [R - 0.012, 0.085], [0.3, 0.1], [0.27, 0.106], [0.224, 0.099], [0.215, 0.08]], 28),
      turned(face, [[0, -0.09], [0.21, -0.09]], 14), turned(face, [[0.215, 0.028], [0, 0.028]], 14), // closed behind, and behind the spokes
    ]),
    rim: geometryOf([
      turned(face, [[0.219, 0.085], [0.227, 0.104], [0.217, 0.108], [0.204, 0.098], [0.198, 0.03]], 28),
      turned(face, [[0.06, 0.03], [0.058, 0.085], [0.048, 0.094], [0, 0.096]], 16), ...spokes,
      ...around(4, at => turned((a, b, h) => at(a + 0.037, b, h), [[0.008, 0.09], [0.008, 0.103], [0, 0.103]], 6)), // wheel nuts
    ]),
  };
}

// Takes what createShading() returns.
export function createCarModel(shading) {
  const body = buildParts(), wheel = buildWheel(), { materials, set } = createCarMaterials(shading), group = new Group(), meshes = [], casting = shading.caster();
  const part = (name, geometry) => {
    const mesh = new Mesh(geometry, materials[name]);
    mesh.name = name;
    mesh.frustumCulled = false;
    meshes.push(mesh);
    const shadow = Object.assign(new Mesh(geometry, casting), { name: `${name} shadow`, frustumCulled: false });
    shadow.layers.set(SHADOW_LAYER);
    mesh.add(shadow);
    return mesh;
  };
  group.name = 'car';
  group.rotation.order = 'YXZ';
  for (const [name, geometry] of Object.entries(body)) group.add(part(name, geometry));

  const mounts = [[1, AXLE.front], [-1, AXLE.front], [1, -AXLE.rear], [-1, -AXLE.rear]].map(([side, along]) => {
    const steering = new Group(), rolling = new Group(), face = new Group();
    steering.position.set(side * TRACK_HALF, WHEEL_RADIUS, along);
    if (side < 0) face.rotation.y = Math.PI; // outer face outwards
    face.add(part('tyre', wheel.tyre), part('rim', wheel.rim));
    rolling.add(face);
    steering.add(rolling);
    group.add(steering);
    return { steering, rolling, side: side * TRACK_HALF, along };
  });

  // Poses the car from a CarState (drive/car.js). `origin` is where the drawn world
  // starts, and `time` is for the indicators.
  function sync(state, origin, time) {
    group.position.set(state.x - origin.x, state.y, state.z - origin.z);
    group.rotation.set(-state.pitch, state.heading, state.roll);
    const pitch = Math.sin(state.pitch), roll = Math.sin(state.roll);
    for (const { steering, rolling, side, along } of mounts) {
      steering.position.y = WHEEL_RADIUS - (along * pitch + side * roll);
      steering.rotation.y = along > 0 ? -state.steer : 0; // steer is positive to the right
      rolling.rotation.x = state.wheelSpin;
    }
    group.updateMatrixWorld(true);
    set({ braking: state.brake > 0.01, blink: state.indicator && time % 0.72 < 0.38 ? state.indicator : null });
  }

  // After each frame, so that the next one knows how far everything has moved
  const settle = () => { for (const mesh of meshes) (mesh.userData.before ??= new Matrix4()).copy(mesh.matrixWorld); };
  // When the origin has moved
  const shift = ({ x, z }) => { for (const mesh of meshes) mesh.userData.before?.premultiply(new Matrix4().makeTranslation(-x, 0, -z)); };
  return { group, sync, settle, shift };
}
