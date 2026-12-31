// What makes each landscape's roads and land its own, as data for tripPlan.js,
// waters.js, tripPlaces.js and land.js. The places are invented; the numbers only borrow the
// feel of real ones. Lengths in metres, limits in km/h, angles in degrees.
//
//   side       the side of the road that cars keep to
//   road       lane: width of a lane; shoulder: from the outer lane to the edge
//   limit      on straights, and where it winds. Bends set their own speed, but never one below 80
//   straight   length of a straight, at one end of a road or in the middle of it; more: how often a road
//              with one at its end is tried with another in the middle; stem: how often it ends straight
//              at a junction where it stops
//   wind       how it winds between straights. Each stretch builds up to a tight part and lets go
//              again, so these go from the easy end to the tight one:
//     leg        from one bend to the next
//     swing      how far it points off its general direction in between
//     radius     of the bends: 270m is 83km/h, and nothing is tighter
//     alternate  how often a bend goes the other way than the last. Lower makes
//                longer sweeps, higher makes more S-bends
//     sweep      how often there is one very long bend
//     tightest   the least radius of all
//   canyon     how often the winding part runs through one
//   passing    how often a straight that is long enough has an overtaking lane
//   valley     high: how much some valleys lie above or below others; climb: how much a road
//              climbs or falls from one junction to the next, always
//   grade      the steepest it goes, as a share: 0.07 at most
//   roll       height over distance for the road's own ups and downs: 1 uses all of `grade`
//   rise       how often a road climbs the side of its valley and comes down again
//   hills      height and size of the ground's own hills, away from the road
//   mountains  kind: 'massif' for ranges (see massif.js), 'towers' steep and round-topped,
//              'buttes' flat-topped with cliffs. In each of the spaces between roads:
//     aimed      peaks placed where a straight points
//     more       others, anywhere there is room (not for a massif)
//     height     of the highest above the valley; width: across the foot (not for a massif)
//     near       metres to keep from the road
//     foot, steep, drain   the shape of a massif
//   sea        whether there is sea here: then in one of every three spaces
//   river      wide: metres, from a brook to a river that others have joined; lake: how often it
//              widens into one on its way; lakes: how wide those are; alone: how often there is one where no river
//              comes. null for dry country
//   gullies, tunnels   how many a road has, on average
//   trees      cover: 0..1 in the valley; line: metres above it where they end
//   snow       metres above the valley where it lies all year, or null
//   places     how often a road has each: farm, petrol, viewpoint, wildlifeCrossing, village

export const LANDSCAPES = [
  {
    id: 'rockies', name: 'Rockies park', side: 'right',
    road: { lane: 3.6, shoulder: 1.6 },
    limit: { straight: 110, winding: 95 },
    straight: { end: [1100, 2490], middle: [1000, 2400], more: 0.6, stem: 0.75 },
    wind: { leg: [600, 440], swing: [17, 31], radius: [650, 290], alternate: 0.72, sweep: 0.4, tightest: 270 },
    canyon: 0, passing: 1,
    valley: { high: 60, climb: 0 }, grade: 0.058, roll: 0.75, rise: 0.4,
    hills: { height: 24, size: 850 },
    mountains: { kind: 'massif', aimed: 4, height: [1600, 2200], near: 90, foot: 700, steep: 0.7, drain: 0.42 },
    sea: false, river: { wide: [22, 60], lake: 0.6, lakes: [320, 760], alone: 0.85 }, gullies: 0.1, tunnels: 0.04,
    trees: { cover: 0.85, line: 750 }, snow: 950,
    places: { farm: 0.5, petrol: 0.2, viewpoint: 0.8, wildlifeCrossing: 0.45, village: 0.1 },
  },
  {
    id: 'coast', name: 'Coast', side: 'right',
    road: { lane: 3.5, shoulder: 1.2 },
    limit: { straight: 105, winding: 90 },
    straight: { end: [620, 1500], middle: [620, 1100], more: 0.3, stem: 0.5 },
    wind: { leg: [540, 410], swing: [18, 33], radius: [520, 275], alternate: 0.78, sweep: 0.1, tightest: 270 },
    canyon: 0, passing: 1,
    valley: { high: 14, climb: 0 }, grade: 0.062, roll: 0.85, rise: 0.2,
    hills: { height: 45, size: 600 },
    mountains: { kind: 'massif', aimed: 3, height: [450, 950], near: 60, foot: 750, steep: 0.62, drain: 0.26 },
    sea: true, river: null, gullies: 1.2, tunnels: 0.2,
    trees: { cover: 0.3, line: 500 }, snow: null,
    places: { farm: 0.4, petrol: 0.2, viewpoint: 1.3, wildlifeCrossing: 0, village: 0.25 },
  },
  {
    id: 'desert', name: 'Desert', side: 'right',
    road: { lane: 3.6, shoulder: 1.8 },
    limit: { straight: 110, winding: 95 },
    straight: { end: [1900, 2490], middle: [1800, 2490], more: 0.7, stem: 0.8 },
    wind: { leg: [600, 430], swing: [17, 34], radius: [650, 280], alternate: 0.76, sweep: 0.2, tightest: 270 },
    canyon: 0.45, passing: 1,
    valley: { high: 22, climb: 0 }, grade: 0.045, roll: 0.75, rise: 0,
    hills: { height: 16, size: 1100 },
    mountains: { kind: 'buttes', aimed: 3, more: [8, 14], height: [90, 320], width: [350, 1300], near: 140 },
    sea: false, river: null, gullies: 0.5, tunnels: 0,
    trees: { cover: 0.06, line: 200 }, snow: null,
    places: { farm: 0.25, petrol: 0.35, viewpoint: 0.7, wildlifeCrossing: 0, village: 0.05 },
  },
  {
    // Japanese. Every road climbs or comes down, in long sweeping legs.
    id: 'pass', name: 'Mountain pass', side: 'left',
    road: { lane: 3.25, shoulder: 0.9 },
    limit: { straight: 105, winding: 85 },
    straight: { end: [620, 1200], middle: [620, 900], more: 0.3, stem: 0.5 },
    wind: { leg: [500, 400], swing: [20, 34], radius: [420, 270], alternate: 0.86, sweep: 0.1, tightest: 268 },
    canyon: 0, passing: 0.9,
    valley: { high: 6, climb: 166 }, grade: 0.066, roll: 0.35, rise: 0,
    hills: { height: 40, size: 520 },
    mountains: { kind: 'massif', aimed: 3, height: [850, 1500], near: 50, foot: 520, steep: 0.86, drain: 0.42 },
    sea: false, river: { wide: [9, 24], lake: 0.08, lakes: [160, 300], alone: 0.15 }, gullies: 0.4, tunnels: 0.7,
    trees: { cover: 0.95, line: 1000 }, snow: 1050,
    places: { farm: 0.3, petrol: 0.15, viewpoint: 0.8, wildlifeCrossing: 0, village: 0.7 },
  },
  {
    id: 'karst', name: 'Karst', side: 'right',
    road: { lane: 3.4, shoulder: 1 },
    limit: { straight: 105, winding: 90 },
    straight: { end: [700, 1800], middle: [700, 1500], more: 0.3, stem: 0.5 },
    wind: { leg: [580, 420], swing: [18, 32], radius: [600, 280], alternate: 0.68, sweep: 0.3, tightest: 270 },
    canyon: 0, passing: 1,
    valley: { high: 30, climb: 0 }, grade: 0.055, roll: 0.75, rise: 0.35,
    hills: { height: 22, size: 420 },
    mountains: { kind: 'towers', aimed: 4, more: [26, 40], height: [90, 290], width: [220, 480], near: 45 },
    sea: false, river: { wide: [30, 70], lake: 0.15, lakes: [200, 420], alone: 0.2 }, gullies: 0.2, tunnels: 0.25,
    trees: { cover: 0.6, line: 400 }, snow: null,
    places: { farm: 0.9, petrol: 0.15, viewpoint: 0.7, wildlifeCrossing: 0, village: 0.5 },
  },
];

export function landscapeById(id) {
  const landscape = LANDSCAPES.find(l => l.id === id);
  if (!landscape) throw new Error(`No landscape called ${id}`);
  return landscape;
}
