// A national park in the Rockies: grey limestone in layers, dark spruce, straw-coloured
// meadows and lakes that stone dust has turned turquoise.

export const rockies = {
  dry: true,
  streets: {},
  vehicles: { plate: 'silverpine' },
  // Only so that ../shading.js has something to start from. The sky is in day.js.
  sky: { low: 0x000000, high: 0x000000, cloud: 0x000000, haze: 0, ambient: { up: 0x000000, down: 0x000000 } },
  sun: 1.15, // radians to the left of the first road that it stands at the start
  land: {
    seeds: [0.34, 0.27, 0.15], // of grass, by their light
    snow: 950,
    colours: {
      rock: 0xa09a90, rockDark: 0x55565a, rockWarm: 0x9a8468, scree: 0x9c968c, screeDark: 0x6d6a66, gravel: 0xa7a196, gravelDark: 0x6f6d69,
      grass: 0x55622f, straw: 0x9a8a52, needles: 0x453c29, moss: 0x424626, wood: 0x374a30, woodDark: 0x1d2b20, alpine: 0x7d7550,
    },
  },
  road: { asphalt: 0x77756f, asphaltDark: 0x4d4c4a, white: 0xd8d6cc, yellow: 0xd9a32a, gravel: 0x9b9488, gravelDark: 0x5f5b54 },
  trees: { needles: 0x4b6440, dark: 0x263a2c, bark: 0x5c4e42, birch: 0xb9b5a6, leaves: 0xb3963c, leavesDark: 0x77802f },
  water: { shallow: 0x4fb3a6, deep: 0x13707a, bed: 0x8a8672 },
};
