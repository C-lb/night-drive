// Tokyo, as data; hongkong.js explains how a look is put together. Its words are in
// tokyoSigns.js and its own drawings in tokyoPictures.js.

import { bicycle, faces, shopBacks, shopFronts } from './tokyoPictures.js';
import { TOKYO_SIGNS } from './tokyoSigns.js';

const TILE = [0xc9c6bd, 0xb4b8ba, 0xa58f80, 0x8f7566, 0xd2cec4, 0x9aa6a8, 0xbfae98, 0x7f8a90, 0x8c5e4c];
const PALE = [0xd4d2cb, 0xc6cacb, 0xdad4c6, 0xb9bfc1, 0xcfc6b8];
const SIDING = [0xcfc8b8, 0xb8b4a6, 0xa9b0b0, 0xd6d2c8, 0x9a8a78, 0x8b969c, 0xc4b49c];
const GLASS = [0x64747f, 0x556a74, 0x737c84, 0x5b6468];
const WHITE = 0xf4f9fc;

const zakkyo = {
  floors: [4, 9], floor: 3.2, bay: 3, width: [5.2, 8.6], depth: [12, 16], ground: 4.1,
  faces: ['zakkyo', 'tiled'], tints: [...TILE, 0x8c7f78, 0x7d8a8c, 0xa89a88, 0x5d6468, 0xc2b6a4], grime: [0.1, 0.6], lit: [0.45, 0.8],
  ledges: 0, ledge: [0.05, 0.1], units: 0.16, cages: 0, pipes: 1, laundry: 0, overhang: 0, canopy: 0.12, scaffold: 0, roof: 'plant', outsideStairs: 0.34, rim: 0.05,
  changed: 0.16, piers: 0.7, ducts: 0.3, wiring: 0.6, hoods: 0.08, railed: 0.45, attic: 0.3,
};

export const tokyo = {
  id: 'tokyo',

  streets: {
    pavement: { street: 2.7, avenue: 4.8 },
    kerb: 0.15,
    lineColour: 0xe4e6e2, edgeColour: 0xe8941c,
    slabs: [0x585b5e, 0x6e7276], kerbColour: 0x868a8c,
    crossing: 'zebra',
    centre: 'orange',                // orange where nobody may overtake, white dashes elsewhere
    edges: 'white',
    boxJunction: 0,
    scramble: { districts: ['neon'], share: 0.6 },
    limits: true,                    // the speed limit in the lanes, as the network has it
    bicycles: true,
    tactile: 0xd8a81c,               // strips that lead people who can't see
    paint: { 80: 'number', 90: 'number', bicycle },
    slow: 0,
    medianFence: false, hedge: true,
    railings: 0.6, guard: true,
    lights: { lie: true, far: true }, // traffic lights lie on their side, the second across the junction
    lamps: { spacing: 29, height: 8.4, reach: 2.6, colour: 0xe6f0ff, power: 40, junction: { reach: 4.4, share: 0.75, height: 6.9 } },
    poles: { spacing: 27, lamp: { height: 5.7, colour: 0xe2eeff, power: 28 } },
    parked: { share: 0.3, kerb: 0.05, kinds: { kei: 3, keivan: 3, keitruck: 2 } },
    lot: { kinds: { taxi: 1, kei: 3, keivan: 2, van: 2, hatch: 2, saloon: 1, estate: 2, lorry: 1 } },
    things: { every: 13 },
    steam: 0.12,
  },

  vehicles: {
    plate: 'tokyo',
    paints: [0xf0f1ef, 0xf0f1ef, 0xc3c7ca, 0x1c1f22, 0x43484d, 0x8a9096, 0x24344c, 0xd9cfb8, 0x7c1f1c, 0x9fb4b8],
    // Nobody runs these firms. name counts from 1 in `names`.
    coats: {
      taxi: [{ paint: 0xe2d8c2, roof: 0x54213f, name: 1 }, { paint: 0xe2d8c2, roof: 0x54213f, name: 1 }, { paint: 0x54213f, name: 2 }],
      keitruck: [{ paint: 0xeef0ee }, { paint: 0xeef0ee }, { paint: 0xc3c7ca }],
      keivan: [{ paint: 0xf0f1ef, name: 4 }, { paint: 0xf0f1ef }, { paint: 0xc3c7ca }, { paint: 0x8fa9a4 }, { paint: 0xf0f1ef, name: 5 }],
      van: [{ paint: 0xf0f1ef, name: 3 }, { paint: 0xf0f1ef }, { paint: 0xe9e4d6, name: 5 }, { paint: 0xc3c7ca }],
      estate: [{ paint: 0xf0f1ef, name: 4 }, { paint: 0xf0f1ef }, { paint: 0xb9bdc0 }],
      lorry: [{ paint: 0xf0f1ef, roof: 0xf0f1ef, name: 3 }, { paint: 0x2f5a73, roof: 0xe9e4d6, name: 5 }, { paint: 0xe9e4d6, roof: 0xb9bdc0 }],
    },
    signs: [{ text: 'ねこ', back: 0xfff0cf, ink: 0x54213f }],
    names: [
      { text: 'ねむりねこ交通', small: 'SLEEPY CAT TAXI', ink: 0x54213f, drawing: 'cat' }, { text: 'ねむりねこ交通', small: 'SLEEPY CAT TAXI', ink: 0xe2d8c2, drawing: 'cat' },
      { text: 'よつゆ便', small: 'NIGHT DEW DELIVERY', ink: 0x2a5c74, drawing: 'drop' }, { text: '豆電球電設', small: 'LITTLE BULB ELECTRIC', ink: 0xb4591c, drawing: 'bulb' }, { text: 'くじら坂豆腐店', small: 'WHALE HILL TOFU', ink: 0x23406a, drawing: 'whale' },
    ],
    more: ['kei', 'keivan', 'keitruck', 'estate', 'lorry'],
    shapes: { taxi: 'tallTaxi' },
  },

  shopTints: [0x8f9496, 0x7c7468, 0x5c6468, 0x8c6a58, 0xa8a298, 0x4c5058, 0x6e5148],
  homes: true,
  // What the box shader draws for this look alone (boxExtras.js)
  boxes: ['screen', 'vending', 'lantern', 'noren', 'brick', 'arch', 'train', 'beacon', 'glow', 'tile', 'bush'],
  room: { boxes: 12000, signs: 600, walls: 540 },
  cornerCut: [3.5, 6.5],
  beacons: 55,                       // metres above which roofs carry red lamps
  awnings: 0.16,
  recessed: 0.3,                     // share of shops that stand back under the floors above

  // The first five are homes and small offices, let one window at a time.
  faces: ['zakkyo', 'tiled', 'mansion', 'house', 'aparto', 'glazed', 'ribbon', 'grid', 'curtain', 'party'],
  interiors: {
    openAir: ['ramen', 'izakaya', 'fruit', 'flowers', 'drugstore', 'arcade'],
    glazed: ['konbini', 'electrics', 'clothes', 'books', 'laundry', 'bakery', 'barber', 'cafe', 'lobby'],
  },
  draw: { faces, shopBacks, shopFronts },

  // Metres that the way upstairs takes of a ground floor, and about what each shop takes
  frontage: { door: 1.5, unit: 4.6 },
  canopyGap: 0.9, // metres from the edge of a canopy to the kerb, where posts stand

  // What hangs on the fronts of some kinds of shop (frontage.js). The convenience stores are
  // four chains that don't exist: no real one here has these colours.
  fronts: {
    izakaya: { always: true, lanterns: [0xff2f14, 0xff2f14, 0xffdcae], cloth: [0x1c2f55, 0x7a1c16, 0x2a2622] },
    ramen: { lanterns: [0xff2f14], cloth: [0x8c1f16, 0x1c2f55, 0xd8d0bc] },
    konbini: {
      always: true, power: 11, chains: [
        { stripes: [0xd8307c, 0x4a1a5c], sign: [0xd8307c, 0xffffff, 0xffffff, 0xff2a88] },
        { stripes: [0x12a8b0, 0x7a2a90], sign: [0x7a2a90, 0xffffff, 0x9af0f0, 0xa030ff] },
        { stripes: [0xf4c8d8, 0x1a7f8c], sign: [0x147f8c, 0xffe0ec, 0xffffff, 0x10c8e0] },
        { stripes: [0x8a4ad8, 0xd8f0a0], sign: [0xd8f0a0, 0x5a2aa8, 0x5a2aa8, 0x9a50ff] },
      ],
    },
    drugstore: { power: 10 }, arcade: { always: true, power: 10 },
  },
  screens: { on: ['commercial', 'zakkyo'], cut: 0.85, flat: 0.4, power: 3.4 },

  // Where bars and small signs run along quieter streets (pockets.js)
  pockets: { every: 140, length: [84, 122] },

  kinds: {
    zakkyo,
    lowZakkyo: { ...zakkyo, floors: [2, 5], outsideStairs: 0.25, lit: [0.35, 0.65] },
    commercial: {
      floors: [6, 11], floor: 3.8, bay: 3.6, width: [13, 22], depth: [14, 18], ground: 5,
      faces: ['glazed', 'grid', 'glazed'], tints: [...PALE, ...GLASS], grime: [0, 0.25], lit: [0.85, 1],
      ledges: 0, ledge: [0.1, 0.2], units: 0, cages: 0, pipes: 0, laundry: 0, overhang: 0, canopy: 0.35, scaffold: 0, roof: 'plant', rim: 0.25, changed: 0.12, piers: 0.8, railed: 0.3, attic: 0.2,
    },
    mansion: {
      floors: [7, 13], floor: 3, bay: 3.4, width: [11, 19], depth: [13, 17], ground: 4,
      faces: ['mansion'], tints: [...PALE, ...TILE], grime: [0.05, 0.4], lit: [0.35, 0.65],
      ledges: 1, ledge: [0.5, 0.9], units: 0, cages: 0, pipes: 1, laundry: 0, overhang: 0, canopy: 0.2, scaffold: 0, roof: 'plant', rim: 0, changed: 0.05, balconies: 0.85, railed: 0.4, attic: 0.25,
    },
    office: {
      floors: [20, 40], floor: 4, bay: 1.8, width: [26, 40], depth: [18, 23], ground: 7.5, podium: [1, 3],
      faces: ['curtain', 'ribbon', 'curtain'], tints: [...GLASS, 0x9aa0a2], grime: [0, 0.08], lit: [0.45, 0.85],
      ledges: 0, ledge: [0.1, 0.2], units: 0, cages: 0, pipes: 0, laundry: 0, overhang: 0, canopy: 0.5, scaffold: 0, roof: 'crown', fins: true, changed: 0.03, edgeLight: 0, rim: 0, lobby: true,
    },
    midOffice: {
      floors: [8, 13], floor: 3.7, bay: 3, width: [14, 24], depth: [15, 19], ground: 5,
      faces: ['ribbon', 'grid', 'curtain'], tints: [...PALE, ...GLASS], grime: [0, 0.25], lit: [0.35, 0.75],
      ledges: 0, ledge: [0.1, 0.2], units: 0, cages: 0, pipes: 0, laundry: 0, overhang: 0, canopy: 0.4, scaffold: 0, roof: 'plant', rim: 0, changed: 0.12, piers: 0.8, railed: 0.3, attic: 0.3,
    },
    house: {
      floors: [1, 2], floor: 2.9, bay: 3.2, width: [6.2, 9.5], depth: [9, 12], ground: 3.05,
      faces: ['house'], tints: SIDING, grime: [0.1, 0.55], lit: [0.35, 0.7],
      ledges: 0, ledge: [0.1, 0.2], units: 0.14, cages: 0, pipes: 1, laundry: 0, overhang: 0, canopy: 0, scaffold: 0, gable: true, hoods: 0.45, wiring: 0.4,
    },
    aparto: {
      floors: [1, 2], floor: 2.9, bay: 3.6, width: [11, 17], depth: [9, 12], ground: 3.05,
      faces: ['aparto', 'mansion'], tints: SIDING, grime: [0.2, 0.6], lit: [0.35, 0.7],
      ledges: 1, ledge: [0.6, 0.9], units: 0.1, cages: 0, pipes: 2, laundry: 0, overhang: 0, canopy: 0, scaffold: 0, roof: 'plant', changed: 0.08, balconies: 0.8, wiring: 0.5, hoods: 0.2,
    },
    lot: { lot: true, width: [8, 13.5], depth: [11, 12] },
  },

  districts: {
    neon: {
      kinds: { zakkyo: 8, commercial: 2 }, corners: { commercial: 1 },
      behind: { count: [1, 3], kinds: { mansion: 2, midOffice: 1 }, yard: { lowZakkyo: 1 } },
      signs: { blades: [1, 4], wall: 0.6, roof: 0.75, reach: 0.72, neon: 0.75, shopTubes: 0.5, stackTubes: 0.45, stack: 0.93, tall: 0.75, strength: 1.2 },
      screens: 1, open: 0.92, trees: 0.1, lamps: 0.3, shopLight: 3.6,
      things: { bicycles: 2, bollards: 2, cabinet: 2, cones: 1, hedge: 1, post: 0.3 },
      clutter: { machines: 0.2, pots: 0.12, crates: 0.18, bikes: 0.12, cones: 0.08 },
    },
    offices: {
      kinds: { office: 6, midOffice: 2 }, corners: { office: 1 },
      behind: { count: [0, 1], kinds: { office: 1 } },
      signs: { blades: [-3, 1], wall: 0.12, roof: 0.06, reach: 0.3, neon: 0, stack: 0.05, tall: 0.6 },
      pocket: { kinds: { zakkyo: 7, commercial: 2, midOffice: 1 }, corners: { commercial: 1 }, open: 0.92, trees: 0.1, screens: 0.5, signs: { blades: [1, 5], wall: 0.7, roof: 0.6, reach: 0.7, neon: 0.9, shopTubes: 0.65, stackTubes: 0.65, stack: 0.93, tall: 0.75, strength: 1.1 } },
      open: 0.7, trees: 0.45, row: 9,
      things: { hedge: 4, bollards: 2, cabinet: 1, post: 0.3, bicycles: 0.5 },
      clutter: { machines: 0.08, pots: 0.1 },
    },
    lowrise: {
      kinds: { house: 8, aparto: 2.4, lowZakkyo: 2.2, lot: 1.1 }, corners: { lowZakkyo: 3, aparto: 1 },
      behind: { count: [0, 0], kinds: { mansion: 1 }, yard: { house: 7, aparto: 1 } },
      signs: { blades: [-2, 1], wall: 0.05, roof: 0, reach: 0.12, neon: 0.05, strength: 0.65, stack: 0.22, tall: 0.6 },
      // Snack bars: low houses, small signs
      pocket: { kinds: { lowZakkyo: 7, house: 2, aparto: 0.6 }, homes: 0.12, open: 0.85, signs: { blades: [1, 5], wall: 0.6, roof: 0.3, reach: 0.5, neon: 0.9, shopTubes: 0.6, stackTubes: 0.75, stack: 0.93, tall: 0.6, strength: 1.1 } },
      homes: 0.56, open: 0.72, trees: 0.12, lamps: 1,
      things: { cabinet: 1, bicycles: 1.4, post: 0.6, cones: 0.8, hedge: 0.8 },
      clutter: { machines: 0.4, pots: 0.62, crates: 0.1, bikes: 0.34, cones: 0.07 },
    },
    elevated: {
      kinds: { zakkyo: 5, lowZakkyo: 3, mansion: 3, midOffice: 1, lot: 0.4 }, corners: { commercial: 1, mansion: 1 },
      behind: { count: [1, 2], kinds: { mansion: 1 }, yard: { house: 2, lowZakkyo: 1 } },
      signs: { blades: [-1, 1], wall: 0.2, roof: 0.15, reach: 0.25, neon: 0.1, stack: 0.55, tall: 0.7 },
      pocket: { kinds: { zakkyo: 6, lowZakkyo: 4, mansion: 1 }, open: 0.92, signs: { blades: [1, 5], wall: 0.7, roof: 0.6, reach: 0.7, neon: 0.85, shopTubes: 0.55, stackTubes: 0.65, stack: 0.93, tall: 0.75, strength: 1.2 } },
      screens: 0.3, open: 0.85, trees: 0.06, lamps: 0.9,
      things: { bicycles: 4, bollards: 1, cabinet: 2, cones: 1, post: 0.3 },
      clutter: { machines: 0.24, pots: 0.2, crates: 0.4, bikes: 0.25, cones: 0.08 },
    },
  },

  overhead: {
    // An expressway on single legs, over one avenue in every three
    railway: {
      road: true, one: 3, deck: 8.4, width: 17, every: 26, wash: 0xb8ffe0,
      // Neon that shows from below it (underRailway.js)
      under: { quiet: { low: [0, 1], legs: 0.2, beams: 0.2, shopTubes: 0.2, open: 0.6 }, lively: { low: [0, 1], legs: 0.45, beams: 0.5, shopTubes: 0.45, open: 0.9 } },
    },
    viaduct: { districts: ['elevated'], width: 9.4 },
    footbridge: { share: 0.12, on: 'avenue', deck: 6, width: 3 },
  },

  signs: {
    ...TOKYO_SIGNS,
    symbols: ['car'],
    clearance: 5.9,
    strict: true,                    // they run into nothing, not even into each other
    past: 1.45,                      // how far a sign may reach past the kerb: short of the lanes
    overPavement: 3.2,
    shopTubes: 0.04,
    // Each floor put up its own plate: `small` of them don't fill their place, `gone` have come
    // down, and `loose` hang from one corner.
    stack: { width: [1.15, 1.6], most: 8, tubes: 0.05, plates: { small: 0.6, least: 0.6, gone: 0.12, loose: 0.32 } },
    neon: [[0xff2418, 0xffa020], [0x1f6cff, 0x30e0ff], [0xff2a90, 0x30b8ff], [0xff2418, 0xfff0e0], [0x10d8b0, 0x2f7cff], [0x8a3cff, 0xff4ab0], [0x2f7cff, 0xff2a5c]],
    // White faces with strong letters, and strong faces with white ones. The light they throw
    // is that of the letters: pale light from this many signs turns the whole street grey.
    boxes: [
      [WHITE, 0xd0141c, 0xd0141c, 0xff2a20], [WHITE, 0x1548b8, 0x1548b8, 0x1c5cff], [WHITE, 0x101418, 0x101418, 0x4a90ff], [WHITE, 0x0a8048, 0x0a8048, 0x10e080], [WHITE, 0xc81878, 0xc81878, 0xff2090],
      [0xd8141c, 0xffffff, 0xffffff, 0xff2418], [0x1450c8, 0xffffff, 0xffffff, 0x1f60ff], [0xffd21c, 0x141414, 0xd0141c, 0xffa414], [0x0c8a4c, 0xffffff, 0xffffff, 0x10e080], [0x14181e, 0xf4f8ff, 0xf0c040, 0x3a6cff], [0xf0701c, 0xffffff, 0xffffff, 0xff7414], [0x20a8c8, 0xffffff, 0xffffff, 0x10c4f4],
    ],
    // Degrees round the colour circle, for a stretch each
    hues: { every: 36, share: 0.3, list: [215, 5, 165, 25, 205, 345, 225, 260] },
    // What the signs are doing (signLife.js)
    life: {
      out: 0.17, partly: 0.17, failing: 0.09, levels: [[3.5, 0.12, 0.4], [4.5, 0.55, 1.2], [1.2, 1.3, 1.9]], strong: { every: 26, least: 2.6, most: 4 },
      floors: { own: 0.6, out: 1.5 }, // of the plates in a stack: how many are lit on their own account, and how much more often one is out
      noticed: 1.8,                   // signs large enough to notice from the road fail this much more often
      screens: { off: 0.16, dim: 0.26, stuck: 0.12, on: 0.36, bright: 0.1 },
    },
    tubePower: 9, boxPower: 4.4, pale: { tubes: 0.22, boxes: 0.45 },
  },

  windows: { 0xf0f6ff: 7, 0xe2eeff: 4, 0xfff0d2: 3, 0xffd9a0: 2, 0xd8f4ff: 1 },
  rims: [0xe8f2ff, 0x9cc8ff],

  sky: {
    low: 0x45474f, high: 0x1a1d25, cloud: 0x3b3f49, haze: 0.0036, street: 0.21, vivid: 0.2, vividGround: 0.1, aloft: 0.9,
    skyline: 0.13, hills: { height: 0.03, colour: 0x0a0e15, lights: 0.1 },
    ambient: { up: 0x455a84, down: 0x31363f },
    below: true,
    tower: { at: 0.31, tall: 0.24, colour: 0xff6a1c },
  },
};
