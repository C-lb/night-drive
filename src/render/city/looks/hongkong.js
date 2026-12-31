// Everything that makes the Hong Kong look its own, as data. Another city is another
// file like this one, listed in looks/index.js under the id of its style in
// drive/cityStyles.js. The numbers are metres, floors or shares from 0 to 1, and
// colours are 0xrrggbb. A pair is a range, a list is picked from evenly and an object
// of numbers is picked from by weight.

import { HONG_KONG_SIGNS } from './hongkongSigns.js';

const PLASTER = [0xb9a98a, 0x9fae9a, 0xb59c94, 0xa8a49a, 0xc0b08e, 0x8fa3a0, 0xb08f80, 0x9c9a92, 0xa9b0a4, 0xc2b7a3];
const TILE = [0xb9a7a0, 0xa9adaf, 0xc4b8a4, 0x93a5a3, 0xbda59a, 0xaeb29c, 0xb3b0aa];
const GLASS = [0x5b6b78, 0x4f6a6c, 0x6a6f7a, 0x5c5f63, 0x466070];

export const hongkong = {
  id: 'hongkong',

  // What is under the wheels
  streets: {
    pavement: { street: 3.2, avenue: 4.4 }, // from the kerb to the buildings
    kerb: 0.15,
    lineColour: 0xd8d6cc, edgeColour: 0xd9a92c,
    crossing: 'yellow stripes',      // over the approaches to a junction with lights
    edges: 'double yellow',          // where nobody may park
    boxJunction: 0.5,                // share of junctions with a yellow hatched box
    roadWords: true,                 // LOOK RIGHT and LOOK LEFT for people crossing
    slow: 0.25,
    paint: {
      lookRight: (ink, text) => text('望右→', 'LOOK RIGHT'), lookLeft: (ink, text) => text('←望左', 'LOOK LEFT'),
      slow: (ink, text) => text('慢', 'SLOW'),
    },
    medianFence: true,
    railings: 0.55,                  // share of kerb sides with a fence near the junction
    lamps: { spacing: 27, height: 8.6, reach: 2.4, colour: 0xffd6a8, power: 46, junction: { reach: 5, share: 0.8 } },
    parked: { share: 0.5, kinds: { taxi: 3, saloon: 4, van: 3, minibus: 1, hatch: 3 } },
    steam: 0.35,
  },

  // Any colour in `paints`, except for the kinds that all look alike
  vehicles: {
    plate: 'hongkong',
    paints: [0xe8e8e4, 0xb8bcc0, 0x25282c, 0x54585c, 0x7a1c1a, 0x1c3050, 0x8a8f94, 0xf2f2ee, 0x30463c],
    // Nobody runs these firms, and no fleet of taxis there has this colour: they are red, green,
    // blue, orange, yellow, pink and black. name counts from 1 in `names`,
    // which keep to the rules at the top of hongkongSigns.js.
    coats: {
      taxi: [{ paint: 0x4b2a63, roof: 0xcfc8b8, name: 1 }],
      minibus: [{ paint: 0xd9dee0, roof: 0x234a80 }, { paint: 0xd9dee0, roof: 0x5f2a52 }],
      van: [{ paint: 0xe8e8e4, name: 2 }, { paint: 0xb8bcc0 }, { paint: 0xe8e8e4 }, { paint: 0x36564c, name: 3 }, { paint: 0x8a8f94 }],
    },
    signs: [{ text: 'TAXI', small: '鈕扣的士', back: 0xfff0cf, ink: 0x3a2050 }, { text: '深夜灣', small: 'MIDNIGHT BAY', back: 0x10182a, ink: 0xffc861 }],
    names: [
      { text: '鈕扣的士', small: 'BUTTON TAXI', ink: 0xe4dcc8, drawing: 'button' }, { text: '襪子速遞', small: 'SOCK EXPRESS', ink: 0x8c2f26, drawing: 'sock' }, { text: '茶壺搬運', small: 'TEAPOT MOVERS', ink: 0xe6e2d8, drawing: 'teapot' },
    ],
  },

  room: { boxes: 11000 },
  bikes: 0.14,        // share of what stands outside shops that is a bicycle
  recessed: 0.3,      // share of shops that stand back under the floors above
  shopTints: PLASTER, // the pillars between shop fronts

  // The pictures of building fronts (facades.js) and of shops seen through their windows
  // (interiors.js), at most 16 shops. A name is one of the drawings there, or one that the
  // look brings itself in `draw`. `openAir` shops may stand open to the street.
  faces: ['shophouse', 'shophouseBalcony', 'caged', 'flats', 'bayWindow', 'ribbon', 'grid', 'curtain', 'fins', 'party'],
  interiors: {
    openAir: ['cafe', 'roast', 'noodles', 'pharmacy', 'grocer', 'fruit'],
    glazed: ['store', 'electrics', 'jewel', 'clothes', 'books', 'laundry', 'hardware', 'bakery', 'barber', 'lobby'],
  },
  draw: { faces: {}, shopBacks: {}, shopFronts: {} },

  // Where bars and small signs run along quieter streets (pockets.js)
  pockets: { every: 165, length: [75, 125] },

  // Building types, with the names of their `faces`. `rim` is how often a line of light runs
  // round the edge of the roof.
  kinds: {
    tonglau: {
      floors: [5, 9], floor: 3.3, bay: 2.9, width: [6, 12], depth: [12, 17], ground: 4.4,
      faces: ['shophouse', 'shophouseBalcony', 'caged'], tints: PLASTER, grime: [0.45, 1], lit: [0.3, 0.6],
      ledges: 1, ledge: [0.15, 0.4], units: 0.65, cages: 0.28, pipes: 2, laundry: 0.12, overhang: 0.38, canopy: 0.6, scaffold: 0.07, roof: 'huts', changed: 0.16, piers: 0.55, ducts: 0.35, wiring: 0.8, hoods: 0.3, attic: 0.3,
    },
    composite: {
      floors: [10, 17], floor: 3, bay: 3, width: [11, 20], depth: [14, 18], ground: 4.6,
      faces: ['caged', 'flats', 'shophouseBalcony'], tints: [...PLASTER, ...TILE], grime: [0.4, 1], lit: [0.35, 0.65],
      ledges: 1, ledge: [0.1, 0.3], units: 0.75, cages: 0.2, pipes: 3, laundry: 0.12, overhang: 0.3, canopy: 0.6, scaffold: 0.06, roof: 'huts', rim: 0.45, changed: 0.18, piers: 0.55, ducts: 0.3, wiring: 0.6, hoods: 0.2, attic: 0.25,
    },
    pencil: {
      floors: [20, 34], floor: 3, bay: 3.1, width: [8, 13], depth: [13, 17], ground: 5, podium: [2, 4],
      faces: ['flats', 'bayWindow'], tints: TILE, grime: [0.1, 0.6], lit: [0.35, 0.65],
      ledges: 0, ledge: [0.1, 0.2], units: 0.45, cages: 0, pipes: 1, laundry: 0.04, overhang: 0, canopy: 0.7, scaffold: 0.03, roof: 'plant', rim: 0.75, changed: 0.14, wiring: 0.3,
    },
    commercial: {
      floors: [9, 19], floor: 3.5, bay: 3.2, width: [11, 22], depth: [14, 18], ground: 5, podium: [2, 3],
      faces: ['ribbon', 'grid', 'curtain'], tints: [...TILE, ...GLASS], grime: [0.05, 0.5], lit: [0.35, 0.75],
      ledges: 0, ledge: [0.1, 0.25], units: 0.12, cages: 0, pipes: 0, laundry: 0, overhang: 0, canopy: 0.8, scaffold: 0.05, roof: 'plant', rim: 0.8, changed: 0.12, piers: 0.8, railed: 0.3,
    },
    office: {
      floors: [24, 44], floor: 3.9, bay: 1.6, width: [24, 38], depth: [17, 22], ground: 7.5, podium: [1, 3],
      faces: ['curtain', 'fins', 'grid'], tints: GLASS, grime: [0, 0.15], lit: [0.35, 0.8],
      ledges: 0, ledge: [0.1, 0.2], units: 0, cages: 0, pipes: 0, laundry: 0, overhang: 0, canopy: 0.5, scaffold: 0, roof: 'crown', fins: true, changed: 0.03, edgeLight: 0.55, rim: 1, lobby: true,
    },
    lowhouse: {
      floors: [2, 5], floor: 3.4, bay: 3, width: [6, 13], depth: [11, 15], ground: 4.2,
      faces: ['shophouse', 'shophouseBalcony', 'caged'], tints: PLASTER, grime: [0.3, 0.9], lit: [0.35, 0.7],
      ledges: 1, ledge: [0.15, 0.45], units: 0.5, cages: 0.12, pipes: 1, laundry: 0.2, overhang: 0.3, canopy: 0.5, scaffold: 0.05, roof: 'garden', changed: 0.14, piers: 0.3, ducts: 0.2, wiring: 0.8, hoods: 0.4, attic: 0.3, railed: 0.3,
    },
  },

  // Each district's mix and mood
  districts: {
    neon: {
      kinds: { tonglau: 4, composite: 5, pencil: 2, commercial: 4 }, corners: { composite: 3, commercial: 3 },
      behind: { count: [2, 4], kinds: { pencil: 3, commercial: 1 } },
      signs: { blades: [2, 5], wall: 0.75, roof: 0.4, reach: 1.15, neon: 0.62 }, lamps: 0.5, open: 0.85, clutter: 0.45, trees: 0.04,
    },
    offices: {
      kinds: { office: 6, commercial: 2 }, corners: { office: 1 },
      behind: { count: [0, 1], kinds: { office: 1 } },
      pocket: { kinds: { commercial: 5, composite: 3 }, corners: { commercial: 1 }, open: 0.85, signs: { blades: [3, 5], wall: 0.75, roof: 0.4, reach: 0.95, neon: 0.8 } },
      signs: { blades: [0, 1], wall: 0.3, roof: 0.1, reach: 0.5, neon: 0.35 }, open: 0.6, clutter: 0.08, trees: 0.6,
    },
    lowrise: {
      kinds: { lowhouse: 7, tonglau: 3 }, corners: { lowhouse: 2, tonglau: 1 },
      behind: { count: [0, 0], kinds: { pencil: 1 } },
      pocket: { open: 0.75, trees: 0.1, signs: { blades: [2, 4], wall: 0.6, roof: 0.15, reach: 0.65, neon: 0.85, shopTubes: 0.4, strength: 0.95 } },
      // Below nothing is nothing: a sign on every third front
      signs: { blades: [-1, 1], wall: 0.12, roof: 0, reach: 0.22, neon: 0.3, strength: 0.5 }, lamps: 1.3, open: 0.3, clutter: 0.6, trees: 0.8,
    },
    elevated: {
      kinds: { composite: 5, tonglau: 3, commercial: 2 }, corners: { composite: 1, commercial: 1 },
      behind: { count: [2, 3], kinds: { pencil: 1 } },
      pocket: { open: 0.8, signs: { blades: [2, 4], wall: 0.75, roof: 0.3, reach: 0.8, neon: 0.7 } },
      signs: { blades: [0, 2], wall: 0.55, roof: 0.15, reach: 0.55, neon: 0.5 }, open: 0.6, clutter: 0.5, trees: 0.03,
    },
  },

  // What crosses above the road
  overhead: {
    railway: { districts: ['elevated'], deck: 6.9, width: 8.6, every: 13, washes: [[0x18d8ff, 0xff2fa0], [0xff3fa0, 0x7a4dff], [0x20ffb0, 0x20b8ff], [0xffa030, 0xff3a50]],
      // Neon that shows from below it (underRailway.js)
      under: { quiet: { low: [0, 2], legs: 0.14, beams: 0.18, shopTubes: 0.5, open: 0.7 }, lively: { low: [2, 4], legs: 0.5, beams: 0.65, shopTubes: 0.85, open: 0.92 } } },
    footbridge: { share: 0.3, on: 'avenue', deck: 6, width: 3.4 },
  },

  signs: {
    ...HONG_KONG_SIGNS,
    clearance: 5.9,       // under anything over the road
    overPavement: 3.4,
    // Tubes: the letters, then the frame
    neon: [
      [0xff2a1c, 0x19ff7a], [0xff2a1c, 0xffc23a], [0x22ff88, 0xff3a24], [0x1fe8ff, 0xff2f6d], [0xff3fa0, 0x38c8ff],
      [0xffb52e, 0xff2a1c], [0x2fff9a, 0x2fff9a], [0xff2418, 0xff2418], [0xfff0d8, 0xff2a1c], [0x4aa0ff, 0xfff0d8], [0xffa226, 0x22ff88],
    ],
    // Lit boxes: the face, the letters, the frame, and the light it throws. A white face
    // throws some of its letters' colour, or many of them together turn a street beige.
    boxes: [
      [0xfff6e0, 0xc4120c, 0xc4120c, 0xff6a50], [0xfff6e0, 0x0c2f9c, 0xc4120c, 0x6a8cff], [0xd8160c, 0xffe9a8, 0xffe9a8], [0xffc21c, 0xb4100c, 0x101010],
      [0x0a7a3c, 0xfff6e0, 0xffe066], [0xf4fbff, 0x0a7a3c, 0x0a7a3c, 0x58f0a0], [0x1238a8, 0xffffff, 0xffe066], [0xffffff, 0x151515, 0xd8160c, 0xff7a70], [0xe8f6ff, 0xb4128a, 0x1238a8, 0xff64d0],
    ],
    // What the signs are doing (signLife.js)
    life: { out: 0.17, partly: 0.17, failing: 0.09, levels: [[3.5, 0.12, 0.4], [4.5, 0.6, 1.3], [1.2, 1.3, 1.9]], strong: { every: 26, least: 2.5, most: 3.8 } },
    tubePower: 9.5, boxPower: 4, pale: { tubes: 0.08, boxes: 0.25 },
  },

  windows: { // light behind the glass, and how often
    0xfff0d2: 4, 0xe9f4ff: 5, 0xffd9a0: 4, 0xd6fff0: 1, 0xffb877: 1, 0xffd0dc: 0.4,
  },

  rims: [0xffb46a, 0xffd9a8, 0x7fc8ff, 0xff5a7a, 0x5affc8, 0xb48cff, 0xffb46a],

  // The air. `glow` is the light of the town on it, low down and overhead.
  sky: {
    low: 0x4c4348, high: 0x1d1c24, cloud: 0x443f45, haze: 0.0036, street: 0.23, vivid: 0.45, aloft: 1.1,
    skyline: 0.16, hills: { height: 0.13, colour: 0x0a0e15, lights: 0.4 },
    ambient: { up: 0x43547c, down: 0x2f292e },
  },
};
